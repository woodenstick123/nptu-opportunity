import React, { useState } from 'react';
import { ExternalLink, Play, RotateCcw } from 'lucide-react';
import type {
  FormalServiceStatus,
  Opportunity,
  ScanLogEntry,
  TrialFetchItem,
  TrialFetchResponse,
} from '../types/opportunity.ts';
import { DEMO_REFERENCE_DATE_STR, getTodayAsiaTaipeiDateStr } from '../utils/opportunityLogic.ts';

interface RecordsViewProps {
  formalCount: number;
  demoOpportunities: Opportunity[];
  demoScanLogs: ScanLogEntry[];
  lastDemoScanAt: string | null;
  formalLogs: ScanLogEntry[];
  pendingOpportunities: Opportunity[];
  serviceStatus: FormalServiceStatus | null;
  statusLoading: boolean;
  dateMode: 'demo' | 'live';
  onChangeDateMode: (mode: 'demo' | 'live') => void;
  onRunDemoScan: () => void;
  onResetDemo: () => void;
  onOpenDetail: (oppId: string, triggerEl: HTMLElement | null) => void;
  onFormalScanCompleted: () => void;
}

export const RecordsView: React.FC<RecordsViewProps> = ({
  formalCount,
  demoOpportunities,
  demoScanLogs,
  lastDemoScanAt,
  formalLogs,
  pendingOpportunities,
  serviceStatus,
  statusLoading,
  dateMode,
  onChangeDateMode,
  onRunDemoScan,
  onResetDemo,
  onOpenDetail,
  onFormalScanCompleted,
}) => {
  const [adminToken, setAdminToken] = useState('');
  const [formalScanning, setFormalScanning] = useState(false);
  const [formalError, setFormalError] = useState<string | null>(null);
  const [formalLatestLog, setFormalLatestLog] = useState<ScanLogEntry | null>(null);

  const [trialFetching, setTrialFetching] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialResult, setTrialResult] = useState<TrialFetchResponse | null>(null);
  const [trialFilter, setTrialFilter] = useState<'all' | TrialFetchItem['status']>('all');

  const latestDemoLog = demoScanLogs.length > 0 ? demoScanLogs[0] : null;
  const latestFormalLog = formalLatestLog || (formalLogs.length > 0 ? formalLogs[0] : null);
  const firestoreReady = Boolean(serviceStatus?.firestoreConfigured);
  const adminAuthReady = Boolean(serviceStatus?.adminAuthConfigured);
  const schedulerReady = Boolean(serviceStatus?.schedulerVerified);
  const manualScanReady = firestoreReady && adminAuthReady;

  const manualScanMissing: string[] = [];
  if (serviceStatus && !firestoreReady) {
    manualScanMissing.push('Firestore 資料庫（FIREBASE_PROJECT_ID 與 FIRESTORE_USE_ADC=true）');
  }
  if (serviceStatus && !adminAuthReady) {
    manualScanMissing.push('管理者驗證權杖（ADMIN_SCAN_SECRET）');
  }

  const liveTaipeiDate = serviceStatus?.serverAsiaTaipeiDate || getTodayAsiaTaipeiDateStr();

  const handleRunTrialFetch = async () => {
    setTrialFetching(true);
    setTrialError(null);
    try {
      const resp = await fetch('/api/trial-fetch', { method: 'POST' });
      const json = (await resp.json()) as {
        ok: boolean;
        data?: TrialFetchResponse;
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.data) {
        setTrialError(json.error || `試抓請求失敗 (${resp.status})`);
      } else {
        setTrialResult(json.data);
        setTrialFilter('all');
      }
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : '無法連線至後端試抓端點');
    } finally {
      setTrialFetching(false);
    }
  };

  const handleRunFormalScan = async () => {
    if (!manualScanReady) return;
    setFormalScanning(true);
    setFormalError(null);
    try {
      const resp = await fetch('/api/admin/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': adminToken.trim(),
        },
      });
      const data = (await resp.json()) as { ok: boolean; error?: string; result?: ScanLogEntry };
      if (!resp.ok || !data.ok) {
        setFormalError(data.error || `正式掃描失敗 (${resp.status})`);
      } else if (data.result) {
        setFormalLatestLog(data.result);
        onFormalScanCompleted();
      }
    } catch (err) {
      setFormalError(err instanceof Error ? err.message : '無法連線至伺服器');
    } finally {
      setFormalScanning(false);
    }
  };

  return (
    <section aria-labelledby="records-heading" className="space-y-7">
      <div>
        <h1
          id="records-heading"
          className="m-0 text-[24px] sm:text-[28px] font-bold tracking-tight text-[#202622]"
        >
          收錄紀錄與掃描管理
        </h1>
        <p className="mt-1 mb-0 text-[15px] text-[#545D57]">
          提供預覽隔離的「展示掃描」、即時「試抓屏大公告」，並誠實呈現正式掃描紀錄與雲端服務設定狀態。
        </p>
      </div>

      {/* Overview Metrics: 最近掃描時間、來源、已新增、已略過、待確認 */}
      <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded p-5 sm:p-6">
        <div className="text-xs font-semibold text-[#205441] mb-3">收錄紀錄總覽</div>
        <dl className="m-0 grid grid-cols-2 sm:grid-cols-5 gap-4 text-sm">
          <div>
            <dt className="text-xs text-[#545D57]">最近掃描時間</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-[#202622] tabular-nums">
              {serviceStatus?.lastFormalScanAt ||
                latestFormalLog?.executedAt ||
                lastDemoScanAt ||
                '尚未執行'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#545D57]">來源</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-[#202622]">
              {latestFormalLog
                ? '屏大國際合作組、屏大職涯輔導組'
                : trialResult
                  ? '屏大試抓（國際合作組／職涯輔導組）'
                  : latestDemoLog
                    ? '展示掃描（FITI 範例）'
                    : '首批收錄 33 筆基準清單'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#545D57]">已新增</dt>
            <dd className="m-0 mt-1 text-lg font-bold text-[#202622] tabular-nums">
              {latestFormalLog
                ? `${latestFormalLog.addedCount} 筆`
                : latestDemoLog
                  ? `${latestDemoLog.addedCount} 筆（展示）`
                  : `${serviceStatus?.formalAddedCount ?? 0} 筆`}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#545D57]">已略過</dt>
            <dd className="m-0 mt-1 text-lg font-bold text-[#202622] tabular-nums">
              {latestFormalLog
                ? `${latestFormalLog.duplicateSkippedCount} 筆`
                : latestDemoLog
                  ? `${latestDemoLog.duplicateSkippedCount} 筆（展示）`
                  : '0 筆'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#545D57]">待確認</dt>
            <dd className="m-0 mt-1 text-lg font-bold text-[#202622] tabular-nums">
              {latestFormalLog
                ? `${latestFormalLog.pendingReviewCount} 筆`
                : serviceStatus
                  ? `${serviceStatus.pendingReviewCount} 筆`
                  : `${pendingOpportunities.length} 筆`}
            </dd>
          </div>
        </dl>
      </div>

      {/* Section 1: 展示掃描（與正式資料隔離） */}
      <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#DCDAD3]">
          <div>
            <div className="text-xs font-semibold text-[#205441]">展示資料（與正式清單隔離）</div>
            <h2 className="mt-0.5 mb-0 text-xl font-bold text-[#202622]">展示掃描流程</h2>
            <p className="mt-1 mb-0 text-sm text-[#545D57]">
              正式資料筆數目前維持 <strong className="text-[#202622] tabular-nums">{formalCount}</strong> 筆；展示掃描僅操作隔離的展示清單，可隨時重置。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRunDemoScan}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-sm font-medium bg-[#205441] text-white rounded hover:bg-[#173F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              <span>執行展示掃描</span>
            </button>

            <button
              type="button"
              onClick={onResetDemo}
              disabled={demoOpportunities.length === 0 && demoScanLogs.length === 0}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-sm font-medium bg-[#FFFFFF] border border-[#DCDAD3] text-[#202622] rounded hover:border-[#202622] disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>重置展示</span>
            </button>
          </div>
        </div>

        {/* Demo Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-4 border-b border-[#DCDAD3] text-sm">
          <div>
            <div className="text-xs text-[#545D57]">已新增</div>
            <div className="mt-0.5 text-lg font-bold text-[#202622] tabular-nums">
              {latestDemoLog ? `${latestDemoLog.addedCount} 筆` : '0 筆'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#545D57]">延期更新</div>
            <div className="mt-0.5 text-lg font-bold text-[#202622] tabular-nums">
              {latestDemoLog ? `${latestDemoLog.updatedCount} 筆` : '0 筆'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#545D57]">已略過</div>
            <div className="mt-0.5 text-lg font-bold text-[#202622] tabular-nums">
              {latestDemoLog ? `${latestDemoLog.duplicateSkippedCount} 筆` : '0 筆'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#545D57]">待確認</div>
            <div className="mt-0.5 text-lg font-bold text-[#202622] tabular-nums">
              {latestDemoLog ? `${latestDemoLog.pendingReviewCount} 筆` : '0 筆'}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <div className="text-xs text-[#545D57]">最近掃描時間</div>
            <div className="mt-0.5 text-sm font-semibold text-[#202622] tabular-nums">
              {lastDemoScanAt || '尚未執行'}
            </div>
          </div>
        </div>

        {/* Latest Demo Scan Result Message */}
        {latestDemoLog && (
          <div className="mt-4 p-4 bg-[#F7F6F2] border border-[#DCDAD3] rounded">
            <div className="text-sm font-bold text-[#205441]">
              最新展示掃描結果：{latestDemoLog.summaryText}
            </div>
            <ul className="mt-1.5 mb-0 pl-5 text-sm text-[#202622] space-y-1">
              {latestDemoLog.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Added Demo Sample & Traceable Sources */}
        {demoOpportunities.length > 0 && (
          <div className="mt-5 pt-4 border-t border-[#DCDAD3]">
            <div className="text-xs font-semibold text-[#205441] mb-2">
              目前展示清單中的新增範例（標示「展示資料」，正式資料筆數仍為 {formalCount} 筆）
            </div>
            {demoOpportunities.map((item) => (
              <div
                key={item.id}
                className="p-4 border border-[#DCDAD3] rounded bg-[#FFFFFF] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#545D57]">
                      <span className="font-semibold text-[#205441]">展示資料</span>
                      <span aria-hidden="true"> · </span>
                      <span>{item.domainLocation}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">{item.statusSummary}</span>
                    </div>
                    <h3 className="mt-1 mb-0 text-base font-bold text-[#202622]">{item.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => onOpenDetail(item.id, e.currentTarget)}
                    className="min-h-[38px] px-3.5 py-1.5 text-sm font-medium border border-[#205441] text-[#205441] rounded hover:bg-[#205441] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap"
                  >
                    開啟詳情頁
                  </button>
                </div>

                <p className="m-0 text-sm text-[#434B46]">{item.eligibilityDetail}</p>

                <div className="pt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                  {item.sources.map((src, idx) => (
                    <a
                      key={idx}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#205441] underline underline-offset-4 hover:text-[#173F30]"
                    >
                      <span>
                        {src.name}（{src.purpose}）
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Demo Scan History */}
        {demoScanLogs.length > 0 && (
          <div className="mt-5 pt-4 border-t border-[#DCDAD3]">
            <h3 className="m-0 text-sm font-semibold text-[#202622]">展示掃描歷次紀錄</h3>
            <ul className="mt-2 mb-0 p-0 list-none divide-y divide-[#EFECE6] text-sm">
              {demoScanLogs.map((log) => (
                <li key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[#202622]">{log.summaryText}</span>
                  <span className="text-xs text-[#545D57] tabular-nums">{log.executedAt}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Section 1.5: 試抓屏大公告 */}
      <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#DCDAD3]">
          <div>
            <div className="text-xs font-semibold text-[#205441]">即時試抓預覽（不寫入正式清單）</div>
            <h2 className="mt-0.5 mb-0 text-xl font-bold text-[#202622]">試抓屏大公告</h2>
            <p className="mt-1 mb-0 text-sm text-[#545D57]">
              由 Node.js 後端實際讀取「屏大國際合作組」與「屏大職涯輔導組實習機會」最新公告（每站最多 5 則）並與既有{' '}
              <strong className="text-[#202622] tabular-nums">{formalCount}</strong> 筆比對；若來源讀取失敗會直接顯示原因，不會以展示資料補上。
            </p>
          </div>

          <button
            type="button"
            disabled={trialFetching}
            onClick={handleRunTrialFetch}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-sm font-medium bg-[#205441] text-white rounded hover:bg-[#173F30] disabled:bg-[#DCDAD3] disabled:text-[#545D57] disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" />
            <span>{trialFetching ? '正在讀取屏大公告…' : '試抓屏大公告'}</span>
          </button>
        </div>

        {trialError && (
          <div
            role="alert"
            className="mt-4 p-3.5 border border-[#9A3412] bg-[#FFF7F5] text-sm text-[#9A3412] rounded"
          >
            試抓執行失敗：{trialError}
          </div>
        )}

        {!trialResult && !trialFetching && !trialError && (
          <p className="mt-4 mb-0 text-sm text-[#545D57]">
            點擊「試抓屏大公告」後，後端將依來源存取規範逐頁檢查最新公告、轉換民國年期限，並分類為「新候選」「已收錄」「待確認」。
          </p>
        )}

        {trialResult && (
          <div className="mt-4 space-y-5">
            <div className="text-xs text-[#545D57] tabular-nums">
              最近掃描時間：{trialResult.executedAt} · 來源：屏大國際合作組、職涯輔導組 · 台灣比對基準日：{trialResult.referenceDate} · 正式資料維持 {formalCount} 筆
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {trialResult.sources.map((src) => (
                <div
                  key={src.sourceKey}
                  className="p-4 border border-[#DCDAD3] rounded bg-[#F7F6F2] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={src.listUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-bold text-[#202622] hover:text-[#205441] underline underline-offset-4"
                    >
                      <span>{src.sourceName}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <span
                      className={`text-xs font-semibold ${
                        src.ok ? 'text-[#205441]' : 'text-[#9A3412]'
                      }`}
                    >
                      {src.ok ? src.statusText : '來源讀取或解析失敗'}
                    </span>
                  </div>

                  {src.error && (
                    <p className="m-0 text-xs text-[#9A3412] break-words">失敗原因：{src.error}</p>
                  )}

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#545D57] tabular-nums">
                    <span>檢查 {src.checkedCount} 則</span>
                    <span>已新增候選 {src.newCandidateCount} 筆</span>
                    <span>已略過（已收錄）{src.existingCount} 筆</span>
                    <span>待確認 {src.pendingCount} 筆</span>
                  </div>
                </div>
              ))}
            </div>

            {trialResult.items.length > 0 && (() => {
              const counts = {
                all: trialResult.items.length,
                new_candidate: trialResult.items.filter((i) => i.status === 'new_candidate').length,
                existing: trialResult.items.filter((i) => i.status === 'existing').length,
                pending: trialResult.items.filter((i) => i.status === 'pending').length,
              };
              const visibleItems =
                trialFilter === 'all'
                  ? trialResult.items
                  : trialResult.items.filter((i) => i.status === trialFilter);

              const tabs: Array<{ key: 'all' | TrialFetchItem['status']; label: string }> = [
                { key: 'all', label: `全部 ${counts.all}` },
                { key: 'new_candidate', label: `新候選 ${counts.new_candidate}` },
                { key: 'existing', label: `已收錄 ${counts.existing}` },
                { key: 'pending', label: `待確認 ${counts.pending}` },
              ];

              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="篩選試抓結果">
                    {tabs.map((t) => {
                      const active = trialFilter === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setTrialFilter(t.key)}
                          className={`min-h-[36px] px-3 py-1 text-xs font-medium border rounded tabular-nums cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[#205441] border-[#205441] text-white'
                              : 'bg-[#FFFFFF] border-[#DCDAD3] text-[#202622] hover:border-[#205441]'
                          }`}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="border border-[#DCDAD3] rounded divide-y divide-[#DCDAD3]">
                    {visibleItems.length === 0 ? (
                      <div className="p-4 text-sm text-[#545D57]">此分類目前沒有試抓項目。</div>
                    ) : (
                      visibleItems.map((item, idx) => {
                        const statusLabel =
                          item.status === 'new_candidate'
                            ? '新候選'
                            : item.status === 'existing'
                              ? '已收錄'
                              : '待確認';
                        const statusColor =
                          item.status === 'new_candidate'
                            ? 'text-[#205441]'
                            : item.status === 'existing'
                              ? 'text-[#545D57]'
                              : 'text-[#9A3412]';

                        return (
                          <article key={`${item.url}-${idx}`} className="p-4 space-y-2 bg-[#FFFFFF]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#545D57]">
                                <span className={`font-bold ${statusColor}`}>{statusLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span>{item.sourceSiteName}</span>
                                <span aria-hidden="true">·</span>
                                <span>{item.categoryLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums font-medium text-[#202622]">
                                  {item.deadlineType}：{item.deadlineText}
                                </span>
                              </div>

                              {item.matchedExistingIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => onOpenDetail(item.matchedExistingIds[0], e.currentTarget)}
                                  className="text-xs font-medium text-[#205441] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                                >
                                  查看既有收錄（{item.matchedExistingIds.join('、')}）
                                </button>
                              )}
                            </div>

                            <h3 className="m-0 text-[16px] font-bold text-[#202622] break-words">
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-baseline gap-1.5 hover:text-[#205441] hover:underline underline-offset-4"
                              >
                                <span>{item.title}</span>
                                <ExternalLink className="w-3.5 h-3.5 shrink-0 translate-y-0.5" />
                              </a>
                            </h3>

                            <div className="text-sm text-[#202622] break-words">
                              <span className="font-semibold text-[#545D57]">申請資格：</span>
                              {item.eligibility}
                            </div>

                            <div className="text-xs text-[#545D57] bg-[#F7F6F2] border border-[#EFECE6] rounded px-3 py-2 break-words">
                              <span className="font-semibold text-[#202622]">原文核對片段：</span>
                              {item.evidenceExcerpt}
                            </div>

                            <div className="text-xs text-[#545D57]">比對結果：{item.statusReason}</div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Section 2: 正式掃描、資料庫與基準日模式 */}
      <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-[#DCDAD3]">
          <div>
            <h2 className="m-0 text-xl font-bold text-[#202622]">正式掃描與雲端服務狀態</h2>
            <p className="mt-1 mb-0 text-sm text-[#545D57]">
              正式站每日台灣時間 08:00 直接掃描「屏大國際合作組」與「屏大職涯輔導組」公開公告，核對來源、期限與重複資料後寫入 Firestore。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
            <span className="text-xs text-[#545D57]">日期判斷基準：</span>
            <div className="flex flex-wrap border border-[#DCDAD3] rounded overflow-hidden max-w-full bg-[#DCDAD3] gap-px">
              <button
                type="button"
                aria-pressed={dateMode === 'demo'}
                onClick={() => onChangeDateMode('demo')}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap ${
                  dateMode === 'demo' ? 'bg-[#205441] text-white' : 'bg-[#FFFFFF] text-[#202622]'
                }`}
              >
                展示基準日 {DEMO_REFERENCE_DATE_STR.replace(/-/g, '/')}
              </button>
              <button
                type="button"
                aria-pressed={dateMode === 'live'}
                onClick={() => onChangeDateMode('live')}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap ${
                  dateMode === 'live' ? 'bg-[#205441] text-white' : 'bg-[#FFFFFF] text-[#202622]'
                }`}
              >
                正式今日 {liveTaipeiDate.replace(/-/g, '/')}
              </button>
            </div>
          </div>
        </div>

        {/* Service status checklist */}
        {statusLoading ? (
          <p className="m-0 text-sm text-[#545D57]">正在檢查伺服器設定狀態…</p>
        ) : (
          <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-3.5 border border-[#DCDAD3] rounded bg-[#F7F6F2]">
              <dt className="text-xs text-[#545D57]">正式掃描來源與核對方式</dt>
              <dd className="m-0 mt-1 font-semibold text-[#202622]">
                直接掃描「屏大國際合作組」與「屏大職涯輔導組」公開公告，核對來源、期限與重複資料
              </dd>
            </div>

            <div className="p-3.5 border border-[#DCDAD3] rounded bg-[#F7F6F2]">
              <dt className="text-xs text-[#545D57]">Firestore 持久化資料庫</dt>
              <dd className="m-0 mt-1 font-semibold text-[#202622]">
                {firestoreReady
                  ? `已連線（正式新增 ${serviceStatus?.formalAddedCount ?? 0} 筆・待確認 ${serviceStatus?.pendingReviewCount ?? 0} 筆）`
                  : '尚未設定（目前顯示首批靜態 33 筆）'}
              </dd>
            </div>

            <div className="p-3.5 border border-[#DCDAD3] rounded bg-[#F7F6F2]">
              <dt className="text-xs text-[#545D57]">每日自動排程（台灣時間 08:00）</dt>
              <dd className="m-0 mt-1 font-semibold text-[#202622]">
                {schedulerReady
                  ? '已部署並啟用（自動掃描屏大公開公告並寫入 Firestore）'
                  : '排程尚未啟用'}
              </dd>
            </div>

            <div className="p-3.5 border border-[#DCDAD3] rounded bg-[#F7F6F2]">
              <dt className="text-xs text-[#545D57]">管理者手動掃描</dt>
              <dd className="m-0 mt-1 font-semibold text-[#202622]">
                {adminAuthReady
                  ? '已啟用權杖驗證（管理者可手動觸發）'
                  : '尚未啟用（未設定 ADMIN_SCAN_SECRET）'}
              </dd>
            </div>
          </dl>
        )}

        {/* Formal scan action box */}
        <div className="pt-2 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            {manualScanReady && (
              <input
                type="password"
                value={adminToken}
                onChange={(e) => setAdminToken(e.target.value)}
                placeholder="輸入管理者驗證權杖"
                aria-label="管理者驗證權杖"
                className="min-h-[40px] px-3.5 py-2 text-sm bg-[#FFFFFF] border border-[#DCDAD3] rounded text-[#202622] focus:outline-none focus:border-[#205441] sm:w-64"
              />
            )}

            <button
              type="button"
              disabled={!manualScanReady || formalScanning}
              onClick={handleRunFormalScan}
              className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-sm font-medium bg-[#205441] text-white rounded hover:bg-[#173F30] disabled:bg-[#DCDAD3] disabled:text-[#545D57] disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#205441] cursor-pointer whitespace-nowrap w-fit"
            >
              {formalScanning ? '正式掃描執行中…' : '立即手動掃描屏大公告'}
            </button>

            <span className="text-xs text-[#545D57] tabular-nums">
              最近掃描時間：{serviceStatus?.lastFormalScanAt || '尚未執行'}
            </span>
          </div>

          {!manualScanReady && serviceStatus && manualScanMissing.length > 0 && (
            <p className="m-0 text-sm text-[#545D57]">
              已停用管理者手動掃描，尚未齊備項目：{manualScanMissing.join('；')}。
            </p>
          )}

          {formalError && (
            <div role="alert" className="p-3 border border-[#9A3412] bg-[#FFF7F5] text-sm text-[#9A3412] rounded">
              正式掃描錯誤：{formalError}
            </div>
          )}

          {formalLatestLog && (
            <div className="p-4 bg-[#F7F6F2] border border-[#DCDAD3] rounded text-sm">
              <div className="font-bold text-[#205441]">
                正式掃描完成（{formalLatestLog.executedAt}）：已新增 {formalLatestLog.addedCount} 筆 · 已略過 {formalLatestLog.duplicateSkippedCount} 筆 · 待確認 {formalLatestLog.pendingReviewCount} 筆
              </div>
            </div>
          )}
        </div>

        {/* Pending review & Formal logs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#DCDAD3]">
          <div>
            <h3 className="m-0 text-sm font-bold text-[#202622]">
              待確認公告（{pendingOpportunities.length} 筆）
            </h3>
            {pendingOpportunities.length === 0 ? (
              <p className="mt-2 mb-0 text-sm text-[#545D57]">
                目前無待確認項目。來源衝突或僅見轉載、缺乏正式公告的候選資料會暫存於此。
              </p>
            ) : (
              <ul className="mt-2 mb-0 p-0 list-none divide-y divide-[#EFECE6] text-sm">
                {pendingOpportunities.map((item) => (
                  <li key={item.id} className="py-2">
                    <div className="font-semibold text-[#202622]">{item.title}</div>
                    <div className="text-xs text-[#545D57]">{item.statusSummary}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="m-0 text-sm font-bold text-[#202622]">
              正式掃描紀錄（{formalLogs.length} 筆）
            </h3>
            {formalLogs.length === 0 ? (
              <p className="mt-2 mb-0 text-sm text-[#545D57]">尚未有正式環境掃描紀錄。</p>
            ) : (
              <ul className="mt-2 mb-0 p-0 list-none divide-y divide-[#EFECE6] text-sm">
                {formalLogs.map((log) => (
                  <li key={log.id} className="py-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#202622]">{log.summaryText}</span>
                      <span className="text-xs text-[#545D57] tabular-nums">{log.executedAt}</span>
                    </div>
                    <div className="text-xs text-[#545D57] tabular-nums">
                      已新增 {log.addedCount} · 已略過 {log.duplicateSkippedCount} · 待確認 {log.pendingReviewCount}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Section 3: 關閉分頁後的排程設定說明 */}
      <div className="bg-[#FFFFFF] border border-[#DCDAD3] rounded p-5 sm:p-6">
        <h2 className="m-0 text-xl font-bold text-[#202622]">
          雲端排程設定說明（Cloud Run Job + Cloud Scheduler）
        </h2>
        <p className="mt-1.5 mb-4 text-sm text-[#545D57]">
          正式站每日台灣時間 08:00 透過 Cloud Scheduler 觸發 Cloud Run Job（執行 <code>npm run scan:job</code>），直接掃描「屏大國際合作組」與「屏大職涯輔導組」公開公告，核對來源、期限與重複資料後寫入 Firestore；在 Cloud Run 上透過服務身分（<code>FIRESTORE_USE_ADC=true</code>）存取 Firestore。每日排程需要 Cloud Scheduler 的執行權限及 Cloud Run Job 的 Firestore 存取權限；管理者驗證權杖僅用於網站上的手動掃描。部署完成並驗證觸發後將網站環境變數設為 <code>CLOUD_SCHEDULER_VERIFIED=true</code>。
        </p>

        <ol className="m-0 pl-5 space-y-2.5 text-sm text-[#202622] leading-relaxed">
          <li>
            <strong>第一步（部署 Cloud Run 網站）：</strong>從 GitHub <code>main</code> 部署服務，建置指令 <code>npm run build</code>、啟動指令 <code>npm start</code>（監聽 <code>0.0.0.0:$PORT</code>）。設定 <code>FIREBASE_PROJECT_ID</code> 與 <code>FIRESTORE_USE_ADC=true</code>，將服務帳戶授予 Firestore 讀寫權限（<code>roles/datastore.user</code>）；若需啟用頁面上方之管理者手動掃描，再透過 Secret Manager 掛載 <code>ADMIN_SCAN_SECRET</code>。
          </li>
          <li>
            <strong>第二步（接上 Cloud Run Job 與每日排程）：</strong>建立執行 <code>npm run scan:job</code>（即 <code>node server/runScanJob.ts</code>）的 Cloud Run Job（掛載相同 Firestore 服務身分），並以 Cloud Scheduler 設定每日台灣時間 08:00 觸發，將結果寫入 Firestore。
          </li>
          <li>
            <strong>參考指令：</strong>
            <pre className="mt-2 p-3 bg-[#F7F6F2] border border-[#DCDAD3] rounded text-xs overflow-x-auto text-[#202622] leading-relaxed">
{`gcloud scheduler jobs create http nptu-opportunities-daily-scan \\
  --location=asia-east1 \\
  --schedule="0 8 * * *" \\
  --time-zone="Asia/Taipei" \\
  --uri="https://asia-east1-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/YOUR_PROJECT/jobs/nptu-scan-job:run" \\
  --http-method=POST \\
  --oauth-service-account-email="YOUR_SCHEDULER_SA@YOUR_PROJECT.iam.gserviceaccount.com"`}
            </pre>
          </li>
        </ol>
      </div>
    </section>
  );
};
