# Agno POC Agent UI 驗收與畫面證據

<a id="gw-tests"></a>
## GW｜Phase 2 APISIX Standalone 驗收矩陣（本機整合已執行，公司 UAT 待驗）

[能力計畫](agent-ui-capability-plan.md#gw-plan) · [API 契約](agentos-api-contract.md#gw-contract) · [交付與回復](agent-ui-implementation-log.md#gw-handoff)

<a id="gw-local"></a>
### 2026-12-21 本機結果

獨立 agno-gw-local，原始碼基準 d91d365、UI 4cab489 加工作區變更。下列測試使用固定模型及合成資料。正式服務未切換。重跑見[操作說明](../gw/README.md)與[驗收程式](../gw/check.py)。公司 UAT 及 PROD 皆未核准。

| 項目 | 本機觀察 | 尚未驗證或未開放 |
| --- | --- | --- |
| GW-01 | [Remote](../gw/provider_remote.py) 三個類別均通過表單、multipart、SSE、查詢和已完成 Run 的取消 HTTP 200。Metadata 使用帶認證的 AgentOSClient，讀取與取消由薄層送出，Provider 補入 session_id。下架再發布 Team、Workflow 前後節點摘要相同 | 取消執行中工作、重連、續接及檔案上傳 |
| GW-02 | Vault dev 分離四個工作負載。真實委派缺證明或假證明拒絕。過期、停用、輪替用政策單元測試 | 企業 Vault、AppRole 與正式輪替演練 |
| GW-03 | [政策測試](../gw/policy.test.mjs) 6/6。真實 PostgreSQL 預留競爭、429、202、逾期與終態。雙方可用 Impact，只有支付可用 Regression。限定步驟直接呼叫及未預留均拒絕。父紀錄失效後拒絕查詢 | 父紀錄為測試資料，正式流程引擎、多跳與變更中心自動同步待接 |
| GW-04 | APISIX 3.15.0，rewrite pre 10000、access forward-auth 2002、post -2000。歧義 URI、重複標頭、外部探針拒絕。受控 echo 測試確認移除 Cookie、原證明及換發 Authorization。停控制台回 503 | 公司插件、TLS 信任鏈及錯誤 2xx 全鏈故障注入 |
| GW-05 | [實測](../gw/verify.mjs) 確認簽章、錯誤 kid、目標、方法、動作、Run、期限上限與短效到期。管理來源不能使用業務 JWT。APISIX 停機仍可探測。工作區跨租戶及跨使用者拒絕 | 正式多把公鑰交替、額外營運摘要及完整工作區串流 |
| GW-06 | 本地驗簽、覆寫代填身分、跨租戶查詢拒絕、相同鍵重播為同一 Run、改內容 409。另有[程序內隔離測試](../gw/provider_test.py)。固定模型沒有私有工具、知識庫或外部憑證 | 專屬 DB、私有向量及備份隔離、實際副作用。目前不應發布這些能力 |
| GW-07 | [Consumer](../gw/network.mjs) 經 Gateway 成功，原生埠、受保護入口或替代代理無法直達。驗證三種憑證組合，新增 Run 0。可達網路另驗無客戶端憑證 TLS 失敗、有憑證但錯誤授權 401／403 | 公司 ACL、代理清冊與主機防火牆 |
| GW-08 | 匯出及 gate 測試 4/4。單節點實測版本、匿名拒絕、合法 Metadata、重複標頭與歧義路徑。停機後重新通過 | 公司多節點漂移、合併與回復。匯入格式限 JSON 相容 YAML |
| GW-09 | 即時撤權阻擋執行與讀取，另一租戶仍可用。授權與回報 correlationId 一致。[Session 測試](../gw/session-test.mjs) 使用六份 migration 和真實 UI 路由，驗證 CSRF、Viewer、Developer、角色降級、Session 撤銷、202 及衝突 409 | 斷線、長任務續租與漏報的自動對帳、既有 SSE 清理、瀏覽器操作未完整驗證 |
| GW-10 | [停機回復](../gw/faults.py) 控制台停機回 503、TLS 入口停止拒連、APISIX 停止仍可診斷，復原後 200。UI Node 172/172、TypeScript 與隔離 Next.js 15.5.18 production build 通過，含 Direct、versioned、GitOps 與雙方核准測試 | 未對既有 Managed、Direct 或公司 GitOps 做整套線上瀏覽器回歸 |

**可追溯樣本**　13:29 UTC 這輪以 Provider 歸屬資料表計數，網路、業務政策、管理與委派、Session、Remote 分別新增 0、5、3、1、9 筆，與預期相符。限定步驟 revision 17，Run `504e1edd-232c-449b-8f06-dd3909a6f530`。Session revision 19，Run `ac6d175d-c803-4772-b91f-2038c0ce2b64`，correlationId `c1c47a3e-b02a-4289-b008-dab47f374222`。此為分組新增總數，沒有逐案的上游轉送計數器。

**環境**　APISIX YAML data_plane 單節點 d93e9b5fa990、local-1，configHash `b2f02ed0e416de13a9aa592c386fda4651448e57d33de0ae2ba778fdbe231222`。映像 ID 前綴為 APISIX 57f35b524d54、Agno 3.2.1 833882bc1e02、Control Plane 4c06fe7c26b7、PostgreSQL 16 3cbd775daa28、Vault 1.18 20bce4b1fc21、Nginx 7cac34a4d72b。

### 完整驗收條件

**基準資料**　UAT 建立支付開發課與保險系統部各自的 Runtime、Developer、Viewer、服務帳號及可辨識但不含真實個資的測試資料。技術服務處以 Knowledge Runtime 發布 Impact Analysis 供雙方使用，Regression Test 僅授權支付方，保留一項未發布能力。另備限定 Workflow／Step 的訂閱及同名不同環境目標。使用者沒有提供方 Runtime 操作權或秘密。

**判定方式**　逐案記錄 APISIX 是否轉送、授權決策、Provider 驗證結果與實際新增 Run／副作用次數。Gateway 拒絕須零業務轉送。Provider 拒絕可收到請求但不得執行。任何拒絕都須零新增業務 Run、零資料洩漏，不能只看 UI、HTTP 狀態或預檢。網路層拒絕以連線及防火牆紀錄佐證。

| 案例 | 測試與必備證據 |
| --- | --- |
| [ ] GW-01 路由 | 同一 Runtime 新發布兩個元件，YAML 摘要不變。記錄實際 RemoteAgent／RemoteWorkflow 的 Metadata、multipart、SSE、Run 查詢及取消。Team 另測。未授權的查詢、續接、管理、跨環境與歧義路徑均拒絕。記載需轉接或不支援的版本差異 |
| [ ] GW-02 身分 | 只有獲准自主服務能憑本機 Token 使用一般分析，無事前 operationId 或建檔往返。停用、過期、輪替後已撤銷的 Token 拒絕。同機 Developer 與 Viewer 代表本人呼叫結果不同，缺少或偽造執行上下文不得改用自主權限 |
| [ ] GW-03 政策與配額 | 雙方 Developer 可用 Impact Analysis，僅支付方可用 Regression Test。未發布、單純平台管理員、失效訂閱及直接呼叫限定步驟均拒絕。核對父 Run 及目前步驟，預檢失敗不啟動父流程。並行競爭只預留一次，超限 429。202、斷線、逾期待對帳不提前釋放，終態回收，無配額支援時不允許繞過 |
| [ ] GW-04 攔截 | 核對插件實際順序、Host／方法／URI 與最終上游一致。Cookie、原始 Token、執行證明及偽造身分標頭不進 Agno。非 Gateway 來源無法查詢授權。403 零轉送，政策、TLS 或連線故障回 503。錯誤 2xx 缺有效委派仍零執行 |
| [ ] GW-05 委派與管理 | 測試簽章、kid 輪替、期限上限、目標、方法、動作、Run 不符皆拒絕。驗證 FLT-02 健康與受限摘要、MGD-07 本租戶代理。probe 不得執行，workspace 不可跨租戶。APISIX 停機仍能診斷，跨服務執行禁止改道 |
| [ ] GW-06 提供端 | 證明 Provider 本地驗簽，無同步授權回查、控制台 DB 權限或重扣名額。測同租戶不同人及跨租戶代填 user_id／session_id、查詢、取消、Memory、Knowledge、向量檢索、檔案、工具與 Trace。專屬部署另驗獨立帳號及資料邊界。副作用同鍵同內容只一個 Run，異內容 409，逾時未知不自動重送 |
| [ ] GW-07 直連 | 從 Consumer 容器以自身 Token、舊 OS_SECURITY_KEY 或無憑證直達 Provider 原生 Port、Host 映射及替代代理，均零新增 Run。分測網路拒連、mTLS 握手拒絕及可達 HTTP 層時的 401／403。在隔離環境驗證有效測試 JWT 缺可信來源仍拒絕。不可將網路逾時當成已測本地驗簽 |
| [ ] GW-08 交付 | CI 比對各節點受限版本探針與預期摘要，再實測允許及拒絕，外部不可讀探針。缺 #END、語法錯誤、路由重疊、部分舊版或探針正常但授權失效均阻止放行。回復後保留撤權且其他公司路由不變 |
| [ ] GW-09 撤權與稽核 | 不改 YAML 即阻擋下一次授權、排隊派送、子呼叫、讀取及重連。分記已簽發 JWT 到期前可能有效、到期後必拒的時間點。既有 SSE 可繼續，驗證 UI 清理、授權取消及未確認狀態。以 correlationId 串起決策與適用的父子 Run，無 Token 或業務資料 |
| [ ] GW-10 整合 | 用真實 APISIX、Control Plane、PostgreSQL、AgentOS 跑雙租戶成功、拒絕、故障及回復。Direct 無 Gateway 仍可用，Managed 不回退，既有工作區、versioned、gitops 及雙方核准流程回歸 |

**交付證據**　每案分開填本機／公司 UAT、日期、測試 Run ID、程式及映像版本、APISIX 模式與版本、節點設定摘要、政策 revision、預期與實際結果、去敏證據連結及未驗限制。模擬測試及舊 TR／HYB 結果不得代填。UAT 驗收與 PROD 切換核准分列。

## CFG-09a

隔離正式建置 `Sz5AE6uOOD7AKceQIQZyO`，PostgreSQL 16 與 Chrome Run `ee108024`，8/8 檢查通過。Node 測試 167/167 通過，相關元件 ESLint、建置型別檢查通過。

- Compose 展開確認多租戶預設搭配 versioned、覆寫 legacy／gitops、關閉多租戶並保留 versioned。後兩種替代設定只驗證組態，未做完整瀏覽器回歸。
- 兩位平台管理員均無租戶成員資格。Chrome 填入含首尾空白的 ` risk-unit `，送審後查無租戶。申請人自審回 403，另一位從平台變更中心核准後，資料庫才出現 `risk-unit`、風控部、active、版本 1。未自動加入成員，兩個頁面均未發送租戶範圍請求。
- versioned 拒絕直接寫入 Runtime、Team、角色綁定及建立帳號時夾帶角色，均回 409。相同帳號移除授權欄位後建立成功。另驗證配額直接儲存、超額審核、版本回復、跨租戶訂閱及預檢。進階 YAML 編輯器未逐項做瀏覽器驗收。
- 既有本機資料庫只讀盤點為 1 位啟用的平台管理員、0 個啟用租戶，已有版本表。未切換服務，未建立真實帳號或租戶。隔離測試未使用現場 Vault 動態權限。

在已安裝相依套件、Chrome 和 Docker 的 `agent-ui-delivery` 目錄，以 PowerShell 重跑隔離驗收。

```powershell
$env:TEST_TENANT_UI = '1'
node tests/versioned-config-isolated-live.mjs
```

**最新局部驗證**　150 項本機單元及回歸測試、TypeScript、相關 ESLint 與隔離 PostgreSQL 局部測試通過。既有 versioned 設定流程亦於隔離 build 與 PostgreSQL 測試通過，該 build 不含最後補入的所有新檔。詳細範圍和未驗項目見 [Phase 2 實作交接](agent-ui-tenant-rbac-handoff.md)。TR 產品驗收仍待執行。

### 租戶選擇器與登出確認的局部驗證

- HTML 原型以 Chrome 在 1440、900、375 px 確認租戶先於環境、多租戶縮小查詢後選單保留、單租戶無下拉、設定首頁無 YAML。取消與 Esc 保留未儲存的租戶名稱，確認後進入模擬登出頁，可重新進入。
- Managed 前端以本機 Next 開發伺服器及 Playwright 攔截 API。執行 `UI_ORIGIN=http://127.0.0.1:3000 node tests/tenant-picker-logout.mjs`（在 agent-ui-delivery 下執行，伺服器啟用 Managed，連接埠可調）。雙租戶 1440 px、單租戶 375 px 通過。確認切換後按新租戶載入、取消與 Esc 零次 logout、確認一次 POST。另通過 TypeScript 及本次修改檔案的 ESLint。
- 此結果不代表已驗證正式 PostgreSQL、跨租戶總覽、實際 Cookie 撤銷或完整 TR-04。


### TR 原型檢查（與下方產品驗收分開）

本次在本機用 Chrome／Playwright 操作 [HTML](agent-ui-ux-prototype.html#hybrid)，1440、900、375 px 均通過下列示例，未觀察到頁面水平溢出或未處理的瀏覽器錯誤。

- 從成員頁確認 Bob 無法指派 Tenant Admin。以 Alice 嘗試移除最後一位租戶管理員被阻擋。新增 Mary 到支付開發課為 Developer，核准後原有保險 Viewer 保留。
- Cletus 從支付 Developer 切換至保險 Viewer，工作區不提供執行，保險艦隊不可主動刷新。另一輪核准保險角色改為 Developer，重選該租戶後顯示新角色。
- 移除支付成員後只剩保險 Viewer，再移除保險成員後顯示無租戶權限。另驗租戶折疊、艦隊詳情跳授權、雙向切換、表格、大量資料及 Direct 不出現租戶選單。
- js-yaml 可解析兩筆 RoleBinding、一筆 SharedService、一筆 ServiceSubscription。只驗範例語法和關鍵欄位對應，未以正式 Schema、資料庫或服務端驗證。

<a id="tenant-rbac-tests"></a>
## TR｜Phase 2 產品驗收（待執行）

舊版證據只供回歸。依 [TR 規格](agent-ui-tenant-rbac.md) 驗收，以下不可用 HTML 示範取代。使用獨立測試帳號與可重置資料。固定 Alice 只有平台權、Bob 是支付租戶管理員、Cletus 在支付為 Developer 且在保險為 Viewer、Ken 是支付 Operator、Mary 是保險 Viewer。另建無租戶、停用、另一位平台管理員與各租戶獨立審核人。以同一帳號、不同租戶、同名能力及相同本地 ID 驗隔離。

| 案例 | 操作與必要結果 |
| --- | --- |
| [ ] TR-01a 資料與並發 | 同一 userId 可有兩個 tenantId。並發建立相同 pair 不同 bindingId 只有一筆成功。錯誤角色、空環境、跨租戶 runtime、殘留 Team 欄位及重複 YAML 鍵拒絕。查 DB 無部分寫入 |
| [ ] TR-01b 無成員 | 無成員回空租戶清單，不能取得 Viewer 或讀取資源。移除最後一筆一般成員角色後重新登入仍無權。停用帳號的所有 Session 失效 |
| [ ] TR-02a 矩陣 | 五角色逐一直接呼叫摘要、測試、執行、取消自己與他人、排程、Queue、成員、平台、稽核與敏感內容 API。核對允許與拒絕。額外明授前 Alice 可管理但不能執行；明授後只在該租戶可執行 |
| [ ] TR-02b 範圍 | Cletus 在支付 UAT 可啟動，保險 UAT 僅摘要。另設僅 UAT、單一 Runtime 限制，嘗試 PROD 及其他主機。偽造 Header、URL、body、快取或分頁游標不能擴權。兩分頁同時使用不同租戶不互改 |
| [ ] TR-03a 成員生命週期 | 既有帳號加入、修改、退回、撤回、核准、套用、移除、回復。每步核對目前角色、pending 狀態、revision、重試冪等與稽核。移除後原 Session 下一次請求失敗，其他租戶及歷史資料不變 |
| [ ] TR-03b 委派與競爭 | Bob 不可改自己、管理員、越界或自審。只有平台可提管理角色且另一平台管理員核准。並發移除最後兩名管理者最多一筆套用。過期 revision、審核人中途失權、無核准人、混合越界批次均不得生效 |
| [ ] TR-04a 艦隊 | 清單、搜尋、URL、釘選、最近、折疊、總數、健康及批次刷新先驗權。無 Team 欄位。依 ownerTenantId 驗每台 test。混合權限批次不越權。切租戶篩選不改角色。授予 invoke 不增加提供方主機 |
| [ ] TR-04b 瀏覽器 | 1440、1024、375 px 和鍵盤操作五分頁、切租戶、成員表單、差異審核、變更中心與重新登入。切換後不得顯示舊草稿、慢回應、快取、SSE、Run 或私人內容。Viewer 無寫入按鈕，手工送 API 仍拒絕 |
| [ ] TR-04c 選擇器與版本 | 0／1／多租戶各驗一輪。單租戶無下拉仍有名稱與正確請求範圍，多租戶在環境前且搜尋或空結果不移除切換器。versioned 主頁不見 YAML，儲存、比較、回復與進階授權匯出可用。gitops 仍依原權威來源 |
| [ ] TR-04d 登出 | 取消、關閉、Esc 保留草稿、焦點及 Session，均零請求。確認連點只送一次 POST 並驗 204、Cookie、跨頁籤與返回鍵。401、到期、強制登出不需確認 |
| [ ] TR-05a 雙向共用 | A 提供給 B 且使用 B 的能力。以相同名稱不同 ID 測兩方向與環境。僅目錄可見、只核一方、到期、撤權、配額、提供方停用、必要步驟未授權皆不可執行。雙方不同人核准且成功套用後 tenant 可直接及流程使用，step 直接呼叫或偽造父 Run 均拒絕 |
| [ ] TR-05b 資料 | 比對兩租戶執行、子 Run、工具憑證、向量搜尋、檔案、Trace、匯出與使用量。缺少隔離分區應拒絕且無上游副作用。核對重試不重跑，呼叫方無提供方原始 Run 權 |
| [ ] TR-06 移轉 | 測唯一映射、同名不同 ID、一對多、角色衝突、局部範圍、舊 per_team、無 owner、舊待審與 step。預演重跑無差異。未核准擴權數必為 0。新模式舊 API、匯入、CLI 與回復不可繞過 |
| [ ] TR-07 回歸 | versioned 和 gitops 分別驗權、儲存、同步失敗、DB 交易失敗、外部授權唯讀及政策不可用。Direct 不要求租戶，Agno Team 列表、聊天、串流及取消照常 |
| [ ] TR-08 回復 | UAT 切換後撤權再模擬失敗回復，驗證停用與撤權仍有效，不會同時讀取新舊授權；不能證明時保持封鎖。附核准人與切換判定 |

每項紀錄建置版本、模式、資料版本、測試命令、預期與實際結果及去敏證據。拒絕案例同時斷言 HTTP 結果、狀態未變與上游呼叫次數。未執行標示未驗，不得記 PASS。


## Versioned Configuration Acceptance

**2026-12-19 本機驗證進度（建置 `gz8IiJSVO0kO6toFHnoqB`）**：

- **靜態與單元測試**：`tsc --noEmit` PASS（0 錯誤）、`eslint src` PASS（0 錯誤）、`node --experimental-strip-types --test agent-ui-delivery/tests/*.test.mjs` PASS（**126/126**，含 `tests/versioned-configuration.test.mjs`）。
- **建置與 Direct 隔離**：`next build` + `check-direct-build.mjs` PASS（建置 `gz8IiJSVO0kO6toFHnoqB`，245 來源檔／297 產物檔）。
- **實機 PostgreSQL 16 E2E（無任何 Git 設定）**（`node tests/versioned-config-live-e2e.mjs`，Run ID `b383fac4`，臨時容器已自動清理）：
  - `cfg09Migrations0001to0005Idempotent`：**PASS**（`0001～0005` 兩次執行冪等）
  - `cfg09LegacyWriteBlocked`：**PASS**（舊 `POST /runtimes` 回 `409 config_managed_by_platform`）
  - `cfg11DirectSaveV12ToV13`：**PASS**（Tenant `v12` 20 → `25` 回 `200 applied v13`，同鍵重試去重）
  - `cfg12ReviewAndApplyV14`：**PASS**（Tenant `v13` 25 → `40` 拒絕直存 `409 review_required`、送審 `202 in_review`、自審 `403 self_approval_forbidden`、第二獨立 Platform Admin 核准後 `200 applied v14`）
  - `cfg11RollbackCreatesV15`：**PASS**（`sourceRevision: 12` 回復建立 `v15` 並保留 `v14`）
  - `cfg13DualPartyInPlatformApproval`：**PASS**（保險申請 `regression-test-v1`，使用方核准仍為 `in_review`，提供方核准後轉 `applied` 且目錄立即變為 `active`）
- **尚待公司目標環境驗證（CFG-16）**：企業 IdP、外部 Vault、多副本跨節點失效通知與備份還原演練。

**測試計畫，以下案例全部尚未執行。** [CFG-09～16](agent-ui-capability-plan.md#versioned-configuration-tasks) 的完成證據只記本節新增的實測紀錄。舊 HYB、CFG、HTML 測試僅供回歸對照。原型的身分切換、陣列資料和示範核准按鈕不算正式測試。

### 測試基準

- 使用隔離的 PostgreSQL、正式建置及獨立登入工作階段。versioned 主測環境不設定 Git、CI、Webhook 或鏡像憑證。另保留 legacy、gitops 及 Direct 對照環境。每案還原測試資料，串聯案例須記錄起始版本。
- 支付開發課與保險系統部各有同名 UAT、PROD 資源，技術服務處發布 Regression Test。兩方可探索，支付已有有效訂閱，保險尚未訂閱。以受控測試提供方記錄實際呼叫次數、環境與資料分區，禁止帶入真實業務內容。
- 準備五種既有角色、同人在甲組 UAT 有管理權而乙組或 PROD 僅有讀權、無成員資格者，以及不同帳號的申請人、使用方審核人、提供方審核人與平台審核人。至少一名測試者同時具有兩方資格，用來確認不可重複計票。
- 額度樣本為 Tenant v12 並行 20、核定 30、硬上限 100。再用一組不同額度驗證沒有寫死。驗證端以交易前後的生效值、版本筆數、申請狀態、有效權限及稽核交叉比對。所有拒絕或取消案例均須確認無多餘版本、有效授權、部分更新或非預期外部呼叫。

### 案例矩陣

| 案例 | 操作 | 預期與必查結果 |
| --- | --- | --- |
| CFG-09-A | 全新安裝，既有資料庫重跑遷移兩次，分別啟動各模式與未知模式 | versioned 不取 Git 設定即可使用，舊資料不丟失、不重複基準，未設定沿用 legacy，未知模式拒絕啟動 |
| CFG-09-B | 帶有效訂閱、待審、已撤權及緊急封鎖切換。注入未歸戶、凍結後寫入、半途失敗及還原 | 不一致時阻擋切換。保留封鎖、歷史及可用管理員，待審不自動核准。舊工作不得雙寫。還原後重讀比對 |
| CFG-10-A | 試算 0、1、20、25、30、31、100、101、負數、小數及空值 | 1、25、30 直接儲存，20 無差異，31、100 需審，其餘拒絕。無差異不發起申請。核准 40 後再提 41 仍需審 |
| CFG-10-B | 甲組管理員提交乙組、跨租戶、未委派 PROD、全租戶配額或管理角色。偽造主體、狀態及核准結果 | 僅同筆範圍內合法操作通過。直接 API 也拒絕越界。無權看他人清單、差異、YAML 或計數 |
| CFG-10-C | 同批混合說明與擴權，再加入一筆非法目標。預覽後改內容、政策、相依或撤權 | 合法混合批次整體送審，非法整批不寫。原計畫不可再提交或降級成直存 |
| CFG-11-A | 從 v12 直接儲存 25，重新登入、換瀏覽器及重啟服務 | 只新增 v13，讀到 25，歷史與稽核一致，沒有待審或 PR。重啟後不重設 |
| CFG-11-B | 兩個工作階段以同一 v12 儲存不同值。雙擊、同鍵同內容重試、同鍵異內容、提交成功後丟失回應 | 單一勝者，另一過時請求 412。相同鍵重試取得原結果，異內容 409。無重複版本或申請 |
| CFG-11-C | 分別在寫歷史、更新生效值、關聯授權、寫稽核之間注入故障 | 交易失敗維持原版，無孤立資料、半套授權或誤報成功。恢復後能安全重試 |
| CFG-11-D | v13 比較並回復 v12，再測回復超額、封鎖、過期、缺相依、格式不相容、其他租戶同版號 | 合法回復產生 v14 且保留 v13，記錄來源 v12。超額送審，其他不合法操作拒絕或保持限制，不能恢復舊權限 |
| CFG-11-E | 對已生效的直存請求以原鍵重試，另以不同鍵重送舊版。對同一資源已有待審時再直存或另開一案 | 原鍵仍取得原結果，不被新版本誤判。不同鍵舊版 412，衝突中的新寫入 409。即時封鎖仍可用 |
| CFG-12-A | 提出 40，另一工作階段查看待辦。退回、補原因重提、本人撤回、他人撤回、對終態重送 | 202 後仍是 20。退回需原因，重提新案不繼承核准。僅本人可撤待審，重送不重複，所有非生效狀態保留舊值 |
| CFG-12-B | 同時送出最後核准、退回與撤回。重放決策。首票後撤銷審核人或申請人資格 | 僅一個終態，失敗方重讀，重放不重複計票。資格失效不能生效。核准有效且提交成功才有一個新版本 |
| CFG-12-C | 混合三個租戶的待辦與本人申請，分頁後以另一身分重開原網址。審核中撤銷可見範圍 | 先驗權才計數。無關單位看不到摘要、審核意見或申請存在。已失權的申請者也不能再讀內容，舊快取清除 |
| CFG-13-A | 保險申請 Regression Test。申請人自審、同人兼兩方、只核一方、雙方核准、PROD 漏平台核准 | 自審及重複計票拒絕。部分核准無執行權。UAT 雙方核准後才允許有角色者呼叫，PROD 另加審。支付及其他環境不變 |
| CFG-13-B | 使用者角色由 Developer 改 Viewer。縮小可見範圍、下架、租戶移除時仍有相依。再測撤銷單筆訂閱 | 目錄、圖表、本人權限、預檢與實際執行一致。依賴未解不破壞性套用。帳號及上游資料保留，僅目標訂閱受影響 |
| CFG-13-C | 兩副本跨節點撤權、緊急封鎖、在途串流、重啟、歷史回復。停掉快取通知後重試 | 下一步不能使用過期授權，既有受限串流停止。無法確認權限時拒絕。回復、重啟、到複核期限都不解鎖 |
| CFG-13-D | 以有歷史讀權但無匯出或編輯權者查看差異，直接請求 YAML、跨租戶同 ID 版本與回復。再以移除資源的舊 ID 建立新資料 | 只顯示當前獲准的去敏歷史。未授權匯出及回復均拒絕。新資源不能繼承原歷史、訂閱或秘密參照 |
| CFG-14-A | 1440、1024、375 px 分別跑立即儲存、跨帳號審核、比較回復。以鍵盤操作、返回修改、清空必填欄位、斷網 | 一般儲存一次確認，敏感變更顯示差異及原因。沒有 Git 跳轉、原型模擬按鈕、水平溢位或焦點遺失。錯誤可修正，未知結果不假成功 |
| CFG-14-B | 1,000 項能力、200 個使用單位。搜尋、末頁、圖表切換、舊頁深連結、切租戶時延遲回應 | 圖每頁最多五筆，統計只含可見資料。選取一致，不改 Fleet 作用中主機。舊回應不覆寫新範圍，待審與生效資訊分開 |
| CFG-15-A | 六類資源經表單、API、YAML 匯入同一差異，匯出指定版本再匯入。測密鑰、未知鍵、重複鍵、去敏摘要與未授權欄位 | 同樣的語意得到相同風險與審核要求。相同內容無差異，敏感欄位不外洩或被清空，非法匯入不寫入 |
| CFG-15-B | 禁用 Git 完成所有核心操作。若選配鏡像，再斷線、補送、重複及亂序通知、遠端改檔 | 無外部 Git 請求也能儲存、審核與回復。鏡像故障不回退已生效值，不反向寫入。未建鏡像時只可將鏡像子項標為不適用 |
| CFG-16-A | 對照 Direct、legacy、gitops、versioned，逐一測既有直接寫入、POST /users 夾帶角色、有效身分及 Run 操作 | Direct 不新增後端依賴，legacy 行為保留，gitops 維持既有保護及同步，versioned 無旁路且不誤擋正常即時操作 |

### CFG-16　證據門檻

1. 每個案例分別記錄「未執行／通過／失敗／阻塞／不適用」、建置及遷移版本、模式、範圍、輸入、預期、實際、重現步驟、去敏 requestId、changeId、前後版本與證據路徑。每個不適用項需附原因。關鍵負測試不可以功能尚未實作為由標為不適用。
2. 單元測試覆蓋政策與狀態轉移。真實 PostgreSQL API 測交易、競爭與重啟。正式建置瀏覽器測登入、送審與回復。需附型別、靜態檢查、建置、既有回歸及新測試結果。截圖不能取代 API、資料庫或授權斷言。
3. 本機、公司目標環境及選配整合分列。未驗證的企業身分、實際部署副本、還原程序列為待驗，不能沿用舊建置結論。安全隔離、授權、資料一致性或回復失敗均阻擋發布。只有已配置的外部整合才列其部署驗收，無 Git 模式不可省測。

## Tenant Permission Acceptance

> 以下為舊版驗收與原型紀錄。原先的 Git 合併與同步測試只適用 gitops。

**2026-12-19 本機驗證進度（建置 `x6vZwSBpAlgkoFbTr30lu`）**：進度只記在[任務清單](agent-ui-capability-plan.md#tenant-permission-tasks)。

- **本機已完成**：
  - `tsc --noEmit`：PASS（0 錯誤）
  - `eslint src`：PASS（0 錯誤、0 警告）
  - `node --experimental-strip-types --test agent-ui-delivery/tests/*.test.mjs`：PASS（**122/122**，含新增 `tests/tenant-permission-workflow.test.mjs` 覆蓋 HYB-05 範圍隔離與 YAML 可見性、HYB-08 訂閱擴權雙審／下架阻擋／縮小名單阻擋／提供方撤銷、HYB-09 Team Admin 委派邊界與禁自授、HYB-10 租戶移除計畫與越權阻擋）
  - `next build` + `check-direct-build.mjs`：PASS（建置 `x6vZwSBpAlgkoFbTr30lu`，239 來源檔／281 產物檔，Direct 隔離零污染，含新增 `/tenants/[tenantId]/config/changes/[changeId]/withdraw` 與 `/platform/config/changes/[changeId]/withdraw` 路由）
- **實機 PostgreSQL 16 + 正式版 Next.js + Playwright Chrome E2E**（`node tests/hyb-11-live-e2e.mjs`，Run ID `60e0db4c`，臨時容器已自動清理）：
  - `migrations0001to0004Idempotent`：**PASS**（`0001～0004` 兩次執行冪等）
  - `hyb05ScopedAuthzAndYaml`：**PASS**（甲組 UAT 可見 YAML；乙組 UAT 與甲組 PROD 回 `yaml: null`；越界提案回 `403`）
  - `hyb06Scale1000And200AndPermissions`：**PASS**（1,000 項能力 `page=1`／`page=200` 各 5 筆；200 個使用單位分頁正確；Bob `canRun=true`、Cletus `personal_role_read_only`）
  - `hyb07And08SubmitMineWithdraw`：**PASS**（並行 5 → 8 提案冪等去重 `202`、審核期間有效值仍為 5、重登 `GET C/changes?mine=true` 可查、他人撤回 `403`、本人撤回 `200` 與冪等重送 `200`）
  - `hyb09RoleDelegation`：**PASS**（Team Admin 嘗試授予 `team_admin` 回 `403`）
  - `playwright1440_1024_375ZeroOverflow`：**PASS**（1440×900、1024×768、375×900 登入、「租戶與權限」、「我的申請」顯示已撤回紀錄，0 頁面錯誤、0 水平溢出）
- **尚待公司目標環境驗證（非本機範圍）**：公司真實 Git PR 與受保護分支 CI、企業 IdP 群組同步、外部 Vault 集群與多副本集群同步。

| 任務 | 最小驗收案例與預期 |
| --- | --- |
| HYB-05 | 同一人是甲組 UAT 管理員、乙組及 PROD 唯讀。甲組合法提案成功，改目標、混入越界項目、直接讀 YAML 或送審均被拒。預覽後撤權也不能送審。平台管理員不因管理權取得 Run 執行權 |
| HYB-06 | 選 Regression Test，切換圖表仍選同一項。從提供方核對兩個使用單位的不同授權。未獲准單位不出現在列表與統計。單位可用、本人唯讀時顯示原因。切換租戶後延遲回應不回填 |
| HYB-07 | 新增訂閱，返回修改再送審。雙擊或重試只產生一張申請，重新登入仍可查。本人可撤回待審項，其他人不可。與合併競爭時重讀狀態。舊修訂須重新預覽。另測已合併未套用仍不可執行，套用後重驗才可使用 |
| HYB-08 | 將並行上限 5 改 8，審核中仍顯示有效值 5。另測發布可見但不能呼叫、有相依時阻擋下架、撤銷只影響指定訂閱、緊急封鎖立即阻擋且回滾不解鎖 |
| HYB-09 | 覆蓋五角色。新增、修改、移除一般綁定後核對實際授權及帳號保留。不可自授、改管理角色或透過外部群組升權。沒有管理權時不列他人成員資料 |
| HYB-10 | 平台管理員建立新租戶，驗證無預設訂閱或跨單位內容。改名保留 ID，配額異動標明全租戶。缺移轉與保留計畫、仍有相依或移除最後管理員均被阻擋 |
| HYB-11 | 1440、1024、375 px 測鍵盤、焦點、返回修改、切換範圍、空結果、錯誤與重試。1,000 項能力及 200 個使用單位測搜尋、篩選、末頁和圖表一致性，圖每頁最多五筆。確認一般申請不用 YAML 或複製 ID。Direct 無新增請求，舊 Managed 保持原流程 |

每案記錄建置版本、環境、測試身分與範圍、操作及實際結果。寫入案例附去敏 changeId、前後版本或拒絕原因，畫面案例附截圖。正式環境另驗真實 PR 建立與撤回、雙方審核、PROD 加審、IdP 撤權及多副本同步。未執行的項目標示待驗。

## Config as Code Verification

### 2026-12-18 本機單元、建置、實機 PostgreSQL 16 與 Playwright 驗收結果

- **版本與環境**：獨立前端 `agent-ui-delivery`（正式建置 `alAc_kBn2T9-SuPR-lDZR`）、Windows、Node v22.17.0、Next.js 15.5.18、PostgreSQL 16（`pgvector/pgvector:pg16`）、Chrome Playwright。
- **靜態與單元驗證**：
  - `tsc --noEmit` 與 `eslint src`：PASS（0 錯誤、0 警告）。
  - `node --experimental-strip-types --test tests/*.test.mjs`：PASS（**118/118**，含 `tests/multi-tenant-config-as-code.test.mjs` 完整覆蓋 CFG-01～08 與 HYB-03 規則）。
  - `next build` + `node scripts/check-direct-build.mjs`：PASS（建置 `alAc_kBn2T9-SuPR-lDZR`，236 來源檔／273 產物檔，Direct 隔離零污染）。
- **實機 PostgreSQL 16 + 正式版 Next.js + Playwright E2E**（`node tests/multi-tenant-live-e2e.mjs`，Run ID `23104f94`，臨時容器已自動清理）：
  - `migrationsIdempotent`：**PASS**（`0001`～`0003` 重複執行冪等）。
  - `hyb01TenantIsolation`：**PASS**（Alice 3 租戶／Bob 僅 `payment-dev`／Mary 僅 `insurance`；缺 `X-Tenant-Id` 400、跨租戶 403、路徑與標頭不符 400）。
  - `cfg02LegacyWriteBlockedAndAtomicUserCreate`：**PASS**（`POST /runtimes` 回 `409 config_managed_by_git`、`POST /users` 夾帶 `role/teamId` 整筆 409 且 `cp_users` 零殘留；純身分 `POST /users` 201、維運 `POST /runtimes/{id}/test` 200）。
  - `hyb02CatalogAndBindings` & `hyb03Preflight`：**PASS**（支付開發課 `active` 且 Preflight `canStart=true`，保險系統部 `not_subscribed` 僅可探索且 Preflight `canStart=false`）。
  - `cfg03PlanIdempotentSubmit`：**PASS**（Plan 200 附雙邊審核條件；瀏覽器夾帶 `status: approved` 回 422；相同 `Idempotency-Key` + 同摘要去重回 202、異摘要回 409）。
  - `cfg07EmergencySuspensionAndReconcile`：**PASS**（緊急封鎖 201 後立即阻擋 Preflight 回 `emergency_suspended`；Reconcile 拒絕任意分支 400、合法重查 202）。
  - `cfg06Playwright1440And375ZeroOverflow`：**PASS**（1440×900 與 375×900 登入、切換租戶、檢視「租戶與服務」與「設定管理」，0 頁面錯誤、0 水平溢出）。
- **尚待公司目標環境驗證**：實際 Git 供應商與受保護分支 CI、企業 IdP 群組同步、外部 Vault 集群與跨副本多節點快取同步。

[設計基準](agent-ui-config-as-code.md) · [API](agentos-api-contract.md#config-as-code-api)。以下為各案例本機驗證狀態（目標環境整合項目另列於上方）：

| 案例 | 操作與通過條件 |
| --- | --- |
| [x] CFG-01 | 同一文件從表單、YAML 及 Git 產生相同標準化結果。拒絕重複鍵、未知版本、跨租戶路徑、未核准端點、明文密鑰、跨環境及循環引用。去敏資料不可藉匯入清空秘密 |
| [x] CFG-02 | 既有 MGD 匯出及影子比對不改正式狀態。未歸戶、凍結前版本變動或失去最後管理員時阻擋切換。切換後逐一測試舊寫入及 POST /users 夾帶角色，確定無殘留帳號、角色或部分更新 |
| [x] CFG-03 | 同鍵同內容提交兩次僅一個申請，異內容 409，舊修訂 412。相同提交重送無重複綁定。交易中斷保留前版與封鎖，並行較舊工作不得覆蓋新版 |
| [x] CFG-04 | 直接推送、冒名、未核准來源、審核後改檔或撤去核准者權限均不套用。未合併及已合併未套用兩階段都無新增使用權。驗證完整稽核關聯 |
| [x] CFG-05 | 模擬事件漏送、重複、亂序、Git 中斷、跨庫缺版本與副本快取延遲。確認定期補查、狀態未知提示、無直接寫入降級或舊授權復活。支付訂閱生效後保險仍只能探索 |
| [x] CFG-06 | 桌機與 375 px 測試表單、YAML、預覽、送審、衝突重做及焦點。跨租戶切換、深連結及版本差異不得洩漏其他租戶草稿、路徑、相依數或原始設定 |
| [x] CFG-07 | 比對偏差、未套用、失聯和主機異常。封鎖後重啟、重同步、到複核期限及還原 PR 均不自動解鎖。驗證在途步驟、串流與明確解鎖流程 |
| [x] CFG-08 | 自審、同人代表雙方、僅單方核准、PROD 缺平台審核、訂閱過期與步驟不符均拒絕。任一方能立即縮權，不能藉撤銷夾帶擴權 |
| [x] 回歸 | Direct 無設定管理端點或 Git 請求，未切換 Managed 保留原有授權行為。已切換後可依權限測試 Runtime、刷新 Fleet、執行或取消 Run、處理人工審批及停權，均不建立設定 PR |

## Tenant Permission Proposal Prototype

[租戶與權限原型](agent-ui-ux-prototype.html#hybrid) 使用 Chrome headless 與 playwright-core 在 1440、1024、375 px 驗證。全部為本頁模擬，未連接正式授權、Git 或同步程序。重新整理清除申請。以下結果不能作為後端隔離與 CFG 上線證據。

- 從新增授權選擇能力，填寫原因、返回修改、預覽、送出後查詢並撤回。將 Impact Analysis 並行上限從 5 提案改為 8，送審後原權限仍顯示 5。另測撤銷訂閱。
- 測試角色綁定新增、修改及移除，租戶建立、編輯及移除計畫，提供方發布、調整可見範圍及下架。移除只送出提案，未刪除任何資料。
- 模擬五個角色，確認 Team Admin 在支付開發課 UAT 能提案、PROD 無委派時不能提案，Developer、Viewer、Operator 不顯示管理按鈕。切換身分不顯示前一人的申請。
- 在千筆能力情境測試選擇器翻頁、搜尋及選取，再切表格跳至第 200 頁。Direct 不顯示租戶入口。測試過程未觀察到 pageerror。

## Hybrid Relationship View Verification

2026-12-18（台灣）｜[關係圖與表格](agent-ui-ux-prototype.html#hybrid)更新後，使用 Chrome headless 與 playwright-core 在 1440、1024、375 px 通過以下互動測試。下方 HYB 原型初版的類別按鈕已改為選單，逾時演練仍在 Software Delivery 區。

- 支付開發課選 Regression Test → 比較使用單位 → 保險系統部未授權 → 查看此單位的能力。切表格保留選取，未變更 Fleet activeId。
- 模擬 1,000 項能力，每頁五筆，首碼 1，跳至第 200 頁可見第 1,000 筆。搜尋單筆、無結果、清除、待套用篩選及技術服務處查看 200 個使用單位均通過。
- 切換 Developer、Viewer 後檢查個人執行權提示，切換環境清除模擬逾時狀態，Direct 無此分頁。未觀察到頁面錯誤或關係區水平溢位。

僅驗證前端假資料。大量情境分別模擬一個使用方的能力清單與提供方的單項能力使用者，額外生成項目不做跨視角跳轉。正式版須由後端先驗權，再按條件統計、分頁，另測多提供方、角色撤銷、Git 同步與真實負載。

## Hybrid Multi-Tenant Verification

2026-12-18（台灣）｜以 Node、playwright-core 和本機 Chrome headless 開啟 [HTML 原型](agent-ui-ux-prototype.html)，1440×900、375×900 各跑一次。兩者皆通過，無 pageerror，文件寬度等於視窗寬度，新增分頁內元素未超出右界。

| 重現步驟 | 本機觀察 |
| --- | --- |
| Alice → Managed → 租戶與服務 → 支付開發課 UAT | 顯示 Impact Analysis，模擬逾時與查詢均保留 IA-17 |
| 切保險系統部 → Testing，再切 PROD → Security | 清除 IA-17，兩次選取各顯示阻擋提示，Fleet activeId 不變 |
| 篩選 Evaluation 與 Knowledge | Evaluation 僅顯示 Answer Quality，切回 Knowledge 可操作逾時情境 |
| 技術服務處 → UAT → Testing | Regression Test 顯示支付開發課已授權、保險系統部未授權，逐一比對兩個使用方目錄結果一致 |
| 切 Mary，再載入 Direct 24 台 | 租戶選項縮為一個，Direct 無租戶分頁 |

**待實機驗收**。HTML 沒有後端，以上結果只覆蓋互動。正式上線前須保留以下測試的去敏證據。

- [ ] A、B 同名資源與相同使用者，竄改租戶、深連結、代理、搜尋、匯出、SSE、快取與向量查詢均不可取得對方資料或計數。切換或撤權後遲到回應不可寫回。
- [ ] 拒絕錯誤受眾、過期憑證、跨環境、未核准轉呼叫與預檢後撤權。確認有呼叫權但無子 Run 讀權者只見授權摘要。
- [ ] 在送出前、受理後未記錄 ID、結果回傳前分別中斷並重啟。核對父子紀錄、無重複 PR、未知結果不盲重送，取消未確認不顯示成功。
- [ ] 租戶 A 打滿配額時 B 仍可執行，版本回滾不改在途綁定。回歸 Direct 零背景掃描及 Managed 單機操作。

## Fleet Monitoring & Scale UI Verification

### 2026-12-17 本機單元、Direct 無後端與 Managed PostgreSQL 實機驗收結果

- **版本與環境**：獨立前端 `agent-ui-delivery`（正式建置 `S6-0uqiliRlfsVHPHNm3F`）、Windows、Node v22.17.0、Next.js 15.5.18、PostgreSQL 16（`pgvector/pgvector:pg16`）、Chrome Playwright。
- **靜態與單元驗證**：
  - `tsc --noEmit` 與 `eslint src`：PASS（0 錯誤、0 警告）。
  - `node --experimental-strip-types --test tests/*.test.mjs`：PASS（**112/112**，含 `tests/fleet-scale.test.mjs` 驗證 200 台批次授權、釘選上限 5／最近上限 3／異常優先排序、併發上限 ≤ 2、上游 401 隔離、Queue 503 抑制與 429 節流）。
  - `next build` + `node scripts/check-direct-build.mjs`：PASS（210 來源檔、199 產物檔，建置 ID `S6-0uqiliRlfsVHPHNm3F`）。
- **Direct 無後端＋Managed 28 台瀏覽器驗收與截圖**（`node tests/fleet-browser-verify.mjs`，報告：[fleet-browser-report.json](agent-ui-cap-321/fleet-browser-report.json)）：
  - **Direct（零 DB／零 Vault）**：`GET /api/control-plane/v1/fleet/summary` 回 `404`、開頁 `/api/control-plane/*` 請求 `0` 次、自動背景探測 `0` 次；24 台連線自動啟用分頁、升級版搜尋釘選切換器 Popover 與 375 px 零水平溢出通過。
  - **Managed（28 台跨 5 團隊／3 環境）**：KPI（可見 28／可用 19／需檢查 7／停用 2／待審 11 附 19/26 分母／排隊 19 附 12/26 分母與 7 未啟用）、三視圖切換、依環境折疊分組與 375 px 零水平溢出通過。
  - **實機截圖**：`agent-ui-delivery/docs/screenshots/` 下之 `fleet-direct-1440.png`、`fleet-switcher-1440.png`、`fleet-managed-split-1440.png`、`fleet-managed-table-1440.png`、`fleet-managed-375.png`（已嵌入 `agent-ui-delivery/README.md`）。
- **Managed 實機 PostgreSQL 16 後端 E2E**（`node tests/fleet-managed-live-e2e.mjs`，Run ID `584fd4fa`，臨時容器已自動清理）：
  - 實機執行版本化 migration、管理員初始化與 Argon2id 登入、登錄 26 台（含 1 停用、1 缺憑證、8 上游 401、8 Queue 503、8 Queue 200）。
  - `GET /runtimes?page=1&pageSize=10&sort=fault_first`：回 10 筆、`totalItems=26`、`totalPages=3`、`visible(26) = available(0) + needsCheck(25) + disabled(1)`。
  - `GET /fleet/summary`：`authorizedEnabled=25`、`healthy=16`、`attention=9`、`pendingApprovals=24 (16/25)`、`queuedJobs=32 (8/25, notConfigured=8)`，上游 401 隔離後 `GET /auth/me` 仍為 `200`。
  - `POST /fleet/refresh`：首次 `200`，立即重試回 `429` 節流。

2026-12-17（台灣）｜[能力計畫](agent-ui-capability-plan.md#fleet-monitoring--scale-ui-scope) · [實作交接](agent-ui-implementation-log.md#fleet-monitoring--scale-ui-handoff) · [API 草案](agentos-api-contract.md#fleet-monitoring--scale-ui-api)。以下 `FLT-01～08` 已由上方單元、Direct 零後端、Managed 28 台 Playwright 與實機 PostgreSQL 16 後端 E2E 完成驗證：

| 任務 | 待執行案例及通過條件 | 應留證據 |
| --- | --- | --- |
| FLT-01 | 建立 50 台與 200 台合成 Runtime（跨 3 環境、4 團隊、含停用與權限衝突），分別以 `Platform Admin`、`Team Admin`、`Viewer` 查詢 `GET /runtimes?page=1&pageSize=25&sort=fault_first`。驗證批次授權無 N+1、回傳筆數正確、`summary` 反映全量授權範圍且滿足 `visible = available + needsCheck + disabled`、越權主機零洩漏。 | 單元與整合測試報告、DB 查詢次數對照與去敏回應摘要 |
| FLT-02 | 混合實機 `Agno 3.2.1`（Queue 未設定 503）、`Agno 2.9.0`、離線節點、慢回應逾時節點（> 5s）、缺憑證節點與上游 401 節點執行 `GET /fleet/summary` 與 `POST /fleet/refresh`。驗證併發上限（≤ 6）、單台故障不阻塞其餘主機、上游 401 不登出平台、已知 Queue 未設定不重複打 503、TTL 內快取命中與設定修改／停用後快取立即失效、跨角色不共享未授權欄位。 | 去敏請求時序與併發統計、快取命中／失效斷言、E2E JSON 報告 |
| FLT-03 | Direct 模式建立 12 台連線（含 6 台有效、3 台缺 Token、2 台離線、1 台公開），確認首次開頁 0 次請求；手動點擊「檢查目前清單」驗證併發上限 ≤ 4、缺 Token 連線 0 次請求、點「全部中止」與切頁即取消在途請求，且遲到回應不覆寫已修改或已移除的連線。 | 瀏覽器網路請求紀錄、併發上限與取消斷言 |
| FLT-04 | 驗證 Managed 與 Direct 的多機總覽看板（卡片／表格切換）：頂部 KPI 正確顯示異常台數、總待審數與有效回報分母（如 `2/5 台已回報`），未回報或未啟用服務不補零，待審／排隊／離線不加總。驗證前景自動刷新預設關閉，開啟後切至背景分頁（`visibilityState=hidden`）即停止輪詢；點擊任一台「進入工作區」才切換 `activeId` 且舊工作區狀態完全清空。 | 1440 px／375 px 截圖、輪詢請求次數與切換隔離驗證紀錄 |
| FLT-05 | 於 50 台連線下開啟頁首與側欄 `Select AgentOS` Popover：驗證頂部搜尋框與環境膠囊固定可見、釘選（上限 5 台）與最近使用（上限 3 台）置頂、清單區獨立捲動不撐破視窗、底部管理連結固定可見。驗證鍵盤 `ArrowDown/Up`、輸入過濾、`Enter` 切換、`Esc` 關閉後焦點回到觸發鈕。 | 50 台 Popover 1440 px／375 px 截圖與鍵盤無障礙測試紀錄 |
| FLT-06 | 於 50 台與 200 台連線驗證：Managed 左側清單分頁切換（25／50）與篩選重設回第 1 頁；捲動至清單最底端點選最後一筆，確認桌面版右側詳情欄維持 `sticky` 可見不脫節、375 px 抽屜關閉後回復原捲動位置。Direct 模式超過 20 台啟用分頁，點選第 20 筆時檢查詳情立即於側邊／展開區可見，無須捲至頁底。 | 滾動位置與可視區斷言、1440 px／375 px 截圖 |
| FLT-07 | 驗證預設「異常優先」排序（故障 → 待檢查 → 可用 `PROD/UAT/DEV` → 停用置底）、切換環境折疊分組與團隊折疊分組（標頭顯示總數與異常數）、釘選跨重整保留且 Managed 換帳號登入後不殘留上一位使用者的釘選。驗證超長名稱／URL 均 `truncate` 且 375 px `scrollWidth <= clientWidth`（零水平溢出）。 | 排序／分組／跨帳號釘選隔離測試與 375 px 版面溢出斷言 |
| FLT-08 | 執行全套靜態檢查（`tsc --noEmit`、`eslint src`、`check-direct-build.mjs --source` 與正式產物）、全套單元測試、200 台壓力規模 Playwright 測試與實機 Docker Managed E2E，確認既有的 `MGD-01～09` 與 `NET-01～05` 無任何回歸，且臨時測試容器全數清理。 | 正式建置 ID、單元／Playwright／Docker E2E 完整去敏報告 |

## Managed Control Plane Verification

### 2026-12-17 本機單元、建置與實機 Docker E2E 驗收結果

- **版本與環境**：獨立前端 `agent-ui-delivery`（基於 `624f11b`）、正式建置 `v_WrRwvmDrueCHQmlhXKr`、Windows、Node v22.17.0、Next.js 15.5.18、PostgreSQL 16（`pgvector/pgvector:pg16`）、HashiCorp Vault 1.18（`hashicorp/vault:1.18` file-backed 非 dev 模式）、原生 Agno `3.2.1`（`cletus/agno-agentos:3.2.1`）與 `2.9.0`（`agno-factory-tempo-agentos:local`）、Chrome Playwright。
- **靜態與單元驗證**：
  - `node scripts/check-direct-build.mjs --source`：PASS（206 檔）。
  - `tsc --noEmit` 與 `eslint src`：PASS（0 錯誤、0 警告）。
  - `node --experimental-strip-types --test tests/*.test.mjs`：PASS（**109/109**，含 `tests/managed-control-plane.test.mjs` 11 項）。
  - `next build` + `node scripts/check-direct-build.mjs`：PASS（build `v_WrRwvmDrueCHQmlhXKr`，190 產物檔）。
  - `docker compose -f pocs/agno/docker-compose.ui-only.yml config --quiet` 與 `docker compose -f pocs/agno/docker-compose.managed.yml --profile local-vault config --quiet`：PASS。
- **實機 Docker E2E + Playwright 驗證**（`node pocs/agno/tests/managed-e2e/verify.mjs`，報告：[managed-e2e-report.json](agent-ui-cap-321/managed-e2e-report.json)，`cleaned: true`）：
  - `MGD-01 / 01a / 01b`：**PASS**（Direct 零設定無 DB／Vault／AgentOS 啟動首頁 200、0 次 `/api/control-plane/*` 請求、平台 API 回 404；Managed 模式封鎖 `/api/agentos` 通用代理回 403）。
  - `MGD-02`：**PASS**（獨立 `agent_control_plane` DB、分離 `cp_migrator`/`cp_app`/`agno_app`、重跑 migration 冪等、`pg_dump` 驗證、`cp_app` 不可執行 DDL 且不可連 `ai` 庫、`agno_app` 不可連控制平面庫）。
  - `MGD-03 / 03a / 03b`：**PASS**（真實 file-backed Vault 初始化／解封、AppRole 動態 DB 租約且不含 root token、空 Registry + 零 KV 路徑啟動、封存／解封恢復、`/services` 限 Platform Admin 且選配整合均為 `not_configured` 零探測）。
  - `MGD-04 / 04a`：**PASS**（`cp-bootstrap-admin.mjs` 限執行一次、Argon2id 加鹽雜湊、錯誤登入通用 401 與 429 限速含 `Retry-After`、CSRF 阻擋無 token 寫入、強制登出使舊 Session 立即 401、跨分頁同步登出）。
  - `MGD-05 / 05a / 05b / 05c`：**PASS**（五角色矩陣、最後管理員停用回 409、Team Admin 委派邊界與防自授／升權 403、12 項敏感動作預設全拒與單連線另授、`/audit-events` 於 stdout 模式回 `not_configured`、企業 Auth／Authz 替身停用本機登入回 403 並驗證簽章斷言映射）。
  - `MGD-06 / 06a / 07 / 07a / 07b / 08 / 08a`：**PASS**（登錄 4 台連線涵蓋實機 `3.2.1`／`2.9.0`／離線／`per_team`、舊 revision 更新回 409、三段檢查、缺憑證全步略過、受控代理白名單與 Prompt 裁切、Platform Admin 無預設執行權 403、上游 401 回 502 不清除平台登入、Queue 503 透傳、KPI 筆數依角色完全吻合）。
  - `MGD-09 / 09a`：**PASS**（Chrome Playwright 1440×960 與 375×844 全流程驗證：0 水平溢出、0 頁面錯誤、跨分頁登出同步）。
- **尚未於公司目標環境驗證項目**：公司實際 SSO IdP 協定、外部企業 Vault 集群與 TLS 憑證鏈、公司自架 CI Runner 與內部映像登錄。

2026-12-16（台灣）｜[能力計畫](agent-ui-capability-plan.md#managed-control-plane-scope) · [API 草案](agentos-api-contract.md#managed-control-plane-api) · [交接](agent-ui-implementation-log.md#managed-control-plane-handoff)。以下矩陣已由上方 2026-12-17 本機單元與實機 Docker E2E 完成驗證（企業真實 IdP／外部 Vault 仍待目標環境複驗）。

| 任務 | 待執行案例及通過條件 |
| --- | --- |
| MGD-01 | 不提供平台 DB、Vault、SSO 或平台 API，Direct 仍能連線、切換、串流與讀取歷史。確認無平台請求。Managed 模式缺設定或依賴中斷時不得降級，舊書籤和已儲存的 Direct 設定不能恢復直連。 |
| MGD-02 | 空庫及既有 volume 各跑 migration、重跑與還原。檢查實際角色無超級使用者權限，平台和 AgentOS 互讀寫對方表均被拒，應用帳號不能執行遷移。確認原有 AgentOS 工作階段仍可使用。 |
| MGD-03 | 測試選用本機 Vault 與外部 Vault 設定、冷啟動、封存、解封、重啟、續租、換池、撤銷及過期。失效後舊連線不可再用，恢復後重新取得憑證。以測試標記檢查 Git、Compose 展開值、映像、日誌、瀏覽器及匯出均無秘密。 |
| MGD-04 | 首位管理員只能初始化一次。驗證登入失敗不洩露帳號、限速、雜湊儲存、Cookie、CSRF、登出、到期、重設與停用。舊 Session 必須失效。 |
| MGD-05 | 匿名、檢視者、操作員、管理員跨團隊及環境逐項呼叫 Registry、Proxy、Provider 和匯出。禁止清單、計數及錯誤洩漏。分別替換認證、授權及兩者，驗證撤權、提供端失效與去敏稽核。通過前不開放集中管理。 |
| MGD-06 | 管理員新增、測試、修改、停用、移除 A／B，重啟後狀態一致，舊 revision 更新回 409。僅授權 A 的使用者無法列出或操作 B。移除不影響上游資料。 |
| MGD-07 | 驗證目的地、方法、路徑、重新導向、既有代理及上游資料隔離。用兩位同團隊使用者驗證私人 Session 不互見。上游 401 不清除平台登入，選用服務 503 不誤判整台離線。 |
| MGD-08 | 原生 3.2.1 與 2.9.0 雙向切換，單台停機、延遲回應、串流中切換、主動取消、登出及撤權。確認狀態不串台，切換不誤送取消。 |
| MGD-09 | 分列 Direct、Managed 與企業替身測試，記錄前後端版本、映像、部署組合、測試命令、結果與去敏附件。替身通過不能代表公司 SSO 或企業 Vault 已驗收。 |

每項回填執行日期、環境、預期與實際結果、證據位置及未驗項。不得附原始 HAR、連線字串、登入資料或 Vault 初始化材料。

### MGD-09 必跑的最小部署與權限回歸

以下為待驗收案例。各子項隨對應主項驗收，任一失敗不得將主項勾選完成。

| 子項 | 測試條件與預期 |
| --- | --- |
| MGD-01a | 清空平台與 Provider 設定，不啟動 AgentOS 或其他服務。獨立建置、啟動前端和單容器快速體驗，開首頁、新增離線連線、重新整理。無登入牆、必填秘密、平台 API 請求或伺服器端探測。再接一台原生 AgentOS 驗證可直連。 |
| MGD-03a | 僅 UI、PostgreSQL、Vault DB 角色及必要啟動身分，不建 KV 路徑、不接 SSO、無 Runtime。完成初始化、登入、管理團隊及查看空清單。檢查就緒、出站請求與 Vault 紀錄，未啟用整合的探測與查密次數均為零。 |
| MGD-03a 故障隔離 | 按需接入一個選配來源後模擬故障，另移除 A 的上游憑證。登入與 B 仍可操作，僅相關功能受限。另測已選企業認證中斷後不能切回本機帳號。 |
| MGD-05a | 驗證五角色及匿名。以同一人 DEV Developer、PROD Viewer、Finance 無綁定交叉測試。驗證本人與他人取消、團隊委派、自授阻擋、敏感動作逐項授權與撤銷、平台管理員無預設執行權、所有人不可讀秘密。本人改密及管理員強制登出後舊 Session 失效。 |
| MGD-07a | 分別僅設定共用或團隊憑證。無權要求不得查 Vault。缺失、錯配或多義不得改用其他團隊或共用 Token。驗證上游無辨識能力時私人資料不可讀。 |

回填各案例的去敏啟動參數、實際服務清單、網路請求及斷言結果。完整 Lab 全開的測試不能替代最小部署。

### Managed interaction verification

2026-12-16（台灣）｜對應[原型交付細節](agent-ui-capability-plan.md#mgd-原型對照與交付細節)及[互動契約](agentos-api-contract.md#managed-interaction-contract)。**以下均待正式實作驗證**。可用[離線原型](agent-ui-ux-prototype.html)重現操作順序，正式帳號須在隔離測試環境另建，不可內建於交付映像。

| 子項 | 操作與預期 |
| --- | --- |
| MGD-01b | 全新瀏覽器從個人連線新增 A，離線儲存後重整。檢查草稿 B 不切離 A。驗證編輯、移除、備份還原、原有五頁及舊書籤。掃描正式產物並走訪入口，確認無示範帳號清單、範例主機、情境切換或模擬成功。 |
| MGD-03b | 平台管理員開服務頁，未設定及已設定未探測分開顯示，未新增外部請求。Team Admin 及其他角色無入口且不能直接讀 API。分別替換企業認證或授權後，相應本機寫入入口及 API 均失效。 |
| MGD-04a | 驗證匿名深連結、登入錯誤、限速、登入恢復與已撤權目標。兩頁籤同時開啟，登出、強制登出、停用與逾時後檢查上一頁、彈窗、串流及舊快取。核心失效僅見通用重試，不能選其他登入機制。 |
| MGD-05b | 建立同一人 DEV Developer、UAT Operator、PROD Viewer。只授 DEV 完整 Prompt，逐台核對「我的操作權限」及 API。測試沿用預設、衝突拒絕、跨團隊調動、撤銷敏感權限和並行編輯。取消停用、重設、強制登出不得送出。 |
| MGD-05c | 分別驗證無查詢來源、已接但零事件、查詢故障及有事件。平台管理員代 Finance 操作時，Engineering 管理員不可見該事件或其計數。用 requestId 對照去敏輸出，無收集器時主流程仍可用。 |
| MGD-06a | 未配置目的地時可管理帳號。登錄 A 後改綁憑證，舊結果失效。測試重複點擊、409、取消移除、停用與重新啟用。用舊 revision 回覆檢查，不得覆寫新設定。 |
| MGD-07b | 逐一驗證健康成功但設定拒絕、版本未知、缺憑證、離線與恢復。核對三步結果及實際請求。執行確認時切換、撤權、取消或更新目標，確認零誤送。正常執行核對目標及 Run ID，逾時不重送。 |
| MGD-08a | 測試資料含 Engineering 三台（DEV 可用、UAT 離線、PROD 可用）、Finance 一台可用。平台管理員的可見／可用／需檢查為 4／3／1，Engineering 為 3／2／1，Finance 為 1／1／0。停用 UAT 後 Engineering 為 3／2／0，另列停用 1。確認空 Registry 與無授權的提示不洩漏其他主機。 |
| MGD-09a | 桌面與 375px 各跑首次新增、角色切換登入、選取連線、檢查重試、敏感授權及退出。檢查無整頁水平溢出，鍵盤可完成表單，關閉對話框後焦點返回來源。附去敏畫面、請求斷言及正式產物檢查結果。 |

## Intranet Deployment Verification

### 2026-12-14 最終本機驗證

- 獨立前端已提交至 [`624f11b`](https://github.com/CletusLee/agent-ui/commit/624f11bfe93311aae562c56dde7f5882e65f3fbf)（另含 `ComponentDetails.tsx` 淺黃色未解析步驟提示調整，修改後重跑 98/98 單元、ESLint、TypeScript 與 Direct 來源檢查全數通過）。最終停網多階段測試映像 `sha256:c8b3aad15fa9895d70f9324daec23ecefcb9eaa34e2a2622fb2fe05478536e4c`，build ID `7ddYSLtyI08MRCd03Zq_F`；以預備 Corepack／Yarn 快取、不可路由登錄和 `docker build --network none` 完成 immutable 安裝、編譯、lint、型別與 Direct 檢查。獨立開發 Compose 的首次 GET `/` 為 200。基底與快取僅用於本機測試，非公司環境認證。
- 98/98 單元、ESLint（0 警告／錯誤）、TypeScript 與 Direct 原始碼／產物檢查（容器內 168 來源檔、108 產物檔、首頁／舊書籤 200、mock 資產 404）全數通過；五類來源 35 個合成瀏覽器狀態案例（每類 empty／not_configured／401／403／404／503／15 秒 timeout）已於最終正式映像 `codex-net-agent-ui:clean`（`7ddYSLtyI08MRCd03Zq_F`）複驗全數通過，並同版複驗 Queue、Approvals、Schedules、Knowledge、Metrics、Traces、認證、離線、分庫與連線切換共 10 支瀏覽器驗證腳本。測試使用假資料，非公司實機。
- 原生 Agno 3.2.1 暫時容器的 health 200，Queue 503 判定後跨 Overview／Operations 為一次 stats、零次 jobs；僅送 GET。模擬檢查另涵蓋 jobs 403、jobs 回報整體未設定、非空 jobs、一般 503 復原、舊 System 連結、重新整理及延遲舊回應。
- Chrome 阻擋外部與字型檔，測試 Overview／Chat 1440 和 375 px；繁中／程式碼為標記的合成樣本。[畫面證據](agent-ui-net/)；README 的 [Queue／離線／分庫圖](../../../agent-ui-delivery/README.md#optional-services-and-restricted-networks)由同版 UI 與假資料產生。
- `picomatch` 2.3.2／4.0.7 上游回補的換行與 dotfile 迴歸已於本機與正式容器內通過，映像內確認 `flatted` 3.4.2 且無 `/root/.cache`、`/root/.yarn` 或 `/ui/.yarn/cache`（另註：Next.js 15.5.18 內部仍自帶編譯版 `next/dist/compiled/picomatch`，非獨立 npm 解析依賴）。依使用者確認，本次只需完成附圖範圍修補，不進行公司掃描器複掃，NET-03 結案。
- 臨時測試容器（`codex-net-ui`、`codex-net-agentos`、`codex-net-ui-dev`）已於複驗後停止並移除；既有 `factory-*` 服務未更動，測試映像 `codex-net-agent-ui:clean` 暫留本機供後續檢查或啟動。


### 2026-12-14 本機與模擬結果

- Node 22.17.0、Yarn 4.13.0；預備快取後設定 `COREPACK_ENABLE_NETWORK=0`／`YARN_ENABLE_NETWORK=0` 與不可路由的測試 registry，`yarn install --immutable` 通過。這不是乾淨公司內網或容器驗收。
- 95/95 單元、ESLint、TypeScript、正式 build `NZy_HIyfecfM0PE1nMA7j` 與 Direct 原始碼／產物檢查通過。完整 Prettier 檢查失敗（221 個既有／暫存檔格式差異）。
- `tests/net-queue-browser.mjs`：正式版 UI、Chromium 與攔截式 3.2.1 fixture；首次 stats 503 判定後 Overview → Operations 無多餘 stats／jobs；Re-check 後空 `counts` 顯示 0，展開 jobs 才發出 jobs 請求。瀏覽器未記錄外部來源。僅涵蓋該情境，非實機或完整矩陣。
- `tests/net-queue-live-browser.mjs`：本機暫時容器 Agno 3.2.1 原生範例，health 200，Queue stats 503 後 Overview → Operations 僅 1 次 stats、0 次 jobs；375 px 無水平溢出，全部為 GET。未呼叫模型或執行工作流程；容器與 UI 均已停止。未涵蓋有工作或復原等其他實機案例。
- Compose 開發設定 `config --quiet` 通過；未建置或部署新 UI 映像，也未驗公司鏡像及漏洞掃描。


2026-12-14（台灣）｜[能力計畫](agent-ui-capability-plan.md#intranet-deployment-scope) · [接手清單](agent-ui-implementation-log.md#intranet-deployment-handoff) · [API 契約](agentos-api-contract.md#optional-service-api)。**NET-01～05 已完成本機與正式測試映像驗證（詳見上方最終本機驗證）；公司實際鏡像與部署待目標環境驗證。** 表內為完整通過條件。

| 案例 | 操作與通過條件 | 應留證據 |
| --- | --- | --- |
| NET-01 | 禁止公網、清除瀏覽器快取，建置並首次開啟 Overview、Chat 與程式碼區。無 Google Fonts 或其他外部字型請求。阻擋本機字型後繁中、英文、數字仍可讀且不截斷。 | 建置日誌、字型來源、1440／375 px 截圖 |
| NET-02 | 只有核准的內部來源或預備快取可用。乾淨環境核對 Yarn 4.13.0，immutable 安裝後鎖檔無差異。驗證 lint、型別、單測、正式建置、容器啟動及開發 Compose。 | 前端 commit、Yarn 版本、鎖檔差異與建置紀錄 |
| NET-03 | 依使用者澄清，範圍限附圖的 `picomatch` 各分支與 `flatted`，確認鎖檔與映像內版本及 PR #202 回補行為皆通過；不以公司掃描器複掃作為結案條件。 | 映像 digest、CVE／GHSA、依賴路徑、前後版本及驗證結果 |
| NET-04 A | 已知 Queue 關閉時走訪 Overview → Operations → System、舊連結、重新整理及輪詢，stats／jobs 均為 0 次請求。未知時首次觸發明確未設定 503，同時讀取合併為 1 次，判定後不再自動請求。 | 去識別化請求次數、能力診斷與三頁截圖，確認無紅色錯誤、假零值或重複通知 |
| NET-04 B | 啟用 Queue 後 Re-check，驗證空佇列及有工作兩種 200。展開才查 jobs，jobs 403 時保留統計。切換至另一連線並延遲舊回應，確認狀態不互相覆蓋。 | 重查前後畫面與請求順序 |
| NET-05 | 逐一模擬其他選用來源未設定、一般 503、逾時、401、403、404、有效空資料與整台離線。依契約核對局部重試、連線提示及恢復。單一來源異常時其餘卡片與導覽仍可用。 | 逐來源狀態、操作結果及去識別化網路紀錄 |

## Provider Verification

2026-12-13（台灣）｜**獨立前端 `agent-ui`（[`e183ebe`](https://github.com/CletusLee/agent-ui/commit/e183ebe5fb68e168ce24ddc8dd10581794952124)，最新正式建置 `xrGfqKVMViGD070xJhy-O`；核心 Provider 隔離驗收於 `huMxHbLlhBr-LUM1vPr6t` 執行後並於 `xrGfqKVMViGD070xJhy-O` 複驗 94/94 單測與全工作區 1440/375 px 選單排版）完成 `PROV-01`～`PROV-10` 之單元、伺服器路由、Direct 隔離建置、Chrome Playwright 隔離驗收，以及實機 Docker Compose（`Agno 3.2.1 原生`、`Agno 3.2.1 Factory`、`Agno 2.9.0 原生` 與 `Langfuse v3`）雙向獨立與實機 A/B 端到端驗收。** [能力計畫](agent-ui-capability-plan.md#provider-scope) · [實作紀錄](agent-ui-implementation-log.md#provider-implementation) · [API 契約](agentos-api-contract.md#provider-api)

**執行環境與驗證摘要**　Windows、Node v22.17.0、Next.js 15.5.18、Chrome 無頭瀏覽器 + Playwright Core 1.56.1。
- `node scripts/check-direct-build.mjs --source`：PASS（168 檔）。
- `tsc --noEmit` 與 `eslint src`：PASS（0 錯誤、0 警告）。
- `node --experimental-strip-types --test tests/*.test.mjs`：PASS（94/94，含新增 `tests/providers.test.mjs` 5 組與 `tests/providers-server.test.mjs` 1 組）。
- `next build` + `node scripts/check-direct-build.mjs`：PASS（建置 ID `huMxHbLlhBr-LUM1vPr6t`，103 檔通過）。
- `next start -H 127.0.0.1 -p 3219` 實測 `/api/providers/langfuse/runs`（503 `not_configured`）、`/api/providers/work-items?source=server`（503 `not_configured`）、`/api/providers/manifest?...path=../x.json`（400 `invalid_path`）、`/`（200）、mock 資產（404）：PASS。
- Chrome Playwright `node tests/provider-browser.mjs`（對正式建置 `127.0.0.1:3219` 與隔離原生 HTTP AgentOS 3.2.1 契約伺服器）：PASS（31 次原生請求、0 次 `/factory/*`、1 次原生 `POST /workflows/draft/runs` 無 `x-agno-*` 標頭、375 px `scrollWidth=375`、0 頁面錯誤）。
- Python 匯出：`python -m integration.export_manifest --output docs\examples\manifest-v1.factory.json`：PASS（26 agents、3 teams、2 workflows、14 skills，並通過前端 `parseMetadataManifestText`）。
- Docker Compose 實機雙向與 Langfuse v3 端到端驗收：`node pocs/agno/tests/provider-compose/verify.mjs`（專案 `prov-compose-7e8c9b7e`，使用 `tmpfs` 與測試後自動 `docker compose down -v` 清除，報告 [provider-compose-report.json](agent-ui-cap-321/provider-compose-report.json)）：**PASS（`cleaned: true`）**。
  - `native-321`（`cletus/agno-agentos:3.2.1` 純原生無 `/factory/*`）：47 次請求中 `/factory/*` 請求為 `0`；UI 啟動前／關閉後均完成獨立認證、Workflow 執行（200）與 Session 寫入 PostgreSQL。
  - `native-290`（`agno-factory-tempo-agentos:local` 純原生 2.9.0 無 `/factory/*`）：34 次請求中 `/factory/*` 請求為 `0`；完成 `3.2.1 → 2.9.0 → 3.2.1` 實機跨版切換、Workflow 執行（200）與 UI 關閉後獨立執行驗證。
  - `factory-321`（`cletus/agno-agentos:3.2.1` POC `app.py`）：38 次請求中 Manifest 模式發出 `0` 次 `/factory/*`，顯式切換 `/factory/work-items` 後僅發出 `1` 次該擴充請求。
  - `langfuse:3`（實機 Self-Hosted Langfuse v3 + Worker + Postgres + ClickHouse + Redis + Silo）：透過 UI `/api/providers/langfuse/*` 讀取 10 筆輸出、9 筆分數、10 條 trace（SDK `4.18.0`），並於純原生 `native-321` 連線顯示 `4 / 6`、`0.667 → 0.667` 與 375 px 無溢出；關閉後不再發出任何 `/api/providers/*` 請求。

### PROV-05　雙向獨立測試矩陣

| 測試 | 操作 | 預期與實測結果 |
| --- | --- | --- |
| I1　只有 UI 原始碼 | 獨立前端建置 `huMxHbLlhBr-LUM1vPr6t` 並以 `next start` 連接無 `/factory/*` 路由之合成原生伺服器與實機 `native-321` 容器（`tests/provider-browser.mjs`、`provider-compose/verify.mjs`） | PASS。合成伺服器與實機 `cletus/agno-agentos:3.2.1` 均成功列出 Agent／Team／Workflow、以 Derived 顯示 `Workflow references · 1`、於 Workflow Launcher 執行原生 POST（無 `x-agno-*`）。`/factory/*` 請求數皆為 0。 |
| I2　只有 AgentOS | 不啟動 UI（啟動 UI 前與停止 `next` 程序後）以獨立 HTTP 客戶端對 `native-321` 與 `native-290` 容器執行 401 檢查、`GET /info`、`/factory/revision` 404 驗證、`POST /workflows/draft/runs` 及 `GET /sessions` | PASS（實機 Docker `3.2.1` 與 `2.9.0` 容器）。UI 啟動前與完全停止 UI 後，兩版本純原生容器皆可獨立執行並保存 PostgreSQL Session，不回呼或不依賴 UI。 |
| I3　單邊更新及回退 | 固定伺服器下切換／回退 UI 來源模式（Native ↔ Manifest ↔ Provider ↔ Legacy）；固定 UI 下於實機 `native-321`（3.2.1）與 `native-290`（2.9.0）間雙向切換與回退 | PASS（實機 Docker + 瀏覽器）。UI 免重編譯即於 `3.2.1 → 2.9.0 → 3.2.1` 及 `Factory 3.2.1` Manifest／Legacy 間完成切換與回退並隔離狀態。 |
| I4　移除選用來源 | 停用 Legacy、未載入 Manifest、設定 Langfuse 503／401 與 Derived 單筆 Workflow 403 | PASS。原生 Agent 詳情、Workflow 執行與原生 Evaluations 不等待或受阻於選用來源，停用後無殘留請求。 |
| I5　更換資料儲存 | 由 `pocs/agno/integration/export_manifest.py` 匯出真實 Factory 定義並與獨立合成範例 `manifest-v1.example.json` 同送前端驗證 | PASS。兩份快照皆通過 `parseMetadataManifestText`（`tests/providers.test.mjs`），UI 未讀取任何定義目錄或 Python 程式。 |

### P0 案例

- [x] **PROV-01**　PASS（`tests/providers.test.mjs`、`tests/provider-browser.mjs`）。核對 `MetadataProvider` 回傳 `status`、`sourceKind`、`providerId`、`coverage`、`reasonCode`、`checkedAt`，且 `System → Capabilities → Provider & metadata sources` 顯示來源設定、已載入 Manifest 與去識別化診斷。
- [x] **PROV-02**　PASS（`tests/providers.test.mjs`、`tests/provider-browser.mjs`）。驗證巢狀 `condition`（`steps`/`else_steps`）、同名異 ID 排除、缺 ID 未解析步驟、部分 403 標示 `coverage: 'partial'` 與併發上限 `<= 4`，並於瀏覽器確認不因重複展開掃描全站。
- [x] **PROV-03**　PASS（`tests/providers.test.mjs`）。確認七類 `/factory/*` 預設關閉（0 請求），逐項啟用／切換至 Manifest 或 Provider 時不發生靜默退回，停用後即刻停止該路由讀取。
- [x] **PROV-04**　PASS（`tests/providers.test.mjs`、`tests/provider-browser.mjs`）。驗證兩組同名元件 ID 連線各自隔離 Manifest 與狀態；原生 403 時阻止 Manifest 代填受限欄位；Langfuse 401 不撤銷 AgentOS Bearer 且不收到 AgentOS `Authorization` 標頭。
- [x] **PROV-05**　PASS（`tests/provider-browser.mjs`、`pocs/agno/tests/provider-compose/verify.mjs` 報告 [provider-compose-report.json](agent-ui-cap-321/provider-compose-report.json)）。I1～I5、UI 獨立啟停前後雙向獨立、`Agno 3.2.1 ↔ 2.9.0` 跨版實機切換與回退、Direct 隔離及 375 px 均通過。

### P1、P2 案例

- [x] **PROV-06（P1）**　PASS（`tests/providers.test.mjs`、`tests/provider-browser.mjs`）。驗證 I5、手動匯入、移除、拒絕 `schema_version: "2.0"`／重複 ID／無效時間戳／`__proto__`，並確認僅 `os_id`＋版號只顯示 `Unverified`、`Matched` 需雙重核對、`Outdated` 與 `Missing` 正確區分。
- [x] **PROV-07（P1）**　PASS（`tests/providers.test.mjs`、`tests/provider-browser.mjs`）。驗證匯入本地工單與選取情境前 POST 為 0，且預設原生 `POST /workflows/draft/runs` 不夾帶 `X-Agno-Work-Id`／`X-Agno-Scenario-Id`，保留手動訊息與預覽。
- [x] **PROV-08（P1）**　PASS（`tests/providers-server.test.mjs`、`next start` 503 實測與 `provider-compose/verify.mjs` 實機 Langfuse v3 端到端測試）。驗證專案白名單 403、缺金鑰 503 `not_configured`、實機 Langfuse v3 容器（10 outputs、9 scores、10 traces，375 px 無溢出）、密鑰與 AgentOS Bearer 完全隔離、停用即停止 `/api/providers/*` 請求且不影響原生頁籤。
- [x] **PROV-09（P1）**　PASS。已完成 `agent-ui-delivery/docs/providers-migration.md` 與 `README.md` 連結，並依指南命令重跑單元、Direct 檢查、正式建置與瀏覽器驗證。
- [x] **PROV-10（P2）**　PASS（`tests/providers-server.test.mjs`、實機 `next start` 路徑防呆實測）。驗證 GitHub／GitLab／Jira 工單轉換、GitHub／GitLab Manifest 路徑防呆與專案白名單，未修改 AgentOS 或工作區元件；真實外部第三方 API 未在本輪連線。

**證據格式**　每項回填日期、任務與案例 ID、兩側版本、Provider 及 Schema 版本、環境和授權前提、操作、預期、實際、通過／失敗／受阻／未測、去識別化請求次數與報告連結。區分原生直連、真實整合與測試攔截。不得附憑證、原始提示詞或私人資料。

## Capability-Aware UI Verification

### 2026-12-13 AgentOS 3.2.1 最終驗收

前端 `9c000b7`，正式版 `Hru5JGFJWdLY52ZenPaZx`，與工作目錄 src 一致。88/88 單元、TypeScript、ESLint、正式建置、Direct／Mock 隔離均通過。此次範圍為使用者指定的 Agno 3.2.1。所有模型執行使用本機固定回覆，實驗資料為隔離測試資料。

| 驗證 | 結果與證據 |
| --- | --- |
| 51 項能力 | [畫面矩陣報告](agent-ui-cap-321/capability-ui/report.json) 51/51、155 情境通過，回應由 Playwright 攔截。每項驗證檢視器、狀態及桌機／375 px 工作區導覽，35 項驗個別控制，16 項依自動讀取及狀態驗收。九類全域搜尋均有直接查詢，49 項確認不支援的操作重訪不重送。其他無獨立控制或索引的操作列為不適用。例見 [Knowledge 375 px](agent-ui-cap-321/capability-ui/knowledgeSearch-success-375.png)與 [Agent 375 px](agent-ui-cap-321/capability-ui/agentDetail-success-375.png)。完整 142 張圖留在前端 `coverage/capability-ui/`。 |
| 原生回歸 | [正式版 SQLite 公開](agent-ui-cap-321/ui-native-05/production/native-public-summary.json)、[Bearer](agent-ui-cap-321/ui-native-05/production/native-bearer-summary.json)、[PostgreSQL](agent-ui-cap-321/ui-native-05/production/native-postgres-summary.json)各驗三類串流根事件及完成狀態，六次 Agent／Team Session 重開。無 DB 對話通過。Queue 與 OS users 指標各有 503，其他來源未受阻。開發版另保存 [Bearer](agent-ui-cap-321/ui-native-05/development/native-bearer-summary.json)和 [PostgreSQL](agent-ui-cap-321/ui-native-05/development/native-postgres-summary.json) 結果。 |
| 兩種比較 | 原生 Workflow Run 比較與雙側 Trace 見[前次同功能驗收](#2026-12-13-agentos-321-續驗)。最新版 [SQLite ↔ PostgreSQL 組態比較](agent-ui-cap-321/ui-native-05/production/configuration-diff.json)核對模型差異、來源切換、清除及儲存檢視；[桌機](agent-ui-cap-321/ui-native-05/production/configuration-diff-1440.png)與[375 px](agent-ui-cap-321/ui-native-05/production/configuration-diff-375.png)。 |
| 真實 Factory 與 Langfuse | [四組直連](agent-ui-cap-321/factory-direct.json)及[有資料 A/B](agent-ui-cap-321/factory-ab.json)均通過。隔離 POC app、資料庫和 Langfuse，合成資料含 10 筆輸出、9 筆分數和 10 條 Trace 連結。四對配對、兩筆不同 ID 的單側項目、缺分、零分、瀏覽器返回及 [375 px](agent-ui-cap-321/factory-ab-unscored-375.png)通過。[重跑方式](../tests/agent-ui-factory/README.md)。未開啟外部 Trace 頁或驗證 AgentOS Run 與外部 Trace 的關聯。 |
| 擴充與執行交叉驗證 | [串流與歷史報告](agent-ui-cap-321/factory-streams.json)在同一隔離 POC AgentOS 分別關閉擴充、開啟三項元件定義、開啟七類，各執行 Agent、Team、Workflow，9/9 根事件與歷史吻合，6 次 Chat 重開通過。內部固定模型 18 次串流，無工具呼叫或外部模型。API 明細省略 session_id，依 SSE 識別碼核對歷史請求路徑。 |

矩陣使用合成回應，不能代表所有後端設定都經實機測試。需要特定欄位或根事件的 Run 比較仍會在身分證據不足時停用。

UI-NATIVE.05 的三種擴充設定已以真實 3.2.1 服務分別完成相同串流與歷史案例。工作流程與資料庫皆為隔離測試配置。

### 2026-12-13 AgentOS 3.2.1 續驗

使用者指定支援 3.2.1，舊版相容性不列為本輪完成條件。獨立前端 `e635e05` 的 `src` 與正式版建置 `6qZo_62Bls6OzuqIF1yeM` 一致，Node 22.17.0、Next 15.5.18、Chrome 159。86/86 單元測試、ESLint、型別及正式建置通過。這是較早的驗收紀錄，最新結果見上方最終驗收。

| 項目 | 結果與限制 |
| --- | --- |
| 真實擴充 | [四組直連報告](agent-ui-cap-321/factory-direct.json)均通過。隔離 3.2.1 POC app、PostgreSQL 及空白 Langfuse，瀏覽器直接跨來源 GET。原生模式無擴充請求，Catalog 模式只讀 Catalog，完整模式七類 200。缺 Langfuse 時實驗端點 503、局部重試，其餘六類仍可讀。401、CORS 與 [375 px 成功](agent-ui-cap-321/factory-experiments-200.png)／[失敗](agent-ui-cap-321/factory-experiments-503.png)已驗。現有資料的實驗明細和 A/B 仍未測。[重現方式](../tests/agent-ui-factory/README.md)。 |
| 原生 Run 比較 | [13 項瀏覽器檢查](agent-ui-cap-321/native-compare.json)通過。固定回覆模型在隔離 SQLite 建立兩筆有根開始及完成事件的 Workflow，另建沒有事件的負例。兩側 Trace、詳情與返回通過，目標服務 51 個 GET 均 200。[桌機](agent-ui-cap-321/native-compare-results-1440.png)、[375 px](agent-ui-cap-321/native-compare-steps-375.png)。缺少或矛盾的事件保持停用。兩側步驟 ID 不同，各列 3 筆，不推定同名步驟相符。 |
| Session 清單 | 修復初始清單遲到覆寫新 Session。[修前](agent-ui-cap-321/before-native-history-race.json)及[修後](agent-ui-cap-321/native-history-race.json)分列。正常、延遲及切換 Agent→Team 三案通過，已獨立讀取確認新對話保存。延遲由瀏覽器攔截 GET 控制時序，後端及串流為真實 3.2.1。 |
| 能力矩陣 | `tests/capability-matrix.test.mjs` 逐項檢查 51 個操作的路由、三種呈現模式、狀態與相互隔離。這是單元測試，並未逐一覆蓋全部畫面、深連結與按鈕，CAP-01 仍未完成。 |

3.2.1 的 Agent／Team 詳情若缺 session_id 且沒有可核對的其他證據，Run 比較仍停用。Workflow 的 top-level session_id 缺失時，只在唯一的根開始和完成事件均與 Workflow、Session、Run 相符時啟用。真實成功資料的 Langfuse A/B 詳情尚待另驗。

2026-12-12（台灣）｜**原生直連與能力判斷回歸** [能力計畫](agent-ui-capability-plan.md#capability-aware-ui-scope) · [實作紀錄](agent-ui-implementation-log.md#capability-aware-ui-implementation) · [API 契約](agentos-api-contract.md#capability-aware-ui-api)

前端 `d2a22ac`，正式建置 `StS46UtXUbwCQwG53ekMl`，Node 22.17.0、Next 15.5.18、Chrome 159、Playwright Core 1.56.1。80/80 單測、ESLint、型別、建置及 Direct／Mock 1440、375 px 通過。重跑指令見獨立前端 `docs/native-agentos.md`。以下實機均使用本機測試資料，3.2.1 固定回覆模型不呼叫付費服務。

| 範圍 | 實測與證據 |
| --- | --- |
| A1～A3 | [公開 SQLite 與最小實例](agent-ui-cap-321/native-public-requests.json)和[開發版 Bearer](agent-ui-cap-321/native-bearer-requests.json)原生階段零 Factory。無 DB [即時對話](agent-ui-cap-321/native-public-minimal.png)一次 POST，零 sessions，重整提示無法還原。[375 px 目錄](agent-ui-cap-321/native-public-mobile.png)與[流程圖](agent-ui-cap-321/native-public-workflow.png)可操作。 |
| A4～A6 | [PostgreSQL 16.16](agent-ui-cap-321/native-postgres-requests.json) Memory、[Knowledge](agent-ui-cap-321/native-knowledge.png)、Metrics、Evaluation 各 1，[Trace](agent-ui-cap-321/native-traces.png)首頁 10 筆及單筆 200。Queue 與 OS users 指標 503 不阻斷其他來源。 |
| 執行與回讀 | 兩種 DB 均 Agent、Team、Workflow 各一次 POST，根完成事件及固定回覆通過。修復[串流結束前過早讀取 404](agent-ui-cap-321/probe404-sequence.json)，最終詳情 SQLite 6/6、PostgreSQL 5/5 均 200。Agent、Team 缺 session_id，正確停用比較。 |
| B～E 與 CAP-01～09、11 | 七類擴充逐一攔截 404 後恢復，另驗 401、403、503、逾時及格式錯誤。[工作區](agent-ui-cap-321/cap-workspaces-production.json) 55 GET、[多連線](agent-ui-cap-321/cap-connections.json) 144 GET，無寫入。驗證延遲 401、換憑證、改址、鍵盤及[父入口隱藏](agent-ui-cap-321/cap-workspaces-both-hidden-375.png)。[診斷](agent-ui-cap-321/cap-requests.json)驗三種顯示偏好、[桌機](agent-ui-cap-321/cap-native-1440.png)、[375 px](agent-ui-cap-321/cap-native-375.png)、[故障](agent-ui-cap-321/cap-injected-1440.png)與重查只讀三條連線路由。 |
| V 與未驗範圍 | 修正前 `fab0d23` 已通過 [2.9.0 公開唯讀](agent-ui-cap-321/cap-version-290-summary.json)，59 個 200、3 個 Queue 404。未測該版執行及認證、真實 B/C 全矩陣、51 項逐一切換及實機正向比較。 |

下方 [Native AgentOS 實測](#native-agentos-verification) 的 `d89af71` 是改版前基線。既有的擴充開關與成功執行紀錄只供比對。每項 CAP 都要在實作後重跑，分開記錄真實直連、測試攔截和 Mock 結果。

### CAP 測試環境矩陣

| 環境 | 測試配置與對照 | 必查結果 |
| --- | --- | --- |
| A1 最小原生 | 僅一個 Agent，無資料庫，模型可用 | 可即時對話。檢查歷史功能的設定提示，重整後不宣稱已保存對話。 |
| A2 原生元件 | Agent、Team、Workflow，另測其中一類清單成功回傳空陣列 | 進入目錄、對話及流程圖。空清單仍有入口。 |
| A3 SQLite、A4 PostgreSQL | 分別建立可辨識的 Session 與 Run | 重開 Session，核對 DB、元件、Session、Run ID。缺少必要識別欄位時停用比較，保留詳情。 |
| A5 Knowledge、A6 觀測 | 分別啟用 Knowledge、Traces 和 Metrics，另測 Memory、Evaluations 有資料與無資料 | 逐項核對 Data、Observe 分頁，確認其中一項失敗時其他來源仍可讀。 |
| B 部分擴充、C 完整擴充 | B 只啟用 catalog，C 七類全開，再逐一撤除 | B 僅新增 Skills。C 核對每項擴充內容及降級結果，保留原生功能。 |
| D 權限受限 | 同網址切換可讀及受限身分，另模擬過期憑證 | 403 限制單一來源，401 只處理相符的認證。 |
| E 離線與故障 | 斷線再恢復，另注入個別慢回應、逾時、5xx 和錯誤格式 | 可局部重試，服務恢復後能重新判定。不可把暫時錯誤記為永久不支援。 |
| V 版本差異 | 以 3.2.1 為對照，重跑目標穩定版及前一支援版，記錄實際版號 | 逐版比對路由、欄位、認證、串流結束事件和畫面。缺少環境的版本列為未測。 |

### P0 驗收清單

- [x] **CAP-01　能力清單**　對照各工作區列出能力、資料來源及使用它的入口。逐項切換單一能力，檢查側欄、分頁、卡片、搜尋、操作按鈕及請求判斷一致。原生 Evaluations 與擴充實驗比較應獨立。
- [x] **CAP-02　能力探索**　清空測試設定後連線，分別記錄首次載入、開啟功能、重新檢查的請求。核對 `/health`、`/info`、`/config` 與可選的 `/openapi.json`。停用 OpenAPI 或省略欄位後，無其他證據的能力維持 Unknown，仍可開啟有證據的功能。不得掃描所有路由或用寫入測試能力。
- [x] **CAP-03　狀態判斷**　延遲讀取並記錄 Unknown → Checking → 結果。成功空陣列為 Available，明確未配置為 Not Configured，確認不支援才是 Unsupported。另測 Restricted、Error、重新認證及重試恢復。單筆 404 不得停用整類功能。
- [x] **CAP-04　動態導覽**　逐一確認 Workflows、Runs、Teams 和 Skills 的入口。Data 或 Observe 尚有可用子項時保留父入口，排除未選用的擴充後，全部確認不支援才隱藏。從目前頁面移除入口後檢查鍵盤焦點、返回與前進。
- [x] **CAP-05　動態工作區**　讓 Overview 與 Operations 的 Approvals、Queue、Schedules 分別回傳空清單、受限或確認不支援。只有成功讀取且確認筆數為零時才顯示零筆。隱藏卡片後檢查桌面及 375 px 的重新排列與操作可達性。
- [x] **CAP-06　請求控制**　在 A 組逐頁瀏覽、搜尋、重整及開啟儲存檢視。預設 `/factory/*` 請求數為 0。確認某功能不支援後，重複進出頁面不送該功能的資料請求。擷取每次手動提交與失敗後的 POST 次數，確認沒有自動重送執行。
- [x] **CAP-07　替代操作**　開啟無法使用的舊深連結，核對原因和可返回的入口。缺少擴充時實際操作原生元件詳情、流程圖、手動執行、Tools、Models 及原生觀測。失去儲存或比較能力時仍可使用其餘可用功能。
- [x] **CAP-08　能力檢視**　在 System → Capabilities 核對目前連線、版本、各狀態筆數、證據來源、原因及最後確認時間。變更伺服器設定後執行 Re-check，比對更新前後的畫面與請求。診斷內容不得顯示憑證或原始回應。
- [x] **CAP-09　多連線隔離**　在 A → B → C → A 切換時刻意延遲舊請求，另測改址、換 Token、換使用者及同址升級後重新檢查。遲到的成功或 401 都不能改寫新連線的狀態、資料或認證。比對搜尋結果、選單及診斷頁。
- [x] **CAP-10　相容性回歸**　按矩陣記錄 3.2.1 各環境及案例結果。原生直連涵蓋開發與正式建置、公開及 Bearer 連線、桌面與 375 px、鍵盤操作。核對 Agent、Team、Workflow 的串流根結束事件與歷史紀錄，另跑 Direct／Mock 隔離測試。

### P1 驗收清單

- [x] **CAP-11　Feature Visibility**　在同一組能力資料下切換 Automatic、Show all、Developer mode。核對自動隱藏、顯示停用原因、提供去識別化診斷三種差異。切換顯示偏好不能授予權限、啟用未選擴充或解除請求限制。

### CAP 證據回填

每個案例記錄任務編號、環境代號、日期、前端 commit／建置、AgentOS 實際版本、認證類型、資料前提、操作、預期與實際結果。附狀態轉換、去識別化的 HTTP 方法／路徑範本／狀態碼／次數、畫面或測試報告連結。若有攔截，列明攔截路徑與注入結果。只保留必要欄位，排除 Token、認證標頭、提示詞及私人資料。

結果逐項標為通過、失敗、受阻或未測。缺資料、服務、權限或版本時寫明原因，保留未勾選。只有該項必要案例具備對應證據時才勾選。

## Native AgentOS Verification

2026-12-12（台灣）｜**Agent UI 獨立開源相容性，原生 3.2.1 基線已實作，擴充與比較驗收範圍見下文。** [能力計畫](agent-ui-capability-plan.md#native-agentos-scope) · [實作紀錄](agent-ui-implementation-log.md#native-agentos-implementation) · [API 契約](agentos-api-contract.md#native-agentos-api)

**實測報告**　獨立前端 `d89af71`，Node 22.17.0、pnpm 9.15.5、Next 15.5.18、Chrome 159、Python 3.12.16、Agno 3.2.1。日期為 2026-12-12（台灣）。[重跑方式](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/docs/native-agentos.md#repeat-the-browser-checks) · [原生路徑](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/docs/native-paths.txt) · [桌面流程圖](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/docs/screenshots/native-workflow.png) · [375 px 目錄](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/docs/screenshots/native-mobile.png)

- **.01 通過**　乾淨 clone 安裝 518 個鎖定套件，套入本次前端來源後啟動、建置。以現有 Docker 映像的 Python 套件執行獨立範例，沒有載入 Lab app 或套補丁。原生 A 有 106 條 OpenAPI 路徑，沒有 factory。3214 → 7814 使用 Bearer，3215 → 7815 使用公開存取。重整後重新選擇認證並開啟 Writer 書籤成功。未另從空白 Python 環境下載套件。
- **.02 通過主要案例**　舊版 `3b09175` 首次進 Agents 只有 health、info、config，畫面為 0，Workflow 返回後錯送 /agents/draft。修正後 GET /agents、/teams、/workflows 各一筆，分別為 writer、editors、draft。測過成員、返回、瀏覽器歷史、重整及切換。攔截 /teams 回 503 後可重試，回 [] 顯示空集合。
- **.03 原生通過**　正式版原生階段記錄 114 個請求，十個工作區全程無 /factory/，沒有 Authorization。另以瀏覽器攔截建立 B（只開 catalog）及 C（七類全開），再切回 A。延遲擴充 2.5 秒時，2 秒內見到原生步驟，之後顯示擴充步驟。改址、換憑證的全部排列未逐一重跑。
- **.04 部分通過**　模擬 /factory/agents/alpha 依序回 403、404、503、錯誤結構、超過 15 秒及成功，重試可恢復。401 撤銷相符連線。實際 7787 服務有 26 Agent、3 Team、2 Workflow。該服務未允許 3215 的 CORS，另以測試攔截轉送唯讀 GET，七類真實回應均成功，不能視為 C 直連驗收。首次測試關閉時工具錯誤輸出曾顯示本機 Token，已改用不輸出認證標頭的測試方式重跑，未將該值寫進交付檔。各端點逐一缺失矩陣尚未全測。
- **.05 執行通過，比較受阻**　SQLite 搭配 OpenAI 相容模型。正式版各一次 POST，Workflow `8f4420cc-de5f-4703-adf7-3cf6aeefced8`、Agent `b47607af-9b64-48c2-b626-c144d993a3cb`、Team `0551b820-47d5-4ac7-bace-9cd59c0cc92c` 均收到對應完成事件。Agent 與 Team 重開 Session 並回讀相同 Run ID。實測搜尋 Writer、Operations、儲存 Runs 檢視、同一連線擷取 A/B 設定快照。Agent 和 Workflow 詳情缺 session_id，Compare runs 維持停用。未驗證跨實例差異及所有觀測資料集。375 px 搜尋和 Tab 通過，沒有水平溢出。
- **.06 文件與封裝通過**　兩張截圖使用範例資料。確認上游授權、相關文件相對路徑、ZIP CRC 和 265 個檔案，排除 .env、node_modules、.next、.git。

`pnpm install --frozen-lockfile`、`pnpm build` 通過，Direct 來源 144 檔、產物 87 檔，build `GwXoVirFtBWX8Y36ppUeP`。`node --experimental-strip-types --test tests/*.test.mjs` 66/66。分別以 `node tests/native-browser.mjs` 搭配 `--faults`、`--production --runs --faults`、`--production --workspaces` 通過。另在較早的本次建置執行 `node tests/control-browser-check.mjs --manual --port 3215`，1440 和 375 px Direct／Mock 隔離、503 單次提交與 CSP 通過。臨時服務已停止。

**證據狀態**　以下保留完整目標，部分通過的項目保持未勾選。每次測試記錄日期、前端 commit／建置、AgentOS 版本、認證與權限類型、資料前提、操作、預期與實際結果、去識別化的請求摘要和畫面。結果分為通過、失敗、受阻、未測。不得保存 Token、原始提示詞或私人資料。

**環境**　A 為真實未修改的 AgentOS，沒有 `/factory/*`；B 僅開部分擴充，例如只有 catalog；C 有完整擴充。模擬故障另列，標明哪些端點由測試攔截。模型、資料或權限不足的案例列為受阻，不勾選通過。

- [x] **UI-NATIVE.01**　在沒有 Lab 檔案及服務的環境從 README 安裝，分別以開發和正式模式連 A。確認 Direct 連線、設定讀取、重整與重新認證。記錄伺服器路由清單和瀏覽器請求，證明不需要補丁、代理或模擬回應。
- [x] **UI-NATIVE.02**　在 A 首次連線後直接進 Agents，再測 Workflows → Agents → Teams → 成員 → 返回、重整深連結及切換連線。核對清單 ID／筆數與同權限 API 一致，沒有把 Workflow ID 送到 Agent 路由。另測成功空陣列、讀取失敗和遲到回應。
- [x] **UI-NATIVE.03**　在 A 遍歷十個工作區，核對預設請求中沒有 `/factory/*`。切到 B、C 再回 A，換 Token 或改址後重測。確認不沿用舊能力、資料或權限；擴充慢回應或失敗不阻塞原生內容。
- [x] **UI-NATIVE.04**　分別測三個詳情端點缺失、其餘擴充逐項缺失及全部缺失。核對原生 Agent／Team 詳情、流程圖、手動訊息與原生觀測仍可用。分別注入 401、403、單筆 404、5xx、逾時和無效格式，檢查提示與重試範圍。C 仍能呈現擴充資料。
- [x] **UI-NATIVE.05**　在 A 實測 Agent／Team Chat 串流、Workflow 手動執行、Session 重開及 Runs 詳情，核對 Run ID 和結束狀態。按已配置能力檢查 Overview、Tools、Data、Observe、System、Operations、搜尋、儲存檢視及兩種比較。補測桌面與 375 px、鍵盤操作及模擬資料隔離。保留測試報告與代表性截圖。
- [ ] **UI-NATIVE.06**　以新使用者身分只照獨立前端文件走完範例。逐列對照版本、功能、端點、限制及證據，檢查公開圖片來源、連結與授權。只有經真實原生環境通過的項目可標示為已驗證。

## CP Mock Verification

2026-12-12（台灣）｜**CP-MOCK.01～.04 已在同一份前端工作目錄完成示範、停機、正式建置及反向驗收。** [能力計畫](agent-ui-capability-plan.md#cp-mock-scope) · [實作紀錄與版本](agent-ui-implementation-log.md#cp-mock-implementation) · [API 契約](agentos-api-contract.md#cp-mock-api)

**設計參考**　[連線管理](screenshots/agent-ui-mode-comparison.jpg) · [來源詳情](screenshots/agent-ui-source-comparison.jpg) · [Chat](screenshots/agent-ui-chat-comparison.jpg)。三張都是[離線 HTML](agent-ui-control-plane-prototype.html#control)，不能用來證明正式環境已連線或新指令已交付。

### 2026-12-12 新增入口後的實測

Windows、Node 22.17.0、pnpm 9.15.5（Corepack）、Next.js 15.5.18、Chrome 無頭瀏覽器及 Playwright Core 1.56.1。使用新的瀏覽器設定檔，桌機 1440 × 960、窄版 375 × 844。兩輪正式版均從 `agent-ui-delivery` 根目錄建置，最後一輪保留三個隔離副本。前端版本和原始碼雜湊見[實作紀錄](agent-ui-implementation-log.md#cp-mock-implementation)。

| 案例 | 實測結果 |
| --- | --- |
| CP-MOCK.01 | PASS。3000 直連起始 0 筆，3198 手動示範 5 筆。重整及重設未改動另一分頁的直連設定。重複啟動回 `EADDRINUSE`，未改埠。阻擋 `/control-fixture.js` 後顯示 [Simulation stopped](screenshots/cp-blocked-1440.jpg)，沒有工作區或輸入框。回應包含只允許同源及本機開發 WebSocket 的 `connect-src`。以正式環境變數啟動及對示範目錄執行 `next build` 均遭拒絕。 |
| CP-MOCK.02 | PASS。[直連空清單](screenshots/cp-direct-empty-375.jpg)與[未授權 Chat](screenshots/cp-direct-chat-locked-375.jpg)均顯示 Direct 和狀態。對測試用的兩組同名對照連線切換，來源詳情逐筆顯示正確 URL、`os_id` 與上次檢查，開啟詳情新增 0 次請求。示範版[桌機](screenshots/cp-mock-1440.jpg)、[窄版](screenshots/cp-mock-375.jpg)、[來源詳情](screenshots/cp-mock-source-375.jpg)、[情境編輯](screenshots/cp-mock-scenario-375.jpg)均能識別模擬來源。手動版無真憑證、備份入口或自動操作腳本。 |
| CP-MOCK.03 | PASS。逐筆選取五組範例。缺憑證略過設定，401、403、離線各自顯示，恢復 Healthy 後設定可讀。新增第六筆後重設回五筆。切換至 Factory Development，從 [Operations](screenshots/cp-mock-operations-1440.jpg) 看見 Software Delivery 失敗的 052。即使用 `?suite=stream` 開手動版，送「你能做什麼？」仍收到 [SIMULATED 回覆](screenshots/cp-mock-chat-375.jpg)並恢復 Send。切回 Factory Local 看不到舊身分的回覆，模擬離線送出也停止等待。未發出跨來源請求，無外部 AgentOS 或模型呼叫。 |
| CP-MOCK.04 | PASS。停止示範後執行 `pnpm build`、`pnpm start --hostname 127.0.0.1`。最後正式版本 `VtlsVdUgGqI3xZRlqhHRo`，143 個來源及設定檔、87 個正式產物的禁止特徵命中 0。首頁和舊書籤皆 200 並符合建置 ID。`/control-data.js`、`/control-fixture.js`、`/control-tests.js`、`/control-frontend.js`、`/search-views.js`、`/mobile.html` 全部 404。 |

**直連的反向案例**　開啟 `/?view=control&mock=1&suite=preview#mock/chat`，沒有示範全域物件或測試腳本。以 Factory Local 測試 UI 自己的 URL，Health 和 Runtime [實際回 404](screenshots/cp-direct-404-1440.jpg)，Configuration 略過。取消並重整仍為 0 筆。注入殘留的 `mode`、`mock`、Token、成功結果後仍未連線。另由 Playwright 只對本機 `/qa/a`、`/qa/b` 提供受控回應，驗證切換、ID 和 Chat 503。訊息只送到 B 一次，沒有合成內容或完成事件。受控回應限測試工具，沒有加到服務或應用程式。沒有使用真實憑證、實機 AgentOS、模型或部署映像。

**重跑方式**　依前端 README 的 Verify separation before release 操作。以 `node tests/control-browser-check.mjs --manual` 同時查兩個分頁，正式版啟動後用 `pnpm check:direct --url http://127.0.0.1:3000` 和 `node tests/control-browser-check.mjs`。兩種寬度均無頁面錯誤。另跑 `node --experimental-strip-types --test tests/*.test.mjs` 通過 61/61，涵蓋錯誤匯入、網路中斷、逾時、401、403、404、500、503、無效回應、串流中斷及故意污染測試產物。直連和三種副本 TypeScript 檢查、Next lint、測試和檢查腳本 ESLint 均通過。Next 提示 `next lint` 日後需要遷移。

**舊自動案例**　3199 的 `stream`、`main`、`journey`、`search`、`files`、`errors` 分別通過 47、20、57、54、12、14 次合成請求，各 0 次違規。首次 `stream` 在換頁期間過早查找下一個按鈕，修正測試等待條件後六組重跑通過。未重跑全部歷史案例。

### 2026-12-12 正式建置反向檢查（新增入口前的基準）

Windows、Node 22.17.0、Next.js 15.5.18。使用來源相同的暫時副本，先用 `node tests/control-browser.mjs --sync` 及加上 `--frontend` 的版本產生兩份測試檔案，再於副本根目錄跑 `next build` → `next start`。建置限制為一個工作程序。3298 是本次避開現有服務的臨時 UI 埠。

| 實際檢查 | 本次結果 |
| --- | --- |
| 正式產物 `5fAnyEyGhDEwTmvTyEO-f` | PASS。比對原工作目錄的 150 個來源與測試檔一致。掃描 `.next/server`、`.next/static`、頂層 JSON 及公開檔共 87 檔，測試腳本名稱與攔截器特徵命中 0。即使 `coverage/control-browser` 還有副本也未載入。 |
| 正式服務 | PASS。首頁 200，沒有測試腳本引用。`/control-fixture.js`、`/control-tests.js`、`/control-frontend.js`、`/search-views.js`、`/mobile.html` 均回 404。 |
| ChatGPT 內建瀏覽器 | PASS。開啟 `/?view=control&mock=1&suite=preview#mock/chat` 仍為 Control Plane、未連線、0 筆。用 Factory Reviewer／DEV 測試 UI 自己的網址，Health、Runtime 都是 404，未填 Token 故略過 Configuration。取消並重整仍為 0 筆。見[正式版 404 截圖](screenshots/agent-ui-direct-production-404.jpg)。 |
| 連線與匯入程式 | PASS。以 Node 載入現有 TypeScript，使用暫存儲存及替代的 `fetch`。v1 正常檔可讀，頂層添 `mock` 或單筆添 `mode` 均拒絕。儲存中夾帶的 Token 和已驗證結果沒有復原。以上 0 次請求。 |
| 檢查與 Chat 錯誤路徑 | PASS。同一測試中，斷線、401、403、503 或無效設定都不顯示 Connected，有效設定才顯示。對斷線、401、403、503，`useAIResponseStream` 各嘗試 1 次 POST、回報 1 次錯誤、0 筆內容、0 次完成回呼。此列只驗證程式邏輯，未對實機發送訊息。 |

本次未啟動 AgentOS、呼叫模型、使用真實 Token 或變更 Docker 部署。建置首次因無法取得字型失敗，允許下載既有字型後通過。臨時副本與原專案各有鎖檔，Next.js 提示根目錄推斷警告。

### 新增入口後的交付檢查（結果見上表）

- [x] **CP-MOCK.01**　分別從空白狀態開 `pnpm dev`、`pnpm dev:mock`。只有後者預載範例。讓攔截腳本載入失敗，確認示範停止且不送真請求。重整、重設、互換分頁不影響直連資料。
- [x] **CP-MOCK.02**　桌機和 375 px 同名連線各開 Control Plane、Chat，再切換連線。直連顯示實際目標與檢查結果。模擬持續可見橘色警示、Simulated 和範例來源，沒有真實 Token 輸入。
- [x] **CP-MOCK.03**　逐一試五組範例、缺憑證、401、403、離線與重設。手動示範送「你能做什麼？」後出現標記並恢復 Send，失敗也會停止等待。確認外部 AgentOS／模型請求為 0。舊自動串流案例仍可單獨執行。
- [x] **CP-MOCK.04**　實際啟動並停止 Mock 後，從同一工作目錄執行 `pnpm build` → `pnpm start`，重跑上表。再以舊書籤、殘留儲存值、同名設定與連線失敗測試。若載入測試程式、回傳合成結果或誤報 Connected，停止交付。

## CP Frontend Verification

2026-12-12（台灣）｜**九項均通過隔離驗收。前端為 `agent-ui-delivery` 的 `4a94f0f` 加工作目錄修改。** 對照[能力計畫](agent-ui-capability-plan.md#cp-frontend-scope) · [實作紀錄](agent-ui-implementation-log.md#cp-frontend-implementation) · [API 契約](agentos-api-contract.md#cp-frontend-api)。[離線原型](agent-ui-control-plane-prototype.html#control)的示意表格只供對照，以下各項記錄合成案例，測試輸出列於表中。[CP-00 原有證據](#cp-00-verification)不計入本輪。

**測試準備**　在隔離瀏覽器攔截前端請求，配置 UAT、PROD、同網址不同身分及 `main`／`archive` 兩個 DB。故意重用部分 Session 與 Run ID。PROD 的 `main` 有 Software Delivery 兩筆父 Run，A 為成功的 048，B 為驗證逾時的 052。僅用合成憑證與內容，禁止請求抵達實機。

### Operations Center

- [x] **CP-OPS.01**　準備六個 Session、父子 Run 與兩個 DB，驗只呈現最近五個 Session 各自最新的父 Run。切 DB 只改變該範圍的樣本，部署待審與佇列不受 DB 篩選。分別驗成功空清單、0、缺值及排程履歷 503。單獨重試不得重查其他來源。
- [x] **CP-OPS.02**　固定讀取時間 10:20，待審從 10:08 起、佇列最久 480 秒，預期各顯示 12 與 8 分鐘。加入無時間、未來時間、僅 PAUSED 的 Run、啟用但履歷失敗的排程。驗類型篩選、失敗優先、等待排序、未知置後，單純暫停不增加待審筆數。
- [x] **CP-OPS.03**　從待審及失敗列追查指定 Run。多 DB 先選擇，防止同 Run ID 不同 Session 或元件的誤連。待審至指定 Run 最多兩次點選（選 DB 除外）。從 Trace 返回驗篩選、排序、頁次、捲動與焦點，切環境後不得還原舊列。

### Run Compare

- [x] **CP-RUN.01**　從 052 手選另一 Session 的 048。確認可比較同一 Workflow 的父 Run，含 Session 儲存類型不同的情形。拒絕重選同筆、跨 DB、跨連線及元件不符的組合。快速換基準讓舊結果延後回來，不能覆蓋新選取。退出仍見原 052。
- [x] **CP-RUN.02**　A 為 16 秒、8,240 Tokens，B 為 38,000 毫秒、Tokens 缺值。預期總耗時 +22 秒、用量無法比較。另驗 0、負差額及耗時單位未知。檢查工具、錯誤和允許的輸入輸出。單側 403 或逾時須保留另一側可見資料，不能沿用舊差額。
- [x] **CP-RUN.03**　驗證步驟從 9 秒增至 30 秒，預期 +21 秒，父子耗時不重複加總。加入分支重名、重試、單側缺步驟與無法對齊的版本。歧義項分列，無差額。A 查無 Trace 時保留空狀態，B 有兩筆時供選取，核對兩次請求各自的 DB、Session、Run。

### Configuration Diff

- [x] **CP-DIFF.01**　UAT 手動保留 A，取消切換後確認 A 不變，再切 PROD 擷取 B。檢查來源、時間、範圍與切換後舊請求隔離。未明確保留的資料不得跨環境。分別驗逐份清除、改址、移除、換憑證、401、重整與新分頁。用合成標記核對快照僅含允許欄位，儲存、網址、歷史、日誌與連線備份均不含快照內容。
- [x] **CP-DIFF.02**　同一 Agent 在兩側的模型為 Model A／Model B，工具均為 verify，版本只在 A 有值。預期依序為不同、相同、無法確認。加測同名不同 ID、同 ID 不同類型、成員順序改變、步驟順序改變、單側可見及部分讀取失敗。資料不足時不能推論刪除。
- [x] **CP-DIFF.03**　準備工具 → Agent → Team → Workflow 及直接引用 Agent 的分支。驗逐側顯示引用路徑、重複與循環引用能停止、同名工具不誤連。移除歷史 revision 後仍可比現況，不能宣稱已找到 052 失敗原因。完成擷取後，切換差異與展開影響範圍新增請求為 0。

**共同驗收與留證**　每組驗桌機、375 px、鍵盤與返回導覽，實際 125% 縮放另記結果或未驗。確認三項流程只有預期的 GET，沒有遠端寫入、重跑、非作用中來源讀取或新服務依賴。另走一次 052 → 比較 048 → 比對 UAT／PROD 的完整路徑。只記錄遮罩後證據，合成、實機與未驗項分開。

### 2026-12-12 合成驗收輸出

在 `agent-ui-delivery` 執行 `node tests/control-browser.mjs --frontend`。ChatGPT 內建瀏覽器使用桌機 1390 × 1261 和 [375 × 844 iframe](http://127.0.0.1:3199/mobile.html?suite=journey)。下表列出測試頁回報的整組攔截請求數，含初始化及返回重讀。所有組別均為 `PASS`、`0 violations`，三項功能只送 GET。開發模式的取消與頁面重掛會影響總數。

| 案例 | 桌機 | 375 px | 結果 |
| --- | ---: | ---: | --- |
| CP-OPS.01～03 · [events](http://127.0.0.1:3199/?view=control&suite=events) | 109 | 109 | 只取五筆預覽。12 分鐘、8 分鐘與未知值排序正確。履歷 503 重試只新增 1 GET。另驗缺少 Run ID、無效 JSON、頁碼衝突及 DB 清單改變後舊回應不可回填。第二頁待審經選 DB 與核對後進入 052，從 Trace 返回保留篩選、頁次、捲動與焦點。 |
| CP-RUN.01～03 · [compare](http://127.0.0.1:3199/?view=control&suite=compare) | 101 | 101 | 跨頁不自選，游標可往返。048 為 Agent 儲存、052 為 Workflow 儲存。總耗時 +22 秒、Verify +21 秒，B 缺 Tokens，無用量差額。另驗 −7 秒、0、單位不明、403、版本衝突、遲到回應、父層與步驟工具。A 查無 Trace，B 有兩筆且未自選。 |
| CP-RUN.02 · [timeout](http://127.0.0.1:3199/?view=control&suite=timeout) | 33 | 33 | 阻塞 A 直到 15 秒逾時，B 的 38 秒仍可讀，舊差額消失。單獨重試 A 只新增 1 GET，恢復 +22 秒。 |
| CP-DIFF.01～03 · [snapshots](http://127.0.0.1:3199/?view=control&suite=snapshots) | 91 | 91 | 切換取消、晚回、同網址不同憑證、清除、改址、換憑證、移除與 401 均符合預期。模型不同、工具相同、版本未知。成員換序相同，步驟換序不同。直接、成員與 else 分支可追查。篩選及展開新增 0 GET。 |
| CP-DIFF.01 · [snapshot-auth](http://127.0.0.1:3199/?view=control&suite=snapshot-auth) | 37 | 37 | 非作用中 UAT 的設定檢查收到 401，A 清除且 PROD 的 B 保留。編輯使用中連線時沿用原憑證測試，401 立即撤銷，取消編輯不恢復快照。 |
| 全程 · [journey](http://127.0.0.1:3199/?view=control&suite=journey) | 57 | 57 | 從失敗事件進入 052，比較 048，退出回到 052，再保留 UAT、切至 PROD 完成比對。三頁主內容均無水平溢位。 |

**獨立覆驗**　桌機與窄版以鍵盤展開事件、選擇基準及操作差異頁。桌機連續三次從 Trace 使用瀏覽器返回，均保留 048／052 與差額。另開同網址分頁及重整均無快照。測試監看合成標記，Web Storage、IndexedDB 寫入、網址、歷史、主控台與匯出的 JSON 均未發現快照內容。既有 `ops`、`main`、`matrix`、`guards`、`files` 回歸分別通過 70、20、305、24、12 次攔截請求。完整前端測試 48/48 通過，含[追加的問題重現和修正](agent-ui-regression-log.md)。

**實機及未驗項**　未向實際 AgentOS 送請求，未使用實機 token，未執行模型、管理寫入或 Docker 部署。內建瀏覽器未能確認實際 125% 縮放，375 px 驗收採固定寬度 iframe 與獨立窄版分頁。

## Global Search and Saved Views Verification

2026-12-12（台灣）｜**六項均通過隔離驗收。獨立前端 `4a94f0f` 加工作目錄修改。** 同號對照見[能力計畫](agent-ui-capability-plan.md#global-search-and-saved-views-scope) · [實作紀錄](agent-ui-implementation-log.md#global-search-and-saved-views-implementation) · [API 契約](agentos-api-contract.md#global-search-and-saved-views-api)。[原型](agent-ui-control-plane-prototype.html#control)的表格為合成示意。本輪以 ChatGPT 內建瀏覽器驗證實作。

準備 PROD、UAT、同網址不同連線 ID 及 `main`／`archive`。讓不同環境出現同名元件及重複 Run ID。只用合成資料，攔截所有遠端請求。待工作區初始讀取完成後再量測各步驟新增的請求。

### Global Search

- [x] **CP-SEARCH.01**　從不同工作區用頁首、Ctrl + K／⌘ K、手機圖示開啟。驗上下鍵、Enter、Esc、焦點復原與清空。輸入欄、中文組字、編輯對話框不誤觸。取消時保留原草稿與串流。開關面板和連續輸入額外請求為 0。
- [x] **CP-SEARCH.02**　以「驗證」測同名異 ID、跨類型、前綴、局部名稱與已釘選檢視。驗精確 ID 排序優先，未載入、受限、零筆分別呈現。把僅出現在 Prompt 或工具參數中的字串當關鍵字，應無命中。切 DB、換同址身分或讓舊回應遲到，舊結果和最近入口不可回填。
- [x] **CP-SEARCH.03**　只有 Run ID 時先補選範圍，補齊前不送 Run 詳情請求。核對正確 Session、Workflow 父層類型及 Trace ID。測同 ID 不同 Session、識別衝突、403、404、逾時及取消。不得改開最新項、切環境或觸發執行。

### Saved Views

- [x] **CP-VIEW.01**　在 Runs 儲存「驗證失敗」，核對預覽包含 Workflow、DB 和 ERROR，排除目前 Session、Run、頁碼及游標。另存 Traces 的 ERROR 和 Metrics 固定日期／近 7 天。跨 UTC 日界重開，相對區間向前移一天，固定日期維持原值。
- [x] **CP-VIEW.02**　測重名、取消、改名、明確更新、釘選、取消釘選、刪除與重新整理。檢查搜尋和 My views 一致，管理操作新增請求為 0。驗儲存受限、容量不足、損壞與未知版本。用合成標記確認檢視不含 Token、原始網址、搜尋紀錄或結果，連線匯出檔不含檢視。
- [x] **CP-VIEW.03**　從另一工作區搜尋並開啟已釘選檢視。選定 Session 後核對第一頁與最新結果。測 DB 消失、元件不可見、改址、移除連線、同址換身分與過期憑證，均不得套錯目標。檢查分享內容白名單，在另一分頁開啟時確認範圍前不得查詢目標資源或新增本機檢視。

### 2026-12-12 搜尋與檢視測試輸出

執行 `node tests/control-browser.mjs --frontend`，於同一測試來源依序開啟 [1390 × 1261](http://127.0.0.1:3199/?view=control&suite=views) 與 [375 × 844](http://127.0.0.1:3199/mobile.html?suite=views)，替換 `suite` 以重播。每列為整組攔截請求數，含初始讀取、確認目標及切頁，均看到同名 `PASS`、`0 violations`。取消及重掛可使次數略有不同。除串流案例建立模擬對話的單次 POST 外，其餘均為 GET。

| 對照及 suite | 桌機 | 375 px | 實際結果 |
| --- | ---: | ---: | --- |
| SEARCH.01～03 · `search` | 54 | 54 | Ctrl+K、⌘K 事件、上下鍵、Enter、Esc、焦點復原、清空、組字事件、輸入欄與編輯框均符合預期。輸入與開關多次共新增 0 請求。精確 ID 優先，其次名稱前綴、名稱內含。未命中私有欄。未補齊識別前無詳情請求，逐一拒絕異 Session、元件、DB、403、404 和錯誤 Trace。 |
| SEARCH.01 · `search-stream` | 7 | 7 | 含模擬 Chat SSE 的 1 次 POST。草稿及串流離開提示選取消，原內容不變，搜尋未送出額外請求或取消指令。 |
| SEARCH.02 · `search-scope` | 46 | 46 | Skill、Trace、最近入口和 403 狀態可辨認。DB 切換、同址換身分及 401 後舊資料不再可搜，已取消的回應不回填。 |
| SEARCH.02 · `search-target` | 50 | 50 | 回預設 DB 後舊 Trace 及最近入口均消失。同名工具依 ID 定位，回應改序仍開啟指定項目。 |
| SEARCH.03 · `search-timeout`、`search-back` | 4、16 | 4、16 | 精確查詢逾時 15 秒，只增加 1 GET。驗證中返回同 DB 的其他工作區會中止讀取，不晚跳轉。 |
| SEARCH.03 · `search-conflict` | 85 | 83 | 第一次查核成功後，目的頁若收到其他 DB、缺識別、子 Run 或無 Trace ID 的回應，將顯示錯誤，舊資料未入索引。 |
| VIEW.01～03 · `views` → `view-restore` | 38、0 | 38、0 | 儲存「驗證失敗」→ 釘選 → Control Plane 搜尋「驗證」→ 套用。清單從第一頁開始，未選 Session 時 Run 請求為 0。選取後以 Workflow、ERROR、兩個 epoch 秒界線取回更新的 053。兩次返回分別回選擇器和 Control Plane。重載保留釘選和條件，無 Token。 |
| VIEW.01 · `view-dates` | 90 | 90 | Traces 只帶 ERROR，排除 Run ID。UTC 時鐘跨日後近七天首尾各前進一天，固定 2026-10-05 至 10-09 保持原值。 |
| VIEW.02～03 · `view-guards`、`view-binding` | 63、30 | 63、30 | 釘選、改名、取消、更新、刪除與管理期間新增 0 請求。重名拒絕、備份不含檢視。DB／元件消失、換身分、移除、401 均阻止錯套。檢視儲存不可寫時改址亦使用新 ID。 |
| VIEW.02 · `view-storage`、`view-disabled`、`view-version`、`view-broken` | 各 21 | 各 21 | 容量不足、禁用、未知版本、格式損壞皆顯示僅本頁有效；不覆蓋原有損壞資料。 |
| VIEW.03 · `view-share` | 11 | 11 | 注入 DB、元件的分享網址遭拒。確認前資源請求 0，確認後先 GET /config，無本機匯入。另開無憑證分頁僅見 Shared view 和 Token required。 |

**遮罩畫面與限制**　[搜尋示範](http://127.0.0.1:3199/?view=control&suite=search-demo)只使用合成資料。直接以 Ctrl+K 輸入「驗證」，畫面顯示五筆，兩筆「驗證助手」分別標示 `validator`、`other`。下鍵與 Enter 實際進入 `factory_id=other`。另在獨立的 375 × 844 頁面連續兩輪 `view-restore` → `views` 通過。舊測試分頁的返回異常見[問題紀錄](agent-ui-regression-log.md)。⌘K 與 IME 組字防護使用合成事件，未驗實體 Mac 或系統中文輸入法，亦未能確認 125% 瀏覽器縮放。未連實機、未部署。

## CP-00 Verification

2026-12-12（台灣）｜**純前端驗收**。交付狀態見[能力計畫](agent-ui-capability-plan.md#cp-00-scope)。依[實作紀錄](agent-ui-implementation-log.md#cp-00-implementation)同號項執行，請求與回應依[前端契約](agentos-api-contract.md#cp-00-api)比對。離線原型、正式 UI 的合成測試、實機抽查分開記錄。

### 2026-12-12 增補驗收

- [x] **CP-00.10**　用兩個同網址不同 ID 的連線和另一台部署驗 JSON 及加密備份往返。檢查檔案欄位、密碼錯誤、竄改、無效 URL、未知欄位／版本、大小上限、重複 ID、既有 ID 衝突、重複匯入、預覽取消。驗清空憑證後一次還原，保留已連線及既有 Token，匯入與匯出期間 AgentOS 請求應為 0。復原後主動切換才驗證身分。確認沒有明文憑證落地。檢查手機與鍵盤。
- [x] **CP-00.11**　對照純淨頁面、開頁前注入 Feedly 屬性及其他未知屬性的啟動結果。記錄修正前後的 hydration 差異，避免把開發環境的紅色 Issue 一律隱藏。

2026-12-12（台灣），Windows，ChatGPT 內建瀏覽器。對應[增補版前端](agent-ui-implementation-log.md#cp-00-implementation)。在 `agent-ui-delivery` 執行 `node tests/control-browser.mjs`。以下均使用合成憑證，無 AgentOS、模型或外部擴充功能。手動驗收使用 [Connections](http://127.0.0.1:3198/?view=control)。自動測試會重設測試來源的連線清單，請在隔離瀏覽器執行。

| 案例 | 實際結果 |
| --- | --- |
| .10 [files](http://127.0.0.1:3198/?view=control&suite=files) | PASS。12 次合成 GET，涵蓋建立初始作用中連線與還原後手動切換。**檔案操作本身 0 次請求**。上方錯誤及合併案例全部通過。連續備份產生不同 salt、IV 與密文。一般檔只有四個連線欄位。檔案、Web Storage、URL、歷史、可見文字、日誌皆未見合成憑證明文。 |
| .10 原生檔案操作 | 在 375 px 下載含四筆合成 Token 的五筆連線備份，重新整理後五筆皆待補 Token。經原生選檔、解鎖、預覽與確認，四筆補回，一筆跳過，作用中工作區仍未連線。1440 × 1030、375 × 844、320 × 844 檢查，320 px 文件與主區無溢位。Space 切換加密，Tab 進入密碼欄，Enter 解鎖，Escape 後焦點回到按鈕。見[匯入預覽](screenshots/control-import.jpg)、[加密匯出](screenshots/control-export-mobile.jpg)、[手機清單](screenshots/control-mobile.jpg)。 |
| .10 [HTML 原型](agent-ui-control-plane-prototype.html) | 暫時在回環測試來源提供相同檔案，下載五筆一般 JSON。原型讀回跳過五筆，Agent UI 讀回預覽五筆新增、零筆略過、皆無 Token，取消未改清單。測試副本已移除。 |
| .11 [feedly](http://127.0.0.1:3198/?view=control&suite=feedly) | 初始解析後注入 `data-feedly-mini="yes"`。修正前兩次皆重現相同 hydration 差異與左下角 Issue。無注入的 Overview、Control Plane 無警告。修正後相同測試連續通過，在已保存連線的 Overview 也通過。未操作使用者的外部瀏覽器。 |
| .11 `hydration-control` | 刻意注入 `data-unexpected="yes"`，仍能看見該屬性的警告及 Issue，符合預期。正常使用不需執行此負向案例。 |
| .01～.11 回歸 | 原十組 483 次加上三組 12 次，共 13 組 PASS，495 次合成請求，違規 0 次。停用儲存的 `disabled` 測試如預期出現 nuqs 儲存不可用訊息。未增加實機、TLS、CORS 或實際 125% 縮放驗證。 |

### 已驗證的離線原型

使用 Playwright 在 Chrome 159.0.8154.58 無頭模式，以 `file://` 開啟[第一版 HTML](agent-ui-control-plane-prototype.html)（Git blob `8e79123c9cad3acbd2c3ee58cb9ace51f2dfe672`）。[桌面畫面](screenshots/agent-ui-control-plane-prototype.png)為合成資料。可按 Reset demo 還原五組範例。使用示範值即可，切勿輸入真實憑證。

- [x] **P01 連線**　Add AgentOS → 填入示範名稱及 HTTPS 基底路徑 → 輸入測試值 → Test connection → Save & switch。從 Overview 用頁首切往另一筆再切回，顯示原名稱。檢查其他列不改變使用中的名稱。另驗只存 Token、篩選 UAT、無結果後清除篩選。
- [x] **P02 保護與重整**　改用另一網址後頁首顯示 disconnected。切入 PROD 要確認。移除正在使用的項目後顯示 Select AgentOS。清除全部後清單不再顯示 In memory。重整保留設定、清除 Token 狀態，補入示範值後可重連。主流程沒有觀察到非本機檔案請求，Web Storage 未含輸入的測試 Token。
- [x] **P03 失敗與上下文**　含查詢字串的網址被拒。原型專用值 `invalid`、`forbidden` 分別顯示模擬 401、403。`https://offline.example.org/agentos` 顯示兩項 Unreachable，Configuration 為 Skipped。取消切換保留 Chat 草稿，確認後移除。Operations → 待審 → View run → View traces 在缺證據時顯示 No matching trace。
- [x] **P04 版面**　測試 320、375、414、680、681、760、841、910、1024、1180、1280、1440 px。Control Plane 在這些尺寸的文件寬度皆與 viewport 相同，主區無水平溢位。375 × 844 逐一開啟原九個工作區預覽和 Control Plane，主區寬度差均為 0。

原型只保留有無 Token 的狀態。以上紀錄無法證明真實請求標頭、跨來源通訊、競態處理、實際 SSE 或正式版可用性。

### 正式 UI 的合成驗收結果

2026-12-12（台灣）｜ChatGPT 內建瀏覽器，Windows，Agent UI `4a94f0f` 加本機 CP-00 修改。對應[實作檔案及版本](agent-ui-implementation-log.md#cp-00-implementation)。桌機 1440 × 1030，另驗 1024 × 844、375 × 844 和 320 × 844。以下均使用前端合成回應。沒有連線實機、啟動模型或重建 Docker 映像。

**重跑方式**　在 `agent-ui-delivery` 用鎖檔安裝後執行 `node tests/control-browser.mjs`。另開隔離瀏覽器，逐一瀏覽 `http://127.0.0.1:3198/?view=control&suite=main`，把 `main` 換成下表名稱。`reload` 接在 `preview` 後執行。測試副本在 `.next/control-browser`，略過遠端字型，載入 `tests/control-fixture.js` 攔截請求、`tests/control-tests.js` 操作實際 UI。頁尾與標題顯示 PASS 或 FAIL。各套件使用測試來源的儲存，請只填合成值。

| 編號 | 套件或操作 | 本次觀察 |
| --- | --- | --- |
| .01 | `migration`、`broken`、`disabled`、`reload` 各 0 次請求 | 四組通過。舊網址只成為候選，損壞或禁用儲存仍可新增。另開分頁進入 Operations，五個名稱仍在，顯示 Token required。重整後沒有 In memory。白名單、頁面文字、Web Storage、目前 URL 與 history.state 未發現測試憑證，瀏覽器日誌搜尋 0 筆。前端無 IndexedDB 寫入路徑。 |
| .02、.04 | `main` 20 次 | 空清單開始，LOCAL 7777 與含子路徑的 DEV 來回切換，再換同址身分。配置讀取的身分序列符合預期。取消尚未結束的切換保留原目標。搜尋、環境篩選、草稿取消、改名、改址、清除單筆、移除作用中項目及清除全部均通過。 |
| .02、.03 | `errors` 14 次 | 拒絕非法 URL 及 PROD HTTP，無 Token 時只有兩個公開 GET。測試缺版本、錯誤結構、空元件清單、401／403／404／503、302、網路失敗、手動取消及已收到標頭但正文停滯 15 秒。個別重試只增加 1 次。401 草稿無法把被拒的憑證存入清單。核對 redirect=error、credentials=omit，沒有代理或轉送請求。 |
| .04、.05 | `guards` 24 次 | 取消 PROD 未送出請求。B 的 403 保留憑證，401 只清除 B。更換憑證、清除及刪除後才釋放舊 401，均未覆寫新狀態。作用中待審來源 401 清除相符憑證並回到補輸入畫面。 |
| .05 | `stream` 47 次 | Chat 草稿與文字附件在取消切換後保留。合成 Chat 與 Workflow 各主動建立 1 次，取消切換仍在接收，確認後兩條本機訊號皆已中止。注入舊事件後無舊內容、附件、啟動面板或游標。額外建立、cancel、continue、resume 各 0 次。 |
| .06、.07 | `ops` 73 次 | A 的慢回應未覆蓋 B。待審僅查 pending，工作與履歷按需讀取，無 DB 篩選。驗空排程、空履歷、空待審、0 與缺值、佇列 503 單獨重試、安全欄位。多 DB 先選，拒絕同 Run 不同 Session，確認正確 Workflow 後以 type=workflow 開啟。精確 Run 及 Session 篩選從 0 筆到 2 筆 Trace。切換後 Back 遇到舊資源先停在選擇提示，選擇前新增讀取 0 次，Forward 返回 Observe。 |
| .06、.08 | `matrix` 305 次及人工操作 | 原九工作區各 A → B → A，保持 view。驗預設 Overview、展開與收合導覽、手機第十入口、未知分頁、兩頁 Back／Forward。用 Tab、Shift+Tab、Enter、方向鍵、End 及 Escape 驗證選單、編輯、切換、移除與焦點復原。320、375、1024 px 及桌機主區、頁首和導覽均無水平溢位，長網址在編輯及 PROD 確認可換行。 |
| .09 | 10 組 PASS | 本次 483 次合成請求，攔截器違規 0 次。Next 開發模式可能重跑讀取，總次數為本次紀錄。型別、lint 和差異檢查見[交接紀錄](agent-ui-implementation-log.md#cp-00-implementation)。 |

**實作畫面**　[桌機 Connections](screenshots/control-connections.jpg) · [桌機 Operations](screenshots/control-operations.jpg) · [375 px 連線清單](screenshots/control-mobile.jpg) · [375 px 編輯面板](screenshots/control-editor-mobile.jpg)。四張皆為內建瀏覽器操作實作版的合成資料截圖。

**界線與排查**　未測實際 125% 縮放、跨網域實機 CORS、TLS 或兩套實機 AgentOS。重新導向及網路失敗在攔截器驗證。下列為 .11 修正前的紀錄，重現與修正結果見上方增補驗收。使用者瀏覽器回報 `body` 多出 `data-feedly-mini="yes"`。內建瀏覽器在 `?view=system` 未見該屬性或 hydration 警告，正式與測試版 layout 也未寫入該屬性。可能來自擴充套件，未在使用者的外部瀏覽器驗證。未關閉 React 的 hydration 檢查。

### 正式 UI 的前端驗收清單

不用啟動 AgentOS 或 mock server。在隔離的瀏覽器測試中以攔截或替換請求模擬 A、B，設定不同基底路徑、相同 DB／Session／Run ID、不同顯示資料。再建一筆與 A 同網址但不同 ID 的 C。三者用互異的合成憑證。禁止測試請求落到真實主機。以下各項需附結果才可勾選。

- [x] **CP-00.01　初始與保存**　驗空清單、舊設定遷移、損壞及儲存不可用。重整與新分頁只見非機密資料，無登入成功假象。A、C 憑證分離。檢查儲存、網址、歷史、錯誤與日誌均無測試憑證。
- [x] **CP-00.02　目的地**　驗含基底路徑、尾斜線與開發用 localhost:7777。拒絕 URL 帳密、query、fragment、非本機 HTTP 與 PROD HTTP。重新導向、跨來源不可達均不另送代理或其他主機。以攔截器斷言目標與請求身分相符。
- [x] **CP-00.03　三項檢查**　檢查公開讀取不帶授權，未填 Token 跳過受保護讀取，已填時只有該筆授權。分別模擬成功、缺欄位、非預期格式、401、403、404、503、網路中斷、15 秒逾時及取消。核對各列狀態與單項重試次數，沒有輪詢或管理寫入。
- [x] **CP-00.04　清單及草稿**　完成新增、儲存待補、改名、換網址、更換及清除 Token、搜尋、篩選、刪除。驗證 Test connection 和 Cancel 不覆寫已存值，Save 不切換，Save & switch 成功才更新。清除單筆不影響他筆，清除全部保留清單，移除使用中項目不自動改選。
- [x] **CP-00.05　隔離**　A 慢、B 快，再回 A。測試 B、切換失敗及取消 PROD 確認時 A 的內容不變。更換憑證後讓舊 401 抵達，新憑證仍有效。另驗同址切換、清除及刪除後的遲到回應。來源改變時舊 DB、訊息、附件、預覽與游標不殘留。
  - [x] **草稿與串流**　以合成 Chat／Workflow 串流測試取消切換和確認離開。前者保留草稿與串流，後者只結束本機接收。舊事件不能更新新畫面。檢查遠端 cancel、continue、resume 及額外建立 Run 的請求皆為 0。
- [x] **CP-00.06　導覽**　桌機、收合側欄及手機均能開啟第十個入口。頁首和側欄顯示同一目標。驗舊書籤、預設 Overview、兩個分頁、Back／Forward、重新整理及未知分頁。無法確認歸屬時不可自動讀取舊環境的 Run。
- [x] **CP-00.07　唯讀營運**　驗待審、佇列、排程成功、0 筆、缺值及單一來源失敗。切換部署後資料確實改變。從待審定位原 Run，驗多 DB、同 ID 不同 Session、無 Trace 及多筆 Trace。不得猜配、代填範例或觸發遠端操作。
- [x] **CP-00.08　可用性**　在桌機、1024 px、375 px、320 px 檢查清單、編輯面板、長網址、頁首和確認視窗。用 Tab／Shift+Tab、Enter、方向鍵及 Escape 完成主要流程並還原焦點。確認九個原工作區均可切換且無跨環境殘留。實際 125% 縮放若未測，單獨標示未驗。
- [x] **CP-00.09　交付核對**　對照 .01～.08 證據和前端版本，記錄型別與 lint 結果。確認未引入 UI 後端、代理依賴、常駐程序或必填服務金鑰。測試資料僅在隔離測試與原型可見。實機抽查有做再另記。

### 新增證據格式

> CP-00.xx ｜ 日期、前端版本、瀏覽器與尺寸 ｜ 合成測試或實機抽查 ｜ 操作與預期 ｜ 實際結果、方法／遮罩路徑／狀態或請求次數 ｜ 安全截圖或測試輸出連結 ｜ 未驗項與下一步

只記憑證比對是否通過。不可附上完整請求標頭、Token、原始設定、私人網址或未遮罩的畫面。下方歷史驗收屬各自當時的版本。

## 歷史驗收紀錄

日期：2026-12-11（台灣時間）


## 2026-12-11｜Observe 工作台與窄版驗收

ChatGPT 內建瀏覽器使用 `localhost:3003` 的隔離 UI 與 `fixture-db-observe-edge`。資料和 ID 為合成測試資料。正式 AgentOS 3.2.1 的唯讀結果另列。

| 驗收 | 實測結果 |
| --- | --- |
| OBS-V01 固定頁框 | 1440×1080 的 Traces／Metrics／Evaluations 內容 y=225.17、寬 1141.91 px。1030×750 的內容 y=212.59、寬 751.56 px。每個尺寸的標題、DB 和主分頁列 y 值亦完全相同。 |
| OBS-V02／V03 工作台 | 桌面清單列寬 298 px，長標題 183 px 容器對 617 px 文字寬並以 ellipsis 截斷，仍顯示 `6s` 與 `ERROR`。專注模式隱藏清單，瀑布圖與詳情左右並列。根因定位選到 `Run candidate tests`，錯誤排在 Input 前。葉節點 tool 2000 ms、model 500 ms、step 500 ms。已驗 Tree、折疊、錯誤篩選、向下鍵移動焦點與選取、Metadata、Raw JSON。缺時戳的單一 Span 顯示原文字耗時、未關聯 Run、兩個 `Not returned`，未產生 `NaN` 或 `Infinity` CSS。 |
| OBS-V04 Trace 關聯與重試 | 精確 Run 0 筆明示 HTTP 200。Session 2 筆先顯示提示並等待選用。慢失敗 Trace 切到快速成功 Trace，切至 Evaluations 再返回仍選後者。成功 Trace 可開啟同一具名 DB 的保存 Workflow Run `fixture-workflow-run-0248`，再由 Run 返回唯一 Trace。Session stats 的 503 保留 3 筆 Trace，重試恢復至 2 個 Sessions。在瀏覽器操作的重試區間，代理只新增一筆 `/trace_session_stats` 200。正式 UI 已使用 `.env` Token，原生 Trace 成功回傳 0 筆。 |
| OBS-V05／V06 Metrics | 2026-12-04 至 12-10 共 7 個 UTC 日期、24 Runs、18 Sessions、2,400 Tokens、0.0% 成功率與 100.0% 推算失敗率。12-07 零執行日選取後摘要與明細同步，延遲顯示缺值。缺總 Token 的資料顯示 `Incomplete`；零資料顯示 `0` 與成功／失敗率 `N/A`。Latency 504 時其他來源保留，Latency 重試回 200 並顯示 24 measured runs、P50／P95、TTFT、Model Call；Users 繼續顯示 503。3D、瀏覽器返回及前進還原各自 URL 日期範圍。 |
| OBS-V07 窄版與鍵盤 | 375×844 的九個工作區，文件寬皆為 375 px，主區內容寬與 scrollWidth 相同。Observe 三頁內容均寬 346 px，根因定位僅捲動工作區，頂部導覽 y=0。Drawer 用 Tab／Shift+Tab 保留焦點，Escape 回到展開按鈕，跳至內容連結聚焦 workspace。Workflow 的 true／false、parallel、節點詳情及關閉後焦點回原節點已測。另測 300×675 的 Observe 三頁，文件寬 300 px。快捷鍵未改變內建瀏覽器的 viewport 或 DPR，實際 125% 縮放仍待支援。 |

正式資料在 2026-12-05 至 12-11 UTC 回傳 4 個每日彙總列（合計 42 次執行）。營運 Runs 端點另回報 24 次、成功率 83.3%，UI 標示成功率分母 24 與推算失敗率 16.7%。營運 sessions、tokens、models、latency 皆回 200，users 回 503。正式瀏覽器也驗到原生 Evaluations 0 筆。唯讀 API 抽查確認 Memory、Learnings、Approvals、Schedules、Components、Service Accounts 為 200／0，Queue 為 200／1，Knowledge 和指定 Agent File System 未配置。

九張桌面與窄版截圖已嵌入 [Agent UI README](../../../agent-ui-delivery/README.md#observe)，包含 System Registry 的桌面與 375 px 記錄及篩選介面。

## 2026-12-11｜Observe 隔離資料驗證（進行中）

- ChatGPT 內建瀏覽器使用 `localhost:3003` 的開發 UI，透過獨立 mock AgentOS 檢查合成資料；這些結果不代表正式服務具備相同資料。
- `fixture-db-observe-complete` 的失敗 Trace 顯示 5 個 span、3 個失敗 span；「定位錯誤 Span」選到最深層 `Run candidate tests`，錯誤文字排在 Input／Output 之前。葉節點分布為 tool 2000 ms、model 500 ms、step 500 ms。
- 完整 Metrics 範例顯示 Runs 8、成功率 75%、推算失敗率 25%、Sessions 6、Tokens 800；users endpoint 的 503 只在自身狀態列顯示。缺值資料顯示 `Incomplete` 與不顯示部分加總的警示；零值資料顯示 Runs／Sessions／Tokens 為 0，成功率與失敗率為 `N/A`，模型占比顯示無分母。
- 精確 Run ID 查無資料時顯示 HTTP 200／0 筆，移除篩選後恢復原清單；Focus 模式收起清單，按向下鍵可由根 Span 切換到下一個 Span。
- `fixture-db-observe-multiple` 的同一 Session 回傳兩筆 Trace；僅帶 Session 時顯示不猜配提示且沒有自動選取。手動選取第二筆後，瀏覽器 Back 恢復未選取狀態，Forward 恢復該 Trace 詳情。
- Metrics 的 users 503 列按 Retry 時，其他 KPI 保留；開發 UI 請求紀錄顯示重試階段只新增 `/os/metrics/users`，未重查其他五個營運端點或每日指標。此項僅驗 users 重試一次，其他端點與競態仍須另驗。
- 零執行修正後，延遲卡及 endpoint 狀態列均顯示沒有可用的延遲分母；未將 API 的零值誤稱為實測延遲。
- 慢／快 DB fixture 分別標記 111／222，慢端延遲 1.8 秒。Metrics 由快切慢再立即切快時，舊資料先撤下，最後保留 Fast B 的逐日 222 與營運端點數值；代理紀錄中慢端請求提早結束，與取消一致。這只覆蓋一次 DB 切換與取消，不代表所有延遲回應及切頁組合均已驗證。
- 375×844 的 Metrics 與 Workflow 文件寬度與 viewport 均為 375 px。側欄重複導覽已修正，重驗展開、Escape 收合與焦點返回；Workflow Graph 的條件及平行分支可見，選取 Security Agent 開啟對應節點詳情。精確過濾／競態、完整鍵盤及其餘窄版驗證仍待完成。
- 最終 production image `sha256:168e4d082ca1e9f18131fe2ec48ee91f3ad897ce81fc098c8b79d15d6ba2bfb7` 已通過 patch apply、編譯、lint／型別與 5 個靜態頁面生成，UI HTTP 200。正式 UI 容器啟動後，容器內使用既有憑證透過 UI 代理查詢 `/workflows` 得 HTTP 200；內建瀏覽器新分頁未設定 token，因此未以該頁宣稱正式資料畫面驗收。

## 2026-12-10 其餘桌機工作區

| 工作區 | ChatGPT 內建瀏覽器驗收 |
| --- | --- |
| 共用頁框 | 1030×750 逐頁開啟九個目的地並檢查麵包屑及頁首。工作區框寬 806 px，document 寬 1030 px，無整頁橫向溢位。新截圖使用 1495×1253。 |
| Overview | 切換 DB 先撤下舊紀錄，晚到的慢 DB 回應未覆蓋快 DB。DB 403 顯示近期活動的 Retry，同時部署健康維持 OK。具名 DB 的最近 Session 可開啟同一筆 Run，瀏覽器返回恢復原範圍，Pending approvals 可跳到 System。 |
| Chat | 保存的 Team 對話載入合成附件、委派區與精確 Run 連結。Agent 隔離串流在同一 Run 上完成 Pause／Continue、Stop 至 CANCELLED 和重載後 Resume，恢復時保留既有部分輸出。 |
| Agents／Teams | Agent 與 Team 提供角色、模型、DB、Chat、Runs 入口。Team 顯示兩個成員及一個 Workflow 引用，可開啟 Agent 後返回原 Team。 |
| Tools／Skills／Models | 同名 `review_record` 工具的來源分別對應字串及整數 schema。Skill 反查兩個 Agent；Models 查看供應商及 runtime 使用元件。 |
| Data | Knowledge 在選定 DB 顯示已配置 instance、索引、來源與明確提交後的搜尋結果。Memory／Learnings 可讀合成記錄。Memory 區分空 DB 與 403。File System 讀取選定檔案並在切換 Agent 後撤下內容，另一 Agent 顯示未配置。 |
| System | 從總覽直接聚焦中央核准區，fixture 的核准可開啟對應的 PAUSED Run。排程顯示 Asia/Taipei，展開歷史後載入已完成紀錄與精確 View run；Queue 21 筆，包含 queued、running 和 completed，成功切第 2 頁。Registry 顯示合成紀錄；Components 和 Service accounts 的檢查回 HTTP 200。 |

16 張桌機圖檔從 ChatGPT 內建瀏覽器擷取，已連至 Agent UI README。畫面資料來自隔離 fixture。實際 AgentOS 3.2.1 的待審核准、排程、Components、Service accounts 皆為 HTTP 200／零筆，Queue stats 回 HTTP 200。正式瀏覽器授權後總覽顯示 5 筆近期 Session，五列皆有精確 Run 連結。

正式與隔離 UI 使用映像 `sha256:84e346fffb472fbd894eacb4fa2f6903bf59343ab49740f43979a3175c8c7534`。最終隔離 UI 透過瀏覽器檔案選擇器送出合成文字附件，Run 完成後重載原 URL，驗到同一筆 Run 和下載連結。測試檔已移除。

## 2026-12-10 Workflow、Runs 與 Observe

| 檢查 | ChatGPT 內建瀏覽器的結果 |
| --- | --- |
| Workflow Graph | 三個並行節點、true／false 分支與會合可辨識。實際縮放由 90% → 105% → Fit 87%，畫布高度維持 386 px。桌面展開畫布由 892 px 增至 1212 px，可還原節點詳情。以 Enter 選取 Test Agent，詳情顯示 1,100 ms、同一 step ID 和測試輸出。 |
| Workflow Run 版本與嘗試 | 在具名 DB 的 Team storage 讀到兩次有相同 step ID 的嘗試、同名無 ID 的歧義結果與唯一名稱對應。換成舊 revision 後保留原始結果，現行圖不再套用舊狀態。 |
| 精確 URL 與錯誤 | Workflow → Runs → Workflow 往返並用瀏覽器返回／前進，仍保持同一 Workflow、Session、Run。具名 DB 的未索引 Session 在兩個工作區均能讀取同一筆精確 Run。Runs 的 ERROR 先顯示 Run error，並列出缺少的 input／output、未對應步驟及 trace 導覽。不存在的 Run 顯示 404，可由 Run history 改選有資料的 Run。PAUSED → 延遲的 COMPLETED → ERROR 連續切換時，舊 PAUSED 和遲到的 COMPLETED 狀態均未覆寫 ERROR 結果。 |
| Run 詳情與焦點 | 具名 DB 的 Session 以實際 Team type 讀到 compaction，顯示封存狀態、5 筆訊息、900 → 300 tokens 與相關 Run ID。從詳情點 Run history 還原原 Run 列的鍵盤焦點。 |
| Workflow Launcher | 工單與情境均出現在請求預覽。Escape 關閉並還原觸發按鈕焦點。隔離環境完成同一 Run 的 PAUSED → Continue → COMPLETED、取消至 CANCELLED，以及重載後以原 Session／Run 接回背景串流。 |
| Observe 版面 | 舊版 Evaluations 內容比 Traces／Metrics 低 41 px。新版 1495×1253 的三個主分頁內容起點 y=226、寬 1194 px。1030×750 時 y=213、寬 752 px，均與分頁列水平對齊。由捲動約 2120 px 的 Metrics 切換 Evaluations，再用瀏覽器返回，頁首與分頁列位置保持固定，內容從頂端開始。 |
| Observe 資料 | Traces 展開根／子 span。Metrics 顯示不完整的 total_tokens 及可分開重試的 operational metrics。原生評測顯示 4／5 及理由、輸入、預期、實際輸出。A/B 退步篩選顯示 `finding_correct` 1 → 0 與兩側輸出。 |
| 375×844 | Workflow、Runs、Observe 三分頁的 document 寬度均為 375 px，工作區沒有水平溢出。Workflow 預設 Step list，節點抽屜和窄版導覽可用 Escape 收合並還原焦點。Runs 從歷史列可用 Enter 進入詳情。 |
| 實際 AgentOS | 使用 `.env` Token 在 ChatGPT 內建瀏覽器載入 Continuous Improvement 的 6 個節點與 Software Delivery 的 22 個節點。後者能切到 100% 的 4 節點並行區段，並可透過 Open run details 開啟既有的精確 Workflow Run。 |

瀏覽器正向資料使用 Docker 隔離 fixture。九張 JPEG 已存入 Agent UI README 的截圖區，包含七張桌面及兩張 375 px。正式 AgentOS 以本機 `.env` Token 做唯讀查詢，Workflow 清單有兩筆，原生 Traces／Evaluations 目前為空。隔離情境的 Pause／Continue 與重連沒有執行正式流程。

## 2026-12-09 Workflow／Runs／Observe desktop

| 情境 | 觀察結果 | 來源 |
| --- | --- | --- |
| Workflow Graph zoom／Fit | 卡片寬度 146.3 → 169.4 → 146.3 px。畫布包含條件分支、並行群組及會合點。 | ChatGPT 內建瀏覽器，隔離 fixture |
| Workflow Run 切換 | Team storage 的 PAUSED 指向 Fallback Review。切到延遲的 COMPLETED 再立即選 ERROR，PAUSED 證據立即消失，最後顯示 ERROR 和 unmapped result。返回／前進還原原 Run。 | ChatGPT 內建瀏覽器，隔離 fixture |
| Runs 連動 | 表格顯示三種狀態和工單。Run → Trace 帶精確 run filter 並回一筆 trace，返回還原該 Run。View workflow path 保留 Workflow、Session、Run。 | ChatGPT 內建瀏覽器，隔離 fixture |
| Observe 原回歸 | 1030×1253 時，舊分頁列寬 758 → 753 px，切 Evaluations 後 nav.scrollTop = 20。新版三分頁 x = 248、y = 155.59、寬 758、高 41 px，nav.scrollTop = 0。返回／前進還原 Metrics／Evaluations，可打開評測詳情。 | ChatGPT 內建瀏覽器，隔離 fixture |
| 失效 Run、鍵盤與篩選 | 不存在的 Run 保留完整深連結並顯示 404，Return to available runs 恢復有資料的列表。在 Graph 的 Parallel Verification 區段以 Enter 開啟 Test Agent 證據。Runs 的 PAUSED filter 只列一筆。Observe 可用左右鍵切分頁。 | ChatGPT 內建瀏覽器，隔離 fixture |
| 觀測詳情 | Trace inspector 展開兩層 span。Metrics 明示每日資料缺 `total_tokens`。原生評測顯示 4／5、評分理由和預期／實際輸出。A/B 篩選 Regression 顯示配對的 `finding_correct` 從 1 到 0，URL 保留案例和兩側 run。 | ChatGPT 內建瀏覽器，隔離 fixture |
| Workflow Launcher | 工單和情境出現在訊息預覽。PAUSED → Continue → COMPLETED 保留同一 Session／Run，Graph 顯示更新後結果。取消後從 Runs 精確讀回 `CANCELLED`。重新載入背景 Run 的深連結後，從 Manage selected run 重連，只收到新完成事件並保留原 URL。 | ChatGPT 內建瀏覽器，隔離 fixture |
| 本機 API | 啟動 Langfuse 並重啟 AgentOS 後，health OK，授權 Workflow list、definitions、sessions 成功。以 `type=workflow` 精確抽查五筆真實 Workflow run 詳情，均 `COMPLETED`。正式 UI HTTP 200，同源 proxy health OK。 | Docker CLI，實際服務 |
| 正式 Observe 導覽 | 正式映像的 Traces、Metrics、Evaluations 都正確切換。新分頁未授權，正向資料結果以 Docker CLI 和隔離瀏覽器各自記錄。 | ChatGPT 內建瀏覽器，正式映像 |
| 連線恢復 | 正式 `:3000` 的 Workflow proxy 使用本機授權回 200、2 筆定義。`:3002` 原 dev server 編譯未完成，改用已編譯的最終映像後代理 health 回 `ok`，原瀏覽器分頁使用已保存的 Token 重新連線，且讀回所選已完成 fixture Run。 | Docker CLI 及 ChatGPT 內建瀏覽器 |

Workflow、Runs、Traces、Metrics、Evaluations 與 A/B 的新版截圖已從 ChatGPT 內建瀏覽器存入 Agent UI repo，並嵌入其 README。畫面為隔離 fixture 資料，用於驗證 UI 與請求契約。

環境：`agno-factory-local` Docker Compose；Agent UI `http://127.0.0.1:3000`、AgentOS `http://localhost:7777`
本節下方既有截圖多數是 Agno 2.9.0 時期所拍，不能當作 3.2.1 的新畫面證據。Agno 3.2.1 驗收另列於 [3.2.1 UI verification](#agno-321-ui-verification)。

本文件列出實際從 Docker UI 操作並截取的畫面。歷史 UI image `1a182c1...` 包含 Runs Explorer、只讀 Data Explorer、Observability Traces／Metrics，以及 read-only System & integrations。Data 頁可查 Memory、Learnings、Knowledge，並能區分成功但空資料、Knowledge 未配置及 content/search 端點不可用。Runs 頁支援 Agent／Team／Workflow、DB 篩選、URL 深連結還原、Sessions／Runs 與型別專屬詳情；summary 卡依可用寬度調整欄數。Observability 支援 trace/run/session/status 查詢、每日 metrics、DB/table/date filters，且可從 Workflow Run 精確跳至 Traces。System Explorer 顯示 AgentOS health/version、註冊元件、Factory revision、Session DB、模型與介面／MCP；未檢查的外部整合顯示 `Not checked`。這些圖片用來說明升級前已驗證的 UI checkpoint，不當作 Agno 3.2.1 畫面。早期 checkpoint 曾只把使用者授權的 OS_SECURITY_KEY 暫存在瀏覽器記憶體；2026-12-06 已改為同分頁 `sessionStorage`，欄位仍遮罩且憑證不寫入文件或截圖。瀏覽器工具沒有錄影輸出能力，以截圖作為可重查證據。

## 2026-12-09 Workflow／Runs final desktop browser acceptance

- The final pinned-base patch passed `git apply --check --binary` at commit `817a009b3d7e407b17b48872f5bbf1c5055b5955`. The production build passed Next.js compile, lint／TypeScript validation and static generation, then deployed image `sha256:6589d68912ce2475f362f1da85aa889f4569cb3b9e99f9fc65c2fd65e175350f`; production port 3000 returned HTTP 200. Workflow／Runs read requests now have a 15-second deadline and surface timeouts as retryable errors. No test suite was run.
- ChatGPT in-app browser visually reviewed the isolated fixture's Workflow Graph against the HTML prototype: true／false branches rejoin, the three-child parallel group fits without overlap, status labels are readable, and Workflow／DB／session／run selectors, Graph／Tree controls, selected node details, timeline and evidence are visible.
- The fixture has two Workflow definitions and three session storage choices (Agent, Team and Workflow). Direct `factory_kind`／`factory_id` selection loaded the secondary Workflow. The completed run had eight recorded results (six completed and two without explicit boolean outcome); the timeline sorted timestamped parallel outcomes by event time and preserved source order for untimed outcomes. Step IDs mapped evidence; each mapped or unmapped result can expand its raw JSON. Event time／duration are shown when returned.
- A fixture ERROR run deep link displayed the run-level error panel, missing-input／output states and one failed, unmapped `Retired verification gate`. Its raw-result disclosure exposed the returned error, content, timestamp and duration. Workflow／Runs deep links and the Workflow path return preserved the selected Workflow/session/run; Back／Forward restored the exact views. The fixture made no model call and wrote no production record.
- Screenshots of the final fixture Workflow Graph, fixture ERROR Run detail, production Workflow and production Runs were captured through ChatGPT's in-app browser and visually inspected in tool output. The browser has no supported repository file-delivery interface and its security policy prohibits alternate screenshot export; there is no local image file, so README records this limitation without embedding a stale screenshot.
- The current `localhost:3002` browser route contains `fixture-workflow-*` IDs and displays the isolated synthetic fixture; Docker confirms it is the separate `factory-agent-ui-fixture` Next.js dev container with `agent-ui-delivery/src` bind-mounted, not production AgentOS. In production at `localhost:3000`, a prior tab retained a connected badge and loaded Workflow names, but the selected definition and Runs data stayed loading. A newly initialized tab showed disconnected; after deploying the latest image, the reloaded tab showed `NO TOKEN SET`／disconnected. Docker reports AgentOS running with restart count 0 and no healthcheck; a loopback `/health` request from inside AgentOS timed out after 8 seconds. Read-only host requests to `/health` (12 seconds) and authorized `/workflows` (18 seconds), plus `/health` from the UI container (20 seconds), also timed out. Recent AgentOS logs report OTel export failures because `langfuse-web` does not resolve. This is not live Workflow／Runs acceptance.
- Not covered: paused／ambiguous results, stale or missing Run links, Run switching races, other DB/history cases, 375 px／mobile, 125% zoom and full keyboard／focus. Mobile polish remains deferred per user instruction.

## 2026-12-08 側欄分組與 Mode 對比覆驗

- Docker CLI build 通過 patch apply check、Next.js compile、lint/type validation 和 static generation。Image `sha256:448123fbfc3f3ff213d8bbf4bb5db1bbe8ebb8c01585caf596c8c7a0895fc87c` 已部署，container running，Agent UI root HTTP 200。
- ChatGPT in-app browser 重新載入後，側欄顯示 Overview；Workspaces（Chat／Workflows／Runs）；Components & Data（Agents／Tools／Data）；Observe & Operate（Observe／System），共九個入口。URL 保留 `?view=chat&agent=sdlc-ticket-agent`。
- 使用者重新輸入 token 後 AgentOS 顯示 connected；Mode 與 Agent selectors、已遮罩 token、Sessions 記錄同時可見。畫面截圖已在工具輸出顯示和目視確認；瀏覽器安全政策拒絕轉存，故此處無新增 image file。Token 未被保存於文件或截圖。
- 本次為桌面視覺／導覽覆驗；API、資料請求與執行邏輯未改。Mobile polish 延後；375px、125% zoom、完整鍵盤和逐頁舊書籤回歸仍未完成。

## 2026-12-08 桌面視覺續作驗收

- Docker Compose CLI production build 的 patch apply check、Next.js compile、lint/type validation、static generation 全數通過；最終 image `sha256:028f409985273c983520590b777e008505a4494c0139ab626d0f8b9e77b52130` 透過 `docker compose -f docker-compose.yml up -d --wait agent-ui` 部署並顯示 healthy。
- ChatGPT in-app browser 新分頁 viewport 為 1280×720，目視檢視 System、Agents、Workflows、Data、Overview、Observe、Tools、Chat。selected Sidebar hover 的 computed style 是背景 `rgb(42, 61, 78)`、白字及薄荷綠 inset；Chat Sessions 空狀態顯示深底淺字。Workflow 在該桌面寬度可見 workflow list、canvas 與 step details 三欄。
- 新分頁初次未帶 Agent UI token；使用者後續在 Chat 分頁輸入 token，AgentOS 顯示 connected，Sessions 記錄標題 computed color 為 `rgb(223, 231, 240)`、卡片背景為 `rgb(27, 45, 61)`。另一個新分頁未帶 token，專供核對控制項對比：MODE selector 背景 `rgb(27, 45, 61)`／文字 `rgb(223, 231, 240)`；disabled Agent selector 背景相同、文字 `rgb(164, 182, 198)`、opacity `1`。
- selected Sidebar hover computed style 是背景 `rgb(42, 61, 78)`、白字及薄荷綠 inset。截圖已在 ChatGPT 工具輸出擷取並目視檢查。瀏覽器安全政策拒絕截圖轉存並禁止 alternate export，因此沒有新增 repo 圖片，也沒有嵌入 README。375px／mobile、125% zoom、全鍵盤驗收與完整資料狀態回歸仍待後續執行。

## 2026-12-08 桌面 UX 原型落地驗收

- Docker CLI production build 的 Next.js 編譯、lint/type validation、static generation 全數通過；最終 image `sha256:94830cf1338f95ba711006f304849cb14adc315843321ffe347cc5b44a27158c` 以 `docker compose up -d --wait agent-ui` 部署並顯示 healthy。
- ChatGPT in-app browser 載入最終 image，viewport 1309×1253。可見九個工作區單欄導覽、selected 樣式、深色導覽、淺色內容、`Agno Factory / Knowledge, Memory & Learnings` 麵包屑及 AgentOS disconnected 狀態。點到 Chat 工作區後 URL 更新為 `?view=chat`，共用頁框仍存在。
- File System 子頁顯示 AgentOS data & files 標題、資料類型導覽、scope、Agent、directory、search 與三個唯讀動作。重整會重置前端記憶體 token；此輪 AgentOS API 回 401，無法以該畫面作為資料 API 正向驗收，且 disconnected 提示已正確顯示。
- 瀏覽器 screenshot API 已擷取並在工具輸出目視確認。轉存時 URL policy 拒絕 `data:` protocol，並明確禁止以 workaround、間接執行、raw CDP 或其他 browser surface 達成同一匯出；所以沒有 repo screenshot 檔案，README 的圖檔嵌入仍待有支援的 file-delivery path。
- 使用者指出 Chat Sidebar Sessions 白底淡灰字對比不良；最終 image 已編入深色 Session 卡片、selected／hover、刪除控制、skeleton 與空狀態配色。部署後未重整已授權的 ChatGPT browser 分頁，以免遺失目前只在該分頁記憶體中的 token；該色彩修正已通過 production build，但尚未在部署後的 browser 畫面目視覆驗。
- 375 px、125% zoom、全頁 keyboard／focus、深連結歷史與九個 workspace 的各自子頁視覺一致性均未在此桌面 checkpoint 驗收；mobile 調整依使用者指示延期。

## Agent UI UX 改版驗收計畫

2026-12-08｜[能力計畫](agent-ui-capability-plan.md#agent-ui-ux-改版計畫)中的 UX-00～UX-09 均待正式版覆驗。HTML 階段以 Chrome 驗過桌面流程圖、Run 切換、節點證據、原生評測篩選／空狀態、A/B 單側與 Trace 預覽，並以 375 px 驗過流程清單及節點焦點。該次結果適用於[獨立 HTML](agent-ui-ux-prototype.html)與合成資料。下表針對未來實作，既有 Docker／API 證據照原來的日期及版本引用。

| 驗收項 | 操作與通過條件 | 驗收資料 |
| --- | --- | --- |
| **UX-00 共用版面與導覽** | 桌面、375 px、實際 125% 縮放分別進九頁及其主要子頁，確認頁首、按鈕、空／錯誤狀態、選取狀態和詳情位置一致。頁面無整頁橫向溢位，圖或表內的捲動容器可用鍵盤操作。Tab／Shift+Tab、Enter、Escape、關閉抽屜後回焦點均驗。以舊書籤、重整、Back／Forward 和 DB A 慢回應→DB B 快回應驗證導覽和隔離。 | 既有 URL 與隔離 fixture。分別記實際 viewport、zoom 與測試環境。 |
| **UX-01 Overview** | 切 DB 後元件、近期活動與待處理區標明各自的範圍。點最近 Run 開到同一筆，再返回原 DB。使單一來源失敗，確認其他卡資料保留、Retry 只重查該區。空範圍有對應提示。 | 既有部署唯讀及隔離空／錯誤 fixture。 |
| **UX-02 Chat** | 開啟保存的 Agent、Team Session，檢查附件、工具／委派事件與精確 Run 連結。用隔離串流驗送出、失敗保留部分、停止／取消、背景重接、暫停後 Continue、快速切元件及重載。確認每次明確送出最多一個 run，恢復不重送。 | 既有對話唯讀。缺樣本的生命週期用隔離 fixture，獲授權才覆驗真實執行。 |
| **UX-03 Workflows** | 在 Software Delivery 看完整 true／false 分支及兩組並行節點，再切 Continuous Improvement。選巢狀結果時圖、清單與時間軸的節點身分一致。各驗已完成、失敗、暫停、無對應和歧義。用重名、歷史版本不符、缺時間、未知型別與重試 fixture 驗對應降級。手機可讀並行分支並開啟節點證據。Launcher 開啟或重整只呈現輸入預覽與正確 Run。 | 既有 3/22、6/6 saved-run 證據作回歸參照。其餘使用隔離 fixture。 |
| **UX-04 Agents／Teams** | 搜尋、切換 Agent／Team，核對角色、runtime／Factory 差異、Tools／Skills、Team 成員和 Workflow 引用。從成員返回同一 Team 和先前清單。模擬某一來源超時，確認另一來源可用，舊單筆內容不殘留。 | 已註冊元件唯讀與局部失敗 fixture。 |
| **UX-05 Runs** | Agent、Team、Workflow 三類皆驗列表、分頁、精確 Run URL、日期／狀態篩選和詳細內容。對 Team-typed Session 的 Workflow Run 驗合併去重、DB 隔離與正確載入。另測 URL 指定的 Session 不在當頁、Run 不存在、跨頁及無 compaction。由 Run 到 Workflow／Trace 後返回原 Session／Run。 | 既有紀錄唯讀及隔離 deep-link、失敗／Trace／compaction fixture。 |
| **UX-06 Tools** | 分別查 Tools／Skills／Models。核對工具 schema、有多個元件的 Skill 反查、模型使用元件及同名工具的來源。缺 schema、缺模型欄位或載入部分來源時仍能辨識涵蓋範圍。 | 既有目錄及缺漏 fixture。 |
| **UX-07 Data** | 四個子頁各驗範圍、分頁、空／錯誤、詳情和長內容。在 File System 先選 scope，確認搜尋／排序符合契約，開檔前無 content request，換 scope 後前一筆內容清除。Knowledge、FileSystem 成功空與未配置有不同提示。 | 真實 factory-09 未配置、Memory／Learnings 空清單。非空 Knowledge／FileSystem 用隔離 fixture，尚待配置後覆驗。 |
| **UX-08 Observe** | Traces 由精確 Run／Session 找 trace，展開父子 span，缺關聯有明確提示。Metrics 對照成功、0 runs、缺 token 與部分來源失敗。內建 Evals 驗零筆、類型篩選無結果、非空詳情與缺欄位。A/B 預設可回到選定兩筆 run，以持平、退步、單側、缺分數、無有效配對、分數類型不符及截斷資料驗篩選、配對平均、案例詳情和證據連結。 | 原生 Evals 真實為 200／0。既有 Langfuse deterministic 與 Testing A/B 做正向唯讀回歸，Testing 真實樣本兩側同分。其他分數變化與缺資料用隔離 fixture。 |
| **UX-09 System** | 拿部署、Factory、DB、模型、Integrations、Approvals、Schedules、Queue、Registry、Components／Service Accounts 各區逐一對照資料來源。驗單區 Retry、空清單、200 health 與內容能力的區別。模擬多頁 Queue，驗允許欄位及混合狀態。開啟排程才讀歷史。頁面上沒有超出目前能力的操作或敏感欄位。 | 既有唯讀檢查與隔離管理 fixtures。最新 Queue 實際為一筆 completed job。Approvals／Schedules 的正向紀錄另待資料。 |

每個切片驗完後補記日期、UI image／source revision、AgentOS 版本、viewport、資料來源（隔離或真實唯讀）、步驟、預期與實際、對應 HTTP 路徑／狀態，以及畫面或其他可重查證據。使用合成 ID 及去識別化資料。需憑證、真實寫入或模型呼叫的情境依既有權限處理，未驗項維持待驗。配套見[改版資料契約](agentos-api-contract.md#agent-ui-ux-改版資料契約)。

### 2026-12-10 Observe Metrics 與 Traces 新 UX 驗收規格

> 狀態：工作台已實作。已執行的桌機、窄版及正式唯讀結果見[本輪驗收紀錄](#2026-12-11observe-工作台與窄版驗收)。

本表保留 2026-12-10 定案之 [Metrics 與 Traces 互動原型](agent-ui-ux-prototype.html) 與[能力計畫 UX-08A～08D](agent-ui-capability-plan.md#2026-12-10-observe-metrics-與-traces-ux-精進規格)的驗收條件。畫面與實測值以實際 Agent UI 的驗收紀錄為準。

| 驗收編號 | 範圍與操作步驟 | 必須通過的客觀條件 | 資料來源 |
| --- | --- | --- | --- |
| **OBS-V01 共用頁框零跳動** | 於 1440×1080 與 1030×750 依序切換 `Traces` → `Metrics` → `Evaluations`，並深捲後切回或按瀏覽器返回。 | 三分頁主頁首、DB 選取器、分頁列 `y` 起點與內容區寬度誤差為 `0 px`；正式畫面不含原型「範例情境」選單。 | 隔離 fixture + 正式唯讀 |
| **OBS-V02 Traces 雙模式與截斷** | 載入含長標題、多層巢狀 Span 與錯誤節點的 Trace；檢視預設兩欄，再點擊 `專注檢視` 切換並還原。 | 預設清單列長標題以 `...` 省略，右側狀態 badge 與耗時不被截斷；預設詳情採上瀑布圖／下 Input·Output 並排，`專注檢視` 隱藏左側清單改為左右雙欄（無三欄擠壓）。 | 隔離 fixture |
| **OBS-V03 Waterfall、根因定位與鍵盤** | 點 `定位錯誤 Span →`、切換 `瀑布圖`／`階層樹`、收合父節點、開關 `只看錯誤`、用 `↑`／`↓` 鍵切換 Span、切 `輸入/輸出`／`Metadata`／`Raw JSON`。 | 錯誤 Span 立即高亮且錯誤訊息排在 Input／Output 之前；`null` 欄位明示 `Not returned`；葉節點耗時分布僅計無子節點者（總和不因父子重複加總爆表）；缺時間戳時無 `NaN%` 破圖；輸入框聚焦時不攔截方向鍵。 | 隔離 fixture |
| **OBS-V04 Traces 精確關聯與局部錯誤** | 分別測試：(a) 僅 `trace_session_id` 命中 2 筆 Trace；(b) 精確 `trace_run_id` 0 筆；(c) 無 `run_id` 之 Trace；(d) `/trace_session_stats` 503 並點該區 `重試`；(e) 正式部署 200／0 筆。 | (a) 顯示「此 Session 相關 Traces」橫幅且**不自動開啟第一筆**；(b) 明示查無該 Run 原生 Trace、不猜配；(c) 顯示 `未關聯 Run`；(d) 清單仍可操作，點重試只重查 `/trace_session_stats`；(e) 呈現成功空狀態且與 Langfuse 區隔。 | (a)-(d) 隔離 fixture；(e) 正式唯讀 |
| **OBS-V05 Metrics 4 KPI 與邊界數值** | 分別載入：(a) 正常 7 日；(b) 零執行單日（0 runs、明確 0 token）；(c) 任一日缺 `total_tokens`；(d) `total_runs > 0` 且 `success_rate = 0`。 | (a) 4 卡完整且無第二組重複營運大卡；(b) Runs=`0`、Tokens=`0`（非缺值）、成功率與推算失敗率皆=`N/A`；(c) Token 卡顯示 `Incomplete` 且**無部分加總**，逐日明細標示缺欄日；(d) 失敗率=`100.0%`；所有情境常駐「成本：API 未提供（不估算）」。 | 隔離 fixture + 正式唯讀 |
| **OBS-V06 Metrics 圖表、Latency/TTFT 與獨立重試** | 切換主圖 `執行量`／`Tokens`／`延遲趨勢`，點選不同日期列並展開底部逐日明細表；檢視 Latency/TTFT；模擬 `/os/metrics/latency` 504 與 `/os/metrics/users` 503，分別點擊單一端點 `重試`。 | 圖表與當日摘要條同步；Latency 呈現 Avg／P50／P95／Max 與 Avg TTFT／P95 TTFT／Model Call；`users` 503 以非阻斷警告列呈現且無個別使用者明細；點擊 `latency` 重試**僅送出 `/os/metrics/latency` 請求**，其他 5 端點不重載且畫面不清除。 | 隔離 fixture（含網路請求驗證）+ 正式唯讀 |
| **OBS-V07 窄版 375 px 與 125% 縮放** | 於 375×844 與桌面 125% 縮放開啟 Traces、Metrics、Evaluations 並操作篩選、圖表與 Span 詳情。 | `document.documentElement.scrollWidth <= window.innerWidth`（375 px 無整頁橫向溢位），表格與瀑布圖於各自容器內捲動，所有按鈕與輸入框可完整點擊與聚焦。 | 隔離 fixture |

## 近期實際驗收

### 2026-12-08 ChatGPT in-app browser FileSystem acceptance

- Production image `sha256:470f78957923a72bc18c152857bae385e5cb565eb0e31d04d803f4e8ad3edf7b` loaded in a fresh ChatGPT in-app browser tab. After entering the local token in the masked field, Data → File System displayed explicit Agent／namespace scope selection and the entries, files, search, and pagination controls.
- The Agent list loaded from AgentOS config. Selecting Testing Agent `factory-09` and choosing Browse entries rendered “No FileSystem was found for this scope. This Agent or namespace may not have a filesystem configured.” The UI did not present the 404 as a successful empty list.
- Authenticated read-only GETs for `/filesystem/entries`, `/filesystem/files`, `/filesystem/search`, and `/filesystem/content` used valid scoped parameters and each returned 404, `This agent does not have a filesystem`. The UI's prior `sort_by=path` parameter returned 422; it was corrected to supported values (`type` for entries and `updated_at` for files) before this build. No file content was returned or recorded; search and content could not be positively exercised without a configured FileSystem fixture.
- The current FileSystem screen was captured and visually inspected in the browser tool output. As with the Queue screenshot, the browser URL security policy rejected the attempted `data:` URL export; there is no repository image file yet. No export-policy workaround was attempted.
- Verification was read-only. No filesystem, namespace, test file, or AgentOS record was created or changed. The unscoped `/filesystem/files` empty response is not treated as evidence of a configured empty filesystem.

### 2026-12-08 ChatGPT in-app browser Queue acceptance

- The production Agent UI image `sha256:470f78957923a72bc18c152857bae385e5cb565eb0e31d04d803f4e8ad3edf7b` loaded in the ChatGPT in-app browser. After entering the local AgentOS token into the masked field, System showed AgentOS health OK／Agno 3.2.1, 26 Agents／3 Teams／2 Workflows, Factory revision, and one configured session DB.
- System's Queue status probe used `GET /queue/stats` and returned HTTP 200. The Durable Queue panel loaded stats with one `completed` count and `GET /queue/jobs` page 1／1 with one completed Agent run. It displayed only the approved job summary fields; payload and error were not displayed. The management status checks for Approvals, Schedules, Components, Queue, Service Accounts, and Registry all returned HTTP 200. Langfuse, Gateway, and Backstage health probes also returned HTTP 200.
- The browser screen was captured and visually inspected in the tool output. The browser URL policy rejected the attempted `data:` URL export, so this evidence has no repository image file yet; the current README screenshot request remains open pending a supported export method. No attempt was made to bypass the URL policy.
- Checks were read-only. No job or management record was created or modified; no Queue payload, error, full job ID, user ID, or session ID was retained. Only page 1／1 and the single completed job were available, so multipage and mixed-status rendering remain unverified.

### 2026-12-07 F04 Team detail sweep

- The authenticated production Agent UI loaded all three registered Team details in the ChatGPT in-app browser. Governance showed its two Factory/runtime members and Continuous Improvement reference; Knowledge showed four members and Software Delivery; Observability showed four members and Continuous Improvement.
- Each page displayed Factory instructions, AgentOS model and delegate tool, member descriptions/runtime IDs, and its Workflow reference. The three Team runtime modes are all `coordinate`; there is no other mode in this deployment to inspect. Existing browser evidence covers member navigation back to the originating Team and actual Observability Team delegation.
- This was read-only UI acceptance; no Team run, model call, or configuration write was performed.

### 2026-12-07 ChatGPT in-app browser lifecycle and System verification

- Docker Compose was started with `up -d --wait --no-build`; health wait completed. Agent UI same-origin health proxy and host `/health` returned HTTP 200 after AgentOS startup. The first browser page load raced AgentOS readiness and showed 502; a refresh recovered without a source change.
- After entering the local `.env` key into the masked Agent UI field, Overview showed health OK／Agno 3.2.1. System showed 26 Agents, 3 Teams, 2 Workflows, and Registry 69 records across 7 pages. Authenticated `/approvals`, `/schedules`, `/components`, `/service-accounts`, and `/queue/stats` checks returned HTTP 200; Approvals and Schedules showed successful empty lists, Queue showed no recorded jobs. Langfuse, Gateway, and Backstage health probes returned HTTP 200. No management data was created or changed.
- Team Stop was exercised through Chat on Observability Team: clicking Stop during the stream displayed `Run cancelled`; the Runs deep link loaded the saved Team parent as `CANCELLED` with 2 messages／4 events. Reloading the same exact deep link restored that CANCELLED detail.
- Agent background reconnect was exercised with the “Allow reconnect after a connection drop” option enabled. After RunStarted established the run/session URL, reloading the Chat tab interrupted the stream; Chat restored the saved user message and exact run link, displayed `Resume stream`, then caught up after Resume was clicked. The saved Run was `COMPLETED`, with 7 messages／2 tool calls／13 events. The Agent response included two local read-only tool calls; this acceptance verifies UI stream recovery and saved-run reload, not tool-free model behavior.
- A synthetic 87-byte `text/plain` file was attached in Chat and submitted. The UI displayed its filename in the user message and Run input; after leaving Chat and reselecting the saved Agent Session, the filename/MIME attachment chip was restored. AgentOS accepted the multipart request. The model did not echo file content and invoked two local read-only tools, so this verifies upload transport and saved-session UI metadata only, not model byte ingestion or correct content understanding. The local fixture was removed after the check.
- The deployed patch now retains string `input_media.files[].content` up to 4 MiB and renders a generic file download link. After a full browser reload, the saved synthetic attachment rendered as a `text/plain` download link without re-uploading; the URL used inline content. Container image `sha256:54b9689588f348ab1cc97a4d6091aba091fb61b37cfbff4bd994a54ee949f56a` is running and the UI health endpoint returned HTTP 200. AgentOS `GET /sessions/{session_id}/media/{storage_key}` returned HTTP 503 because this deployment has no media storage configured; this acceptance does not cover rich-media playback or model byte ingestion.
- Current desktop navigation was checked in the browser and contains nine destinations: Overview, Chat, Workflows, Agents, Runs, Tools, Data, Observe, and System. A current sidebar crop was captured for review. Browser URL policy rejected exporting that image through the available `data:` URL path, so no current screenshot file was added; the README labels its checked-in captures as historical and retains the live nine-item navigation list.
- A GET-only authenticated census enumerated 13 Agent sessions／19 Agent runs, 17 Team sessions／31 Team runs, and 32 Workflow sessions／74 Workflow runs (including Workflow runs stored under Team sessions). Status totals were Agent 1 CANCELLED／18 COMPLETED, Team 6／25, Workflow 6／68; no PAUSED／PENDING／RUNNING runs were available. The script printed only aggregate counts and retained no identifiers or bodies.
- No session/run IDs, key, prompt, or model output were retained. PAUSED Continue, Workflow background resume, image/video/audio playback, model attachment ingestion, positive management/data fixtures, full GET parameter boundary coverage, true TCP-abort/request-log isolation, 125% zoom and complete keyboard coverage remain open. The in-app browser screenshot was reviewed in tool output but could not be exported to a repository image file through a supported API.

### 2026-12-07 F13 model-backed Testing A/B and trace detail acceptance

- With the user-approved four model requests, the local `agno-factory-testing` dataset ran A and B once each on its two `development` items. No holdout data was seeded, read, or executed. Each run detail returned HTTP 200 with 2 completed items, 2 actual outputs, 2 `finding_correct` scores (both 1.0), 2 Langfuse trace links, and 2 AgentOS run/session links. The authenticated list returned 2 datasets／4 runs with `truncated=false`.
- Fixed the Langfuse v3 observation lookup in `app.py`: the old v2 `/observations` SDK route failed and was silently treated as missing data. The supported v3 `trace.get(...).observations` response now supplies the matching item output and Agno identifiers. Restarting the bind-mounted AgentOS applied the change; health remained HTTP 200.
- In the ChatGPT in-app browser, selected the Testing dataset A/B pair. The UI showed 2 matched／0 one-sided cases, `finding_correct` means 1.000／1.000 and Δ 0.000; expanding an actual-output disclosure showed the completed result and its Agno run/session association. Both cases expose trace and AgentOS run links. Native AgentOS Evals remains a successful empty result.
- The result is a functional mapping/trace acceptance, not evidence that either skill variant is better: only two development cases and one run per variant were used. No IDs, raw prompts/outputs, or token were saved.

### 2026-12-07 F13 deterministic A/B and latest UI provenance acceptance

- Local Langfuse contains the `agno-factory-review-gate` dataset with two actual experiment runs, each containing two cases. The authorized AgentOS list returned HTTP 200 with `dataset_count=1`, `returned_count=2`, and `truncated=false`. Each detail GET returned HTTP 200 with 2 items, 4 score records and 2 trace links; aggregate totals are 4 cases／8 scores／4 links.
- On the deployed production UI, the masked token was visible and the comparator showed the selected A/B runs, 2 matched／0 one-sided cases, `gate_violation` means 0.000／0.000 (Δ 0.000), and `outcome_correct` means 1.000／1.000 (Δ 0.000). Both cases showed expected and actual output, score comments and links to their Langfuse traces.
- The current image `sha256:eace7623811bd9d1287693f7714a483b42106cf8435432e70e51cc8b2a75d7c6` also displays `Configured model`; nested provenance fields report their counts and expand to JSON. The browser expanded and inspected runtime versions, model parameters, scenario revision and Langfuse image IDs.
- These runs directly invoke the deterministic local gate. They create Langfuse traces and scores but make no model call and have no Agno run ID; this deterministic result is separate from the model-backed Testing pair above. The container-side API check used the environment token without printing or storing it.

### 2026-12-07 F13 Langfuse A/B API and deployment

- Docker production build completed Next compile, lint, TypeScript validation, and static generation; `factory-agent-ui` runs image `sha256:172ae5bdf73e272a6f6b3c2a77d89da41205edba05366c3313c5e90dce094bf2` and the container UI HTTP probe returned 200. The built source includes `ExperimentComparePanel` and no longer contains the static “no verified dataset” placeholder.
- AgentOS was restarted. The two local experiment GET routes appear in OpenAPI 3.1.0 (117 paths／149 operations／196 schemas). Runtime GET without Authorization returned 401. Authorized `GET /factory/experiments/runs` returned 200 with `dataset_count=0`, `returned_count=0`, and `truncated=false`; the same-origin Agent UI proxy returned 200 with the same counts. No row IDs or content were printed.
- Langfuse v3.227.1 returned 0 datasets and 17,373 traces; `/api/public/experiments` returned 404 because Experiments API is only available in v4 write mode. No dataset, score, evaluation, trace, or model run was created.
- After the user entered the token, the browser showed a masked token field. Native Evals displayed the successful empty state; the A/B panel displayed `No Agno POC dataset runs were returned by Langfuse` and 0 datasets／0 matching runs. A manual Refresh completed and returned the same empty state. This confirms authorized browser rendering but provides no non-empty paired cases. Automatic review had rejected the earlier proposal to stage the token in a publicly served temporary UI file; no such file was created. No token or screenshot was saved.

### 2026-12-07 Workflow saved-result nested step mapping

- The production patch recursively reads `steps` nested in saved Workflow `step_results`; the Graph mapper, selected-node detail, and outcome summary now use the flattened result set. `WorkflowStepResult` types the optional child array. Unique-name matching and the ambiguous-result guard remain in place.
- After the Docker production build and deployment, the ChatGPT in-app browser reloaded an existing Software Delivery saved-run deep link. AgentOS returned 3 saved results (2 roots and a nested child); the Graph summary showed 3/22 nodes mapped, 3 completed, 0 errors／paused／ambiguous, and 19 without a matching result. This proves the nested child maps on this saved run; it does not prove other branches, same-name steps, or historical revision matching.
- A read-only census recorded aggregate counts only: 62 sessions, 24 Workflow-related sessions, 39 run/detail GET pairs all HTTP 200, 24 runs with nonempty `step_results`, and 52 results with no duplicate result names. Run statuses were 35 `COMPLETED`／4 `CANCELLED`. The UI image `sha256:a532dea3e52f61c4faee946dc4abe198ebc264ecb76c3eeb54687022ad95661a` passed production build and deployed with health HTTP 200. No identifiers, result bodies, prompts, or new runs were retained.

## Agno 3.2.1 AgentOS API verification

### 2026-12-06 ChatGPT browser auth handoff and deployed management UI checkpoint

- Docker inspect confirmed `factory-agent-ui` is running image `sha256:f1da34ea4ca9a21d6e337c3f862fdb059cda61902ea6d548a8c83ad17d63ed70`; `factory-agentos` is running `cletus/agno-agentos:3.2.1` (image ID `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`).
- In the ChatGPT in-app browser, the Agent UI Overview showed AgentOS health `OK` and version `3.2.1`. Factory revision, Sessions, pending work sources, and registered components were unauthorized (HTTP 401); the AUTH TOKEN field was empty. This browser observation does not verify the newly deployed System management lists.
- Browser URL policy rejected `file://` access to the local `.env`. No token was read through the browser, printed, or submitted. A manual authentication takeover was requested so the user can enter `OS_SECURITY_KEY` in the local Agent UI and save it. Continue UI verification only after the user returns control.
- The Docker production build and authorized same-origin proxy GET evidence for `/approvals`, `/schedules`, `/components`, `/service-accounts`, and `/queue/stats` are recorded in the management-list section above. All paginated management lists were empty and Queue stats contained no counts; positive-record behavior remains unverified.

### 2026-12-06 AgentOS DB/queue enablement and management-list deployment

- Runtime inspection confirmed that the 3.2.1 routes returned 503 because the top-level `AgentOS` instance lacked its existing `PostgresDb`; queue also required `QueueConfig(durable=True)`. `pocs/agno/app.py` now passes `db=db` and enables the durable queue on that same DB. Scheduler background execution remains disabled. AgentOS was restarted; health returned HTTP 200.
- After the change, authenticated GETs returned HTTP 200 for `/approvals`, `/schedules`, `/components`, `/service-accounts`, and `/queue/stats`. The four paginated lists currently have `data: []`; queue stats have an empty counts object. `/queue` is not a route and returns 404; Agent UI now probes `/queue/stats`.
- Production Agent UI build passed Next compile, lint／TypeScript, and static generation. Image `sha256:f1da34ea4ca9a21d6e337c3f862fdb059cda61902ea6d548a8c83ad17d63ed70` is running. From the AgentOS container, requests through the new UI same-origin proxy returned 200 for health, config, approvals, schedules, components, service accounts, and queue stats.
- System Explorer now renders paginated, read-only approval and schedule summaries, loads up to 10 schedule runs on demand, and shows Queue aggregate counts. The client projects safe metadata only; it does not render approval context/requirements/tool args or schedule payload and run input/output. No approval resolution, schedule mutation/trigger, queue requeue, or model run was submitted.
- Browser UI verification remains pending: the current ChatGPT in-app browser's authorized `/config` request still returns 401 because its tab has no token. Positive approval/schedule/history/queue records are also absent. Knowledge is not configured: `/knowledge/config` returns 503 without a DB selector and 404 for the only session DB.

### 2026-12-06 cancellation SSE handling deployment; browser recheck pending

- Source inspection confirms create／continue／resume handlers recognize `RunCancelled` and `TeamRunCancelled` as cancellation events, clear paused/recoverable state and the saved stream cursor, and do not call the generic streaming-message error updater. This avoids presenting cancellation as `Oops! Something went wrong while streaming`; it is client-side handling and does not change AgentOS schemas.
- Docker CLI `docker inspect` confirms the currently running `factory-agent-ui` container uses image `sha256:b7783f3b7ff9ee036f5839984502089771a6c24eb65ed58d9063207886859ede`.
- The ChatGPT in-app browser has not saved an Agent UI token in its current tab: authorized `/config` returned HTTP 401. A previous Team Stop did leave the Team parent saved as `CANCELLED`, but the older UI rendered a generic stream error. Therefore this deployment has not yet passed a latest-image Team Stop browser recheck; no claim is made that the generic error is gone in live use. Recheck after the user enters the token in the browser.

### 2026-12-06 container-internal AgentOS availability recheck

- From inside `factory-agentos`, authenticated read-only GETs to `/config`, `/agents`, `/teams`, `/workflows`, `/sessions`, `/memories`, `/learnings`, `/eval-runs`, `/traces`, and `/registry` returned HTTP 200. The `data` arrays for Memories, Learnings, Eval runs, and native Traces each contained 0 records. This is an observed empty state, not evidence of populated-detail behavior.
- `/knowledge/config` without a DB selector returned 503; with the one configured session DB it returned 404. `/approvals`, `/schedules`, `/components`, `/queue`, and `/service-accounts` each returned 503. These statuses are not empty collections and remain service/configuration blockers for those capabilities.
- From inside `factory-agent-ui`, `/` and `/api/agentos/health` both returned HTTP 200. The environment key was used only for authorized GETs; no key or record body was printed or retained.

### 2026-12-06 System management route status

- Authenticated read-only same-origin GETs returned HTTP 503 for `/approvals`, `/schedules`, `/components`, `/queue`, and `/service-accounts`. These routes are unavailable in the current AgentOS deployment; this is not evidence of empty collections.
- `GET /registry?limit=100` returned HTTP 200 with 69 records. Only response status and aggregate count were retained; registry records and IDs were not copied into the report. A later ChatGPT browser check authenticated the System page and showed 69 records over 7 pages; see the browser evidence below.

### 2026-12-06 Workflow Session type reconciliation and Runs union

- Read-only Postgres aggregate found 42 distinct session IDs in saved Workflow runs. Their `agno_sessions` rows split into 32 `session_type=workflow` and 10 `session_type=team`; none of the Workflow run sessions lacked a session row. AgentOS `GET /sessions?type=workflow` filters by the row's `session_type`, so it correctly returns only the 32 Workflow-typed rows even though Team-typed rows can contain Workflow runs.
- With `software-delivery` selected, authenticated AgentOS `GET /sessions?type=workflow&component_id=software-delivery` returned 16 sessions. The Team Sessions list contained six additional rows whose `workflow_id` matches `software-delivery`; all six exact-session `GET /sessions/{id}/runs?type=workflow` calls returned the matching Workflow run. Agent sessions had no matching row in this sample.
- Runs Explorer now unions the matching Agent/Team session rows with the filtered Workflow rows, deduplicates by session ID, sorts and paginates the combined set, and labels the stored session type. The same-origin proxy returned 16 native plus 6 cross-type sessions (22 unique); an unauthenticated request returned 401. IDs and run contents were used only in memory and were not retained.
- The 37-file patch applied cleanly to the locked base. Docker production build passed Next compilation, lint/type validation, and static generation. Image `sha256:feb9173d5f89773f1b65db27ba35e99f95b2da43dda9486d26dbfaead3ba2bdc` was deployed by replacing only `agent-ui`.

### 2026-12-06 PAY-482 Workflow API acceptance

- The work-item middleware already validated `x-agno-work-id` and `x-agno-scenario-id`, but `native_workflows.request_data` read only the Workflow input. The Evidence Gate therefore saw `UNKNOWN` work context on the first run. `request_data` now merges the validated context, with header IDs authoritative, and maps `scenario_id` to the executor's `scenario` field. After restarting AgentOS, the same `PAY-482 ready` scenario passed the Evidence Gate and reached Agent/Team steps.
- A subsequent explicit-session ready request returned HTTP 200 and completed 3,765 SSE frames: 16 StepStarted/StepCompleted, 15 Agent RunCompleted, and 1 Team RunCompleted, with no RunError. A read-only `GET /sessions/{session_id}/runs?type=workflow` for that exact session returned the matching parent run as `COMPLETED`; its `step_results` array has two root nodes, while Readiness contains the nested path. Session and run IDs, input prompts, and model output were not written to this report.
- The isolated candidate artifact records baseline `EXPECTED_FAIL`, candidate `PASS`, exit code 0, one changed file, and two candidate files. [Candidate evidence](../swarm-output/workspaces/pay-482/677c3b120e8a4afd94f8ab6178fee356/candidate-evidence.json) remains in the local Git-ignored workspace. The Workflow gate reported `UNKNOWN：等待人工審核`; no human approval, commit, release, or deployment was performed.
- At the initial acceptance check, the exact-session Runs GET found the parent, but the unfiltered `GET /sessions?type=workflow&limit=100` returned 32 sessions and a newest listed timestamp of `2026-12-06T03:52:39Z`; that parent was absent from the list. The component-filtered list returned 16 Software Delivery sessions. The later type reconciliation above identified why Workflow runs can live under Team-typed session rows, and the deployed UI now unions those rows. The identity of that specific historical parent remains uncorrelated because its ID was not retained. A separate `PAY-482 stale` short path with explicit session ID returned HTTP 200, 9 SSE frames, and a matching saved COMPLETED parent with two results.
- A read-only authenticated same-origin Sessions census returned 8 Agent, 13 Team, and 32 Workflow session rows; each type-filtered response contained only its requested type. This confirms the API's session-type filter behavior; it does not count run types stored in each session. The later database reconciliation found 10 Workflow run sessions with `session_type=team`, and the UI union is verified by the 16+6 aggregate above. No session or run IDs were retained.
- The bullets above are direct authenticated AgentOS checks; the following is separate ChatGPT in-app browser evidence.

### 2026-12-06 ChatGPT in-app browser: Runs and launcher

- Entered the `.env` AgentOS key in the local Agent UI. After reloading the same browser tab, the token remained masked and authorized data loaded again; source stores it in `sessionStorage`, not persistent `localStorage`.
- With Software Delivery selected, Runs showed 22 sessions over 5 pages. A row whose stored type is `team` was labeled as containing Workflow runs. Selecting it showed 6 Workflow runs; the selected completed run detail showed its run ID, status, and 15 events. AgentOS returned no saved step results for this run, and the UI stated that explicitly.
- Reloaded the exact `view=runs`, `session_id`, and `run_id` URL. The session list, selected session, six-run list, and matching Run detail restored after the page reload.
- In the Workflow launcher, selected PAY-482 and `ready`; the preview included the entered message, work item acceptance criteria, and scenario recommendation/context. `Run once` became enabled. It was not clicked, so this browser pass did not create a run or send a model request.
- No run/session IDs, message text, model output, or token were saved here. Browser acceptance for live cancel, PAUSED continue, and background resume remains open.

### 2026-12-06 ChatGPT browser Workflow create/cancel and parent identity

- From the PAY-482 `ready` launcher after reviewing the complete message preview, one explicit Run once action started a Workflow. The browser's `Cancel this run` control stopped the streaming parent. A read-only AgentOS Sessions/Runs GET confirmed the saved parent status was `CANCELLED`; no approve, publish, or deploy action was taken.
- The first live stream revealed that nested Agent/Team events could overwrite the Workflow parent run ID and status in the UI. The browser then showed a child ID and a 404 for that unsaved child. `WorkflowRunLauncher` now accepts root identity/status only from authoritative Workflow API responses or exact Workflow lifecycle events; nested events remain visible in the recent event list but cannot replace the root identity or status.
- Docker production build passed clean patch apply, Next compilation, lint/type validation, and static generation. Image `sha256:0c02584dab7f0794cea05db60ad98592c14049fb9d1497abe87843b0426932b6` is running after replacing only Agent UI. AgentOS was not restarted.
- After deployment, reloading the original session/run deep link in the ChatGPT in-app browser selected the correct Team-typed session, showed its Workflow run list and selected `CANCELLED` parent details (58 events), with no 404. No run/session IDs, prompt text, model output, or token were retained.
- This verifies Workflow create, streaming cancel, saved parent status, and exact parent deep-link reload. PAUSED continue, UI background resume/reconnect, and Chat Agent/Team lifecycle controls remain open.

### 2026-12-06 ChatGPT browser Agent/Team Chat and saved history

- On the DB-backed SDLC Ticket Agent, one short read-only-intent Chat message returned the expected one-line response. The run link appeared, and Chat preserved the user/assistant pair in its saved Session. After selecting the saved Session and reloading the browser, both messages were restored.
- The first reload attempt exposed the Chat query canonicalizer removing `db_id`, which kept the Session list in the “Select a session database” state. The Chat route allowlist now retains `db_id`, and the Agent/Team selector writes the selected component's `db_id` when changing components. On the deployed build, the Chat URL retained the selected database; the saved Agent Session became available and loaded after selection.
- A request to Observability Team asked each member for a brief public-role summary and explicitly prohibited external services, file changes, and business-data writes. Team Chat streamed to completion and emitted four `DELEGATE_TASK_TO_MEMBER` tool calls. The Team session's Runs view showed the saved parent as `COMPLETED`, with 8 messages, 4 tool calls, and 35 events. Team deep link retained type, component, session, run, and database filters.
- Docker production build passed patch apply, Next compilation, lint/type validation, and static generation. Image `sha256:de29c3ace4b5657301dee94891dd9bce65a3b7ec59647bcac24a7d23d37b610c` is deployed and running after replacing only Agent UI. No test suite was added or run. No IDs, prompt text, model output, or token were retained.
- At that checkpoint, UI Stop/cancel, actual interrupted-stream Resume after reload, live attachment/media submission, and Team background reconnect remained open. Agent Stop was verified in the subsequent acceptance below.

### 2026-12-06 ChatGPT browser Agent Stop and saved CANCELLED detail

- A short Agent Chat run was submitted through the deployed UI and stopped while streaming. The stream ended, Chat showed `Run cancelled`, and its View run link opened the exact session/run detail in Runs.
- Runs showed the saved Agent status `CANCELLED`. Reloading that exact Runs URL restored the selected session and run detail, preserved the `db_id` filter, and still showed `CANCELLED`. No IDs, prompt text, model output, or token were retained.
- The earlier Stop attempt on the previous image showed `Failed to fetch`; it was not counted as a pass. The successful rerun followed the Chat SSE root-identity guard: create/continue/resume handlers accept Agent `RunStarted` or Team `TeamRunStarted` as root identity and do not replace it with a different nested member run ID.
- Docker production build passed patch apply, Next compilation, lint/type validation, and static generation. Image `sha256:81ea3eab17584f99941e036b91c0f047342c9ab66cbfce530f1b107725bbefc4` is running; `/api/agentos/health` returned HTTP 200. No AgentOS API schema changed.
- This verifies Agent cancellation and saved detail reload only. Team Stop, browser disconnect/reconnect, paused-run Continue, and attachment-bearing saved-session restore remain open.

## Agno 3.2.1 UI verification

### 2026-12-06 精確 Run 深連結部署與 Browser 狀態

- Runs Explorer now fetches a run by its exact `run_id` when a URL-selected `session_id` is absent from the completed Sessions response (or that response errors). It validates the returned run ID and, when AgentOS provides them, the session and component IDs. The UI explicitly scopes this state to that run and says session metadata and other runs are unavailable. `SessionRunRecord.session_id` is optional in the UI type.
- Docker production build completed patch apply, Next production compile, lint/type validation, and static generation. Image `sha256:2e09fa231c2edfabb4d63e43ce836499222e5033c72c038077095c94fb595c70` was deployed by replacing only `agent-ui`. Docker CLI showed the Agent UI and AgentOS containers running; Compose health checks for the databases and supporting services were healthy.
- In the ChatGPT in-app browser, System & integrations showed AgentOS health `OK`, Agno `3.2.1`, and HTTP 200 health for Langfuse, Gateway, and Backstage. Protected AgentOS reads returned 401 without a UI token. The Auth Token field and Save control were located; an ephemeral localhost bridge was not reachable from the browser runtime, so no token was entered. No credential was printed or recorded.
- The exact-run fallback is deployed but has not yet been visually verified with an authenticated deep link. Session list/index reconciliation, launcher submission, run-ID reload, and authenticated cancel/pause/continue UI states remain open. This checkpoint did not submit a run or any write operation.

### 2026-12-06 ChatGPT in-app browser recheck after deployment

- The ChatGPT in-app browser loaded `http://localhost:3000/?view=system` from the newly deployed image. The System page showed AgentOS health `OK`, Agno `3.2.1`, and HTTP 200 health for Langfuse, Gateway, and Backstage.
- No AgentOS token was entered into the browser. Protected reads therefore showed HTTP 401; opening the sidebar auth status revealed the token field and Save control. The browser check verifies local UI loading and unauthenticated error states only, not the authenticated Workflow Sessions list or its merged 22-row rendering.
- Authenticated route behavior was checked separately through the same-origin proxy with the `.env` key in the request header; the key was not printed or recorded. No write request or model run was submitted during this recheck.

### 2026-12-05 Agent/Team background run controls

- The Chat composer now offers an opt-in background mode for Agent and Team create-run and paused-run Continue requests. It sends the declared `background` field and defaults to `false`. Resume continues to use the exact run/session URL and tab-scoped event cursor.
- Live OpenAPI confirms `background` on both create-run request schemas and both Continue schemas. Installed AgentOS 3.2.1 route source requires a database on the selected component and exposes streaming reconnect through `/resume`; detached execution may not survive an AgentOS process restart unless durable queueing is configured.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:5b059fe09a91f824f7ab5ffaaa3e0060f50125afe069cd8df7571e6687a700d1` is deployed. Agent UI `/` and `/api/agentos/health` returned HTTP 200; unauthenticated `/api/agentos/config` returned 401. A read-only authenticated same-origin `GET /api/agentos/agents` using the user-authorized `.env` key returned HTTP 200 with 26 agents. The token was not printed or saved.
- One short background Agent run was submitted to the DB-backed `sdlc-ticket-agent`. After its first indexed `RunStarted` event supplied the run/session context, the SSE connection was closed and `/resume` was called for that same run. Create and resume both returned HTTP 200; resume delivered 232 event frames and ended with `RunCompleted`. A read-only saved Session runs GET reported `COMPLETED`; one local Agent Session/run was created. No IDs, prompt, or model output were saved in evidence.
- The saved run detail did not expose `trace_id`, and read-only native `GET /traces?run_id=...` returned zero matches. This background test did not establish a native run-to-trace link or inspect Langfuse.
- This directly verifies the AgentOS background/disconnect/resume path, not the Chat browser checkbox or Team/Continue path. No Continue or cancel POST was sent. A browser-authenticated interaction and visual check remain open.

### 2026-12-05 Interrupted Chat Resume after reload

- Resume context can now be reconstructed after a tab reload from the current `run_id`, `session`, Agent/Team query, endpoint, and tab-scoped stored SSE event cursor. The Session loader tags saved user/agent messages with their run ID; Resume appears only when the last pair belongs to the selected run.
- Recovery remains explicit: the Chat UI does not issue a resume request during load. No Chat UI Agent/Team run or resume POST was sent for this reload-state check; a separate direct AgentOS background run/resume probe is recorded in the background-controls section above.
- Docker production patch apply, Next compile, lint/type validation, and static generation passed. Image `sha256:50b5df5483d41be65d6b08bcad60714c48aef8d83bfc2cde725f0933fe5fe1b3` is deployed; Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No interrupted Agent/Team stream or browser reload fixture was available, so control restoration and catch-up events remain to be visually/live verified. If the URL selects an older run rather than the Session's last run, Resume is intentionally hidden to avoid applying events to a different message pair.

### 2026-12-05 Saved Chat input media rendering

- Saved Agent／Team session loading now maps `RunSchema.input_media` categories (`images`, `videos`, `audios`, `files`) into user-message attachment metadata. Direct URL media uses the existing image/video/audio renderers; other entries retain a filename/metadata chip. Newly submitted files retain their selected name, MIME type, and size in the current user message.
- Agno 3.2.1 source inspection confirms `input_media` is optional and its extractor groups input media in those four categories. The UI only uses fields returned by the API and does not turn embedded content or media references into guessed URLs. The API contract and request behavior did not change.
- Docker production patch apply, Next compile, lint/type validation, and static generation passed. Image `sha256:1edacdbaa9b16deb4b0030f2ce79fb2cee49d92d4a997aee69138ccb4e97b3cf` is deployed; Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No Agent/Team run or attachment POST was sent. There was no attachment-bearing saved Session or browser auth session for visual inspection, so actual serialized media records, URL accessibility, and browser playback remain unverified.

### 2026-12-05 AgentOS RunContent delta rendering

- AgentOS 3.2.1 source defines `RunContentEvent.content` as a delta. Chat now appends each delta verbatim in initial runs, Continue, and Resume, so repeated adjacent fragments are not discarded by prefix/substring dedupe. `RunCompleted` replaces the visible text with the final full content.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:155a930fe7ff61529de5d702dc235ce51cfa3304da71eaa81d0c47e62c85f280` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No run or synthetic repeated-delta fixture was used; repeated-fragment and continued/resumed ordering remain unverified in a live browser.

### 2026-12-05 Agent/Team interrupted-stream Resume

- Chat records each received Agent/Team SSE `event_index` in tab `sessionStorage`, keyed by endpoint/component/session/run. After a stream error it offers Resume only when a run/session ID and stored cursor are available; clicking Resume POSTs the documented `last_event_index` and `session_id` to that same run's resume endpoint and appends catch-up content to the partial answer. Errors with non-retryable HTTP status clear the recovery cursor.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:652cf21656475aefa05ebff55bbd5c63366ff93e36d78304020e148ab9f598f9` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No Chat UI run or resume POST was sent at this checkpoint. A separate direct AgentOS background Agent probe later verified indexed-event resume and completion; Chat UI catch-up, duplicate-content behavior, and 4xx rendering remain unverified. Recovery state is tab-local and is reconstructed on page refresh only when its saved-message/run checks pass.

### 2026-12-05 Agent/Team paused-run Continue

- When Chat receives `RunPaused`, it retains the exact endpoint, component, mode, run, and session context and shows a Continue action only while that context still matches the current URL and selection. Optional composer text becomes the documented `input`; Agent/Team continuation uses urlencoded form data and streams SSE with `background=false`. The existing Stop action can cancel an active continuation.
- A read-only live OpenAPI GET confirmed Agent/Team continue operations accept optional `input` and `session_id`, return SSE when requested, and may return 403 for pending admin approval or 409 when a continuation is already queued/running.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:6a02574fb7b22617ff4e3410cf435aa03f1532ee229c6bae571f0ec6184d0c83` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No Agent/Team run or continue POST was sent at this checkpoint; paused-event, continuation, Stop, and 403/409 browser states remain unverified. The later background-run checkpoint adds the Agent/Team `background` request option and its AgentOS resume path; paused background Continue remains unverified.

### 2026-12-05 Agent/Team memory update activity

- AgentOS memory SSE events (`UpdatingMemory`, Agent memory update started/completed, and Team memory update started/completed) now show an activity label beside the latest Agent response. Chat clears it on content, run completion/error/cancellation, stream failure, and auth reset.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:10312f9e82947c27119321b9dd0a49709730ae16ec93261785157ad16eabe4b7` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No Agent/Team run was started, so the event sequence and rendered status have not been verified in a live browser session.

### 2026-12-05 Chat Agent/Team file attachment input

- Chat can select multiple files, remove individual attachments, and see the selected filenames. On explicit Send/Enter, it submits the message plus repeated multipart `files` fields to the selected Agent or Team. Selecting files alone does not start a run; attachment-only submission gets a plain review message.
- Live OpenAPI declares `multipart/form-data`, required `message`, and optional `files` array for images, audio, video, and documents; optional `files_metadata` is not sent. The POC same-origin proxy preserves the multipart content type/boundary and raw POST body.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:f8c8c23f96be94f4cd54681eca03747ac2c5357aa031e65667b49088f68095fc` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No attachment or run POST was sent, and there was no browser auth session for visual verification; supported file types and uploaded file rendering remain to be verified live.

### 2026-12-05 Session request race protection

- Sessions list and Session detail loaders now apply only the newest request for the current endpoint/component/DB/session scope. Scope changes, invalid selections, and leaving the Sessions view invalidate pending requests. `SessionItem` rows share the parent loader sequence. The session watcher skips reading the run's own saved session while that new session is actively streaming.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:2a3948e5731904fd0daf70bad5d16d012b7ceaf33df3b9ac7b9f621934759b55` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No delayed-response fixture or live new-session stream was used; A→B stale-response behavior remains to be rechecked at runtime.

### 2026-12-05 Chat stream HTTP error response handling

- Non-2xx Chat stream responses now preserve HTTP status/status text and parse JSON `detail`, `message`, or `error`; when the body is plain text, its contents are shown instead of a JSON parser exception. Displayed detail is capped at 500 characters.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:5def4d760c7562bacbc03f68ff68b5df0860a92c0a5428ebfb81f4e4c495bbc0` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No run POST or injected stream error response was used, so JSON/plain-text 4xx/5xx rendering still needs a controlled live probe.

### 2026-12-05 partial Chat response on stream errors

- When an Agent message has received content before a stream error, the Chat renderer now keeps the partial text, audio transcript, and multimedia visible with the error notice. An empty errored message shows the error rather than an indefinite thinking loader.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:2474bd72da93090ccf9becb9bededb2eb3c27844b1fa9e6d0b3e124f6d64eddf` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No Agent/Team stream was started or interrupted, so the combined partial-content/error state still needs live browser verification.

### 2026-12-05 Chat context-transition cancellation deployment

- New Chat, switching Agent/Team mode or component, and opening another Session now stop the active run first. Failed cancellation keeps the existing chat context. Session selection and URL update only after its GET succeeds; a failed read keeps the current conversation and displays an error. Deleting the active Session requires a known run ID and successful cancellation before its delete request is sent.
- If the run ID has not arrived yet, non-destructive transitions stop only the local stream and warn that AgentOS may continue running. The active-session delete action stays blocked until a run ID is available.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:f835ff4c87c63a8240c0f6e4c3a95ec00d2ea76a07ccbffec56146130bb0eed5` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200. No run, cancel, or delete POST was sent; live cancellation behavior remains unverified.

### 2026-12-05 Auth Token update and clear deployment

- Saving a changed token or clearing the current token first uses the active Agent/Team run cancellation flow. A failed cancellation retains the current token and stream so the user can retry; a successful cancellation allows the credential change to reset endpoint-bound state. If no run ID has arrived, the UI stops only the local stream and warns that AgentOS may continue running.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:a5f97fb75e488aad0f9b2b4be3edfcef4fde9c07c0fe97320069811419ca0120` is deployed. Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No run or cancel POST was sent; live cancellation during token changes and browser-authenticated UI verification remain open.

### 2026-12-05 Chat Agent／Team run cancellation deployment

- Streaming Chat now offers Stop. If AgentOS has sent a run ID, the UI calls the matching Agent or Team cancellation endpoint with the known session ID and only aborts the local SSE after a successful response. If no run ID has arrived yet, it stops the local stream and warns that AgentOS may continue running. Changing AgentOS endpoint uses the same cancellation path and keeps the current endpoint if cancellation fails.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:88233cae507b9e4371d70be6dece08424d6a8075da55ca4fe3e5d978a0cde3c8` is deployed. After startup, Agent UI `/` and read-only `/api/agentos/health` returned HTTP 200.
- No run or cancel POST was sent. Live cancellation behavior and browser-authenticated visual verification remain open; F02/F08 are not complete.

### 2026-12-05 Chat run link deployment

- Chat SSE handler now records any returned `run_id` in chat URL state. When the run and session are known, the chat message area links to Runs with the exact Agent/Team type, component ID, current DB, session ID and run ID. New Chat and entity/session switches clear a stale run ID; abort handling leaves already received content and an identified run URL intact.
- Docker production build passed patch apply, Next compile, lint/type validation, and static generation. Image `sha256:311764aeaecd216c850dbc4c04354d7e9c6a5fa7288955654dfb4635635720a4` is deployed, and Agent UI `/` returned HTTP 200.
- No Agent/Team run was submitted, so live SSE IDs, abort recovery and Runs detail navigation were not exercised. There was no browser auth session for visual inspection; F02 remains incomplete.

### 2026-12-05 Work item/scenario selector and context API

- Workflow launcher 新增可選 local work item/scenario 下拉選單。選取的問題描述、驗收條件和情境摘要會附加到 `message`；表單顯示精確送出文字。`factory_input` 仍保留為 workflow construction parameters。
- 同源 Agent UI proxy 只允許轉送 `x-agno-work-id` 與 `x-agno-scenario-id`。POC backend 在 workflow create-run dispatch 前檢查 workflow、work item 與 scenario；context tool 回傳對應 scenario evidence，與 candidate test `fixture_id` 分開。
- 使用本機 `.env` key，透過實際 Agent UI proxy 唯讀查詢：`GET /factory/work-items` 有 Authorization 回 HTTP 200、沒有 Authorization 回 HTTP 401；列出 2 個本機工作項目與 4 個 scenario IDs。`GET /openapi.json` 回 HTTP 200，OpenAPI 3.1.0 共 95 paths／136 unique operations／164 schemas，新 route operation ID 是 `factory_work_items_factory_work_items_get`。沒有記錄 Token 或完整 item payload。
- Agent UI production build 通過 Next compile、lint/type validation 與 static generation，image `sha256:539c8c2de5cf68f81383876d33b2bd47d4840a75b337acb1e90d71115af77941` 已部署；AgentOS reload 後，容器內授權 work-item GET 回 200。
- 沒有 browser auth session，因此未做 selector 畫面驗收；未送出 run/cancel/continue/resume POST，backend validation branches 和模型端 scenario use 仍未 runtime 驗證。

### 2026-12-05 Workflow run operations UI deployment

- Workflow 頁新增 run launcher，含 required message、可選 session/user/version/factory input、預設開啟 SSE 與可選 background（需已配置 DB）。只有按 `Run once` 才送出。run/session ID 一旦收到即寫入 URL，重整會還原 exact run 而不重送；最後 SSE `event_index` 存於 tab-scoped sessionStorage，resume 會帶 `last_event_index`。`WorkflowCancelled`／`StepContinued` 更新為 `CANCELLED`／`RUNNING`。明確跳至 Graph 時重新抓取該 run detail；雙擊有本地 guard。
- 工單與情境填在 `message`；依 AgentOS 描述，`factory_input` 是動態 workflow construction 參數，UI 以獨立說明和 placeholder 呈現。
- 已依 live OpenAPI 接上 `POST /workflows/{workflow_id}/runs`、`/cancel`、`/continue`、`/resume`。Continue 只在回報 PAUSED 時可用；Cancel 只在串流執行且已取得 run ID 時可用；Resume 僅在未確認／仍執行的已識別 run 提供。網路／5xx 結果未確認時不自動重試。
- Docker patch apply、Next production build（lint／type checks 與 static generation）成功。Image `sha256:bb72ef5de25bee120634d6109c7a8c8f4d63d87f049b4f208681c7ae90ced3b6` 已部署，只替換 `factory-agent-ui`；`/` 和 `/api/agentos/health` 均回 HTTP 200。啟動後初始兩次 probe 得到 empty reply，Next ready 後重試皆成功。
- AgentOS container 的 `/openapi.json` 唯讀確認 request schemas／media types：create message 必填，stream 預設 true，background 預設 false；continue 支援 step_requirements、session/user、stream/background/factory_input；resume 支援 last_event_index 與 session_id；cancel 的 session_id 為 optional query。UI 未發送任何 run、cancel、continue 或 resume POST，沒有啟動 Workflow、模型或測試工單。
- 沒有可用的 browser auth session，故未做新面板 visual check；實際 submission/event response、保存後 reload、取消、continue 與 resume 仍待明確測試工單驗收。F08 保持未完成。

### 2026-12-05 Runs step-outcome summary deployment

- Workflow Runs 詳情摘要卡顯示 saved step results 的總數與 outcome 分布：completed、failed、paused、stopped、recorded；無結果時顯示 `No results`。此資料獨立於上方 run-level badge，用來凸顯 top-level `COMPLETED` 仍可能包含 failed step。
- Docker patch apply、Next production build（含 lint/type checks 與 static generation）成功。Image `sha256:1674187091e652d4cc2a62f6df0ab7feb2e82b23a2de6f8584649207a29e8512` 只替換 `factory-agent-ui`；Next ready 後 `/` 與 `/api/agentos/health` 均回 HTTP 200。未新增或執行測試。
- 本次沒有 browser auth session，因此未取得 Runs 詳情畫面證據。依既有 census 的失敗 step 樣本可核對資料契約，但此新摘要在瀏覽器中的呈現仍待驗。

### 2026-12-05 saved-run step inspector deployment

- Workflow Graph step inspector now shows the uniquely matched saved result status and, when returned, `error`, `executor_name`, `executor_type`, and `step_run_id`. Ambiguous and unmatched results explain why no result is shown; unmatched is not presented as a failure.
- Docker patch apply, Next production build (including lint/type checks and static generation) succeeded. Image `sha256:754f897283aca18b597a94b0e82835b4b0ccfca2bd1bfb24876d60aa340b52ff` replaced only `factory-agent-ui`. After startup, `/` and `/api/agentos/health` returned HTTP 200. Existing fixture/dev orphan containers were preserved.
- The in-app browser remained unauthenticated (401), so per-step saved error rendering was not visually observed. The real data census establishes an unsuccessful `Observability` step exists; no Workflow/model was started to create new evidence. No screenshot was added.

### 2026-12-05 saved-run outcome summary deployment

- Workflow Graph 的「Recorded execution」banner 現會列出目前 definition 節點總數與唯一映射數，並分列 completed、errors、paused、recorded、no matching result、ambiguous；另顯示 AgentOS 回傳的 `step_results` 筆數。計數包含巢狀 true／false／parallel 步驟，映射仍以唯一 step name 為準。說明文字指出未匹配可能是未走到的分支或不同 revision 的節點，不代表失敗。
- `pnpm run lint` 無 ESLint warnings／errors，`pnpm run typecheck` 通過，`pnpm run build` 成功。Docker `git apply --check`／apply 和 Next production build 通過；Agent UI image `sha256:c67ae8287d57b2f02e237246efc3ac7167bc66ca658f0fa0253fe3b6763185e5` 已部署。只替換 `factory-agent-ui`，未重啟其他服務。`http://127.0.0.1:3000/` 與 `/api/agentos/health` 均回 HTTP 200。
- 真實資料 census 已確認 29 個 Workflow runs 內有一個 top-level `COMPLETED`、但 `Observability` step `success=false` 且帶 error。這次沒有取得該 run 的 Graph 瀏覽器呈現證據：in-app browser 的 Token 欄為空，臨時 loopback 橋接 port 無法由 browser 連線；頁面因此回 401。Token 未留在 URL、文件或畫面證據。這不影響成功部署，但 error／partial banner 的視覺驗收仍待完成。
- 沒有新增或執行測試，沒有執行 Agent、Workflow 或模型，也沒有寫入 AgentOS 資料。

### 2026-12-05 saved Workflow run Graph deep link

- Docker Compose `up -d --wait --no-build` health wait 通過；只重建／替換 Agent UI。Pinned fork patch 通過 `git apply --check`／apply、Next production compile、lint、TypeScript 與 static generation。部署 image：`sha256:18d0989b84e6eaa7d4e7a49be1e18bb341971eb12735a7c25f9fc0da43e1de8a`；既有 fixture／dev orphan containers 保留。
- ChatGPT in-app browser 開啟既有 Continuous Improvement Workflow 的 saved run detail，點 `View workflow path` 後進入 Graph。URL 帶 `view=workflows`、`factory_kind=workflow`、`factory_id`、`db_id`、`session_id`、`run_id`。載入指定 run 的唯讀詳情後，6 個 step results 都映射到唯一名稱的 Graph nodes，6/6 顯示 COMPLETED；banner 顯示 run ID／status，並說明歷史 definition revision 未由 AgentOS 回傳、圖上是目前 revision `bdcc8db58b2161b3`。
- Browser Back 還原原 Runs URL；資料載入後同一 Session、Run 與 `View workflow path` 按鈕都恢復。Forward 再回相同 Graph URL。此驗收證明單一既有 run 的導覽與唯一 step mapping；重複名稱、其他 Workflow／分支資料與歷史 definition 未驗。
- Earlier image `sha256:18d0989b84e6eaa7d4e7a49be1e18bb341971eb12735a7c25f9fc0da43e1de8a` retained the Graph deep-link query but cleared its in-memory token on reload, so protected requests returned 401. The deployed image `sha256:2a7955fab7bf6e5e301d170fbf71ea51b068ae36da94c08b1ffd9fea9f13e3a8` now stores the AgentOS token in tab-scoped `sessionStorage`; the browser evidence above confirms authorized Runs and exact Run detail restore after reload. No new model or Workflow run was submitted from the browser; the token was not written into docs or screenshots.
- Browser 畫面在工具輸出中檢視，沒有受支援的 screenshot repo export API，因此未新增 screenshot 檔。

### 2026-12-04 Compact sidebar keyboard verification

- 固定 fork commit `817a009b3d7e407b17b48872f5bbf1c5055b5955` 的 POC patch（29 個 source files）通過 Docker `git apply --check`／apply 與 production Next build；Agent UI image `sha256:5d7ec519e3d28b77a1fa2de9040bc0948ba417f88c4b4225cbaf643483119ff1` 已部署至 `factory-agent-ui`，AgentOS 3.2.1 running、Agno DB healthy。既有 fixture／dev orphan containers 保留。
- ChatGPT in-app browser 375px viewport 重現舊 image 中 Tab 會進入 opacity 0 的完整側欄導覽。新 image 的 Accessibility tree 不再暴露這組收合內容；Tab 從 `Expand sidebar` 經九個可見工作區圖示到 Overview 的 `Refresh all`，不會落入隱藏按鈕。
- Tab 聚焦 `Expand sidebar` 後按 Enter 會展開完整導覽；按 Escape 關閉後焦點回到 `Expand sidebar`。從收合狀態 Tab 到 Chat 並按 Enter，會進入 `?view=chat` 並自動收合窄版導覽。驗收後瀏覽器已還原至首頁。
- 在同一個窄版瀏覽器中分別載入九個 workspace route，再以 Tab 到達主內容第一個可用控制：Overview／System 為 `Refresh all`、Chat 為 `agno.com` 外連、Workflows 為 `Refresh`、Agents 為模式選擇、Tools／Runs／Data 為 refresh controls、Observability 為 DB selector。這是每頁入口 spot check；無 Token 時 detail／資料控制及 Workflow graph 行為未涵蓋。
- 無 Token；只觸發既有唯讀 Overview 請求，AgentOS health／info 成功、受保護來源維持 401。沒有寫入資料或執行模型／workflow。此為窄版側欄的鍵盤 spot check；跨頁內容、dialog 與 Workflow graph 的完整鍵盤稽核仍待續。

### 2026-12-04 Chat sessions and narrow viewport (image `286b644…` checkpoint)

- Docker CLI 啟動 `agno-factory-local` Compose stack；`up -d --wait --no-build` health wait 通過，之後只重建／替換 Agent UI。該 checkpoint 的 production image 為 `sha256:286b644d55124052fcfdde3deead606ade6c44e5115de50992cd76847f21b303`，後由上節 `5d7ec519…` keyboard fix image 取代。`GET /` 與 `/api/agentos/health` 回 200，AgentOS 3.2.1 與 Agno DB 維持 healthy。既有 fixture／dev orphan containers 未清除。
- ChatGPT in-app browser 在 375×844 CSS viewport 顯示當時的 `286b644…` image。`window.innerWidth`、`document.documentElement.scrollWidth` 與 `document.body.scrollWidth` 均為 375；welcome 區塊位於 viewport 內，heading 的 `scrollWidth` 等於 `clientWidth`，沒有水平裁切。畫面在 browser tool output 擷取檢視；Browser API 無受支援方式匯出到 `docs/screenshots/`。
- 無 Token、未選 Agent 的 Chat 側欄只顯示 `Select an agent to see the history.`，不再同時顯示成功空結果標題。空結果標題只在所選元件可由已載入清單確認、`db_id` 存在、endpoint 可用且 request 成功但無 records 時出現。
- 以未授權、唯讀 component/session query probe 驗錯誤路徑：Chat URL 不指定 `view=chat`，保留 `agent`／`db_id` query scope；使用 placeholder IDs 只測試 auth failure，不代表實際 component／DB／session。UI 顯示 `Unable to load sessions`、`AgentOS returned 401 Unauthorized` 和 Retry；點 Retry 後同樣回 401。未建立／修改資料，未執行模型或 workflow。
- 此次驗收沒有把 Token 輸入 UI；畫面保持 `NO TOKEN SET`。沒有把憑證或敏感 API payload 寫入記錄／截圖。

### 2026-11-23 reboot recovery and initial production image (superseded)

- Docker Engine 重啟後由 CLI 驗證可用；`docker compose -f pocs/agno/docker-compose.yml up -d --wait --no-build` 恢復服務，未因重開機建置 image。正式 Agent UI 接著以 Docker build 產生並部署 `sha256:335cab6a78137c56a89a6838968edaf798bd32b35ed98f774065bf3267924bb9`；AgentOS 維持 3.2.1，Agno DB healthy。UI container 的 `/` 與 `/api/agentos/health` 回 200，未授權 `/api/agentos/config` 回 401。
- ChatGPT in-app browser 的 System 頁授權載入 AgentOS `HEALTH OK`、版本 3.2.1、26 Agents／3 Teams／2 Workflows、69 筆 Registry／7 頁、1 個 session DB 與一個可用模型摘要。Langfuse public health、Gateway health、Backstage healthcheck 都回 200；Approvals、Schedules、Components、Queue、Service Accounts 授權 GET 各回 503，Registry 回 200。這些 status 不代表 Langfuse run correlation 或 Backstage Graph 本輪重驗。
- 新 image 的 Runs 具名 DB 深連結載入 1 個 Continuous Improvement Workflow session 與 1 個 COMPLETED run；URL／Database selector 保留指定 `db_id`，詳情顯示 6 個 step results、10 個 executor runs，session compactions 為 0。直接載入帶 Chat-only `agent` query 的 Runs URL 後，allowlist 將該 query 清除，仍保留 Runs 的 `db_id`、session 與 run；本機只有一個 DB，因此跨 DB 拒絕行為仍引用先前隔離 fixture 的驗收，不由此單 DB 樣本外推。
- 本輪另以 ChatGPT browser 嘗試 Ctrl+Plus 兩次；畫面與可觀察 viewport 沒有變化，故不標示為實際 125% zoom 證據。System／Runs／Workflow Graph browser 截圖已在工具輸出顯示並檢視，沒有擷取整個桌面；目前 browser API 沒有受支援的 repo 檔案匯出方法，V05 仍未完成。

### 2026-11-23 final UI build and production verification

- Docker Compose 使用 POC patch 對 pinned Agent UI commit `817a009b3d7e407b17b48872f5bbf1c5055b5955` 建置 image。第一次 Docker build 的 `git apply --check` 失敗，沒有替換 production container；將 patch 重新寫成 LF-only 後，獨立 pinned-base index check 成功，Docker patch apply、Next production compile、lint、TypeScript、static page generation 全部通過。
- Production image `sha256:1d2e02ed08ceab93e13c05066c3021e6e0c0ab897385a2b8df07e93400e7258c` 已部署至 `factory-agent-ui`。Docker CLI 確認 UI running，`GET /`=200、`GET /api/agentos/health`=200、未授權 `GET /api/agentos/config`=401。AgentOS `cletus/agno-agentos:3.2.1` 維持 running；Agno DB running／healthy。只重建 Agent UI。
- ChatGPT in-app browser reload 到新 image；Accessibility snapshot 顯示 `Refresh AgentOS connection`。本次未在該分頁保留 Token，因此 Agent／Team list 是 0，所選 Team details 的 Factory／runtime／Workflow references 各自顯示 HTTP 401／Retry；此為新 image 的 unauthenticated proxy／錯誤狀態檢查，不是已授權 component data 驗收。
- 新 image 畫面以 ChatGPT in-app browser screenshot API 擷取至本輪工具輸出；沒有擷取整個電腦。Browser API 無受支援的 repository file export，因此未存 screenshot 檔，V05 仍開放。

### 2026-11-23 bind-mounted Workflow detail regression check

- Docker Compose 啟動隔離的 synthetic AgentOS mock 與 UI fixture（UI 綁定 repo source，host port `127.0.0.1:3002`）；資料是明確標示的 Alpha／Beta Agent 與 Gamma Team，沒有 production Token、資料寫入或模型執行。
- ChatGPT in-app browser 開啟 Workflow node inspector，依序由 Alpha Agent 切至 Beta Agent、再切至 Gamma Team。每次切換都顯示目前 component 的 name／ID；Gamma Team 的 definition、runtime、Workflow reference 載入完成後，dialog 不含 Alpha／Beta Agent IDs 或舊 Agent details。`WorkflowExplorer` 現以 `${kind}:${id}` 作 React key，避免切換時沿用前次 detail state。結果只代表 synthetic fixture 的切換行為。
- 同一 fixture 的 accessibility tree 將 Sidebar refresh icon 識別為 `Refresh AgentOS connection`；Tab traversal 覆蓋 Team members／Workflow references、sidebar collapse、九個 workspace navigation controls、token／view controls、搜尋及 component list，未發現 focus trap。這是局部鍵盤檢查，不代表所有 view／dialog／graph node 的完整鍵盤驗收。
- 已由 ChatGPT in-app browser screenshot API 擷取 Gamma Team inspector 畫面並在工具輸出目視檢查；畫面只含 synthetic fixture，左側顯示 `NO TOKEN SET`。沒有擷取整個桌面；browser API 未提供 repository 檔案匯出能力，未新增 screenshot 檔，V05 保持開放。

### 2026-11-23 expanded read-only session-run census

- `/sessions` 查到目前單一 configured DB 的 47 筆現有 sessions（7 Agent／11 Team／29 Workflow）；47 個 `/sessions/{session_id}/runs` GET 全部回 200。沒有保留任何 session ID、run ID 或 record body。
- 3 個多 run Agent sessions 的 index 集合皆連續；每個 session 各以 `limit=1` 驗 `before_run_index=max` 與 `after_run_index=min`，均回傳預期相鄰 index 和 `has_more=true`（3/3）。Team run response 的 `data` 會包含 member child runs，因此以 `meta.total_count` 判讀 top-level run 分頁；沒有 Team execution。
- 本項只涵蓋當時資料與一個 configured DB，並未完成所有 GET query／DB／page 邊界；P0.3 仍開放，見[API 契約](agentos-api-contract.md#2026-11-23-session-run-cursor-audit)。

### 2026-11-22 mobile inspector and metrics fixture

- ChatGPT in-app browser at 375×844 displayed a synthetic parallel Workflow Graph with three children. Their cards were each 272px wide, shared the same X coordinate and stacked vertically; viewport, document and body widths were 375px. A keyboard-only flow used Tab to focus a Graph step and Enter to open its dialog; the dialog initially focused Close, trapped Tab／Shift+Tab, and restored focus to the selected step after Escape. Close-button focus restoration was also checked.
- The isolated Metrics fixture omitted `total_tokens` from two daily rows: the UI showed `Incomplete` and `Not returned total` rather than a partial sum. A synthetic 2 runs／0% success response displayed 100% failure; Users 503 remained independent. This does not establish a real failed run.
- AgentOS 3.2.1 source inspection confirmed inclusive calendar-date bounds. `/os/metrics/*` documents both endpoint dates as inclusive and permits a same-day window in `/usr/local/lib/python3.12/site-packages/agno/os/routers/metrics/metrics.py:75-76,107-123`; its default date is based on `datetime.now(timezone.utc).date()`. The PostgreSQL row-read branches used by `/metrics` compare `date >= starting_date` and `date <= ending_date` in `agno/db/postgres/async_postgres.py:3561-3565` and `agno/db/postgres/postgres.py:4083-4088`. ChatGPT browser single-day requests with both dates set to `2026-11-17` returned one run for `/os/metrics/runs` and one daily row for `/metrics`; `2026-11-18` returned the previously observed successful zero-run result. This verifies inclusive date bounds, not every timezone edge case.
- At the 2026-11-22 checkpoint, browser-only screenshots of the 375px parallel graph and keyboard-opened inspector were displayed in tool output; the supported browser interface did not export them to the repository. Docker CLI confirmed image `sha256:0a11f3d38a56df8924319a513a7c05f8395da99c123d901c3c28e55f3775465f` was running; `/` and `/api/agentos/health` returned 200 and unauthenticated workflows returned 401. This image has since been superseded by the 2026-11-23 deployment recorded above. AgentOS 3.2.1 and the healthy database remained running at that checkpoint; both isolated fixture containers were exited.

### 2026-11-22 F16 isolated Docker network outage check

- Docker CLI started an AgentOS mock and bind-mounted Agent UI on a new isolated network (`codex-agentui-f16-20261122`), exposed only on loopback port 3003. `AGENTOS_URL` pointed to the mock; the isolated network did not contain `langfuse-web`, `agno-gateway`, or `backstage`, so the three integration hostnames could not resolve. No real token was used.
- ChatGPT in-app browser loaded `/?view=system`. AgentOS health, component counts, Factory revision, configured DBs, model/interface summaries and the Registry panel loaded from the mock. The External integrations panel reported `ERROR`; Langfuse, Gateway and Backstage each showed `UNREACHABLE` with their own check time.
- Clicking the panel Retry changed the three external check times and kept their unreachable states. The other loaded AgentOS panels and Registry remained intact. This verifies failure isolation with an isolated network outage; no production container or real integration service was stopped or reconfigured.
- The success and failure views were captured using the ChatGPT in-app browser screenshot API and inspected in its tool output. The browser has no supported repository image export, and no whole-computer screenshot was taken. Docker CLI removed both temporary containers and the isolated network after verification; production services were left untouched.

### 2026-11-22 previous production image `d2eb8f…` (superseded by `0a11f3…`)

- Docker production build applied `pocs/agno/agent-ui.patch`, compiled Next.js, completed lint, TypeScript, and static generation. Final image `sha256:d2eb8f10620c4e405bd360d1c14f436f3725b6f5e166c989abdb8c0df6d21b43` runs in `factory-agent-ui` on port 3000. AgentOS remains 3.2.1 and Agno DB is healthy; neither was rebuilt or restarted.
- Docker CLI checks from inside the UI container returned `GET /` 200, `GET /api/agentos/health` 200, and no-Authorization `GET /api/agentos/workflows` 401. The image build lists both `/api/agentos/[...path]` and `/api/integrations/status` routes. An intermediate rebuilt image `sha256:94d1cf…` initially returned 404 for both AgentOS proxy paths because the new dynamic route file had not been included in the Git-generated patch; the file was added to the patch, the image rebuilt, and the final image above passed the 200／401 boundary.
- Final cleanup check stopped `factory-agent-ui-fixture` and `factory-agentos-mock`; both are exited. The production Agent UI remains running on the recorded digest, AgentOS remains running on 3.2.1, and Agno DB remains healthy.
- After reloading the final image with `NO TOKEN SET`, ChatGPT in-app browser showed public health and runtime info as loaded, Factory revision/config/sessions as independent 401／Retry states, zeroed protected component/session cards, and the Session database selector still visible as `AgentOS default`. This verified stale protected data does not remain on reload and the selector stays available while protected config is unauthorized.
- A separate read-only Langfuse audit observed 1 project and 14,763 traces (2026-11-22); in 10 sampled trace details, none contained a top-level `sessionId`, an `agno.run.id` observation attribute, or session attributes. AgentOS native trace and trace-session stats remain empty; datasets remain 0. OTel exporter health does not establish positive AgentOS run-to-trace correlation; no model run was created.
- Screenshot of this final Overview state was captured with the ChatGPT in-app browser screenshot API and displayed for review. The mock 403 state and Workflow Tree／Graph labels were also captured in that browser only. No whole-computer screenshot was taken. The browser tool still does not expose a supported repository-file export path.

### 2026-11-22 isolated Docker fixture browser checks

- Added reproducible `pocs/agno/mock-agentos-fixture.mjs` and `pocs/agno/docker-compose.ui-fixture.yml`. The mock is on the Compose network with no host port; the bind-mounted UI is loopback-only at `127.0.0.1:3002`, with `AGENTOS_URL` pointed at the mock. No real AgentOS data, token, or model call is used.
- Overview with the `default` fixture returned HTTP 200 and an empty session list; the browser displayed “No sessions were returned for this database.” The `fixture-db-403` selection returned 403 with the no-permission message, Retry, and a visible selector. `fixture-db-503-once` returned 503, then per-source Retry returned 200/empty. `fixture-db-drop-once` dropped the upstream connection; the same-origin proxy surfaced HTTP 502, and Retry returned 200/empty.
- Slow `fixture-db-slow-a` was selected, then quickly changed to `fixture-db-fast-b`. After the delayed A response had time to return, the UI still selected B and showed only `Fast B result`; the stale A result did not overwrite B. A loading snapshot also showed the database selector during the request.
- `/?view=workflows` loaded the fixture definition in both Tree and Graph views. The browser displayed `Unsupported step (loop)`, `Unsupported step (router)`, and `Unsupported step (custom_step)`. This verifies fallback labels, not unknown-step execution semantics.
- Browser screenshots of the 403 Overview and Workflow Tree／Graph were captured with the ChatGPT in-app browser screenshot API and reviewed in tool output. They are not saved under `docs/screenshots/` because the browser tool has no supported file export path.

### 2026-11-22 previous production image `813fe12…`

- Docker build completed patch check/apply, Next.js compile, lint, TypeScript, and static generation. The running `factory-agent-ui` uses `sha256:813fe12a15be03f9ad5e4ba6b35216412e2a1ad1fe95b6e227c84ffa7d5a94fc`, belongs to Compose project `agno-factory-local`, and publishes port `3000`. AgentOS remains 3.2.1; `factory-agno-db` is healthy.
- Final production proxy boundary checked through Docker CLI: `GET /` and `/api/agentos/health` returned HTTP 200; unauthenticated `GET /api/agentos/workflows` returned HTTP 401. Production container has no `AGENTOS_PROXY_AUTH_TOKEN`; the proxy uses server-side `AGENTOS_URL` and forwards the user-provided Authorization header when present.
- This image also contains the F05 fallback label `Unsupported step (<type>)` for unknown Workflow step types. The production build compiled it, but no `loop`／`router`／unknown-type Workflow fixture was available for a browser display check.

### 2026-11-22 ChatGPT browser feature checks through the same-origin proxy

- ChatGPT in-app browser loaded the bind-mounted UI and loaded AgentOS data through `/api/agentos`; direct browser requests to AgentOS loopback had previously failed with a connection reset. During this browser-only verification, a temporary development-only auth fallback used the local `.env` key because the browser tab's in-memory Token field was empty. The fallback and dev container were removed before the final production build; no credential value was written to files, tool output, screenshots, or the production image.
- F03: Testing Agent detail showed its role, input/output contract, 2 Skills, and 4 runtime tools. Workflow reference list showed Software Delivery.
- F04: Knowledge Team showed 4 members, runtime delegate tool, and Software Delivery reference. Selecting Research added the return-Team URL state; returning restored Knowledge Team and its details.
- F05: Tree/Graph toggle worked. Software Delivery graph showed Readiness `TRUE`／`FALSE` branches and two parallel groups of 3. Selecting Code Proposal showed Previous／Next and Infrastructure Proposal／Integration Proposal siblings with stable paths.
- F07: `FAILED` was rejected locally with supported statuses and did not become a URL filter. `ERROR` returned a successful empty result. Taipei local range `2026-11-15 16:00–16:10` serialized to UTC `2026-11-15T08:00:00Z–08:10:00Z` and returned one existing run. An invalid `runs_created_after=not-a-date` deep link was removed and explained in the UI. Existing Workflow run showed 6 step results and 10 executor runs; compactions returned a successful empty list.
- F16: System showed AgentOS 3.2.1, 26 Agents／3 Teams／2 Workflows, 1 session DB, 1 model, revision and 69 Registry records／7 pages. Langfuse／Gateway／Backstage health checks returned 200. Approvals／Schedules／Components／Queue／Service Accounts returned 503. Retrying Approvals updated only its own check time; this verifies retry scope, not an injected API outage.
- Knowledge Team, Workflow Graph, and System screenshots were captured through the ChatGPT in-app browser screenshot API and reviewed in its tool output. No whole-computer screenshot was taken. The browser tool has no supported export path to save these images under `docs/screenshots/`. A viewport override attempt did not change `innerWidth` (it remained 1280 or 1410), so these images are not 375px evidence.

### V01 page-to-route evidence index

The in-app browser does not expose a HAR/network panel. This index maps the UI sections and observed values to the same-deployment read-only AgentOS results recorded in the API contract; it is not a packet capture. Docker inspection confirmed that UI, AgentOS, and Agno DB use Compose project `agno-factory-local`.

| UI page / action | Read-only method and path → status | Checkable result or limit |
|---|---|---|
| Overview | `GET /health`, `/info`, `/config`, `/factory/revision`, `/sessions?limit=5` → 200; `GET /approvals`, `/queue` → 503 | Health OK; AgentOS 3.2.1; 26 Agents／3 Teams／2 Workflows; revision; 5 recent sessions. Approvals／Queue state is unavailable, not empty. |
| Chat | Agent／Team conversation stream is inherited from the fork and routed through the same-origin AgentOS proxy; no live POST or model run was invoked in this acceptance pass. | Runtime stream completion, TCP disconnect and request-log isolation remain unverified under P0.4; no test target was provided. |
| Agents | `GET /agents`, `/agents/factory-09`, `/factory/agents/factory-09` → 200 | 26 agents; Testing Agent detail included 2 Skills and 4 Runtime tools; Workflow reference showed Software Delivery. |
| Teams | `GET /teams`, selected Team detail and Factory definition → 200 | 3 teams; Knowledge Team showed 4 members and Software Delivery reference. Selecting Research and returning restored the Team selection. |
| Workflows | `GET /workflows`, `/factory/workflows/{workflow_id}` → 200 | 2 workflows; Software Delivery definition had 22 nodes, two true/false conditions, and two parallel groups of 3. Selected Code Proposal showed Previous／Next and parallel peers. |
| Tools／Skills／Models | `GET /config`, `/factory/catalog` → 200; `GET /models` → 404 | 29/29 runtime components, 108 tools, 14 Skills; `/models` is not available in this AgentOS version, so models come from `/config.available_models`. |
| Sessions／Runs | `GET /sessions`, `/sessions/{session_id}/runs`, run detail and previews → 200 | The rechecked Workflow session had 1 session／1 `COMPLETED` run, 6 step results and 10 executor runs; compactions returned 200／empty. Recheckable run ID: `5898977d-3a48-4af6-a0a8-12e618b78724`. `FAILED` is locally rejected; `ERROR` is a successful empty response. |
| Knowledge／Memory／Learnings | `GET /memories`, `/learnings` → 200／0 items; `GET /knowledge/config?db_id=…` → 404 | Successful empty Memory/Learnings; selected DB has no Knowledge instance. No real records exist to verify content fields, pagination or search references. |
| Traces／Metrics／Evaluations | `GET /traces`, `/trace_session_stats` → 200／empty; `GET /metrics` → 200; `GET /eval-runs` → 200／0 items; `GET /os/metrics/users` → 503 | Metrics data and date/status filters were read; cost is not returned. No native Trace, positive run mapping, or Eval run exists. No real trace/eval ID is available to cite. |
| Approvals／Schedules／Operations | `GET /approvals`, `/schedules`, `/components`, `/queue`, `/service-accounts` → 503 with authorization | These routes are disabled/unavailable in the current AgentOS configuration; no approval or schedule record/ID exists. Retry on Approvals changed only its own check time. |
| System／Registry／Integrations | `GET /info`, `/config`, `/registry`, `/api/integrations/status` → 200 | System showed 3.2.1, component/database/model summaries and revision; Registry showed 69 records／7 UI pages; Gateway／Backstage／Langfuse health returned 200. Backstage Graph was separately browser-verified with the configured root; health still does not prove Langfuse trace correlation. |

The read-only Workflow reference sweep on 2026-11-22 loaded both Factory definitions successfully and matched their Agent／Team refs against the runtime lists: 13 of 26 Agents and all 3 Teams are referenced; there were zero unmatched refs. Component detail UI was browser-checked on Testing Agent and Knowledge Team; the full matrix result does not imply that every detail page or partial-definition-failure state was individually opened.

The same authorized read-only pass sampled `limit=1`, pages 1／2／999 for Sessions, Memory, Learnings, Evals, native Traces, and Registry. All returned 200; Sessions had 47 total rows and Registry 69, while the other four returned successful empty lists. Pages 1／2 each returned one row for Sessions and Registry; page 999 returned none. Only aggregate metadata was retained, with no record body or ID.

No write or model-run operation was issued in this evidence pass. The non-empty Trace/Eval/approval cases have no real IDs because their corresponding data or enabled routes are absent; that limitation is tracked under F11/F13/F14 and V04b.

### 2026-11-22 previous production images `a22fbf8…` and `7fa925d…` (superseded by `813fe12…`)

- Docker Compose built image `sha256:a22fbf8ddd67a6a88a21f33d41642c779a05a7b91d88437d9c5d499a10ea4ef5`; build output confirms patch check/apply, Next.js compile, lint, TypeScript, and static generation all succeeded.
- Docker CLI confirms `factory-agent-ui` is running on port `3000` with this image ID. From inside the UI container, `GET /` returned HTTP 200 and `GET http://factory-agentos:7777/health` returned HTTP 200. `factory-agent-ui`, `factory-agentos`, and `factory-agno-db` all report Compose project `agno-factory-local`; AgentOS remains 3.2.1 and was not restarted.
- The build includes F03/F04 Factory Workflow references on Agent/Team detail and F05 Tree/Graph toggle, responsive condition/parallel graph, and clickable Previous/Next/parallel-step relationships. Before production build, ESLint and `tsc --noEmit` passed in disposable Docker containers for both changed components. Read-only API review found two Workflow definitions (Software Delivery: 22 nodes, two condition branches and two parallel groups; Continuous Improvement: six root steps) and confirmed Agent/Team references can be computed from Factory definitions.
- ChatGPT in-app browser reloaded `http://127.0.0.1:3000` and visibly rendered the production Runs page at its existing 375px viewport. The page showed `NO TOKEN SET`; protected session requests returned HTTP 401 and Retry. Reload clears this UI's in-memory Token. The screenshot was captured only with the ChatGPT browser screenshot API and reviewed in its tool output; it was not captured from the desktop and could not be exported into the repository with a supported API.
- The image includes the F07 filter correction and F16 per-source retry scopes. The subsequent bind-mounted browser checks above verified the feature behavior. Final production was separately checked for unauthenticated health／protected route behavior.

### 2026-11-22 previous production image `c2f78c7…` and ChatGPT browser recheck (superseded)

- Docker CLI reports `factory-agent-ui` running on port `3000`, configured as `agno-factory-local-agent-ui:latest`, with image ID `sha256:c2f78c7b237b203bbfcd5bbbd9c9dbb5651cc94b97d237c05a1a97483eb88ec2`. The container-local `GET /` returned HTTP 200. `factory-agent-ui`, `factory-agentos`, and `factory-agno-db` all have Compose project label `agno-factory-local` and are running. AgentOS remains Agno 3.2.1; it was not restarted.
- F03 browser search at 375px: `factory-09` leaves only Testing Agent; `MiniMax-M3.1-Flash` finds 26 Agents and, after switching the list to Teams, 3 Teams. `OpenAI` provider search also matches the model-bearing components. Switching Agents／Teams updates the search placeholder and list. The search is case-insensitive, trims surrounding whitespace, and checks name, ID, model name／ID／provider.
- F12: a one-day `2026-11-17` `/metrics` request returned 1 row with 1 Workflow run/session and an explicit token total of 0. `/os/metrics/runs` returned 1 run and `success_rate=100`; the UI showed 0% failure. For `2026-11-18`, `/metrics` returned no daily rows and run/session/token summary values were 0; `/os/metrics/runs` returned zero runs and the UI showed failure rate `N/A`. Cost fields are absent and are not estimated. True failed／0%-success samples, missing-field fixtures, and date-boundary semantics remain unverified.
- The Metrics page at 375px measured `window.innerWidth`, document `scrollWidth`, and body `scrollWidth` as 375px. The UI displayed the two dates as the API's date strings, without shifting them across time zones.
- On first Metrics load, the database options showed `Failed to fetch`; clicking Refresh loaded the database option. No HTTP status was visible and no network fault was injected, so this is recorded only as a transient fetch error followed by recovery.
- The current Overview shows 26 Agents／3 Teams／2 Workflows and 5 recent sessions. `/approvals` and `/queue` each return authorized HTTP 503 and are labeled unavailable rather than empty. Clicking Approvals Retry updated only its last-checked time; Queue remained unchanged. The OpenAPI operations have no list schema, so the UI does not infer a pending count.
- Current System view shows health OK, AgentOS 3.2.1, 26／3／2 components, 1 session DB, 1 model, and the Factory revision. Registry reports 69 records／7 pages. Langfuse, Gateway, and Backstage health checks each return HTTP 200; these checks do not establish project／trace correlation. Registry type/name filtering and F04 member-return were verified on image `0052fa…` and were not repeated on this image.
- Read-only Langfuse API checks returned 200 for projects (1 project), traces (14,176 total／142 pages), and datasets (0 datasets). The sampled trace metadata did not expose AgentOS run/session identifiers; the trace list does not prove this POC's AgentOS executions were exported. There is no A/B dataset run available to inspect.
- Overview, Metrics, System, and search screenshots were captured via the ChatGPT in-app browser screenshot API and inspected in its tool output. The API does not provide a supported path to save screenshot bytes into `docs/screenshots/`; no whole-computer screenshot was taken. Actual 125% browser zoom remains unverified.

### 2026-11-22 image 439 initial browser state (historical; authorized results are above)

At this initial checkpoint, Agent UI image `sha256:439a8735afa27ddd42051f57642d045056e17effe2399a95f43b1a964d657a45` was running beside AgentOS 3.2.1 (`sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`). The build bundle contained the new read-only Registry panel. The ChatGPT in-app browser showed the panel, type/name filters, pagination, metadata allowlist, and an independent 401/Retry state with no Token. Health remained 200 and the three external health checks remained 200. The authorized list/filter/page results were verified later in the current production recheck above.

#### 2026-11-22 follow-up: image `439a8735…` versus existing tab (historical)

Docker inspect confirms `factory-agent-ui` is running the same `439a8735…` image, with working directory `/ui`; Next.js 15.5.18 logs `Ready`. The compiled page chunk `/ui/.next/static/chunks/app/page-ccb7e23c4e692cdf.js` contains the Registry panel heading. `factory-agent-ui` (`439a8735…`), `factory-agentos` (`833882bc…`), and `factory-agno-db` (`b0108689…`) all have the Compose project label `agno-factory-local` and are running.

At that time, the existing ChatGPT browser tab at `/?view=system` retained an in-memory Token (shown masked) and displayed the AgentOS 3.2.1 status card, management-route status cards, and three external health checks. Its page tree contained only the `/registry` HTTP 200 status card; it had no Registry records heading, filters, or pagination. The tab was not reloaded in that follow-up. This was later resolved by the authorized image `0052fa…` production browser recheck recorded above.

The current screenshot is visible in CUA tool output, but no supported screenshot file export is available. A localhost transfer attempt from the CUA runtime returned `fetch failed`; the temporary receiver was stopped and no screenshot file was created. Do not use this existing-tab image or the historical 2.9.0 screenshot as proof of the current Registry panel.

### F04 Team member return navigation (2026-11-22 initial dev checkpoint; superseded)

`AgentExplorer` now preserves the originating Team ID in the allowlisted `factory_return_team` query when a member opens in Agent details. `ComponentDetails` renders a Back to Team button; returning restores the Team selection and clears the return query. Manual component/type selection clears stale return state. The change is synced to `pocs/agno/agent-ui.patch` so a later production build includes it.

At this initial checkpoint the change was compiled from the bind-mounted dev container (`/ui/src` → workspace `agent-ui-delivery/src`); Next.js 15.5.18 compiled `/` and `pnpm exec tsc --noEmit` returned exit 0. The browser click-through and production rebuild were not yet done then. Dev logs also contained Watchpack `ENOMEM` scan warnings; the dev service was stopped. The current production click-through is recorded in the section above.

An earlier authorized GET audit returned 69 Registry records with pagination metadata (`limit=2`, `page=1`, `total_pages=35`, `total_count=69`): 26 agents, 3 teams, 2 workflows, 27 tools, 9 functions, 1 model, and 1 db. No record names, IDs, or metadata values were saved. The new browser screenshot was captured and visually inspected in tool output; no supported screenshot file API wrote it to `docs/screenshots/`.

For iterative UI work, [docker-compose.ui-dev.yml](../docker-compose.ui-dev.yml) reuses the local UI image's installed dependencies and bind-mounts `agent-ui-delivery/src` into `/ui/src` for `next dev`. Docker inspect confirmed the source mount and Next 15.5.18 reached Ready. Port 3002 failed CORS because AgentOS only allows localhost port 3000; the dev service was moved to port 3000 without widening CORS. Direct AgentOS reads from the mounted dev page stayed at Loading in the in-app browser, so this is an established build-free edit loop but not yet a verified dev API path. The dev service was stopped and the existing production image restored without rebuilding.

### 2026-11-22 Native Evals UI and button contrast recheck (image 9d41 checkpoint)

At this checkpoint, Agent UI image `sha256:9d41d8585e5e3828a11217bd638589789df10529278eb06539001f8ceb20f245` was running beside AgentOS 3.2.1 (`sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`). Docker production build completed Next compilation, lint, TypeScript checks, and static generation. The later image `439a8735…` adds the Registry records panel; see the current checkpoint above.

The ChatGPT in-app browser showed the new Observability → Evaluations view with the user-entered Token masked and a selected database. Authenticated `GET /eval-runs?limit=10&page=1` returned HTTP 200 with zero rows and pagination metadata (`page=1`, `limit=10`, `total_pages=0`, `total_count=0`). The UI displayed a successful empty state, an empty detail prompt, and a Langfuse note that no verified dataset run is available; it did not start an evaluation. A visual review caught a low-contrast default Filter button. Evals, Traces, Metrics, and Knowledge submit buttons now use the outline variant; the rebuilt Evals Filter appears dark with readable text. The browser screenshot was captured and inspected in tool output, but no supported API wrote it to `docs/screenshots/`.

### 2026-11-22 continuation recheck (image `3e55f72…`; historical)

At this historical checkpoint, Docker inspect showed `factory-agent-ui` (`sha256:3e55f721286f3e9b0383d0447e43d323e92eab0a1c65a87e57d93900886f843c`) and `factory-agentos` (`sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`) running. From inside the UI container, `GET /api/integrations/status` returned HTTP 200 with Langfuse, Gateway, and Backstage all at HTTP 200; the response contained only service IDs, status codes, and timestamps. In ChatGPT's in-app browser, the user-entered Token remained masked on the older `336c9a8…` page, where the protected System data had loaded. Image `3e55f72…` was a separate no-Token tab, showing 401 for protected routes and 200 for the three health probes. That page was captured and reviewed in browser tool output; this browser tool has no supported file export to save the image under `docs/screenshots/`. The later images `0052fa…`, `c2f78c7…`, `a22fbf8…`, and `7fa925d…` are historical; the current image `1d2e02e…` is documented at the top of this section.

Image `3e55f721…` 是較早的 production checkpoint：Docker build／deploy／inspect 成功，AgentOS `/health` 為 HTTP 200，`/openapi.json` 有 94 paths／135 operations 和 `/factory/catalog`。主要授權資料驗收先在 image `8f126975…` 完成；`4f57e9…` 加入 Sidebar Escape／focus-return，`bab1260…` 加入 endpoint 切換隔離，`7809386…` 修正初始化請求，`3e55f72…` 加上外部健康探測與管理路由 status checks。Agno DB health 也已由 Docker runtime 複核。Image `0052fa…` 是前一個 image，最新 `c2f78c7…` 見本節最上方。

| 範圍 | 3.2.1 驗收結果 | 證據／限制 |
| --- | --- | --- |
| Previous Docker deployment (`c2f78c7…`, superseded) | 該 checkpoint 的 Agent UI container 為 `running`，image ID `sha256:c2f78c7b237b203bbfcd5bbbd9c9dbb5651cc94b97d237c05a1a97483eb88ec2`；AgentOS 為 `cletus/agno-agentos:3.2.1`、image ID `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`。 | 當時 Docker CLI 確認三個 POC containers 同屬 `agno-factory-local` project；UI port 3000、container-local `GET /` 回 200。該 image browser 覆驗搜尋、Metrics、Overview、System；Registry filtering 在前一 image `0052fa…` 驗收。現行部署見本節上方 `1d2e02e…` checkpoint。 |
| Native AgentOS Evaluations | Read-only `GET /eval-runs?limit=10&page=1` 回 200、0 rows；meta 為 page 1、limit 10、0 pages、0 total. ChatGPT browser UI 顯示成功空狀態，提供 eval type、component type／ID、model ID 篩選、分頁與 run detail 入口。 | Detail JSON 預設收合；沒有資料可驗非空列、score／reason 或 run detail。Langfuse traces 存在但 datasets API 回 0，故無 A/B dataset run／score／trace correlation 可驗；沒有啟動評估或模型。截圖僅在 browser tool output，未存 repo。 |
| Dark-theme submit action contrast | Filter buttons in Evals and Traces, Load metrics, and Search knowledge now explicitly use the outline variant. | Rebuilt image `9d41d8…` was loaded in ChatGPT in-app browser; the Evals Filter rendered with a dark background and readable label. The Auth Token remained masked. |
| Targeted 3.2.1 GET route audit | No Authorization：`/health` 回 200；`/config`、`/agents`、`/factory/revision`、`/factory/catalog`、`/approvals`、`/components`、`/queue`、`/schedules`、`/service-accounts` 各回 401。 | 帶 Authorization 的 GET 抽查與計數已列於[API 契約](agentos-api-contract.md#321-targeted-read-only-get-audit-2026-11-22)；沒有呼叫寫入或執行端點，亦未保存 credential／raw detail。 |
| Management routes configuration state | 帶 Authorization 的 `/approvals`、`/components`、`/queue`、`/schedules`、`/service-accounts` 各回 503，response 只記錄有 `detail` 欄位並分類為 configuration-dependent。 | 這些不是成功空列表；沒有可用管理 UI 或項目資料。 |
| Authenticated System UI (image `336c9a8…`; historical) | 使用者在 ChatGPT browser 直接輸入 Token 後，System 頁顯示 health OK、Agno 3.2.1、26 Agents／3 Teams／2 Workflows、Factory revision `bdcc8db58b2161b3`、1 session DB、1 model、0 interfaces。 | `/approvals`、`/schedules`、`/components`、`/queue`、`/service-accounts` 回 HTTP 503；`/registry` status 為 HTTP 200。Token 欄遮罩。截圖在 browser tool output；沒有存 repo 檔，亦未記錄 Token 值。 |
| System management route checks (image `3e55f72…`; historical) | System Explorer 對 `/approvals`、`/schedules`、`/components`、`/queue`、`/service-accounts`、`/registry` 做唯讀 status checks；ChatGPT browser 無 Token 時六項均 HTTP 401，並列 last-checked time。 | 點 Approvals 的 `Recheck` 後該列時間由 `12:59:02` 改為 `12:59:28`；其他五列的時間維持 `12:59:02`，HTTP 401 不變。這證明重查只更新單一路由。status route 不讀 record bodies。 |
| Registry records panel (previous image `0052fa…`) | Image `0052fa5430b7…` shows the read-only panel, type/name filters, pagination, metadata allowlist, and global scope (`/registry` has no `db_id`). | Authorized ChatGPT browser returned 69 records / 7 pages; page 2 differed; type `team` returned 3, name `Governance` returned 1, and Clear restored 69 / 7. |
| External health checks (image `3e55f72…`; historical) | Agent UI Compose network 對 Langfuse `GET /api/public/health`、Gateway `GET /health`、Backstage `GET /healthcheck` 執行獨立唯讀 GET；browser UI 三項均顯示 HTTP 200 及最後檢查時間。 | 同源 `GET /api/integrations/status` 只回 service ID、HTTP status 或通用錯誤、timestamp；不回傳探測服務的 response body。這只證明 Agent UI 容器到健康路由可達。Backstage Catalog API 未登入回 401；Catalog Graph 與 Langfuse project／trace correlation 未驗。 |
| Runtime/System Explorer (previous image `0052fa…`) | ChatGPT in-app browser 實際顯示 AgentOS health `OK`、Agno `3.2.1`、26 Agents、3 Teams、2 Workflows、1 session DB、1 available model、0 interfaces；Factory revision counts 與 AgentOS 相符。 | Image `0052fa5430b7…` 的授權 System 頁也顯示 Registry 69 筆與獨立 HTTP status cards；screen captures are visible in browser tool output, with no supported repo screenshot-file export. Historical `system-explorer-desktop.jpg` remains a 2.9.0 screenshot. |
| Token 安全顯示 | UI Token 欄保持遮罩；只記 API 狀態和摘要，不保存金鑰。 | 畫面截圖中只有遮罩值。 |
| Docker image IDs at the c2 checkpoint | AgentOS 使用 `cletus/agno-agentos:3.2.1`，image config ID `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`；該 checkpoint 的 Agent UI image ID `sha256:c2f78c7b237b203bbfcd5bbbd9c9dbb5651cc94b97d237c05a1a97483eb88ec2`。 | 這是歷史部署狀態；目前 Agent UI image 為本節最上方記錄的 `sha256:1d2e02e…`。 |
| Workflow／Factory counts | UI 顯示 26 Agents、3 Teams、2 Workflows；Factory registry revision `bdcc8db58b2161b3` 與 AgentOS counts 一致。 | 由使用者已在頁面輸入的 Token 載入；未輸出 Token。 |
| F03 Agent／Team model search (image `c2f78c7…`) | ChatGPT in-app browser 375px 搜尋 `factory-09` 後只剩 Testing Agent；model `MiniMax-M3.1-Flash` 命中 26 Agents 及切換清單後的 3 Teams；provider `OpenAI` 也可命中。切換 Agents／Teams 後 placeholder 與列表跟著變更。 | Query 不分大小寫、會 trim，檢查名稱、ID、model name／ID／provider。其他 Agent 詳情欄位和 Team／Workflow 關聯仍未全盤點。畫面留在 browser tool output，未能匯出 repo 圖檔。 |
| Overview／Workflow session deep link | 3.2.1 Docker UI 顯示 26 Agents、3 Teams、2 Workflows、健康 OK、Factory revision 與最近 sessions。從 Overview 開啟 Continuous Improvement Workflow session 後，Runs 選到同一 session 與 `COMPLETED` run，顯示 6 step results／10 executor runs。 | Image `8f1269…` 的 ChatGPT in-app browser 375×844 資料驗收中，Overview URL 保留具名 `overview_db`，Runs 顯示同一 session/run；document/body 寬 375px。前一 image `bab1260…` 重新在 375×844、300×675 切過九個工作區，因 Token 不持久化而顯示 401／未授權狀態；本次覆驗其窄版 layout，未重載上述資料數字。 |
| Overview URL／reload／Back | 具名 `overview_db` reload 後保留選取；由 Workflow Runs 回 Overview 時 query 移除舊 session／run/component/db/agent filters；Browser Back 還原原 session、run、DB 與 `COMPLETED` run detail。 | Token 不在 reload 後持久化；重新輸入後資料來源重新載入。Overview 桌面截圖於本輪 browser tool output 擷取，沒有另存 repo 檔案。 |
| Overview independent Retry／fault isolation | 無 Token 時 Factory revision、Recent sessions、Registered components 各自顯示 401／Retry；final reload 後 health 與 info 成功而受保護來源獨立 401。隔離 mock 另驗 403、503 Retry、socket drop→502 Retry、200 empty、loading 與 slow DB A→fast DB B race。 | Final production reload 顯示空的受保護卡片且 Session database selector 留在畫面。成功空狀態只以 mock 驗，不代表真實部署有空 sessions。錯誤 Retry 不清除其他來源。 |
| Runtime tool parameter schema | 最新 Docker UI image `sha256:8f126975d3f2ac3f600f30604607996f16c63c2e0edd5054eb835bdac570feff` 的 Tools 目錄搜尋 Testing 後列出 4 個 Runtime tools；四張卡片的 `Parameter schema` 均成功展開。`load_work_item_context` 顯示 object schema、4 properties 及 `required: work_id`。 | ChatGPT in-app browser 375×844 下主內容寬 323px；schema disclosure 可展開。Token 僅遮罩；畫面顯示在 browser tool output，尚無 repo screenshot file。 |
| F06 Tools／Skills／Models catalog | Tools 由 `/config` 的 29／29 runtime components 提供 108 tools，卡片含來源種類／ID、endpoint、tool identity 和 schema。Skills 顯示完整 Factory snapshot 的 14 skills、instructions 及所有反向 Agent references；`model-usage-cost` 找到 Optimization／factory-19 和 Cost Control／factory-27，點擊正確選取 Cost Control。Models 顯示 `/config.available_models` 的 1 個 MiniMax-M3.1-Flash／OpenAI，並列出 29 個 runtime references。 | Image `8f1269…` 的三個目錄都於 375×844 驗收；Tools／Skills／Models 主內容寬 323px，長 Skill 和 Agent reference 在欄內換行。前一 image `bab1260…` 在 375px／300px 對九個工作區覆驗，Tools／Skills／Models 無水平溢位。`/factory/catalog` 在 live OpenAPI 有 operation；無 Authorization 的 Docker request 回 401。3.2.1 `GET /models` 回 404，且可用 model response 沒有額外 public parameters，UI 明確呈現未提供。截圖顯示於 browser tool output，尚無 repo screenshot file。 |
| P1.1 independent detail failure / retry | 本機合成 AgentOS fixture：`GET /factory/agents/factory-404` 回 404、`GET /agents/factory-404` 回 200；Retry Factory 後計數 1→2，runtime 維持 1。`GET /factory/agents/runtime-404` 回 200、`GET /agents/runtime-404` 回 404；Retry runtime 後計數 1→2，Factory 維持 1。 | Browser 中各自顯示來源錯誤／Retry，另一來源的成功詳情保留。fixture 沒有 OS Token，所有資料為合成值；只驗 UI 行為，不等同正式 AgentOS 的資料／auth contract。 |
| Sidebar init deduplication | 切換至 synthetic endpoint 後，fixture counters 顯示 `/health=1`、`/teams=1`、`/agents=1`；無快速重複初始化。 | 這筆計數來自匿名 loopback fixture，非 AgentOS telemetry；UI 已恢復 `http://localhost:7777`，Token 為 `NO TOKEN SET`。 |
| AgentOS operational metrics | Image `8f1269…` 上唯讀 `GET /os/metrics/{latency,models,runs,sessions,tokens,users}` 實查：latency／runs／sessions／tokens 各回 8 筆日資料，models 回 1 筆；各成功資料端點的回應都含其彙總欄位。Users 回 503，detail 為 `User metrics not available: pass a user_directory to AgentOS to enable this feature.` | 日期區間與適用的 `db_id` 由 UI 傳入。Users 端點不接受 DB 篩選。Observability Metrics 六張卡逐來源顯示狀態與 Retry；沒有列個人 user data，也沒有估算 cost。前一 image `bab1260…` 保留同一 Metrics 程式碼；reload 後 NO TOKEN SET 的 401 亦實際顯示。 |
| FileSystem and Media read routes | Authenticated FileSystem GET sampling: unscoped `/filesystem/files?page=1&limit=1` returned 200 with empty entries; scoped calls for `agent_id=factory-09` to entries/files/search/content all returned 404, `This agent does not have a filesystem`. Missing namespace/agent_id returns 400 on the scoped-required operations. | The unscoped empty response is not proof of a configured empty filesystem. Existing session-list response shape did not expose a media key; Media GET with an existing session and an unavailable key returned 503, `Media storage is not configured on AgentOS`. No media was fetched. OpenAPI response refs and params are in [API contract](agentos-api-contract.md#321-live-tag-family-routeconfigauthdata-crosswalk-2026-11-22). |
| F12 failure-rate and empty-range behavior (image `c2f78c7…`) | `2026-11-17` 單日 `/metrics` 回 1 row、1 Workflow run/session、token total 為明確的 0；`/os/metrics/runs` 回 1 run、success rate 100%，UI 顯示 0% failure。`2026-11-18` `/metrics` 無 daily rows，summary counts/tokens 為 0；runs endpoint 回 0，UI failure rate 為 N/A。 | 375px 下 `innerWidth`、document/body `scrollWidth` 均 375px。當時尚無真正 failed／0%-success run、missing-field fixture 或日期 source check；後續的 missing-field／synthetic-failure fixture 與 inclusive date-boundary 證據見本文件開頭。真實 failed run 仍無可用樣本。初次 DB options 載入顯示 `Failed to fetch`；Refresh 後成功，沒有觀察到 HTTP status，未注入網路故障。 |
| External service health | 2026-11-22 本機 Langfuse web／worker 與相依服務 running；`GET http://127.0.0.1:3001/api/public/health` 回 `200 {"status":"OK","version":"3.227.1"}`。AgentOS 啟動日誌顯示 `Langfuse OTel tracing enabled`。 | 這只證明服務健康及 exporter 初始化。Langfuse UI 顯示 Sign in；project／credentials／實際 trace 配對未核對，沒有執行新模型 run。 |
| Backstage Catalog／Graph | 2026-11-22 Guest Catalog API 有 48 entities：45 Components（26 Agents、3 Teams、2 Workflows、14 Skills）、1 Group、1 System、1 Location；共 366 relations，沒有 unresolved targets。將 `page:catalog-graph` root 設為 `system:default/ai-factory` 後，ChatGPT browser 的 `/catalog-graph` 顯示 Agents、Teams、Skills、Software Delivery、Continuous Improvement 等 nodes 和 relations，HTTP 200。 | Graph 空白問題已修正；config 以唯讀方式掛載到 Backstage。Browser screenshot 已在 tool output 擷取與目視檢查，未另存 repo。這不驗證 Langfuse trace／run 關聯或外部服務 outage isolation。 |
| Gateway report entry | 本機 `agno-gateway` 已啟動；ChatGPT in-app browser `GET http://127.0.0.1:7778/health` 回 `{"status":"ok"}`，`GET /report` 回成功 HTML。報告 title 為 `PAY-482 · Workflow 執行報告`，內容日期 2026-11-14，宿主檔案 `swarm-output/native-report.html` 為 1,286,635 bytes。 | 只驗既有報告可讀，不重跑 workflow／model，也不宣稱報告是當日新生成或包含可驗的 live Langfuse trace。Gateway／Langfuse／Backstage 目前為本機 Compose service。 |
| Earlier Overview narrow checkpoint (image `8f1269…`) | Image `8f1269…` 在 ChatGPT in-app browser 375×844 顯示 26 Agents、3 Teams、2 Workflows、5 recent sessions、health OK、Agno 3.2.1 與 Factory revision；URL 保留具名 `overview_db`。 | 資料驗收時 `innerWidth=375`、document/body scroll width `375px`；`main.clientWidth/main.scrollWidth=334/334px`。前一 image `bab1260…` 在 375×844 和 300×675 對 Overview、Chat、Workflows、Agents、Runs、Tools、Data、Observability、System 九個工作區逐一覆驗：兩種尺寸 document/body 均與 viewport 等寬；主內容分別寬 323–334px、248–259px，無水平溢位。300×675 是縮放尺寸代理，不是實際 125% zoom。 |
| Image `7809386…` Overview narrow checkpoint | Image `sha256:7809386…` 的 Overview 在 ChatGPT in-app browser 以 375×844 及 300×675 CSS viewport 載入；`innerWidth`、document `scrollWidth`、body `scrollWidth` 分別為 375px／375px／375px 及 300px／300px／300px。Health 為 OK；Factory、sessions、components 顯示各自 401／Retry。 | 此 checkpoint 為無 Token 狀態，不代表 image `3e55f72…` 新增 System cards 的窄版覆驗。新 image 只於 1280×720 桌面畫面檢查。截圖未寫入 repo。 |
| Token handling | 使用者在 ChatGPT browser 的 Agent UI Auth Token 欄位輸入本機 key；System 顯示遮罩並成功載入設定，文件只記錄非敏感狀態與 counts。 | 沒有讀取、抄錄或輸出 key。image `3e55f72…` 的獨立分頁未設定 Token；之後 image `0052fa…` 驗 Registry 清單，本輪 image `c2f78c7…` 也在此 ChatGPT browser 授權覆驗 System 與其他頁，見本節最上方。Browser auto-review 對額外 loopback bridge 的拒絕仍記錄為安全限制，沒有再使用該 bridge。 |
| Compact sidebar keyboard and focus | 前一 image `bab1260…` 在 300×675 viewport 展開抽屜後按 Escape，側欄收合且焦點回到 `Expand sidebar`；點抽屜外背景與選取 Tools 也會收合並還焦點至同一按鈕。由 Collapse sidebar 按 Tab 至 Overview、再按五次 Tab 到 Tools、Enter 切頁成功。 | `document/body=300px`；九個工作區主內容沒有水平溢位。此 CSS viewport 是 375×844 螢幕 125% zoom 的尺寸代理，不能作為實際瀏覽器 zoom 驗收。完整跨頁 Tab 順序與關閉詳情焦點仍待驗。 |
| Endpoint switch isolation | 前一 image `bab1260…` 的 sidebar endpoint change 清除 runtime Token、Agent／Team／session／message／model cache 與 endpoint-bound URL query，並 abort active stream／初始化讀取。最新 image 在 ChatGPT in-app browser 對 synthetic Agent 發送 `POST /agents/abort-fixture-agent/runs`：未切換 endpoint 的控制組如預期顯示 `late-fixture-marker`；第二次在 `RunStarted` 送達後立即切換至另一 loopback endpoint，fixture 延遲 10 秒再嘗試送 late marker。 | 切換後立即回到空白新聊天；延遲窗口過後主畫面仍沒有 late marker。fixture 總計 2 次 POST／2 次 late write attempt／0 次捕捉到 disconnect。沒有 callback instrumentation，故只確認切換後畫面未顯示晚到資料，不能斷言 callback 未被呼叫、TCP 中止或真實 AgentOS／模型串流。已還原 `http://localhost:7777`，Token `NO TOKEN SET`；Health OK，Factory、sessions、components 分別顯示 401／Retry。 |
| Session compactions | 現有 Workflow session 的 `GET /sessions/{session_id}/compactions` 回 200 空 array；Runs detail 顯示成功 empty state。 | 無 compaction records，因此尚無實際 compaction detail 可展示；UI 不生成不存在的 summary／archived messages。 |
| Docker Hub image | 公開 repository `cletus/agno-agentos:3.2.1` 的匿名 metadata API 顯示 `is_private=false`；tag 及 linux/amd64 manifest 可讀。 | Manifest digest：`sha256:6a13d301661dcef023c1d7d0d5264cd369a68c1cca4cb362698ba6749e77df70`。 |
| Compose image source | 預設 Compose 設定使用 `cletus/agno-agentos:3.2.1`；`docker compose pull agentos`、重建 container 後 `factory-agentos` 顯示相同 image tag 且容器內 Agno 版本為 3.2.1。 | 本 POC 仍需 repository checkout，因 Compose 從 checkout 掛載 Factory definitions、workflow handlers、scenario fixtures 與 integration source。 |
| Per-view URL allowlist | Runs → Overview 清除舊 `session_type`、`component_id`、`session_id`、`run_id`、`db_id`、`agent` 等查詢，保留 `view=overview` 與所選 `overview_db`；Browser Back 還原先前 Workflow session／run。Runs → System 的 URL 為 `?view=system`，待 config/catalog 等來源 hydration 後仍保持乾淨。 | 以 ChatGPT in-app browser 實際切頁並觀察 canonical URL。這驗證 UI query state 清理，未涵蓋所有外部 deep link 錯誤情境。 |
| Image `7809386…` mobile detail checkpoint | image `sha256:7809386e…` 在 ChatGPT in-app browser 375×844 載入 Agents 深連結；Factory／runtime 雙 401 錯誤卡各自顯示 Retry，過期 ID 保留在詳情標題。375px 畫面與 300×675 畫面截圖已在工具輸出。 | 375px 目視確認錯誤卡垂直排列、無可見水平溢位；300px 僅記錄截圖，未取得新 image 的 document/body 寬度數值。上一版 image `bab1260…` 的九工作區 375/300 測量仍按原 checkpoint 記錄，不冒稱本輪重測。 |
| Narrow viewport | Image `8f1269…` 在 ChatGPT in-app browser 實設 `375×844`；document/body 寬 375px；Overview 主內容 client／scroll 寬 334px，Runs／Tools／Skills／Models 約 323px，Observability Metrics 約 263px。前一 image `bab1260…` 在 375×844 與 300×675 覆驗九個工作區，均無水平溢位。Image `c2f78c7…` 再於 375px 覆驗搜尋、Metrics、Overview、System；Metrics 寬度 375px 無溢位。 | System 無 Token 狀態在 `8f1269…` 驗過；前 image `0052fa…` 授權 System／Registry 也量得 375px。實際 125% browser zoom 與完整鍵盤流程仍未驗。 |
| Screenshot artifact | Earlier screenshots captured in the ChatGPT in-app browser include Overview, Runs, Tools／Testing schema, Skills, Models, Metrics, System, 401／Retry, endpoint switch, Agent detail, Registry and Workflow. | The browser screenshot API does not expose repository file export; no whole-computer screenshot was taken. The last three screenshots in this earlier batch were desktop-size because that batch's viewport override did not take effect. Later 375px Workflow evidence is recorded above. |

## Historical verification evidence (Agno 2.9.0 UI checkpoints)

以下內容記錄升級前的既有 UI 驗收結果與畫面；不代表 AgentOS 3.2.1 新 endpoint 或新版本的窄版驗收。

## 驗收結果

| 範圍 | 驗收結果 | 證據 |
| --- | --- | --- |
| Docker UI 實際載入 | `http://127.0.0.1:3000` 顯示 Docker 建置的 Agent UI；資料從同一 Compose project 的 AgentOS 載入。 | [Software Delivery UI](screenshots/workflow-software-delivery.jpg) |
| Workflow 設計 | Software Delivery 共有 22 steps、11 agents、1 team；revision `bdcc8db58b2161b3`。Condition True/False 分支、Parallel Verification 子群組及 Agent 節點都可讀。 | [Workflow overview](screenshots/workflow-software-delivery.jpg) · [Parallel branches](screenshots/workflow-parallel-verification.jpg) |
| 第二條 Workflow 路徑 | Continuous Improvement 的 Workflow 可選取 Observability Team，查看 Team 資訊與成員。 | [Continuous Improvement + Team](screenshots/workflow-continuous-improvement.jpg) |
| Agent 詳情 | Testing Agent 可讀角色、摘要、I/O、Skills、完整 instructions、模型供應商／名稱、整合與 runtime tools。 | [Agent definition](screenshots/agent-testing-details.jpg) · [Agent runtime](screenshots/agent-testing-runtime.jpg) |
| 原始完整設定 | Factory registry 與 AgentOS component detail 有各自的 JSON disclosure，能檢視排版卡片尚未涵蓋的原生欄位。 | [Full Factory definition](screenshots/agent-testing-full-factory.jpg) · [Full AgentOS response](screenshots/agent-testing-runtime-raw.jpg) |
| Team 詳情及成員導覽 | Observability Team 可讀 instructions、coordinate mode、模型、delegate tool、四名成員及 AgentOS runtime member IDs；點選成員可前往 Agent 詳情。 | [Team definition](screenshots/team-observability-details.jpg) · [Team runtime](screenshots/team-observability-runtime.jpg) · [Member Agent](screenshots/team-member-agent-details.jpg) |
| Team 原始完整設定 | Team 的 Factory definition 和 AgentOS runtime JSON 可分別展開。 | [Full Team Factory definition](screenshots/team-observability-full-factory.jpg) · [Full Team AgentOS response](screenshots/team-observability-runtime-raw.jpg) |
| Token 重載行為 | 重載後回到 `NO TOKEN SET`，確認 Token 沒有持久化；依使用者授權，從本機 `.env` 恢復後由 UI 重新載入資料。 | [NO TOKEN SET after reload](screenshots/no-token-after-reload.jpg) · [Workflow 401 without token](screenshots/no-token-workflow-401.jpg) |
| Chat Sessions 成功清單 | Token 有效時側欄載入 7 筆既有 Agent Sessions。 | [Sessions loaded before layout fix](screenshots/chat-sessions-375px-before-fix.jpg) |
| Chat Sessions 認證錯誤 | 清除 Token 後 UI 清楚顯示 `AgentOS returned 401 Unauthorized` 與 Retry。 | [401 and Retry at 375px](screenshots/sessions-401-retry-drawer-375px.jpg) |
| 行動版側欄 | 375px 展開側欄改為浮層抽屜，背景遮罩下 Workflow 主欄仍維持完整寬度；收合後回到圖示導覽。 | [Open overlay drawer](screenshots/workflow-sidebar-drawer-open-375px.jpg) |
| Chat 窄版修正 | 375px welcome 標題折行，輸入框仍在可見主畫面內。 | [Chat welcome after fix](screenshots/chat-welcome-375px-after-fix.jpg) |
| Workflow Runs list | 375px 下可選 Workflow、瀏覽 Software Delivery 的 13 筆 sessions，分頁為每頁 5 筆／共 3 頁，選取 session 後列出 Workflow runs。 | [Workflow Runs session list](screenshots/workflow-runs-list-software-delivery-375px.jpg) |
| Workflow run detail | 實際 run detail 顯示狀態、step result／executor／event 數、pause 狀態、Workflow step results；完整 output 與原始 run response 可展開。 | [Workflow run details and steps](screenshots/workflow-run-details-software-delivery-375px.jpg) |
| Agent Runs | `sdlc-ticket-agent` 取得 7 筆 Agent sessions；抽樣 run `COMPLETED`，detail 顯示 6 messages、2 tool calls、metrics 與 Agent run data disclosures。 | [Agent run detail](screenshots/agent-runs-375px-details.jpg) |
| Team Runs | Observability Team 取得 1 筆 session、5 筆 Team runs；抽樣 run `COMPLETED`，detail 顯示 messages、工具／events 的回應狀態及 Team run data disclosures。 | [Team run detail](screenshots/team-runs-375px-details.jpg) |
| 有資料／空資料區分 | Governance Team 的 sessions endpoint 成功回傳 0 筆，UI 顯示 `No team sessions found for this component.`，沒有錯誤或假 session。 | [Empty result at 375px](screenshots/team-runs-empty-200-375px.jpg) |
| Runs 401 | 清除 Token 後 Runs component query 顯示 `AgentOS returned 401 Unauthorized` 與 Retry；重新由本機 `.env` 恢復授權 key 後資料可讀。 | [Runs 401／Retry at 375px](screenshots/runs-401-375px.jpg) |
| 三類 selector／Workflow 回歸 | 新版 UI 375px 顯示 Session type、Workflow selector、13 筆 session；run detail 仍顯示 Workflow step results。 | [Workflow selector and sessions](screenshots/workflow-runs-list-three-types-375px.jpg) · [Workflow run detail](screenshots/workflow-runs-detail-three-types-375px.jpg) |
| Runs DB filter（375px／desktop） | Database selector 從 AgentOS `/config.session.dbs[].db_id` 與元件清單 `db_id` 列出可用範圍。選 `AgentOS default` 移除 URL `db_id` 且資料仍載入；選具名 DB 後 Agent 仍載入 7 筆 sessions。重載後 DB query 保留，重新授權後 Runs 依該 query 載入。 | [375px DB filter](screenshots/runs-database-filter-375px.png) · [Desktop DB filter and run details](screenshots/runs-database-filter-desktop.png) |
| Observability Metrics | 選定 DB、2026-11-15 至 2026-11-21、table `agno_metrics`；AgentOS 回 2 日資料、35 runs、31 sessions 及 989,821 API-reported tokens。UI 顯示日期、範圍及成本未提供。 | [Metrics with DB/table](screenshots/observability-metrics-table-filter-desktop.jpg) |
| Metrics table validation | 選 AgentOS default（未指定 `db_id`）後輸入自訂 table，UI 說明要先選具名 DB，不送無效 API request。具名 DB + table 時的值保存在 URL，重載後重新授權仍恢復。 | [Table requires selected DB](screenshots/observability-metrics-table-requires-db-desktop.jpg) |
| Invalid Metrics table | 具名 DB 下送出不存在的 `codex_missing_table_verification`，AgentOS 回 500；UI 顯示完整狀態訊息與 Retry。API 實際回 500，未預設為 404。 | [Unknown table error and Retry](screenshots/observability-metrics-unknown-table-error-desktop.jpg) |
| Observability mobile layout | Traces 與 Metrics 在 375px 下 document width 都等於 viewport，無整頁水平溢位；篩選／摘要改直向排列。 | [Metrics 375px](screenshots/observability-metrics-375px.jpg) · [Traces 375px](screenshots/observability-traces-empty-375px.jpg) |
| Run → Trace 導覽 | 從真實 Continuous Improvement Workflow run 點 `View traces for this run`，進入 Observability／Traces，精確傳遞所選 Run ID 與 DB。AgentOS `/traces` 和 `/trace_session_stats` 對該 DB 回成功空結果；未把 run steps／其他 HTTP spans 當成 Trace。 | [Workflow Run action](screenshots/workflow-run-traces-link.jpg) · [Trace page filtered by that Run ID](screenshots/observability-run-trace-filter-empty-desktop.jpg) |
| System & integrations | 最新 Docker image 實際載入 AgentOS health／info／config／models 與 Factory revision；顯示 26 Agents、3 Teams、2 Workflows、1 Session DB、0 interfaces、1 model、MCP disabled。Factory revision 獨立呈現。Desktop 已驗；375px／部分來源失敗尚待驗。 | [System Explorer Desktop](screenshots/system-explorer-desktop.jpg) |

### 桌機 Workflow 畫面

![Software Delivery Workflow 與主要分支](screenshots/workflow-software-delivery.jpg)

![Parallel Verification 的 Testing、Security、Reliability 與 false path](screenshots/workflow-parallel-verification.jpg)

### Agent／Team 完整資訊

![Testing Agent 的結構化設定](screenshots/agent-testing-details.jpg)

![AgentOS runtime tools 與未回傳的 Knowledge／Memory 狀態](screenshots/agent-testing-runtime.jpg)

![Observability Team 的設定及成員](screenshots/team-observability-details.jpg)

### 窄版排版

修正前在 470px 時主內容 `clientWidth=202`、`scrollWidth=260`；375px 時為 `107`／`260`，內容確實被固定側欄擠壓。修正後 Sidebar 在 639px 以下自動收合成 40px 圖示導覽列。下表以 DOM 的 `clientWidth`／`scrollWidth` 檢查 document 與主內容區，兩者在測試點均一致，沒有整頁或主內容水平溢位。

| CSS viewport | document 寬度 | 主內容 client／scroll 寬度 | 證據 |
| ---: | ---: | ---: | --- |
| 590px | 590／590px | 538／538px | [590px Workflow](screenshots/workflow-590px.jpg) |
| 470px | 470／470px | 418／418px | [470px Workflow](screenshots/workflow-470px.jpg) |
| 375px | 375／375px | 323／323px | [375px Workflow](screenshots/workflow-375px.jpg) · [Parallel cards at 375px](screenshots/workflow-375px-parallel.jpg) |
| 375px Agent／Team | 375／375px | 323／323px | [Agent list and detail](screenshots/agent-testing-details-375px.jpg) · [Team member details](screenshots/team-observability-details-375px.jpg) |

![375px Parallel Verification branch remains readable](screenshots/workflow-375px-parallel.jpg)

JSON、instructions 和 tool 詳細文字區可在元件內自行捲動；這些是預期的內容區捲動，不是頁面本身發生水平溢位。

Workflow、Agent／Team 的上述窄版證據通過。新版 Docker UI 再以 375px 驗了 Chat welcome、Workflow 分支與 Agent 詳情。手動展開側欄時使用 overlay drawer，不再把主欄擠窄；Chat 標題折行且輸入框保持在畫面內。以下圖由先前的 Docker UI image 實際擷取；本輪最新 Runs 截圖另於下方以 `a0d9069...` 標示：

![Chat welcome at 375px after responsive fix](screenshots/chat-welcome-375px-after-fix.jpg)

![Software Delivery summary at 375px](screenshots/workflow-software-delivery-375px-after-drawer-fix.jpg)

![Parallel Verification agents at 375px](screenshots/workflow-parallel-verification-375px-after-drawer-fix.jpg)

![Expanded sidebar drawer over Workflow at 375px](screenshots/workflow-sidebar-drawer-open-375px.jpg)

![Testing Agent details at 375px](screenshots/agent-testing-details-375px-after-drawer-fix.jpg)

![Testing Agent runtime tools and raw runtime JSON at 375px](screenshots/agent-testing-runtime-375px-after-drawer-fix.jpg)

### Workflow Sessions／Runs（375px）

![Software Delivery Workflow session list and pagination](screenshots/workflow-runs-list-software-delivery-375px.jpg)

![Workflow run status, step results and expandable output](screenshots/workflow-run-details-software-delivery-375px.jpg)

### Agent／Team Runs 與回應狀態（375px）

![Agent run messages and tool-call details](screenshots/agent-runs-375px-details.jpg)

![Team run data disclosures](screenshots/team-runs-375px-details.jpg)

![Successful empty Team-session result](screenshots/team-runs-empty-200-375px.jpg)

![Unauthorized Runs query with Retry](screenshots/runs-401-375px.jpg)

![Workflow selector and session list after adding all three session types](screenshots/workflow-runs-list-three-types-375px.jpg)

![Workflow run detail regression at 375px](screenshots/workflow-runs-detail-three-types-375px.jpg)

### Runs DB 篩選與桌面詳情

![375px Runs DB selector and session list](screenshots/runs-database-filter-375px.png)

![Desktop Runs DB selector and workflow run details](screenshots/runs-database-filter-desktop.png)

### Runs 深連結與排版驗收（Docker image `a0d9069...`）

375px 選取 Agent 後，頁面 URL 同時保留原 Chat 的 `agent` 與 `db_id`，並新增 `view=runs`、`session_type`、`component_id`、`runs_page`、`session_id`、`run_id`。點第 2 頁後重載、重新授權，仍回到第 2 頁所選 Session／Run。

![Agent sessions at 375px after reload](screenshots/runs-deep-link-agent-375px-after-fix.png)

![Restored second Runs page at 375px](screenshots/runs-deep-link-page-2-375px.png)

![Agent session and run detail at desktop width](screenshots/runs-deep-link-agent-desktop.png)

![Agent run data disclosures at 375px](screenshots/runs-agent-data-375px.png)

- 非存在的 `session_id` 留在 URL 並提示該 Session 不在目前 DB／頁面，清單仍可供改選。
- 非存在的 `run_id` 顯示 AgentOS `404 Not Found` 和 Retry；有效 Run 仍可再選。
- 1280px summary cards 採兩欄，`Not returned` 和 `Returned` 不再垂直折字。375px 同樣使用兩欄卡片與可展開 run data。

### Data Explorer checkpoint（Docker image `e05479e...`；目前最新 image 見 Observability 區段）

- Data view 在 sidebar 有清楚入口；375px 下 Memory、Learnings、Knowledge tabs 與 DB selector 可用，卡片不會造成頁面水平溢位。
- 選定 DB 的 `/memories` 與 `/learnings` 都成功回應但沒有 records，UI 呈現成功空狀態及明確文字；這與 HTTP error 分開呈現。Knowledge config 回 404 時，UI 顯示該 DB 未配置 Knowledge instance 並提供 Retry。
- Data URL 使用 `view=data`、`data_type`、`db_id`。重載並重新授權後，頁面仍還原 Data view、Knowledge 分頁及同一 DB。
- 尚未驗有紀錄的 Memory／Learning、Knowledge instance 已配置時的內容清單／搜尋，因此欄位完整性、分頁與來源呈現仍待有資料環境驗收。

![Memory successful empty state at 375px](screenshots/data-memory-empty-375px.png)

![Knowledge not configured at 375px](screenshots/data-knowledge-unconfigured-375px.png)

![Knowledge not configured at desktop width after reload](screenshots/data-knowledge-unconfigured-desktop.png)

### Knowledge Configuration／Content／Search follow-up（2026-11-21）

- [x] 已核對運行容器 image 為 `sha256:e05479e55c3f173d60f7913e1b79d44245daa7fddc0a74f95a256e5d02c4a446`；Agent UI 與 AgentOS 為 running、Agno DB 為 healthy。
- [x] 依使用者先前授權，將本機目前設定的 key 寫入瀏覽器遮罩欄位；第一次 Refresh 仍有 401，重新保存目前 `.env` 設定後 Database selector 正常出現，401 消失。文件及畫面不包含 key 值。
- [x] `GET /knowledge/config?db_id=...` 的 404 顯示「No Knowledge instance is configured for this database.」，同時保留 Configuration／Content／Search 三個分頁。
- [x] `GET /knowledge/content` 的 404 顯示「No Knowledge content endpoint is available for this database.」及 Retry；這是後端目前未提供該端點，不記為成功空內容。
- [x] 在 Search 輸入一般驗證字串並執行唯讀 `POST /knowledge/search`，顯示未配置 Knowledge 提示與 Retry。URL 仍只有 `knowledge_view=search` 等狀態，沒有 query 文字。
- [x] 瀏覽器 375px viewport 的 `window.innerWidth`／document `scrollWidth` 均為 375。Search 輸入、模式及筆數控制改為垂直排列，錯誤卡與 Retry 可讀，無水平溢位。最新 375px Memory、Learnings 仍各為 HTTP 200／0 筆且顯示成功空狀態。
- [ ] Knowledge instance／內容未配置於此 DB，故仍未驗已配置資料的分頁、來源 metadata、搜尋結果及引用連結；不可用合成文件冒充真實 AgentOS 資料。

![375px Search query and stacked controls](screenshots/data-knowledge-search-unconfigured-375px-viewport.jpg)

![375px Search configuration error and Retry](screenshots/data-knowledge-search-unconfigured-375px.jpg)

![Desktop Knowledge Search unconfigured state](screenshots/data-knowledge-search-unconfigured-desktop.jpg)

![Desktop Knowledge Content endpoint unavailable](screenshots/data-knowledge-content-unavailable-desktop.jpg)

![Desktop Knowledge configuration unavailable](screenshots/data-knowledge-config-unavailable-desktop.jpg)

![Latest Docker UI Memory empty state at 375px](screenshots/data-memory-empty-375px-latest.jpg)

![Latest Docker UI Learnings empty state at 375px](screenshots/data-learnings-empty-375px-latest.jpg)

### Historical System Explorer（Agno 2.9.0 UI image `1a182c1...`，歷史畫面）

- [x] Docker inspect 確認 `factory-agent-ui` 使用 `sha256:1a182c1...` 且 running；`factory-agentos` running，`factory-agno-db` healthy。
- [x] 重載 `http://127.0.0.1:3000` 後確認瀏覽器載入最新 System Explorer；依使用者既有授權重新填入本機 Token 後，`GET /health`、`GET /info`、`GET /config`、`GET /models`、`GET /factory/revision` 均成功。健康 OK，Agno 2.9.0，26 agents、3 teams、2 workflows、1 session DB、0 interfaces、1 model；Factory revision component count 與 AgentOS config 相同。
- [x] 目視檢查桌面版：deployment、registered components、Factory registry snapshot、session storage、models、interfaces 及 external integrations 分卡呈現；Factory revision 可在 `/config` 來源失敗時獨立顯示。Agents／Teams／Workflows 的詳細清單為可展開區塊。
- [x] 外部整合沒有健康檢查結果時顯示 `NOT CHECKED` 中性狀態，不顯示綠色 Loaded；外部 gateway／Backstage／report 健康仍待另驗。
- [x] 截圖已覆蓋本地 Token 欄位，但只顯示遮罩，沒有憑證或完整 config。[System Explorer Desktop](screenshots/system-explorer-desktop.jpg)
- [ ] 尚未在 375px viewport 驗收 System Explorer，也未注入單一 API 來源錯誤以確認成功卡片保留；外部 Gateway／Backstage／report／Langfuse 健康需另行整合驗收。F16 因此仍未整體完成。

![Docker Agent UI 的 System Explorer 桌面畫面](screenshots/system-explorer-desktop.jpg)

### Observability Explorer（前一個已驗 Docker image `25d2e4b...`）

- [x] Docker inspect 確認 `factory-agent-ui` 使用 `sha256:25d2e4b...` 且 running；AgentOS running、Agno DB healthy。
- [x] Metrics 頁選定 DB 與實際 PostgreSQL table `agno_metrics`，唯讀 `GET /metrics?db_id=…&table=agno_metrics&starting_date=2026-11-15&ending_date=2026-11-21` 回 200、2 日 rows；總覽 35 runs、31 sessions、989,821 tokens。API 不回成本欄位，因此 UI 說明不提供／不估算。
- [x] DB selector 切至 AgentOS default 時移除 `db_id`；如仍填 table，顯示 `Select a specific database before choosing a table.` 並避免送出不合法查詢。切回具名 DB 後 table 查詢有效，query 狀態可 reload 恢復。桌面證據：[Metrics 實際資料](screenshots/observability-metrics-table-filter-desktop.jpg)、[table 需要具名 DB](screenshots/observability-metrics-table-requires-db-desktop.jpg)。
- [x] 以具名 DB 輸入不存在的 table `codex_missing_table_verification`，UI 顯示 `AgentOS returned 500 Internal Server Error` 與 Retry。這是 AgentOS 對此錯誤 table 的實際結果；證據：[Unknown table error and Retry](screenshots/observability-metrics-unknown-table-error-desktop.jpg)。
- [x] 從真實 Workflow run detail 點擊 `View traces for this run`，確認導覽設定 `view=observability`、`observability_view=traces`、精確 `trace_run_id`，並保留 `db_id`。Trace filter 使用該 run ID；AgentOS 回成功但 0 traces，`/trace_session_stats` 也回 0 sessions with traces。畫面：[Run detail 與按鈕](screenshots/workflow-run-traces-link.jpg)、[Trace 精確 run filter／空結果](screenshots/observability-run-trace-filter-empty-desktop.jpg)。
- [x] 以 375px viewport 驗證 Metrics／Traces，`window.innerWidth` 與 document `scrollWidth` 都為 375；沒有水平溢位。現有畫面：[Metrics 375px](screenshots/observability-metrics-375px.jpg)、[Traces 375px](screenshots/observability-traces-empty-375px.jpg)。桌面完整資料：[Metrics desktop](screenshots/observability-metrics-table-filter-desktop.jpg)、[Trace empty desktop](screenshots/observability-traces-empty-desktop.jpg)。
- [ ] 此 Agno DB 沒有原生 Trace，因此不能驗有資料的 Trace detail、span hierarchy、input/output 和正向 Run-to-Trace 關聯。等待有真實 Trace 的 fixture 後再補；不以合成 span、Workflow steps 或 Langfuse HTTP spans 冒充。

## Docker 與建置證據

- 歷史 System／Registry checkpoint image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 已 Docker build／部署；其 patch apply、Next compile、lint、TypeScript 與 static generation 通過，ChatGPT browser 曾讀取 26 Agents／3 Teams 及 Registry records／filters／pagination。其後 image `c2f78c7…` 的搜尋、Metrics、Overview、System 畫面記錄於本文件上方歷史 checkpoint；此處的歷史 build/runtime 記錄不代表目前部署，目前 image `1d2e02e…` 見本節最上方。
- 歷史 image `0052fa…` 由 `docker compose -f pocs/agno/docker-compose.yml build --progress plain agent-ui` build，並由 `docker compose -f pocs/agno/docker-compose.yml up -d --no-deps agent-ui` 部署。當時 Docker image ID：`0052fa5430b7`。
- AgentOS 的已知 Factory 與元件資料 API 實測：缺 Token 為 401，已知 ID 為 200，未知 Workflow ID 為 404，版本 revision 一致；UI 在使用者授權本機 key 後讀到 26 Agents、3 Teams、2 Workflows。
- Docker build 內完成 lint/typecheck/build；未另外新增或執行程式測試。

### F07 Sessions／Runs（Agent、Team、Workflow 首輪唯讀切片已驗）

- [x] `getAllSessionsAPI` 會對 HTTP 401／404／其他非成功狀態及網路錯誤丟出錯誤，不再回傳空資料偽裝成功。
- [x] Chat 側欄 Sessions 面板的程式碼加入錯誤分支與 Retry 控制，production build 通過。
- [x] Chat Sessions 有效 Token 成功載入 7 筆紀錄；新 Runs Explorer 以 Workflow 篩選取得 Workflow sessions，顯示 total、page、每頁筆數、session、run list 與 detail。
- [x] 375px 實測清除 Token 後 Sessions 顯示 `AgentOS returned 401 Unauthorized` 與 `Retry`；畫面見 [401／Retry](screenshots/sessions-401-retry-drawer-375px.jpg)。
- [x] 依使用者明確授權從本機 `.env` 恢復 Token；UI 顯示遮罩，重新載入 Agent／Workflow／7 筆 Sessions。
- [x] 375px Docker UI 實際載入 Agent 7 sessions、Team Observability 1 session／5 runs、Software Delivery Workflow 13 sessions／每頁 5 筆共 3 頁；Workflow 切至第 2 頁後仍會重新讀取 runs。
- [x] Agent run detail 顯示 `COMPLETED`、6 messages、2 tool calls、metrics；Team run detail 顯示 `COMPLETED` 與 message/tool/event disclosures；Workflow run detail 顯示 `COMPLETED`、2 step results、0 executor runs、0 events、Not paused。
- [x] Governance Team 的 0 筆成功結果顯示空狀態；清除 Token 後 AgentOS 回 401，Runs UI 顯示 `AgentOS returned 401 Unauthorized` 和 Retry。依使用者授權由本機 `.env` 恢復 key，瀏覽器只顯示遮罩。
- [x] DB selector 顯示 `/config.session.dbs[].db_id` 及元件 `db_id`；選回 AgentOS default 移除 query 後仍有 Workflow session，選具名 DB 後 Agent 仍有 7 sessions。重載後 query 保留，重新授權後 Runs 仍依所選 DB 載入。375px、1280px 視覺證據已保存。
- [x] Desktop Runs 詳情版面與資料卡已驗，見 [Desktop DB filter and run details](screenshots/runs-database-filter-desktop.png)。
- [x] Runs 深連結：`view`、type、component、page、session、run 選取寫進 URL；Agent page 1／page 2 重載並重新授權後還原，原有 Chat `agent` 和 DB `db_id` 保留。
- [x] 過期 Session 顯示 not-found 提示並保留清單供改選；過期 Run 顯示 AgentOS `404 Not Found` 和 Retry。有效 Run 可再選取。
- [x] 1280px summary cards 改成兩欄且文字可讀；375px Runs summary 和 Agent Run data disclosures 可瀏覽，證據見本節上方截圖。

#### F07 Runs isolated recovery and deep links

- [x] 隔離 Docker fixture 的 Runs network recovery：synthetic `/sessions` 第一次 socket drop，same-origin UI proxy 顯示 `502 Bad Gateway` 與 Retry；按 Retry 後第二次回 `200` empty list，UI 轉成功空狀態。fixture 無 production Token、資料讀寫或模型呼叫。
- [x] ChatGPT in-app browser 直接載入 Runs deep links：所選 DB 為 `fixture-db-slow-a`、`session_id=fixture-fast-b-result` 時，DB selector 保留 slow-a，清單顯示 `Slow A result` 並說明所選 session 不屬於目前 DB／頁面；`component_id=missing-agent` 時顯示 `Agent not found` 與選擇其他元件提示，不顯示 stale session/run detail。瀏覽器畫面已在工具輸出擷取並檢視；沒有受支援的 screenshot repo export API，故不新增圖檔。
- [x] 上述深連結驗收到 Chat initialization 原會用 Chat component DB 覆寫 Runs 的 `db_id`。`useChatActions` 現在只在 Chat view／未指定 view 時套用 Chat component DB；Agent UI bind-mounted fixture 的重載與 DB deep link 驗收通過，容器內 `pnpm exec tsc --noEmit` 通過。當時（2026-11-22）修正已同步至 POC `agent-ui.patch`、尚未部署；2026-11-23 先部署至 `sha256:335cab6…`，後由 `sha256:1d2e02e…` 取代，新 image production 驗收見本文件前段。
- [ ] 真實 Trace 存在時的 Run-to-Trace 正向關聯仍待驗。Run detail 導向精確 Trace run filter 已完成，結果為成功空資料；沒有真實配對 Trace，不用 synthetic span 代替。F07 非空 compaction 也仍待真實資料。詳見上方 Observability 證據。

## 已知缺口與下次接手

- [x] 注入 Factory detail 404 和 AgentOS runtime 404，驗證局部降級、錯誤文字與重試按鈕：2026-11-22 以本機合成 fixture 完成，Retry 只重送失敗來源；合成回應不代表真實 AgentOS 的授權／資料狀態。Overview／System 的逐來源 401 隔離已於本輪另驗，不能代替 detail 404 故障注入。
- [x] Synthetic state 已驗 endpoint 切換會清除記憶體 Token、元件／session／message／model 快取與 endpoint-bound URL query；沒有在 URL 放 Token。
- [ ] 真實 AgentOS／模型 stream abort、callback 隔離與 request-log／記錄中的 Token 洩漏仍待驗；synthetic fixture 的 0 次 disconnect 不能代替真實串流驗收。
- [ ] 驗證實際 125% 瀏覽器縮放，以及尚未覆蓋的 Workflow graph node/details 純鍵盤操作。
- [x] 2026-11-22 current browser 375px：Tab 可遍歷側欄九個工作區，Enter 切至 System 後焦點回到 Expand sidebar；Escape 關閉 drawer 並還原焦點。Runs 頁的 Session／Run／Step controls 可鍵盤聚焦；Enter 開啟與收合 Observability step detail 後焦點留在同一 disclosure。
- [x] Chat welcome／輸入區與 Sidebar 展開狀態在 375px viewport 已實測通過；125% 縮放與鍵盤 focus／Esc 尚未驗。
- [x] 已完成 OpenAPI 全量靜態 operation／schema／tag-family mapping（94 paths／135 operations／164 schemas），並將既有 UI 相關 GET 抽查結果寫入 [API contract](agentos-api-contract.md)。
- [ ] Authenticated runtime 的認證、DB、分頁與錯誤仍未逐 operation 抽查；FileSystem、Media、非空 Trace detail 和其餘未抽樣 GET 待驗。Sessions／Runs、Data Explorer、Observability 已有唯讀頁面；Knowledge／Memory／Learning／Trace detail 的有資料畫面仍待真實 fixture。

接手時先看[實作與驗證紀錄](agent-ui-implementation-log.md)最新狀態，再按[功能計畫 checklist](agent-ui-capability-plan.md)逐項處理。避免重新建置或重拍已列為通過的項目，除非來源程式、Docker image 或 registry revision 已變更。

#### V03 續驗 checkpoint（2026-11-21）

- Data Explorer 最新 Docker image `sha256:030c154bfabb79172395197cdad3e0398cde9b940600e5212d7f6495215ca3cc` 已建置、部署並在 375px／1280px 瀏覽器驗收；Runs 深連結與排版 checkpoint 為前一版 `a0d90694...`，更早的 `69d5abd...`、`1787b49...`、`3ee954...`、`ea5cdf...` 是更早 UI checkpoint。
- Software Delivery 22 steps、11 agents、1 team、Parallel Verification 分支與 Testing Agent 的 Factory／runtime 詳情都可讀；行動版側欄抽屜不壓縮主內容。
- Chat welcome 可折行；Sessions 401 Retry 與 token 恢復後 7 筆 Sessions 均已驗。最新圖連結列於窄版排版與 Sessions 區段。
- Workflow Runs 的 13 筆 Software Delivery sessions、3 頁分頁、run detail 和 2 個已完成 Workflow steps 均由新版 Docker UI 載入；375px list/detail 截圖列於 F07 區段。
- 新版 Runs 已驗 Agent、Team、Workflow、0 筆成功結果和無 Token 401／Retry；截圖列於 Agent／Team Runs 區段。畫面未保存 Token。
- 新增 DB selector，驗 AgentOS default／具名 DB、`db_id` reload 保留；Runs URL 含 view、type、component、page、session、run 並已驗證 reload 恢復。Mobile／desktop 證據見 F07 區段。
- 新增只讀 Data Explorer：Memory／Learnings 空成功狀態、Knowledge 未配置狀態與 reload 後 URL 還原已驗；已保存 375px／桌面截圖。實際有資料與已配置 Knowledge 尚未驗。
- 125% 縮放、鍵盤 focus／Esc 與焦點返回仍待驗，故 V03 維持未完成。

#### 2026-11-22 pre-Registry-authorization System audit (historical; superseded by current checkpoint)

- [x] 當時 ChatGPT in-app browser 的 System 頁顯示 AgentOS 3.2.1、26 Agents／3 Teams／2 Workflows、1 session DB、1 model，Token 保持遮罩。Approvals／Schedules／Components／Queue／Service Accounts 為 HTTP 503；Registry 當時 HTTP 200 但尚未顯示 records 清單。後續 image 0052 的授權 Registry 清單／篩選／分頁已在本節頂部覆驗。外部 Langfuse／Gateway／Backstage 均為 health-only HTTP 200。
- [x] 本次畫面已在 ChatGPT browser tool output 擷取；未寫入 repo，因目前截圖操作沒有可用的 repository file export。
- [x] 較早 Docker CLI named pipe permission denied 已在後續本機 Docker CLI 複核完成：當時 `factory-agent-ui` running，image ID `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967`；AgentOS 3.2.1 未重啟。該 image 已被本節最上方記錄的 `1d2e02e…` 取代。
- [x] 此較早 checkpoint 不改變當時 V03／V05／V06 狀態，也不把 status-only endpoint 或缺資料的畫面標為功能驗收通過；目前狀態以本節頂部 2026-11-23 checkpoint 為準。

#### 2026-11-22 earlier 375px System／Runs checkpoint (viewport was reset then; later set to 375px again)

- [x] 該次 ChatGPT in-app browser viewport override 設為 375×844；System 的部署／元件／storage／models／interfaces／management／external cards 與 Runs session/run detail 均以直向窄版排列，逐段視覺檢視未見水平溢出。該次驗收後曾 reset viewport；後續 image 0052 recheck 又設為 375×844，且使用者 Escape 停止後續操作，目前 override 尚未 reset。
- [x] Runs URL 指向現有 Continuous Improvement Workflow session `ffea1d9d-aad6-4030-b68c-cfb4192b429c`／run `5898977d-3a48-4af6-a0a8-12e618b78724`；回應為 1 session、1 COMPLETED run、6 step results、10 executor runs、0 events、Not paused；compactions 回成功空集合。
- Note：以上只證明該次瀏覽器服務頁；當時 Docker Engine CLI 權限錯誤使 UI image digest 無法核對。後續 Docker CLI 已確認 image ID `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967`；最新窄版結果見文件頂部。
- [x] 實際 zoom 快捷鍵嘗試（Ctrl+Shift+= 兩次）沒有可辨識的畫面尺寸變化，之後以 Ctrl+0 還原；目前 in-app browser 未提供可檢查的 zoom percentage，故實際 125% 仍不算通過。

