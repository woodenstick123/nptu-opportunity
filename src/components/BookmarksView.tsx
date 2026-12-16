import React from 'react';
import { Trash2 } from 'lucide-react';
import type { BookmarkEntry, BookmarkProgress, Opportunity } from '../types/opportunity.ts';
import {
  CATEGORY_LABELS,
  evaluateOpportunity,
  getListDateDisplay,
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
      <div className="mb-5">
        <h1
          id="bookmarks-heading"
          className="m-0 text-[24px] sm:text-[28px] font-bold tracking-tight text-[#202622]"
        >
          我的收藏
        </h1>
        <p className="mt-1 mb-0 text-[15px] text-[#545D57]">
          收藏資料以本機瀏覽器儲存，可記錄「想申請／準備中／已送出」進度，重新整理後保留。
        </p>
      </div>

      {resolved.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded px-6 py-12 text-center">
          <p className="m-0 text-base font-semibold text-[#202622]">目前尚未收藏任何機會</p>
          <p className="mt-1.5 mb-5 text-sm text-[#545D57]">
            在機會總覽點擊任一公告右側的「收藏」，即可追蹤截止日並標記申請進度。
          </p>
          <button
            type="button"
            onClick={onGoExplore}
            className="inline-flex items-center justify-center min-h-[42px] px-5 py-2 text-sm font-medium bg-[#205441] text-white rounded hover:bg-[#173F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
          >
            前往機會總覽
          </button>
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded overflow-hidden">
          <div className="hidden md:grid md:grid-cols-[84px_minmax(0,1fr)_220px_280px] md:gap-5 px-6 py-2.5 bg-[#F2F1EC] border-b border-[#DCDAD3] text-xs font-semibold text-[#545D57]">
            <div>類別</div>
            <div>標題與發布單位</div>
            <div>日期與日期類型</div>
            <div className="text-right pr-2">申請進度與操作</div>
          </div>

          <div className="divide-y divide-[#DCDAD3]">
            {resolved.map(({ entry, opportunity }) => {
              const evaluated = evaluateOpportunity(opportunity, referenceDateStr);
              const dateDisplay = getListDateDisplay(evaluated);

              return (
                <article key={entry.id} className="px-4 sm:px-6 py-4">
                  <div className="md:grid md:grid-cols-[84px_minmax(0,1fr)_220px_280px] md:items-start md:gap-5 space-y-3 md:space-y-0">
                    {/* 類別 */}
                    <div className="flex items-center justify-between md:block">
                      <span className="text-sm font-semibold text-[#205441]">
                        {CATEGORY_LABELS[opportunity.category]}
                      </span>
                      <span className="md:hidden text-xs tabular-nums text-[#545D57]">
                        {dateDisplay.primaryText} · {dateDisplay.dateTypeText}
                      </span>
                    </div>

                    {/* 標題與發布單位 */}
                    <div className="min-w-0">
                      <h2 className="m-0 text-[16px] sm:text-[17px] font-semibold text-[#202622]">
                        <button
                          type="button"
                          onClick={(e) => onOpenDetail(opportunity.id, e.currentTarget)}
                          className="text-left break-words hover:text-[#205441] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
                        >
                          {opportunity.title}
                        </button>
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#545D57]">
                        <span className="font-medium text-[#202622]">{opportunity.organizer}</span>
                        <span aria-hidden="true">·</span>
                        <span>{opportunity.sourceRelation}</span>
                        {opportunity.isDemo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#205441]">展示資料</span>
                          </>
                        )}
                      </div>
                      <p className="mt-1 mb-0 text-sm text-[#434B46] break-words">
                        {opportunity.summaryLine}
                      </p>
                    </div>

                    {/* 日期與日期類型 (Desktop) */}
                    <div className="hidden md:block pt-0.5">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span
                          className={`text-[15px] font-bold tabular-nums ${
                            dateDisplay.hasExplicitStudentDeadline
                              ? 'text-[#202622]'
                              : 'text-[#545D57] font-semibold'
                          }`}
                        >
                          {dateDisplay.primaryText}
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            dateDisplay.hasExplicitStudentDeadline
                              ? 'text-[#205441]'
                              : 'text-[#545D57]'
                          }`}
                        >
                          {dateDisplay.dateTypeText}
                        </span>
                      </div>
                      {dateDisplay.urgencyText && (
                        <div className="mt-0.5 text-xs font-semibold text-[#205441] tabular-nums">
                          {dateDisplay.urgencyText}
                        </div>
                      )}
                      {dateDisplay.secondaryText && (
                        <div className="mt-0.5 text-xs text-[#545D57] tabular-nums">
                          {dateDisplay.secondaryText}
                        </div>
                      )}
                    </div>

                    {/* 進度與移除 */}
                    <div className="flex flex-wrap md:justify-end items-center gap-2 shrink-0">
                      <div
                        className="inline-flex border border-[#DCDAD3] rounded overflow-hidden"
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
                              className={`min-h-[38px] px-2.5 py-1 text-xs font-medium transition-colors border-r last:border-r-0 border-[#DCDAD3] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bg-[#205441] text-white'
                                  : 'bg-[#FFFFFF] text-[#202622] hover:bg-[#F7F6F2]'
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
                        className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1 text-xs font-medium border border-[#DCDAD3] rounded text-[#545D57] hover:text-[#202622] hover:border-[#202622] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>移除</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
