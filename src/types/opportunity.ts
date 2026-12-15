export type OpportunityCategory = 'internship' | 'competition' | 'xuehai' | 'exchange';

export type SourceRelation = '屏大公告' | '屏大轉知' | '屏大歷屆' | '校外公告';

export type EligibilityScope =
  | '跨校公開'
  | '公開徵件'
  | '國際公開'
  | '屏大學生'
  | '屏大學生依校內簡章'
  | '屏大師長提案／學院推薦'
  | '屏大歷屆案例';

export type DeadlineAudience = 'student' | 'faculty' | 'college';

export type DeadlineStageType =
  | '公司申請'
  | '校內收件'
  | '教師送件'
  | '學院推薦'
  | '作品繳件'
  | '報名截止'
  | '報名與繳件'
  | '徵件截止';

export type StatusKind = 'dated' | 'ongoing' | 'unconfirmed' | 'program_info' | 'historical';

export interface OpportunityDeadline {
  /** YYYY-MM-DD in Asia/Taipei */
  date: string;
  /** HH:mm in 24h Asia/Taipei if officially specified */
  time?: string;
  /** True when official announcement only gives a calendar date */
  dateOnly?: boolean;
  /** Human label displayed on card and detail timeline */
  label: string;
  /** Short label for left deadline column on desktop list */
  shortLabel: string;
  /** Explicit stage classification */
  stageType: DeadlineStageType;
  /** Student deadlines count toward card countdown and 7-day filter; faculty/college do not */
  audience: DeadlineAudience;
  /** Optional timezone or official wording note */
  note?: string;
}

export interface OpportunitySource {
  name: string;
  url: string;
  purpose: string;
}

export interface OpportunityChangeLogEntry {
  changedAt: string;
  summary: string;
}

export interface Opportunity {
  id: string;
  title: string;
  organizer: string;
  batch?: string;
  category: OpportunityCategory;
  sourceRelation: SourceRelation;
  eligibilityScope: EligibilityScope;
  domainLocation: string;
  statusKind: StatusKind;
  statusSummary: string;
  deadlines: OpportunityDeadline[];
  eligibilityDetail: string;
  nextStep: string;
  summaryLine: string;
  publishedDate?: string;
  lastCheckedAt?: string;
  relatedIds?: string[];
  sources: OpportunitySource[];
  isDemo?: boolean;
  reviewStatus?: 'published' | 'pending';
  changeLog?: OpportunityChangeLogEntry[];
}

export type BookmarkProgress = '想申請' | '準備中' | '已送出';

export interface BookmarkEntry {
  id: string;
  status: BookmarkProgress;
  updatedAt: string;
}

export interface ScanLogEntry {
  id: string;
  mode: 'demo' | 'formal';
  executedAt: string;
  addedCount: number;
  updatedCount: number;
  duplicateSkippedCount: number;
  pendingReviewCount: number;
  summaryText: string;
  details: string[];
  errorMessage?: string;
}

export interface FormalServiceStatus {
  geminiConfigured: boolean;
  firestoreConfigured: boolean;
  adminAuthConfigured: boolean;
  schedulerVerified: boolean;
  formalScanReady: boolean;
  missingRequirements: string[];
  lastFormalScanAt: string | null;
  formalAddedCount: number;
  pendingReviewCount: number;
  serverAsiaTaipeiDate: string;
}

export type TrialItemStatus = 'new_candidate' | 'existing' | 'pending';

export interface TrialFetchItem {
  title: string;
  url: string;
  sourceKey: 'ccd' | 'career';
  sourceSiteName: string;
  category: OpportunityCategory;
  categoryLabel: string;
  eligibility: string;
  deadlineType: string;
  deadlineText: string;
  deadlineIsoDate?: string;
  isExpired?: boolean;
  evidenceExcerpt: string;
  status: TrialItemStatus;
  statusReason: string;
  matchedExistingIds: string[];
}

export interface TrialFetchSourceSummary {
  sourceKey: 'ccd' | 'career';
  sourceName: string;
  listUrl: string;
  ok: boolean;
  error?: string;
  statusText: string;
  checkedCount: number;
  newCandidateCount: number;
  existingCount: number;
  pendingCount: number;
}

export interface TrialFetchResponse {
  executedAt: string;
  referenceDate: string;
  sources: TrialFetchSourceSummary[];
  items: TrialFetchItem[];
}

