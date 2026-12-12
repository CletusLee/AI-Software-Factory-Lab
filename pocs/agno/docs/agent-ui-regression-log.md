# Agent UI 問題與複驗紀錄

2026-12-12（台灣） · 主專案 `89ebba7`、獨立前端 `agent-ui-delivery` 的 `4a94f0f` 加工作目錄修改。涵蓋三路獨立程式碼檢查、實作整合與瀏覽器驗收。版本指紋見[實作紀錄](agent-ui-implementation-log.md#global-search-and-saved-views-implementation)。

在獨立前端以 Node 22.17.0 執行 `node --experimental-strip-types --test tests/*.test.mjs`，48/48 通過。瀏覽器案例由 `node tests/control-browser.mjs --frontend` 提供。只用合成憑證與資料，依序執行各套件，避免同源測試重設彼此的連線。實際請求次數見[比較與營運](agent-ui-verification-evidence.md#cp-frontend-verification)和[搜尋與檢視](agent-ui-verification-evidence.md#global-search-and-saved-views-verification)。

## 待追蹤

| 追蹤編號 | 觀察與重現條件 | 已驗範圍及後續判定 |
| --- | --- | --- |
| UI-16 | 一個長時間執行多套案例的 375 px 分頁，從 `view-restore` 開啟 `views`，完成儲存後返回了前一個測試頁，顯示的是 `PASS view-restore`。該次沒有取得 `PASS views`，不計為通過。 | 在原分頁改用實際鍵盤，從 Runs 儲存 ERROR、釘選，切到 Control Plane，Ctrl+K 輸入「驗證」，下鍵兩次及 Enter 重新套用，選 052 後以瀏覽器連續返回，依序回到 Session 選擇器和 Control Plane。原分頁的自動案例仍能重現異常。新開 375 × 844 分頁連續兩輪 `view-restore` → `views` 取得正確結果。375 px iframe、1390 px、1280 px 獨立分頁亦通過。未確認是長歷史紀錄、測試切頁時序或前端導覽所致。若再出現，應在該分頁保留各步驟的目的工作區與返回順序，避免記錄完整網址或查詢文字。 |

## 已修正

以下按可獨立複驗的問題分組。表中程式路徑以獨立前端為根，瀏覽器測試名稱對應 `suite`。

| 編號及範圍 | 觸發條件與影響 | 修正及複驗 |
| --- | --- | --- |
| UI-01 · OPS | Queue 等來源回 HTTP 200 和非 JSON 本文時，解析例外可包含原始內容，進入事件列。 | `src/api/os.ts`、`SystemOperations.tsx` 與 `systemReads.ts` 只顯示本機撰寫的訊息和狀態。以私有標記、403 及非 JSON 測試，`ops-regression.test.mjs`、`events` 通過。 |
| UI-02 · OPS | 較新 Run 缺 ID，或父識別為數字時，靜默略過可讓舊失敗被標為最新，或將子 Run 視為父 Run。 | 預覽識別不完整時標示不可用，保留其他 Session 的證據。`ops-regression.test.mjs`、`events` 通過。 |
| UI-03 · OPS | Queue 缺 ID、重複紀錄、負總數或 API 回傳錯誤頁碼時，畫面可能顯示空清單、負值或錯頁。 | 在資料投影前驗識別與分頁一致性。無效頁面可單獨重試。`ops-regression.test.mjs`、`events` 通過。 |
| UI-04 · OPS | 展開排程後重新整理清單，清單失敗再重試時會自動重讀舊履歷。錯誤的 schedule_id 或目標元件也可能產生錯誤追查入口。 | `Operations.tsx` 撤下失效選取。履歷需符合排程，元件衝突時停用 Run 連結。`events` 驗清單重試僅新增一個 GET，另有跨排程和元件衝突單元測試。 |
| UI-05 · OPS | 重新檢查相同連線時，DB 清單由 main 變為 archive，main 的舊請求可能在新清單下回填。 | `ControlPlane.tsx` 按版本與可見 DB 重新掛載營運頁，核對連結的實際 DB。延遲舊回應的 `events` 通過。 |
| UI-06 · RUN | 版本號相同、revision 不同，或 attempt、attempt_number、retry_index 證據互斥時，步驟仍可出現差額。未回傳子清單也可能被判為另一側缺步驟。 | `compare.ts` 分欄比對版本與嘗試語意，歧義傳給子項，區分缺欄和已知空清單。`compare-regression.test.mjs` 和 `compare` 通過。 |
| UI-07 · RUN | Run status 回傳物件時，詳情呼叫字串方法會失敗。遮罩錯誤訊息時也曾使 403 不可辨認。 | 驗證清單與詳情結構，將可公開的狀態碼、逾時及格式錯誤分開處理。A 異常時保留 B，撤下差額。`compare`、`timeout` 及 reader 測試通過。 |
| UI-08 · DIFF | A 所屬非作用中連線收到 401 時，舊快照仍可見。編輯器沿用已存的憑證時，取消表單也可能漏掉已確認的拒絕。 | `checks.ts`、`Editor.tsx`、`ConnectionManager.tsx` 依連線、版本及憑證一致性撤銷，切換檢查也立即處理 401。`snapshot-auth` 驗非作用中 A 消失、有效 B 保留，以及作用中編輯器拒絕後清除快照。 |
| UI-09 · DIFF | 以顯示文字當步驟鍵，ID 缺漏、名稱等於 ID 或包含分隔符號時可能錯判相同。設定來源標為截斷時也可能錯判單側缺項。 | `configDiff.ts` 逐欄比對路徑、型別、ID、名稱與引用，`projectConfig` 讀取頂層和 meta 截斷旗標。`compare-regression.test.mjs`、`ops-regression.test.mjs` 及 `snapshots` 通過。 |
| UI-10 · DIFF | 憑證含引號或反斜線時，只掃序列化字串可能漏掉回應中被轉義的憑證。 | 拒絕快照投影內的實際憑證字串。`compare-regression.test.mjs` 的兩種轉義案例通過。 |
| UI-11 · SEARCH | 搜尋預檢成功，目的頁重讀卻收到其他 DB 的 Session、Trace、無 Trace ID 的節點、子 Run 或缺元件的 Run。 | `RunExplorer.tsx`、`ObservabilityExplorer.tsx` 在精確導覽重驗完整識別。錯誤項目不當作命中或加入索引。`search-conflict` 通過。 |
| UI-12 · SEARCH | Data 從 main 改回預設 DB，舊 Trace 仍留在最近入口和搜尋結果。 | `GlobalSearch.tsx` 區分無 DB 選擇器和明確清空 DB，`search-target` 通過。 |
| UI-13 · SEARCH | 同一元件內同名工具依陣列索引定位，重新排序後可能開錯詳情。 | `ToolsExplorer.tsx` 採用來源元件及工具 ID，無 ID 才用名稱與位置。測試以同名異 ID 並改變回傳次序，`search-target` 通過。 |
| UI-14 · SEARCH | 精確查詢未完成時退回同一 DB 的其他工作區，遲到回應可能再次導頁。 | 位置或歷史紀錄變更時關閉搜尋、取消查核。`search-back` 驗回應不回填、原頁不被覆蓋。 |
| UI-15 · VIEW | 改址時若連線寫入成功、檢視儲存失敗，重載後可能把舊檢視綁到新部署。 | `ConnectionManager.tsx` 只在改址時更換 ID，改名保留 ID。以第二份文件重載測試，`view-binding`、`view-guards`、既有 `files` 通過。 |

## 整合期間另行排除

- 從 Trace 返回比較時曾被拆開的查詢更新蓋掉原歷史項目。現在一次推入完整目的網址，連續返回仍保留 A、B。
- Runs 搜尋範圍和比較身分曾宣告同名變數，預覽的 runId 也曾誤用 API 原始欄位名。型別檢查與實際前端編譯已通過。
- 加強 Trace 回應驗證時，曾誤套至一般元件詳情和 Knowledge 設定，導致 Configuration Diff 讀不到模型。已移回 Trace 讀取函式，增加四個錯誤形狀、兩個非 Trace 正常回應的回歸檢查。重跑 `snapshots`、`journey` 均通過。
- 測試伺服器把副本存入 `coverage/control-browser`，舊副本可能令正式型別檢查報告重複或過時的診斷。主專案排除 `coverage`，測試前以 `--frontend --sync` 從實際前端重新複製。
- 桌機「My views」只有圖示。Tailwind 原本未掃描 `src/views`、`src/search` 和 `src/control`，現已納入。實際量測桌機按鈕約 89 × 34 px，顯示標籤。375 px 顯示 34 × 34 px 圖示按鈕。複驗 `search`、`views`、`view-restore`、`search-back`、`view-guards` 和 `journey`。
