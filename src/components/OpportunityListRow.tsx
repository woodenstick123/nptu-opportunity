import React from 'react';
import { Bookmark } from 'lucide-react';
import type { EvaluatedOpportunity } from '../utils/opportunityLogic.ts';
import { formatMonthDay } from '../utils/opportunityLogic.ts';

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
  const {
    opportunity: opp,
    nearestStudentDeadline,
    allStudentExpired,
    isHistoricalOrExpired,
    isWithin7Days,
    daysUntilDeadline,
  } = evaluated;

  const renderDateMain = () => {
    if (nearestStudentDeadline) {
      const md = formatMonthDay(nearestStudentDeadline.date);
      return (
        <>
          <div className="text-[22px] md:text-[24px] font-bold leading-none tracking-tight text-[#202622] tabular-nums">
            {md}
          </div>
          {!nearestStudentDeadline.dateOnly && nearestStudentDeadline.time && (
            <div className="text-xs text-[#555F59] mt-1 tabular-nums">
              {nearestStudentDeadline.time} 止
            </div>
          )}
          <div className="text-xs text-[#555F59] mt-0.5">
            {nearestStudentDeadline.shortLabel}
          </div>
          {isWithin7Days && daysUntilDeadline !== null && (
            <div className="text-xs font-semibold text-[#205441] mt-1">
              {daysUntilDeadline === 0 ? '今日截止・7 天內' : `剩 ${daysUntilDeadline} 天・7 天內`}
            </div>
          )}
        </>
      );
    }

    if (opp.statusKind === 'ongoing') {
      return (
        <>
          <div className="text-[18px] font-bold leading-snug text-[#205441]">持續招募</div>
          <div className="text-xs text-[#555F59] mt-0.5">依官網公告</div>
        </>
      );
    }

    if (isHistoricalOrExpired) {
      const lastDeadline = opp.deadlines[opp.deadlines.length - 1];
      if (allStudentExpired && lastDeadline) {
        return (
          <>
            <div className="text-[20px] md:text-[22px] font-semibold leading-none text-[#6C756F] tabular-nums">
              {formatMonthDay(lastDeadline.date)}
            </div>
            <div className="text-xs font-medium text-[#6C756F] mt-1">已截止</div>
          </>
        );
      }
      return (
        <>
          <div className="text-[16px] font-semibold leading-snug text-[#6C756F]">歷屆參考</div>
          <div className="text-xs text-[#6C756F] mt-0.5">過往案例</div>
        </>
      );
    }

    if (opp.statusKind === 'program_info') {
      const hasFacultyStage = opp.deadlines.some(
        (d) => d.audience === 'faculty' || d.audience === 'college'
      );
      return (
        <>
          <div className="text-[16px] font-semibold leading-snug text-[#202622]">計畫資訊</div>
          <div className="text-xs text-[#555F59] mt-0.5">
            {hasFacultyStage ? '師長提案／推薦' : '依校內簡章'}
          </div>
        </>
      );
    }

    return (
      <>
        <div className="text-[16px] font-semibold leading-snug text-[#555F59]">待確認</div>
        <div className="text-xs text-[#555F59] mt-0.5">期限請查原公告</div>
      </>
    );
  };

  const renderMobileDateInline = () => {
    if (nearestStudentDeadline) {
      const md = formatMonthDay(nearestStudentDeadline.date);
      const timePart =
        !nearestStudentDeadline.dateOnly && nearestStudentDeadline.time
          ? ` ${nearestStudentDeadline.time}`
          : '';
      return (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[18px] font-bold text-[#202622] tabular-nums">
            {md}
            {timePart}
          </span>
          <span className="text-xs text-[#555F59]">{nearestStudentDeadline.shortLabel}</span>
          {isWithin7Days && daysUntilDeadline !== null && (
            <span className="text-xs font-semibold text-[#205441]">
              {daysUntilDeadline === 0 ? '今日截止・7 天內' : `剩 ${daysUntilDeadline} 天`}
            </span>
          )}
        </div>
      );
    }

    if (opp.statusKind === 'ongoing') {
      return <span className="text-sm font-semibold text-[#205441]">持續招募 · 依官網公告</span>;
    }

    if (isHistoricalOrExpired) {
      const lastDeadline = opp.deadlines[opp.deadlines.length - 1];
      if (allStudentExpired && lastDeadline) {
        return (
          <span className="text-sm font-medium text-[#6C756F] tabular-nums">
            {formatMonthDay(lastDeadline.date)} 已截止
          </span>
        );
      }
      return <span className="text-sm font-medium text-[#6C756F]">歷屆參考</span>;
    }

    if (opp.statusKind === 'program_info') {
      const hasFacultyStage = opp.deadlines.some(
        (d) => d.audience === 'faculty' || d.audience === 'college'
      );
      return (
        <span className="text-sm font-semibold text-[#202622]">
          計畫資訊 · {hasFacultyStage ? '師長提案／推薦' : '依校內簡章'}
        </span>
      );
    }

    return <span className="text-sm font-medium text-[#555F59]">期限請查原公告</span>;
  };

  return (
    <article
      className={`py-4 md:py-5 px-4 sm:px-6 transition-colors ${
        isHistoricalOrExpired ? 'bg-[#FAFBF9]' : 'bg-[#FFFFFF]'
      }`}
    >
      {/* Mobile Header Row: Date above title + Bookmark */}
      <div className="flex items-start justify-between gap-3 md:hidden mb-2">
        <div className="min-w-0">{renderMobileDateInline()}</div>
        <button
          type="button"
          onClick={() => onToggleBookmark(opp.id)}
          aria-pressed={isBookmarked}
          aria-label={isBookmarked ? `取消收藏 ${opp.title}` : `收藏 ${opp.title}`}
          className={`shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] whitespace-nowrap ${
            isBookmarked
              ? 'border-[#205441] bg-[#205441] text-white'
              : 'border-[#DCE2DE] bg-[#FFFFFF] text-[#202622] hover:border-[#205441]'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
          <span>{isBookmarked ? bookmarkStatus || '已收藏' : '收藏'}</span>
        </button>
      </div>

      {/* Desktop 3-column aligned grid / Mobile single column */}
      <div className="md:grid md:grid-cols-[120px_minmax(0,1fr)_auto] md:items-start md:gap-6">
        {/* Left column (120px): Deadline */}
        <div className="hidden md:block w-[120px] shrink-0 pt-0.5">{renderDateMain()}</div>

        {/* Middle column: Title + 1-line summary + relation tags */}
        <div className="min-w-0">
          <h2 className="m-0 text-[17px] leading-snug font-semibold text-[#202622]">
            <button
              type="button"
              onClick={(e) => onOpenDetail(opp.id, e.currentTarget)}
              className="text-left break-words hover:text-[#205441] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
            >
              {opp.title}
            </button>
          </h2>

          <p className="mt-1 mb-0 text-[15px] leading-relaxed text-[#3B443F] break-words">
            {opp.summaryLine}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#555F59]">
            <span className="font-medium text-[#202622]">{opp.sourceRelation}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-[#205441]">{opp.eligibilityScope}</span>
            <span aria-hidden="true">·</span>
            <span>{opp.domainLocation}</span>
            {opp.isDemo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#205441]">展示資料</span>
              </>
            )}
          </div>
        </div>

        {/* Right column (Desktop): Bookmark button */}
        <div className="hidden md:flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={() => onToggleBookmark(opp.id)}
            aria-pressed={isBookmarked}
            aria-label={isBookmarked ? `取消收藏 ${opp.title}` : `收藏 ${opp.title}`}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-sm font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] whitespace-nowrap shrink-0 cursor-pointer ${
              isBookmarked
                ? 'border-[#205441] bg-[#205441] text-white hover:bg-[#184031]'
                : 'border-[#DCE2DE] bg-[#FFFFFF] text-[#202622] hover:border-[#205441] hover:text-[#205441]'
            }`}
          >
            <Bookmark className="w-4 h-4" fill={isBookmarked ? 'currentColor' : 'none'} />
            <span>{isBookmarked ? bookmarkStatus || '已收藏' : '收藏'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
