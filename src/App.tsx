import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCw, Search, X } from 'lucide-react';
import { BookmarksView } from './components/BookmarksView.tsx';
import { OpportunityDetailModal } from './components/OpportunityDetailModal.tsx';
import { OpportunityListRow } from './components/OpportunityListRow.tsx';
import { RecordsView } from './components/RecordsView.tsx';
import { DEMO_FITI_CANDIDATE } from './data/demoScanCandidate.ts';
import { INITIAL_OPPORTUNITIES } from './data/initialOpportunities.ts';
import type {
  BookmarkEntry,
  BookmarkProgress,
  FormalServiceStatus,
  Opportunity,
  OpportunityCategory,
  ScanLogEntry,
} from './types/opportunity.ts';
import {
  CATEGORY_LABELS,
  DEMO_REFERENCE_DATE_STR,
  evaluateOpportunity,
  findDuplicateOpportunity,
  formatNowAsiaTaipei,
  getTodayAsiaTaipeiDateStr,
  loadBookmarksFromStorage,
  matchesFilters,
  saveBookmarksToStorage,
  sortEvaluatedOpportunities,
  type FilterState,
  type SortMode,
} from './utils/opportunityLogic.ts';

type AppPage = 'index' | 'bookmarks' | 'records';

const DEMO_ITEMS_KEY = 'nptu_demo_opportunities_v1';
const DEMO_LOGS_KEY = 'nptu_demo_scan_logs_v1';
const DEMO_LAST_SCAN_KEY = 'nptu_demo_last_scan_v1';

const CATEGORY_ORDER: Array<OpportunityCategory | 'all'> = [
  'all',
  'internship',
  'competition',
  'exchange',
  'xuehai',
];

