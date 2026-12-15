# 屏大機會站（NPTU Opportunities Hub）

以國立屏東大學學生為主要使用者的「實習、競賽、學海與出國交換」機會索引平台。

本專案可直接在 Google AI Studio 預覽，亦可匯出至 GitHub 進行獨立維護與 Cloud Run 部署。首批 33 筆起始資料隨程式碼提交（實習 15、競賽 12、學海 4、交換 2），在尚未設定雲端金鑰、Firestore 或排程前，仍可完整操作首頁瀏覽、搜尋篩選、詳情頁、本機收藏與隔離的展示掃描。

---

## 專案檔案位置（方便從 GitHub 維護）

| 用途 | 檔案路徑 | 說明 |
| --- | --- | --- |
| **33 筆起始資料** | `src/data/initialOpportunities.ts` | 實習 (`I01`–`I15`)、競賽 (`C01`–`C12`)、學海 (`H01`–`H04`)、交換 (`E01`–`E02`) |
| **展示掃描範例** | `src/data/demoScanCandidate.ts` | 隔離於正式資料之外的示範資料（2027 FITI 創新創業激勵計畫） |
| **日期、排序與去重邏輯** | `src/utils/opportunityLogic.ts` | 台灣時間截止判斷、7 天內截止篩選、關係篩選、網址與複合鍵去重、`localStorage` 收藏 |
| **主要前端介面** | `src/App.tsx` | 頂列導覽、搜尋列、分類分頁、篩選列與頁面狀態 |
| **列表與詳情元件** | `src/components/OpportunityListRow.tsx`<br>`src/components/OpportunityDetailModal.tsx` | 桌機三欄／手機單欄列表、鍵盤無障礙詳情視窗與關聯跳轉 |
| **收藏與收錄紀錄頁** | `src/components/BookmarksView.tsx`<br>`src/components/RecordsView.tsx` | 「想申請／準備中／已送出」進度管理、展示掃描與雲端服務狀態顯示 |
| **正式 Node.js 伺服器** | `server.ts` | 監聽 `0.0.0.0:$PORT`，開發模式掛載 Vite，正式模式提供 `dist/` 與 `/api/*` |
| **Gemini 搜尋與 Firestore 掃描** | `server/formalScan.ts` | 伺服器端呼叫 Gemini Search Grounding（`gemini-4-hydrogen`）、去重、寫入 Firestore |
| **獨立排程掃描入口** | `server/runScanJob.ts` | 供 Cloud Run Job 呼叫的單次執行腳本，與網頁 API 共用 `runFormalScanJob()` |
| **環境變數範例** | `.env.example` | 僅包含變數名稱與安全示例值，切勿提交真實金鑰 |

---

## 本機安裝、啟動與建置指令

需求環境：**Node.js >= 22.18.0**（支援原生執行 TypeScript `.ts` 檔案，與 `package.json` 一致）。

```bash
# 1. 安裝相依套件
npm install

# 2. 複製環境變數範例（選填，不設定也可使用 33 筆起始資料與展示掃描）
cp .env.example .env

# 3. 本機開發啟動（啟動 Express 後端 + Vite 前端熱載入，預設 http://localhost:3000）
npm run dev

# 4. 型別檢查
npm run lint

# 5. 建置前端正式靜態檔案（輸出至 dist/）
npm run build

# 6. 正式環境啟動（以 node server.ts 提供建置後的 dist/ 與 API）
npm start
```

其他輔助指令：
- `npm run scan:job`：以 CLI 單次執行正式掃描工作（`node server/runScanJob.ts`，供 Cloud Run Job 使用）。

---

## 安全性與金鑰管理原則

- **Repository 不存放任何實際金鑰或服務帳戶 JSON**：`.gitignore` 已排除 `.env*`（保留 `.env.example`）、`*.pem`、`*.key` 及 `*service-account*.json`。
- **Gemini API 金鑰僅由後端讀取**：`server/formalScan.ts` 只透過伺服器端 `process.env.GEMINI_API_KEY` 呼叫模型，前端完全不引入 `@google/genai` 或金鑰。正式環境應透過 **Google Cloud Secret Manager** 掛載至 Cloud Run。
- **Firestore 在 Cloud Run 使用服務身分（Service Identity）**：設定 `FIRESTORE_USE_ADC=true` 與 `FIREBASE_PROJECT_ID` 後，伺服器會自動向 Cloud Run Metadata Server 取得服務帳戶存取權杖，無需任何本地或 repo 內的 JSON 金鑰檔案。

---

## Cloud Run 兩步驟發布流程

### 第一步：從 GitHub `main` 部署 Cloud Run 網站服務

