import React, { useEffect, useRef } from 'react';
import { Bookmark, ExternalLink, X } from 'lucide-react';
import type { BookmarkProgress, Opportunity } from '../types/opportunity.ts';
import {
  CATEGORY_LABELS,
  formatDeadlineFull,
  getDeadlineTimestampMs,
} from '../utils/opportunityLogic.ts';

interface OpportunityDetailModalProps {
  opportunity: Opportunity | null;
  allOpportunities: Opportunity[];
  isBookmarked: boolean;
  bookmarkStatus: BookmarkProgress | null;
  onClose: () => void;
  onSelectRelated: (oppId: string) => void;
  onToggleBookmark: (oppId: string) => void;
  onChangeBookmarkStatus: (oppId: string, status: BookmarkProgress) => void;
}

const PROGRESS_OPTIONS: BookmarkProgress[] = ['想申請', '準備中', '已送出'];

export const OpportunityDetailModal: React.FC<OpportunityDetailModalProps> = ({
  opportunity,
  allOpportunities,
  isBookmarked,
  bookmarkStatus,
  onClose,
  onSelectRelated,
  onToggleBookmark,
  onChangeBookmarkStatus,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!opportunity) return;

    // Move keyboard focus into the dialog on open
    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [opportunity, onClose]);

  if (!opportunity) return null;

  const sortedDeadlines = opportunity.deadlines
    .slice()
    .sort((a, b) => getDeadlineTimestampMs(a) - getDeadlineTimestampMs(b));

  const relatedItems = (opportunity.relatedIds ?? [])
    .map((id) => allOpportunities.find((item) => item.id === id))
    .filter((item): item is Opportunity => Boolean(item));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#202622]/45 p-0 sm:p-6 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="opportunity-detail-title"
        className="w-full max-w-[740px] min-h-screen sm:min-h-0 bg-[#FFFFFF] border-0 sm:border sm:border-[#DCE2DE] sm:rounded-md my-0 sm:my-6 text-[#202622]"
      >
        {/* Top bar inside dialog */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 py-5 border-b border-[#DCE2DE]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#555F59]">
              <span className="font-semibold text-[#205441]">
                {CATEGORY_LABELS[opportunity.category]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{opportunity.sourceRelation}</span>
              <span aria-hidden="true">·</span>
              <span>{opportunity.eligibilityScope}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">編號 {opportunity.id}</span>
              {opportunity.isDemo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#205441]">展示資料</span>
                </>
              )}
            </div>

            <h2
              id="opportunity-detail-title"
              className="mt-1.5 mb-0 text-[22px] sm:text-[24px] font-bold leading-snug text-[#202622] break-words"
            >
              {opportunity.title}
            </h2>

            <div className="mt-1.5 text-sm text-[#555F59]">
              {opportunity.organizer} · {opportunity.domainLocation}
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="關閉詳情"
            className="shrink-0 inline-flex items-center justify-center w-10 h-10 border border-[#DCE2DE] rounded text-[#202622] hover:border-[#205441] hover:text-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Bookmark & Progress bar */}
        <div className="px-5 sm:px-7 py-3.5 bg-[#F6F7F5] border-b border-[#DCE2DE] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleBookmark(opportunity.id)}
              aria-pressed={isBookmarked}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-sm font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap ${
                isBookmarked
                  ? 'border-[#205441] bg-[#205441] text-white hover:bg-[#184031]'
                  : 'border-[#DCE2DE] bg-[#FFFFFF] text-[#202622] hover:border-[#205441]'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={isBookmarked ? 'currentColor' : 'none'} />
              <span>{isBookmarked ? '已收藏（點擊取消）' : '加入我的收藏'}</span>
            </button>
          </div>

          {isBookmarked && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="申請進度">
              <span className="text-xs text-[#555F59] mr-1">進度：</span>
              {PROGRESS_OPTIONS.map((opt) => {
                const active = bookmarkStatus === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeBookmarkStatus(opportunity.id, opt)}
                    className={`min-h-[36px] px-3 py-1 text-xs font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[#205441] bg-[#205441] text-white'
                        : 'border-[#DCE2DE] bg-[#FFFFFF] text-[#202622] hover:border-[#205441]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Body sections in strict required order */}
        <div className="divide-y divide-[#DCE2DE] px-5 sm:px-7">
          {/* 1. 誰可以申請 */}
          <section className="py-5">
            <h3 className="m-0 text-sm font-bold text-[#205441] tracking-wide">誰可以申請</h3>
            <div className="mt-2.5 space-y-2 text-[15px] leading-relaxed text-[#202622]">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-[#555F59]">
                <span>
                  來源關係：<strong className="font-semibold text-[#202622]">{opportunity.sourceRelation}</strong>
                </span>
                <span>
                  可申請範圍：<strong className="font-semibold text-[#202622]">{opportunity.eligibilityScope}</strong>
                </span>
              </div>
              <p className="m-0 break-words">
                {opportunity.eligibilityDetail || '請查簡章'}
              </p>
            </div>
          </section>

          {/* 2. 重要日期 */}
          <section className="py-5">
            <h3 className="m-0 text-sm font-bold text-[#205441] tracking-wide">重要日期</h3>
            {sortedDeadlines.length > 0 ? (
              <ol className="mt-3 mb-0 p-0 list-none space-y-3">
                {sortedDeadlines.map((d, idx) => (
                  <li
                    key={`${d.date}-${d.stageType}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 pb-3 border-b border-[#EEF1EF] last:border-b-0 last:pb-0"
                  >
                    <div className="sm:w-[170px] shrink-0 font-bold text-[15px] text-[#202622] tabular-nums">
                      {formatDeadlineFull(d)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-[15px] text-[#202622]">{d.label}</span>
                        <span className="text-xs font-medium text-[#205441]">
                          [{d.stageType}]
                        </span>
                        {d.audience !== 'student' && (
                          <span className="text-xs text-[#555F59]">
                            （非學生個人期限，僅供參考）
                          </span>
                        )}
                      </div>
                      {d.note && <p className="mt-0.5 mb-0 text-xs text-[#555F59]">{d.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2.5 mb-0 text-[15px] text-[#202622]">
                {opportunity.statusKind === 'ongoing'
                  ? '持續招募中，實際收件截止時間請查原公告。'
                  : opportunity.statusKind === 'historical'
                    ? '此為歷屆案例參考，無當年度申請期限，請查簡章或改看最新梯次。'
                    : opportunity.statusKind === 'program_info'
                      ? '計畫資訊，學生補助與申請期限請查簡章。'
                      : '期限未確認，請查簡章或原公告。'}
              </p>
            )}

            {opportunity.publishedDate && (
              <p className="mt-2.5 mb-0 text-xs text-[#555F59] tabular-nums">
                原公告日期：{opportunity.publishedDate}
              </p>
            )}
          </section>

          {/* 3. 申請第一步 */}
          <section className="py-5">
            <h3 className="m-0 text-sm font-bold text-[#205441] tracking-wide">申請第一步</h3>
            <p className="mt-2.5 mb-0 text-[15px] leading-relaxed text-[#202622] break-words">
              {opportunity.nextStep || '請查簡章'}
            </p>

            {relatedItems.length > 0 && (
              <div className="mt-4 pt-3 border-t border-[#EEF1EF]">
                <div className="text-xs font-medium text-[#555F59] mb-2">關聯校內公告與補助：</div>
                <div className="flex flex-wrap gap-2">
                  {relatedItems.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onSelectRelated(rel.id)}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-sm font-medium text-[#205441] bg-[#F6F7F5] border border-[#DCE2DE] rounded hover:border-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer text-left"
                    >
                      <span className="tabular-nums font-semibold">{rel.id}</span>
                      <span>{rel.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 4. 公告來源 */}
          <section className="py-5">
            <h3 className="m-0 text-sm font-bold text-[#205441] tracking-wide">公告來源</h3>
            {opportunity.sources.length > 0 ? (
              <ul className="mt-3 mb-0 p-0 list-none space-y-2.5">
                {opportunity.sources.map((src, idx) => (
                  <li key={`${src.url}-${idx}`} className="flex flex-col gap-0.5">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#205441] underline underline-offset-4 hover:text-[#184031] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] break-all w-fit"
                    >
                      <span>{src.name}</span>
                      <ExternalLink className="w-4 h-4 shrink-0" />
                    </a>
                    <div className="text-xs text-[#555F59]">用途：{src.purpose || '請查簡章'}</div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2.5 mb-0 text-[15px] text-[#555F59]">請查簡章</p>
            )}

            {opportunity.lastCheckedAt && (
              <div className="mt-3 pt-3 border-t border-[#EEF1EF] text-xs text-[#555F59] tabular-nums">
                最後查核時間：{opportunity.lastCheckedAt}
              </div>
            )}

            {opportunity.changeLog && opportunity.changeLog.length > 0 && (
              <div className="mt-3 pt-3 border-t border-[#EEF1EF]">
                <div className="text-xs font-semibold text-[#202622] mb-1">變更紀錄</div>
                <ul className="m-0 p-0 list-none space-y-1 text-xs text-[#555F59]">
                  {opportunity.changeLog.map((log, i) => (
                    <li key={i} className="tabular-nums">
                      {log.changedAt} — {log.summary}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-7 py-4 border-t border-[#DCE2DE] bg-[#F6F7F5] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 py-2 text-sm font-medium bg-[#FFFFFF] border border-[#DCE2DE] rounded text-[#202622] hover:border-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
          >
            關閉（Esc）
          </button>
        </div>
      </div>
    </div>
  );
};
