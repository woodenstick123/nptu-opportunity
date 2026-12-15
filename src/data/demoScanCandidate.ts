import type { Opportunity } from '../types/opportunity.ts';

/**
 * Isolated built-in demo scan candidate.
 * Never mixed into INITIAL_OPPORTUNITIES (which stays strictly at 33 formal items).
 */
export const DEMO_FITI_CANDIDATE: Opportunity = {
  id: 'DEMO-FITI-2027-01',
  title: '2027 年度第一梯次 FITI 創新創業激勵計畫',
  organizer: '國科會／財團法人國家實驗研究院科政中心',
  batch: '2027 年度第一梯次',
  category: 'competition',
  sourceRelation: '校外公告',
  eligibilityScope: '跨校公開',
  domainLocation: '創業徵選・全台',
  statusKind: 'dated',
  statusSummary: '2026-12-30 12:00 徵件截止',
  deadlines: [
    {
      date: '2026-12-30',
      time: '12:00',
      label: '徵件截止',
      shortLabel: '徵件截止',
      stageType: '作品繳件',
      audience: 'student',
      note: '依主辦方與陽明交大轉知公告期限佐證為 2026/12/30 12:00',
    },
  ],
  eligibilityDetail: '面向符合學研背景及領域要求的團隊，跨校公開徵選（詳細團隊成員身分與研究背景認定請查主辦方簡章）。',
  nextStep: '先確認團隊是否符合學研背景及四大領域要求，依主辦方公告準備創業構想書與團隊資料，於 2026/12/30 12:00 前完成線上送件。',
  summaryLine: '面向符合學研背景及領域要求的團隊，2026/12/30 12:00 徵件截止。',
  lastCheckedAt: '2026-12-16 09:00（展示樣本核對）',
  isDemo: true,
  reviewStatus: 'published',
  sources: [
    {
      name: '主辦方',
      url: 'https://fiti.stpi.niar.org.tw/global/e4a674fb8fc2403daf66c21a9f20185a',
      purpose: '確認計畫辦法、學研背景資格與線上徵件入口',
    },
    {
      name: '期限佐證',
      url: 'https://oiac.nycu.edu.tw/news-detail/1610/',
      purpose: '核對 2027 年度第一梯次徵件截止時間 2026/12/30 12:00',
    },
  ],
};