先將網站上架並驗證首頁、33 筆起始資料與展示掃描皆正常運作：

1. **建立 GitHub Repository 並推送程式碼**至 `main` 分支（確認 repo 內沒有 `.env` 或服務帳戶 JSON）。
2. **於 Cloud Run 建立服務（從 GitHub 持續部署）**：
   - 來源分支：`main`
   - 建置方式：Google Cloud Buildpacks（Node.js 22+）
   - **建置指令（Build command）**：`npm run build`
   - **啟動指令（Start command）**：`npm start`（對應 `node server.ts`，自動讀取 Cloud Run 注入的 `PORT` 並監聽 `0.0.0.0`）
3. **設定環境變數與 Secret Manager（可先於最低限度啟動後再補齊正式掃描項目）**：
   - Secret Manager 掛載至環境變數：
     - `GEMINI_API_KEY`（Gemini API 金鑰）
     - `ADMIN_SCAN_SECRET`（管理者手動觸發 `/api/admin/scan` 用保護權杖）
   - 一般環境變數：
     - `APP_URL`：Cloud Run 服務網址（例如 `https://nptu-hub-xxxx.a.run.app`）
     - `FIREBASE_PROJECT_ID`：你的 Google Cloud / Firebase 專案 ID
     - `FIRESTORE_USE_ADC`：`true`
     - `CLOUD_SCHEDULER_VERIFIED`：`false`（待第二步驗證完成再改為 `true`）
4. **綁定服務帳戶權限**：為該 Cloud Run 服務使用的 Service Account 授予 **Cloud Datastore 使用者（`roles/datastore.user`）** 權限，讓服務能透過本身身分讀寫 Firestore。
5. **驗證網站服務**：開啟 Cloud Run 網址，確認能看到 33 筆起始資料、搜尋／篩選、本機收藏與展示掃描；進入「收錄紀錄」確認「Gemini」與「Firestore」狀態皆顯示已連線。

---

### 第二步：驗證正式掃描與 Firestore 寫入後，再接 Cloud Run Job 與 Cloud Scheduler

確認第一步的正式掃描和資料庫寫入成功後，再設定無人值守排程：

1. **先手動驗證正式掃描與 Firestore 寫入**：
   - 進入網站「收錄紀錄」頁面，輸入 `ADMIN_SCAN_SECRET` 並點擊「立即掃描正式來源」（或使用 `curl -X POST https://YOUR_SERVICE_URL/api/admin/scan -H "x-admin-token: YOUR_ADMIN_SCAN_SECRET"`）。
   - 確認回傳掃描摘要，且於 Google Cloud Console Firestore 中可看到 `formal_scan_logs`、`formal_opportunities`（若有新資料）或 `pending_opportunities` 文件寫入成功。
2. **建立 Cloud Run Job（與網站共用同一個程式碼與掃描邏輯）**：
   - 從同一個 GitHub 映像或來源建立 Cloud Run Job（例如 `nptu-scan-job`），覆寫執行指令為：
     - Command：`npm`
     - Args：`run`, `scan:job`（即執行 `node server/runScanJob.ts`）
   - 設定與網站相同的服務帳戶（具 `roles/datastore.user`）、Secret Manager（`GEMINI_API_KEY`）及環境變數（`FIREBASE_PROJECT_ID`、`FIRESTORE_USE_ADC=true`）。
   - 手動執行一次 `gcloud run jobs execute nptu-scan-job --region=asia-east1`，確認 Job 正常完成並寫入 `formal_scan_logs`。
3. **建立 Cloud Scheduler（每天台灣時間 08:00 自動執行）**：
   - 建立具備 `roles/run.invoker` 權限的排程用 Service Account，並設定 Cloud Scheduler：
     ```bash
     gcloud scheduler jobs create http nptu-opportunities-daily-scan \
       --location=asia-east1 \
       --schedule="0 8 * * *" \
       --time-zone="Asia/Taipei" \
       --uri="https://asia-east1-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/YOUR_PROJECT_ID/jobs/nptu-scan-job:run" \
       --http-method=POST \
       --oauth-service-account-email="YOUR_SCHEDULER_SA@YOUR_PROJECT_ID.iam.gserviceaccount.com"
     ```
   - 另亦可選擇由 Cloud Scheduler 直接呼叫網站服務端點 `POST /api/cron/daily-scan`（需透過 Secret Manager 注入 `CRON_SECRET` 並以 Header `x-cron-secret` 驗證）。
4. **更新排程顯示狀態**：完成至少一次排程測試觸發後，將網站 Cloud Run 服務環境變數 `CLOUD_SCHEDULER_VERIFIED` 改為 `true`，管理頁即會同步顯示「已部署並驗證觸發」。
