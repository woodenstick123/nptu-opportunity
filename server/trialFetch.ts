import { INITIAL_OPPORTUNITIES } from '../src/data/initialOpportunities.ts';
import type {
  Opportunity,
  OpportunityCategory,
  TrialFetchItem,
  TrialFetchResponse,
  TrialFetchSourceSummary,
} from '../src/types/opportunity.ts';
import {
  CATEGORY_LABELS,
  findDuplicateOpportunity,
  formatNowAsiaTaipei,
  getTodayAsiaTaipeiDateStr,
  normalizeUrlForDedup,
} from '../src/utils/opportunityLogic.ts';

interface TrialSourceConfig {
  sourceKey: 'ccd' | 'career';
  sourceName: string;
  listUrl: string;
  allowedHost: string;
  defaultCategory: OpportunityCategory;
}

const TRIAL_SOURCES: TrialSourceConfig[] = [
  {
    sourceKey: 'ccd',
    sourceName: '屏大國際合作組',
    listUrl: 'https://ccd.nptu.edu.tw/',
    allowedHost: 'ccd.nptu.edu.tw',
    defaultCategory: 'exchange',
  },
  {
    sourceKey: 'career',
    sourceName: '屏大職涯輔導組實習機會',
    listUrl: 'https://career.nptu.edu.tw/p/403-1094-1516-2.php?Lang=zh-tw',
    allowedHost: 'career.nptu.edu.tw',
    defaultCategory: 'internship',
  },
];

const ALLOWED_HOSTS = new Set(TRIAL_SOURCES.map((s) => s.allowedHost));
const MAX_ITEMS_PER_SOURCE = 5;
const REQUEST_TIMEOUT_MS = 10000;
const REQUEST_DELAY_MS = 350;
const USER_AGENT = 'NPTU-Opportunities-Hub-TrialFetch/1.0 (+campus-index-preview)';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertAllowedNptuUrl(rawUrl: string, expectedHost?: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error(`僅允許 HTTPS 協定：${rawUrl}`);
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`網域不在允許的屏大來源清單內：${parsed.hostname}`);
  }
  if (expectedHost && parsed.hostname !== expectedHost) {
    throw new Error(`網域與目標來源不符：${parsed.hostname}`);
  }
  return parsed;
}