export default function App() {
  const [page, setPage] = useState<AppPage>('index');

  // Formal opportunities start immediately from the 33 static seed items so first paint is never blocked
  const [formalOpportunities, setFormalOpportunities] = useState<Opportunity[]>(INITIAL_OPPORTUNITIES);
  const [pendingOpportunities, setPendingOpportunities] = useState<Opportunity[]>([]);
  const [formalLogs, setFormalLogs] = useState<ScanLogEntry[]>([]);
  const [serviceStatus, setServiceStatus] = useState<FormalServiceStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Isolated demo scan state (persisted separately in localStorage; easily resettable)
  const [demoOpportunities, setDemoOpportunities] = useState<Opportunity[]>(() => {
    try {
      const raw = window.localStorage.getItem(DEMO_ITEMS_KEY);
      return raw ? (JSON.parse(raw) as Opportunity[]) : [];
    } catch {
      return [];
    }
  });

  const [demoScanLogs, setDemoScanLogs] = useState<ScanLogEntry[]>(() => {
    try {
      const raw = window.localStorage.getItem(DEMO_LOGS_KEY);
      return raw ? (JSON.parse(raw) as ScanLogEntry[]) : [];
    } catch {
      return [];
    }
  });

  const [lastDemoScanAt, setLastDemoScanAt] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(DEMO_LAST_SCAN_KEY);
    } catch {
      return null;
    }
  });

  // Reference date mode: default 'demo' (2026/12/16 Taiwan time) for predictable showcase & verification
  const [dateMode, setDateMode] = useState<'demo' | 'live'>('demo');

  // Filters & sort
  const [filters, setFilters] = useState<FilterState>({
    category: 'all',
    query: '',
    nptuRelated: false,
    crossSchool: false,
    within7Days: false,
  });
  const [sortMode, setSortMode] = useState<SortMode>('deadline_asc');
  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState<boolean>(false);

  // Bookmarks
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(() => loadBookmarksFromStorage());

  // Detail Modal state, focus restoration, and scroll preservation
  const [selectedOpportunityId, setSelectedOpportunityId] = useState<string | null>(null);
  const returnFocusElRef = useRef<HTMLElement | null>(null);
  const savedScrollYRef = useRef<number>(0);

  const loadServerData = useCallback(async () => {
    setStatusLoading(true);
    setFetchError(null);
    try {
      const [oppResp, statusResp] = await Promise.all([
        fetch('/api/opportunities'),
        fetch('/api/admin/status'),
      ]);

      if (!oppResp.ok) {
        throw new Error(`公告清單讀取失敗（HTTP ${oppResp.status}）`);
      }

      const oppData = (await oppResp.json()) as {
        opportunities?: Opportunity[];
        pendingOpportunities?: Opportunity[];
        scanLogs?: ScanLogEntry[];
      };

      if (Array.isArray(oppData.opportunities) && oppData.opportunities.length >= INITIAL_OPPORTUNITIES.length) {
        setFormalOpportunities(oppData.opportunities);
      }
      if (Array.isArray(oppData.pendingOpportunities)) {
        setPendingOpportunities(oppData.pendingOpportunities);
      }
      if (Array.isArray(oppData.scanLogs)) {
        setFormalLogs(oppData.scanLogs);
      }

      if (statusResp.ok) {
        const statusData = (await statusResp.json()) as FormalServiceStatus;
        setServiceStatus(statusData);
      } else {
        setFetchError(`管理狀態讀取失敗（HTTP ${statusResp.status}）`);
      }
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : '無法連線至伺服器端點，目前先顯示本機收錄之首批資料。'
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServerData();
  }, [loadServerData]);

  // Persist bookmarks whenever changed
  useEffect(() => {
    saveBookmarksToStorage(bookmarks);
  }, [bookmarks]);

  // Persist demo state separately
  useEffect(() => {
    try {
      window.localStorage.setItem(DEMO_ITEMS_KEY, JSON.stringify(demoOpportunities));
      window.localStorage.setItem(DEMO_LOGS_KEY, JSON.stringify(demoScanLogs));
      if (lastDemoScanAt) {
        window.localStorage.setItem(DEMO_LAST_SCAN_KEY, lastDemoScanAt);
      } else {
        window.localStorage.removeItem(DEMO_LAST_SCAN_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [demoOpportunities, demoScanLogs, lastDemoScanAt]);

  const referenceDateStr =
    dateMode === 'demo'
      ? DEMO_REFERENCE_DATE_STR
      : serviceStatus?.serverAsiaTaipeiDate || getTodayAsiaTaipeiDateStr();

  const allOpportunities = useMemo(
    () => [...formalOpportunities, ...demoOpportunities],
    [formalOpportunities, demoOpportunities]
  );

  // Category counts computed dynamically from current list
  const categoryCounts = useMemo(() => {
    const counts: Record<OpportunityCategory | 'all', number> = {
      all: allOpportunities.length,
      internship: 0,
      competition: 0,
      exchange: 0,
      xuehai: 0,
    };
    for (const item of allOpportunities) {
      counts[item.category] += 1;
    }
    return counts;
  }, [allOpportunities]);

  const evaluatedAll = useMemo(
    () => allOpportunities.map((item) => evaluateOpportunity(item, referenceDateStr)),
    [allOpportunities, referenceDateStr]
  );

  const filteredAndSorted = useMemo(() => {
    const matching = evaluatedAll.filter((ev) => matchesFilters(ev, filters));
    return sortEvaluatedOpportunities(matching, sortMode);
  }, [evaluatedAll, filters, sortMode]);

  const bookmarkMap = useMemo(() => {
    return new Map<string, BookmarkEntry>(bookmarks.map((b) => [b.id, b]));
  }, [bookmarks]);

  const selectedOpportunity = useMemo(
    () => allOpportunities.find((o) => o.id === selectedOpportunityId) ?? null,
    [allOpportunities, selectedOpportunityId]
  );

  const activeFilterCount =
    (filters.nptuRelated ? 1 : 0) +
    (filters.crossSchool ? 1 : 0) +
    (filters.within7Days ? 1 : 0);

  const hasAnyFilterOrQuery =
    filters.category !== 'all' || filters.query.trim() !== '' || activeFilterCount > 0;

  const selectedConditionLabels = useMemo(() => {
    const labels: string[] = [];
    if (filters.category !== 'all') {
      labels.push(`類別：${CATEGORY_LABELS[filters.category]}`);
    }
    if (filters.nptuRelated) {
      labels.push('適用：屏大');
    }
    if (filters.crossSchool) {
      labels.push('適用：不限學校');
    }
    if (filters.within7Days) {
      labels.push('時程：7 天內截止');
    }
    if (filters.query.trim()) {
      labels.push(`關鍵字：「${filters.query.trim()}」`);
    }
    return labels;
  }, [filters]);

  const handleClearFilters = () => {
    setFilters({
      category: 'all',
      query: '',
      nptuRelated: false,
      crossSchool: false,
      within7Days: false,
    });
  };

  const handleToggleBookmark = (oppId: string) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.id === oppId);
      if (exists) {
        return prev.filter((b) => b.id !== oppId);
      }
      return [
        {
          id: oppId,
          status: '想申請',
          updatedAt: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const handleChangeBookmarkStatus = (oppId: string, status: BookmarkProgress) => {
    setBookmarks((prev) =>
      prev.map((b) =>
        b.id === oppId ? { ...b, status, updatedAt: new Date().toISOString() } : b
      )
    );
  };

  const handleOpenDetail = (oppId: string, triggerEl: HTMLElement | null) => {
    savedScrollYRef.current = window.scrollY;
    if (triggerEl) {
      returnFocusElRef.current = triggerEl;
    }
    setSelectedOpportunityId(oppId);
  };

  const handleCloseDetail = useCallback(() => {
    const targetScrollY = savedScrollYRef.current;
    setSelectedOpportunityId(null);
    const elToRestore = returnFocusElRef.current;
    window.setTimeout(() => {
      window.scrollTo({ top: targetScrollY, behavior: 'auto' });
      if (elToRestore && document.contains(elToRestore)) {
        elToRestore.focus({ preventScroll: true });
      }
    }, 0);
  }, []);

  // Isolated demo scan execution: validates eligibility, source, and deduplication
  const handleRunDemoScan = () => {
    const candidate = DEMO_FITI_CANDIDATE;
    const executedAt = formatNowAsiaTaipei();
    const existingPool = [...formalOpportunities, ...demoOpportunities];
    const duplicate = findDuplicateOpportunity(candidate, existingPool);

    if (duplicate) {
      const log: ScanLogEntry = {
        id: `DEMO-LOG-${Date.now()}`,
        mode: 'demo',
        executedAt,
        addedCount: 0,
        updatedCount: 0,
        duplicateSkippedCount: 1,
        pendingReviewCount: 0,
        summaryText: '略過 1 筆重複',
        details: [
          `比對既有來源網址與「主辦單位＋名稱＋梯次」後命中既有項目（${duplicate.id}：${duplicate.title}），略過重複寫入。`,
        ],
      };
      setDemoScanLogs((prev) => [log, ...prev]);
      setLastDemoScanAt(executedAt);
      return;
    }

    const hasValidSource = candidate.sources.length > 0;
    const hasEligibility = Boolean(candidate.eligibilityDetail && candidate.eligibilityScope);
    if (!hasValidSource || !hasEligibility) {
      const log: ScanLogEntry = {
        id: `DEMO-LOG-${Date.now()}`,
        mode: 'demo',
        executedAt,
        addedCount: 0,
        updatedCount: 0,
        duplicateSkippedCount: 0,
        pendingReviewCount: 1,
        summaryText: '待確認 1 筆',
        details: ['來源或資格欄位不足，放入待確認。'],
      };
      setDemoScanLogs((prev) => [log, ...prev]);
      setLastDemoScanAt(executedAt);
      return;
    }

    const itemToInsert: Opportunity = {
      ...candidate,
      isDemo: true,
      lastCheckedAt: executedAt,
    };

    const log: ScanLogEntry = {
      id: `DEMO-LOG-${Date.now()}`,
      mode: 'demo',
      executedAt,
      addedCount: 1,
      updatedCount: 0,
      duplicateSkippedCount: 0,
      pendingReviewCount: 0,
      summaryText: '新增 1 筆',
      details: [
        `核對主辦方與陽明交大期限佐證無誤，已加入展示清單（${itemToInsert.title}），標示為「展示資料」。正式清單仍維持 ${formalOpportunities.length} 筆。`,
      ],
    };

    setDemoOpportunities((prev) => [...prev, itemToInsert]);
    setDemoScanLogs((prev) => [log, ...prev]);
    setLastDemoScanAt(executedAt);
  };

  const handleResetDemo = () => {
    setDemoOpportunities([]);
    setDemoScanLogs([]);
    setLastDemoScanAt(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F2] text-[#202622]">
      {/* Single-Row Header Navigation */}
      <header className="bg-[#FFFFFF] border-b border-[#DCDAD3]">
        <div className="max-w-[1200px] mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => setPage('index')}
            className="text-[16px] sm:text-[18px] font-bold tracking-tight text-[#202622] hover:text-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] whitespace-nowrap shrink-0 cursor-pointer"
          >
            屏大機會站
          </button>

          <nav aria-label="主要導覽" className="flex items-center gap-3 sm:gap-7">
            <button
              type="button"
              onClick={() => setPage('index')}
              aria-current={page === 'index' ? 'page' : undefined}
              className={`min-h-[56px] px-0.5 sm:px-1 text-[13px] sm:text-sm border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                page === 'index'
                  ? 'border-[#205441] text-[#205441] font-semibold'
                  : 'border-transparent text-[#545D57] hover:text-[#202622] font-medium'
              }`}
            >
              機會總覽
            </button>

            <button
              type="button"
              onClick={() => setPage('bookmarks')}
              aria-current={page === 'bookmarks' ? 'page' : undefined}
              className={`min-h-[56px] px-0.5 sm:px-1 text-[13px] sm:text-sm border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer tabular-nums ${
                page === 'bookmarks'
                  ? 'border-[#205441] text-[#205441] font-semibold'
                  : 'border-transparent text-[#545D57] hover:text-[#202622] font-medium'
              }`}
            >
              我的收藏 ({bookmarks.length})
            </button>

            <button
              type="button"
              onClick={() => setPage('records')}
              aria-current={page === 'records' ? 'page' : undefined}
              className={`min-h-[56px] px-0.5 sm:px-1 text-[13px] sm:text-sm border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                page === 'records'
                  ? 'border-[#205441] text-[#205441] font-semibold'
                  : 'border-transparent text-[#545D57] hover:text-[#202622] font-medium'
              }`}
            >
              收錄紀錄
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
        {page === 'index' && (
          <section aria-labelledby="index-heading">
            {/* Compact Institutional Page Heading & Reference Date */}
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 mb-3">
              <h1
                id="index-heading"
                className="m-0 text-[24px] sm:text-[28px] font-bold leading-tight tracking-tight text-[#202622]"
              >
                實習、交換與競賽
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#545D57] tabular-nums">
                <span>
                  {dateMode === 'demo'
                    ? `展示模式基準日：${DEMO_REFERENCE_DATE_STR.replace(/-/g, '/')}（Asia/Taipei）`
                    : `即時基準日：${referenceDateStr.replace(/-/g, '/')}（Asia/Taipei）`}
                </span>
                {demoOpportunities.length > 0 && (
                  <span className="font-semibold text-[#205441]">
                    含展示資料 {demoOpportunities.length} 筆
                  </span>
                )}
              </div>
            </div>

            {/* 1. Search Bar */}
            <div className="relative mb-2.5">
              <label htmlFor="opportunity-search" className="sr-only">
                搜尋機會名稱、發布單位、領域、地點、資格與摘要
              </label>
              <Search
                className="w-4 h-4 text-[#545D57] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="opportunity-search"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                placeholder="搜尋機會名稱、發布單位、領域、地點、資格與摘要（如：中租、交換、氣候變遷）"
                className="w-full min-h-[42px] pl-10 pr-10 py-2 text-[15px] bg-[#FFFFFF] border border-[#DCDAD3] rounded text-[#202622] placeholder:text-[#6C736E] focus:outline-none focus:border-[#205441]"
              />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, query: '' }))}
                  aria-label="清除搜尋文字"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center text-[#545D57] hover:text-[#202622] focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* 2. Category Tabs & Scope Filters */}
            <div className="space-y-2.5 mb-3">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
                {/* Category Tabs: 全部、實習、競賽、交換、學海 */}
                <div
                  role="tablist"
                  aria-label="機會分類"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {CATEGORY_ORDER.map((cat) => {
                    const active = filters.category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setFilters((prev) => ({ ...prev, category: cat }))}
                        className={`min-h-[38px] px-3 sm:px-3.5 py-1.5 text-sm font-medium border rounded transition-colors tabular-nums whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                          active
                            ? 'bg-[#205441] border-[#205441] text-white'
                            : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622] hover:border-[#205441]'
                        }`}
                      >
                        {CATEGORY_LABELS[cat]} {categoryCounts[cat]}
                      </button>
                    );
                  })}
                </div>

                {/* Scope & Deadline Filters (Desktop inline) */}
                <div className="hidden md:flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-[#545D57] mr-1">篩選：</span>

                  <button
                    type="button"
                    aria-pressed={filters.nptuRelated}
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, nptuRelated: !prev.nptuRelated }))
                    }
                    className={`min-h-[38px] px-3 py-1.5 text-sm font-medium border rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                      filters.nptuRelated
                        ? 'bg-[#205441] border-[#205441] text-white'
                        : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622] hover:border-[#205441]'
                    }`}
                  >
                    屏大
                  </button>

                  <button
                    type="button"
                    aria-pressed={filters.crossSchool}
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, crossSchool: !prev.crossSchool }))
                    }
                    className={`min-h-[38px] px-3 py-1.5 text-sm font-medium border rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                      filters.crossSchool
                        ? 'bg-[#205441] border-[#205441] text-white'
                        : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622] hover:border-[#205441]'
                    }`}
                  >
                    不限學校
                  </button>

                  <button
                    type="button"
                    aria-pressed={filters.within7Days}
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, within7Days: !prev.within7Days }))
                    }
                    className={`min-h-[38px] px-3 py-1.5 text-sm font-medium border rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                      filters.within7Days
                        ? 'bg-[#205441] border-[#205441] text-white'
                        : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622] hover:border-[#205441]'
                    }`}
                  >
                    7 天內截止
                  </button>
                </div>
              </div>

              {/* Mobile Filter Toggle */}
              <div className="md:hidden space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={mobileFiltersExpanded}
                    onClick={() => setMobileFiltersExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-sm font-medium bg-[#FFFFFF] border border-[#DCDAD3] rounded text-[#202622] focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer"
                  >
                    <span>
                      適用與時程篩選{activeFilterCount > 0 ? `（已選 ${activeFilterCount}）` : ''}
                    </span>
                    {mobileFiltersExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {hasAnyFilterOrQuery && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="min-h-[40px] px-3 py-1.5 text-sm font-medium text-[#205441] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer"
                    >
                      清除篩選
                    </button>
                  )}
                </div>

                {mobileFiltersExpanded && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      aria-pressed={filters.nptuRelated}
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, nptuRelated: !prev.nptuRelated }))
                      }
                      className={`min-h-[38px] px-3 py-1.5 text-sm font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer ${
                        filters.nptuRelated
                          ? 'bg-[#205441] border-[#205441] text-white'
                          : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622]'
                      }`}
                    >
                      屏大
                    </button>

                    <button
                      type="button"
                      aria-pressed={filters.crossSchool}
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, crossSchool: !prev.crossSchool }))
                      }
                      className={`min-h-[38px] px-3 py-1.5 text-sm font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer ${
                        filters.crossSchool
                          ? 'bg-[#205441] border-[#205441] text-white'
                          : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622]'
                      }`}
                    >
                      不限學校
                    </button>

                    <button
                      type="button"
                      aria-pressed={filters.within7Days}
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, within7Days: !prev.within7Days }))
                      }
                      className={`min-h-[38px] px-3 py-1.5 text-sm font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer ${
                        filters.within7Days
                          ? 'bg-[#205441] border-[#205441] text-white'
                          : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622]'
                      }`}
                    >
                      7 天內截止
                    </button>
                  </div>
                )}
              </div>

              {/* Explicit Active Conditions Bar & One-Click Clear */}
              {hasAnyFilterOrQuery && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#FFFFFF] border border-[#DCDAD3] rounded text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#202622] min-w-0">
                    <span className="text-xs font-semibold text-[#545D57]">目前條件：</span>
                    {selectedConditionLabels.map((label, idx) => (
                      <React.Fragment key={label}>
                        {idx > 0 && (
                          <span aria-hidden="true" className="text-[#545D57]">
                            ·
                          </span>
                        )}
                        <span className="font-medium text-[#205441] break-words">{label}</span>
                      </React.Fragment>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="text-xs font-semibold text-[#205441] hover:text-[#173F30] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap"
                  >
                    清除篩選
                  </button>
                </div>
              )}
            </div>

            {/* 3. Result Count, Non-blocking Sync Indicator & Sort Control */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#DCDAD3] mb-2.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#545D57] tabular-nums">
                <span>
                  目前共 <strong className="font-bold text-[#202622]">{filteredAndSorted.length}</strong>{' '}
                  筆結果（首批收錄 {INITIAL_OPPORTUNITIES.length} 筆）
                </span>
                {statusLoading && (
                  <span role="status" className="text-xs text-[#545D57]">
                    · 同步伺服器資料中…
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 max-w-full">
                <label htmlFor="sort-select" className="text-xs font-medium text-[#545D57] whitespace-nowrap">
                  排序：
                </label>
                <select
                  id="sort-select"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="min-h-[36px] max-w-full px-2.5 py-1 text-sm font-medium bg-[#FFFFFF] border border-[#DCDAD3] rounded text-[#202622] focus:outline-none focus:border-[#205441] cursor-pointer"
                >
                  <option value="deadline_asc">截止日最近（缺截止日排後）</option>
                  <option value="default_order">收錄預設順序</option>
                </select>
              </div>
            </div>

            {/* Fetch Failure Banner (non-blocking for static 33 items) */}
            {fetchError && (
              <div
                role="alert"
                className="mb-3 px-4 py-2.5 bg-[#FFF7F5] border border-[#9A3412] rounded flex flex-wrap items-center justify-between gap-3 text-sm text-[#9A3412]"
              >
                <span>資料同步異常：{fetchError}（目前仍可瀏覽本機收錄之 33 筆資料）</span>
                <button
                  type="button"
                  onClick={loadServerData}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-semibold border border-[#9A3412] bg-[#FFFFFF] text-[#9A3412] rounded hover:bg-[#9A3412] hover:text-white focus-visible:outline-2 focus-visible:outline-[#9A3412] cursor-pointer whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>重新載入</span>
                </button>
              </div>
            )}

            {/* 4. Column-Aligned Announcement List or Empty State */}
            {filteredAndSorted.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded px-6 py-12 text-center">
                <p className="m-0 text-base font-semibold text-[#202622]">
                  找不到符合條件的機會
                </p>
                <p className="mt-1.5 mb-5 text-sm text-[#545D57]">
                  可嘗試調整關鍵字，或重設分類、適用對象與截止日條件。
                </p>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center justify-center min-h-[40px] px-5 py-2 text-sm font-medium bg-[#205441] text-white rounded hover:bg-[#173F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
                >
                  清除篩選
                </button>
              </div>
            ) : (
              <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded overflow-hidden">
                {/* Desktop Column Header: 類別 | 標題與發布單位 | 日期與日期類型 | 收藏 */}
                <div className="hidden md:grid md:grid-cols-[84px_minmax(0,1fr)_224px_116px] md:gap-5 px-6 py-2.5 bg-[#F2F1EC] border-b border-[#DCDAD3] text-xs font-semibold text-[#545D57]">
                  <div>類別</div>
                  <div>標題與發布單位</div>
                  <div>日期與日期類型</div>
                  <div className="text-right pr-2">收藏</div>
                </div>

                <div className="divide-y divide-[#DCDAD3]">
                  {filteredAndSorted.map((ev) => {
                    const bm = bookmarkMap.get(ev.opportunity.id);
                    return (
                      <OpportunityListRow
                        key={ev.opportunity.id}
                        evaluated={ev}
                        isBookmarked={Boolean(bm)}
                        bookmarkStatus={bm?.status}
                        onOpenDetail={handleOpenDetail}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {page === 'bookmarks' && (
          <BookmarksView
            bookmarks={bookmarks}
            allOpportunities={allOpportunities}
            referenceDateStr={referenceDateStr}
            onOpenDetail={handleOpenDetail}
            onRemoveBookmark={handleToggleBookmark}
            onChangeStatus={handleChangeBookmarkStatus}
            onGoExplore={() => setPage('index')}
          />
        )}

        {page === 'records' && (
          <RecordsView
            formalCount={formalOpportunities.length}
            demoOpportunities={demoOpportunities}
            demoScanLogs={demoScanLogs}
            lastDemoScanAt={lastDemoScanAt}
            formalLogs={formalLogs}
            pendingOpportunities={pendingOpportunities}
            serviceStatus={serviceStatus}
            statusLoading={statusLoading}
            dateMode={dateMode}
            onChangeDateMode={setDateMode}
            onRunDemoScan={handleRunDemoScan}
            onResetDemo={handleResetDemo}
            onOpenDetail={handleOpenDetail}
            onFormalScanCompleted={loadServerData}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="bg-[#FFFFFF] border-t border-[#DCDAD3] mt-auto">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#545D57]">
          <p className="m-0">
            學生期末專題｜首批資料整理於 2026/12/15｜申請資格與時程以原公告為準
          </p>
          <p className="m-0 tabular-nums">
            {dateMode === 'demo'
              ? '展示基準日 2026/12/16（Asia/Taipei）'
              : `正式基準日 ${referenceDateStr.replace(/-/g, '/')}（Asia/Taipei）`}
          </p>
        </div>
      </footer>

      {/* Detail Dialog */}
      <OpportunityDetailModal
        opportunity={selectedOpportunity}
        allOpportunities={allOpportunities}
        isBookmarked={selectedOpportunity ? bookmarkMap.has(selectedOpportunity.id) : false}
        bookmarkStatus={
          selectedOpportunity ? bookmarkMap.get(selectedOpportunity.id)?.status ?? null : null
        }
        onClose={handleCloseDetail}
        onSelectRelated={(id) => setSelectedOpportunityId(id)}
        onToggleBookmark={handleToggleBookmark}
        onChangeBookmarkStatus={handleChangeBookmarkStatus}
      />
    </div>
  );
}
