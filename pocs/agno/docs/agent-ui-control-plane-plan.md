# Agent UI 企業控制台功能規劃

2026-12-12 提案｜基準為 Agno POC 的 AgentOS 3.2.1 與現有九個工作區。本文規劃下一階段，既有功能的交付狀態仍以[驗收紀錄](agent-ui-verification-evidence.md)為準。

**目標是讓 Agent UI 只部署靜態檔就能運作。** 開發者連一台 AgentOS 就能工作。團隊需要多人操作時，沿用企業登入與 AgentOS 的授權、資料庫和稽核。需要代管長效金鑰時，才讓可信任的執行環境接 Vault。三者可以分開採用，UI 不需要自己的帳號庫、業務資料庫或常駐工作程序。

**先交付 CP-00 多組連線管理。** 使用者直接從畫面新增多組 AgentOS 網址與各自的 Token，在同一分頁來回切換。沿用目前部署，不新增 UI 後端、資料庫或 Vault，也不用等純靜態建置完成。後續營運版再串起待辦與執行證據。設計參考 [Agno 的直連與切換方式](https://docs.agno.com/features/control-plane)，其他取捨見[產品比較與來源](agent-ui-control-plane-research.md)。

## CP-00 多組連線管理

[開啟第一版離線 HTML 原型](agent-ui-control-plane-prototype.html)　以現行 Agent UI 的桌機側欄與手機導覽為基底，保留[原本的 UX 設計稿](agent-ui-ux-prototype.html)。在 **Add AgentOS** 中使用示範網址和 **Use demo token**，再按 **Test connection** 或 **Save & switch**。重整會清除 Token 狀態，**Reset demo** 可還原五筆範例。請勿輸入真實憑證。所有檢查、操作和工作區資料均為本機模擬，不會呼叫 AgentOS。

**從任何工作區切換。** 把目前分開的 Endpoint 和 Auth Token 編輯入口整合成頁首選擇器。收合時顯示「Factory 測試 ▾　測試環境　agents.test.example.org」，旁邊保留目前 DB。展開只需點選一列即可切換。選「管理連線」開啟完整清單，窄版改成全寬面板。沒有連線時直接提供「新增 AgentOS」。

下表是畫面示意。只有目前選取的環境供九個工作區使用。其餘連線以最近一次檢查結果及時間標示，不宣稱即時在線。

| 連線名稱 | 環境 | AgentOS 網址 | Token | 最後測試 | 操作 |
| --- | --- | --- | --- | --- | --- |
| Factory 測試 | 測試 | `https://agents.test.example.org` | 本頁已填 | 設定可讀 · 09:42 | 使用中 · 編輯 |
| Factory 開發 | 開發 | `http://localhost:7777` | 本頁已填 | 設定可讀 · 09:31 | 切換 · 編輯 |
| Factory 正式 | 正式 | `https://agents.prod.example.org` | 待輸入 | 尚未測試 | 輸入 Token · 編輯 |

1. **新增或編輯。** 表單有名稱、環境、AgentOS 基底網址和遮罩的 Token 欄位。可從主機名稱預填名稱。既有 Token 只顯示「本頁已填」，另有「更換」與「清除」。按「儲存」只加入清單，按「儲存並使用」才切換。取消編輯不改變目前連線。
2. **測試連線。** 只對使用者指定的那一筆做唯讀測試，不切換工作區。先檢查網址和實際送出目標。對 `/health`、`/info` 做不帶憑證的檢查，再用該筆 Token 查受保護的 `/config`。分開標示可達、可讀、需重新輸入、無權限及無法連線。登入失敗不能顯示成整台服務離線。測試不啟動模型。
3. **來回切換。** A → B → A 可直接使用 A 在本頁記憶體中的 Token。保留工作區名稱，重設不屬於新環境的 DB、Session、Run、選取項與內容。若有未送出的草稿或正在執行的串流，先讓使用者取消切換或確認離開。離開不會取消遠端執行。保留對正式環境的醒目文字提示。
4. **重整與移除。** 僅在本機保存連線 ID、名稱、環境、非機密基底網址及上次選擇。重整後只要求補輸入要用的那一筆 Token。提供「清除此連線的 Token」與「清除此頁全部 Token」。刪除連線時一併清除該筆憑證。若移除使用中的連線，回到選擇器，不能自動切到另一台。

### 操作安全與驗收

- 每筆以獨立 ID 綁定連線方式、協定、主機、連接埠和基底路徑。改名可保留 Token，改網址或連線方式必須清除舊 Token 與測試結果，重新輸入後才可送出。相同網址的兩個身分也不能共用憑證。手動直連僅允許 HTTPS，開發用 loopback 可用 HTTP。
- 只有使用中的連線或使用者明確測試的那一筆可帶出其 Token。既有 Compose 固定代理須標明代理路徑，不能把自訂網址一律轉送給本機代理。其他目標由瀏覽器直連，需能從使用者網路到達並允許 UI 來源。失敗時不自動嘗試其他主機或轉送憑證。
- 用兩個可辨識的測試 Token 驗證 A → B → A。刻意延遲 A 的回應，確認 B 不出現 A 的資料。B 回 401 只讓 B 的該版 Token 失效，403 保留憑證並顯示操作受限。舊請求不能清掉後來更換的 Token。測試非使用中的連線不影響目前畫面。
- 重整、另開分頁及清除全部後，確認無法沿用 Token，連線清單仍可用。檢查網址、瀏覽器持久儲存、錯誤訊息與日誌均無測試 Token。桌機和 375 px 均可用鍵盤新增、測試、切換和刪除。

CP-00 提供單人管理多台 AgentOS 的介面。暫不做背景巡檢、跨環境批次操作、團隊共用憑證或角色管理。後續接 SSO 時沿用同一份連線清單與切換流程，將「輸入 Token」換成「登入」。

## 營運版的第一條使用路徑

以現有[隔離測試資料](../mock-agentos-fixture.mjs)為例。以下是設計驗收情境，所有識別碼都來自模擬資料。

1. 值班人員從頁首選取測試環境，確認實際端點、身分、資料庫與資料更新時間。Overview 顯示可見待審 1 件、排隊 2 件。兩種數字不能相加成事故數。
2. 展開待審的 `fixture-approval-release`，看到 Workflow 暫停。選「查看執行」進入 `fixture-workflow-team-session` 的 `fixture-workflow-run-0246`。同一個 Run ID 在其他 Session 也出現，必須核對完整身分。
3. Runs 顯示父層 Workflow、步驟與判定依據。找不到精確 Trace 時保留原 Run，不能拿較新且已完成的 `0248` 代替。返回待辦時保留篩選和焦點。
4. 在共用金鑰模式下，UI 對這筆待審只顯示詳情及缺少的授權條件。將來若部署已支援個人核准，審核者可確認影響、填寫理由、送出一次並讀回決議。是否繼續執行另外判斷。

**重要區別**　Factory 的 PAY-482 人工審查、AgentOS Approval 和品質評分各有自己的狀態。[現有流程停在人工審查前](../README.md#agent-ui-delivery-status-2026-12-11)。除非來源提供可驗證的關聯，不能由 PAUSED、UNKNOWN 或評分結果產生核准紀錄，也不能據此放行部署。

## 保留九個工作區，讓操作有明確入口

| 位置 | 使用者要做的事 | 這次增量與優先順序 |
| --- | --- | --- |
| 共用頁首與連線設定 | 確認正在操作哪一套系統 | **CP-00**　具名連線、環境文字標示、實際主機、連線方式、Token 狀態與 DB。正式環境在操作確認時重複顯示目標。只有一台時直接進入原工作區。 |
| Overview | 找出現在值得處理的事 | **營運版**　把待審及排隊數字變成可展開的待辦清單。最近失敗或暫停的執行另列為「近期活動」，附取樣範圍與最後更新時間。各來源可單獨重查。 |
| Runs、Workflows | 查明一次執行為何失敗或停住 | **營運版**　從待辦、排程歷史回到指定 Run、Workflow 步驟、Trace，再回原清單。呈現資料缺口與版本差異。**後續**　受控的取消、補件與續跑。 |
| System | 判斷哪些功能可用，處理營運工作 | **營運版**　新增連線診斷與權限說明，沿用 Approvals、Schedules、Queue 詳情。**多人版**　先做單筆決議與稽核查詢，再評估排程啟停及失敗工作重新入列。 |
| Observe | 判斷影響範圍及版本品質 | **營運版**　可分享帶環境與時間範圍的查詢。**後續**　讓外部告警連回對應 Runs 或 Traces，從 A/B 退步案例檢視模型、版本及兩側證據。成本與評測缺值保持未知。 |
| Agents／Teams、Tools | 了解變更會影響誰 | **後續**　從現有工具、技能、模型反查使用者與 Workflow，列出實際版本、擁有團隊和變更來源。只有兩份可驗證的版本才顯示差異，發佈與回滾連回部署系統。 |
| Chat、Data | 在授權範圍內重現問題 | **CP-00**　切換連線後不殘留訊息、附件或檔案預覽。**多人版**　將查看摘要、敏感內容與執行分權。先保留資料唯讀，另案評估匯入、刪除與保留期限。 |

待辦是現有各來源的檢視，沒有另一份可編輯的狀態。審批者看決議與證據，值班人員看影響和恢復選項，開發者看版本、步驟與 Trace。尚無指派欄位時顯示「可見待審」，避免誤稱「指派給我」。行動版採單欄逐層返回，保留鍵盤焦點與既有網址。

## 部署與責任

```mermaid
flowchart LR
    Host["靜態網站"] -->|HTML、JS、非機密設定| UI["瀏覽器中的 Agent UI"]
    UI -->|預設直連 HTTPS / SSE| OS["所選 AgentOS"]
    UI -.->|選配企業登入| IDP["組織身分提供者"]
    UI -.->|選配同源路徑| GW["既有閘道或相容代理"]
    GW -->|限定的上游| OS
    GW -.->|僅需代管服務金鑰時| V["Vault"]
    OS --> DB["該環境的資料與執行紀錄"]
    OS -.->|事件與指標| Ops["既有監控與稽核平台"]
```

| 部署選擇 | 依賴及可用範圍 | 遇到限制時 |
| --- | --- | --- |
| **靜態直連**，預設發佈目標 | 靜態主機與瀏覽器可達的 AgentOS。原生 Chat、Runs、Observe 等依端點提供的能力運作。可用手動 Token，亦可搭配支援瀏覽器登入的企業身分系統。 | AgentOS 須允許 UI 的確切來源、必要標頭與預檢，支援串流。私網不可達時顯示診斷。缺少 Factory、Langfuse 或內網探測不阻擋原生功能。 |
| **現有 Compose 相容模式** | 保留 Next.js 的固定上游代理、Docker 內網健康檢查及既有 fixture。毋須新增 UI 資料庫。 | 代理只處理已設定的目標。切到其他部署時不顯示本機整合的健康資料。代理成功不代表直連已驗收。 |
| **受管入口**，按需選配 | 沿用組織閘道處理內網連線、瀏覽器不宜持有的憑證或企業工作階段。靜態 UI 可保持原樣。 | 這條路徑需要可信任的伺服器。若無法辨識個人、限制目標與留下稽核，維持受限存取。禁止靜默改用共用高權限金鑰。 |

**多人授權和連線方式是兩個獨立選項。** 只要 AgentOS 能驗證組織簽發、以該部署為受眾的短效存取權杖，靜態直連也能支援多人。若必須隱藏上游金鑰，則需交由受管入口或 AgentOS 執行環境持有。關閉分頁後的監控、通知、排程、共用指派與部署同步交給常駐系統。

### 目前距離純靜態部署還差什麼

- [Dockerfile.ui](../Dockerfile.ui) 取固定版本後套用 [agent-ui.patch](../agent-ui.patch)，以 `pnpm start` 提供 Next.js。[Compose](../docker-compose.yml) 指定伺服器端 `AGENTOS_URL`。目前 `src/api/routes.ts` 會把跨來源的 localhost 或 127.0.0.1 的 7777 連線改送 `/api/agentos`，另有 `/api/integrations/status` 探測三個內網服務。建置曾產生靜態頁面，並未證明兩條動態路由可在靜態主機運作。
- 增加獨立的靜態建置，保留原 Compose 建置。靜態輸入排除兩個動態 Route Handler，使用 [Next.js 15 靜態匯出](https://nextjs.org/docs/15/app/guides/static-exports)。把本機端口推定改為明確的連線方式。靜態版不呼叫上述兩條路由，System 標示「此部署未提供內網探測」。[本機 CORS](../app.py) 目前明列兩個 3000 來源，新主機須另核對。
- 收斂目前分散在 `src/api/os.ts`、`systemReads.ts` 與串流 hooks 的請求。各工作區只給操作、資源識別碼與取消訊號，由共用連線模組決定目標、授權、逾時與回應是否仍有效。直連與固定代理共用同一套頁面。保留唯讀 15 秒期限，串流另驗中斷、重連、上傳與取消。

## 連線、範圍與資料契約

**一次只使用一條連線。** CP-00 從畫面新增，不需手動編輯設定檔。下列範例供後續由部署者預設連線和接入 SSO 時使用，尚未實作。

```json
{
  "connections": [
    {
      "id": "factory-test",
      "label": "Factory 測試",
      "environment": "test",
      "transport": "direct",
      "baseUrl": "https://agents.test.example.org",
      "auth": "manual"
    },
    {
      "id": "factory-prod",
      "label": "Factory 正式",
      "environment": "production",
      "transport": "direct",
      "baseUrl": "https://agents.prod.example.org",
      "auth": "oidc",
      "issuer": "https://login.example.org",
      "clientId": "agent-ui",
      "audience": "factory-prod"
    }
  ]
}
```

- **設定信任。** 個人版允許手動新增目標，送出前顯示實際主機。受管版只信任部署者發佈的設定和允許清單。ID 必須唯一，綁定完整來源與基底路徑。機密、URL 帳密、查詢字串及片段一律拒收，正式環境限 HTTPS。不得從分享網址、回應或重新導向改寫授權目標。
- **分享與切換。** 新連結在現有查詢鍵外只增加 `connection_id`，例如 `?connection_id=factory-test&view=system&system_section=approvals`。未知 ID 停在選擇頁。跨環境連結先確認目標再重新認證。舊書籤缺 ID 時，單一設定沿用原路徑，多個候選先選環境。既有 `endpoint-storage` 僅作個人版候選，不能覆寫受管設定。
- **隔離。** 切換時解除工作區與舊憑證的綁定，保留該連線在本頁記憶體中的獨立 Token。中止舊讀取與串流、清除舊詳情與游標並遞增連線版本。讀取結果必須符合連線版本、資料範圍與選取項目。換 DB 只重設與該 DB 有關的資料。返回、重整及重連都要再次核對資源歸屬。
- **最少讀取。** 先讀健康與版本，再依目前畫面取資料。維持分頁及按需詳情，不掃描所有歷史紀錄。分頁隱藏時停止自動更新。錯誤僅影響對應來源，重試不重載整頁。

| 問題 | 3.2.1 可查的來源 | 呈現與限制 |
| --- | --- | --- |
| 服務是否可達，哪些資料可讀？ | `GET /health`、`/info`、`/config`，選配 `/factory/revision` | 分列可達、驗證、各功能可讀性與可執行動作。健康成功不能推論已登入。沒有 Factory 擴充也能用原生目錄。 |
| 有哪些待辦？ | `/approvals?status=pending` 的 `meta.total_count`、`/queue/stats` 的 `counts.queued` 與最久等待時間，明細讀 `/queue/jobs` | 依部署與可見權限標示，以上路由沒有 `db_id`。選擇 DB 不會把待審或 Queue 變成該 DB 的統計。缺值不能填零，只呈現允許的工作摘要。 |
| 執行證據在哪裡？ | `/sessions/{session_id}/runs/{run_id}`、`/traces`，另參考 `/schedules/{schedule_id}/runs` | 核對環境、DB、元件、Session 與 Run。Workflow 父層使用 `type=workflow`，另保留 Session 實際儲存類型。待審未帶 DB 且有多個候選時請使用者選擇。多筆 Trace 供選取，未命中保持空白。 |
| 品質或穩定性有變化嗎？ | `/metrics`、`/os/metrics/runs`、`/os/metrics/latency`、`/eval-runs`，選配 `/factory/experiments/runs` | 顯示來源、時間窗與分母。Overview 目前只讀最近五個 Session 各自的最新父層 Run。評測須對齊資料集、評測器版本與案例才做比較。 |

回應判讀沿用[本機契約](agentos-api-contract.md)及 [OpenAPI 清單](agentos-api-openapi-3.2.1.md)。200 空集合表示目前可見範圍無資料。401 提示重新認證，403 說明沒有權限，404 保留資源不存在、不可見或路由缺席的可能。503 只有在確認設定缺失時才顯示未配置，其他情況標示暫時無法使用。瀏覽器未拿到 HTTP 狀態時提示檢查網路、TLS 或 CORS，不猜測原因。**禁止使用寫入請求探測功能。**

## 身分、Token 與 Vault

| 使用情境 | 憑證放哪裡 | 重新整理或到期後 |
| --- | --- | --- |
| 單機開發、既有 POC | 使用者手動提供 Bearer Token，僅留在當頁記憶體。共用 `OS_SECURITY_KEY` 限可信任的本機開發。 | 重新輸入後才能讀取受保護資料。保留非敏感的導覽位置，不能把先前成功的連線狀態當成已登入。 |
| 多人使用，組織已有 IdP | 預設採 OIDC 登入及 OAuth Authorization Code + PKCE S256。瀏覽器是公開用戶端，只在記憶體持有短效 API access token。不要把 ID token 當成 AgentOS 憑證，也不在 UI 嵌入 client secret。 | 透過既有 SSO 工作階段重新取得權杖，必要時重新登入。初次導入 SSO 時不保存 refresh token。確認登入回呼、state、nonce、簽發者及目標一致。 |
| 禁止瀏覽器取得上游金鑰，或需集中輪替 | 受管閘道可用 Secure、HttpOnly、適當 SameSite 的工作階段 Cookie，並防範 CSRF。服務金鑰交由工作負載管理，需要集中保存時可接 Vault。 | 閘道負責過期、登出與失效。無法取得有效憑證時停止該操作，不能回退到其他環境或要求使用者貼上管理金鑰。 |

**目前程式的基準。** 比對 Agent UI `4a94f0f` 與 POC patch 的 `src/store.ts`、`AuthToken.tsx` 和 `Sidebar.tsx`，目前 `localStorage` 僅保存所選端點，Token 存於記憶體。`useAIStreamHandler.tsx` 和 `WorkflowRunLauncher.tsx` 使用 `sessionStorage` 記錄事件游標，鍵中包含資源 ID。舊[契約紀錄](agentos-api-contract.md)及補丁內的 README 曾描述 Token 可跨重整保存。以目前程式為規劃依據，仍需在實際發佈映像驗證。

- UI 不把憑證寫入 Web Storage、IndexedDB、網址、建置產物、錯誤回報、匯出或日誌。連線與游標只保留允許的非機密欄位。多人環境若禁止本機留下資源 ID，游標也改放記憶體。記憶體仍受惡意頁面腳本影響，需限制第三方腳本、內容來源與不可信輸出。[OWASP 工作階段指引](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- 多人模式須先證實 IdP 允許瀏覽器完成授權流程，且 AgentOS 或可信閘道確實驗證簽章、期限、簽發者與受眾，並正確對應使用者與權限。不能直接接受組織權杖時才評估既有閘道轉換。[OAuth 安全實務](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.1)與 [JWT 存取權杖驗證](https://www.rfc-editor.org/rfc/rfc9068.html#section-4)
- 登出時清除憑證、持有的內容、串流及授權結果，受管模式另終止伺服器工作階段。若登入已過期，重新登入只恢復讀取，不能重送先前的操作。[OWASP CSRF 指引](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

### 何時值得接 Vault

若需求只是「重整後不用貼 Token」，先做 SSO。當多個環境有長效服務憑證，且需要集中撤銷、輪替或查核讀取者時，再試行 **HashiCorp Vault**。若憑證只供模型或工具使用，可只改 AgentOS 的部署，UI 不必感知 Vault。

1. 以工作負載身分透過 [Vault Auto-auth](https://developer.hashicorp.com/vault/docs/agent-and-proxy/autoauth) 取得受限權限。每個環境只讀獲准的機密路徑。UI 無 Vault Token、路徑選擇器或取回明文的端點。
2. [KV v2](https://developer.hashicorp.com/vault/docs/secrets/kv/kv-v2) 可保存靜態服務金鑰及其版本。[Vault Agent](https://developer.hashicorp.com/vault/docs/agent-and-proxy/agent/template) 可在受信任環境交付機密。由金鑰簽發端建立替代值、切換使用端、驗證新值，再撤銷舊值。KV 版本更新本身不會撤銷上游金鑰。
3. 驗收輪替、撤銷與 Vault 中斷。確認瀏覽器只接收操作結果，無有效金鑰時拒絕執行。[Vault 稽核](https://developer.hashicorp.com/vault/docs/audit)需啟用，能追查機密存取。另在 AgentOS 或閘道記錄實際操作者及業務結果。即使金鑰保存在 Vault，共用金鑰本身仍無法區分個人。

## 從唯讀到可操作

以下是建議的職責分工。實際可見範圍取決於部署端授權，禁止用前端選單扮演角色。先驗證[身分、路由權限與資料隔離](https://docs.agno.com/agent-os/middleware/jwt)三者，再逐一啟用操作。

| 職責 | 預期可做 | 預設限制 |
| --- | --- | --- |
| 檢視者 | 查看獲准的健康、版本、狀態與摘要 | 原始輸入輸出、檔案與敏感 Trace 另需授權 |
| 操作員 | 對指定元件啟動、取消或繼續符合條件的 Run | 禁止自行批准自己的請求或管理角色 |
| 審核者 | 依依據對指定待審項目提出決議 | 不附帶模型執行、部署或全域管理權限 |
| 平台管理員與稽核員 | 管理員在既有系統配置連線政策及角色，稽核員查詢記錄 | 分開授權。控制台不提供金鑰明文或修改稽核紀錄的入口 |

**執行端必須逐次驗權。** 除原生端點外，逐一驗證 `/factory/*`、串流、附件及直接 API 呼叫。授權涵蓋環境、資源、動作、內容欄位及擁有者。敏感資料須由來源過濾。瀏覽器遮罩只改善呈現。受管環境不得保留可繞過個人授權的共用入口。既有本機 Chat 與 Workflow 操作保留，不能因此認定已適合多人使用。[OWASP 授權指引](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)

### 首項管理操作採單筆審核

1. 從 `GET /approvals/{approval_id}` 重新取得狀態與待核准的動作。比對環境、資源、風險、申請者及可見證據。若缺少決策所需資訊或無法落實職責分離，顯示原因並保持唯讀。
2. 只有部署端能驗證指定審核者、拒絕重複決議並保存理由與結果，才開放確認。依 [Agno Approvals](https://docs.agno.com/agent-os/approvals/overview)，啟用使用者隔離時，非管理員即使有 `approvals:write` 仍可能收到 404。若現有版本無法授予足夠狹窄的權限，改連既有審批流程，不授予全域管理員作為捷徑。
3. 確認視窗顯示正式環境標記、目標、影響與理由。一次只提交一筆 `POST /approvals/{approval_id}/resolve`。等待時停用重複送出。衝突、逾時或斷線時重讀 `GET /approvals/{approval_id}/status` 與詳情，結果不明時維持「未確認」。
4. 分開顯示「已決議」和「執行狀態」。只有原 Run 仍要求繼續、權限足夠且操作者再次確認，才允許 Continue。串流重連不能建立另一個 Run。
5. 從執行端查回操作者、時間、環境、資源、動作、理由、前後狀態、結果及關聯識別碼。拒絕與衝突也須可查。不記錄 Token、完整提示詞或工具參數。先驗證 AgentOS 的授權稽核涵蓋哪些欄位，缺漏交由既有稽核系統補齊。

## 分階段交付與驗收

本表接續[既有 F01～F17 計畫](agent-ui-capability-plan.md)，各項均為待辦。**CP-00 可單獨交付，CP-01 至 CP-03 組成後續營運版。** 通過 CP-04 後才對多人開放。所有階段都可獨立於 Vault 運作。

| 順序 | 交付與主要負責端 | 完成條件 |
| --- | --- | --- |
| CP-00 | 前端整合多組 AgentOS 網址與 Token 表單、測試與頁首切換 | 不增加後端。兩組連線來回切換免重貼，改網址不沿用 Token，重整只留下連線設定，單筆失敗不影響其他連線。 |
| CP-01 | 前端與建置維護者提供靜態直連和原 Compose 兩種建置 | 在只供應靜態檔的主機開啟九個工作區。用瀏覽器可達的隔離 AgentOS 驗證清單、Chat 串流、上傳、Workflow、重整與錯誤恢復，全程零次呼叫 UI 的兩條動態路由。原 Compose 與 fixture 另做回歸。 |
| CP-02 | 前端擴充環境診斷、分享連結及跨頁範圍 | 用兩個有相同資源 ID 的測試環境，讓 A 的慢回應晚於 B。切換、返回、登出、DB 切換及 401 後，舊憑證或資料跨環境出現次數為零。未知連線不送請求。檢查 Web Storage、產物和記錄均無測試 Token。 |
| CP-03 | 前端以現有讀取端點串接待辦與證據 | 完成待審 → Run → Trace 的營運路徑。再驗空清單、403、503、逾時、多筆 Trace 與不同 DB。待審至指定 Run 最多兩次點選，選 DB 除外。375 px、桌機、125% 縮放及鍵盤導覽可用。管理寫入請求為零。 |
| CP-04 | 平台與身分管理者接入個人 SSO、資料隔離和稽核 | 使用兩位不同權限與資料範圍的帳號驗證允許及拒絕。包含直接呼叫、錯誤受眾、過期、跨使用者資料、敏感欄位及 Factory 擴充。未取得伺服器端證據前維持單機使用。 |
| CP-05 | AgentOS 維護者與前端交付單筆審核 | 在隔離環境驗證批准、拒絕、自審被拒、兩人同時決議、回應遺失與稽核回查。最多一個決議生效，無自動續跑。無法滿足時保留唯讀。 |
| CP-06 | 依需求分別交付營運與品質功能 | 排程先驗背景執行器，Queue 先驗重入列和重複執行風險。告警由外部系統在 UI 關閉時仍可送達。A/B 追查能指出版本與退步案例，資料不齊時不作放行判斷。 |
| 選配 | 基礎設施團隊試行 Vault | 以一組非正式環境的服務憑證驗證讀取範圍、輪替、撤銷、稽核及中斷處理。無 Vault 的既有部署仍可獨立運作。 |

### CP-01 純靜態部署的測試準備

先把[現有 fixture](../docker-compose.ui-fixture.yml)分成兩種測試路徑。原路徑保留 Docker 內網代理。另為靜態版準備只綁 loopback、允許測試來源且能回應預檢的模擬端點。現有 mock 沒有對主機發佈連接埠，單靠它通過代理驗收無法證明直連可用。

以相同案例比對兩種建置，分開記錄模擬結果與實際部署證據。靜態版只使用原生能力時，不需設定 Factory、Langfuse、Vault 或企業 IdP。營運版不建置跨環境資料倉庫、帳號管理後台、排程引擎或部署引擎。
