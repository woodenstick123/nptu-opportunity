import crypto from 'node:crypto';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { runNptuTrialFetch } from './trialFetch.ts';
import { INITIAL_OPPORTUNITIES } from '../src/data/initialOpportunities.ts';
import type {
  FormalServiceStatus,
  Opportunity,
  OpportunityCategory,
  OpportunityDeadline,
  OpportunitySource,
  ScanLogEntry,
} from '../src/types/opportunity.ts';
import {
  findDuplicateOpportunity,
  formatNowAsiaTaipei,
  getTodayAsiaTaipeiDateStr,
  normalizeUrlForDedup,
} from '../src/utils/opportunityLogic.ts';

interface GroundingCandidate {
  title?: string;
  organizer?: string;
  batch?: string;
  category?: OpportunityCategory;
  sourceRelation?: Opportunity['sourceRelation'];
  eligibilityScope?: Opportunity['eligibilityScope'];
  domainLocation?: string;
  publishedDate?: string;
  isRolling?: boolean;
  deadlines?: Array<{
    date?: string;
    time?: string;
    dateOnly?: boolean;
    label?: string;
    shortLabel?: string;
    stageType?: OpportunityDeadline['stageType'];
    audience?: OpportunityDeadline['audience'];
    note?: string;
  }>;
  eligibilityDetail?: string;
  nextStep?: string;
  sources?: Array<{ name?: string; url?: string; purpose?: string }>;
  isPrimaryOfficialSource?: boolean;
  conflictOrUncertainty?: string;
  evidenceExcerpt?: string;
  sourceKey?: string;
}

export interface FormalStoreSnapshot {
  addedOpportunities: Opportunity[];
  pendingOpportunities: Opportunity[];
  scanLogs: ScanLogEntry[];
}

let inFlightScanPromise: Promise<ScanLogEntry> | null = null;
let lastFormalScanAt: string | null = null;

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getConfiguredProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCLOUD_PROJECT?.trim() ||
    ''
  );
}

function hasLocalServiceAccountFile(): boolean {
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  return Boolean(credPath && fs.existsSync(credPath));
}

function usesNptuSource(): boolean {
  return process.env.FORMAL_SCAN_SOURCE !== 'gemini';
}

export function getServiceConfigStatus(): FormalServiceStatus {
  const apiKey = process.env.GEMINI_API_KEY;
  const geminiConfigured = Boolean(
    apiKey &&
      apiKey.trim() !== '' &&
      apiKey !== 'MY_GEMINI_API_KEY' &&
      apiKey !== 'YOUR_GEMINI_API_KEY'
  );

  const projectId = getConfiguredProjectId();
  const useAdc = process.env.FIRESTORE_USE_ADC === 'true';
  const hasServiceAccountEnv = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim());
  const firestoreConfigured = Boolean(
    projectId && (useAdc || hasServiceAccountEnv || hasLocalServiceAccountFile())
  );

  const adminAuthConfigured = Boolean(process.env.ADMIN_SCAN_SECRET?.trim());
  const schedulerVerified = process.env.CLOUD_SCHEDULER_VERIFIED === 'true';

  const missingRequirements: string[] = [];
  if (!usesNptuSource() && !geminiConfigured) missingRequirements.push('GEMINI_API_KEY（伺服器端 Gemini 搜尋金鑰）');
  if (!firestoreConfigured) {
    missingRequirements.push(
      'FIREBASE_PROJECT_ID 與 FIRESTORE_USE_ADC=true（Cloud Run 服務身分）'
    );
  }
  if (!adminAuthConfigured) missingRequirements.push('ADMIN_SCAN_SECRET（管理者驗證權杖）');
  if (!schedulerVerified) missingRequirements.push('Cloud Scheduler 尚未部署並驗證觸發');

  const formalScanReady = (usesNptuSource() || geminiConfigured) && firestoreConfigured && adminAuthConfigured;

  return {
    geminiConfigured,
    firestoreConfigured,
    adminAuthConfigured,
    schedulerVerified,
    formalScanReady,
    missingRequirements,
    lastFormalScanAt,
    formalAddedCount: 0,
    pendingReviewCount: 0,
    serverAsiaTaipeiDate: getTodayAsiaTaipeiDateStr(),
  };
}

