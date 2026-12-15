import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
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
} from './utils/opportunityLogic.ts';

type AppPage = 'index' | 'bookmarks' | 'records';

const DEMO_ITEMS_KEY = 'nptu_demo_opportunities_v1';
const DEMO_LOGS_KEY = 'nptu_demo_scan_logs_v1';
const DEMO_LAST_SCAN_KEY = 'nptu_demo_last_scan_v1';

const CATEGORY_ORDER: Array<OpportunityCategory | 'all'> = [
  'all',
  'internship',
  'competition',
  'xuehai',
  'exchange',
];

export default function App() {
  const [page, setPage] = useState<AppPage>('index');

  // Formal opportunities start immediately from the 33 static seed items so first paint is never blocked
  const [formalOpportunities, setFormalOpportunities] = useState<Opportunity[]>(INITIAL_OPPORTUNITIES);
  const [pendingOpportunities, setPendingOpportunities] = useState<Opportunity[]>([]);
  const [formalLogs, setFormalLogs] = useState<ScanLogEntry[]>([]);
  const [serviceStatus, setServiceStatus] = useState<FormalServiceStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState<boolean>(true);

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

  // Filters
  const [filters, setFilters] = useState<FilterState>({
    category: 'all',
    query: '',
    nptuRelated: false,
    crossSchool: false,
    within7Days: false,
  });
  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState<boolean>(false);

  // Bookmarks
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(() => loadBookmarksFromStorage());

  // Detail Modal state & focus restoration
  const [selectedOpportunityId, setSelectedOpportunityId] = useState<string | null>(null);
  const returnFocusElRef = useRef<HTMLElement | null>(null);

  const loadServerData = useCallback(async () => {
    setStatusLoading(true);
    try {
      const [oppResp, statusResp] = await Promise.all([
        fetch('/api/opportunities'),
        fetch('/api/admin/status'),
      ]);

      if (oppResp.ok) {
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
      }

      if (statusResp.ok) {
        const statusData = (await statusResp.json()) as FormalServiceStatus;
        setServiceStatus(statusData);
      }
    } catch {
      // Preview continues smoothly with static 33 items when server endpoints are unavailable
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
      xuehai: 0,
      exchange: 0,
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
    return sortEvaluatedOpportunities(matching);
  }, [evaluatedAll, filters]);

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
    if (triggerEl) {
      returnFocusElRef.current = triggerEl;
    }
    setSelectedOpportunityId(oppId);
  };

  const handleCloseDetail = useCallback(() => {
    setSelectedOpportunityId(null);
    const elToRestore = returnFocusElRef.current;
    if (elToRestore && document.contains(elToRestore)) {
      window.setTimeout(() => {
        elToRestore.focus();
      }, 0);
    }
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
    <div className="min-h-screen flex flex-col bg-[#F6F7F5] text-[#202622]">
      {/* Top Navigation Bar */}
      <header className="bg-[#FFFFFF] border-b border-[#DCE2DE]">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setPage('index')}
            className="text-[18px] font-bold tracking-tight text-[#202622] hover:text-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] whitespace-nowrap shrink-0 cursor-pointer"
          >
            屏大機會站
          </button>

          <nav aria-label="主要導覽" className="flex items-center gap-4 sm:gap-7">
            <button
              type="button"
              onClick={() => setPage('index')}
              aria-current={page === 'index' ? 'page' : undefined}
              className={`min-h-[40px] px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                page === 'index'
                  ? 'border-[#205441] text-[#205441] font-semibold'
                  : 'border-transparent text-[#555F59] hover:text-[#202622]'
              }`}
            >
              機會總覽
            </button>

            <button
              type="button"
              onClick={() => setPage('bookmarks')}
              aria-current={page === 'bookmarks' ? 'page' : undefined}
              className={`min-h-[40px] px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer tabular-nums ${
                page === 'bookmarks'
                  ? 'border-[#205441] text-[#205441] font-semibold'
                  : 'border-transparent text-[#555F59] hover:text-[#202622]'
              }`}
            >
              我的收藏 ({bookmarks.length})
            </button>

            <button
              type="button"
              onClick={() => setPage('records')}
              aria-current={page === 'records' ? 'page' : undefined}
              className={`min-h-[40px] px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                page === 'records'
                  ? 'border-[#205441] text-[#205441] font-semibold'
                  : 'border-transparent text-[#555F59] hover:text-[#202622]'
              }`}
            >
              收錄紀錄
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 py-5 sm:py-7">
        {page === 'index' && (
          <section aria-labelledby="index-heading">
            {/* Compact Institutional Title & Count Line */}
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5 mb-4">
              <h1
                id="index-heading"
                className="m-0 text-[26px] md:text-[32px] font-bold leading-tight tracking-tight text-[#202622]"
              >
                實習、交換與競賽
              </h1>
              <div className="text-sm text-[#555F59] tabular-nums">
                <span>首批收錄 {INITIAL_OPPORTUNITIES.length} 筆</span>
                <span aria-hidden="true"> · </span>
                <span>
                  目前結果 <strong className="text-[#202622]">{filteredAndSorted.length}</strong> 筆
                </span>
                {demoOpportunities.length > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-semibold text-[#205441]">
                      含展示資料 {demoOpportunities.length} 筆（正式資料 {formalOpportunities.length} 筆）
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Search Input */}
            <div className="relative mb-3.5">
              <label htmlFor="opportunity-search" className="sr-only">
                搜尋機會名稱、領域、地點、資格與摘要
              </label>
              <Search
                className="w-4 h-4 text-[#555F59] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="opportunity-search"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                placeholder="搜尋名稱、領域、地點、資格與摘要（如：中租、氣候變遷、台北）"
                className="w-full min-h-[44px] pl-10 pr-10 py-2 text-base bg-[#FFFFFF] border border-[#DCE2DE] rounded-md text-[#202622] placeholder:text-[#6C756F] focus:outline-none focus:border-[#205441]"
              />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, query: '' }))}
                  aria-label="清除搜尋文字"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center text-[#555F59] hover:text-[#202622] focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Category Tabs */}
            <div
              role="tablist"
              aria-label="機會分類"
              className="flex flex-wrap items-center gap-2 mb-3"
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
                    className={`min-h-[40px] px-3.5 py-1.5 text-sm font-medium border rounded transition-colors tabular-nums whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                      active
                        ? 'bg-[#205441] border-[#205441] text-white'
                        : 'bg-[#FFFFFF] border-[#DCE2DE] text-[#202622] hover:border-[#205441]'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]} {categoryCounts[cat]}
                  </button>
                );
              })}
            </div>

            {/* Mobile Filter Toggle + Clear */}
            <div className="flex items-center justify-between gap-2 md:hidden mb-3">
              <button
                type="button"
                aria-expanded={mobileFiltersExpanded}
                onClick={() => setMobileFiltersExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-sm font-medium bg-[#FFFFFF] border border-[#DCE2DE] rounded text-[#202622] focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer"
              >
                <span>
                  篩選條件{activeFilterCount > 0 ? `（已選 ${activeFilterCount}）` : ''}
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
                  className="min-h-[40px] px-3 py-1.5 text-sm font-medium text-[#205441] underline underline-offset-4 cursor-pointer"
                >
                  清除條件
                </button>
              )}
            </div>

            {/* Relationship & Deadline Filter Bar (Always visible on desktop, expandable on mobile) */}
            <div
              className={`${
                mobileFiltersExpanded ? 'flex' : 'hidden md:flex'
              } flex-wrap items-center gap-2 mb-4 pb-1`}
            >
              <span className="hidden md:inline text-xs font-medium text-[#555F59] mr-1">
                條件篩選：
              </span>

              <button
                type="button"
                aria-pressed={filters.nptuRelated}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, nptuRelated: !prev.nptuRelated }))
                }
                className={`min-h-[38px] px-3 py-1.5 text-sm font-medium border rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer ${
                  filters.nptuRelated
                    ? 'bg-[#205441] border-[#205441] text-white'
                    : 'bg-[#FFFFFF] border-[#DCE2DE] text-[#202622] hover:border-[#205441]'
                }`}
              >
                屏大相關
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
                    : 'bg-[#FFFFFF] border-[#DCE2DE] text-[#202622] hover:border-[#205441]'
                }`}
              >
                跨校公開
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
                    : 'bg-[#FFFFFF] border-[#DCE2DE] text-[#202622] hover:border-[#205441]'
                }`}
              >
                7 天內截止
              </button>

              {hasAnyFilterOrQuery && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="hidden md:inline-flex items-center min-h-[38px] px-3 py-1.5 text-sm font-medium text-[#205441] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap"
                >
                  一鍵清除
                </button>
              )}
            </div>

            {/* Announcement List */}
            {filteredAndSorted.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#DCE2DE] rounded-md px-6 py-12 text-center">
                <p className="m-0 text-base font-medium text-[#202622]">
                  沒有符合目前條件的公告
                </p>
                <p className="mt-1.5 mb-5 text-sm text-[#555F59]">
                  可嘗試更換關鍵字或重設分類與關係篩選條件。
                </p>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center justify-center min-h-[42px] px-5 py-2 text-sm font-medium bg-[#205441] text-white rounded hover:bg-[#184031] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
                >
                  清除全部條件
                </button>
              </div>
            ) : (
              <div className="bg-[#FFFFFF] border border-[#DCE2DE] rounded-md overflow-hidden">
                {/* Desktop Column Header */}
                <div className="hidden md:grid md:grid-cols-[120px_minmax(0,1fr)_auto] md:gap-6 px-6 py-2.5 bg-[#F6F7F5] border-b border-[#DCE2DE] text-xs font-semibold text-[#555F59]">
                  <div>截止日</div>
                  <div>公告內容</div>
                  <div className="text-right pr-2">收藏</div>
                </div>

                <div className="divide-y divide-[#DCE2DE]">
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
      <footer className="bg-[#FFFFFF] border-t border-[#DCE2DE] mt-auto">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#555F59]">
          <p className="m-0">
            學生期末專題｜首批資料整理於 2026/12/15｜申請資格與時程以原公告為準
          </p>
          <p className="m-0 tabular-nums">
            {dateMode === 'demo'
              ? '展示基準日 2026/12/16'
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
