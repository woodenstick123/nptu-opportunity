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
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!opportunity) return;

    overlayRef.current?.scrollTo({ top: 0 });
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

  const primarySource = opportunity.sources[0] ?? null;

  return (
    <div
      ref={overlayRef}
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
        className="w-full max-w-[780px] min-h-screen sm:min-h-0 bg-[#FFFFFF] border-0 sm:border sm:border-[#DCDAD3] sm:rounded-md my-0 sm:my-6 text-[#202622]"
      >
        {/* 1. 標題 */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 pt-5 pb-4 border-b border-[#DCDAD3]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#545D57]">
              <span className="font-semibold text-[#205441]">
                {CATEGORY_LABELS[opportunity.category]}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">編號 {opportunity.id}</span>
              <span aria-hidden="true">·</span>
              <span>{opportunity.domainLocation || '地點未載明'}</span>
              {opportunity.isDemo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#205441]">展示資料</span>
                </>
              )}
            </div>

            <h2
              id="opportunity-detail-title"
              className="mt-1.5 mb-0 text-[22px] sm:text-[25px] font-bold leading-snug text-[#202622] break-words"
            >
              {opportunity.title}
            </h2>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="關閉詳情"
            className="shrink-0 inline-flex items-center justify-center w-10 h-10 border border-[#DCDAD3] rounded text-[#202622] hover:border-[#205441] hover:text-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Primary Action Bar: 「查看官方原文」 (most prominent) + 收藏與申請進度 */}
        <div className="px-5 sm:px-7 py-3.5 bg-[#F7F6F2] border-b border-[#DCDAD3] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {primarySource ? (
              <a
                href={primarySource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#205441] text-white rounded hover:bg-[#173F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] whitespace-nowrap"
              >
                <span>查看官方原文</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            ) : (
              <span className="inline-flex items-center min-h-[42px] px-4 py-2 text-sm font-medium bg-[#ECEAE4] text-[#545D57] rounded">
                官方原文網址未載明
              </span>
            )}

            <button
              type="button"
              onClick={() => onToggleBookmark(opportunity.id)}
              aria-pressed={isBookmarked}
              className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 text-sm font-medium border rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap ${
                isBookmarked
                  ? 'border-[#205441] bg-[#FFFFFF] text-[#205441] font-semibold'
                  : 'border-[#DCDAD3] bg-[#FFFFFF] text-[#202622] hover:border-[#205441]'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={isBookmarked ? 'currentColor' : 'none'} />
              <span>{isBookmarked ? '已收藏' : '收藏'}</span>
            </button>
          </div>

          {isBookmarked && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="申請進度">
              <span className="text-xs text-[#545D57] mr-1">進度：</span>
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
                        : 'border-[#DCDAD3] bg-[#FFFFFF] text-[#202622] hover:border-[#205441]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Body sections in order: 發布單位與來源 → 日期與資格 → 現有摘要 */}
        <div className="divide-y divide-[#DCDAD3] px-5 sm:px-7">
          {/* 2. 發布單位與來源 */}
          <section className="py-5">
            <h3 className="m-0 text-sm font-bold text-[#205441] tracking-wide">發布單位與來源</h3>

            <dl className="mt-3 mb-0 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <div>
                <dt className="inline text-[#545D57]">發布／主辦單位：</dt>
                <dd className="inline m-0 font-semibold text-[#202622]">
                  {opportunity.organizer || '未載明'}
                </dd>
              </div>
              <div>
                <dt className="inline text-[#545D57]">來源關係：</dt>
                <dd className="inline m-0 font-semibold text-[#202622]">
                  {opportunity.sourceRelation}
                </dd>
              </div>
              <div>
                <dt className="inline text-[#545D57]">適用對象：</dt>
                <dd className="inline m-0 font-semibold text-[#202622]">
                  {opportunity.eligibilityScope}
                </dd>
              </div>
              <div>
                <dt className="inline text-[#545D57]">公告日期：</dt>
                <dd className="inline m-0 tabular-nums text-[#202622]">
                  {opportunity.publishedDate || '未載明'}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <div className="text-xs font-medium text-[#545D57] mb-2">官方與相關來源連結：</div>
              {opportunity.sources.length > 0 ? (
                <ul className="m-0 p-0 list-none space-y-2.5">
                  {opportunity.sources.map((src, idx) => (
                    <li
                      key={`${src.url}-${idx}`}
                      className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 pb-2 border-b border-[#EFECE6] last:border-b-0 last:pb-0"
                    >
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#205441] underline underline-offset-4 hover:text-[#173F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] break-all w-fit"
                      >
                        <span>{src.name}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                      <span className="text-xs text-[#545D57]">
                        用途：{src.purpose || '未載明'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-sm text-[#545D57]">未載明</p>
              )}
            </div>

            {opportunity.lastCheckedAt && (
              <div className="mt-3 text-xs text-[#545D57] tabular-nums">
                最後查核時間：{opportunity.lastCheckedAt}
              </div>
            )}
          </section>

          {/* 3. 日期與資格 */}
          <section className="py-5 space-y-4">
            <h3 className="m-0 text-sm font-bold text-[#205441] tracking-wide">日期與資格</h3>

            <div>
              <div className="text-xs font-medium text-[#545D57] mb-2">重要日期與時程類型：</div>
              {sortedDeadlines.length > 0 ? (
                <ol className="m-0 p-0 list-none space-y-2.5">
                  {sortedDeadlines.map((d, idx) => (
                    <li
                      key={`${d.date}-${d.stageType}-${idx}`}
                      className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4 pb-2.5 border-b border-[#EFECE6] last:border-b-0 last:pb-0"
                    >
                      <div className="sm:w-[175px] shrink-0 font-bold text-[15px] text-[#202622] tabular-nums">
                        {formatDeadlineFull(d)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-semibold text-[15px] text-[#202622]">{d.label}</span>
                          <span className="text-xs font-semibold text-[#205441]">
                            {d.stageType}
                          </span>
                          {d.audience !== 'student' && (
                            <span className="text-xs text-[#545D57]">
                              （教師／學院端時程，非學生個人截止）
                            </span>
                          )}
                        </div>
                        {d.note && <p className="mt-0.5 mb-0 text-xs text-[#545D57]">{d.note}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="m-0 text-[15px] text-[#202622]">
                  {opportunity.statusKind === 'ongoing'
                    ? '截止日未載明（持續招募中，請以官方原文為準）'
                    : opportunity.statusKind === 'historical'
                      ? '截止日未載明（歷屆參考案例，無當年度收件日期）'
                      : opportunity.statusKind === 'program_info'
                        ? '截止日未載明（計畫資訊，學生申請時程請查原簡章）'
                        : '截止日未載明'}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-[#EFECE6]">
              <div className="text-xs font-medium text-[#545D57] mb-1.5">申請資格：</div>
              <p className="m-0 text-[15px] leading-relaxed text-[#202622] break-words">
                {opportunity.eligibilityDetail || '未載明'}
              </p>
            </div>
          </section>

          {/* 4. 現有摘要 */}
          <section className="py-5 space-y-4">
            <h3 className="m-0 text-sm font-bold text-[#205441] tracking-wide">現有摘要</h3>

            <div>
              <div className="text-xs font-medium text-[#545D57] mb-1">摘要重點：</div>
              <p className="m-0 text-[15px] leading-relaxed text-[#202622] break-words">
                {opportunity.summaryLine || '未載明'}
              </p>
            </div>

            <div>
              <div className="text-xs font-medium text-[#545D57] mb-1">建議下一步：</div>
              <p className="m-0 text-[15px] leading-relaxed text-[#202622] break-words">
                {opportunity.nextStep || '未載明'}
              </p>
            </div>

            {relatedItems.length > 0 && (
              <div className="pt-3 border-t border-[#EFECE6]">
                <div className="text-xs font-medium text-[#545D57] mb-2">關聯校內公告與補助：</div>
                <div className="flex flex-wrap gap-2">
                  {relatedItems.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onSelectRelated(rel.id)}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-sm font-medium text-[#205441] bg-[#F7F6F2] border border-[#DCDAD3] rounded hover:border-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer text-left"
                    >
                      <span className="tabular-nums font-semibold">{rel.id}</span>
                      <span>{rel.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {opportunity.changeLog && opportunity.changeLog.length > 0 && (
              <div className="pt-3 border-t border-[#EFECE6]">
                <div className="text-xs font-semibold text-[#202622] mb-1">變更紀錄</div>
                <ul className="m-0 p-0 list-none space-y-1 text-xs text-[#545D57]">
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
        <div className="px-5 sm:px-7 py-4 border-t border-[#DCDAD3] bg-[#F7F6F2] flex flex-wrap items-center justify-between gap-3">
          {primarySource ? (
            <a
              href={primarySource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 max-w-full text-sm font-semibold text-[#205441] underline underline-offset-4 hover:text-[#173F30] break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441]"
            >
              <span>開啟官方原文（{primarySource.name}）</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 py-2 text-sm font-medium bg-[#FFFFFF] border border-[#DCDAD3] rounded text-[#202622] hover:border-[#205441] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer"
          >
            回到列表（Esc）
          </button>
        </div>
      </div>
    </div>
  );
};
