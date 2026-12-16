import React from 'react';
import { Bookmark } from 'lucide-react';
import type { EvaluatedOpportunity } from '../utils/opportunityLogic.ts';
import { CATEGORY_LABELS, getListDateDisplay } from '../utils/opportunityLogic.ts';

interface OpportunityListRowProps {
  evaluated: EvaluatedOpportunity;
  isBookmarked: boolean;
  bookmarkStatus?: string;
  onOpenDetail: (oppId: string, triggerEl: HTMLElement | null) => void;
  onToggleBookmark: (oppId: string) => void;
}

export const OpportunityListRow: React.FC<OpportunityListRowProps> = ({
  evaluated,
  isBookmarked,
  bookmarkStatus,
  onOpenDetail,
  onToggleBookmark,
}) => {
  const { opportunity: opp, isHistoricalOrExpired } = evaluated;
  const dateDisplay = getListDateDisplay(evaluated);

  const renderDateBlock = () => (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span
          className={`text-[15px] font-bold leading-snug tabular-nums ${
            dateDisplay.hasExplicitStudentDeadline
              ? 'text-[#202622]'
              : 'text-[#545D57] font-semibold'
          }`}
        >
          {dateDisplay.primaryText}
        </span>
        <span
          className={`text-xs font-medium ${
            dateDisplay.hasExplicitStudentDeadline ? 'text-[#205441]' : 'text-[#545D57]'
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
        <div className="mt-0.5 text-xs text-[#545D57] leading-snug tabular-nums break-words">
          {dateDisplay.secondaryText}
        </div>
      )}
    </div>
  );

  return (
    <article
      className={`px-4 sm:px-6 py-4 transition-colors ${
        isHistoricalOrExpired ? 'bg-[#FAF9F5]' : 'bg-[#FFFFFF] hover:bg-[#FAF9F5]/70'
      }`}
    >
      {/* Mobile Header (< md): Category + Date & Type + Bookmark */}
      <div className="flex items-start justify-between gap-3 md:hidden mb-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-bold text-[#205441]">{CATEGORY_LABELS[opp.category]}</span>
            <span aria-hidden="true" className="text-[#545D57]">
              ·
            </span>
            <span className="text-[#545D57]">{opp.sourceRelation}</span>
            {opp.isDemo && (
              <>
                <span aria-hidden="true" className="text-[#545D57]">
                  ·
                </span>
                <span className="font-semibold text-[#205441]">展示資料</span>
              </>
            )}
          </div>
          {renderDateBlock()}
        </div>

        <button
          type="button"
          onClick={() => onToggleBookmark(opp.id)}
          aria-pressed={isBookmarked}
          aria-label={isBookmarked ? `取消收藏 ${opp.title}` : `收藏 ${opp.title}`}
          className={`shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] whitespace-nowrap cursor-pointer ${
            isBookmarked
              ? 'border-[#205441] bg-[#205441] text-white'
              : 'border-[#DCDAD3] bg-[#FFFFFF] text-[#202622] hover:border-[#205441]'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
          <span>{isBookmarked ? bookmarkStatus || '已收藏' : '收藏'}</span>
        </button>
      </div>

      {/* Desktop 4-column aligned index: 類別 | 標題與發布單位 | 日期與日期類型 | 收藏控制 */}
      <div className="md:grid md:grid-cols-[84px_minmax(0,1fr)_224px_116px] md:items-start md:gap-5">
        {/* Column 1: 類別 */}
        <div className="hidden md:block pt-0.5">
          <div className="text-sm font-semibold text-[#205441]">
            {CATEGORY_LABELS[opp.category]}
          </div>
          {opp.isDemo && (
            <div className="mt-0.5 text-[11px] font-semibold text-[#205441]">展示資料</div>
          )}
        </div>

        {/* Column 2: 標題與發布單位 */}
        <div className="min-w-0">
          <h2 className="m-0 text-[16px] sm:text-[17px] leading-snug font-semibold text-[#202622]">
            <button
              type="button"
              onClick={(e) => onOpenDetail(opp.id, e.currentTarget)}
              className="max-w-full text-left break-words hover:text-[#205441] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
            >
              {opp.title}
            </button>
          </h2>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#545D57]">
            <span className="font-medium text-[#202622]">{opp.organizer}</span>
            <span aria-hidden="true">·</span>
            <span>{opp.sourceRelation}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-[#205441]">{opp.eligibilityScope}</span>
            <span aria-hidden="true">·</span>
            <span>{opp.domainLocation}</span>
          </div>

          <p className="mt-1 mb-0 text-sm leading-relaxed text-[#434B46] break-words">
            {opp.summaryLine}
          </p>
        </div>

        {/* Column 3: 日期與日期類型 */}
        <div className="hidden md:block pt-0.5">{renderDateBlock()}</div>

        {/* Column 4: 收藏控制 */}
        <div className="hidden md:flex items-start justify-end pt-0.5">
          <button
            type="button"
            onClick={() => onToggleBookmark(opp.id)}
            aria-pressed={isBookmarked}
            aria-label={isBookmarked ? `取消收藏 ${opp.title}` : `收藏 ${opp.title}`}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] min-w-[92px] px-3 py-1.5 text-sm font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] whitespace-nowrap shrink-0 cursor-pointer ${
              isBookmarked
                ? 'border-[#205441] bg-[#205441] text-white hover:bg-[#173F30]'
                : 'border-[#DCDAD3] bg-[#FFFFFF] text-[#202622] hover:border-[#205441] hover:text-[#205441]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
            <span>{isBookmarked ? bookmarkStatus || '已收藏' : '收藏'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