async function politeFetchHtml(urlStr: string, expectedHost?: string): Promise<string> {
  assertAllowedNptuUrl(urlStr, expectedHost);

  const response = await fetch(urlStr, {
    method: 'GET',
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
      'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  // Handle safe same-host redirects explicitly without leaving the NPTU allowlist
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    if (!location) {
      throw new Error(`HTTP ${response.status} 重導向缺少目標網址`);
    }
    const nextUrl = new URL(location, urlStr).toString();
    assertAllowedNptuUrl(nextUrl, expectedHost);
    await sleep(REQUEST_DELAY_MS);
    const redirected = await fetch(nextUrl, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!redirected.ok) {
      throw new Error(`HTTP ${redirected.status} ${redirected.statusText}`);
    }
    return redirected.text();
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  return response.text();
}

async function checkRobotsAllowed(host: string, targetPath: string): Promise<{ allowed: boolean; reason?: string }> {
  const robotsUrl = `https://${host}/robots.txt`;
  try {
    const res = await fetch(robotsUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return { allowed: true };
    }
    const body = await res.text();
    const lines = body.split(/\r?\n/).map((l) => l.trim());
    let inWildcard = false;
    for (const line of lines) {
      if (!line || line.startsWith('#')) continue;
      const lower = line.toLowerCase();
      if (lower.startsWith('user-agent:')) {
        const agent = line.slice('user-agent:'.length).trim();
        inWildcard = agent === '*';
      } else if (inWildcard && lower.startsWith('disallow:')) {
        const rule = line.slice('disallow:'.length).trim();
        if (rule === '/' || (rule && targetPath.startsWith(rule))) {
          return { allowed: false, reason: `robots.txt 禁止存取路徑 ${rule}` };
        }
      }
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function htmlToCleanLines(htmlFragment: string): string[] {
  // Keep each <tr> as a single logical line so <th>Label</th><td>Value</td> stays together
  const withCompactTableRows = htmlFragment.replace(
    /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi,
    (_m, inner: string) => {
      const flatRow = inner
        .replace(/<\/?(?:p|div|span|b|strong|th|td|br)\b[^>]*>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return `\n${flatRow}\n`;
    }
  );

  const cleaned = withCompactTableRows
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeHtmlEntities(cleaned);
  return decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function isNonStudentAdminNotice(title: string): boolean {
  const skipKeywords = ['處理要點', '修正規定', '修正對照表', '查核業務', '法規', '會議紀錄'];
  return skipKeywords.some((kw) => title.includes(kw));
}

function extractArticleLinks(listHtml: string, source: TrialSourceConfig): Array<{ url: string; title: string }> {
  const seenUrls = new Set<string>();
  const results: Array<{ url: string; title: string }> = [];

  const anchorRegex = /<a\b[^>]*href=["']([^"']*(?:404|405|406)-\d+-\d+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of listHtml.matchAll(anchorRegex)) {
    const rawHref = decodeHtmlEntities(match[1].trim());
    const rawTitle = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    if (!rawTitle || rawTitle.length < 4) continue;
    if (isNonStudentAdminNotice(rawTitle)) continue;

    let absUrl: string;
    try {
      const resolved = new URL(rawHref, source.listUrl);
      assertAllowedNptuUrl(resolved.toString(), source.allowedHost);
      absUrl = resolved.toString();
    } catch {
      continue;
    }

    const norm = normalizeUrlForDedup(absUrl);
    if (seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    results.push({ url: absUrl, title: rawTitle });

    if (results.length >= MAX_ITEMS_PER_SOURCE) break;
  }

  return results;
}

function extractDetailTitleAndBody(html: string, fallbackTitle: string): { title: string; lines: string[]; fullText: string } {
  const titleMatch =
    html.match(/<h2[^>]*class=["'][^"']*hdline[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i) ||
    html.match(/<div[^>]*class=["'][^"']*mpgtitle[^"']*["'][^>]*>[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/i);

  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    : fallbackTitle;

  // Extract the exact balanced <div class="mpgdetail"> article block first so site header <div class="selfhead"><div class="meditor"> is skipped
  let rawBody = '';
  const openMatch =
    html.match(/<div\b[^>]*class=["'][^"']*\bmpgdetail\b[^"']*["'][^>]*>/i) ||
    html.match(/<div\b[^>]*class=["'][^"']*\bmcont\b[^"']*["'][^>]*>/i);

  if (openMatch && openMatch.index !== undefined) {
    const startContentIdx = openMatch.index + openMatch[0].length;
    const tagRegex = /<\/?div\b[^>]*>/gi;
    tagRegex.lastIndex = startContentIdx;
    let depth = 1;
    let endContentIdx = -1;
    let m: RegExpExecArray | null;
    while ((m = tagRegex.exec(html)) !== null) {
      if (m[0].startsWith('</')) {
        depth -= 1;
        if (depth === 0) {
          endContentIdx = m.index;
          break;
        }
      } else {
        depth += 1;
      }
    }
    rawBody =
      endContentIdx !== -1
        ? html.slice(startContentIdx, endContentIdx)
        : html.slice(startContentIdx, startContentIdx + 20000);
  } else {
    rawBody = html;
  }

  const lines = htmlToCleanLines(rawBody);
  const fullText = lines.join('\n');
  return { title: title || fallbackTitle, lines, fullText };
}

function inferCategory(title: string, fullText: string, source: TrialSourceConfig): OpportunityCategory {
  const combined = `${title} ${fullText.slice(0, 600)}`;
  if (
    combined.includes('學海') ||
    combined.includes('築夢') ||
    combined.includes('飛颺') ||
    combined.includes('惜珠')
  ) {
    return 'xuehai';
  }
  if (title.includes('出國交換') || title.includes('交換甄選')) {
    return 'exchange';
  }
  if (source.sourceKey === 'career' || combined.includes('實習')) {
    return 'internship';
  }
  if (combined.includes('交換') || combined.includes('留學')) {
    return 'exchange';
  }
  if (
    combined.includes('競賽') ||
    combined.includes('大賽') ||
    combined.includes('探索台灣') ||
    combined.includes('獎學金') ||
    combined.includes('獎助學金') ||
    combined.includes('比賽')
  ) {
    return 'competition';
  }
  return source.defaultCategory;
}

interface ParsedDeadline {
  deadlineType: string;
  deadlineText: string;
  deadlineIsoDate?: string;
  isExpired?: boolean;
  isFacultyOnly?: boolean;
  evidenceLine?: string;
}

function normalizeTimePart(meridiem: string | undefined, hourStr: string, minStr: string): string {
  let hour = Number(hourStr);
  const minute = minStr.padStart(2, '0');
  if (meridiem === '下午' && hour < 12) {
    hour += 12;
  } else if (meridiem === '上午' && hour === 12) {
    hour = 0;
  }
  return `${String(hour).padStart(2, '0')}:${minute}`;
}

function extractDeadlineInfo(title: string, lines: string[], todayTaipei: string): ParsedDeadline {
  // Check contextual ROC batch year in title/opening lines (e.g. 116年築夢計畫)
  const batchRocMatch = `${title} ${lines.slice(0, 4).join(' ')}`.match(/(1[01]\d)\s*年/);
  const contextualGregorianYear = batchRocMatch ? 1911 + Number(batchRocMatch[1]) : null;

  const isFacultyNotice =
    title.includes('師長') ||
    lines.some((l) => l.includes('師長送件') || l.includes('歡迎師長遞件') || l.includes('學院推薦表'));

  const deadlineKeywords = [
    '截止',
    '收件期限',
    '收件期間',
    '報名期限',
    '報名期間',
    '報名收件',
    '申請期限',
    '申請期間',
    '即日起至',
    '送回',
    '遞件',
    '繳件',
  ];
  const ignoreLineKeywords = ['實習期間', '實習時間', '活動時間', '辦理首屆', '面試統一', '錄取名單', '配合款', '核銷', '決議'];

  const candidates: Array<{
    isoDate: string;
    time?: string;
    display: string;
    line: string;
    priority: number;
  }> = [];

  for (const line of lines) {
    if (ignoreLineKeywords.some((kw) => line.includes(kw)) && !line.includes('截止') && !line.includes('收件')) {
      continue;
    }

    const hasDeadlineCue =
      deadlineKeywords.some((kw) => line.includes(kw)) || /(?:即日起|自).*?至.*?止/.test(line);
    if (!hasDeadlineCue) continue;

    // Split by sentence/clause to avoid mixing start dates or interview dates with application deadlines
    const clauses = line.split(/[。；]|，(?=\s*(?:面試|並預計|錄取|活動))/).filter(Boolean);
    for (const clause of clauses) {
      const clauseHasCue =
        deadlineKeywords.some((kw) => clause.includes(kw)) || /至.*?止/.test(clause);
      if (!clauseHasCue) continue;

      // 1) Explicit Gregorian YYYY年M月D日 or YYYY/M/D
      const gregMatches = [
        ...clause.matchAll(
          /(202\d)\s*[年/-]\s*(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*日?(?:\s*[（(][^）)]{1,8}[）)])?\s*(?:(上午|下午)?\s*(\d{1,2})[:：](\d{2}))?/g
        ),
      ];
      for (const m of gregMatches) {
        const toIdx = clause.indexOf('至');
        if (toIdx !== -1 && m.index !== undefined && m.index < toIdx) continue;

        const year = Number(m[1]);
        const month = String(Number(m[2])).padStart(2, '0');
        const day = String(Number(m[3])).padStart(2, '0');
        const isoDate = `${year}-${month}-${day}`;
        const time = m[5] && m[6] ? normalizeTimePart(m[4], m[5], m[6]) : undefined;
        candidates.push({
          isoDate,
          time,
          display: time ? `${isoDate} ${time}` : isoDate,
          line: clause.trim(),
          priority: clause.includes('報名') ? 1 : 2,
        });
      }

      // 2) Explicit ROC 115年M月D日 or 116/M/D
      const rocMatches = [
        ...clause.matchAll(
          /(1[01]\d)\s*[年/.]\s*(\d{1,2})\s*[月/.]\s*(\d{1,2})\s*日?(?:\s*[（(][^）)]{1,8}[）)])?\s*(?:(上午|下午)?\s*(\d{1,2})[:：](\d{2}))?/g
        ),
      ];
      for (const m of rocMatches) {
        const toIdx = clause.indexOf('至');
        if (toIdx !== -1 && m.index !== undefined && m.index < toIdx) continue;

        const rocYear = Number(m[1]);
        const year = 1911 + rocYear;
        const month = String(Number(m[2])).padStart(2, '0');
        const day = String(Number(m[3])).padStart(2, '0');
        const isoDate = `${year}-${month}-${day}`;
        const time = m[5] && m[6] ? normalizeTimePart(m[4], m[5], m[6]) : undefined;
        candidates.push({
          isoDate,
          time,
          display: time ? `${isoDate} ${time}（民國 ${rocYear} 年）` : `${isoDate}（民國 ${rocYear} 年）`,
          line: clause.trim(),
          priority: 1,
        });
      }

      // 3) Month/Day only (e.g. 1月22日 17:00前) when contextual ROC year is known
      if (gregMatches.length === 0 && rocMatches.length === 0 && contextualGregorianYear) {
        const mdMatches = [
          ...clause.matchAll(
            /(\d{1,2})\s*月\s*(\d{1,2})\s*日(?:\s*[（(][^）)]{1,8}[）)])?\s*(?:(上午|下午)?\s*(\d{1,2})[:：](\d{2}))?/g
          ),
        ];
        for (const m of mdMatches) {
          const month = String(Number(m[1])).padStart(2, '0');
          const day = String(Number(m[2])).padStart(2, '0');
          const isoDate = `${contextualGregorianYear}-${month}-${day}`;
          const time = m[4] && m[5] ? normalizeTimePart(m[3], m[4], m[5]) : undefined;
          candidates.push({
            isoDate,
            time,
            display: time
              ? `${isoDate} ${time}（依 ${contextualGregorianYear - 1911} 年度推計）`
              : `${isoDate}（依 ${contextualGregorianYear - 1911} 年度推計）`,
            line: clause.trim(),
            priority: 3,
          });
        }
      }
    }
  }

  if (candidates.length === 0) {
    return {
      deadlineType: '期限未確認',
      deadlineText: '期限未確認',
      isFacultyOnly: isFacultyNotice,
    };
  }

  // Pick highest priority / earliest student-relevant deadline
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.isoDate.localeCompare(b.isoDate);
  });

  const chosen = candidates[0];
  const fullTextJoined = candidates.map((c) => c.line).join(' ');
  let deadlineType = '申請截止';
  if (isFacultyNotice || chosen.line.includes('師長') || chosen.line.includes('學院')) {
    deadlineType = '師長送件／學院推薦';
  } else if (fullTextJoined.includes('校內') || chosen.line.includes('收件期限') || title.includes('甄選')) {
    deadlineType = '校內收件';
  } else if (fullTextJoined.includes('報名') && fullTextJoined.includes('繳件')) {
    deadlineType = '報名與繳件';
  } else if (chosen.line.includes('報名')) {
    deadlineType = '報名截止';
  } else if (chosen.line.includes('繳件')) {
    deadlineType = '作品繳件';
  }

  const isExpired = chosen.isoDate < todayTaipei;

  return {
    deadlineType,
    deadlineText: chosen.display,
    deadlineIsoDate: chosen.isoDate,
    isExpired,
    isFacultyOnly: isFacultyNotice,
    evidenceLine: chosen.line,
  };
}

function extractEligibility(title: string, lines: string[]): { eligibility: string; line?: string } {
  const targetedLines: string[] = [];

  for (const line of lines) {
    if (
      line.includes('需求系所') ||
      line.includes('應徵條件') ||
      line.includes('資格') ||
      line.includes('系所確認') ||
      line.includes('學分認列') ||
      line.includes('對象') ||
      line.includes('鼓勵大學院校') ||
      line.includes('歡迎不同科系') ||
      line.includes('師長')
    ) {
      targetedLines.push(line);
    }
  }

  if (targetedLines.length > 0) {
    const clean = targetedLines
      .slice(0, 2)
      .join('；')
      .replace(/^\*+/, '')
      .trim();
    return {
      eligibility: clean.length > 130 ? `${clean.slice(0, 127)}…` : clean,
      line: targetedLines[0],
    };
  }

  if (title.includes('說明會')) {
    return { eligibility: '對出國交換或實習有興趣之屏大學生（詳細資訊見說明會簡報）' };
  }

  return { eligibility: '請查簡章或原公告確認申請科系與年級條件' };
}

function findMatchedExistingIds(url: string, title: string, existing: Opportunity[]): string[] {
  const normIncoming = normalizeUrlForDedup(url);
  const articleIdMatch = url.match(/(?:404|405|406)-\d+-(\d+)/);
  const articleId = articleIdMatch ? articleIdMatch[1] : null;

  const matchedIds = new Set<string>();

  for (const opp of existing) {
    for (const src of opp.sources) {
      if (normalizeUrlForDedup(src.url) === normIncoming) {
        matchedIds.add(opp.id);
      } else if (articleId) {
        const srcMatch = src.url.match(/(?:404|405|406)-\d+-(\d+)/);
        if (srcMatch && srcMatch[1] === articleId) {
          matchedIds.add(opp.id);
        }
      }
    }
  }

  if (matchedIds.size === 0) {
    const dup = findDuplicateOpportunity(
      {
        id: 'TRIAL-TEMP',
        title,
        organizer: '',
        category: 'internship',
        sourceRelation: '屏大公告',
        eligibilityScope: '屏大學生',
        domainLocation: '',
        statusKind: 'unconfirmed',
        statusSummary: '',
        deadlines: [],
        eligibilityDetail: '',
        nextStep: '',
        summaryLine: '',
        sources: [{ name: '來源', url, purpose: '' }],
      },
      existing
    );
    if (dup) matchedIds.add(dup.id);
  }

  return Array.from(matchedIds);
}

export async function runNptuTrialFetch(): Promise<TrialFetchResponse> {
  const todayTaipei = getTodayAsiaTaipeiDateStr();
  const executedAt = formatNowAsiaTaipei();
  const sourcesSummary: TrialFetchSourceSummary[] = [];
  const allItems: TrialFetchItem[] = [];

  for (const source of TRIAL_SOURCES) {
    const robots = await checkRobotsAllowed(source.allowedHost, new URL(source.listUrl).pathname);
    if (!robots.allowed) {
      sourcesSummary.push({
        sourceKey: source.sourceKey,
        sourceName: source.sourceName,
        listUrl: source.listUrl,
        ok: false,
        error: robots.reason || 'robots.txt 不允許存取',
        statusText: '來源讀取或解析失敗',
        checkedCount: 0,
        newCandidateCount: 0,
        existingCount: 0,
        pendingCount: 0,
      });
      continue;
    }

    let listHtml: string;
    try {
      listHtml = await politeFetchHtml(source.listUrl, source.allowedHost);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '無法連線至來源列表';
      sourcesSummary.push({
        sourceKey: source.sourceKey,
        sourceName: source.sourceName,
        listUrl: source.listUrl,
        ok: false,
        error: msg,
        statusText: '來源讀取或解析失敗',
        checkedCount: 0,
        newCandidateCount: 0,
        existingCount: 0,
        pendingCount: 0,
      });
      continue;
    }

    const links = extractArticleLinks(listHtml, source);
    if (links.length === 0) {
      sourcesSummary.push({
        sourceKey: source.sourceKey,
        sourceName: source.sourceName,
        listUrl: source.listUrl,
        ok: false,
        error: '列表頁面未能解析出公告文章連結',
        statusText: '來源讀取或解析失敗',
        checkedCount: 0,
        newCandidateCount: 0,
        existingCount: 0,
        pendingCount: 0,
      });
      continue;
    }

    let checkedCount = 0;
    let newCandidateCount = 0;
    let existingCount = 0;
    let pendingCount = 0;
    let detailReadFailures = 0;
    let lastDetailError = '';

    for (const link of links) {
      await sleep(REQUEST_DELAY_MS);
      let detailHtml: string;
      try {
        detailHtml = await politeFetchHtml(link.url, source.allowedHost);
      } catch (err) {
        detailReadFailures += 1;
        lastDetailError = err instanceof Error ? err.message : '內文讀取失敗';
        continue;
      }

      checkedCount += 1;
      const { title, lines, fullText } = extractDetailTitleAndBody(detailHtml, link.title);
      const category = inferCategory(title, fullText, source);
      const deadlineInfo = extractDeadlineInfo(title, lines, todayTaipei);
      const eligInfo = extractEligibility(title, lines);
      const matchedIds = findMatchedExistingIds(link.url, title, INITIAL_OPPORTUNITIES);

      const rawExcerpt =
        deadlineInfo.evidenceLine ||
        eligInfo.line ||
        lines.find((l) => l.length >= 12) ||
        title;
      const evidenceExcerpt =
        rawExcerpt.length > 140 ? `${rawExcerpt.slice(0, 137)}…` : rawExcerpt;

      let status: TrialFetchItem['status'];
      let statusReason: string;

      if (matchedIds.length > 0) {
        status = 'existing';
        statusReason = `已收錄於既有清單（${matchedIds.join('、')}）`;
        existingCount += 1;
      } else if (deadlineInfo.deadlineText === '期限未確認') {
        status = 'pending';
        statusReason = '原文未載明申請截止日，列為待確認';
        pendingCount += 1;
      } else if (deadlineInfo.isExpired) {
        status = 'pending';
        statusReason = `原公告期限（${deadlineInfo.deadlineIsoDate}）已截止，列為待確認`;
        pendingCount += 1;
      } else if (deadlineInfo.isFacultyOnly) {
        status = 'pending';
        statusReason = '屬師長／學院提案階段，列為待確認';
        pendingCount += 1;
      } else {
        status = 'new_candidate';
        statusReason = '原文具備明確資格與有效期限，列為新候選';
        newCandidateCount += 1;
      }

      allItems.push({
        title,
        url: link.url,
        sourceKey: source.sourceKey,
        sourceSiteName: source.sourceName,
        category,
        categoryLabel: CATEGORY_LABELS[category],
        eligibility: eligInfo.eligibility,
        deadlineType: deadlineInfo.deadlineType,
        deadlineText: deadlineInfo.deadlineText,
        deadlineIsoDate: deadlineInfo.deadlineIsoDate,
        isExpired: deadlineInfo.isExpired,
        evidenceExcerpt,
        status,
        statusReason,
        matchedExistingIds: matchedIds,
      });
    }

    if (checkedCount === 0 && detailReadFailures > 0) {
      sourcesSummary.push({
        sourceKey: source.sourceKey,
        sourceName: source.sourceName,
        listUrl: source.listUrl,
        ok: false,
        error: `公告內頁全部讀取失敗：${lastDetailError}`,
        statusText: '來源讀取或解析失敗',
        checkedCount: 0,
        newCandidateCount: 0,
        existingCount: 0,
        pendingCount: 0,
      });
    } else {
      const statusText =
        newCandidateCount > 0
          ? `成功讀取，找到 ${newCandidateCount} 筆新候選`
          : '成功讀取但沒有新公告';

      sourcesSummary.push({
        sourceKey: source.sourceKey,
        sourceName: source.sourceName,
        listUrl: source.listUrl,
        ok: true,
        error: detailReadFailures > 0 ? `部分內頁（${detailReadFailures} 則）讀取失敗：${lastDetailError}` : undefined,
        statusText,
        checkedCount,
        newCandidateCount,
        existingCount,
        pendingCount,
      });
    }
  }

  return {
    executedAt,
    referenceDate: todayTaipei,
    sources: sourcesSummary,
    items: allItems,
  };
}
