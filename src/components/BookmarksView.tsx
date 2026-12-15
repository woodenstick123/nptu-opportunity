import React from 'react';
import { Trash2 } from 'lucide-react';
import type { BookmarkEntry, BookmarkProgress, Opportunity } from '../types/opportunity.ts';
import {
  CATEGORY_LABELS,
  evaluateOpportunity,
  formatMonthDay,
} from '../utils/opportunityLogic.ts';

interface BookmarksViewProps {
  bookmarks: BookmarkEntry[];
  allOpportunities: Opportunity[];
  referenceDateStr: string;
  onOpenDetail: (oppId: string, triggerEl: HTMLElement | null) => void;
  onRemoveBookmark: (oppId: string) => void;
  onChangeStatus: (oppId: string, status: BookmarkProgress) => void;
  onGoExplore: () => void;
}

const PROGRESS_OPTIONS: BookmarkProgress[] = ['想申請', '準備中', '已送出'];

export const BookmarksView: React.FC<BookmarksViewProps> = ({
  bookmarks,
  allOpportunities,
  referenceDateStr,
  onOpenDetail,
  onRemoveBookmark,
  onChangeStatus,
  onGoExplore,
}) => {
  const oppMap = new Map<string, Opportunity>(allOpportunities.map((o) => [o.id, o]));

  const resolved = bookmarks
    .map((entry) => ({
      entry,
      opportunity: oppMap.get(entry.id) ?? null,
    }))
    .filter((item): item is { entry: BookmarkEntry; opportunity: Opportunity } =>
      Boolean(item.opportunity)
    );

  return (
    <section aria-labelledby="bookmarks-heading">
      <div className="mb-6">
        <h1
          id="bookmarks-heading"
          className="m-0 text-[26px] md:text-[32px] font-bold tracking-tight text-[#202622]"
        >
          我的收藏
        </h1>
        <p className="mt-1.5 mb-0 text-[15px] text-[#555F59]">
          收藏資料以本機瀏覽器儲存，可記錄「想申請／準備中／已送出」進度，重新整理後保留。
        </p>
      </div>

      {resolved.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#DCE2DE] rounded-md px-6 py-12 text-center">
          <p className="m-0 text-base font-medium text-[#202622]">目前尚未收藏任何機會</p>
          <p className="mt-1.5 mb-5 text-sm text-[#555F59]">
            在首頁點擊任一公告右側的「收藏」，即可追蹤截止日並標記申請進度。
          </p>
          <button
            type="button"
            onClick={onGoExplore}
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 text-sm font-medium bg-[#205441] text-white rounded hover:bg-[#184031] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
          >
            去找機會
          </button>
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#DCE2DE] rounded-md divide-y divide-[#DCE2DE]">
          {resolved.map(({ entry, opportunity }) => {
            const evaluated = evaluateOpportunity(opportunity, referenceDateStr);
            const deadlineLabel = evaluated.nearestStudentDeadline
              ? `${formatMonthDay(evaluated.nearestStudentDeadline.date)} ${evaluated.nearestStudentDeadline.shortLabel}`
              : opportunity.statusSummary;

            return (
              <article key={entry.id} className="p-4 sm:px-6 sm:py-5">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#555F59]">
                      <span className="font-semibold text-[#205441]">
                        {CATEGORY_LABELS[opportunity.category]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-medium text-[#202622]">{deadlineLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{opportunity.sourceRelation}</span>
                      {opportunity.isDemo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#205441]">展示資料</span>
                        </>
                      )}
                    </div>

                    <h2 className="mt-1 mb-0 text-[17px] font-semibold text-[#202622]">
                      <button
                        type="button"
                        onClick={(e) => onOpenDetail(opportunity.id, e.currentTarget)}
                        className="text-left break-words hover:text-[#205441] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
                      >
                        {opportunity.title}
                      </button>
                    </h2>

                    <p className="mt-1 mb-0 text-sm text-[#555F59] break-words">
                      {opportunity.summaryLine}
                    </p>
                  </div>

                  {/* Progress controls & remove button */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div
                      className="inline-flex border border-[#DCE2DE] rounded overflow-hidden"
                      role="group"
                      aria-label={`${opportunity.title} 申請進度`}
                    >
                      {PROGRESS_OPTIONS.map((opt) => {
                        const active = entry.status === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChangeStatus(entry.id, opt)}
                            className={`min-h-[40px] px-3 py-1.5 text-xs font-medium transition-colors border-r last:border-r-0 border-[#DCE2DE] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-[#205441] text-white'
                                : 'bg-[#FFFFFF] text-[#202622] hover:bg-[#F6F7F5]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(entry.id)}
                      aria-label={`取消收藏 ${opportunity.title}`}
                      className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 text-xs font-medium border border-[#DCE2DE] rounded text-[#555F59] hover:text-[#202622] hover:border-[#202622] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>取消收藏</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
