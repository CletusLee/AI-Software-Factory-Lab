# AgentOS API 契約快照（目前部署：3.2.1）

<a id="gw-contract"></a>
## GW｜Managed 跨服務執行契約（Phase 2 目標與本機實作）

[能力計畫](agent-ui-capability-plan.md#gw-plan) · [交接](agent-ui-implementation-log.md#gw-handoff) · [驗收](agent-ui-verification-evidence.md#gw-tests)

本節補充 [TR](#tenant-rbac-api) 與 HYB。啟用 GW 的 Managed Runtime 依此節處理服務身分、執行及撤權，取代歷史 MGD 共用金鑰規則。Direct 不變。以下內部端點不加 UI 前綴。取捨見[七項決策](agent-ui-implementation-log.md#gw-decisions)。

**本機已啟用範圍**　[獨立環境](../gw/README.md) 的控制台僅接受 mTLS。APISIX 可呼叫 GET /internal/v1/authorize，UI 伺服器可呼叫 POST /internal/v1/invoke 和 /internal/v1/manage，Provider 可呼叫 POST /internal/v1/report。瀏覽器只使用 TR 公開路由，invoke 的 input 僅接受 message，回傳使用方 runId、correlationId、status。操作鍵由伺服器依租戶、本人及 Idempotency-Key 產生。管理通道僅提供三個探測、單一元件 metadata、非串流執行、單筆 Run 讀取及取消。業務通道支援 multipart 文字表單及 SSE，檔案、任意查詢、續接、多跳與未證明隔離的能力未開放。完整目標與差距見[驗收紀錄](agent-ui-verification-evidence.md#gw-local)。

### 1. 呼叫身分與訂閱範圍

每台 Runtime 對應唯一 ownerTenantId 及 environment。Vault 注入獨立 Workload Token，Control Plane 驗證發行來源、有效期、停用狀態及登錄關係。由伺服器判定呼叫類型，禁止以客戶端欄位選擇較寬鬆的權限。

| 情境 | 必要證明及決策 |
| --- | --- |
| 自主服務，scope=tenant | 明確核准為自主執行的工作負載可只帶自己的 Bearer Workload Token。反查來源 Runtime、租戶與環境，核對服務帳號權限及訂閱。一般無副作用分析免建檔、免 X-Operation-Id。共用工作負載若無法區分自主與代人執行，必須分離身分或禁止自主模式 |
| 使用者委派 | 保留 TR 的 `POST /api/control-plane/v1/tenants/{tenantId}/capabilities/{publicationId}/invoke`、Session、CSRF、X-Tenant-Id、Idempotency-Key 及 202 回應。後端或使用方 Workflow 以自己的工作負載身分，加送 `X-Execution-Context`（受信執行端簽發、綁定原始使用者、租戶、來源、目標及期限的證明）。可引用既有受理紀錄，免逐跳預先建檔。取本人現行權限與工作負載權限交集，禁止 Viewer 借用服務權限 |
| scope=step | Workflow 留在使用方。除上述適用身分外，用受驗證的執行上下文或 `X-Operation-Id` 指向可信父流程紀錄，驗證父 Run 歸屬、活動狀態、來源 Runtime、Workflow、目前 Step 與目標。識別碼本身不授權。直接 invoke 不得滿足限定步驟，必要步驟預檢失敗不啟動父流程 |
| 有副作用或需安全重試 | 不論訂閱層級，使用方在首次送出前持久化穩定 `X-Operation-Id`、輸入摘要及適用的父子關聯。可由使用方產生，不要求一律向 Control Plane 建檔。跨次重試沿用同鍵 |

平台管理員無隱含業務權。多跳傳遞原始使用方及主體，不把中間 Runtime 的擁有者當成原始消費者。每一跳單獨驗證是否獲准轉授。缺少可信上下文時拒絕，不能回退服務身分。

### 2. 業務通道與 APISIX Standalone

以 `(environment, providerRuntimeHost)` 建立固定路由組，綁定唯一 runtimeId 及受保護 TLS 上游。Host 在各環境不可混用。日常新增或下架能力、角色調整、訂閱及撤權不改 YAML。新增或移除 Runtime、改入口、上游或 API 樣式才需交付路由。以 [3.2.1 清冊](agentos-api-openapi-3.2.1.md) 與實際封包核定下列樣式，未驗證不啟用。

| 方法及相對路徑（K 為 agents、teams 或 workflows，id 為單一元件 ID） | 授權要求 |
| --- | --- |
| GET /K/{id} | metadata，僅回允許探索的已發布元件及必要欄位。不得開放整批清單 |
| POST /K/{id}/runs | invoke，保留原生 multipart/form-data、檔案及 SSE 語意。禁止以 JSON 取代所有原生表單 |
| GET /K/{id}/runs/{runId} | run.read，核對使用方、主體、元件、Run 與所屬 Session。無可信歸屬時拒絕 |
| POST /K/{id}/runs/{runId}/cancel | run.cancel，逐次驗取消權及 Run 歸屬，GET 查詢不能取消 |

續接、重連、continue、resume 須獨立核對版本、路徑與授權，預設關閉。不得隱含開放 sessions、memories、traces、管理、列表或檢查點。拒絕歧義編碼、重複身分標頭、路徑穿越、未知查詢參數與轉址。首版不重寫路徑。以單一正規化規則比對授權及實際上游目標，不能只靠字串前綴。

下例為固定 Host 的**候選路由片段**，省略 TLS、來源驗證、固定 Upstream 與環境設定。前綴只做分流，未經下列精確方法與路徑判斷一律拒絕。依公司實際版本驗證 uris、插件順序及 Header 行為後才能部署。參考 [Forward Auth](https://apisix.apache.org/docs/apisix/plugins/forward-auth/) 與 [Proxy Rewrite](https://apisix.apache.org/docs/apisix/plugins/proxy-rewrite/)。

```yaml
host: knowledge-uat.agno.internal
uris: ["/agents/*", "/teams/*", "/workflows/*"]
methods: [GET, POST]
plugins:
  forward-auth:
    uri: https://control-plane.internal/internal/v1/authorize
    request_method: GET
    request_headers: [Authorization, X-Execution-Context, X-Operation-Id]
    upstream_headers: [Authorization]
    ssl_verify: true
    allow_degradation: false
    status_on_error: 503
  proxy-rewrite:
    headers:
      remove: [Cookie, X-Tenant-Id, X-User-Id, X-Consumer-Tenant-Id, X-Provider-Tenant-Id, X-Api-Key]
```

- APISIX 產生可信 X-Forwarded-Host、X-Forwarded-Method、X-Forwarded-Uri。清除外來轉送、租戶、身分及替代憑證標頭。執行上下文及操作識別只在適用時提供。完成授權後必須剝除原始執行證明，Provider 從簽章宣告取值。若 proxy-rewrite 先於 forward-auth 執行，另於授權後或受保護入口清洗，不能在驗證前誤刪證明或把它交給 Agno。
- APISIX 以受驗證的節點身分（預設 mTLS）呼叫內部 `GET /internal/v1/authorize`，禁止公開及遞迴轉送。GET 不帶業務 body，僅作無副作用授權查詢，不建立 Run 或扣額。Control Plane 依 Host、方法、路徑查固定目標及已套用發布，核對 providerTenantId、environment、publicationId、contractVersion、元件與動作。多義時需可信上下文消歧，否則拒絕。自有能力驗所有權，跨租戶另驗訂閱、來源限制、到期及緊急封鎖。不可用、未同步或無法判定時拒絕。
- 回應一律 no-store。成功只回 200 及單一 `Authorization: Bearer <delegation-jwt>`，取代原憑證，絕不回傳給 Consumer。400 格式錯誤、401 身分無效、403 無權、404 不可見、503 政策不可用或連線失敗。錯誤只回去敏 code 與 correlationId。不得用 200 加 allowed=false。錯誤 2xx 缺合格委派即使被轉送也須零執行。
- [Agno Remote](https://docs.agno.com/agent-os/remote-execution/gateway) 可能在執行前探索 Metadata。測試實際映像能否攜帶所需憑證。不相容時選用受控薄層轉接或 AgentOSClient，不修改核心、不放寬匿名權限。

### 3. 管理通道與單一驗簽入口

Control Plane 直接經受限管理通道存取 Provider。與業務通道共用簽發服務及本地驗簽入口，分別驗證來源身分與動作，不能互換。APISIX 故障時仍可診斷，不得改用管理路徑執行共用能力。

| 已驗證來源 | 允許的 JWT action 與限制 |
| --- | --- |
| APISIX | metadata、invoke、run.read、run.cancel。僅限授權的元件及個別操作 |
| Control Plane 探測端 | probe。FLT-02 只讀 /health、/info、/config。按能力與權限選讀 /approvals、/queue/stats 等核准摘要，共用主機不可隔離的全域資料遮蔽或跳過 |
| Control Plane 工作區代理 | workspace。MGD-07 先驗本人 RBAC、租戶所有權、目標、方法及原生操作，再逐請求簽發。禁止任意 URL、跨租戶或以 probe 代用。取消亦須另驗目標 Run 及取消權 |

- 控制台獨占私鑰，固定信任的 issuer、演算法（RS256 或 ES256）與 kid 白名單，公鑰預先分發並支援輪替。JWT 包含 iss、aud（本機 runtimeId）、sub、iat、exp、jti、environment、action、method、path、correlationId。預設 30 秒，上限 60 秒且不得超過原授權期限。綁定影響資源範圍的查詢條件。
- 共用執行另綁 consumerTenantId、providerTenantId、workloadId、publicationId、contractVersion、componentKind、componentId，依情境附 consumerRuntimeId、runId、parentRunId、workflowId、stepId、operationId。workspace 綁定本人及擁有者租戶。Provider 本地核對簽章、期限、實際 HTTP 目標與來源對應，不回查 Control Plane 政策或存取其 DB。拒絕原始工作負載憑證、舊共用 OS_SECURITY_KEY、開發 HMAC 及未知金鑰。
- 以 mTLS 或等效機制識別 APISIX 與管理端。獨立 bridge 或主機 ACL 僅允許這兩類必要來源進入受保護入口，封閉原生 Port、Host 映射、其他代理及共用網路旁路。DB、LLM、Vault、監控等另限必要目的地。可在 FastAPI Middleware 或唯一入口代理執行，原生服務不得另有未受保護的入口。

### 4. 資料、配額及撤權

**資料隔離**　共用無狀態能力由受保護入口依受驗證租戶、環境及主體產生或映射 user_id、session_id，覆寫或拒絕表單、查詢及其他可代填值。驗證同租戶內不同使用者歸屬。Memory、Knowledge、向量檢索、檔案、工具、背景工作、Trace 及備份須停用、限公開資料或證明隔離。需實體隔離的有狀態服務採單租戶專屬 Runtime、獨立 DB 帳號、資料範圍與外部憑證，不要求動態切換 PostgresDb。無法證明隔離即拒絕發布。

**並行與冪等**　APISIX 限 HTTP 流量。精確 Run 並行上限由 Control Plane 單點管理。需要硬配額的路徑由受信任的使用方執行端在派送前向控制台原子保留名額，以操作鍵關聯租約，授權查詢只驗預留結果。釋放依終態回報或受控狀態對帳，長任務續租，202、斷線或租約過期不能直接當作完成。額滿回 429。未接入預留與對帳的原生路徑不得承接硬配額訂閱。Provider 不重扣配額。具副作用的操作依下方 HYB 去重，禁止閘道自動重送。

**撤權**　新授權決策立即套用撤權，拒絕後續子呼叫、查詢及重連。受控佇列在派送時重新授權，禁止長期保存 JWT 待用。已簽發的委派至到期前仍可能被接受。已受理 Run 與 SSE 不承諾中途強制停止，授權管理員可另行取消，未確認時保留未知。UI 切換、登出或撤權仍停止接收並清除舊資料。不能接受此限制時不開放相關執行模式。

**稽核**　以 correlationId 關聯 Gateway、授權決策、提供端與適用的父子 Run。保存去敏主體、租戶、來源、目標、動作、政策版本、結果、原因與時間，不記 Token、完整查詢字串、提示、原始碼或業務 body。

### 5. GW-08 檔案交付

依 [APISIX 部署模式](https://apisix.apache.org/docs/apisix/deployment-modes/) 核對 File-driven YAML 的 data_plane 與 config_provider=yaml。從核准 Registry 匯出穩定 ID、無秘密的受管片段。公司 CI 檢查重疊、優先序、TLS、插件與非受管路由差異，合併完整 conf/apisix.yaml，末行只保留一個 `#END`，原子替換。JSON 或 API-driven 應另核對載入流程。

每份受管設定附一條限維運來源及專用 Host 的 `GET /__agno_gw/version`，由節點本地回傳 configRevision、configHash（正規化受管片段排除探針本身的 SHA-256），禁止快取，不洩露拓撲。無須 Admin API。逐節點比對 CI 期望值並實測允許、拒絕與其他服務路由。僅探針成功不可放行。

<a id="tenant-rbac-api"></a>
## TR｜Phase 2 Managed 授權目標契約（待實作）

依 [角色及移轉規格](agent-ui-tenant-rbac.md)。此節優先於既有 MGD／HYB／FLT 端點與歷史範例。以下省略 `/api/control-plane/v1`。T 代表 `/tenants/{tenantId}`，C 代表 `T/config`。既有 configMode、CSRF、no-store、revision、稽核與冪等規則不變。

| 讀取 | 動作及最小回應 |
| --- | --- |
| GET /auth/me | 回 userId、platformRoles、availableActions、authorizationRevision。不得把任一租戶角色放入全域角色 |
| GET /me/tenants | 回 items[]，含 id、name、environments、role、availableActions。只回本人可選的租戶。平台管理視角可見無成員資格租戶，此時 role 為 null，無業務權。沒有租戶回空陣列 |
| GET T/members?cursor=… | 限本租戶完整委派的 Tenant Admin 或平台管理員。回 items、nextCursor，項目含 bindingId、userId、displayName、role、environments、runtimeIds（可省）、revision、pendingChangeId、availableActions。不回其他單位成員、私人資料或秘密。一般使用者由 /me/tenants 看自己 |
| GET T/member-candidates?q=… | 同上，從允許指派的現有帳號分頁搜尋，僅回 userId、displayName；排除停用、自己與已有成員。提交時再查 |
| GET /runtimes、/fleet/summary | 全域集合可省 tenantId，限定已授權主機聯集。指定 tenantId 只會縮小範圍。回 ownerTenantId、ownerTenantName、publishedCount、allowedActions；詳情另回授權可見的發布 ID、版本與摘要。使用方授權清單另查提供方 bindings，不隨 Fleet 清單洩露 |
| GET T/capabilities | view=all、owned、published、shared。shared 為可探索的他方發布。每筆分開回 ownerTenantId、kind、componentId、publicationId（未發布可空）、contractVersion、grantStatus、pendingChangeId、availableActions。本人不可用時附去敏原因，計數在授權後產生 |

`GET /me/tenants` 範例，同一登入的兩筆不同權限如下。

```json
{"items":[
  {"id":"payment-dev","name":"支付開發課","environments":["UAT"],"role":"developer","availableActions":["catalog.read","invoke"]},
  {"id":"insurance","name":"保險系統部","environments":["UAT"],"role":"viewer","availableActions":["catalog.read"]}
]}
```

- 平台及全域集合例外不要求租戶標頭。單租戶讀寫含成員、單機、深連結及執行必帶 X-Tenant-Id；路徑、文件、資源及標頭逐一核對。切換只是客戶端選擇，同時開兩個租戶分頁不可互相改寫 Session 的全域當前租戶。跨租戶執行的標頭始終是使用方，提供方由訂閱解析。全域批次刷新依每一目標驗 test，顯式傳入無權 ID 整批拒絕，省略 ID 只對可測主機操作。
- 成員所有變更使用 POST C/plans → POST C/changes → 既有審核與套用，kind=RoleBinding，op=create、update 或 delete，見 [設定例](agent-ui-config-as-code.md#tenant-binding)。無 POST/PATCH/DELETE T/members。平台角色只經平台受保護流程。舊 Managed Team API 在切換後回 410 legacy_team_removed，舊全域 PUT /role-bindings 回 410 legacy_binding_write_removed。禁止通用寫入、混合 payload 或 CLI 旁路。這些路徑不包含 Agno 原生 /teams。
- POST T/capabilities/{publicationId}/requests 接受 providerTenantId、environment、contractVersion、reason 和 Idempotency-Key。僅使用方具申請資格者可送。後端依發布政策決定可申請的 scope、上限和期限，不能自行放寬 step。建立同一變更中心的待審 ServiceSubscription，202 回 changeId、status，不直接套用；無合法規格時阻擋。重送相同鍵與內容回同結果，內容不同回 409。
- POST T/capabilities/{publicationId}/invoke 接受 providerTenantId、environment、contractVersion、input 與 Idempotency-Key。檢查當前權限、輸入契約與有效 tenant 訂閱，拒收 runtime URL、金鑰、代填 actor 或流程證明。202 回使用方 runId、correlationId、status，後續讀取與取消依使用方 Run 權限。step 僅限內部受驗證的 Workflow adapter 呼叫。跨租戶識別完整鍵含 providerTenantId，不依 publicationId 單獨路由。
- 400 缺租戶、舊授權欄位或格式錯誤；401 未登入；403 可見但動作不允許或範圍不符；404 不可見資源；409 重複綁定、待審衝突、過期 revision、最後管理員或必要相依失效；503 政策不可用時不放行。拒絕不產生局部異動或上游執行。驗證失敗先做可見性遮罩，沿用既有計畫的 200 blocked 語意。

## Versioned Configuration API

**CFG-09～16 目標契約，分項結果見[驗收證據](agent-ui-verification-evidence.md#cfg-09a)。** 前綴 `/api/control-plane/v1`，C 代表 `/tenants/{tenantId}/config` 或 `/platform/config`。下列規則只在 versioned 啟用。沿用 Session、CSRF、no-store、requestId、既有租戶標頭與伺服器端逐資源驗權。[政策與狀態](agent-ui-config-as-code.md#versioned-configuration)優先於舊 GitOps 的 PR 與同步流程。Direct 無此介面。

### CFG-09a　平台建立租戶

`GET /auth/me` 的 `multiTenantEnabled` 與 `configMode` 獨立判讀。平台管理員即使沒有租戶，也可對 `/platform/config` 提案。平台請求不需要租戶標頭，租戶路徑仍須驗證成員與範圍。

- `POST /platform/config/plans` 的變更使用 `op=create`、`kind=Tenant`。目標 `id` 必須等於 `document.metadata.id`，不指定 tenantId 或 environment。識別碼不一致會阻擋計畫並回報 `change_key_mismatch`。
- 預覽判定 `review` 後以 `intent=submit`、計畫 ID、摘要及原因送到 `POST /platform/config/changes`。回應 202、`in_review`，此時尚未建立租戶。
- 另一位平台管理員向 `POST /platform/config/changes/{changeId}/decisions` 提交核准及預期變更版本。自審回 403，核准套用後建立第 1 版，未自動授予成員資格。非 versioned 模式的站內決策端點回 404。

### CFG-09～11　儲存契約

- 由後端回報 configMode 及可用動作。GET C/resources 沿用既有範圍，回穩定資源鍵、目前 revision、可讀設定、允許編輯的欄位、核定額度與硬上限（適用時）、待審摘要及 availableActions。禁止靠 UI 角色名稱推算權限。平台 Tenant 由平台範圍處理，僅有單位權限者不可藉此讀取平台清單。
- **POST C/plans** 沿用 changes[]，每筆指定 kind、id、op、適用範圍及 document 或 yaml 擇一。更新、刪除必帶 expectedRevision，建立必驗證目標不存在。versioned 不要求 baseCommit。回復時以 sourceRevision 代替客戶端文件，必須指向同一資源可讀的舊版。計畫不動生效值。
- 成功試算回 200，含 planId、digest、expiresAt、ok、decision、diff、approvalRequirements、blockingReasons。decision 為 direct、review、blocked 或 no_change。blocked 附欄位與可公開原因。只有 ok 且 direct 或 review 能提交。摘要綁定主體、範圍、動作、基準、規格、依賴、政策與回復來源。變更內容或目標後必須重算。一般欄位可由 UI 自動試算，不能為了省一步而跳過後端檢查。
- **POST C/changes** 傳 planId、digest、intent（save 或 submit）、reason，帶 Idempotency-Key。一般儲存說明可省略，由後端記錄操作摘要。送審必填非空原因。save 只接受 direct，submit 只接受 review。若改判需審核，返回衝突並要求預覽，不靜默送審。不得接受客戶端指定的狀態、風險結果、核准人、目前版本或已套用標記。
- 直接生效回 200，含 status=applied、requestId、每筆資源的 previousRevision 與 revision。送審回 202，含 changeId、changeRevision、status=in_review、目前有效版本及所需審核摘要。兩條路徑都不要求 prRef。重送同一主體、範圍、動作、鍵及內容只產生一次效果，回原識別與結果。相同鍵不同內容回 409。結果未知時保留原鍵查證或重試，不能另發新申請。

### CFG-12～13　審核契約

| 方法與路徑 | 行為 |
| --- | --- |
| GET C/changes?mine=true | 沿用本人申請，含狀態、可見審核進度、已生效版本與允許動作 |
| GET C/changes?reviewable=true | 僅列當前登入者仍具資格處理的待辦。與 mine 互斥，不接受任意使用者 ID |
| GET C/changes/{changeId} | 回 changeRevision、基準版本、可見差異、原因、各方決定及剩餘步驟。無權讀取的相依資料須遮蔽 |
| POST C/changes/{changeId}/decisions | 新增。傳 decision=approve 或 reject、expectedChangeRevision，退回必填 reason。由伺服器從登入者決定可代表哪一方，單次只計一票。部分核准仍為 in_review，最後一票重驗並交易套用 |
| POST C/changes/{changeId}/withdraw | 重用現有撤回入口，帶 expectedChangeRevision，本人且仍在審核中才可撤回。無需查詢 Git |

審核和撤回同樣要求冪等鍵。成功回 200 與最新狀態、changeRevision 及適用的版本或阻擋原因。只有 applied 表示已生效。blocked 表示核准後待移轉，不能當作已套用。rejected、withdrawn、superseded、failed 不寫有效版本。原申請可從使用方或提供方的授權範圍處理同一筆 changeId，禁止複製成兩筆可分別生效的訂閱。彙整待辦和歷史前須先授權，按範圍分頁，禁止瀏覽器掃描全公司租戶。

### CFG-11、15　版本與匯出

- GET C/revisions 依 kind、id、environment（適用時）及授權範圍分頁，按版本新至舊。GET C/revisions/{revision} 必帶相同資源鍵，可傳 compareTo 比較同一資源的兩版，或 format=yaml 取得授權範圍的指定版本。版本號本身不是全域識別。回復重用 plans 和 changes，不開直接覆寫端點。不得洩漏原始秘密、跨租戶歷史或不可見資源數量。
- 允許只讀摘要的角色不可直接取得完整 YAML。匯出時分清可重匯文件與不可重匯的去敏摘要。匯入沿用 plans、changes，拒絕未知欄位、重複鍵、夾帶審核狀態、跨範圍參照及未核准秘密。
- 原有設定直寫路徑沿用下方封鎖清單，versioned 回 409 config_managed_by_platform，保留合法即時操作。Git 同步不得寫入此模式，未啟用功能不可透過替代入口存取。

### 客戶端必須區分的結果

| 結果 | 處理 |
| --- | --- |
| 400／422 | 請求格式、缺必要參數、無效欄位或偽造核准結果。指出可修正欄位，保留本人輸入 |
| 401／403／404 | 未登入、已知範圍但無動作權、不可見資源。撤權立即清除已失權資料 |
| 409 | 同鍵異內容、申請狀態競爭、計畫失效、政策變動或相同目標已有未結申請。重讀後再處理，不覆寫 |
| 412 | 資源或申請修訂已變更。顯示最新差異，重新計畫或重新審核，舊票不能批准新內容 |
| 503／連線中斷 | 權威資料不可用或結果未知。不得顯示儲存成功，依原冪等鍵確認，不回退至直接寫入 |

例：目前 v12、並行 20，改成 25，預期 direct → save → 200 applied v13。再改成 40，預期 review → submit → 202 in_review，仍為 v13。最後核准成功才回 200 applied v14。此例以核定 30、硬上限 100 為前提。

## Tenant Permission Contract

以下為既有 HYB 基準。versioned 的意圖、狀態、審核及回復依上節處理。

[HYB-05～11](agent-ui-capability-plan.md#tenant-permission-tasks) 沿用下方 C、T 路由。以下列的是**整合時須補齊或驗證的行為**。既有本機端點不代表已滿足所有條件。

- **HYB-05 範圍**　登入身分、租戶成員資格、環境、Runtime、資源與動作必須同時符合有效委派。不得只檢查 租戶清單非空或拼接兩筆角色。由後端計算 availableActions。列舉、詳情、YAML、預覽、送審及撤回分別核對。逐筆驗證 changes，任一越界整批拒絕。Tenant 使用平台路徑，不能用租戶路徑修改其他單位。
- **HYB-06 讀取**　沿用 GET T/capabilities、T/bindings、T/publications/{id}/bindings。關係圖與表格共用授權後的資料與篩選統計。回穩定資源 ID、單位有效授權、本人可執行與否、去敏原因及可見的申請狀態。授權與申請是兩個欄位，待審修改不得蓋掉既有有效值。未獲准的使用單位、總數、原始 Run 與 URL 不得回傳。
- **HYB-07 提案**　沿用 POST C/plans → POST C/changes。建立或更新使用 document 或 yaml 擇一，更新、刪除要求 expectedRevision。HTTP 200 還要檢查 ok 與 blockingReasons，阻擋時不送審。以 approvalRequirements 顯示所需核准。修改內容後重新預覽。202 只表示受理，重試同一份提交沿用原冪等鍵。
- **HYB-07 我的申請**　沿用 GET C/changes?mine=true，由伺服器依登入者與範圍過濾後分頁。詳情依同一權限核對，不能只靠前端篩選。平台層申請僅經平台授權查詢。其他審核視角只給受影響範圍的必要資訊。
- **HYB-07 撤回（既有流程）**　POST C/changes/{changeId}/withdraw，驗證 CSRF、原提交者、目標範圍及最新狀態。只允許 in_review，確認提案已停止合併後回 200 與 withdrawn 並稽核，重送同一撤回回既有結果。已合併或狀態競爭回 409 並重讀，無法確認外部結果回 503，不得在畫面宣稱成功。撤回不可變更已套用設定。同步更新型別、儲存限制與同步程序，禁止套用已撤回提案。
- **HYB-08～10 寫入**　依[對應表](agent-ui-config-as-code.md#tenant-permission-rules)轉成現有資源提案，不增加直接 CRUD。提供方撤銷僅限自己發布的指定綁定，後端由已驗證的發布與綁定推導使用方，不能讓提出者切換或冒用使用方身分。未支援安全撤銷前不開放此動作。

## Config as Code API

**以下 PR、baseCommit、合併與同步語意僅適用 gitops。**

**CFG / HYB 目標契約，已有本機端點，分項結果見[驗收紀錄](agent-ui-verification-evidence.md#config-as-code-verification)。** [生效條件與 YAML 範例](agent-ui-config-as-code.md)適用於採用 GitOps 的 Managed 部署，versioned 另依上方契約。前綴 `/api/control-plane/v1`。下表 C 為 `/tenants/{tenantId}/config`，平台層資源另用 `/platform/config` 且獨立驗權。Direct 不掛載。沿用同源 Session、寫入 CSRF、no-store、逐次驗權與稽核。租戶路徑和 X-Tenant-Id 必須一致，平台路徑不得用來繞過單位範圍。

| 方法與路徑 | 請求與結果 |
| --- | --- |
| GET C/resources | 按 environment、kind、id 查詢。先授權再分頁，回可見欄位、revision、可用動作、已套用值與待變更摘要。敏感欄位省略，不以空值覆寫 |
| POST C/plans | 傳 baseCommit、environment（適用時）、changes[]，每項指定 kind、id、op（create/update/delete）、變更欄位及既有資源的 expectedRevision。表單和 YAML 先轉相同模型。回 200 與 planId、digest、expiresAt、可見差異、阻擋原因、審核要求。禁止直接執行 |
| POST C/changes | 傳 planId、digest、reason，必帶 Idempotency-Key。伺服器重驗基準及權限，建立 PR 或排入建立佇列，回 202 與 changeId。依主體、租戶及鍵去重，同鍵異內容回 409 |
| GET C/changes 或 C/changes/{changeId} | 回範圍內進度、審核摘要、合併與套用版本及去敏錯誤。提供方從自身範圍只見影響其發布的待審欄位。核准由受信任審核流程提供，瀏覽器不能提交 approved 狀態 |
| GET C/sync | 回 desiredCommit、appliedCommit、lastCheckedAt、syncState、可見偏差與獨立的封鎖狀態。無權查看整庫者使用範圍內版本代號，後端映射至實際提交 |
| POST C/reconcile | 限獲授權維運人員，傳 reason，回 202 與 requestId。僅通知同步程序重查已核准來源，無任選版本或上傳內容的參數 |
| POST C/suspensions | 傳 targetKind（Runtime 或 ServiceSubscription）、targetId、environment、reason、reviewAt、ticketId。提供方另指明本人 publicationId 與對應消費方，後端核對雙端歸屬。強制限制生效才回 201 與 suspensionId。無法確認時拒絕受影響操作並回 503 |

既有 MGD 錯誤語意沿用。對可見資源，基準或修訂衝突回 412，計畫過期回 409，格式或政策不符回 422，缺依賴回 503。提交後異步錯誤由 changeId 查詢。任何計畫或申請紀錄都不能作為執行憑證。無公開 apply、直接回滾、直接解鎖 API。

### 既有寫入相容性

- 啟用後由伺服器拒絕設定直寫。已通過身分與範圍檢查者收到 409 config_managed_by_git 與可用的提案入口。涵蓋 POST /runtimes、PATCH／DELETE /runtimes/{id}、POST /teams、PATCH /teams/{id}、PUT /role-bindings、PUT /teams/{id}/role-bindings 及 PUT /teams/{id}/members。外部 IdP 成員異動導向權威來源。匯入、批次、代理及管理命令同樣不能繞過設定寫入限制。
- POST /users 若夾帶 role 或 teamId，整筆拒絕，不得先建立帳號再失敗。保留純身分操作、密碼重設、撤銷 Session、主機測試、Fleet 刷新及已授權的 Run 操作。既有外部授權來源若無法證明所需限制生效，阻擋切換。
- 不開放舊 HYB 草案的 POST T/bindings、PATCH T/bindings/{id} 或 PATCH T/publications/{id}/bindings/{bindingId} 直接授權。舊草案尚未掛載，無需實作相容寫入。訂閱、續期及撤銷一律走設定變更，緊急封鎖例外。

## Hybrid Multi-Tenant API

**HYB 目標契約，已有本機端點**。以下是 Managed 平台擴充，與原生 AgentOS 3.2.1 分開。沿用同源 Session、寫入 CSRF、no-store、稽核及目的地白名單。Direct 回 404。

### 範圍與綁定

- Tenant 是資料、配額與授權邊界。Agno Team 是執行元件。orgUnitId 對應治理單位，組織階層不繼承資料權。serviceCategory 只用於分類。Runtime 表示已核准的部署入口。多個租戶可各自綁定同一服務，永遠保留呼叫方 tenantId，禁止轉入其他租戶資料範圍。
- 目錄發布記錄含 publicationId、providerTenantId、serviceCategory、visibility（private 預設／listed 僅指定租戶可探索）、kind（agent/team/workflow）、componentId、contractVersion、輸入輸出 schema、資料類別、runtimeId、environment、revision。版本不可覆寫，契約版本與原生 Workflow version 分開。
- 訂閱目標鍵為 (consumerTenantId, environment, providerTenantId, publicationId, contractVersion)。scope=tenant 僅一筆，scope=step 另加 (consumerRuntimeId, workflowId, stepId) 唯一識別。相同目標禁止兩種範圍並存。限定步驟不得隱性擴權。由已套用的 ServiceSubscription 解析固定服務入口、動作、期限、配額和逾時。拒絕任意 URL、跨環境、循環及未核准轉呼叫。每個 Run 保存版本與修訂號。
- 沿用既有 Managed API 時，啟用 HYB 的部署要求每個租戶資源請求帶 X-Tenant-Id 作選擇器，缺值拒絕。後端逐次驗證 Session 成員資格、資源歸屬及動作，與路徑範圍不一致即拒絕。不得信任前端 user_id、teamId 或上游身分標頭。原有無租戶路徑、代理、匯出與 SSE 同樣受限。快取與請求合併在 FLT 鍵上增加 tenantId、environment、主體及授權修訂號，共用主機的全域 Queue、Approvals 等無法分租戶就回 unavailable，不公開總數。

### 擬新增控制面介面

前綴為 /api/control-plane/v1。下表 T 代表 /tenants/{tenantId}。除了列出本人租戶，所有請求都要驗證租戶範圍。

| 方法與路徑 | 輸入與回應 |
| --- | --- |
| GET /me/tenants | 依 TR 回可選租戶、各自角色、環境和動作 |
| GET T/capabilities | 按 environment、serviceCategory、providerTenantId、kind 與既有分頁查詢，視角 view=all/owned/published/shared 依 TR 查詢，僅回可探索摘要、版本與使用狀態，不傳 URL 或密鑰 |
| GET T/publications/{id}/bindings | 僅提供方獲授權管理員可按環境查指定發布的使用單位與授權狀態，排除 Run、輸入與內容 |
| GET T/bindings | 使用方查詢自身已套用的訂閱，回 bindingId、publicationId、契約版本、scope、適用時的流程步驟、有效期限、有效狀態與 appliedRevision（gitops 另回 appliedCommit）。待審進度另查 C/changes |
| POST T/workflows/{id}/preflight | 傳 consumerRuntimeId、environment、version。回 canStart、steps[]（stepId、local/remote、版本、狀態、可公開原因）。不啟動 Run，不發授權票據 |
| GET T/runtimes/{id}/runs/{runId}/dependencies | 回 correlationId 及可見步驟狀態、attempt、耗時、可用動作。缺子 Run 讀權時只回父流程允許的摘要 |

未登入 401、不可見資源 404、可見但動作受限 403、過期綁定或不相容版本阻擋啟動 409、租戶超額 429。預檢本身成功可回 200 且 canStart=false。以保險系統部 UAT 為例，Regression Test 可探索但未獲授權，不能啟動父流程。

### 服務間執行與故障語意

1. 受管服務依 [GW 契約](#gw-contract) 逐跳驗權。使用方保有 Workflow，Control Plane 在簽發前查驗現行政策，提供方本地驗證委派及來源。禁止轉送瀏覽器 Cookie 或管理金鑰。
2. 沿用 GW 共用無狀態及專屬部署限制。跨服務保留原始資料租戶，只傳核准欄位，不回退提供方預設資料。每租戶的並行、佇列及模型預算依已核准政策執行。
3. 限定流程保留父 Run、步驟及 correlationId。對需冪等的呼叫，執行端或下游按租戶、環境、消費者、能力與 operationId 原子去重，核對實際輸入摘要。同鍵異內容回 409，同鍵同內容經重新授權後對應原 Run，不重扣配額。原生表單不增虛構欄位。無安全重試保證時轉人工對帳。

4. 逾時標 unknown，先依 operationId 或子 Run 查證。若在上游受理與保存 ID 之間中斷且無法確認，停止自動重送，轉人工核對。只有可安全重試且仍有權限的暫時故障才在期限內有限退避。取消先停止新步驟，再逐一請求取消並等待確認，未確認保留未知。依本文件 2026-12-05 router 檢視，3.2.1 的 resume 是事件續接，RemoteWorkflow 實例會被拒絕，不能用作跨服務交易恢復。

## Fleet Monitoring & Scale UI API

2026-12-17（台灣）｜**已實作於獨立前端 `agent-ui-delivery`（建置 `S6-0uqiliRlfsVHPHNm3F`）並通過單元測試、Direct 無後端與 Managed PostgreSQL 16 實機 E2E 驗收**｜對應 [FLT-01～08](agent-ui-capability-plan.md#fleet-monitoring--scale-ui-scope)、[實作紀錄](agent-ui-implementation-log.md#fleet-monitoring--scale-ui-handoff)與[驗收證據](agent-ui-verification-evidence.md#fleet-monitoring--scale-ui-verification)。所有新增端點沿用 Agent UI 同源 `/api/control-plane/v1` 前綴，僅於 `CONTROL_PLANE_MODE=managed` 掛載（Direct 模式回 404），不修改原生 AgentOS API，所有回應維持 `Cache-Control: no-store`。

### FLT-01　受控清單分頁與批次授權契約

擴充既有 `GET /api/control-plane/v1/runtimes`，保持向下相容（未帶分頁參數時預設 `page=1`、`pageSize=25`）：

- **查詢參數**：
  - `page`（正整數，預設 `1`）、`pageSize`（整數 `1～100`，預設 `25`）
  - `sort`：`fault_first`（預設）| `environment` | `name` | `checked_at`
  - `environment`：`DEV` | `UAT` | `PROD`（可選）
  - `tenantId`：限定已授權集合內的所屬租戶（可選）
  - `health`：`available` | `needs_check` | `offline` | `error` | `unauthorized` | `missing_credential` | `unchecked` | `disabled`（可選）
  - `q`：名稱或租戶關鍵字（可選）
- **授權與計算順序**：先由伺服器端批次解析目前使用者的有效權限並過濾不可見主機 → 套用篩選條件 → 計算全量 `summary`（維持 `visible = available + needsCheck + disabled` 不變量）→ 排序 → 裁切當前頁 `items`。
- **回應結構**：
  ```json
  {
    "summary": { "visible": 52, "available": 44, "needsCheck": 5, "disabled": 3 },
    "pagination": { "page": 1, "pageSize": 25, "totalItems": 52, "totalPages": 3 },
    "items": [ /* 同 MGD-06/08a 單筆結構 */ ]
  }
  ```
- **授權介面擴充**：`AuthzProvider` 可選實作 `getRuntimePermissionsBatch(principal, runtimes)` 以一次查詢完成多台授權計算；未實作時由預設層回退至受控批次呼叫，不影響企業自訂 `AuthzProvider` 相容性。

### FLT-02　多機狀態聚合器契約

| 方法與路徑 | 授權與行為 |
| --- | --- |
| `GET /api/control-plane/v1/fleet/summary` | 任何已登入使用者皆可呼叫，但僅聚合**目前使用者有權檢視且啟用**的 Runtime。支援 `environment`、`tenantId`、`runtimeIds`（最多 50 個 ID，以逗號分隔）篩選。優先回傳未過期之伺服器端快取（TTL 預設 20 秒），缺失或過期項目以受控併發池（預設 `6`，上限 `10`）即時拉取。 |
| `POST /api/control-plane/v1/fleet/refresh` | 需帶有效 CSRF Token。依請求內指定範圍（`runtimeIds` 上限 50 或環境／租戶篩選）清除該範圍有效快取並強制重查一次。套用每使用者滑動視窗節流（例如每 10 秒最多 1 次全量刷新，超限回 `429` 與 `Retry-After`）。 |

- **單台聚合子項規則**：
  1. 永遠先執行憑證解析與核准目的地驗證；缺憑證時直接標記 `health: "missing_credential"`，對上游請求數為 `0`。
  2. 單台獨立逾時預設 `5000 ms`，總請求不得因單台卡死而無期限等待；逾時主機標記 `health: "offline"` 或 `"error"` 與去敏原因 `upstream_timeout`。
  3. 僅在主機可達且該台已知能力非 `not_configured`／`unsupported` 時，才依目前使用者權限選讀營運計數：
     - `pendingApprovals`：讀 `GET /approvals?status=pending` 之 `meta.total_count`
     - `queuedJobs` / `oldestQueuedAgeSeconds`：讀 `GET /queue/stats` 之 `counts.queued` 與 `oldest_queued_age_seconds`（收到 3.2.1 明確未設定 503 時記錄能力為 `not_configured`，後續聚合不再重送）
  4. **上游 401 隔離**：任一台上游回 401 僅在該筆回傳 `health: "unauthorized"` 與 `reasonCode: "upstream_unauthorized"`，**禁止**撤銷平台 Session 或回傳外層 401。
- **快取隔離與失效規則**：
  - 伺服器端快取鍵為 `(tenantId, environment, principalId, authorizationRevision, runtimeId, revision, credentialId, opsScopeHash)`，同目標進行中的拉取以 Single-flight 合併，避免多人同時開頁引發上游請求風暴。
  - `PATCH /runtimes/{id}`、`DELETE /runtimes/{id}` 或手動 `POST /runtimes/{id}/test` 完成時，立即使該 `runtimeId` 之聚合快取失效。
  - 聚合回應僅含去敏摘要欄位，嚴禁包含 Prompt、Run 內容、Tool Payload、憑證、內部 URL 或上游原始錯誤堆疊。
- **回應結構範例**：
  ```json
  {
    "generatedAt": "2026-12-17T14:00:00.000Z",
    "totals": {
      "authorizedEnabled": 12,
      "reported": 11,
      "healthy": 9,
      "attention": 2,
      "pendingApprovals": { "count": 4, "reportedRuntimes": 10 },
      "queuedJobs": { "count": 7, "reportedRuntimes": 8 }
    },
    "items": [
      {
        "runtimeId": "rt-prod-01",
        "name": "Engineering PROD",
        "environment": "PROD",
        "ownerTenantId": "payment-dev",
        "ownerTenantName": "支付開發課",
        "health": "available",
        "version": "3.2.1",
        "checkedAt": "2026-12-17T13:59:55.000Z",
        "stale": false,
        "ops": {
          "approvals": { "status": "available", "pendingCount": 2 },
          "queue": { "status": "not_configured", "queuedCount": null, "oldestAgeSeconds": null }
        },
        "reasonCode": null
      }
    ]
  }
  ```

### FLT-03、FLT-05～07　前端批次檢查與個人偏好邊界

- **Direct 批次檢查**：瀏覽器端受控併發上限固定為 `4`，單次檢查只針對已填入當頁 Token 或顯式勾選 `anonymous` 的連線發送既有唯讀 GET（`/health`、`/info`、`/config`）。未填 Token 者零請求並標記 `Token required`。任何寫入或模型執行端點一律禁止納入批次檢查。
- **釘選與最近使用儲存契約**：
  - Direct 模式存於 `localStorage` 獨立非機密鍵（例如 `agent-ui.cp-prefs.v1`），僅存 `{ pinnedIds: string[] (max 5), recentIds: string[] (max 3), groupBy, sortBy }`，禁止寫入 Token、URL 帳密或敏感資料；清除／移除連線時同步清理無效 ID。
  - Managed 模式按 `userId` 隔離保存偏好，登出或切換帳號時清除前端記憶體與非本人偏好，並於載入時過濾已失權或已移除的 `runtimeId`。
- **工作區聚焦不變量**：`FLT-04` 總覽與 `FLT-05` 切換器只負責檢視與選取；切換作用中連線沿用既有 `CP-00.05`／`MGD-08` 規則，清除舊工作區 DB、Session、Run、Trace 與串流收聽，不自動取消遠端執行。

## Managed Control Plane API

2026-12-17（台灣）｜[MGD-01～09](agent-ui-capability-plan.md#managed-control-plane-scope) **已實作於獨立前端 `agent-ui-delivery`（build `v_WrRwvmDrueCHQmlhXKr`）並通過本機單元與實機 Docker E2E 驗收**。[驗收證據](agent-ui-verification-evidence.md#managed-control-plane-verification) · [實作紀錄](agent-ui-implementation-log.md#managed-control-plane-handoff)。下列路徑以 Agent UI 同源 `/api/control-plane/v1` 為前綴，不列入 AgentOS OpenAPI，不要求修改原生 AgentOS。

### MGD-01～03　部署契約

- 部署端選擇 `direct` 或 `managed`。Direct 不呼叫平台 API，平台路徑不掛載或回 404。Managed 只接受伺服器配置的認證與授權模組。公開存活檢查不得揭露連線清單或內部錯誤。
- PostgreSQL 保存平台狀態與 secret reference。Vault 分離 migration、應用程式 DB 租約及各 Runtime 憑證的存取權限。設定僅包含非秘密定位資訊。短效憑證只在服務端使用，租約到期前更新連線池，撤銷或過期後關閉相關連線，無有效憑證時回 503。不得回退固定密碼。
- 平台 API 回應設為 `Cache-Control: no-store`。錯誤格式為 `{code, requestId}`。未登入或 Session 失效回 401，已登入但禁止動作回 403，不存在或不可見的資源統一回 404，版本衝突回 409，限速回 429。平台依賴不可用回 503，與上游服務未設定分開判讀。

### Managed credential ownership

遵循[啟動依賴表](agent-ui-capability-plan.md#啟動依賴與交付限制)。第一版 Managed 的 Vault 必備項限於應用程式取得 DB 租約所需的信任與角色。遷移工作另用專屬角色，平時 UI 不得取得遷移權限。

| 位置 | 可保存的內容 | 讀取時機 |
| --- | --- | --- |
| 部署設定 | 模式、非秘密的 DB／Vault 位址、核准目的地與參照映射 | 僅驗證所選模式及已啟用的設定。Vault 初始身分另行安全交付。 |
| PostgreSQL | 本機帳號、Argon2id 加鹽雜湊、外部 issuer 與 subject、Session 摘要、租戶、綁定、Registry、憑證參照 | 外部帳號不保存公司密碼。本機密碼原文不可落盤或記錄。 |
| Vault Database | 簽發動態 PostgreSQL 登入所需的管理設定，分開 DB 應用與遷移角色 | 依工作負載取得短期租約，勿將動態帳密寫入平台資料表。 |
| Vault KV（按需） | 已接入的 AgentOS 服務 Token，或已選用整合實際需要的秘密 | 先授權再取用。例子包括 Grafana Token、Git 平台私鑰、Jira Token、Langfuse Secret、OIDC Client Secret、Webhook 簽章金鑰。無相應需求則零設定。 |

未啟用的整合不得連網、查 Vault 或影響 readiness。對選配整合先檢查權限，未設定沿用既有 not_configured 語意，已啟用但暫時故障只回報該功能不可用。稽核預設輸出去敏 JSON 到 stdout。所有角色均無讀取明文秘密的 API，管理員只能選取核准參照。

### MGD-04～05　認證與授權

| 方法與路徑 | PostgreSQL 基礎版本 |
| --- | --- |
| POST /auth/login | 接受 username、password。成功輪替 Session ID，設 Secure、HttpOnly、SameSite Cookie，DB 僅存 Session 識別碼摘要與到期資料。失敗回通用 401。 |
| GET /auth/me | 只傳目前使用者摘要、可用動作及期限。前端顯示權限不取代後端檢查。 |
| POST /auth/logout | 使用者主動登出經確認後只送一次，取消、Esc、關閉對話框不送請求。沿用來源與 CSRF 驗證，撤銷伺服器 Session 並清 Cookie，回 204。不得以確認步驟延後 Session 到期、平台 401、跨頁籤失效或管理員撤銷 |
| GET、POST /users；PATCH /users/{id}；POST /users/{id}/reset-password | 僅平台管理員。停用或重設即撤銷既有 Session，禁止停用最後一位可用管理員。 |
| GET /role-bindings | 僅平台管理員查平台層資格。租戶範圍走 T/members，寫入依 TR 與 CFG 管理 |

企業可各自替換下列兩個服務端介面，預設均使用 PostgreSQL。替換登入時由企業模組提供登入流程與回呼，停用本機登入及本機密碼管理入口。替換授權時停用本機角色寫入。可用替身測試，不預設公司協定。

- `authenticate(request) → principal` 由可信來源驗證身分，以 issuer 與 subject 對應穩定的本機 ID。拒絕直接相信瀏覽器傳入的角色、群組或身分標頭。
- `authorize(principal, action, resource) → allow | deny` 由後端解析租戶、環境、runtimeId 及目標資源。無綁定拒絕，錯誤或逾時不得放行。檢視者可讀授權摘要，操作員另可測試及執行範圍內獲准操作，平台管理員管理帳號與 Registry。平台管理權不自動授予上游私人 Session 的讀取權。
- 既有 Proxy、Provider、匯出及串流同樣套用授權。登入、拒絕、角色異動、Runtime 異動和執行產生結構化事件，含時間、actorId、action、resourceId、result、requestId。排除密碼、Cookie、Token、DSN、Vault 路徑與原始內容。

### Managed authorization matrix

每個帳號在每租戶最多一個有效角色，必須同時符合環境、資源、動作與企業政策。服務端對每次請求重新驗權，包含清單、詳情、深連結、串流和下載。

| 固定角色 | 平台管理 | 授權範圍內的 Runtime 動作 |
| --- | --- | --- |
| Platform Admin | 管理帳號、租戶、綁定、Registry、憑證參照與平台稽核 | 讀摘要、測試連線。執行及取消需另授角色。 |
| Tenant Admin | 僅管理指定租戶成員、可委派綁定及租戶稽核 | 讀摘要、測試、執行 Agent／Workflow、取消租戶 Run、管理排程 |
| Developer | 無 | 讀摘要、測試、執行 Agent／Workflow、取消本人 Run |
| Operator | 無 | 讀摘要、測試、執行 Agent／Workflow、取消範圍內 Run、管理排程與 Queue |
| Viewer | 無 | 僅 Runtime、健康、Metrics、Agent Catalog 和 Workflow 的去敏摘要 |

- 本機帳號另提供 POST /auth/change-password（驗證目前密碼）、POST /users/{id}/revoke-sessions（平台管理員強制登出），密碼變更後撤銷舊 Session。PATCH /users/{id} 支援停用及重新啟用。
- 企業接管的資格在本機唯讀。平台角色與租戶角色分開，租戶成員異動走 RoleBinding。舊團隊 API 退役依 TR。
- 敏感動作預設全拒，須另有相同範圍的明確授權。包括 `agent.instructions.read`、`session.read.own`、`session.read.tenant`、`session.read.all`、`trace.read`、`trace.payload.read`、`knowledge.read`、`knowledge.write`、`memory.read`、`memory.delete`、`data.export`、`approval.decide`。all 仍受資源範圍限制。摘要須移除 Prompt、私人內容和 Tool Payload。
- MGD-07a 每台 Runtime 使用 `service_account` 或 `per_tenant`，依驗證過的資料租戶取得唯一核准的 credentialRef。禁止按客戶端自報身分選密鑰。無匹配、多義或無法驗證隔離時拒絕，不回退。舊 per_team 須逐筆移轉。

### MGD-06～09　多 Runtime

| 方法與路徑 | 行為 |
| --- | --- |
| GET /runtimes；GET /runtimes/{id} | 僅回授權摘要，包含 id、name、environment、version、health、checkedAt、capabilities、allowedActions、revision。先授權再計數或分頁。 |
| POST /runtimes；PATCH /runtimes/{id} | 平台管理員指定名稱、環境、ownerTenantId、核准的 endpointId、啟用狀態及 MGD-07a 所選模式的憑證參照。由伺服器對應目的地與 Vault 參照。新增回 201，修改需帶預期 revision。 |
| DELETE /runtimes/{id} | 管理員以預期 revision 移除平台登錄和綁定，回 204，不刪 AgentOS 資料。停用或移除後禁止新操作。 |
| POST /runtimes/{id}/test | 分別檢查 /health、/info、/config。回傳去敏結果、版本、能力與時間，不能由健康檢查推論模型可用。 |
| /runtimes/{id}/agentos/{path} | 僅轉送已映射到動作的 method 和 path。限制目的地、查詢及資料範圍，不跟隨重新導向。不轉送瀏覽器 Authorization 或 Cookie。保留 SSE、取消及已授權的上游錯誤語意，以錯誤來源區分平台與上游 401。 |

Managed 禁止從原有通用代理繞過上述檢查。跨 Runtime 快取與回應依使用者、Runtime 及權限範圍隔離。不得把上游原始錯誤、內部 URL 或服務憑證傳至瀏覽器。

### Managed interaction contract

[原型對照任務](agent-ui-capability-plan.md#mgd-原型對照與交付細節)的草案。以下路徑沿用 Agent UI 的 `/api/control-plane/v1` 前綴，不改原生 AgentOS。Direct 不依賴下列端點。原型內的陣列索引、假身分、雜湊路由及模擬結果不得作為身分、授權或執行證據。

#### MGD-01b、03b、04a、05c　模式、服務與稽核

| 介面 | 授權與最小回應 |
| --- | --- |
| 登入入口、GET /auth/me | 伺服器依部署選擇本機表單或企業登入入口。未驗證時不列帳號、租戶、服務名稱或失敗依賴。登入後回傳可見導覽動作。平台 401 終止平台 Session 畫面，上游認證失敗只更新該連線。 |
| GET /services | 限 Platform Admin。回傳認證與授權來源類別、核心依賴與已知選配項的 id、state、checkedAt。未設定為 not_configured，已設定但未檢查為 unknown。只讀已知狀態，不列出 Vault 路徑或探測外部服務。無網頁切換模式、認證或授權來源的寫入端點。 |
| GET /audit-events?cursor=… | 限平台或租戶管理員。由後端按事件的目標租戶先裁切再分頁。無可歸屬租戶的事件僅平台管理員可見。回傳 state、items、nextCursor。每筆含 timestamp、actorId、action、resourceId、result、requestId。未接查詢來源回 not_configured，已查無紀錄回 ready 與空陣列，來源故障回 503。不得要求瀏覽器直接讀日誌平台。 |

登出或撤銷後不得由上一頁或其他頁籤復原舊資料。企業登入回呼只接受經驗證的站內返回目標，回到原頁前重新核權。核心服務失效時只允許重試已配置的登入方式。僅提供 stdout 時仍須能登入、授權及執行，查詢頁告知去敏事件的輸出方式。

#### MGD-05b、08a　有效權限

- 編輯租戶成員使用穩定 userId、tenantId、單一 role 與明示環境。Runtime 範圍僅可縮限，沒有角色覆寫。矛盾或失效時拒絕，不任選最高角色。
- 變更成員、範圍或敏感授權時，伺服器檢查委派邊界與預期 revision。衝突回 409，客戶端重新載入再確認。撤銷成員資格後立即排除舊租戶的綁定及敏感權限，其他租戶的有效綁定仍保留。企業授權模組接管時以其決策為準。
- GET /runtimes/{id} 提供目前使用者的 effectiveRoles、allowedActions、capabilities、enabled、health、checkedAt 及去敏的限制原因。允許查看自己的有效權限不代表可查其他人的綁定。角色授權、上游能力及當下可操作狀態分別呈現。執行端逐次檢查，不採信畫面快照。
- GET /runtimes 的摘要依同一份授權及篩選條件，在分頁前統計。visible 包含停用，available 只計啟用且可用，needsCheck 只計啟用且未確認可用，disabled 另計。須滿足 `visible = available + needsCheck + disabled`。無授權不得洩露其他部署數量。

#### MGD-06a、07b　登錄與檢查

- GET /runtime-options 只對 Platform Admin 提供核准的 endpointId、credentialId、顯示名稱和可用範圍，讀取部署端對照設定，不列舉 Vault 秘密。新增與編輯須在伺服器驗證目的地、環境、租戶與憑證參照匹配。空清單不阻塞平台啟動。Direct 保留既有本機與遠端 URL 規則。
- POST /runtimes/{id}/test 回覆 runtimeId、revision、checkedAt、health，以及三個依序呈現的 checks。每項含 step、state 與去敏原因。分別對應 health、info、config，未執行標 skipped，缺資料標 unknown。上游可達且成功讀取 /config 才可標為可用，/info 缺值顯示版本未知。單獨 /health 成功不能算已連線。缺憑證時不送上游請求，標記缺憑證且各步 skipped。上游拒絕、離線與平台 Session 失效分開處理。
- 未檢查或重新啟用時 checkedAt 為 null。修改目標、環境、租戶或憑證綁定後使舊檢查與能力快取失效。延遲回覆僅可套用至相同主機、revision、授權範圍與最新檢查，不能覆蓋已切換的詳情。
- 執行確認綁定原 runtimeId、revision 與目標資源。切換、撤權或變更設定後停止送出並要求重新確認。上游已受理才顯示已送出，取得 runId 後連至該主機的 Run。結果不明不自動重送，取消確認、停止接收串流與主動取消 Run 分別處理。

## Optional Service API

2026-12-14（台灣）｜[NET-04／05 本機實作與驗證](agent-ui-capability-plan.md#intranet-deployment-scope) · [待驗案例](agent-ui-verification-evidence.md#intranet-deployment-verification)。補充既有 Capability-Aware UI 契約，不新增後端路由。

[Agno Get Queue Stats](https://docs.agno.com/reference-api/schema/queue/get-queue-stats) 說明，提供服務的副本需設定 `QueueConfig(durable=True)` 並有 Queue worker，未啟用時可回 503。路由存在無法證明服務正在運作。實際判定須核對連線版本，不能只憑狀態碼推斷缺少哪項設定。

| 目前連線的證據 | UI 狀態與請求規則 |
| --- | --- |
| 設定明示未啟用，或已確認必要資源未設定 | Not Configured。跳過依賴該資源的讀取。只有明確缺少整個 Durable Queue 時才同時停止 stats 與 jobs。 |
| 設定缺欄位、OpenAPI 不可讀或只有路由宣告 | Unknown。首次需要摘要才合併同時發出的 `GET /queue/stats`，不預抓 `GET /queue/jobs`。後者僅於展開時依自身能力讀取。 |
| 3.2.1 Queue 503 的 `detail` 符合既有「Queue not available: pass a `queue=QueueConfig(durable=True)` to AgentOS」訊息，或該操作回傳已知 404／503 結構化 `not_configured` | Not Configured。首次 GET 可能留下 HTTP 503，立即更新共用狀態，不把原始錯誤送到頁面或 toast。只採用對應版本、路由和資源的證據。 |
| 有效 200 | Available。依該版 schema 解析，官方稀疏 `counts` 物件省略 `queued` 時按契約讀為 0，`oldest_queued_age_seconds=null` 表示沒有排隊工作。缺整個 `counts` 或格式錯誤不可補零。統計成功不代表 jobs 可讀。 |
| 401、403、一般 404 | 401 交由相符連線的認證流程處理。403 僅限制該操作。一般 404 保留未知，沿用 2.9.0 邊界。 |
| 無明確原因的 503、其他 5xx、逾時 | Error。受影響區塊顯示「暫時無法讀取」及局部重試，不永久隱藏。若整台 AgentOS 無法連線，由連線層提示重連，避免各卡重複報錯。 |

實作補充：`/queue/stats` 或 `/queue/jobs` 以 3.2.1 明確訊息指出整體 Queue 未啟用時，兩個操作共用該證據；結構化 `not_configured` 僅限制回報的操作。Knowledge／Knowledge content／Metrics／Traces／Trace statistics 的證據按 `db_id` 與連線保存在記憶體；切換資料庫保留各自結果，切換連線或版本則清除。局部 Re-check 僅清除該操作及目前資料庫的未設定證據。網路錯誤後共用唯讀 `/health` 確認連線，來源單獨故障不等同整台離線。

已知未設定時，跨頁、預載、搜尋、還原檢視、一般刷新與輪詢均不得重送。System → Capabilities 保留去識別化的原因、路徑、狀態碼及檢查時間。Re-check 只更新必要的唯讀證據，解除限制後恢復資料與入口。切換連線、網址、身分、憑證或版本時沿用 CAP-09 隔離，拒收遲到回應。其他選用來源須各自定義可辨識的設定證據，不套用 Queue 訊息，也不以寫入或執行探測。

## Provider API

2026-12-13（台灣）｜**Provider 契約已實作於獨立前端 `agent-ui-delivery`（`src/providers/` 與 `src/app/api/providers/`）並完成單元、伺服器路由與隔離瀏覽器驗證。** [能力計畫](agent-ui-capability-plan.md#provider-scope) · [實作紀錄](agent-ui-implementation-log.md#provider-implementation) · [驗收證據](agent-ui-verification-evidence.md#provider-verification)

**契約範圍**　Provider 讀取介面（`MetadataProvider`）位於獨立前端 `src/providers/`，不代表 AgentOS 必須提供同名 HTTP 路由。選用 UI Server 路由位於 `src/app/api/providers/{langfuse,work-items,manifest}`，供保管第三方密鑰時使用。沿用 [CAP 判定](#capability-aware-ui-api) 和[原生 API](#native-agentos-api)，不新增 AgentOS 寫入、探測、回呼或部署要求。

### PROV-01、PROV-02　操作、結果與證據

| 項目 | 擬定契約 |
| --- | --- |
| 操作 | `getCapabilities(scope)` 回傳此來源可描述的操作；`read(operation, scope, input, signal)` 按需讀取。宣告不代表有權限或已成功讀取。原生 Chat、Run、取消及其他寫入沿用原客戶端，不委派給 Metadata Provider。 |
| 範圍 | `scope` 包含連線 ID、正規化目標、部署與專案綁定、使用者及憑證版本。按操作加 DB、元件類型、元件 ID、資源 ID 及資料版本。憑證值不作為索引。 |
| 結果 | 每個來源分別提供 `status`、`data`、`sourceKind`、`providerId`、`coverage`、`checkedAt`、`reason`、`retryable`。混合結果按欄位或區塊保留來源。時間採 UTC，原因使用安全的固定代碼。 |
| 來源 | `native` 原生、`derived` 推導、`manifest` 設計快照、`provider` 指定整合、`legacy-extension` 舊擴充。沿用 CAP 七態，另以 `coverage` 表達 complete、partial 或 unknown。使用者未啟用不等於 Unsupported。 |
| 合併 | 原生資料決定可見元件、執行時設定、執行權限及歷史。設計欄位另列，僅使用該連線明選的來源。推導結果保留依據，不覆蓋原始欄位。衝突時分列來源與差異，不以最後回應覆寫。 |

反向引用僅在相同授權範圍以元件類型及穩定 ID 比對。名稱相同不能確認引用。若清單截斷、詳情受限、步驟無法解析或 ID 缺漏，顯示已確認項目與限制。僅在覆蓋完整且無匹配時顯示「目前可見範圍內無引用」。

### PROV-03、PROV-06～PROV-10　七類舊來源與替代契約

PROV-03 保留舊路徑，PROV-06 定義快照，PROV-07 處理工單，PROV-08 處理實驗。PROV-09 的移轉指南須逐項標明資料差異和回退方式。PROV-10 的其他來源沿用同一份讀取契約。

| 舊 GET 路徑 | 原生或推導可提供 | 額外資料來源與限制 |
| --- | --- | --- |
| `/factory/agents/{id}` | 模型、工具、可見的執行時指令 | Manifest 提供分組、設計輸入輸出、Skills。不得從執行時文字推定原始 Prompt。 |
| `/factory/teams/{id}` | 可見成員、執行模式 | Manifest 補充成員角色與設計說明。 |
| `/factory/workflows/{id}` | 可解析步驟、流程圖、可確認的引用 | Manifest 補充設計樹，不能冒充實際執行結果。 |
| `/factory/revision` | 原生版本只描述服務與框架 | Manifest 提供定義版本，另核對部署證據。 |
| `/factory/catalog` | 已公開的工具與技能資訊 | Manifest 或 Skills Provider 提供明確列出的技能和關聯。 |
| `/factory/work-items` | 原生手動訊息 | Work Item Provider 提供工單 ID、標題、情境及摘要。選取不觸發執行，不假定支援自訂標頭。 |
| `/factory/experiments/runs` 及 `/{dataset}/{run}` 明細 | 原生觀測和歷史各自可用 | Langfuse Provider 限指定專案的資料集、實驗、案例與分數。僅以可核對的識別值建立關聯。 |

### PROV-06　Manifest v1 草案

```json
{
  "schema_version": "1.0",
  "deployment_id": "demo-local",
  "revision": "defs-42",
  "generated_at": "2026-12-13T00:00:00Z",
  "target": { "os_id": "example-os", "agno_version": "3.2.1" },
  "agents": [{ "id": "writer", "group": "Editorial", "skills": ["summary"] }],
  "teams": [],
  "workflows": [],
  "skills": [{ "id": "summary", "description": "Summarize an article" }]
}
```

- 必填 `schema_version`、`deployment_id`、`revision`、`generated_at`。其餘集合可省略，省略表示未提供，空陣列只表示該快照的空集合。集合內 ID 必須唯一，引用須帶有可判別的類型。未知主版本、無效欄位、超限檔案或重複 ID 拒絕匯入，回報欄位位置且不取代有效快照。內容視為資料，不執行腳本、不自動追蹤內嵌網址。
- 以使用者或管理員明確綁定的部署為準。部署或專案不符時拒絕合併。**Matched** 須由可信的部署紀錄確認同一部署與定義版本。**Outdated** 表示已確認版本不同，只能分開檢視。**Unverified** 表示缺乏可核對證據，只可標示為未驗證的設計參考。**Missing** 表示沒有快照。單靠名稱、時間、`os_id` 或 Agno 版號皆不足以證明版本相符。

### PROV-04、PROV-05　信任邊界

- 原生 Token 僅傳給已確認的 AgentOS 目標。第三方金鑰留在伺服器端。選用的 UI Server API 必須獨立認證並逐請求核對使用者、專案、操作與資源權限。瀏覽器提供的連線 ID 不是授權證明。僅允許已配置的目標與路徑，不接受任意檔案路徑、任意轉送或跨來源重新導向。
- 原生資源受限時不得以快照、快取或其他 Provider 補出受限內容。第三方 401 僅影響該整合，舊擴充共用 AgentOS 認證時沿用 CAP 的相符版本撤銷規則。403、404、逾時與格式錯誤均按來源及操作處理，不自動切換帳號、來源或重送執行。
- 切換連線、改址、重新授權、更新或移除來源時取消未完成讀取，捨棄遲到結果，使相關快取、索引與推導失效。診斷只留去識別化的證據，不保留密鑰、完整 Manifest、Prompt、原始工單或實驗內容。

## Capability-Aware UI API

2026-12-13 最終版 `9c000b7` 以 3.2.1 完成原生、七類擴充與合成 Langfuse A/B 的直連驗收。[驗收證據](agent-ui-verification-evidence.md#2026-12-13-agentos-321-最終驗收)區分真實服務及攔截測試。Knowledge 搜尋的 POST 分頁經驗證後才標示 Available，診斷不保存查詢內容。Models 優先採可讀的 `config.available_models`，缺欄位時才讀 `/models`；兩條來源獨立判斷。

2026-12-13 本輪驗證目標為 AgentOS 3.2.1。`e635e05` 的 Workflow 比較允許以原生儲存的唯一根開始與完成事件核對缺少的 session_id，必須同時匹配 Run 與 Workflow，事件缺漏、重複、衝突或執行未完成均停用。無其他可核對證據的 Agent／Team 仍停用比較。七類 Factory 以隔離實際服務直連驗證，實驗清單為空白 Langfuse。詳見[驗收證據](agent-ui-verification-evidence.md#2026-12-13-agentos-321-續驗)。

2026-12-12（台灣）｜**原生 3.2.1 已實作與實測，2.9.0 完成公開唯讀抽驗。** [能力計畫](agent-ui-capability-plan.md#capability-aware-ui-scope) · [實作紀錄](agent-ui-implementation-log.md#capability-aware-ui-implementation) · [驗收證據](agent-ui-verification-evidence.md#capability-aware-ui-verification)

### 本版實際判定範圍

最終版 `d2a22ac` 補上 Workflow 收據與已儲存歷史的時序修正，兩種 DB 均驗證首次查詢同一筆 Run 回 200。

前端 `fab0d23` 的 `src/control/capabilities.ts` 登錄 51 項操作，包含 7 類選用擴充的 8 項操作。比較以已讀取的 Run 身分判斷。沒有新增 API。下列規則對應[請求摘要](agent-ui-cap-321/cap-requests.json)與[工作區注入測試](agent-ui-cap-321/cap-workspaces-production.json)。

- **連線及重查**　每次讀取 `GET /health`、`/info`、`/config` 各一次。重查使既有判斷失效，其他操作在下次使用時才讀取。正式 UI 不主動讀 OpenAPI。連線摘要能證明元件被列出，實際清單成功後才標為可用。
- **判定邊界**　明確的 `session.dbs=[]` 且設定未截斷時顯示無儲存設定。讀不到該欄位保留未知。辨識 3.2.1 回報需設定 durable queue 或缺少 Knowledge base 的特定 503 訊息，亦接受 404／503 的結構化 `not_configured`。其他 503 保留錯誤。2.9.0 的 Queue 404 保留未知。
- **不支援**　固定路徑收到 405 且可讀的 `Allow` 明確排除該方法，或收到 501 與 `unsupported_operation` 代碼才停用。OS Metrics 的不同指標共用路徑範本，任一指標失敗都不會停用其他指標。明確否定訊號在本輪由測試注入。選用擴充的勾選與支援狀態分開。
- **隔離**　同一有效連線、同一完整 URL 的併發讀取共用請求，消費者各自取消。不同 DB、查詢或 ID 不合併。診斷卡只保留該操作最近一次判斷、時間和安全標籤。單一元件的執行被拒只限制該元件。換連線、改址、換憑證和版本更動後撤銷過期證據，拒收舊 401。認證資訊與原始回應不寫入診斷或測試報告。
- **執行**　實際提交的 POST 回 200 仍待根事件確認，Agent、Team、Workflow 各自核對完成事件。串流收據保留在畫面，結束或結果未確認時才依已知的識別碼查歷史。沒有任何測試性寫入探測或自動重送。原生詳情缺 `session_id` 時只停用比較。

CAP-01～CAP-10 為 P0，CAP-11 為 P1。本階段沿用 [原生直連與選用擴充](#native-agentos-api) 和 [CP-00 認證與隔離](#cp-00-api)。所有判定都在前端完成，無須修改 AgentOS、加裝 SDK 或提供新的能力端點。

### CAP-01、CAP-02　能力登錄與證據來源

以功能、操作與適用範圍為單位記錄能力。每筆保留狀態、原因代碼、證據來源（方法與路徑範本或設定欄位）、HTTP 狀態碼、檢查時間及能否重試。清單、單筆、執行與管理權限分開判斷。讀得到 Agent 清單，仍須等使用者實際送出 Chat 才能確認該次模型執行結果。

| 能力 | 優先採用的證據 | 判定範圍 |
| --- | --- | --- |
| 連線與部署 | 既有 `GET /health`、`/info`、`/config` | 前兩者只供診斷。沿用可讀且格式有效的設定作為啟用條件，公開服務須明確選擇免 Token。 |
| Agents、Teams、Workflows | 設定摘要及 `/agents`、`/teams`、`/workflows` 的實際 GET | 同一範圍以有效的即時清單為準。詳情欄位缺漏只影響依賴該欄位的內容。 |
| Sessions、Runs | `session.dbs`、`/sessions`、`/sessions/{session_id}/run-previews`、`/sessions/{session_id}/runs/{run_id}` | 依 DB、元件類型及資源 ID 核對。缺少比較所需的識別欄位，僅停用該筆比較。 |
| Data、Observe | 各自的設定及 `/memories`、`/learnings`、`/knowledge/config`、`/traces`、`/metrics`、`/eval-runs` | 沿用各功能原有的 DB、資料表與查詢條件。單一來源失敗不影響其他資料集。 |
| Operations、System | `/approvals`、`/schedules`、`/queue/stats`、`/queue/jobs`、`/registry` | 依部署與實際操作分開判斷。原生 3.2.1 範例的路徑清單未列出上述兩條 Queue 路由。佇列統計可讀也不保證工作清單可讀。 |

優先重用連線檢查與工作區正常讀取的結果。若需補充路由證據，可按需讀取同一服務的 `GET /openapi.json`，比對方法和路徑範本。規格列出路由只代表有宣告，無法證明已配置、已授權或能成功執行。規格缺項、無法讀取或版本不明時保留未知，不阻擋原生頁面。不得依伺服器名稱或版本號推斷功能。

### CAP-03　狀態與判定規則

| 狀態 | 證據與處理 |
| --- | --- |
| Unknown | 尚無足夠證據、可選設定欄位缺漏或宣告互相矛盾。保留按需確認途徑。 |
| Checking | 同一範圍已有讀取進行中，重用該請求。取消時回復仍有效的先前判定，否則回到 Unknown。 |
| Available | 目標操作成功且回應符合該版契約。合法空陣列或空分頁為可用但目前無資料。 |
| Unsupported | 僅採信適用於當前服務與操作、明確表示不支援的可靠宣告。單筆 404 僅表示該筆未找到，單次清單 404 也不足以永久停用功能。 |
| Not Configured | 該版本的設定或可辨識的結構化回應明示必要資源未配置。不得從空集合、缺欄位或 HTTP 503 單獨推定。 |
| Restricted | HTTP 403 限制該資源或操作，保留原因及其他可用來源。 |
| Error | 逾時、網路失敗、未能辨識的 5xx、格式錯誤等讀取失敗。提供局部重試，不回填零值。 |

HTTP 401 交由認證流程處理，只撤銷與請求相符的憑證版本。公開模式提示需要認證。不得改以其他帳號或連線重送。重新認證後重新判定該連線的能力。

### CAP-04～CAP-07　導覽、工作區、請求控制與替代操作

- **CAP-04、CAP-05**　自動模式下隱藏確認不支援的專屬入口、分頁及卡片。只有所有適用子功能均確認不支援或屬未啟用的選用擴充，才隱藏父入口。未配置、受限與暫時失敗保留各自說明。舊連結顯示限制與可用去處。
- **CAP-06**　已確認不支援的操作停止一般請求。未知能力只在有需要時使用既有唯讀 GET，不全站掃描、不送出測試寫入、不以建立 Run 或操作排程驗證能力。讀取沿用 15 秒逾時，禁止自動重送執行。
- **CAP-07**　七類 `/factory/*` 沿用下方選用端點對照。未勾選時隱藏專屬功能且零請求，這是使用者選項，不能當成伺服器不支援的證據。即使規格列出擴充也不自動開啟。擴充缺失或緩慢時保留原生詳情、流程圖、手動輸入及評估。歷史不可用時保留可用的即時對話。

### CAP-08～CAP-11　診斷、隔離、相容性與顯示偏好

- **CAP-08**　System → Capabilities 讀取上述前端狀態。Re-check 只重新確認所選範圍的有效宣告及必要唯讀來源，沿用擴充開關。僅揭露去識別化的證據，不記錄 Token、完整請求、原始回應、提示詞或私人資料。
- **CAP-09**　以連線 ID、正規化目標、使用者與憑證版本、功能及操作區隔狀態，依需要再區分 DB 與資源。切換、改址、換帳號或 Token、偵測版本變動及手動重查時，取消失效請求並拒收舊結果。不得讓遲到的成功或 401 改寫新連線。Direct 與 Mock 隔離。
- **CAP-10**　依版本、配置、權限核對實際請求、狀態轉移及應為零的請求。將原生服務、選用擴充與攔截故障的證據分開。路徑清單只供比對，不能取代實際執行與串流事件驗收。
- **CAP-11（P1）**　Automatic、Show all、Developer mode 只改變呈現與診斷細節。顯示更多入口不授予權限、不開啟擴充、不觸發額外掃描，也不能繞過請求控制。

## Native AgentOS API

2026-12-12（台灣）｜**Agent UI 獨立開源相容性，原生 3.2.1 基線已實作，擴充與比較驗收範圍見下文。** [能力計畫](agent-ui-capability-plan.md#native-agentos-scope) · [實作紀錄](agent-ui-implementation-log.md#native-agentos-implementation) · [驗收證據](agent-ui-verification-evidence.md#native-agentos-verification)

**3.2.1 實測邊界**　前端 `d89af71`，原生 SQLite 範例的 [106 條路徑](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/docs/native-paths.txt) 與 [權限矩陣](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/docs/native-agentos.md)。其他版本未測。

- GET /health 回 200、status，/info 回 200、agno_version、os_id、auth_mode。兩者作為診斷，公開讀取。啟用 security_key 時未帶 Bearer 讀 /config 及元件資源回 401，正確憑證回 200。公開服務由使用者勾選免 Token，仍以 /config 成功才啟用。要求至少一項元件清單或 session.dbs 陣列，缺少可選傳回值不代表零筆。
- 三類目錄為未分頁陣列，各項以唯一字串 id 選取。清單與連線檢查摘要不同時顯示提示並採用當前清單。側欄切頁清除舊元件與 run/session 選取，明確深連結保留目的頁合法欄位。
- 預設不探測擴充。使用者逐項宣告後才讀取，成功只代表當次資料可用。未宣告為未知，404 僅代表該資源未找到，403 為受限。401 只清除相符連線版本的憑證，公開模式則要求認證。15 秒逾時、5xx 和格式錯誤可重試。修改目標或認證時中止前版查詢，不快取錯誤為永久缺失。
- Chat 以 multipart POST /agents/{id}/runs 或 /teams/{id}/runs 傳 message 和 stream=true。Workflow 以表單 POST /workflows/{id}/runs 傳 message、stream=true、background=false。依序核對 RunCompleted、TeamRunCompleted 或 WorkflowCompleted，Team 和 Workflow 的內層 RunCompleted 不能代表根執行結束。讀取 /sessions、/sessions/{id}/runs、/sessions/{id}/run-previews 和 /sessions/{id}/runs/{run_id} 時依類型與 db_id 定位。3.2.1 範例部分詳情不回 session_id，缺少比較識別條件時不推定一致。觀測與擴充實驗資料分開授權。

以下保留選用端點對照及完整驗收條件。

**選用契約**　以下是待核對的前端行為，不代表所有 Agno 版本都提供相同路由。原生指目標 AgentOS 自身公開的 API。擴充指同一服務另行提供的選用端點。舊補丁僅涉及表中前三列，其他列是獨立能力。

| 選用 GET 端點 | 額外資料 | 缺少時的預期行為 |
| --- | --- | --- |
| `/factory/agents/{id}` | 分組、摘要、設計輸入輸出、原始指令、Skills 與版本 | 用 `/agents/{id}` 顯示有提供的角色、模型、工具及執行時指令。保留原生對話。 |
| `/factory/teams/{id}` | 成員補充說明、團隊定義與版本 | 用 `/teams/{id}` 顯示可見成員與執行時設定。未提供成員時不推定為空。 |
| `/factory/workflows/{id}` | 擴充步驟樹、版本、元件反向引用 | 用 `/workflows/{id}` 可解析的步驟繪圖，標明來源。資料不足時說明限制，不推斷沒有引用。 |
| `/factory/revision` | 定義版本 | 隱藏選用版本欄位，保留原生服務版本與健康狀態。 |
| `/factory/catalog` | Skills 目錄與引用 | 保留原生工具、模型及可讀的技能資料，不填造空目錄。 |
| `/factory/work-items` | 工單與情境選單 | 保留手動輸入、預覽與後端支援的執行方式。 |
| `/factory/experiments/runs` 及 `/{dataset}/{run}` 明細 | Langfuse 實驗 A/B 比較 | 僅限制該比較功能。原生 Traces、Metrics、Evaluations 與 Runs 比較分開判定。 |

- [x] **UI-NATIVE.01**　用實際版本的路由與回應核對 `/health`、`/info`、`/config` 的認證、必要欄位與缺值行為。區分未啟用認證、缺少憑證及權限不足。連線成立不代表模型可用。
- [x] **UI-NATIVE.02**　核對 `/agents`、`/teams`、`/workflows` 的清單格式、分頁、詳情 ID 與有效選取。記錄 `/config` 摘要和清單不一致時的取值與提示，避免跨類型共用 ID。
- [x] **UI-NATIVE.03**　定義支援、未支援、未知與受限的判定依據。優先使用可用的能力宣告或明確設定；缺少宣告時維持原生模式。禁止用寫入探測、背景掃描或伺服器名稱猜測。能力狀態依連線、目標與憑證版本隔離。
- [x] **UI-NATIVE.04**　逐列確認上述回應與替代行為。沿用 [CP-00](#cp-00-api) 的認證規則。401 處理相符憑證，403 表示該來源受限，單筆 404 不足以判定整類端點缺失。逾時、5xx、格式錯誤需可局部重試，不永久停用或回填零值。
- [x] **UI-NATIVE.05**　依版本補齊 Chat、Workflow 執行、Session、Run 與觀測讀取的最小請求、串流事件及結束狀態。用相同案例驗證有無擴充時的原生請求一致，失敗不得自動重送執行或切換服務。[三種擴充設定的串流與歷史](agent-ui-cap-321/factory-streams.json)均已驗。
- [x] **UI-NATIVE.06**　將已驗證的版本、端點、認證、權限、必要資料、替代行為及證據連結整理成公開對照表。原生支援、選用擴充與未測項目分列。

## CP Mock API

2026-12-12（台灣）｜**前端隔離規則已通過本機合成測試與正式建置反向檢查。** [能力計畫](agent-ui-capability-plan.md#cp-mock-scope) · [實作紀錄](agent-ui-implementation-log.md#cp-mock-implementation) · [驗收證據](agent-ui-verification-evidence.md#cp-mock-verification)

沿用 [CP-00 直連與匯入契約](#cp-00-api)。不新增 AgentOS 端點、請求標頭、模式欄位或檔案版本。[原型兩側](agent-ui-control-plane-prototype.html#control)的 ID、HTTP 狀態和對話均為示意。

- [x] **CP-MOCK.01　來源固定**　一般開發與正式建置只用直連。只有開發者明確啟動的獨立副本可載入攔截器。不得用 `NODE_ENV=development`、公開環境變數、網址參數、埠號、LOCAL／DEV／UAT／PROD、儲存值或匯入檔切換。連線 JSON v1 欄位維持原規格，拒絕額外的 `mock`、`mode` 等欄位。
- [x] **CP-MOCK.02　狀態有依據**　Direct 描述送出方式。只有作用中目標目前憑證的 `GET /config` 可讀且結構有效才標示 Connected。詳情重用 `GET /health`、`GET /info`、`GET /config` 最近結果，不額外輪詢。服務 ID 只取 `GET /info` 已取得的可公開 `os_id`，缺值、無效字串或疑似回顯憑證時顯示 Unknown。一般受保護資源回 401 會撤銷憑證，不為 `/config` 補造 401 或檢查時間。Mock 顯示 Simulated／Sample ID，網址只是標籤。兩者均不宣稱已驗證模型可回覆。
- [x] **CP-MOCK.03　示範留在本機**　示範身分、回覆和失敗情境只在副本內生效，與直連連線、Token、備份及檢視隔離。只讓 Next 的同源靜態檔和頁面導覽交由原生 `fetch` 讀取。未定義的業務請求回報不支援，不放行到外部。手動 Agent Chat 在本機依序產生 `RunStarted`、`RunContent`、`RunCompleted` 並關閉串流。失敗須停止等待，對真實 AgentOS 與模型的請求數均為 0。
- [x] **CP-MOCK.04　錯誤不切換來源**　直連 Chat 的 `POST /agents/{agent_id}/runs` 只送到該連線的目標。401、403、404、5xx、逾時、離線、無效回應或串流中斷都沿用原錯誤處理。不得改送測試服務、合成成功事件或填入範例資料。正式頁面與打包資源不得引用或提供攔截腳本。`pnpm check:direct --url http://127.0.0.1:3000` 會比對建置 ID、檢查首頁與舊書籤，並要求測試資源全部回 404。

## CP Frontend API

2026-12-12（台灣）｜**九項已由隔離前端核對，未連接實機。** 對照[能力計畫](agent-ui-capability-plan.md#cp-frontend-scope) · [實作紀錄](agent-ui-implementation-log.md#cp-frontend-implementation) · [驗收案例](agent-ui-verification-evidence.md#cp-frontend-verification)。路由見 [3.2.1 OpenAPI](agentos-api-openapi-3.2.1.md)，情境見[原型](agent-ui-control-plane-prototype.html#control)。合成回應只驗證前端處理方式，範例數值不構成實機欄位保證。

**共同邊界**　只對作用中連線使用既有 GET。沿用 [CP-00 API](#cp-00-api) 的目標、憑證版本、15 秒逾時、局部重試與切換隔離。401 只使相符版本失效，403 限制該來源，404 不推定已刪除，503 或逾時不填零。換環境、DB 或選取時取消失效讀取並拒收遲到結果。不得以寫入探測能力，不新增比較端點或背景掃描。

### Operations Center

- [x] **CP-OPS.01**　沿用 Overview 的 `GET /sessions`（選定 `db_id`、`page=1`、`limit=5`、`sort_by=updated_at`、`sort_order=desc`）及 `GET /sessions/{session_id}/run-previews`（`type`、`db_id`）。每個 Session 只取可核對的最新父 Run，標示樣本與讀取失敗。部署範圍另讀 `GET /approvals?status=pending` 的 `meta.total_count`、`GET /queue/stats` 的 `counts.queued` 和 `oldest_queued_age_seconds`、`GET /schedules`。按需讀 `GET /queue/jobs` 和 `GET /schedules/{schedule_id}/runs`。管理來源均不帶 DB 篩選，分頁只代表已載入範圍。
- [x] **CP-OPS.02**　只把已確認的 Run 或排程執行失敗列為失敗，待審、暫停、排隊另列，來源不可讀單獨提示。嚴重度是前端排序規則，失敗優先於待處理。待審等待時間取本次讀取時間減 `created_at`（epoch 秒），佇列最久等待只用統計值，不套到個別工作。缺值、未來時間及單位不明均為未知，排在有效值後。排程啟用不代表成功，Queue 僅取白名單欄位，排除原始 payload 與錯誤內容。
- [x] **CP-OPS.03**　依 CP-00.07，以連線、DB、元件類型與 ID、Session、Run 核對 `GET /sessions/{session_id}/runs/{run_id}`。多 DB 缺來源時先選擇，回應識別衝突則停止導覽。排程履歷須符合 `schedule_id`。返回狀態只在相同資料範圍恢復。

### Run Compare

- [x] **CP-RUN.01**　`GET /sessions/{session_id}/runs` 可讀陣列或 `data` 分頁。比較選單使用 `limit=10` 與 `before_run_index`，依 `meta.has_more` 或 `has_more` 及父 Run 的最小 `run_index` 取得較舊頁，向前返回使用已記錄的游標，詳情沿用 `GET /sessions/{session_id}/runs/{run_id}`。A、B 各自核對 `session_id`、`run_id`、對應的 `agent_id`／`team_id`／`workflow_id` 及回傳的 DB（如有）。同一連線版本、DB、元件類型與 ID 才可比較，兩筆完整識別須不同。Workflow 父 Run 使用 `type=workflow`，Session 保留實際儲存類型。缺證據不自選最新紀錄。
- [x] **CP-RUN.02**　狀態取父 Run 的 `status`。用量取 `metrics.total_tokens`，耗時僅在欄位單位可核對時換算，如 `duration_ms`、`duration_seconds`。兩側同義且數值有效才算 B − A，保留 0，不加總父子耗時。`run_input`、`content`、`tools`、錯誤只顯示允許欄位，不把內容寫入 URL、儲存或日誌。
- [x] **CP-RUN.03**　沿 `step_results[].steps` 遞迴保留路徑，以可驗證的步驟識別及必要的嘗試次序配對。重名、重試或版本差異導致歧義時標示未配對，不靠陣列位置猜配。從指定側進入 `GET /traces`，帶該側 `db_id`、`session_id`、`run_id`。零筆停止，多筆由使用者選取。

### Configuration Diff

- [x] **CP-DIFF.01**　使用 `view=control&control_tab=configuration-diff`，預設與未知值仍回 Connections。每次手動擷取只讀作用中環境。明確保留的 A 快照可跨正常切換，切換會清空 B，須另行擷取。僅在當頁記憶體保留兩份投影、來源連線 ID／名稱／環境、憑證版本、時間及完整性。排除 Token、原始設定、提示詞、工具參數與 Run 內容。清除快照、來源移除、改址或憑證更換／失效時撤下相應資料，重整後全清。非作用中來源與編輯器沿用原憑證的設定檢查也適用 401 撤銷。不得寫入 Web Storage、IndexedDB、URL、歷史、日誌或 CP-00.10 備份。
- [x] **CP-DIFF.02**　`GET /config` 取得可見元件摘要。按選定範圍讀 `GET /agents/{agent_id}`、`GET /teams/{team_id}`、`GET /workflows/{workflow_id}`。只比對元件類型與 ID、公開名稱、模型 ID／provider、工具識別、成員 ID、步驟路徑及所引用元件。版本僅採來源明確提供且可核對的值。無序清單忽略排列，Workflow 保留步驟順序。缺欄、讀取失敗或截斷均保留未知，不能以空陣列掩蓋。
- [x] **CP-DIFF.03**　從各側工具清單、`members`、`steps` 與 `else_steps` 的 Agent／Team 引用建立可驗證的關係。有明確工具 ID 時追查同 ID 的已知使用者。僅有名稱時只在同一元件內對照。名稱衝突或缺識別不合併，僅列所選範圍內可確認的路徑。比較與反查在本機完成，不回讀非作用中環境。未核對歷史定義時不得把快照版本套到歷史 Run。

## Global Search and Saved Views API

2026-12-12（台灣）｜**前端資料與導覽契約已逐項透過合成請求核對。** 同號對照見[能力計畫](agent-ui-capability-plan.md#global-search-and-saved-views-scope) · [實作紀錄](agent-ui-implementation-log.md#global-search-and-saved-views-implementation) · [驗收案例](agent-ui-verification-evidence.md#global-search-and-saved-views-verification)。情境見[原型](agent-ui-control-plane-prototype.html#control)，路由依 [3.2.1 OpenAPI](agentos-api-openapi-3.2.1.md)。沿用 [CP-00 API](#cp-00-api) 的作用中連線、憑證版本、逾時與回應隔離。以下不增加任何服務端路由。

### Global Search

- [x] **CP-SEARCH.01**　開關面板、輸入、移動選取及清空不觸發 AgentOS 請求。搜尋字串與最近入口只留當頁記憶體，不寫入 URL、歷史、儲存或日誌。未連線時僅供本機導覽。選取工作區後由目的頁沿用既有讀取。
- [x] **CP-SEARCH.02**　索引重用已取得的 `GET /config`、元件與工具目錄摘要、已載入的 Session／Run／Trace 識別與目前可用的本機檢視。以連線版本、適用的 DB、類型和完整識別分隔結果。僅含顯示名稱、必要識別及導覽資訊，不含訊息、原始輸入輸出、提示詞、工具參數或 Token。無逐鍵查詢、背景掃描或跨部署查詢。換 DB 撤下舊 DB 項目，切換連線、換憑證或相關 401 清除舊索引與最近入口。
- [x] **CP-SEARCH.03**　精確 Run 查詢需有 DB、元件類型與 ID、Session 及 Run，沿用 `GET /sessions/{session_id}/runs/{run_id}` 的 `db_id`、`type` 和回應身分核對。Workflow 父層用 `type=workflow`。精確 Trace 查詢沿用 `GET /traces/{trace_id}`，帶 `db_id` 及已確定的 `run_id`（如有）。精確導覽帶 `exact_record=1`。目的頁重讀時再次核對識別，子 Run、缺必要欄位、衝突 DB 或無法驗證的 Trace 不顯示為命中結果。403、404、逾時分別提示，不擴大查詢或猜配。

### Saved Views

- [x] **CP-VIEW.01**　只保存已驗證的結構化條件。共用 `view`、`db_id`。Runs 可含 `session_type`、`component_id`、`runs_status`、`runs_created_after`、`runs_created_before`。Observe 以 `observability_view` 區分 Traces 的 `trace_status`、Metrics 的 `metrics_start`／`metrics_end` 或相對時間選項。固定日期與相對時間互斥。排除自由文字搜尋、Session／Run／Trace 詳情 ID、頁次、游標、原始 URL 和回應內容。
- [x] **CP-VIEW.02**　檢視使用獨立的版本化本機結構，包含穩定檢視 ID、非機密名稱、所屬連線 ID、釘選狀態與允許條件。名稱只作純文字。管理操作零遠端請求。不得保存端點、憑證或載入結果，亦不併入 CP-00.10 連線備份。相同網址不同 ID 不共用。改址時產生新連線 ID，改名仍保留 ID。改址或移除來源時撤下舊綁定，換憑證後須重驗可見範圍。未知版本或無效條件不自動套用。
- [x] **CP-VIEW.03**　依目標工作區白名單重建查詢，清除舊項目選取並從第一頁開始。Runs 選定 Session 後才對 `GET /sessions/{session_id}/runs` 套用狀態及 epoch 秒時間界線。Traces 用 `GET /traces` 的 `status`，Metrics 用 `GET /metrics` 的 `starting_date`、`ending_date`（UTC，含首尾日，近 7 天含當日）。分享只帶可公開的工作區、分頁、狀態與日期條件，不帶本機名稱、檢視 ID、DB、元件 ID、端點或憑證。接收者須先確認目標與必要範圍，無法安全重建時不產生連結。`shared_view=1` 在確認前阻止目的頁掛載。確認後先核對作用中的 `GET /config`，再依白名單重建查詢。`runs_pick`、`catalog_item` 與 `exact_record` 等暫態定位資訊不進入分享及檢視儲存。

## CP-00 API

2026-12-12（台灣）｜**純前端連線契約已通過隔離測試。** 對應[能力計畫](agent-ui-capability-plan.md#cp-00-scope)、[實作步驟](agent-ui-implementation-log.md#cp-00-implementation)與[驗收案例](agent-ui-verification-evidence.md#cp-00-verification)。以下勾選代表前端依契約完成並有同號測試證據。無新增後端路由、資料表、登入服務或部署工作。舊版契約與部署紀錄僅供相容性查閱。

前端 `4a94f0f` 加 2026-12-12 工作目錄修改。以下勾選對應[同號合成結果](agent-ui-verification-evidence.md#cp-00-verification)。.01～.04 由 `migration`、`broken`、`disabled`、`reload`、`main`、`errors` 核對，.05～.08 由 `guards`、`stream`、`ops`、`matrix` 與內建瀏覽器實際操作核對。.09 的版本、命令與邊界見[交接](agent-ui-implementation-log.md#cp-00-implementation)。增補 .10 由 `files` 與原生檔案操作核對，.11 由 `feedly` 與 `hydration-control` 核對。本輪無實機 HTTP 結論。

- [x] **來源核對**　[3.2.1 OpenAPI](agentos-api-openapi-3.2.1.md)列有下方讀取操作。[離線 HTML](agent-ui-control-plane-prototype.html)禁止對外連線，`probe()` 模擬結果。原型的 `200`、`401`、`403` 均非實機回應。
- [x] **CP-00.01　本機狀態**　連線清單的新增、修改、刪除、選取、搜尋、篩選和清除憑證均由瀏覽器處理。持久化僅允許結構版本、`connections[]` 每筆的 `id / name / environment / baseUrl` 和可空的 `activeId`。ID 穩定、唯一，不能因重新排序、改名或相同 URL 互相覆蓋。舊 `endpoint-storage` 的合法 `selectedEndpoint` 只遷移為未驗證的候選。損壞或禁用儲存時可在本頁繼續，提示重整後不保留。
  - [x] **分頁記憶體**　Token 逐 ID 綁定已正規化的目標，另存憑證版本、檢查序號及結果。`selectedId` 僅決定檢查詳情。重整後狀態回到待輸入或未測試。`localStorage`、`sessionStorage`、IndexedDB、URL、導覽歷史、一般匯出、錯誤與日誌均不得含 Token。僅 .10 明確選擇的加密備份可攜帶密文。現有事件游標不可含憑證。早期以 `sessionStorage` 保存 Token 的紀錄不適用本期。
- [x] **CP-00.02　請求目標**　用 URL 解析器驗證完整基底。只接受 HTTPS，開發用 loopback 可為 HTTP，PROD 限 HTTPS。拒絕內嵌帳密、查詢字串、片段與不合法目標。保留協定、主機、非預設埠及基底路徑，移除尾端斜線。例 `https://dev.example.org/os/a/` 的健康路徑是 `https://dev.example.org/os/a/health`。目標不得由分享網址、HTTP 重新導向或舊的 7777 規則替換。
  - [x] **直連**　瀏覽器只向已確認目標送出請求。受保護讀取按該筆加入 `Authorization: Bearer <token>`，不帶其他環境的 Cookie，不轉往 `/api/agentos` 或 `/api/integrations/status`。CORS、TLS、混合內容或網路問題導致沒有可讀 HTTP 狀態時回報「無法連線」，不捏造狀態碼或改送其他主機。仍可編輯本機設定。
- [x] **CP-00.03　唯讀測試**　每次僅對指定目標執行下表檢查。每項獨立計時、可取消、15 秒逾時。以實際回應產生狀態及檢查時間。清單不主動輪詢所有環境。重試個別來源只更新該來源。連同下方結果判讀驗證後才勾選。

| 檢查 | 請求與身分 | 最小投影及判定 |
| --- | --- | --- |
| Health | `GET /health`，不帶 Token | `status` 為 `ok` 表示健康。HTTP 可達、服務健康與已授權各自判定。 |
| Runtime | `GET /info`，不帶 Token | 可顯示 `agno_version`、`os_id`、`name`、`auth_mode`。缺欄位顯示未知，不猜版本或使用者身分。 |
| Configuration | `GET /config`，只帶該筆 Token。未輸入時略過受保護讀取 | 200 且通過結構檢查才標示設定可讀。沿用 `AgentOSConfigSummary` 的元件摘要、`session.dbs[].db_id` 與顯示名稱。檢查卡只顯示狀態，原始設定不落地。 |

**CP-00.03 結果判讀**　作用中且當前版本設定可讀才顯示 Connected，非作用中顯示 Available 與最近檢查時間。其他檢查失敗仍獨立呈現。未測試、無 Token、格式錯誤、取消與逾時均須可辨。200 空清單屬可見資料為空。401 只讓發出請求的相符憑證版本失效，403 保留憑證並標示該來源受限。404 不推論整台缺功能，503 未確認原因前顯示暫時不可用。不得從 health 或測試結果推定寫入權限。

- [x] **CP-00.04　草稿隔離**　測試只讀草稿快照。修改目標或憑證後撤下舊測試結果。改目標不能沿用已存 Token，取消草稿則保留原記錄。Save 不啟用其他連線。刪除、清除此筆或清除全部後，相關進行中請求不得回填憑證與舊結果。
- [x] **CP-00.05　切換隔離**　請求關聯 `connectionId + baseUrl + credentialVersion + requestId`。工作區另核對作用中連線版本、DB 與資源。即使 A → B → A 或同址換身分，過期成功、失敗、401 和串流事件都不得改寫新狀態。切換、離開、清除只終止本機讀取，不會送出取消、續跑或重送 Run 的請求。
- [x] **CP-00.06　路由**　`view=control` 預設 Connections，`control_tab=operations` 指向 Operations。未知分頁回 Connections。兩者只影響顯示，不攜帶端點或權杖。返回舊資源連結時，無法確認同一連線就先選擇目標，不得以新的憑證自動查舊資源。
- [x] **CP-00.07　唯讀營運**　沿用既有讀取。未選定連線或未授權時只提供本機管理與補 Token。可用欄位如下，缺值顯示未知。實際部署缺少某個來源時，其餘來源仍可用。

| 畫面 | 既有操作 | 使用限制 |
| --- | --- | --- |
| 待審 | `GET /approvals?status=pending` | 用 `meta.total_count` 與可見記錄，不能把 PAUSED 的 Run 當作待審件。 |
| 佇列 | `GET /queue/stats`，展開才讀 `GET /queue/jobs` | 用 `counts.queued` 及允許的工作摘要。缺值與 0 分開，不呈現 payload 或原始錯誤。 |
| 排程 | `GET /schedules`、`GET /schedules/{schedule_id}/runs` | 按需查履歷。排程已啟用不代表執行成功。以上三組來源無 `db_id` 篩選，不能標成所選 DB 合計。 |
| Run 與 Trace | `GET /sessions/{session_id}/runs/{run_id}`、`GET /traces` | 僅在來源可核對部署、DB、元件、Session、Run 時導覽。多 DB 不明時先選 DB。Workflow 父層使用 `type=workflow`。帶精確 `run_id` 的 Trace 無結果時停止，不改抓其他 Run。 |

- [x] **CP-00.08　瀏覽器測試**　於測試中攔截請求，核對方法、目標、帶不帶授權、使用的測試身分及次數，只輸出比對結論。合成回應不能成為正式斷線時的替代資料。
- [x] **CP-00.09　結案核對**　將上列項目連到[同號驗收結果](agent-ui-verification-evidence.md#cp-00-verification)，標清模擬或實測。本期不以實機、代理、容器或新增服務為必要條件。

- [x] **CP-00.10　連線檔契約**　全程使用瀏覽器檔案與記憶體，無上傳、後端 API 或 AgentOS 讀寫。檔案只代表使用者保存的連線，不包含遠端 `GET /config`、檢查結果、作用中 ID 或工作區資料。
  - UTF-8 JSON，最大 1 MiB、1～500 筆。一般格式為 `{"format":"agent-ui.connections","version":1,"connections":[{"id":"example-1","name":"Local","environment":"LOCAL","baseUrl":"http://localhost:7777"}]}`。欄位白名單，ID 為 1～128 個英數、底線或連字號且不得重複。非空名稱、已知環境、.02 目標限制，任一列錯誤整檔拒收。
  - 可另外勾選含 Token 的加密備份，密碼至少 12 字元並再次確認。外層僅允許 `format` 為 `agent-ui.connections.encrypted`、`version` 為 1、Base64 的 `salt`、`iv`、`ciphertext`。Web Crypto 以隨機 16 bytes salt、PBKDF2-HMAC-SHA256 600000 次自 UTF-8 密碼導出 AES-256-GCM 金鑰，隨機 12 bytes IV，密文含 128-bit 驗證標籤。解密後格式同一般檔，每筆加上 `token`（可為空）。不保存密碼、金鑰或明文 Token。加密不可用時不得降級輸出含 Token 的明文。密碼錯誤、檔案損壞或取消時不改清單。
  - 以 ID 合併。不同 ID 即使同址也獨立新增。已存在的 ID 只在名稱、環境與正規化 URL 全同且本機尚無 Token 時可補回該筆密文內的 Token，其餘跳過。確認前預覽每筆處理方式，匯入不啟用或切換部署。新增或補回憑證者須重新驗證，沿用 .01 的儲存白名單。匯入檔案須來自可信來源。
- [x] **CP-00.11　啟動**　伺服器標記保持不變，客戶端只接受已存在的特定 Feedly 屬性。此處不涉及任何授權或 API 變更。

## 既有部署契約與歷史紀錄

最後更新：2026-12-09（台灣時間）。本文件保留 2026-11-21 Agno 2.9.0 的歷史 OpenAPI inventory，並以 Docker 中執行的 Agno 3.2.1 AgentOS 為目前契約。Live API check 在 Docker 容器與本機 Agent UI 執行；只記路由中繼資料、狀態與欄位名稱，不存憑證、prompt 或原始設定。

2026-12-09 用戶端補充：Workflow／Runs 共用唯讀 GET 設有 15 秒期限，逾時顯示可重試錯誤，呼叫端取消仍維持取消語意。Session list 的 `type` 表示儲存類型；Workflow 父層 Run 清單和詳情始終用 `type=workflow`，Session compaction 仍用實際的儲存類型。恢復 Langfuse 並重啟本機 AgentOS 後，`/health`、授權 `/workflows` 和現有 Session／Run GET 回復成功，見[驗收證據](agent-ui-verification-evidence.md#2026-12-09-workflowrunsobserve-desktop)。

2026-12-10 用戶端補充：Workflow 與 Runs 的精確導覽沿用同一 DB、元件、Session 和 Run。Session 索引缺席時，Workflow 以相同 DB 和 `type=workflow` 讀取精確 Run，並要求回傳 Run、Session、Workflow 身分全部相符。保存的 `workflow_revision` 與目前定義不同時，UI 仍可查看該 Run 的原始結果和事件。步驟結果先依 `step_id` 比對，只有名稱唯一且沒有互相衝突的 ID 時才採名稱推定。隔離驗收包括具名 DB 的 Team storage、無索引 Run、重試、同名歧義及 revision 衝突。見[驗收證據](agent-ui-verification-evidence.md#2026-12-10-workflowruns-與-observe)。

2026-12-10 其餘桌機工作區使用 3.2.1 既有讀取路由。Overview 取更新時間排序的前五筆 Session，用相同 DB 查 `/sessions/{session_id}/run-previews` 並呈現各 Session 的最新父層 Run。待辦數字來自 `/approvals?status=pending` 的 `meta.total_count` 和 `/queue/stats` 的 `counts.queued`。System 以 `system_section` 定位區段，展開特定排程時才查 `/schedules/{schedule_id}/runs`。Chat 的精確 URL 保存 `db_id`、元件、`session` 和 `run_id`，SSE 續接沿用保存的游標。見[驗收證據](agent-ui-verification-evidence.md#2026-12-10-其餘桌機工作區)。

## 快照摘要

- 目前 runtime 為 Agno 3.2.1、OpenAPI 3.1.0：117 paths、149 HTTP operations、196 schemas。POC Factory extension 包含 catalog、definitions、work-items 與 read-only experiment-run routes。
- `/factory/experiments/runs` 及詳情路由沒有 OpenAPI operation-level security 宣告；AgentOS middleware 實際要求 Bearer，無 Authorization 回 401，授權清單回 200。
- 本機 Langfuse 為 v3.227.1；目前有 2 個 POC datasets／4 runs，其中 2 個 deterministic review-gate runs、2 個 model-backed Testing runs。`/api/public/experiments` 回 404；該 Experiments API 需 Langfuse v4 write mode。可用 v3 SDK 對 datasets、runs、traces 做唯讀查詢。

## Agent UI UX 改版資料契約

2026-12-08｜本節供[全站改版](agent-ui-capability-plan.md#agent-ui-ux-改版計畫)串接使用，依目前 3.2.1 inventory、UI client 與下方驗收紀錄整理。表內端點沿用既有契約。畫面組合、狀態推導及配對統計由 UI 負責。本輪僅記錄計畫。路由的其餘參數及 schema 見 [3.2.1 OpenAPI 清單](agentos-api-openapi-3.2.1.md)。

| 工作項／區段 | 現有來源 | 實作與限制 |
| --- | --- | --- |
| **UX-00／UX-01 頁首、總覽** | `GET /health`、`/info`、`/config`、`/factory/revision`、`/sessions` 及已啟用的管理摘要 | Health、部署／Factory 版本、runtime 元件、DB 範圍與近期紀錄分開取用。近期清單只代表查詢範圍及回傳排序。管理摘要依各路由的權限與回應呈現。 |
| **UX-02 Chat** | `GET /sessions` 及 session/run detail。`/agents/{agent_id}/runs`、`/teams/{team_id}/runs` 的既有提交、stream、cancel／continue／resume。`GET /sessions/{session_id}/media/{storage_key}` | 採 exact component／session／run 身分。沿用既有 multipart 與 media 檢查。保存對話使用回傳的 `input_media`。storage 503 時提示不可用。SSE `RunContent` 依 delta 追加，Resume 依既有 `last_event_index` 接續，不把 child lifecycle 當成 parent。 |
| **UX-03 Workflows** | `GET /workflows`、`/workflows/{workflow_id}`、`/factory/workflows/{workflow_id}`、`/factory/revision`、`/factory/work-items` 與 Session Run GET | Native runtime 與 Factory 定義可獨立成功。來源及 revision 各自標示。Run 路徑繼續使用 Session Run 的 DB scope。Launcher 按下方 [Run 操作契約](#2026-12-05-workflow-run-operation-schema-verification)及 POC 的 work-item 驗證送出。 |
| **UX-04 Agents／Teams** | `GET /agents`、`/teams` 及各自單筆。`/factory/agents/{agent_id}`、`/factory/teams/{team_id}`、`/factory/catalog` | 以 component type／ID 對應兩種來源。模型、tools、Team member、instructions、Workflow 關聯與 settings 依實際欄位呈現。某一來源失敗時保留讀取成功的區塊。 |
| **UX-05 Runs** | `GET /sessions`、`/sessions/{session_id}`、`/sessions/{session_id}/runs`、`/sessions/{session_id}/runs/{run_id}`、`/sessions/{session_id}/compactions` | Session list 的 `type` 是儲存類型。Workflow run 讀取用 `type=workflow`。在同一 DB 合併 `workflow_id` 相符的跨類型 Session，依 session ID 去重。保留 `db_id`、日期／狀態與既有分頁／cursor。Team 的 child rows 不計為額外 parent runs。 |
| **UX-06 Tools** | Runtime 元件詳情、`GET /factory/catalog`、`GET /config` | 工具 schema 由 runtime component detail 取得。完整 Skill 反向索引來自 Factory snapshot。模型摘要讀 `available_models`。目前 3.2.1 的 `GET /models` 實測回 404。 |
| **UX-07 Knowledge／Memory／Learnings** | `GET /knowledge/config`、`/knowledge/content` 與有配置的來源路由。`POST /knowledge/search`。`GET /memories`、`/memory_topics`、`/user_memory_stats`、`/learnings`、`/learnings/users` | 依各 route 傳 `db_id`、適用的 `knowledge_id`、`table` 及分頁或篩選。Knowledge Search 是使用者明確送出的檢索，依能力及請求 schema 控制。已知環境 Knowledge config 無 DB 回 503、所選 DB 回 404，依實測訊息提示未配置。有效 Memory／Learnings 零筆以成功空清單處理。 |
| **UX-07 File System** | `GET /filesystem/entries`、`/filesystem/files`、`/filesystem/search`、`/filesystem/content` | 一次只傳 `agent_id` 或 `namespace`。entries 排序用 `type`，files 用 `updated_at`。有效欄位含 `size`，`path` 排序回 422。明確查詢才送 `query`，開啟檔案才送 `path`。已知未配置的 scope 可回 404。未選範圍的空結果無法證實配置。 |
| **UX-08 Traces／Metrics** | `GET /traces`、`/traces/{trace_id}`、`/trace_session_stats`、`/metrics`、`/os/metrics/*` | Trace URL 帶 exact Run／Session／DB 或明確 trace ID，取得 match 才列關聯。不以最新紀錄猜配。Metrics 依端點支援的 DB／資料表與 inclusive UTC 日界查詢。區分 0、無分母及缺欄。成本欄位未提供。Session Runs 的 `created_after`／`created_before` 則是 epoch 秒。 |
| **UX-08 內建評測** | `GET /eval-runs`、`/eval-runs/{eval_run_id}` | 使用 `eval_types` 傳評測類型。`type` 及相應 ID 用於元件種類。沿用 `model_id`、`db_id`、分頁與既有排序。若新增 table selector，詳情與清單同帶 `table`。以回應的 `eval_type`、元件／模型、`eval_data`、`eval_input`、時間為來源。分數、單位、預期、實際輸出與評分理由要有該類型可靠欄位才投影，其餘明示未提供。近期驗收只確認 200／0。 |
| **UX-08 Langfuse A/B** | `GET /factory/experiments/runs`、`GET /factory/experiments/runs/{dataset_name}/{run_name}` | 依下方既有 Langfuse v3 契約及 Bearer middleware。路徑參數各自編碼。清單及詳情的 `meta.truncated` 要顯示，分單側與資料未完整的情況。沿用 `experiment_a`／`experiment_b` 的 run 選取。 |
| **UX-09 System** | `GET /health`、`/info`、`/config`、`/factory/revision`、`/approvals`、`/schedules`、`/schedules/{schedule_id}/runs`、`/queue/stats`、`/queue/jobs`、`/registry`、`/components`、`/service-accounts` 與既有整合 health probes | 管理卡依各自查詢與權限判斷。Queue stats 與分頁清單是兩個來源，沿用最新白名單。排程 history 展開才讀，只有可唯一識別的紀錄提供 Run 連結。Scheduler 背景執行仍關閉。Gateway／Backstage／Langfuse 200 只表示 health probe 可達。連結使用已設定的宿主機網址。 |

### Workflow 與 Runs 的資料身分

- Graph 已有的 Run 深連結包含 `view=workflows`、`factory_kind=workflow`、`factory_id`、`db_id`、`session_id`、`run_id`。Runs 沿用 `view=runs`、`session_type`、`component_id` 和相同的 DB／Session／Run。選取歷史 Run 時，先核對回應中可用的 Run、Session 與元件識別，再以該 Run 的事件與 `step_results` 投影。翻頁或缺 Session 索引時保留現有 exact-run fallback 與身分核對。
- 已觀察到巢狀 `step_results.steps`。結果狀態以 `is_paused`、`success`、`error` 推導。無明確結果的已回傳紀錄用「已紀錄」。步驟輸出取實際 `content`，duration、event time 等來自可識別的 metrics 或事件欄位，缺少時保留未知。Run status 取父 Run 的 `status`，日常 UI 顯示「失敗」可映射 API 的 `ERROR`，查詢只傳 API 白名單。
- Runtime workflow detail 有 `version` 查詢參數。現有 saved run 樣本沒有可核對的歷史 definition revision。UI 顯示目前定義與歷史版本的可用性。只在證據可唯一對應時標記節點，已知版本不符或名稱歧義時仍顯示可取得的 Run events／results。版本或嘗試識別不足時不推算節點執行路徑。

### 評測與跨頁狀態

- A/B 僅在相容的 dataset／scope 內對同一 `dataset_item_id` 取兩側資料。確認同名分數在兩側語意、型別與版本一致後，才計算數值 delta。保留 `scores[].comment` 與來源，類別分布標明有效筆數。0 是有效分數。缺分數、單側、部分失敗與資料截斷是不同狀態。沒有有效數值配對時顯示無可比較資料。回應截斷時明示統計根據已載入的案例。
- 內建評測沿用 `view=observability&observability_view=evals` 及既有 `eval_*`／`db_id`。兩側實驗選擇沿用 `experiment_a`／`experiment_b`。新子頁或案例欄位先核對 URL allowlist 並驗舊網址。Trace 外連需要回應的 `trace_url`。AgentOS Run 連結以可驗證的 `component_type`、`component_id`、`session_id`、`agno_run_id` 及可確定的 DB 範圍建立。只有 trace 的 review-gate 案例仍可查看 trace。
- 各讀取沿現有同源 proxy 與認證流程。成功空陣列、401、403、查無 ID 或 scope、422 參數錯誤、配置相關 503 及暫時性失敗按實際路由與回應處理。跨頁只帶必要識別和篩選。憑證及內容留在各自既有的處理範圍。局部 Retry 以目前的 scope 重查相關區塊。

### Observe（Traces 與 Metrics）前端投影與防呆契約（2026-12-11 已實作）

本輪 Traces 與 Metrics 使用原有唯讀 GET 並統一套用 15 秒逾時與取消。隔離環境已驗精確 Trace、局部重試與 Metrics 邊界。正式原生 Traces 成功回傳空集合，原生 Trace 與外部 Langfuse 的正向實際對應仍待資料。詳見[驗收證據](agent-ui-verification-evidence.md#2026-12-11observe-工作台與窄版驗收)。

本節對應 [agent-ui-ux-prototype.html](agent-ui-ux-prototype.html) 與[能力計畫 UX-08A～08D](agent-ui-capability-plan.md#2026-12-10-observe-metrics-與-traces-ux-精進規格)。**無需新增或修改任何 AgentOS 後端路由**；所有資料皆來自現有 3.2.1 唯讀 GET 端點與 `agent-ui-delivery/src/types/os.ts` 型別。

#### 1. 必留 URL Query Keys（不可更名或移除）
- 共用：`view=observability`、`observability_view=traces|metrics|evals`、`db_id`。
- Traces：`trace_run_id`、`trace_session_id`、`trace_status`、`trace_id`、`trace_page`。
- Metrics：`metrics_start`、`metrics_end`、`metrics_table`。
- Evaluations：`eval_source`、`eval_page`、`eval_run_id`、`experiment_a`、`experiment_b`。
- 視覺互動狀態（專注檢視 `focusMode`、瀑布圖／樹狀切換、Span 展開／收合、Span 詳情子分頁、Metrics 主圖指標切換、圖表選取日）保留於元件本地 state，不寫入 URL allowlist。

#### 2. Traces（`GET /traces`、`GET /traces/{trace_id}`、`GET /trace_session_stats`）投影規則與防呆
| 畫面區塊／規則 | 實際 API 欄位與型別（見 `src/types/os.ts`） | 實作防呆（避免常見錯誤） |
| --- | --- | --- |
| 清單列 | `TraceSummary`：`trace_id`、`name`、`status`、`duration`（**字串**）、`start_time`、`end_time`、`total_spans`、`error_count`、`run_id`、`session_id`、`agent_id`／`team_id`／`workflow_id` | `duration` 為字串而非毫秒數字；列內相對長度條若需數值，須以 `Date.parse(end_time) - Date.parse(start_time)` 計算，無法解析時隱藏長度條、保留原文字。 |
| 巢狀 Span 展開 | `TraceDetail.tree: TraceNode[]`，每個 `TraceNode` 含可選 `spans?: TraceNode[] \| null` | **不可假設 API 回傳扁平陣列**；須遞迴展平 `tree` 並記錄 `depth`、`parentId`、`hasChildren`。同時保留 API 回傳單筆 `TraceNode`（無 `tree` 欄位）的既有降級顯示。 |
| Waterfall 瀑布圖座標 | `TraceNode.start_time`、`TraceNode.end_time`（ISO 字串） | 以根 Trace（或所有可解析 Span 的 `[minStart, maxEnd]`）計算 `left%` 與 `width%`。若時間戳缺席、無法解析或總長 `<= 0`，**禁止輸出 `NaN%`／`Infinity%`**，改降級顯示階層樹或純文字耗時。 |
| 葉節點耗時分布條 | 僅取 `!node.spans \|\| node.spans.length === 0` 的葉節點依 `node.type` 彙總 | **不可把父層與子層耗時一起加總**（否則總和會大於實際 Trace 耗時）。無法算出正數毫秒時隱藏此條。 |
| 錯誤根因定位 | 搜尋遞迴展開後最後（最深）一個 `status.toUpperCase() === 'ERROR'` 或有 `error` 文字的 Span | 詳情頁首提供一鍵跳轉按鈕；Span 詳情中 `error` 區塊**必須顯示於 Input／Output 之前**。 |
| 輸入／輸出／Metadata | `span.input`、`span.output`、`span.metadata`、`span.extra_data` | `null`／`undefined`／`""` 一律明示 `Not returned`；物件採格式化 JSON 呈現並提供複製與完整 Trace Raw JSON disclosure。 |
| 僅 `session_id` 查詢 | URL／篩選含 `trace_session_id`、無 `trace_run_id`、無 `trace_id`，且清單筆數 `> 1` | 顯示「此 Session 的相關 Traces，不自動推測對應 Run」提示，**禁止自動選取並載入第一筆詳情**。 |
| 精確 `run_id` 空結果 | `trace_run_id` 有值但 `GET /traces` 回 200／0 筆 | 顯示精確查無此 Run 原生 Trace 之空狀態，**禁止改查未篩選清單或猜配最新一筆**。 |
| 跨頁關聯與 Langfuse | `run_id`、`session_id`、`agent_id`／`team_id`／`workflow_id`、`db_id` | 僅在回應具備可驗證身分時顯示 `關聯 Run` 連結；外部 Langfuse 連結僅於已配置宿主機網址時出現，並保留相同 `trace_id`，與原生 Trace 明確區隔。 |
| Session 統計錯誤隔離 | `GET /trace_session_stats` | 擁有獨立錯誤狀態與獨立 `重試` 按鈕；失敗時不影響 `GET /traces` 清單與詳情。 |

#### 3. Metrics（`GET /metrics` 與 6 個 `GET /os/metrics/*`）投影規則與防呆
| 畫面區塊／規則 | 實際 API 欄位與白名單 | 實作防呆（避免常見錯誤） |
| --- | --- | --- |
| 日期與資料表參數 | `starting_date`、`ending_date`（`YYYY-MM-DD`，UTC inclusive `>=` 與 `<=`）、`db_id`、選填 `table`（僅 `GET /metrics` 支援 `table`） | `GET /os/metrics/*` **不傳 `table`**；`GET /os/metrics/users` 僅接受 `starting_date`、`ending_date`（見 3.2.1 OpenAPI 清單）。 |
| Runs 總量與推算失敗率 | `GET /metrics` 日加總（`agent_runs_count + team_runs_count + workflow_runs_count`）與 `GET /os/metrics/runs`（`total_runs`、`success_rate`、`previous_total_runs`、`change_percent`） | 推算失敗率僅於 `total_runs > 0` 且 `0 <= success_rate <= 100` 時以 `100 - success_rate` 計算；`total_runs === 0` 時成功率與失敗率皆顯示 `N/A`。 |
| Tokens 完整性判斷 | `DayAggregatedMetrics.token_metrics`（`input_tokens`、`output_tokens`、`total_tokens`） | 必須逐日檢查 `typeof row.token_metrics?.total_tokens === 'number' && Number.isFinite(...)`：全數有效且總和為 `0` 時顯示 `0`（註記非缺值）；**只要任一日缺少，總計卡必須顯示 `Incomplete` 且不得顯示部分總和**。 |
| 成本欄位 | AgentOS 3.2.1 未提供任何 cost 欄位 | **嚴禁依 token 數估算金額**；固定標示「成本：API 未提供（不估算）」。 |
| 延遲與 TTFT | `GET /os/metrics/latency`：`runs_count`、`avg_duration_ms`、`median_duration_ms`、`p95_duration_ms`、`max_duration_ms`、`avg_time_to_first_token_ms`、`p95_time_to_first_token_ms`、`avg_model_call_ms`、`metrics[]`（逐日 `date`、`median_duration_ms`、`p95_duration_ms`） | 任一子欄位未回傳時顯示 `Not returned`／`未提供`；`runs_count === 0` 顯示空狀態；每日延遲折線圖對無資料日略過連線。 |
| 模型占比 | `GET /os/metrics/models`：`total_model_runs`、`window_days`、`models[].{model_id, model_provider, runs_count, runs_share}` | `total_model_runs === 0` 時不除以 0，顯示無分母空狀態。 |
| 6 端點獨立重試與 Users 503 | `/os/metrics/{runs\|sessions\|tokens\|models\|latency\|users}` | 須拆為**每端點各自獨立的 retry trigger**（不可只靠單一 `refreshKey` 重載全部 6 支 API）。`/os/metrics/users` 回 503 時顯示未配置提示、不阻斷他區；即使回 200 亦**不得顯示個別使用者紀錄**。 |

## 3.2.1 local Langfuse experiment-run API (2026-12-07)

AgentOS 提供兩個只讀 Factory 路由，供 Agent UI 的 Evaluations A/B comparator 讀取 Langfuse dataset runs：

- `GET /factory/experiments/runs` 列出 metadata 標記 `poc=agno` 的 runs。`meta` 回傳 `dataset_count`、`returned_count` 與 `truncated`。
- `GET /factory/experiments/runs/{dataset_name}/{run_name}` 回傳有界的 dataset item、input／expected／actual output、scores 與 comments、trace ID／URL，以及可取得的 Agno run/session/component/status identifiers 和白名單 provenance 欄位。
- 查詢上限為 100 datasets、每個 dataset 100 runs、總計 500 rows；詳情最多回 100 items。任意 Langfuse metadata 不會原樣送到 UI。
- Langfuse v3.227.1 相容性：使用 `client.api.trace.get(trace_id=...).observations` 讀取 trace observations。原先的 `client.api.observations.get_many(..., parse_io_as_json=True)` 會呼叫已不支援的 v2 observations route，詳情因此錯誤地缺少輸出／Agno identifiers；現在以 dataset item's observation ID 配對 trace observation。
- Live 驗證：無 Authorization 回 401；容器內授權清單 GET 回 200、`dataset_count=2`、`returned_count=4`、`truncated=false`。兩筆 deterministic review-gate 詳情各回 200、2 items／4 scores／2 trace links，沒有 AgentOS run；兩筆 model-backed Testing 詳情各回 200、2 completed items／2 scores／2 trace links／2 AgentOS run links／2 session links，兩側 `finding_correct` 均為 `[1.0, 1.0]`。模型呼叫只使用 development split。

## 3.2.1 live lifecycle／attachment acceptance (2026-12-07)

ChatGPT in-app browser acceptance confirmed Team Stop is rendered as `Run cancelled` and that the exact saved parent remains `CANCELLED` after opening and reloading its Runs deep link. An Agent background run recovered after a Chat tab reload using its saved run/session URL and `Resume stream`; it completed with a saved `COMPLETED` run. The run response used two local read-only tools, so this is UI reconnect acceptance only.

A synthetic 87-byte `text/plain` attachment was submitted through Agent Chat. AgentOS accepted the multipart request; the user message and saved Run input showed the filename, and selecting the saved Session again restored the attachment metadata chip. The model did not echo file content and called two local read-only tools. This confirms upload transport and saved UI metadata restoration, not that the model parsed the bytes. No IDs, prompt, output, attachment body, or key were retained; the local fixture was removed.

The saved Run's `input_media.files` item also included inline string `content` for this text fixture. The UI now preserves inline content up to 4 MiB and restores the saved file as a download link after a page reload. An authenticated GET to `/sessions/{session_id}/media/{storage_key}` returned HTTP 503 because no media storage is configured in this deployment. No API schema changed; image／audio／video playback and model parsing remain unverified.

A GET-only authenticated status census covered Agent (13 sessions／19 runs), Team (17／31), and Workflow (32／74; including Workflow runs stored under Team sessions). Aggregate statuses were Agent 1 CANCELLED／18 COMPLETED, Team 6／25, Workflow 6／68. No PAUSED, PENDING, or RUNNING run was available to test Continue or Workflow background resume. The census printed only counts and did not retain record identifiers or bodies.

## 3.2.1 saved Workflow step_results nested children (2026-12-07)

A read-only Workflow run detail response showed that saved `step_results` can contain root results whose `steps` array contains child results. One existing Software Delivery run returned 3 results across 2 root entries; the child result was present under a root. The Agent UI types `WorkflowStepResult.steps` recursively and flattens this observed response shape before matching results to current Graph nodes and building the outcome summary. The mapping still requires a unique step name. This is a client-side interpretation change; no AgentOS endpoint or request/response schema changed. A GET-only census found 24 runs with nonempty `step_results` and 52 results, with no duplicate result names in that sample; only one saved run was browser-verified for nested-node mapping. No IDs or result bodies were retained.

## 3.2.1 Chat cancellation SSE interpretation (2026-12-06; live rechecked 2026-12-07)

AgentOS Agent／Team streams include terminal `RunCancelled`／`TeamRunCancelled` events. The deployed UI treats these as cancellation completion in create／continue／resume handlers, clears paused/recoverable state and the reconnect cursor, and avoids routing them through generic streaming error-message state. This is a client-side event interpretation change; no AgentOS endpoint, request schema, or response schema changed. Image `sha256:b7783f3b7ff9ee036f5839984502089771a6c24eb65ed58d9063207886859ede` is running. The 2026-12-07 browser pass on this deployment confirmed Team Stop shows `Run cancelled` and the saved parent remains `CANCELLED` after a deep-link reload; see [current acceptance evidence](agent-ui-verification-evidence.md#2026-12-07-chatgpt-in-app-browser-lifecycle-and-system-verification).

- **目前 runtime：** Agno 3.2.1；OpenAPI 3.1.0；117 paths、149 HTTP operations、196 schemas（含本機 Factory `/factory/catalog`、`/factory/work-items`、`/factory/experiments/runs` extensions，以及已啟用的 management／queue routes）。
- **歷史基線：** Agno 2.9.0；OpenAPI 1.0.0；75 paths、112 HTTP operations。後續路由 inventory 僅供 v2 比較，不能代表目前部署。
- 3.2.1 live 全部 149 個 operation 的 route、parameters、schema refs 與 OpenAPI security 宣告另見[目前版 operation inventory](agentos-api-openapi-3.2.1.md)。此 runtime 快照包含 POC 本機 Factory extensions，不能當作上游 AgentOS package 的原生路由清單。
- Security schemes：HTTPBearer。Agno runtime 仍可能以 middleware 保護未在 operation 上宣告 security 的路由；下表的 OpenAPI 欄位不取代實際 HTTP 驗證。
- AgentOS 使用 PostgresDb，compose 掛載 Factory definitions；POC Langfuse OTel exporter 已啟動。
- 對照功能代碼：F02 對話 · F03 Agents · F04 Teams · F05 Workflows · F07 Sessions/Runs · F09 Knowledge · F10 Memory/Learnings · F11 Traces · F12 Metrics · F13 Evaluations · F14 Approvals · F15 Schedules · F16 System。各頁完整規格見 agent-ui-capability-plan.md。

## 3.2.1 pre-configuration availability diagnosis (2026-12-06)

Authenticated GETs were issued from inside the running `factory-agentos` container. `/config`, `/agents`, `/teams`, `/workflows`, `/sessions`, `/memories`, `/learnings`, `/eval-runs`, `/traces`, and `/registry` returned HTTP 200. The response `data` arrays for `/memories`, `/learnings`, `/eval-runs`, and `/traces` each contained zero records. `/knowledge/config` without `db_id` returned 503; with the sole configured session DB it returned 404. `/approvals`, `/schedules`, `/components`, `/queue`, and `/service-accounts` returned 503. These are endpoint availability/data-state observations only; no record body was emitted. The 200 empty responses, Knowledge 404/503 states, and management-route 503 states have different meanings and must remain distinct in UI copy.

## 3.2.1 management and durable queue routes enabled (2026-12-06)

The 503 responses above were caused by the AgentOS constructor omitting its existing `PostgresDb`. The POC now passes `db=db` to `AgentOS` and configures `QueueConfig(durable=True)`, using the same DB for the durable queue. The background scheduler runner remains disabled, so enabling `/schedules` routes does not start schedule execution. The AgentOS process was restarted; authenticated GETs to `/approvals`, `/schedules`, `/components`, `/service-accounts`, and `/queue/stats` now return HTTP 200. The four paginated lists are currently empty; queue counts are empty. `/queue` returns 404 because the valid stats route is `/queue/stats`.

The refreshed OpenAPI now has 115 paths, 147 HTTP operations, and 196 component schemas; [the operation inventory](agentos-api-openapi-3.2.1.md) was regenerated from this runtime. Agent UI reads approval and schedule lists with page/limit, renders only safe status/target/timestamp fields, and fetches the latest 10 schedule runs only when requested. It does not render approval context, requirements, tool args, schedule payload, or run input/output. No write operation was sent. Knowledge remains unavailable because this AgentOS has no `Knowledge(contents_db=...)` instance: `/knowledge/config` returns 503 without a DB selector and 404 for the sole session DB.

## 3.2.1 Durable Queue UI contract verification (2026-12-08)

The Agent UI System view now reads the existing AgentOS durable queue routes: `GET /queue/stats` for aggregate counts and paginated `GET /queue/jobs` for job summaries. The former management status probe's `/queue` path is invalid and returned 404; `/queue/stats` is the correct stats route. No AgentOS endpoint or schema changed in this UI delivery.

Authenticated live checks returned HTTP 200 for both routes. `/queue/stats` reported one `completed` job and no queued-age value. `/queue/jobs` page 1／1 returned the single completed Agent run available in this environment. The UI allowlists job ID, job/component type and ID, status, attempt counts, and timestamps; it omits payload, error, user/session, idempotency, and lock fields even though the API response schema may contain them. Loading, errors, and Retry are independent for stats and job history. The check sent no write request and did not retain the job's full ID or response body. Multi-page and mixed-status Queue behavior remains unverified.

## 3.2.1 FileSystem read-only UI contract verification (2026-12-08)

The Agent UI Data → File System view implements authenticated GET requests for `/filesystem/entries`, `/filesystem/files`, `/filesystem/search`, and `/filesystem/content`. It requires exactly one explicit scope (`agent_id` or `namespace`), passes the required `query` for search and `path` for content, and supports page/limit. Entries sort by the AgentOS-supported `type` key; file listings sort by `updated_at` descending. A live 422 showed that `sort_by=path` is not accepted (valid sort keys are `type`, `size`, and `updated_at`); the UI parameter was corrected before the production build.

On production image `sha256:470f78957923a72bc18c152857bae385e5cb565eb0e31d04d803f4e8ad3edf7b`, the ChatGPT in-app browser loaded the scope picker and Agent list. Selecting `factory-09` and browsing entries displayed the explicit unconfigured-FileSystem message. Authenticated GETs to all four routes with valid scoped parameters returned 404, `This agent does not have a filesystem`. The UI projects only approved path/type/size/version/time/snippet/pagination fields; it omits per-user and Agent ID arrays. File content is requested only after opening a listed file and stays in page memory. No configured FileSystem fixture exists, so positive listing/search/content behavior is not claimed; no content or filesystem data was recorded.

## 3.2.1 live contract checks

| Request | Result | Confirmed contract |
|---|---:|---|
| `GET /health` | 200 in the deployed UI | AgentOS health is `OK`. |
| `GET /info` | 200 | `agno_version` is `3.2.1`; System Explorer displays this runtime value. |
| `GET /config` | 200 | `available_models` contains 1 safe model summary; the v3 UI reads models from this field. |
| `GET /models` | 404 | This v3 deployment does not expose the v2 route. The UI keeps `/models` only as a compatibility fallback for older AgentOS versions. |
| `GET /factory/revision` | 200 | Factory revision `bdcc8db58b2161b3`; counts are 26 agents, 3 teams, 2 workflows. |
| `GET /factory/catalog` | 200 with the local Agent UI token; 401 without Authorization | Returns the complete Factory skill snapshot, revision, scope, and each Skill's referencing Agent IDs/names. The operation has no OpenAPI `security` declaration, but live AgentOS middleware still enforces Bearer auth. |
| `GET /factory/work-items` | 200 with the local Agent UI token; 401 without Authorization | Returns only local work-item IDs, titles, problem summaries, acceptance criteria, and scenario summaries. The operation has no OpenAPI `security` declaration, but live AgentOS middleware enforces Bearer auth. |
| `GET /factory/experiments/runs` | 200 with token; 401 without Authorization | Read-only list returns 2 datasets／4 runs: two deterministic review-gate and two model-backed Testing runs. |
| `GET /factory/experiments/runs/{dataset_name}/{run_name}` | 200 for all four authorized runs | Deterministic details each contain two items, four scores and two trace links without Agno IDs. Testing details each contain two completed items, two scores, two trace links and two Agno run/session links. |
| `GET /approvals`, `/schedules`, `/components`, `/service-accounts` | 200 with a valid local token | Routes are enabled by `AgentOS(db=db)`; their current paginated lists are empty (`data: []`). |
| `GET /queue/stats` | 200 with a valid local token | Durable queue is enabled with `QueueConfig(durable=True)`; current counts are empty. `/queue` itself returns 404. |
| `GET /knowledge/config` | 503 without `db_id`; 404 for the only session DB | No Knowledge instance with a `contents_db` is configured in this AgentOS. |
| `GET /registry?limit=100` | 200 with a valid local token | Returns 69 registry records on one page. The UI requests smaller pages for its paginated view. |
| `GET /openapi.json` | 200 | OpenAPI 3.1.0; 117 paths, 149 HTTP operations, and 196 component schemas, including the local Factory extensions and enabled management/queue routes. |
| `GET /sessions/{session_id}/compactions` for an existing Workflow session | 200 | Response is an empty JSON array (`0` records), a successful empty state rather than an error. |

## 3.2.1 Workflow work-item run acceptance (2026-12-06)

`POST /workflows/software-delivery/runs` accepts the declared form fields including `message`, `stream`, and optional `session_id`; the POC validates work-item/scenario headers before dispatch. Runtime verification found that the middleware context was not merged into `StepInput.input`, so the Evidence Gate saw `UNKNOWN`. After fixing `native_workflows.request_data` to merge validated context and map `scenario_id` to `scenario`, a PAY-482 `ready` run completed its positive path.

With a caller-supplied unique `session_id`, the ready request returned HTTP 200 and 3,765 SSE frames (16 step starts/completions, 15 Agent completions, 1 Team completion, no RunError). Exact-session `GET /sessions/{session_id}/runs?type=workflow` returned the matching parent as `COMPLETED`. The saved run has two top-level step results; the Readiness condition contains nested execution. Isolated candidate evidence reports baseline `EXPECTED_FAIL` and candidate `PASS`, exit code 0. The final workflow gate remains `UNKNOWN` pending human review; no approval or release operation was submitted.

At the initial acceptance check, the exact parent was not present in `GET /sessions?type=workflow&limit=100` (total_count 32; newest listed timestamp `2026-12-06T03:52:39Z`), even though the exact-session Runs GET returned it. The later aggregate reconciliation below explains the list behavior. The identity of that particular historical parent remains uncorrelated because its ID was not retained. No run/session IDs, prompts, or model output are retained here.

## 3.2.1 Workflow runs in AgentOS sessions of another type (2026-12-06)

AgentOS `GET /sessions?type=...` filters indexed session rows by `agno_sessions.session_type`; it does not search for any matching run type within every session. A session row typed `team` can therefore contain Workflow run records that remain retrievable through `GET /sessions/{session_id}/runs?type=workflow`.

A read-only database aggregate found 42 distinct session IDs in Workflow run rows: 32 had a matching `session_type=workflow` row and 10 had a `session_type=team` row. No Workflow run session was missing its session row. This reconciles the earlier API result of 32 Workflow sessions without indicating a lost database index. The authenticated Session census remained 8 Agent, 13 Team, and 32 Workflow rows, with each filter returning its requested session type.

For `software-delivery`, `GET /sessions?type=workflow&component_id=software-delivery` returned 16 rows. The unfiltered Team Sessions list contained six rows with `workflow_id=software-delivery`; all six returned their matching Workflow runs from the exact-session Runs GET. The deployed Runs Explorer now unions matching Agent/Team session metadata with the selected Workflow's own typed Sessions, deduplicates by session ID, sorts and paginates the result, and labels the session's stored type. A same-origin proxy check returned 16+6=22 unique sessions; the no-Authorization request returned 401.

ChatGPT in-app browser acceptance confirmed the same 22-session union across five pages, including a Team-typed row whose Workflow runs loaded in the detail view. The exact selected session/run URL restored its Run detail after browser reload. Agent UI keeps the authorization token in tab-scoped `sessionStorage` for that reload; the AgentOS API contract and type-specific filtering remain unchanged. The Workflow launcher preview was verified with PAY-482 `ready`, but no new create-run request was submitted.

The historical PAY-482 ready parent cannot be individually matched to a cross-type row because its ID was not retained. No IDs, session contents, prompts, or model output were recorded in this reconciliation.

## 3.2.1 Workflow UI create/cancel verification (2026-12-06)

The ChatGPT in-app browser submitted one explicit PAY-482 `ready` Workflow run through the deployed Agent UI and cancelled it while streaming. The selected Team-typed session's read-only `GET /sessions/{session_id}/runs?type=workflow` returned the saved Workflow parent with status `CANCELLED`. No approval, publish, or deploy operation was submitted, and no identifiers, prompts, or outputs were retained.

The live stream also confirmed that nested Agent/Team lifecycle events carry child run identities. The UI now updates the Workflow root run ID/status only from an authoritative Workflow API response or exact Workflow lifecycle event; this is a client-side event interpretation fix and does not change the AgentOS API contract. After deploying image `sha256:0c02584dab7f0794cea05db60ad98592c14049fb9d1497abe87843b0426932b6`, reloading the original session/run URL displayed the saved CANCELLED parent details and 58 events without a 404.

This check does not verify Workflow PAUSED continuation, background resume/reconnect, or Agent/Team Chat browser operations. The earlier browser checkpoint below documents the launcher preview before this create/cancel pass.

## 3.2.1 Agent/Team Chat browser acceptance (2026-12-06)

The ChatGPT in-app browser submitted one short Agent message and one Observability Team request through the Agent UI. The Agent response was displayed and its saved user/assistant history restored after selecting the Session and reloading. The Team stream completed after four `DELEGATE_TASK_TO_MEMBER` calls; the saved Team parent was `COMPLETED` and its UI Run detail reported eight messages, four tool calls, and 35 events. No IDs, prompts, or output were retained.

This browser acceptance exposed a Chat URL bug: Chat's canonical query allowlist removed `db_id`, so the Sessions view could not query persisted history even when the selected Agent had an attached DB. The allowlist now preserves `db_id`, and component selection synchronizes the selected Agent/Team DB. This changes only client URL state; AgentOS endpoint schemas and request contracts are unchanged. Image `sha256:de29c3ace4b5657301dee94891dd9bce65a3b7ec59647bcac24a7d23d37b610c` contains the fix.

That earlier browser pass did not exercise Agent/Team cancellation, attachment upload/media restore, background disconnect/reconnect, or paused-run continuation. Agent cancellation was verified separately below; the other behaviors remain open.

## 3.2.1 Agent Chat Stop and saved-run identity (2026-12-06)

The deployed UI captures the Agent root run ID from `RunStarted`, or the Team root run ID from `TeamRunStarted`, in each create/continue/resume stream. Once captured, a different nested member event ID does not replace the root ID used by the corresponding AgentOS cancel endpoint. This is a client-side identity guard; the AgentOS OpenAPI request/response contract did not change.

In ChatGPT's in-app browser, one short Agent Chat run was stopped while streaming. The UI showed `Run cancelled`; its exact View run link opened Runs detail with status `CANCELLED`. Reloading the same `session_id`/`run_id` URL preserved the selected database and the saved `CANCELLED` status. A Stop attempt on the older image had failed with `Failed to fetch`; it was not counted as a pass. The corrected image `sha256:81ea3eab17584f99941e036b91c0f047342c9ab66cbfce530f1b107725bbefc4` is deployed. This verifies Agent cancellation only; Team cancellation, paused continuation, and browser disconnect/reconnect remain unverified.

## 3.2.1 Agent/Team paused-run continuation contract (2026-12-05)

A read-only GET of the live OpenAPI confirms `POST /agents/{agent_id}/runs/{run_id}/continue` and the corresponding Team route accept `application/x-www-form-urlencoded`, including `stream`, `background`, optional `session_id`, and optional user-entered `input`; the UI does not invent Agent tool results or Team requirements. Background mode is an explicit UI choice, defaults to false, and requires a database on the selected component. With `stream=true`, the documented 200 response is SSE. OpenAPI also documents 403 for a pending admin approval and 409 when a continuation is already queued or executing. The UI only exposes Continue after receiving `RunPaused` and matching the exact current endpoint/component/session/run context. No continue POST was sent; request handling and error states remain implementation-only.

## 3.2.1 Agent/Team background-run contract (2026-12-05)

Live OpenAPI GET confirms both `POST /agents/{agent_id}/runs` and `POST /teams/{team_id}/runs` use multipart form data and include `background: boolean` (default `false`) alongside `stream`, `session_id`, and the other declared fields. Both Continue request schemas also include `background`. Installed 3.2.1 route source says background run creation requires a database on the selected component; with streaming enabled, AgentOS returns SSE and retains events for reconnection through the matching `/resume` route. The Chat composer now sends the explicit checkbox value for create and Continue; a reload or disconnect uses the existing run/session URL and stored `event_index`, never a new create request. The source also distinguishes queued/durable execution from detached background streaming; persistence across an AgentOS restart was not verified.

The production UI build and read-only health/authenticated Agents checks passed. One short background Agent run was submitted to the DB-backed `sdlc-ticket-agent`; after receiving its first run/session/event cursor, the SSE client disconnected and POSTed `/resume` to the same run. Create and resume returned HTTP 200, 232 catch-up event frames were received, the stream ended with `RunCompleted`, and a read-only Session runs GET reported `COMPLETED`. This created one local Agent Session and run. Its saved run detail had no `trace_id`, and native `GET /traces?run_id=...` returned zero matches; this does not check Langfuse. No Continue or cancel POST was sent; Chat browser operation, Team behavior, cancellation, and durable recovery across AgentOS restart remain unverified.

## 3.2.1 Agent/Team interrupted-stream resume contract (2026-12-05)

Live OpenAPI GET confirms `POST /agents/{agent_id}/runs/{run_id}/resume` and the corresponding Team route accept form-urlencoded optional `last_event_index` (integer, 0-based last event received) and `session_id`; 200 returns an SSE catch-up/live stream. Chat records a received event's `event_index` and exposes Resume only after an eligible stream error with a stored cursor and matching current run context. A direct AgentOS background Agent probe in the background-run section below exercised disconnect and resume; the Chat browser control and Team catch-up remain unverified.

## 3.2.1 Chat RunContent delta semantics (2026-12-05)

The installed Agno 3.2.1 source defines `RunContentEvent.content` as a delta from the run output. The AgentOS SSE formatter emits each event as its own `event:`/`data:` frame; the indexed formatter injects `event_index` into the event JSON for resume. Chat therefore appends every `RunContent` fragment verbatim and uses `RunCompleted.content` as the final full output. This source check did not execute a run.

## 3.2.1 live work-item extension refresh (2026-12-05)

The refreshed OpenAPI inventory adds `GET /factory/work-items` with operation ID `factory_work_items_factory_work_items_get`, no parameters or request body, an inline response, and no operation-level `security` declaration. Through the deployed Agent UI proxy, an authorized GET returned 200 with two local work items (`INVENTORY-101`, `PAY-482`) and four scenario IDs (`fail`, `ready`, `stale`, `timeout`); a request without Authorization returned 401. The response is limited to IDs, titles, problem summaries, acceptance criteria, and scenario summaries.

The Workflow launcher shows the selected context and an exact message preview. It forwards only `x-agno-work-id` and `x-agno-scenario-id` through the same-origin proxy allowlist. The POC run middleware resolves a selected workflow, work item, and scenario before dispatch; `load_work_item_context` returns the selected scenario evidence separately from `fixture_id`. No create/cancel/continue/resume POST was sent, so these new early-rejection branches and model-side scenario use are implementation-only, not runtime-verified.

## 3.2.1 targeted read-only GET audit (2026-11-22)

This audit supplements the OpenAPI inventory with observed runtime status. Requests were GET-only; no prompt, record content, credentials, or raw error detail was saved.

| Scope | Request(s) | Result |
|---|---|---|
| No Authorization | `/health` | 200. |
| No Authorization | `/config`, `/agents`, `/factory/revision`, `/factory/catalog`, `/approvals`, `/components`, `/queue`, `/schedules`, `/service-accounts` | 401 on each route. The in-app Overview also showed successful health/runtime sources beside independent 401/Retry cards for Factory revision, sessions, and config. |
| Authenticated core and catalog reads | `/config`, `/info`, `/factory/revision`, `/factory/catalog` | 200; one available model, runtime counts of 26 Agents/3 Teams/2 Workflows, and 14 Skills. |
| Authenticated component reads | `/agents`, `/teams`, `/workflows` and sampled runtime/Factory detail routes | 200; 26 Agents, 3 Teams, 2 Workflows; sampled Team detail had 2 members, Workflow detail had 6 steps, and Factory Agent detail had 1 Skill. |
| Sessions and schemas | `/sessions?limit=1&page=1`, `/sessions/filter-schema`, `/traces/filter-schema` | 200; 1 session, 9 session filter fields, 13 trace filter fields. The existing Workflow session compactions route returned 200 with 0 records. |
| Memory and Learnings | `/memories`, `/learnings`, `/learnings/users`, `/user_memory_stats` with the selected DB; `/memory_topics` | 200; record/stat lists were empty. |
| Knowledge | `/knowledge/config` and `/knowledge/content` without `db_id`; both routes with the selected DB | Without `db_id`: 503. With the selected DB: 404, consistent with no configured Knowledge instance. No content or search result was available. |
| Traces and evaluations | `/traces`, `/trace_session_stats`, `/eval-runs?limit=10&page=1` | 200; each list was empty. The eval response meta was page 1, limit 10, total_pages 0, total_count 0. This does not establish non-empty trace detail, eval-run detail, or write behavior. |
| Registry pagination | `/registry` default page; `/registry?limit=3&page=2`; `/registry?limit=2&page=1` | 200; 20 items on the default page, 3 on page 2, and page 1 metadata reports `total_pages=35`, `total_count=69`. A read-only aggregate over the 69 rows counted 26 agents, 3 teams, 2 workflows, 27 tools, 9 functions, 1 model, and 1 db; names, IDs, and metadata values were not retained. |
| Metrics status | `/metrics` with selected DB/date range; `/metrics/refresh/status`, `/os/metrics/refresh/status` | 200; legacy metrics returned 2 rows and both refresh-status routes responded. No refresh operation was triggered. |
| Configuration-dependent management reads | `/approvals`, `/components`, `/queue`, `/schedules`, `/service-accounts` with Authorization | 503 on each, with a `detail` field classified as configuration-dependent. These are not successful empty lists and no management UI/data was verified. |

The audit covers selected read operations, not every OpenAPI operation or every schema instance. Disabled/write operations, untested query combinations, and operations that could create data or run a model remain outside this read-only pass.

The v3 `CompactionSchema` fields are `id`, `run_id`, `messages_compacted`, `tokens_before`, `tokens_after`, `created_at`, and `archived`. This endpoint exposes compaction metadata only; the current response does not provide a summary or archived messages. The UI does not invent either field.

The local `GET /factory/catalog` extension is served by this POC's AgentOS application, not by the upstream Agno 3.2.1 package contract. It returns `revision`, a `scope` label, and every Factory Skill definition with its `agents` reverse references. The browser read returned 14 Skills from the complete snapshot. Skill instructions are returned only after AgentOS Bearer authorization; a Docker-side request without Authorization returned HTTP 401.

The System Explorer browser check used the in-app Agent UI with the user-provided token already entered. It showed health `OK`, Agno `3.2.1`, 26 Agents, 3 Teams, 2 Workflows, 1 session DB, 1 available model, and a Factory revision whose counts match AgentOS. The token remained masked. See [3.2.1 UI verification](agent-ui-verification-evidence.md#agno-321-ui-verification).

## Historical OpenAPI operation inventory (Agno 2.9.0)

Params 列出 query/path/header 參數名稱；Request 與 Response 優先記錄 OpenAPI $ref。內嵌 schema 未強行展平，詳細欄位可在本機 http://localhost:7777/openapi.json 查閱。OpenAPI security 只記錄 spec 宣告，實際 auth 以 live 401/200 測試為準。

| Method | Path | operationId | Tags | Params | Request | Response | Security | 規劃歸屬 |
|---|---|---|---|---|---|---|---|---|
| GET | / | get_api_info | Home | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F02/F16 or runtime utility |
| GET | /health | health_check | Health | — | — | #/components/schemas/HealthResponse | No operation security declared; runtime auth still verify | F17 System |
| GET | /info | get_info | Core | — | — | #/components/schemas/InfoResponse | No operation security declared; runtime auth still verify | F17 System |
| GET | /config | get_config | Core | — | — | #/components/schemas/ConfigResponse | OpenAPI security declared | F17 System |
| GET | /models | get_models | Core | — | — | inline / unspecified | OpenAPI security declared | F02/F16 or runtime utility |
| POST | /agents/{agent_id}/runs | create_agent_run | Agents | agent_id | #/components/schemas/Body_create_agent_run | inline / unspecified | OpenAPI security declared | F03 Agents |
| GET | /agents/{agent_id}/runs | list_agent_runs | Agents | agent_id, session_id, status | — | inline / unspecified | OpenAPI security declared | F03 Agents |
| POST | /agents/{agent_id}/runs/{run_id}/cancel | cancel_agent_run | Agents | agent_id, run_id, session_id | — | inline / unspecified | OpenAPI security declared | F03 Agents |
| POST | /agents/{agent_id}/runs/{run_id}/continue | continue_agent_run | Agents | agent_id, run_id | #/components/schemas/Body_continue_agent_run | inline / unspecified | OpenAPI security declared | F03 Agents |
| POST | /agents/{agent_id}/sessions/{session_id}/fork | fork_agent_session | Agents | agent_id, session_id, user_id | — | inline / unspecified | OpenAPI security declared | F03 Agents |
| GET | /agents | get_agents | Agents | — | — | inline / unspecified | OpenAPI security declared | F03 Agents |
| GET | /agents/{agent_id} | get_agent | Agents | agent_id | — | #/components/schemas/AgentResponse | OpenAPI security declared | F03 Agents |
| GET | /agents/{agent_id}/runs/{run_id} | get_agent_run | Agents | agent_id, run_id, session_id | — | inline / unspecified | OpenAPI security declared | F03 Agents |
| GET | /agents/{agent_id}/runs/{run_id}/checkpoints | list_agent_run_checkpoints | Agents | agent_id, run_id, session_id | — | inline / unspecified | OpenAPI security declared | F03 Agents |
| GET | /agents/{agent_id}/runs/{run_id}/checkpoints/{message_index} | get_agent_run_checkpoint_snapshot | Agents | agent_id, run_id, message_index, session_id | — | inline / unspecified | OpenAPI security declared | F03 Agents |
| POST | /agents/{agent_id}/runs/{run_id}/resume | resume_agent_run_stream | Agents | agent_id, run_id | #/components/schemas/Body_resume_agent_run_stream | inline / unspecified | OpenAPI security declared | F03 Agents |
| POST | /teams/{team_id}/runs | create_team_run | Teams | team_id | #/components/schemas/Body_create_team_run | inline / unspecified | OpenAPI security declared | F04 Teams |
| GET | /teams/{team_id}/runs | list_team_runs | Teams | team_id, session_id, status | — | inline / unspecified | OpenAPI security declared | F04 Teams |
| POST | /teams/{team_id}/runs/{run_id}/cancel | cancel_team_run | Teams | team_id, run_id, session_id | — | inline / unspecified | OpenAPI security declared | F04 Teams |
| POST | /teams/{team_id}/runs/{run_id}/resume | resume_team_run_stream | Teams | team_id, run_id | #/components/schemas/Body_resume_team_run_stream | inline / unspecified | OpenAPI security declared | F04 Teams |
| POST | /teams/{team_id}/runs/{run_id}/continue | continue_team_run | Teams | team_id, run_id | #/components/schemas/Body_continue_team_run | inline / unspecified | OpenAPI security declared | F04 Teams |
| POST | /teams/{team_id}/sessions/{session_id}/fork | fork_team_session | Teams | team_id, session_id, user_id | — | inline / unspecified | OpenAPI security declared | F04 Teams |
| GET | /teams | get_teams | Teams | — | — | inline / unspecified | OpenAPI security declared | F04 Teams |
| GET | /teams/{team_id} | get_team | Teams | team_id | — | #/components/schemas/TeamResponse | OpenAPI security declared | F04 Teams |
| GET | /teams/{team_id}/runs/{run_id} | get_team_run | Teams | team_id, run_id, session_id | — | inline / unspecified | OpenAPI security declared | F04 Teams |
| GET | /teams/{team_id}/runs/{run_id}/checkpoints | list_team_run_checkpoints | Teams | team_id, run_id, session_id | — | inline / unspecified | OpenAPI security declared | F04 Teams |
| GET | /teams/{team_id}/runs/{run_id}/checkpoints/{message_index} | get_team_run_checkpoint_snapshot | Teams | team_id, run_id, message_index, session_id | — | inline / unspecified | OpenAPI security declared | F04 Teams |
| GET | /workflows | get_workflows | Workflows | — | — | inline / unspecified | OpenAPI security declared | F05/F07/F08 Workflows |
| GET | /workflows/{workflow_id} | get_workflow | Workflows | workflow_id, version | — | #/components/schemas/WorkflowResponse | OpenAPI security declared | F05/F07/F08 Workflows |
| POST | /workflows/{workflow_id}/runs | create_workflow_run | Workflows | workflow_id | #/components/schemas/Body_create_workflow_run | `application/x-www-form-urlencoded`; 200 JSON or `text/event-stream` | OpenAPI security declared | F05/F07/F08 Workflows |
| GET | /workflows/{workflow_id}/runs | list_workflow_runs | Workflows | workflow_id, session_id, status, factory_input | — | inline / unspecified | OpenAPI security declared | F05/F07/F08 Workflows |
| POST | /workflows/{workflow_id}/runs/{run_id}/continue | continue_workflow_run | Workflows | workflow_id, run_id | #/components/schemas/Body_continue_workflow_run | `application/x-www-form-urlencoded`; 200 JSON or `text/event-stream` | OpenAPI security declared | F05/F07/F08 Workflows |
| POST | /workflows/{workflow_id}/runs/{run_id}/cancel | cancel_workflow_run | Workflows | workflow_id, run_id, optional session_id | — | no request body | OpenAPI security declared | F05/F07/F08 Workflows |
| POST | /workflows/{workflow_id}/runs/{run_id}/resume | resume_workflow_run_stream | Workflows | workflow_id, run_id | #/components/schemas/Body_resume_workflow_run_stream | `application/x-www-form-urlencoded`; `text/event-stream` | OpenAPI security declared | F05/F07/F08 Workflows |
| GET | /workflows/{workflow_id}/runs/{run_id} | get_workflow_run | Workflows | workflow_id, run_id, session_id, factory_input | — | inline / unspecified | OpenAPI security declared | F05/F07/F08 Workflows |
| GET | /sessions | get_sessions | Sessions | type, component_id, user_id, session_name, limit, page, sort_by, sort_order, db_id, table | — | #/components/schemas/PaginatedResponse_SessionSchema_ | OpenAPI security declared | F07 Sessions/Runs |
| POST | /sessions | create_session | Sessions | type, db_id | #/components/schemas/CreateSessionRequest | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| DELETE | /sessions | delete_sessions | Sessions | user_id, db_id, table | #/components/schemas/DeleteSessionRequest | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| GET | /sessions/{session_id} | get_session_by_id | Sessions | session_id, type, user_id, db_id, table | — | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| DELETE | /sessions/{session_id} | delete_session | Sessions | session_id, user_id, db_id, table | — | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| PATCH | /sessions/{session_id} | update_session | Sessions | session_id, type, user_id, db_id, table | #/components/schemas/UpdateSessionRequest | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| GET | /sessions/{session_id}/runs | get_session_runs | Sessions | session_id, type, user_id, created_after, created_before, status, db_id, table | — | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| GET | /sessions/{session_id}/runs/{run_id} | get_session_run | Sessions | session_id, run_id, type, user_id, db_id, table | — | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| POST | /sessions/{session_id}/rename | rename_session | Sessions | session_id, type, user_id, db_id, table | #/components/schemas/Body_rename_session | inline / unspecified | OpenAPI security declared | F07 Sessions/Runs |
| POST | /memories | create_memory | Memory | db_id, table | #/components/schemas/UserMemoryCreateSchema | #/components/schemas/UserMemorySchema | OpenAPI security declared | F10 Memory/Learnings |
| DELETE | /memories | delete_memories | Memory | db_id, table | #/components/schemas/DeleteMemoriesRequest | inline / unspecified | OpenAPI security declared | F10 Memory/Learnings |
| GET | /memories | get_memories | Memory | user_id, agent_id, team_id, search_content, limit, page, sort_by, sort_order, db_id, table, topics | — | #/components/schemas/PaginatedResponse_UserMemorySchema_ | OpenAPI security declared | F10 Memory/Learnings |
| DELETE | /memories/{memory_id} | delete_memory | Memory | memory_id, user_id, db_id, table | — | inline / unspecified | OpenAPI security declared | F10 Memory/Learnings |
| GET | /memories/{memory_id} | get_memory | Memory | memory_id, user_id, db_id, table | — | #/components/schemas/UserMemorySchema | OpenAPI security declared | F10 Memory/Learnings |
| PATCH | /memories/{memory_id} | update_memory | Memory | memory_id, db_id, table | #/components/schemas/UserMemoryCreateSchema | #/components/schemas/UserMemorySchema | OpenAPI security declared | F10 Memory/Learnings |
| GET | /memory_topics | get_memory_topics | Memory | user_id, db_id, table | — | inline / unspecified | OpenAPI security declared | F02/F16 or runtime utility |
| GET | /user_memory_stats | get_user_memory_stats | Memory | limit, page, user_id, db_id, table | — | #/components/schemas/PaginatedResponse_UserStatsSchema_ | OpenAPI security declared | F02/F16 or runtime utility |
| POST | /optimize-memories | optimize_memories | Memory | db_id, table | #/components/schemas/OptimizeMemoriesRequest | #/components/schemas/OptimizeMemoriesResponse | OpenAPI security declared | F02/F16 or runtime utility |
| GET | /learnings | list_learnings | Learnings | learning_type, user_id, agent_id, team_id, session_id, namespace, entity_id, entity_type, limit, page, sort_by, sort_order, db_id, table | — | #/components/schemas/PaginatedResponse_LearningResponse_ | OpenAPI security declared | F10 Memory/Learnings |
| POST | /learnings | create_learning | Learnings | db_id, table | #/components/schemas/LearningCreate | #/components/schemas/LearningResponse | OpenAPI security declared | F10 Memory/Learnings |
| GET | /learnings/users | list_learning_users | Learnings | learning_type, user_id, limit, page, sort_by, sort_order, db_id, table | — | #/components/schemas/PaginatedResponse_LearningUserStats_ | OpenAPI security declared | F10 Memory/Learnings |
| DELETE | /learnings/users/{user_id} | delete_learning_user | Learnings | user_id, learning_type, db_id, table | — | inline / unspecified | OpenAPI security declared | F10 Memory/Learnings |
| GET | /learnings/{learning_id} | get_learning | Learnings | learning_id, db_id, table | — | #/components/schemas/LearningResponse | OpenAPI security declared | F10 Memory/Learnings |
| PATCH | /learnings/{learning_id} | update_learning | Learnings | learning_id, db_id, table | #/components/schemas/LearningUpdate | #/components/schemas/LearningResponse | OpenAPI security declared | F10 Memory/Learnings |
| DELETE | /learnings/{learning_id} | delete_learning | Learnings | learning_id, db_id, table | — | inline / unspecified | OpenAPI security declared | F10 Memory/Learnings |
| GET | /eval-runs | get_eval_runs | Evals | agent_id, team_id, workflow_id, model_id, type, limit, page, sort_by, sort_order, db_id, table, eval_types | — | #/components/schemas/PaginatedResponse_EvalSchema_ | OpenAPI security declared | F13 Evaluations |
| DELETE | /eval-runs | delete_eval_runs | Evals | db_id, table | #/components/schemas/DeleteEvalRunsRequest | inline / unspecified | OpenAPI security declared | F13 Evaluations |
| POST | /eval-runs | run_eval | Evals | db_id, table | #/components/schemas/EvalRunInput | #/components/schemas/EvalSchema | OpenAPI security declared | F13 Evaluations |
| GET | /eval-runs/{eval_run_id} | get_eval_run | Evals | eval_run_id, db_id, table | — | #/components/schemas/EvalSchema | OpenAPI security declared | F13 Evaluations |
| PATCH | /eval-runs/{eval_run_id} | update_eval_run | Evals | eval_run_id, db_id, table | #/components/schemas/UpdateEvalRunRequest | #/components/schemas/EvalSchema | OpenAPI security declared | F13 Evaluations |
| GET | /metrics | get_metrics | Metrics | starting_date, ending_date, db_id, table | — | #/components/schemas/MetricsResponse | OpenAPI security declared | F12 Metrics |
| POST | /metrics/refresh | refresh_metrics | Metrics | db_id, table, background | — | inline / unspecified | OpenAPI security declared | F12 Metrics |
| GET | /metrics/refresh/status | get_metrics_refresh_status | Metrics | db_id, table | — | #/components/schemas/MetricsRefreshStatusResponse | OpenAPI security declared | F12 Metrics |
| POST | /knowledge/content | upload_content | Knowledge | db_id, knowledge_id | #/components/schemas/Body_upload_content | inline / unspecified | OpenAPI security declared | F09 Knowledge |
| GET | /knowledge/content | get_content | Knowledge | limit, page, sort_by, sort_order, db_id, knowledge_id | — | #/components/schemas/PaginatedResponse_ContentResponseSchema_ | OpenAPI security declared | F09 Knowledge |
| DELETE | /knowledge/content | delete_all_content | Knowledge | db_id, knowledge_id | — | inline / unspecified | OpenAPI security declared | F09 Knowledge |
| POST | /knowledge/remote-content | upload_remote_content | Knowledge | db_id, knowledge_id | #/components/schemas/Body_upload_remote_content | inline / unspecified | OpenAPI security declared | F09 Knowledge |
| PATCH | /knowledge/content/{content_id} | update_content | Knowledge | content_id, db_id, knowledge_id | #/components/schemas/Body_update_content | #/components/schemas/ContentResponseSchema | OpenAPI security declared | F09 Knowledge |
| GET | /knowledge/content/{content_id} | get_content_by_id | Knowledge | content_id, db_id, knowledge_id | — | #/components/schemas/ContentResponseSchema | OpenAPI security declared | F09 Knowledge |
| DELETE | /knowledge/content/{content_id} | delete_content_by_id | Knowledge | content_id, db_id, knowledge_id | — | #/components/schemas/ContentResponseSchema | OpenAPI security declared | F09 Knowledge |
| GET | /knowledge/content/{content_id}/status | get_content_status | Knowledge | content_id, db_id, knowledge_id | — | #/components/schemas/ContentStatusResponse | OpenAPI security declared | F09 Knowledge |
| POST | /knowledge/search | search_knowledge | Knowledge | — | #/components/schemas/VectorSearchRequestSchema | #/components/schemas/PaginatedResponse_VectorSearchResult_ | OpenAPI security declared | F09 Knowledge |
| GET | /knowledge/config | get_knowledge_config | Knowledge | db_id, knowledge_id | — | #/components/schemas/ConfigResponseSchema | OpenAPI security declared | F09 Knowledge |
| GET | /knowledge/{knowledge_id}/sources | list_content_sources | Knowledge | knowledge_id, db_id | — | inline / unspecified | OpenAPI security declared | F09 Knowledge |
| GET | /knowledge/{knowledge_id}/sources/{source_id}/files | list_source_files | Knowledge | knowledge_id, source_id, prefix, limit, page, delimiter, db_id | — | #/components/schemas/SourceFilesResponseSchema | OpenAPI security declared | F09 Knowledge |
| GET | /traces | get_traces | Traces, Traces | run_id, session_id, user_id, agent_id, team_id, workflow_id, status, start_time, end_time, page, limit, db_id | — | #/components/schemas/PaginatedResponse_TraceSummary_ | OpenAPI security declared | F11 Traces |
| GET | /traces/filter-schema | get_traces_filter_schema | Traces, Traces | — | — | #/components/schemas/FilterSchemaResponse | OpenAPI security declared | F11 Traces |
| GET | /traces/{trace_id} | get_trace | Traces, Traces | trace_id, span_id, run_id, db_id | — | inline / unspecified | OpenAPI security declared | F11 Traces |
| GET | /trace_session_stats | get_trace_stats | Traces, Traces | user_id, agent_id, team_id, workflow_id, start_time, end_time, page, limit, db_id | — | #/components/schemas/PaginatedResponse_TraceSessionStats_ | OpenAPI security declared | F02/F16 or runtime utility |
| POST | /traces/search | search_traces | Traces, Traces | db_id | #/components/schemas/TraceSearchRequest | inline / unspecified | OpenAPI security declared | F11 Traces |
| POST | /databases/all/migrate | migrate_all_databases | Database | target_version | — | inline / unspecified | OpenAPI security declared | F02/F16 or runtime utility |
| POST | /databases/{db_id}/migrate | migrate_database | Database | db_id, target_version | — | inline / unspecified | OpenAPI security declared | F02/F16 or runtime utility |
| GET | /components | disabled_components_get | Components | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| PUT | /components | disabled_components_put | Components | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| POST | /components | disabled_components_post | Components | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| DELETE | /components | disabled_components_delete | Components | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| PATCH | /components | disabled_components_patch | Components | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| GET | /schedules | disabled_schedules_get | Schedules | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F15 Schedules |
| PUT | /schedules | disabled_schedules_put | Schedules | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F15 Schedules |
| POST | /schedules | disabled_schedules_post | Schedules | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F15 Schedules |
| DELETE | /schedules | disabled_schedules_delete | Schedules | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F15 Schedules |
| PATCH | /schedules | disabled_schedules_patch | Schedules | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F15 Schedules |
| GET | /approvals | disabled_approvals_get | Approvals | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F14 Approvals |
| PUT | /approvals | disabled_approvals_put | Approvals | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F14 Approvals |
| POST | /approvals | disabled_approvals_post | Approvals | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F14 Approvals |
| DELETE | /approvals | disabled_approvals_delete | Approvals | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F14 Approvals |
| PATCH | /approvals | disabled_approvals_patch | Approvals | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F14 Approvals |
| GET | /service-accounts | disabled_service-accounts_get | Service Accounts | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| PUT | /service-accounts | disabled_service-accounts_put | Service Accounts | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| POST | /service-accounts | disabled_service-accounts_post | Service Accounts | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| DELETE | /service-accounts | disabled_service-accounts_delete | Service Accounts | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| PATCH | /service-accounts | disabled_service-accounts_patch | Service Accounts | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F16 System |
| GET | /registry | list_registry | Registry | resource_type, name, page, limit | — | #/components/schemas/PaginatedResponse_RegistryContentResponse_ | OpenAPI security declared | F02/F16 or runtime utility |
| GET | /factory/revision | factory_revision_factory_revision_get |  | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F02/F16 or runtime utility |
| GET | /factory/workflows/{workflow_id} | factory_workflow_factory_workflows__workflow_id__get |  | workflow_id | — | inline / unspecified | No operation security declared; runtime auth still verify | F05/F07/F08 Workflows |
| GET | /factory/agents/{agent_id} | factory_agent_definition_factory_agents__agent_id__get |  | agent_id | — | inline / unspecified | No operation security declared; runtime auth still verify | F03 Agents |
| GET | /factory/teams/{team_id} | factory_team_definition_factory_teams__team_id__get |  | team_id | — | inline / unspecified | No operation security declared; runtime auth still verify | F04 Teams |
| GET | /factory/work-items | factory_work_items_factory_work_items_get |  | — | — | inline / unspecified | No operation security declared; runtime auth still verify | F05/F08 Workflows |

## Historical verified endpoints and data states (Agno 2.9.0)

| Request | 結果 | 已確認事項 |
|---|---:|---|
| GET /factory/revision，無 Authorization | 401 | Factory extension 繼承 AgentOS Bearer 認證。 |
| GET /factory/revision，有效 Bearer | 200 | revision bdcc8db58b2161b3；26 agents、3 teams、2 workflows。 |
| GET /factory/agents/factory-01 | 200 | 白名單回傳 ID/name/group/summary/inputs/outputs/skills/instructions/revision/source。 |
| GET /factory/teams/governance-team | 200 | 白名單回傳成員摘要、instructions、revision/source。 |
| GET /factory/workflows/software-delivery | 200 | 包含 Factory 設計步驟與 revision。 |
| GET /factory/workflows/unknown-workflow | 404 | 未知 ID 明確回 404。 |
| GET /workflows | 200 | 原生 runtime 清單回 2 個 workflow。 |
| GET /workflows/software-delivery | 200 | 原生 runtime 詳情回傳 steps；Condition/Parallel 有巢狀分支，Agent/Team 有穩定 component ID。 |
| UI 無 Token 使用受保護的 Agent/Team/Workflow 清單 | 401 | UI 把未授權顯示為錯誤狀態，不當作成功空集合。瀏覽器證據見實作紀錄。 |

API 檢查輸出僅記狀態碼、revision/counts、回應欄位名稱和去識別 schema，不顯示 token 或 prompt 內容。Factory 詳情掃描未發現 /app/、Windows 絕對路徑或 OS_SECURITY_KEY 標記。

## 能力狀態解讀

- 路由存在：只代表 OpenAPI 有 operation；不表示資源已配置、有資料或使用者有權限。
- 已配置：需檢查 AgentOS runtime/DB/config；例如本次 /approvals、/schedules 的可用性尚未逐條請求。
- 允許讀取：需以目前使用者認證對明確唯讀 endpoint 實測。3.2.1 的無 Token route-family probes 與有 Token 的已抽查 GET 結果見本文件的 live crosswalk；未列出的 operation 不推定授權行為。
- 有資料：需看 HTTP 回應筆數或內容數。Live crosswalk 分別記錄有資料、成功空集合、未配置及 disabled 503；這些狀態只適用於明確測過的 endpoint，不能由路由或同一 tag 推論其他資源狀態。
- 不呼叫會啟動模型、建立 run、重算 metrics、執行 evaluations、改變 approvals/schedules 或匯入資料的 API。

## 3.2.1 live tag-family route/config/auth/data crosswalk (2026-11-22)

From the running `factory-agentos` container, a read-only `/openapi.json` inspection confirmed OpenAPI 3.1.0, 94 paths, 135 unique HTTP operations, 164 component schemas, and the `HTTPBearer` scheme. The generated [operation inventory](agentos-api-openapi-3.2.1.md) records each operation's method, path, operationId, tags, parameters, request/response schema references, and operation-level security declaration. Five operations have no tag and are the POC Factory extension. Five Traces operations repeat the `Traces` tag in the source document; the counts below count each operation once.

A separate bounded, unauthenticated GET-only probe from inside the container requested 22 paths and printed only status codes/path names. `/`, `/health`, and `/info` returned 200; the other 19 paths returned 401. For authenticated status/data, this table uses the targeted GET audit above and earlier recorded Agent UI/runtime checks. “Not probed” is deliberately distinct from “empty” or “unavailable.” No write, migration, model-run, evaluation-run, or metrics-refresh operation was sent.

An additional authenticated read-only sample checked `/sessions/filter-schema`, `/traces/filter-schema`, `/memory_topics`, and a one-row `/user_memory_stats` page. The filter-schema responses returned 200 with 9 session fields／3 logical operators and 13 trace fields／2 logical operators; memory topics returned 200 with an empty array, and user memory stats returned 200 with an empty `data` array plus `meta`. OpenAPI response refs are `FilterSchemaResponse` for both filter-schema routes, inline for `/memory_topics`, and `PaginatedResponse_UserStatsSchema_` for user memory stats. Only response shape and aggregate counts were recorded; no IDs, personal values, prompts, or payload contents were retained. No run, evaluation, refresh, mutation, migration, approval/schedule, or import operation was called.

| OpenAPI tag | Unique operations | Capability mapping | Live route/config/auth/data evidence |
|---|---:|---|---|
| Agents | 12 | F03 | No-token `GET /agents` returned 401. Authorized list and sampled detail returned 200; 26 Agents are configured. Read-only Agent session/run list, sampled run detail, and checkpoint list/snapshot GETs returned 200; session page 1／2 returned one row each and page 999 returned zero. Agent create/cancel/continue/resume/fork POST operations were not called. |
| Teams | 11 | F04 | No-token `GET /teams` returned 401. Authorized list and sampled detail returned 200; 3 Teams are configured. Read-only Team session/run list, preview/detail and checkpoint list/snapshot GETs returned 200 for sampled existing records. Team create/cancel/continue/resume/fork POST operations were not called. |
| Workflows | 8 | F05/F07/F08 | No-token `GET /workflows` returned 401. Authorized list/detail returned 200; 2 Workflows are configured and sampled detail has 6 steps. Existing Workflow session run list/detail/preview GETs returned 200. Workflow create/cancel/continue/resume POST operations were not called. |
| Sessions | 13 | F01/F02/F07 | No-token paged list returned 401. Authorized `GET /sessions?limit=1&page=1` returned 200 with 1 session; an exact supplemental page 1／2 probe returned one row each, while page 999 returned zero. `GET /sessions/filter-schema` returned 200 with 9 fields and 3 logical operators. `limit`/`page` and session-run cursor/date filters are in the operation inventory. No successful wholly empty real DB or every schema variant was exercised. |
| Memory | 9 | F10 | No-token `GET /memories` returned 401. Authorized selected-DB list returned 200 with 0 records; the route declares `limit`/`page`. Supplemental `GET /memory_topics` returned 200 with 0 topics, and `GET /user_memory_stats?page=1&limit=1` returned 200 with `data=[]` and `meta`. These are successful empty responses; the latter stats route's data is empty, not proof of an unconfigured endpoint. |
| Learnings | 7 | F10 | No-token `GET /learnings` returned 401. Authorized selected-DB list and users/stat reads returned 200 with empty lists; list routes declare `limit`/`page`. |
| Knowledge | 13 | F09 | No-token config read returned 401. With authorization but no `db_id`, config/content returned 503; with the selected DB, config/content returned 404, consistent with no Knowledge instance configured. Content/source list routes declare `limit`/`page`; no content or search result exists to verify. |
| Traces | 5 | F11 | No-token `GET /traces` returned 401. Authorized traces/stats returned 200 with empty lists; the trace list declares `page`/`limit`. Supplemental `GET /traces/filter-schema` returned 200 with 13 fields and 2 logical operators. A non-empty Trace detail and positive Run-to-Trace link remain unverified. |
| Metrics | 11 | F12 | No-token `GET /metrics` returned 401. Authorized legacy metrics returned 200 with 2 rows; both refresh-status reads returned 200. No refresh was triggered. |
| Evals | 5 | F13 | No-token paged eval list returned 401. Authorized `GET /eval-runs?limit=10&page=1` returned 200 with `total_count=0` and `total_pages=0`; no eval run was created. |
| Approvals | 5 | F14 | No-token list returned 401; authorized list returned 503 with a configuration-dependent detail. This is disabled/unavailable, not empty. |
| Schedules | 5 | F15 | No-token list returned 401; authorized list returned 503 with a configuration-dependent detail. No schedule data is available. |
| Components | 5 | F16/F17 | No-token list returned 401; authorized list returned 503 with a configuration-dependent detail. No component records UI/data was verified. |
| Queue | 5 | F17 | No-token list returned 401; authorized list returned 503 with a configuration-dependent detail. Queue content is unavailable. |
| Service Accounts | 5 | F16/F17 | No-token list returned 401; authorized list returned 503 with a configuration-dependent detail. No account records are available. |
| Registry | 1 | F16/F17 | No-token paged list returned 401. Authorized pages returned 200; the live aggregate had 69 records over 35 API pages when queried with `limit=2`. The production UI uses 10 records/page and was browser-verified at 69 records over 7 pages: page 2 loaded different records; `resource_type=team` returned 3, name `Governance` returned 1, and Clear restored 69/7. `resource_type`, `name`, `page`, and `limit` are listed in OpenAPI. |
| Core | 2 | F16 | No-token `GET /config` returned 401; authorized config/info returned 200 with 1 available model. The v3 `/models` compatibility route returned 404. |
| Health | 1 | F16 | No-token `GET /health` returned 200 and `OK`. |
| Database | 2 | F17 | Both operations are POST migration routes. They are write operations and were not called; no read/config/data claim is inferred from route presence. |
| FileSystem | 4 | F02／F17 runtime capability | Agent UI has a read-only scoped explorer for entries／files／search／on-demand content. Authenticated GETs with valid `agent_id=factory-09` parameters to all four routes returned 404, `This agent does not have a filesystem`; this does not mean a successful empty list. An unscoped `/filesystem/files?page=1&limit=1` returned 200 with `entries=[]`, which is not evidence of a configured filesystem. OpenAPI requires `query` for search and `path` for content; the scoped handlers require `namespace` or `agent_id`. Supported sort keys are `type`, `size`, `updated_at`; `sort_by=path` returns 422. Response refs are `FileSystemListResponse`, `FileSystemTableResponse`, `FileSystemSearchResponse`, and `FileSystemContentResponse`. No filesystem content was returned or recorded. |
| Media | 1 | F07 | OpenAPI declares `GET /sessions/{session_id}/media/{storage_key}` with required `session_id`/`storage_key` and 200 response content types `application/json` and `application/octet-stream` (no response schema ref). Authorized `GET /sessions?limit=5&page=1` returned 200 with 5 rows; the sampled metadata contained no media/storage references. A media GET using an existing session and an unavailable key returned 503, `Media storage is not configured on AgentOS`. No media bytes were downloaded. |
| Untagged (Factory extension) | 5 | F03/F04/F05/F16 | Includes `/factory/catalog`, `/factory/revision`, and Factory Agent/Team/Workflow definition reads. No-token catalog/revision returned 401; authorized catalog/revision and sampled detail reads returned 200. The extension is local to this POC, not an upstream Agno route. |

### Additional authenticated read-only runtime samples (2026-11-22)

This follow-up expands the runtime sample beyond the UI's initial queries. It was executed from the AgentOS container using authorization already configured in that container; the credential was used only in request headers and was not printed. Results below retain HTTP statuses, aggregate counts, and response-key shape only. No write, model/workflow execution, evaluation, refresh, import, or migration operation was sent.

| Read family | Additional live result | Limit |
|---|---|---|
| Agents / Teams / Workflows | List and sampled detail GETs returned 200; list counts were 26 / 3 / 2. Sampled details exposed the expected runtime component keys, Team `members`, and Workflow `steps`. | No exhaustive per-component field matrix or unknown-ID behavior for every family. |
| Sessions / runs | Agent, Team, and Workflow session list/detail reads returned 200. A component-scoped Agent session query returned 0 while the unfiltered page returned 1. Sampled Team session returned 5 runs and 5 run previews; a Team component run list returned 1. Sampled Workflow session returned 1 run and 1 preview. Corresponding sampled run detail GETs returned 200; the Team detail shape included messages, member responses, and tools, and the Workflow detail included 6 step results and 10 executor runs. | Counts describe only these existing records and do not prove all pages, DBs, or pagination boundaries. No new run was created. |
| Checkpoints / compactions | Agent and Team checkpoint list and snapshot reads returned 200 with one sampled checkpoint; compactions for Agent, Team, and Workflow sessions each returned 200 with an empty list. | Workflow checkpoint route is absent from OpenAPI. No non-empty compaction record was available. |
| Supporting reads | Both metrics refresh-status GETs returned 200; eval-run list returned 200 with 0 data rows and pagination metadata. Filter-schema, memory-topic, and user-memory stats results are described in the crosswalk above. | No refresh action or evaluation was triggered. |
| Unavailable detail/config | Knowledge config/content without `db_id` returned 503; unknown Knowledge-source, eval-run, Trace, Memory, and Learning detail reads returned 404. | These results do not establish the contents or behavior of configured Knowledge or known detail records. |

Remaining safe-read coverage includes query/DB/page edge combinations for the full GET surface, configured Knowledge source/file details, and non-empty Trace/Eval details. A route absent from OpenAPI is not treated as an implemented operation.

### F03/F04 Workflow reference matrix (2026-11-22)

An aggregate-only read compared the runtime Agent/Team lists with both Factory Workflow definitions. Both definitions loaded successfully; 13 of 26 Agents and all 3 Teams are referenced, and there were zero references whose IDs did not match a runtime component. Only counts were retained; component IDs, names, credentials, and definition bodies were not printed. This verifies the available reference matrix data, not every UI detail page or behavior when one definition fails.

### Safe pagination boundary sample (2026-11-22)

Authenticated GETs with `limit=1` sampled pages 1, 2, and 999 on the default database for Sessions, Memory, Learnings, Evals, Traces, and Registry. All requests returned HTTP 200. Sessions and Registry returned one row on pages 1 and 2 and zero rows on page 999 (47 and 69 total respectively); Memory, Learnings, Evals, and native Traces returned zero rows and zero total pages on all three requests. The command retained only status, top-level response keys, row counts, and pagination metadata; it did not print or persist records. This covers selected pagination edges only, not every GET's DB/query/page combinations.

### F07 session-run filter contract (2026-11-22)

An authorized read-only comparison against the existing Workflow session confirmed the 3.2.1 query contract for `GET /sessions/{session_id}/runs`: no filters and `status=COMPLETED` returned 200 with one run; `status=ERROR` returned 200 with zero runs; `status=FAILED` returned 400 and listed the accepted values `CANCELLED`, `COMPLETED`, `ERROR`, `PAUSED`, `PENDING`, `REGENERATED`, and `RUNNING`. `created_after` and `created_before` are Unix epoch seconds, not ISO strings: an ISO value returned 422 (`int_parsing`), while the equivalent second values returned 200 with the matching run. The UI now validates exact statuses before sending and serializes local date/time filters to UTC epoch seconds. This confirms only the tested Workflow session and does not establish that a failed run exists.

### 2026-11-23 session-run cursor audit

After the Docker restart, an authorized GET-only census queried the one configured DB's existing 47 sessions: 7 Agent, 11 Team, and 29 Workflow sessions. The runs-list GET returned 200 for all 47. `meta.total_count` showed three multi-run Agent sessions (at most three top-level runs); all Team and Workflow sessions had at most one top-level run. No session IDs, run IDs, or record bodies were retained.

For each of the three multi-run Agent sessions, full index sets were contiguous. With `limit=1`, `before_run_index=max` and `after_run_index=min` each returned the expected adjacent index with `has_more=true` (3/3 sessions passed both directions). Team responses require separate interpretation: their `data` arrays can include member child runs, so raw `data.length` is not the top-level pagination count. No Team execution was initiated.

This covers only records in the one configured DB at the time of the sample. Other query/DB/page combinations and future records remain open. Unauthorized reads returned 401; configured-but-disabled management families returned 503. A 404 is established only for Knowledge against the selected DB; it is not generalized to unknown IDs for every resource family. These distinctions must remain visible in UI acceptance records.

### 2026-12-05 Workflow saved-run metadata census

An authorized GET-only census queried all 29 Workflow sessions in the one configured DB and fetched their run lists: 29 runs total, all with top-level status `COMPLETED` (1 Continuous Improvement, 13 Software Delivery, 13 PAY-482 Delivery, and 2 PAY-482 Improvement). Their 66 `step_results` contained 65 `success=true` results and one error result. That result was the `Observability` step in PAY-482 Improvement with `success=false`, `error` present, and `is_paused=false`. The sampled responses expose `step_name`, `success`, `error`, and `is_paused`; there is no generic step-result `status` field. No run contained duplicate step-result names.

This real-data shape is consistent with the Workflow Graph status derivation: paused → `PAUSED`, `success=false` or an error → `ERROR`, `success=true` → `COMPLETED`, otherwise `RECORDED`. The Agent UI derives a current-definition node mapping/status summary, exposes details for a uniquely matched selected step using existing fields (including optional executor and step-run metadata), and summarizes step outcomes separately from the run-level status. It distinguishes no matching result from errors, and no AgentOS API shape or endpoint changed. The census does not verify Graph/Run detail rendering, branch execution semantics, or historical definition revision. It retained aggregate counts and the non-success step label/flags only; no run IDs, input/output payloads, or error text were saved, and no model or Workflow run was started.

### Chat Sessions unauthorized error and retry UI (2026-12-04)

An unauthenticated, read-only Chat probe with a component and `db_id` query scope reached the AgentOS Sessions list and returned HTTP 401. The browser showed `Unable to load sessions`, the 401 reason, and Retry; clicking Retry repeated the request and retained the error state. When no selectable Agent was loaded, Chat showed the selection prompt instead of claiming a successful empty result. Placeholder component/DB identifiers were used only to exercise the auth failure branch; this is not evidence of records or valid-detail behavior. No write, model run, or workflow execution occurred. This behavior is retained in the current Agent UI image `sha256:5d7ec519e3d28b77a1fa2de9040bc0948ba417f88c4b4225cbaf643483119ff1`; no AgentOS operation or schema contract changed. This closes the Sessions 401/Retry UI check, not the broader P0.3 operation/query/DB/pagination audit.

## Remaining v3 contract coverage

### Same-origin UI proxy check (2026-11-22)

- [x] The Next.js `/api/agentos/[...path]` route forwards the allowlisted GET／POST／DELETE calls to server-side `AGENTOS_URL`, preserving query parameters and POST bodies. The browser uses a same-origin URL for local AgentOS requests, which works in the ChatGPT in-app browser where direct localhost fetches reset the connection.
- [x] 2026-11-22 production checkpoint image `sha256:0a11f3d38a56df8924319a513a7c05f8395da99c123d901c3c28e55f3775465f`: `GET /api/agentos/health` returned 200; unauthenticated `GET /api/agentos/workflows` returned 401. No proxy Token environment variable was configured in that production container. This checkpoint was superseded first by image `sha256:335cab6…` and finally by `sha256:1d2e02e…` on 2026-11-23; earlier `813fe12…` and `d2eb8f…` images are also superseded.
- [ ] Authenticated operation sampling remains partial. The browser feature checks used a temporary development-only local auth fallback, removed before the final production build; this does not establish every proxied operation's request/response behavior.

### Bounded live GET sweep (2026-11-22)

- The live OpenAPI exposes 70 GET operations. A bounded authenticated sweep queried 62 routes with one-row limits where available; it skipped eight routes that can return file, content, or media bytes. It printed only route templates, statuses, response-key names, and aggregate counts. The local key was read inside the AgentOS container and was not printed or persisted by the command.
- The 62 probes returned 40 HTTP 200, 13 HTTP 404, 3 HTTP 422, and 6 HTTP 503. The script used schema-derived generic values and intentionally missing IDs for detail paths; those 404s do not establish that a family is disabled. Three 422s include generic path/cursor inputs, not a verified valid boundary. The 503s include configured-but-disabled management routes and the unconfigured users-metrics endpoint. No write, model run, evaluation, refresh, migration, or data import was called.
- Follow-up requests used existing session IDs without printing them: Agent session list page 1／2 returned one row each and page 999 returned zero; an existing Agent session's run list and component run list each returned one, run detail and checkpoint list returned 200. A sampled Team session returned one session but zero runs/previews. The existing Continuous Improvement workflow session returned one run preview; other session samples varied, so no type-wide run count is inferred. Memory, Learning, Eval, and Trace lists remained successful empty responses; Knowledge config for the selected DB returned 404.
- The sweep does not complete P0.3: query/DB/page boundaries are not exhaustive, eight file/content/media routes were skipped, generic 404／422 probes are inconclusive, and no configured Knowledge, positive Trace, non-empty Eval, FileSystem, or Media fixture exists. Existing targeted FileSystem／Media results remain in the crosswalk above.

- [x] OpenAPI inventory 與 tag-family mapping 已完成（94 paths／135 unique operations／164 schemas、21 standard tags 加上 5 untagged Factory extension operations）；詳細 operation、參數、schema refs、安全宣告及功能對照見上方 crosswalk。
- [x] 2026-12-05 inventory refresh：95 paths／136 unique operations／164 schemas，新增 Factory work-item read route；authorized GET 200、no-Authorization GET 401。完整 operation metadata 見 [current OpenAPI inventory](agentos-api-openapi-3.2.1.md)。
- [x] 2026-11-22 已執行 bounded read-only survey：70 個 GET 抽查 62 個（40×200、13×404、3×422、6×503），並精確補查 Agent／Team／Workflow 的既有 run、preview、detail、checkpoint reads，Sessions page 1／2／999，filter-schema、memory topics、user stats，以及 FileSystem／Media 的安全唯讀端點。此子項只代表有界抽樣完成；參數邊界、8 個 byte/content routes、正向 Trace/Eval/Knowledge fixtures 與未抽樣 GET 仍開放，見下方 P0.3 限制。
- [x] 2026-11-23 restart follow-up: runs-list GET returned 200 for all 47 sessions in the one configured DB; all 3 multi-run Agent sessions passed contiguous-index and before／after cursor boundary checks with `limit=1`. No IDs or bodies were retained. This targeted F07 sample does not complete full operation/query/DB/page sampling; details and limits are in [session-run cursor audit](#2026-11-23-session-run-cursor-audit).
- [ ] Authenticated route/config/data runtime sampling 尚未逐 operation 完成。P0.3 仍缺其餘 read operations 及其 query／DB／pagination 邊界、configured Knowledge details、positive Trace/Eval data。寫入、migration、模型執行與 refresh 操作不屬於唯讀 contract audit。
- [x] 目前 UI 涉及的 DB-backed lists 已對照 OpenAPI pagination parameters，並記錄成功有資料、成功空集合、401、Knowledge 404/503、management 503；每種狀態僅套用至表內明確測過的 endpoint，不外推成所有 route 的通則。
- [x] F06 Tools／Skills／Models 的 live sources 已映射：Runtime tools 與 models 使用 `/config`（3.2.1 沒有 `/models`），Factory Skills／Agent reverse references 使用受認證的本機 `/factory/catalog` extension。
- [ ] F16 external integrations 的 API/UI mapping 已知 `/api/integrations/status` 探測 Gateway、Backstage、Langfuse health，但它不是 AgentOS OpenAPI route。Backstage Catalog Graph 已設定 `system:default/ai-factory` root，browser 可見 Catalog nodes／relations；隔離 Docker network 已驗三個 health probes 同時失敗時其他 AgentOS 卡片仍載入。Langfuse project/trace correlation 尚未驗證，故整合驗收仍未完成；詳見[驗收證據](agent-ui-verification-evidence.md#2026-11-22-f16-isolated-docker-network-outage-check)。
- [x] Historical 2026-11-22 ChatGPT in-app browser checks used a 375×844 viewport for System／Runs and image `0052fa…` System／Registry; those checks confirmed their layouts at that checkpoint only. The latest production image/browser result is recorded in [2026-11-23 restart and production image](agent-ui-verification-evidence.md#2026-11-23-final-ui-build-and-production-verification); new-image narrow viewport and 125% zoom remain unverified.

## 2026-12-05 Workflow run operation schema verification

The live `factory-agentos` container's `/openapi.json` was read without invoking a Workflow operation. The operation schemas used by the Agent UI launcher are:

| Operation | Request contract |
|---|---|
| `POST /workflows/{workflow_id}/runs` | `application/x-www-form-urlencoded`; required `message: string`; optional `stream: boolean` (default `true`), `background: boolean` (default `false`, requires a configured DB), `session_id`, `user_id`, `version: integer`, and `factory_input: string` containing a JSON object. HTTP 200 may return JSON or an SSE stream. |
| `POST /workflows/{workflow_id}/runs/{run_id}/cancel` | No request body. Optional `session_id` query parameter. |
| `POST /workflows/{workflow_id}/runs/{run_id}/continue` | `application/x-www-form-urlencoded`; optional `step_requirements: string` (JSON string of requirement objects with resolution status; default empty string), `session_id`, `user_id`, `stream` (default `true`), `background` (default `false`, requires a configured DB), and `factory_input` (JSON object encoded as a string). |
| `POST /workflows/{workflow_id}/runs/{run_id}/resume` | `application/x-www-form-urlencoded`; optional `last_event_index: integer` (0-based) and `session_id`; operation reconnects to the run event stream. |

The UI uses only fields present in these schemas, fixes background to false unless the operator opts in, and does not invent an idempotency field. It records returned run/session IDs in the current page URL when available so reload restores the exact run instead of submitting again. SSE `event_index` is retained in tab-scoped sessionStorage and sent as `last_event_index` when resuming. No create, cancel, continue, or resume POST was sent during this verification; live response and event payload shapes remain to be verified with an authorized test work item.

Source inspection of the installed 3.2.1 router shows resume rejects AgentOS `BaseFactory` and `RemoteWorkflow` instances with HTTP 400. This POC's `native_workflows.build_workflows` returns regular Agno `Workflow` instances, so its registered local workflows take the supported runtime branch; the POC's `/factory/workflows` metadata endpoint is a separate local definition registry and does not mean those runtime objects are Agno `BaseFactory` instances. This distinction was verified from source, not by a resume POST.

## 2026-12-05 Agent／Team multipart attachment contract

The live AgentOS 3.2.1 `POST /agents/{agent_id}/runs` and `POST /teams/{team_id}/runs` request bodies use `multipart/form-data`. Both require `message: string`; both expose optional `files` as a list of binary uploads described for images, audio, video, or documents, and optional `files_metadata: string` described as a JSON array aligned by file position. The Agent UI composer sends repeated `files` parts and a message, and omits `files_metadata` because no per-file metadata object schema is declared. The same-origin proxy forwards the incoming multipart `Content-Type` including its boundary and the raw request body. This contract was read from live `/openapi.json` and source; no attachment or run POST was sent, so accepted MIME types, size limits, uploaded-content rendering, and runtime behavior remain unverified.

## 2026-12-05 Saved Chat input_media response mapping

Agno 3.2.1 `RunSchema.input_media` is optional and represents input media attachments. Source inspection of `extract_input_media` shows category lists named `images`, `videos`, `audios`, and `files`. The Session loader maps returned filename/name, `mime_type`, `size`, and direct `url` fields to the saved user message; only direct URLs are passed to existing media renderers or exposed as attachment links. It does not reinterpret inline bytes, base64 content, filepath, or `media_reference` as a URL. Current submitted-message chips use browser `File` name/type/size and do not alter the Agent／Team run request.

No response schema or endpoint changed. This shape was verified from installed 3.2.1 source, not from an attachment-bearing saved Session response; URL permissions and browser media playback remain unverified. No upload or run POST was sent.

## 2026-12-05 Reload-safe Chat Resume state

The existing Agent／Team resume endpoint contract is unchanged. On reload, the UI combines the URL's `run_id`, `session`, Agent or Team selection, the current endpoint, and the existing tab-scoped `sessionStorage` SSE cursor. Saved Session messages retain their `run_id`; Resume is restored only after the last user/agent pair matches the selected run. Page load does not issue a resume request. The reload-state change itself did not send a Chat UI run or resume POST; a separate direct AgentOS background run/resume API check is documented above.
