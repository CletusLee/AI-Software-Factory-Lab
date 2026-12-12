# Factory 七類擴充直連驗收

從專案根目錄執行。需要 Node 22、已安裝的 Chrome、Docker Compose、`agent-ui-delivery` 的依賴與正式版建置。測試使用 `agent-ui-delivery/coverage/qa/node_modules` 下的 `playwright-core` 1.56.1。若尚未準備前端，可先在 `agent-ui-delivery` 執行 `pnpm install --frozen-lockfile`、`pnpm build` 和 `npm install --prefix coverage/qa playwright-core@1.56.1`。

```powershell
# 使用 agent-ui-delivery/.next 時略過下一行。其他建置使用相對於 agent-ui-delivery 的路徑。
$env:CAP_UI_BUILD = 'coverage/cap-final4-1213'
node pocs/agno/tests/agent-ui-factory/run.mjs
```

測試只使用 [compose.yaml](compose.yaml) 所列的本機映像，不會下載映像。請先確認 127.0.0.1 的 3000、7846、7847 埠空閒。使用 POC 原有的 CORS 允許來源 `http://127.0.0.1:3000`，Chrome 直接送出跨來源請求，無攔截或代理。

- 兩個 AgentOS 3.2.1 容器以唯讀方式掛載 POC 程式、部署設定、定義和情境，共用暫存 PostgreSQL 的不同 schema。7846 使用空白的 Langfuse 3 專案，7847 未設定 Langfuse。
- Langfuse 以暫存 PostgreSQL、ClickHouse 和 Redis 啟動。待 SDK 可讀取空的 dataset 清單後，才執行完整模式。只需要讀取清單，不啟用資料匯入、模型呼叫或追蹤匯出。
- 測試隨機產生暫時憑證，停用 Compose 的 `.env` 載入。每輪使用獨立瀏覽器上下文。記錄 AgentOS GET 回應的路徑範本、狀態和次數，檢查憑證範圍、擴充選項和診斷狀態。工作項目只開啟選單，不送出 Workflow。

| 連線 | 預期結果 |
| --- | --- |
| Native only | 不請求任何擴充。七張診斷卡皆為 Extension off。 |
| Catalog only | 只請求 /factory/catalog，Skills 可見。 |
| Missing Langfuse | 六類成功。實驗清單回 503，畫面顯示錯誤與 Retry，診斷為 Error。 |
| All extensions | 七類都回 200。Agent、Team、Workflow 定義、Skills、Work items、Revision 與實驗清單均為 Available。實驗清單顯示空集合。 |

結果在 [factory-direct.json](../../docs/agent-ui-cap-321/factory-direct.json)，另附 [成功空清單](../../docs/agent-ui-cap-321/factory-experiments-200.png) 和 [503 局部錯誤](../../docs/agent-ui-cap-321/factory-experiments-503.png) 兩張 375 px 寬畫面。這一組使用空白專案。

## Langfuse 有資料的 A/B 驗收

沿用上面的建置目錄和前置條件。此命令先驗四組空白專案情境，再於同一批隔離服務中驗證 A/B，無需另外執行上一節的命令。

```powershell
node pocs/agno/tests/agent-ui-factory/run.mjs --experiments
```

此模式啟用 Compose 的 `experiments` profile，額外使用本機 Langfuse worker 和 S3 相容的暫存物件儲存。只在本輪建立的空白專案執行 [seed.py](seed.py)。使用 Langfuse SDK 執行純本機函式，產生實際儲存的 datasets、observations 和 scores。模型、AgentOS 工作流程和既有 Langfuse 服務都不參與資料建立。資料集與實驗名稱含空白及加號，可檢查前端是否分別編碼兩個路徑參數。

[compare.mjs](compare.mjs) 等待 AgentOS 讀取到 10 個輸出、9 筆分數和 10 條 trace 連結後才檢查畫面。A 與 B 使用相反的案例順序。共用的四個項目包含改善、退步、不變和缺分，僅三對納入計算。兩個內容相同但 ID 不同的項目各只出現在一側。測試切換篩選條件、進入原生 Evaluations 再按瀏覽器返回、移除與重新選取 B，並在 375 px 下檢查是否水平溢出。

結果在 [factory-ab.json](../../docs/agent-ui-cap-321/factory-ab.json)，另附 [A/B 對照](../../docs/agent-ui-cap-321/factory-ab-desktop.png)、[375 px 缺分](../../docs/agent-ui-cap-321/factory-ab-unscored-375.png) 與 [375 px 單側項目](../../docs/agent-ui-cap-321/factory-ab-single-375.png)。擷取範圍是案例明細。圖中的識別碼只屬於本輪合成資料。此測試確認 trace 連結存在，未開啟外部追蹤頁面或驗證原生 AgentOS run 關聯。

## 擴充設定對串流及歷史的影響

以下命令獨立執行，沿用相同建置目錄。此模式會在本輪暫存 PostgreSQL 建立九個工作階段，結束後一併清除。請勿與其他模式同時執行。

```powershell
node pocs/agno/tests/agent-ui-factory/run.mjs --streams
```

[compose.streams.yaml](compose.streams.yaml) 將 AgentOS 的 `OPENAI_BASE_URL` 指向內部網路的 [fixed_reply.py](fixed_reply.py)。它只回傳固定文字，無對外連線、模型費用或工具呼叫。POC 原本的 AgentOS、Factory 路由、工作流程、資料庫儲存及 SSE 均照常運作。

[streams.mjs](streams.mjs) 在同一個 7846 實例，分別以獨立 Chrome 上下文關閉全部擴充、啟用三種元件定義、啟用全部七類。各輪使用相同的 Agent、Team 和 Continuous Improvement 工作流程。測試先核對部署中的六個步驟，僅允許兩個 Team、檢查其執行結果的兩個函式，以及兩個 Agent。未選取工單，未執行會修改候選工作目錄的軟體交付流程。

測試核對根事件的開始、結束與工作階段識別，重新開啟 Agent 和 Team 的 Chat，再從 Runs 選取對應紀錄。歷史明細若省略 `session_id`，即使用 SSE 所回傳的工作階段 ID 核對請求路徑，並比對型別、元件、執行 ID、已儲存的回應和完成狀態。結果寫入 [factory-streams.json](../../docs/agent-ui-cap-321/factory-streams.json)，只保留路徑範本、計數與判定結果。

程式結束時只關閉本輪啟動的 UI 和隨機命名的 Compose 專案。若斷電中斷，可用 `docker compose ls -a` 核對執行時印出的 `cap-factory-<隨機碼>`，在 Docker Desktop 僅移除該測試專案，確認連接埠已釋放後重跑。