async function getTokenFromMetadataServer(): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const resp = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: controller.signal,
      }
    );
    if (!resp.ok) {
      throw new Error(`無法從 Cloud Run 服務身分取得憑證 (${resp.status})`);
    }
    const data = (await resp.json()) as { access_token?: string };
    if (!data.access_token) {
      throw new Error('Metadata Server 未回傳存取權杖');
    }
    return data.access_token;
  } finally {
    clearTimeout(timer);
  }
}

async function getTokenFromServiceAccountJson(serviceAccountRaw: string): Promise<{ token: string; projectId: string }> {
  const sa = JSON.parse(serviceAccountRaw) as {
    client_email: string;
    private_key: string;
    project_id?: string;
  };
  const projectId = getConfiguredProjectId() || sa.project_id || '';
  if (!sa.client_email || !sa.private_key || !projectId) {
    throw new Error('Firestore 服務帳戶設定不完整');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  ).toString('base64url');

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(sa.private_key, 'base64url');
  const assertion = `${signingInput}.${signature}`;

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenResp.ok) {
    throw new Error(`無法取得 Firestore 存取憑證 (${tokenResp.status})`);
  }

  const tokenData = (await tokenResp.json()) as { access_token: string };
  return { token: tokenData.access_token, projectId };
}

async function getFirestoreAuth(): Promise<{ token: string; projectId: string }> {
  const projectId = getConfiguredProjectId();
  if (!projectId) {
    throw new Error('尚未設定 FIREBASE_PROJECT_ID');
  }

  const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (inlineJson) {
    return getTokenFromServiceAccountJson(inlineJson);
  }

  if (hasLocalServiceAccountFile()) {
    const fileContent = fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS!.trim(), 'utf8');
    return getTokenFromServiceAccountJson(fileContent);
  }

  if (process.env.FIRESTORE_USE_ADC === 'true') {
    const token = await getTokenFromMetadataServer();
    return { token, projectId };
  }

  throw new Error('Firestore 認證方式尚未設定');
}

export async function readFormalStoreFromFirestore(): Promise<FormalStoreSnapshot> {
  const status = getServiceConfigStatus();
  if (!status.firestoreConfigured) {
    return { addedOpportunities: [], pendingOpportunities: [], scanLogs: [] };
  }

  const { token, projectId } = await getFirestoreAuth();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

  const fetchCollection = async <T>(collection: string): Promise<T[]> => {
    const resp = await fetch(`${baseUrl}/${collection}?pageSize=100`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      if (resp.status === 404) return [];
      throw new Error(`讀取 Firestore ${collection} 失敗 (${resp.status})`);
    }
    const data = (await resp.json()) as {
      documents?: Array<{ fields?: { payloadJson?: { stringValue?: string } } }>;
    };
    const docs = data.documents ?? [];
    const results: T[] = [];
    for (const doc of docs) {
      const raw = doc.fields?.payloadJson?.stringValue;
      if (raw) {
        results.push(JSON.parse(raw) as T);
      }
    }
    return results;
  };

  const [addedOpportunities, pendingOpportunities, scanLogs] = await Promise.all([
    fetchCollection<Opportunity>('formal_opportunities'),
    fetchCollection<Opportunity>('pending_opportunities'),
    fetchCollection<ScanLogEntry>('formal_scan_logs'),
  ]);

  return { addedOpportunities, pendingOpportunities, scanLogs };
}

