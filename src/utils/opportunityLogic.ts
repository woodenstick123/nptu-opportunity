import type {
  BookmarkEntry,
  BookmarkProgress,
  Opportunity,
  OpportunityCategory,
  OpportunityDeadline,
} from '../types/opportunity.ts';

export const DEMO_REFERENCE_DATE_STR = '2026-12-16';

export type SortMode = 'deadline_asc' | 'default_order';

export const CATEGORY_LABELS: Record<OpportunityCategory | 'all', string> = {
  all: '全部',
  internship: '實習',
  competition: '競賽',
  exchange: '交換',
  xuehai: '學海',
};

export interface FilterState {
  category: OpportunityCategory | 'all';
  query: string;
  nptuRelated: boolean;
  crossSchool: boolean;
  within7Days: boolean;
}

export interface EvaluatedOpportunity {
  opportunity: Opportunity;
  nearestStudentDeadline: OpportunityDeadline | null;
  allStudentExpired: boolean;
  isHistoricalOrExpired: boolean;
  isWithin7Days: boolean;
  daysUntilDeadline: number | null;
  sortTier: number;
  sortTimestamp: number;
}

export interface ListDateDisplay {
  hasExplicitStudentDeadline: boolean;
  primaryText: string;
  dateTypeText: string;
  secondaryText: string | null;
  urgencyText: string | null;
  isMuted: boolean;
}

/**
 * Returns YYYY-MM-DD in Asia/Taipei timezone for "now".
 */