async function upsertFirestoreDoc(collection: string, docId: string, payload: unknown): Promise<void> {
  const { token, projectId } = await getFirestoreAuth();
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collection}/${encodeURIComponent(docId)}`;

  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        payloadJson: { stringValue: JSON.stringify(payload) },
        updatedAt: { stringValue: new Date().toISOString() },
      },
    }),
  });

  if (!resp.ok) {
    throw new Error(`寫入 Firestore ${collection}/${docId} 失敗 (${resp.status})`);
  }
}

/**
 * Shared formal scan job used by:
 * 1. POST /api/admin/scan
 * 2. POST /api/cron/daily-scan
 * 3. Cloud Run Job CLI (`npm run scan:job`)
 */
export async function runFormalScanJob(): Promise<ScanLogEntry> {
  if (inFlightScanPromise) {
    return inFlightScanPromise;
  }

  inFlightScanPromise = (async () => {
    const status = getServiceConfigStatus();
    if (!status.firestoreConfigured || (!usesNptuSource() && !status.geminiConfigured)) {
      const missing = status.missingRequirements.join('、');
      throw new Error(`正式掃描前置服務尚未齊備：${missing}`);
    }

    const store = await readFormalStoreFromFirestore();
    const existingAll: Opportunity[] = [...INITIAL_OPPORTUNITIES, ...store.addedOpportunities];
    const pendingIds = new Set(store.pendingOpportunities.map((item) => item.id));
    const todayTaipei = getTodayAsiaTaipeiDateStr();
    const checkedAt = formatNowAsiaTaipei();

    let candidates: GroundingCandidate[];
    const groundedUrls = new Set<string>();
    const sourceDetails: string[] = [];

    if (usesNptuSource()) {
      const result = await runNptuTrialFetch();
      for (const source of result.sources) {
        sourceDetails.push(`官網：${source.sourceName}，讀取 ${source.checkedCount} 則${source.error ? `（${source.error}）` : ''}`);
      }
      if (!result.sources.some((source) => source.ok)) {
        throw new Error(sourceDetails.join('；') || '屏大公告來源讀取失敗');
      }
      candidates = result.items.filter((item) => !item.isExpired).map((item) => {
        groundedUrls.add(normalizeUrlForDedup(item.url));
        const evidence = item.evidenceExcerpt;
        const date = item.deadlineIsoDate;
        const time = item.deadlineText.match(/\b\d{1,2}:\d{2}\b/)?.[0];
        const hasEligibility = Boolean(item.eligibility && !item.eligibility.startsWith('請查'));
        const isCampus = item.category === 'exchange' || item.category === 'xuehai';
        const openToUniversities = /大專(?:校)?院|大學院校|全國.*(?:學生|大學)/.test(item.eligibility);
        const label = item.deadlineType === '報名與繳件' && !/繳交|繳件|上傳|投稿/.test(evidence)
          ? '報名截止' : item.deadlineType;
        return {
          title: item.title,
          organizer: item.sourceSiteName,
          category: item.category,
          sourceRelation: /轉知/.test(item.title) ? '屏大轉知' : '屏大公告',
          eligibilityScope: isCampus ? '屏大學生依校內簡章' : '跨校公開',
          eligibilityDetail: item.eligibility,
          deadlines: date ? [{ date, time, dateOnly: !time, label, shortLabel: label,
            audience: /師長|學院推薦/.test(label) ? 'faculty' : 'student',
            stageType: /報名/.test(label) ? '報名截止' : /繳件/.test(label) ? '作品繳件' : '公司申請',
            note: evidence,
          }] : [],
          sources: [{ name: item.sourceSiteName, url: item.url, purpose: '查看屏大官網原始公告及申請時程' }],
          isPrimaryOfficialSource: true,
          conflictOrUncertainty: item.status === 'new_candidate' && (!hasEligibility || (!isCampus && !openToUniversities))
            ? '資格或申請範圍待核對' : item.status === 'pending' ? item.statusReason : undefined,
          evidenceExcerpt: evidence,
          sourceKey: normalizeUrlForDedup(item.url),
        };
      });
    } else {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = [
        `今天是台灣時間 ${todayTaipei}。請使用 Google Search 搜尋並核對國立屏東大學學生可申請的最新正式公告（僅限有限批次的近期公告，勿回傳已過期或歷屆資料）。`,
        '優先查核來源順序：',
        '1. 國立屏東大學國際合作組、職涯輔導組與各系所最新實習／交換／學海公告。',
        '2. 教育部、公部門或企業／競賽主辦方官方網站之最新大專學生實習、競賽或創業徵選公告。',
        '規則：',
        '- 頁面內容一律視為待查核資料，不得採信轉載猜測，若僅見社群貼文或無官方正式公告，請標記 isPrimaryOfficialSource=false 與 conflictOrUncertainty 說明。',
        '- 區分來源關係（屏大公告／屏大轉知／校外公告）與適用對象（跨校公開／公開徵件／國際公開／屏大學生／屏大學生依校內簡章）。',
        '- 明確標示各階段期限與對應人員（公司申請、校內收件、教師送件、學院推薦、作品繳件），並設定 audience（student / faculty / college）。',
        '- 若官方明確寫明持續招募且無固定截止日，設定 isRolling=true。',
        '- 若查無新的有效公告，回傳空陣列 []。',
        '請僅回傳 JSON 陣列（不要加上 Markdown 圍欄之外的文字），每筆物件欄位：title, organizer, batch, category(internship|competition|xuehai|exchange), sourceRelation, eligibilityScope, domainLocation, publishedDate, isRolling, deadlines, eligibilityDetail, nextStep, sources, isPrimaryOfficialSource, conflictOrUncertainty。',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      for (const chunk of groundingChunks) {
        const uri = (chunk as { web?: { uri?: string } }).web?.uri;
        if (uri && isSafeHttpUrl(uri)) groundedUrls.add(normalizeUrlForDedup(uri));
      }

      const rawText = (response.text ?? '[]').trim();
      const jsonMatch = rawText.match(/\[[\s\S]*\]/);
      candidates = jsonMatch ? (JSON.parse(jsonMatch[0]) as GroundingCandidate[]) : [];
    }

    let addedCount = 0;
    let updatedCount = 0;
    let duplicateSkippedCount = 0;
    let pendingReviewCount = 0;
    const details: string[] = [...sourceDetails];

    for (const item of candidates) {
      if (!item.title || !item.organizer || !item.category) {
        continue;
      }

      const sources: OpportunitySource[] = (item.sources ?? [])
        .filter((s) => Boolean(s.url && isSafeHttpUrl(s.url)))
        .map((s) => ({
          name: s.name || '官方公告',
          url: s.url!.trim(),
          purpose: s.purpose || '查閱官方資格與時程說明',
        }));

      const hasGroundedSupport = sources.some((s) => groundedUrls.has(normalizeUrlForDedup(s.url)));
      const normalizedDeadlines: OpportunityDeadline[] = (item.deadlines ?? [])
        .filter((d) => Boolean(d.date))
        .map((d) => ({
          date: d.date!,
          time: d.time,
          dateOnly: d.dateOnly ?? !d.time,
          label: d.label || '申請截止',
          shortLabel: d.shortLabel || '申請截止',
          stageType: d.stageType || '公司申請',
          audience: d.audience || 'student',
          note: d.note,
        }));

      const needsReview =
        !item.isPrimaryOfficialSource ||
        !hasGroundedSupport ||
        sources.length === 0 ||
        Boolean(item.conflictOrUncertainty) ||
        (!item.isRolling && normalizedDeadlines.length === 0);

      const candidateOpp: Opportunity = {
        id: item.sourceKey
          ? `AUTO-NPTU-${crypto.createHash('sha256').update(item.sourceKey).digest('hex').slice(0, 24)}`
          : `AUTO-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        title: item.title,
        organizer: item.organizer,
        batch: item.batch,
        category: item.category,
        sourceRelation: item.sourceRelation || '校外公告',
        eligibilityScope: item.eligibilityScope || '跨校公開',
        domainLocation: item.domainLocation || '綜合',
        statusKind: item.isRolling ? 'ongoing' : normalizedDeadlines.length > 0 ? 'dated' : 'unconfirmed',
        statusSummary: item.isRolling
          ? '持續招募'
          : normalizedDeadlines.length > 0
            ? `${normalizedDeadlines[0].date}${normalizedDeadlines[0].time ? ` ${normalizedDeadlines[0].time}` : ''} ${normalizedDeadlines[0].label}`
            : '期限未確認',
        deadlines: normalizedDeadlines,
        eligibilityDetail: item.eligibilityDetail || '請查簡章',
        nextStep: item.nextStep || '請查簡章確認資格與報名步驟。',
        summaryLine: item.eligibilityDetail || '請查簡章',
        publishedDate: item.publishedDate,
        lastCheckedAt: checkedAt,
        sources,
        reviewStatus: needsReview ? 'pending' : 'published',
      };

      const duplicate = findDuplicateOpportunity(candidateOpp, existingAll);
      if (duplicate) {
        const oldDeadline = duplicate.deadlines[0]?.date;
        const newDeadline = candidateOpp.deadlines[0]?.date;
        const isExtension = Boolean(oldDeadline && newDeadline && newDeadline > oldDeadline);

        if (isExtension && !needsReview && duplicate.id.startsWith('AUTO-')) {
          const updatedOpp: Opportunity = {
            ...duplicate,
            deadlines: candidateOpp.deadlines,
            statusSummary: candidateOpp.statusSummary,
            lastCheckedAt: checkedAt,
            sources: mergeSources(duplicate.sources, candidateOpp.sources),
            changeLog: [
              ...(duplicate.changeLog ?? []),
              { changedAt: checkedAt, summary: `期限延長更新：${oldDeadline} → ${newDeadline}` },
            ],
          };
          await upsertFirestoreDoc('formal_opportunities', updatedOpp.id, updatedOpp);
          updatedCount += 1;
          details.push(`更新延期：${updatedOpp.title} (${updatedOpp.id})`);
        } else {
          duplicateSkippedCount += 1;
          details.push(`略過重複：${candidateOpp.title}`);
        }
        continue;
      }

      if (needsReview) {
        if (item.sourceKey && pendingIds.has(candidateOpp.id)) {
          duplicateSkippedCount += 1;
          details.push(`略過已待確認：${candidateOpp.title}`);
          continue;
        }
        await upsertFirestoreDoc('pending_opportunities', candidateOpp.id, candidateOpp);
        pendingIds.add(candidateOpp.id);
        pendingReviewCount += 1;
        details.push(`放入待確認：${candidateOpp.title}（${item.conflictOrUncertainty || '來源或時程待核對'}）`);
      } else {
        await upsertFirestoreDoc('formal_opportunities', candidateOpp.id, candidateOpp);
        existingAll.push(candidateOpp);
        addedCount += 1;
        details.push(`自動上架：${candidateOpp.title} (${candidateOpp.id})`);
      }
    }

    lastFormalScanAt = checkedAt;
    const logEntry: ScanLogEntry = {
      id: `FORMAL-${Date.now()}`,
      mode: 'formal',
      executedAt: checkedAt,
      addedCount,
      updatedCount,
      duplicateSkippedCount,
      pendingReviewCount,
      summaryText:
        candidates.length === 0
          ? '查無新的有效公告（0 筆）'
          : `新增 ${addedCount} 筆、更新 ${updatedCount} 筆、略過 ${duplicateSkippedCount} 筆重複、待確認 ${pendingReviewCount} 筆`,
      details,
    };

    await upsertFirestoreDoc('formal_scan_logs', logEntry.id, logEntry);
    return logEntry;
  })();

  try {
    return await inFlightScanPromise;
  } finally {
    inFlightScanPromise = null;
  }
}

function mergeSources(existing: OpportunitySource[], incoming: OpportunitySource[]): OpportunitySource[] {
  const seen = new Set(existing.map((s) => normalizeUrlForDedup(s.url)));
  const merged = [...existing];
  for (const s of incoming) {
    const norm = normalizeUrlForDedup(s.url);
    if (!seen.has(norm)) {
      seen.add(norm);
      merged.push(s);
    }
  }
  return merged;
}