export function getTodayAsiaTaipeiDateStr(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

/**
 * Returns formatted Asia/Taipei timestamp for logs.
 */
export function formatNowAsiaTaipei(): string {
  const formatter = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return formatter.format(new Date());
}

/**
 * Parses a deadline into an Asia/Taipei epoch timestamp (ms).
 * Date-only deadlines use end of day (23:59:59 +08:00).
 */
export function getDeadlineTimestampMs(deadline: OpportunityDeadline): number {
  const timeStr = deadline.dateOnly || !deadline.time ? '23:59:59' : `${deadline.time}:00`;
  return new Date(`${deadline.date}T${timeStr}+08:00`).getTime();
}

/**
 * Reference start-of-day timestamp in Asia/Taipei (00:00:00 +08:00).
 */
export function getReferenceStartMs(refDateStr: string): number {
  return new Date(`${refDateStr}T00:00:00+08:00`).getTime();
}

/**
 * Reference end-of-window timestamp for 7 days inclusive: refDate + 7 days at 23:59:59 +08:00.
 */
export function getSevenDayEndMs(refDateStr: string): number {
  const startMs = getReferenceStartMs(refDateStr);
  return startMs + 8 * 24 * 60 * 60 * 1000 - 1000;
}

/**
 * Format MM/DD from YYYY-MM-DD.
 */
export function formatMonthDay(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[1]}/${parts[2]}`;
}

/**
 * Format full date display without inventing times for date-only announcements.
 */
export function formatDeadlineFull(deadline: OpportunityDeadline): string {
  const dateDisplay = deadline.date.replace(/-/g, '/');
  if (deadline.dateOnly || !deadline.time) {
    return dateDisplay;
  }
  return `${dateDisplay} ${deadline.time}`;
}

/**
 * Evaluate deadline, urgency, and sort tier relative to referenceDateStr (YYYY-MM-DD Asia/Taipei).
 */
export function evaluateOpportunity(
  opp: Opportunity,
  refDateStr: string = DEMO_REFERENCE_DATE_STR
): EvaluatedOpportunity {
  const refStartMs = getReferenceStartMs(refDateStr);
  const sevenDayEndMs = getSevenDayEndMs(refDateStr);

  // Only student deadlines participate in card countdown and 7-day filter.
  const studentDeadlines = opp.deadlines
    .filter((d) => d.audience === 'student')
    .slice()
    .sort((a, b) => getDeadlineTimestampMs(a) - getDeadlineTimestampMs(b));

  const activeStudentDeadlines = studentDeadlines.filter(
    (d) => getDeadlineTimestampMs(d) >= refStartMs
  );

  const nearestStudentDeadline = activeStudentDeadlines.length > 0 ? activeStudentDeadlines[0] : null;
  const allStudentExpired = studentDeadlines.length > 0 && activeStudentDeadlines.length === 0;
  const isHistoricalOrExpired = opp.statusKind === 'historical' || allStudentExpired;

  let isWithin7Days = false;
  let daysUntilDeadline: number | null = null;

  if (nearestStudentDeadline) {
    const targetMs = getDeadlineTimestampMs(nearestStudentDeadline);
    isWithin7Days = targetMs >= refStartMs && targetMs <= sevenDayEndMs;

    const deadlineDayStart = new Date(`${nearestStudentDeadline.date}T00:00:00+08:00`).getTime();
    daysUntilDeadline = Math.round((deadlineDayStart - refStartMs) / (24 * 60 * 60 * 1000));
  }

  // Sort tiers for "截止日最近":
  // 0: Active explicit student deadline (nearest first)
  // 1: Ongoing / rolling recruitment (no fixed closing date)
  // 2: Unconfirmed deadline or program info (missing explicit student deadline)
  // 3: Expired or historical reference (last)
  let sortTier = 2;
  let sortTimestamp = Number.MAX_SAFE_INTEGER;

  if (nearestStudentDeadline) {
    sortTier = 0;
    sortTimestamp = getDeadlineTimestampMs(nearestStudentDeadline);
  } else if (opp.statusKind === 'ongoing') {
    sortTier = 1;
    sortTimestamp = Number.MAX_SAFE_INTEGER - 2;
  } else if (isHistoricalOrExpired) {
    sortTier = 3;
    sortTimestamp =
      studentDeadlines.length > 0
        ? -getDeadlineTimestampMs(studentDeadlines[studentDeadlines.length - 1])
        : Number.MAX_SAFE_INTEGER;
  } else {
    sortTier = 2;
    sortTimestamp = Number.MAX_SAFE_INTEGER - 1;
  }

  return {
    opportunity: opp,
    nearestStudentDeadline,
    allStudentExpired,
    isHistoricalOrExpired,
    isWithin7Days,
    daysUntilDeadline,
    sortTier,
    sortTimestamp,
  };
}

export function sortEvaluatedOpportunities(
  items: EvaluatedOpportunity[],
  sortMode: SortMode = 'deadline_asc'
): EvaluatedOpportunity[] {
  if (sortMode === 'default_order') {
    return items.slice();
  }
  return items.slice().sort((a, b) => {
    if (a.sortTier !== b.sortTier) return a.sortTier - b.sortTier;
    if (a.sortTimestamp !== b.sortTimestamp) return a.sortTimestamp - b.sortTimestamp;
    return a.opportunity.id.localeCompare(b.opportunity.id);
  });
}

/**
 * Produces normalized, honest date + date-type display for table rows and mobile rows.
 */
export function getListDateDisplay(evaluated: EvaluatedOpportunity): ListDateDisplay {
  const {
    opportunity: opp,
    nearestStudentDeadline,
    allStudentExpired,
    isHistoricalOrExpired,
    isWithin7Days,
    daysUntilDeadline,
  } = evaluated;

  if (nearestStudentDeadline) {
    const primaryText = formatDeadlineFull(nearestStudentDeadline);
    const dateTypeText =
      nearestStudentDeadline.stageType === '公司申請'
        ? '申請截止'
        : nearestStudentDeadline.stageType === '校內收件'
          ? '校內收件截止'
          : nearestStudentDeadline.shortLabel || nearestStudentDeadline.stageType;

    const urgencyText =
      isWithin7Days && daysUntilDeadline !== null && daysUntilDeadline >= 0
        ? daysUntilDeadline === 0
          ? '今日截止'
          : `${daysUntilDeadline} 天後截止`
        : null;

    const secondaryText = opp.publishedDate ? `公告日期 ${opp.publishedDate}` : null;

    return {
      hasExplicitStudentDeadline: true,
      primaryText,
      dateTypeText,
      secondaryText,
      urgencyText,
      isMuted: false,
    };
  }

  if (opp.statusKind === 'ongoing') {
    return {
      hasExplicitStudentDeadline: false,
      primaryText: '截止日未載明',
      dateTypeText: '持續招募',
      secondaryText: opp.publishedDate ? `公告日期 ${opp.publishedDate}` : '依官網公告時程',
      urgencyText: null,
      isMuted: true,
    };
  }

  if (isHistoricalOrExpired) {
    const lastDeadline = opp.deadlines[opp.deadlines.length - 1];
    if (allStudentExpired && lastDeadline) {
      return {
        hasExplicitStudentDeadline: false,
        primaryText: formatDeadlineFull(lastDeadline),
        dateTypeText: '已截止',
        secondaryText: lastDeadline.stageType,
        urgencyText: null,
        isMuted: true,
      };
    }
    return {
      hasExplicitStudentDeadline: false,
      primaryText: '截止日未載明',
      dateTypeText: '歷屆參考',
      secondaryText: opp.publishedDate ? `公告日期 ${opp.publishedDate}` : '過往案例參考',
      urgencyText: null,
      isMuted: true,
    };
  }

  if (opp.statusKind === 'program_info') {
    const facultyDeadline = opp.deadlines.find(
      (d) => d.audience === 'faculty' || d.audience === 'college'
    );
    return {
      hasExplicitStudentDeadline: false,
      primaryText: '截止日未載明',
      dateTypeText: '計畫資訊',
      secondaryText: facultyDeadline
        ? `${facultyDeadline.shortLabel} ${formatDeadlineFull(facultyDeadline)}（教師/學院參考）`
        : '依校內簡章公告',
      urgencyText: null,
      isMuted: true,
    };
  }

  return {
    hasExplicitStudentDeadline: false,
    primaryText: '截止日未載明',
    dateTypeText: opp.publishedDate ? '公告日期' : '待查原公告',
    secondaryText: opp.publishedDate ? opp.publishedDate : '期限請查官方原文',
    urgencyText: null,
    isMuted: true,
  };
}

export function isNptuRelated(opp: Opportunity): boolean {
  if (
    opp.sourceRelation === '屏大公告' ||
    opp.sourceRelation === '屏大轉知' ||
    opp.sourceRelation === '屏大歷屆'
  ) {
    return true;
  }
  return (
    opp.eligibilityScope === '屏大學生' ||
    opp.eligibilityScope === '屏大學生依校內簡章' ||
    opp.eligibilityScope === '屏大師長提案／學院推薦' ||
    opp.eligibilityScope === '屏大歷屆案例'
  );
}

export function isCrossSchoolOpen(opp: Opportunity): boolean {
  return (
    opp.eligibilityScope === '跨校公開' ||
    opp.eligibilityScope === '公開徵件' ||
    opp.eligibilityScope === '國際公開'
  );
}

export function matchesFilters(evaluated: EvaluatedOpportunity, filters: FilterState): boolean {
  const { opportunity } = evaluated;

  if (filters.category !== 'all' && opportunity.category !== filters.category) {
    return false;
  }

  if (filters.nptuRelated && !isNptuRelated(opportunity)) {
    return false;
  }

  if (filters.crossSchool && !isCrossSchoolOpen(opportunity)) {
    return false;
  }

  if (filters.within7Days && !evaluated.isWithin7Days) {
    return false;
  }

  const trimmedQuery = filters.query.trim().toLowerCase();
  if (trimmedQuery) {
    const searchable = [
      opportunity.id,
      opportunity.title,
      opportunity.organizer,
      opportunity.domainLocation,
      opportunity.eligibilityDetail,
      opportunity.summaryLine,
      opportunity.nextStep,
      opportunity.sourceRelation,
      opportunity.eligibilityScope,
      opportunity.statusSummary,
    ]
      .join(' ')
      .toLowerCase();

    const tokens = trimmedQuery.split(/\s+/).filter(Boolean);
    const allMatch = tokens.every((token) => searchable.includes(token));
    if (!allMatch) return false;
  }

  return true;
}

/**
 * Normalize URL for deduplication (strip trailing slash, lowercase host, remove utm_* params).
 */
export function normalizeUrlForDedup(rawUrl: string): string {
  try {
    const url = new URL(rawUrl.trim());
    url.hostname = url.hostname.toLowerCase();
    url.hash = '';
    const keysToDelete: string[] = [];
    url.searchParams.forEach((_, key) => {
      if (key.toLowerCase().startsWith('utm_')) {
        keysToDelete.push(key);
      }
    });
    keysToDelete.forEach((k) => url.searchParams.delete(k));
    let pathname = url.pathname.replace(/\/+$/, '');
    if (!pathname) pathname = '/';
    url.pathname = pathname;
    return url.toString();
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, '');
  }
}

export function normalizeCompositeKey(organizer: string, title: string, batch?: string): string {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[\s\-_・·,，。()（）「」『』]/g, '')
      .trim();
  return `${clean(organizer)}|${clean(title)}|${clean(batch ?? '')}`;
}

export function findDuplicateOpportunity(
  candidate: Opportunity,
  existingList: Opportunity[]
): Opportunity | undefined {
  const candidateUrls = new Set(candidate.sources.map((s) => normalizeUrlForDedup(s.url)));
  const candidateKey = normalizeCompositeKey(candidate.organizer, candidate.title, candidate.batch);

  return existingList.find((existing) => {
    if (existing.id === candidate.id) return true;
    const existingKey = normalizeCompositeKey(existing.organizer, existing.title, existing.batch);
    if (existingKey === candidateKey) return true;
    return existing.sources.some((s) => candidateUrls.has(normalizeUrlForDedup(s.url)));
  });
}

// ======================== Bookmark Persistence (localStorage) ========================

const BOOKMARK_STORAGE_KEY = 'nptu_opportunities_bookmarks_v1';
const LEGACY_BOOKMARK_KEYS = ['nptu_bookmarks', 'bookmarks', 'saved_opportunities'];
const VALID_PROGRESS: BookmarkProgress[] = ['想申請', '準備中', '已送出'];

export function loadBookmarksFromStorage(): BookmarkEntry[] {
  try {
    let raw = window.localStorage.getItem(BOOKMARK_STORAGE_KEY);
    if (!raw) {
      for (const legacyKey of LEGACY_BOOKMARK_KEYS) {
        const legacyRaw = window.localStorage.getItem(legacyKey);
        if (legacyRaw) {
          raw = legacyRaw;
          break;
        }
      }
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const normalized: BookmarkEntry[] = [];
    const seen = new Set<string>();

    for (const item of parsed) {
      if (typeof item === 'string' && item.trim()) {
        const id = item.trim();
        if (!seen.has(id)) {
          seen.add(id);
          normalized.push({
            id,
            status: '想申請',
            updatedAt: new Date().toISOString(),
          });
        }
      } else if (item && typeof item === 'object' && typeof item.id === 'string') {
        const id = item.id.trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const status: BookmarkProgress = VALID_PROGRESS.includes(item.status)
          ? item.status
          : '想申請';
        normalized.push({
          id,
          status,
          updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
        });
      }
    }

    return normalized;
  } catch {
    return [];
  }
}

export function saveBookmarksToStorage(entries: BookmarkEntry[]): void {
  try {
    window.localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
