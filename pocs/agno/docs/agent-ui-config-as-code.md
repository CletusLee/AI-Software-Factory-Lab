# Managed 多租戶設定管理規格

<a id="tenant-binding"></a>
## TR｜租戶角色配置（Phase 2 待實作）

[租戶角色與移轉規格](agent-ui-tenant-rbac.md)是新設計基線。現有設定引擎、版本紀錄及審核模式沿用。新文件採 `agent-platform/v1alpha2`，明確區分舊版必填 Team 與步驟模型。舊 v1alpha1 僅用在遷移讀取及歷史比較，不因缺少新欄位自動當作已授權。舊提交、回復與匯入在新模式重新驗證。

- 租戶角色使用 `RoleBinding`。metadata.id 是不可變 bindingId，metadata.tenantId 及 spec.userId 不可原地改指別人，metadata.environment 必須省略。資料庫對有效 (tenantId,userId) 做唯一約束，兩筆不同 id 也不得重複。沒有額外的成員表授權或 Team 依賴。單位有多環境仍只建立一筆。
- spec.role 只允許 tenant_admin、developer、operator、viewer。spec.environments 為非空、去重的已核准環境集合。可選 spec.runtimeIds 為非空清單，必須屬於同租戶及指定環境；省略代表所列環境內該角色可用的本租戶資源，從指定清單改成省略屬擴權。外部政策或敏感動作限制不因換角消失。禁止未知欄位、空範圍、星號、platform_admin、team_admin、kind=Team、teamId、ownerTeamId 及角色覆寫。
- Runtime 的 metadata.tenantId 對應 ownerTenantId，SharedService 的 metadata.tenantId 對應 providerTenantId，後端核對 Runtime 歸屬。credentialMode 使用 service_account 或 per_tenant，credentialRef 只存已核准參照，移轉時不可用共用密鑰補缺。
- 既有 C/plans 的 changes[] 使用 create、update、delete。建立驗不存在；更新與移除須 expectedRevision。create/update 只傳 document 或 yaml；delete 只傳目標與 revision。未套用不改現況。重複加入、改自己、移除最後管理員、越權與未核准擴權皆阻擋。UI、匯入、Git、回復、API、批次套用一律同規則。平台管理角色的獨立審核不得經租戶表單略過。
- versioned 以核准後的資料庫修訂為準，gitops 另需合併、驗證及同步成功。Git 路徑為 `tenants/{tenantId}/RoleBinding/{bindingId}.yaml`。下例為兩份獨立文件，分屬各自租戶，不是跨租戶批次。

```yaml
apiVersion: agent-platform/v1alpha2
kind: RoleBinding
metadata:
  id: rb-pay-01
  tenantId: payment-dev
spec:
  userId: u-cletus
  role: developer
  environments: [UAT]
---
apiVersion: agent-platform/v1alpha2
kind: RoleBinding
metadata:
  id: rb-ins-01
  tenantId: insurance
spec:
  userId: u-cletus
  role: viewer
  environments: [UAT]
```

**跨租戶訂閱**。每份 ServiceSubscription 明填 spec.scope。tenant 授權單一發布版本的 invoke，禁止 consumerRuntimeId、workflowId、stepId。step 必須同時提供三欄並校驗呼叫來源。相同目標不能同時有兩種 scope。新舊文件缺 scope 一律不得自動擴權；舊版三欄齊備只可轉成 step。切至 tenant 必須顯示新增的直接呼叫及其他流程影響，重走雙方核准。下方 YAML 示範 tenant；建立另一筆限定步驟的測試時，先替換原訂閱，scope 改 step 並補 consumerRuntimeId=payment-uat、workflowId=software-delivery、stepId=impact。

## Versioned Configuration

**版本管理已有本機實作，部署時依 CONTROL_PLANE_CONFIG_MODE 選用。TR 新授權模型與遷移仍待實作。** [任務與進度](agent-ui-capability-plan.md#versioned-configuration-tasks) · [API](agentos-api-contract.md#versioned-configuration-api) · [畫面](agent-ui-control-plane-plan.md#tenant-permission-ux) · [驗收](agent-ui-verification-evidence.md#versioned-configuration-acceptance)。本節決定資料來源、風險與生效規則。原型是操作示範，不能當成授權規則或持久化設計。

### CFG-09　部署與權威來源

| 部署 | 正式設定來源及唯一寫入方式 | Git 的角色 |
| --- | --- | --- |
| Direct | 個人直連，維持現況，不載入 Managed 設定功能 | 無 |
| Managed / legacy | 保留既有管理流程與預設行為 | 無新增依賴 |
| Managed / versioned（新增，推薦新部署顯式選用） | PostgreSQL 內已生效版本。所有正式設定變更只由平台設定服務提交 | 不需要。若啟用鏡像，只匯出已提交版本 |
| Managed / gitops（保留） | 受保護分支保存期望值，受信任同步程序套用 | 保留既有 PR、合併、同步、偏差與還原提案 |

- 沿用部署參數 `CONTROL_PLANE_CONFIG_MODE`，新增值 `versioned`。未設定維持既有 legacy，未知值拒絕啟動。多租戶旗標與設定模式分開，正式 HYB 可搭配 versioned 或 gitops。選用 versioned 不要求 Git URL、CI、憑證、Webhook 或同步程序。不可在瀏覽器切換信任來源。
- 同一部署只能有一個寫入模式。啟用 versioned 後，舊管理 API、匯入、批次、複製與維運命令均不得繞過版本、驗權與審核。Git 推送、舊同步工作不得改寫生效值。原有登入、密碼、停權、撤銷 Session、緊急限制與 Run 操作保留即時語意。
- 移轉先備份、對照租戶歸屬和穩定 ID、清點未完成申請及封鎖。凍結舊寫入並確認舊工作已停止，核對最後版本。以當前已生效值建立可追溯的基準版本，既有歷史唯讀保留，重跑不重複。未結案項需先結案或標明失效後重新提案，不繼承舊核准。校驗資源數、內容摘要、有效權限、封鎖及可用管理員後才開寫。失敗維持凍結，依備份復原。切回前重新對帳已新增的版本，禁止直接切旗標丟棄變更。

### CFG-10　授權先於風險判斷

伺服器先檢查登入主體、租戶成員資格、同一有效綁定的租戶、環境、Runtime、資源與動作。再驗證新舊值、相依、配額及隔離，最後以**現行**政策判斷差異。低風險不會賦予編輯權。平台管理員可管理 Tenant，執行仍需另授權。Tenant Admin 只能在已委派範圍提案或編輯。Developer、Operator、Viewer 在設定頁唯讀。審核資格來自既有授權與範圍，不增加角色。

| 變更 | 預設處理 |
| --- | --- |
| 已授權修改純顯示名稱或說明 | 立即儲存。不可藉改名修改 ID、歸屬、路由或資料分區 |
| 調整配額 | 核定範圍內立即儲存。超過核定額度、仍在硬上限內，需獨立平台審核。超硬上限、無效值、超出可委派範圍直接拒絕 |
| 已明列低風險的 DEV 欄位 | 僅限政策白名單。DEPLOY 目標、憑證參照、角色或授權變更不得因 DEV 自動放行 |
| 新增、修改或移除 RoleBinding | 由已授權的獨立管理員審核。禁止自授權、跨範圍升權、改受保護角色或移除最後可用管理員 |
| 新增、擴張、續期跨租戶訂閱 | 使用方與提供方各一名不同的獲授權人核准，綁定確切版本、環境、scope、適用的流程步驟、配額、到期與資料類別。只縮權或撤銷時由提出方的獨立審核人確認 |
| 發布、變更可見範圍、下架 | 提供方獨立審核。擴大可見性不自動取得呼叫權。縮小可見性或下架先列受影響訂閱，有依賴時禁止破壞性套用 |
| 建立或移除 Tenant、建立 Runtime、提升管理權限、敏感 PROD 變更 | 需要獨立平台核准，與其他必要審核取聯集。退場需先停用、移轉並確認保留計畫，不級聯刪除資料 |
| 未知欄位、跨租戶越界、無可信政策或無法驗證隔離 | 拒絕。已知合法但不在直接儲存白名單的變更預設送獨立審核，找不到合法審核方時阻擋並說明 |

**配額示範值**　測試租戶目前 20、核定 30、硬上限 100，正整數。30 可直接存，31～100 送審，101 拒絕。正式值由伺服器提供，前端不可寫死。單次核准 40 不會把核定額度改成 40。Tenant 配額影響全租戶，僅有某租戶 UAT 權限不能調整跨環境總額。若另委派配額權，仍須覆蓋整個目標範圍。全租戶的純顯示欄位或核定內配額按本表處理，若另含敏感 PROD 異動則加審。

混合變更採最嚴格結果，任何一筆遭拒整批不寫，任一筆需審核整批送審，合併所有必要審核。不得拆開先存低風險部分。空差異不建立版本、申請或核准。

### CFG-11　版本與原子提交

1. 沿用六種資源與既有授權資料。邏輯上區分目前生效值、不可變歷史版本、待審申請和審核決定。實體表由現有結構延伸，不強制重建。版本依穩定資源鍵單調增加，顯示名稱與時間不得當鍵。跨環境 Tenant 只有一條歷史。
2. 每版保留資源鍵、版本與前版、規格快照或可重建內容、Schema 版本、差異摘要、原因、發起者、核准者、時間、來源、requestId 和適用的 changeId、回復來源版本。秘密只留受控參照。歷史內容不可原地編輯。刪除保留移除紀錄及歸屬，不重用舊 ID 取得歷史權。
3. 同一交易內檢查預期版本與政策、寫入新版本、更新生效資料及關聯索引、更新申請狀態與稽核事件或可靠待送紀錄。失敗整批還原。相同請求重送只產生一次效果。同一資源同時最多一筆 in_review。除即時限制外，其他相衝突的設定寫入須先解決舊案。重試先核對本人權限與原冪等結果，再判斷版本衝突。外部服務部署與 Git 匯出不在交易內。資料庫成功提交才可回報設定生效，Runtime 實際健康與部署另行顯示。
4. 版本比較依當前權限遮蔽，回復取伺服器保存的舊版規格，與目前值重新計算差異，走相同驗權、相依及風險規則。以 v13 回復 v12 會建立 v14，保留 v13。歷史格式無法轉換、依賴已移除、過期授權或封鎖不得藉回復復活。無差異不新增版本。回復不撤銷外部副作用。

### CFG-12～13　平台內審核與執行

- 直接儲存只產生已生效版本與稽核，不產生待辦。敏感變更建立 in_review。狀態與現行版本分開。申請內容鎖定發起者、目標、基準版本、差異摘要、政策及相依版本。審核人只能批准或附原因退回，不能修改申請。退回 rejected、撤回 withdrawn、過期或基準失效 superseded 均為終態，重新編輯產生新計畫與新申請。
- 每次審核及最後套用重驗提交者、所有核准者的現行資格與完整差異。不能自審、不能以同一人兼任兩方或額外平台審核。部分核准仍為 in_review。只有本人能撤回尚在審核中的申請。撤回、退回及最後核准以同一申請修訂競爭，只能成功一次。
- 最後一票有效且全部檢查通過，直接交易套用為 applied。若仍有待移轉相依，顯示「已核准，待移轉」blocked，保持原設定。完成移轉後重新預覽並送審，舊案標為 superseded，不自動刪除。技術失敗不得顯示已生效。可確認失敗時標記 failed 並保留原因，結果未知先依原請求查證，禁止盲目重送。
- 套用後更新版本識別、撤銷舊授權快取、通知其他副本。下一次讀取、串流與每一步執行重驗。若跨副本無法證明有效授權，不放行受影響操作。已開啟的父 Run 留存起始關聯，不藉此延續已撤權的呼叫。緊急封鎖獨立持久化，優先於所有版本、重啟及回復。
- 即使是本人提出的申請或過去曾核准的變更，失去目標權限後也不得讀取該內容。變更中心的本人申請與待審可跨本人獲授範圍彙整，歷史依當前範圍。先驗權再統計，不能讓提供方看見使用方原始資料或其他單位的申請。平台審核與 Workflow 人工審批分開。

### CFG-15　保留 Config as Code

表單、YAML、受控 API 採同一份標準化文件、差異及政策。允許匯出指定已生效版本，標示版本與範圍。展示用遮蔽摘要不得當完整覆寫檔，未授權欄位不得經匯入清空。匯入一律先提供驗證與差異預覽。外部檔案不能指定核准者、版本或生效狀態。

Git 鏡像選配，僅於成功提交後非同步單向輸出。以資源鍵及版本去重，失敗可補送，介面分開呈現鏡像落後與設定生效。Git 不可用不得阻塞版本讀寫、核准或回復。需要從 Git 帶回設定時仍走一般匯入，不自動回灌。下方第 3～5 節保留給既有 gitops 部署使用。

## Tenant Permission Rules

對應[HYB-05～11](agent-ui-capability-plan.md#tenant-permission-tasks)。**租戶**界定資料範圍，**角色**決定人在該範圍能做的事，**訂閱**限定可呼叫的發布版本及是否僅限指定步驟。共用能力涵蓋 Agent、Agno Team、Workflow，設定沿用 SharedService。Agno Team 保留為執行元件。

| 使用者意圖 | 唯一設定資源 | 變更邊界 |
| --- | --- | --- |
| 調整單位名稱、配額或退場 | 平台層 Tenant | 改名保留 ID，退場保留業務資料 |
| 從既有帳號加入成員、換角或移除 | RoleBinding | 不新增帳號、不修改 IdP 群組、不取得其他環境權限 |
| 讓其他單位找到能力 | 提供方 SharedService | 可探索不等於可執行，縮小可見範圍必須先處理受影響訂閱 |
| 調整流程對外部能力的使用 | 使用方 ServiceSubscription | 提供方可針對自身發布請求撤銷，不能代替使用方擴權。訂閱不含原始 Run 或主機讀權 |

- 沿用五角色。平台管理員不自動有執行權，Tenant Admin 只在明確委派範圍提案。Developer、Operator、Viewer 在設定頁唯讀。審核人是既有授權者在一次變更的職責，不新增產品角色。
- 新增跨租戶訂閱、擴權、續期依雙方核准，PROD 加審。單純縮權由撤銷方獨立審核。混合變更若含擴權須走完整審核。各入口共用同一計畫，依伺服器回傳顯示核准要求。
- **撤回申請**只結束本人待審提案。**撤銷授權**走設定變更，套用前仍依現況驗權。**緊急封鎖**立即限制並稽核。三者不得互相替代。
- versioned 的生效設定與版本歷史以 PostgreSQL 為準。租戶設定主畫面只呈現表單、目前版本、版本歷史、差異及回復。YAML 僅為匯入匯出格式，不作為另一份生效值。授權管理者可從設定管理或變更歷史的進階操作匯出已生效版本，排除待審內容及秘密。gitops 仍按其受保護來源與同步規則處理。

## 1. 哪裡可以修改什麼

| 類型 | 權威來源 | Control Plane 的責任 |
| --- | --- | --- |
| 平台設定 | versioned 用 PostgreSQL，gitops 用受保護分支 | 顯示環境、組織對應、租戶、服務類別、固定角色的授權政策、限額上限、允許的端點及憑證別名 |
| 單位設定 | versioned 用 PostgreSQL，gitops 用受保護分支 | 顯示租戶成員與角色、Runtime 登錄、服務發布與訂閱、配額、模型與知識來源參照、評測政策 |
| 部署與程式 | 應用及基礎設施各自的版本庫與交付流程 | 只引用不可變版本及核准的服務入口。登錄 Runtime 不會部署容器，移除登錄不刪上游資料 |
| 身分與秘密 | 既有本機帳號或企業 IdP、Vault | 帳號生命週期、登入、停權、撤銷 Session、密鑰輪替即時處理。外部群組成員依 IdP，設定只管對應與授權。不得以兩套來源同時管理同一成員關係 |
| 運行資料 | AgentOS、控制面資料庫、監控與稽核系統 | Run、Session、Memory、文件與向量、評測結果、健康、佇列、用量、同步紀錄、草稿和緊急封鎖不入設定庫 |

僅在 gitops 模式下，Git 保存**期望設定**，PostgreSQL 保存**已套用版本**及其查詢資料，探測結果代表**觀察狀態**。一般使用者只讀其授權範圍。管理員可提案，gitops 由同步程序寫入，versioned 由平台設定服務寫入。執行、取消、人工審批、檢查主機與重新整理 Fleet 仍走原有操作授權。Workflow 的人工審批不可批准平台設定。

## 2. 租戶、目錄與配置格式

- 處、部、課可各自成立租戶。組織階層不傳遞讀權。每次使用一個租戶範圍。服務類別只供探索，提供方由發布記錄決定，使用方由訂閱決定。
- 僅 gitops 建議平台團隊管理一個非公開設定庫。平台檔置於 `platform/`，單位共用檔置於 `tenants/{tenantId}/`，環境檔置於 `tenants/{tenantId}/{environment}/{kind}/{id}.yaml`。平台設定不得被單位覆蓋。首版每筆資源只允許一處定義，禁止隱式環境回退與多檔覆寫。
- 有設定檔路徑時，路徑、內容及已驗證身分三者必須一致。禁止路徑跳脫、符號連結、外部載入與模板執行。目錄審核規則只限制變更，不能隔離 Git 讀取。一般單位透過受控 UI 讀取去敏視圖。須直接讀 Git 且互不可見時分庫，發布摘要只含經授權的契約，訂閱鎖定提供方版本與摘要。跨庫不假設原子合併，缺任一已驗證相依版本就阻擋啟用。
- 以下為平台自訂格式。每份文件有 `apiVersion`、`kind`、`metadata`、`spec`。識別鍵為 (kind, tenantId, environment, id)，平台或無環境資源由各 kind 的 Schema 明列可省欄位。ID 穩定且不可由顯示名稱推導。改 ID 視為刪除與新增，必須顯示相依影響。
- CFG-01 首批 Schema 為 Tenant、RoleBinding、Runtime、SharedService、ServiceSubscription。Tenant 保留 orgUnitId、顯示名、資料隔離方式與配額。Runtime 保留 endpointId、credentialRef、credentialMode 和 enabled，歸屬與角色依 TR。未納管資源不得經舊直寫路徑繞過限制。
- YAML 安全解析後依版本化 JSON Schema 驗證，拒絕重複鍵、未知欄位或版本、重複資源、明文秘密、任意 URL 與未核准憑證。不得以 status、approvedBy、active 等自填欄位宣告已授權。先檢查新舊狀態的權限，再做完整相依圖驗證，拒絕跨環境、循環、缺失引用、超過硬上限、自授權及移除最後可用管理員。

### 範例：兩個單位共用同一項能力

假設三個單位、UAT 主機和下列契約已登錄。兩段 YAML 分別由提供方、使用方維護。支付開發課與保險系統部都可以探索服務，只有支付開發課提出訂閱。保險系統部若要使用，必須另行申請。

```yaml
apiVersion: agent-platform/v1alpha2
kind: SharedService
metadata:
  tenantId: technology-services
  environment: UAT
  id: impact-analysis-v1
spec:
  serviceCategory: knowledge
  runtimeId: knowledge-uat
  component:
    kind: workflow
    id: impact-analysis
  contractVersion: v1
  inputSchemaRef: impact-request-v1
  outputSchemaRef: impact-summary-v1
  dataClasses: [repository-metadata]
  visibility: listed
  allowedTenantIds: [payment-dev, insurance]
  isolation: consumer-tenant
```

```yaml
apiVersion: agent-platform/v1alpha2
kind: ServiceSubscription
metadata:
  tenantId: payment-dev
  environment: UAT
  id: delivery-impact
spec:
  providerTenantId: technology-services
  publicationId: impact-analysis-v1
  contractVersion: v1
  scope: tenant
  actions: [invoke]
  maxConcurrentRuns: 5
  timeoutSeconds: 30
  expiresAt: "2027-12-31T00:00:00Z"
```

SharedService 的 metadata.tenantId、id 對應 providerTenantId、publicationId。ServiceSubscription 的 metadata.tenantId、id 對應 consumerTenantId、bindingId。環境由兩邊 metadata 比對。未指定 visibility 預設 private，listed 只允許名單內租戶探索。發布契約內容不可原地替換，破壞性變更須新版本與訂閱遷移。每個流程步驟同時最多一個有效目標，切版需明確替換。

訂閱套用後才產生 HYB 綁定。invoke 不含讀取提供方主機、底層 Run 或其他客戶資料的權限。取使用者、服務身分、訂閱及當前政策的交集。提供方用受驗證的原始使用租戶與環境選取資料分區、向量索引、工具憑證及配額。缺少分區就拒絕，禁止回退至提供方資料。後續轉呼叫逐跳另驗權，維持原始資料邊界。

## 3. 僅 GitOps 模式適用的提案與生效流程

1. **提出變更**。表單、YAML 編輯器、Git 及未來 CLI 共用 Schema、標準化與驗證程式。UI 產生受限差異，伺服器以提交者的有效權限檢查所有受影響檔案，禁止藉服務帳號提權。草稿依身分、租戶、環境及基準提交隔離，切換範圍即卸載。去敏匯出不可直接覆寫隱藏欄位。
2. **預覽**。對照基準提交及已套用版本，逐項列出新增、修改、移除、受影響流程、擴權、停機與資料隔離變化。看不到的依賴只回阻擋原因，不透露數量或名稱。計畫保存 baseCommit、內容摘要、依賴版本、政策版本與有效期限。預覽不寫 Git、不套用、不呼叫實際 Workflow。
3. **送審**。提交同一份計畫建立 PR。所有來源均經受保護分支及相同 CI。直接 Git 提交也必須對應可驗證的作者與審核人。檢查器與審核規則取自受信任版本，變更不得降低自身門檻。核准綁定具體差異與相依摘要，修改內容、基準或權限後重新計畫及審核。禁止自行核准自己的變更。
4. **合併**。合併只更新期望設定。同步程序從預先核准的來源讀取受保護分支，核對合併結果、審核證據與依賴。事件僅提示重新抓取，定期補查遺漏事件。不可接受瀏覽器指定的任意 repo、分支、提交或 YAML 直接套用。
5. **套用**。初版以單一設定庫的一份完整快照為交易單位。以鎖和前版比較防並行覆蓋，拒絕過時的同步工作。先在暫存區驗證並解析所有相依，再以單一資料庫交易更新登錄、授權、綁定、版本與稽核待送事件。重送相同版本不重複建立資源。失敗保留前版與錯誤，禁止部分放行。外部部署由其交付流程處理，未確認就緒時禁止涉及的新呼叫。
6. **確認**。使舊授權、Fleet、服務解析及串流快取失效，跨副本逐次檢查有效版本。每筆稽核關聯申請人、核准者、PR、提交、目標範圍、套用者、結果與 requestId。設定申請狀態為 draft → in_review → merged → applying → applied，另有 rejected、superseded、failed、withdrawn。只有已套用、兩方授權仍有效、無封鎖、環境及契約相符且未到期的訂閱才可使用。

### 審核基線

| 變更 | 必要條件 |
| --- | --- |
| 純說明文字 | 通過 CI，且平台明確允許自動合併。未列明的變更預設人工審核 |
| 單位內 DEV／UAT 設定 | 獲委派的單位審核人。既有 MGD 限平台管理員的 Runtime 建立等動作仍須平台核准 |
| 跨租戶服務新增、擴權或續期 | 使用方與提供方各一名不同的授權審核人，確認同一版本、scope 與適用步驟、資料類別與限額 |
| PROD、平台授權政策、租戶移除 | 加上獨立平台審核。移除必須附相依清單、停用與資料保留計畫，不可級聯刪除上游資料 |
| 縮權、撤銷 | 任一方可立即封鎖自己的授權，不等待另一方同意。正式設定以撤銷 PR 收斂，不得夾帶擴權 |

多種條件同時命中取聯集。規則不因作者是 Platform Admin 而略過。具備設定庫寫權不代表能讀取租戶內容。

## 4. GitOps 模式的失敗、偏差及回復

- **同步狀態**。顯示 desiredCommit、appliedCommit、lastCheckedAt 及去敏原因。待套用為 Pending、套用中為 Applying、失敗為 Failed、來源不可驗證或狀態過期為 Unknown、已套用內容與應有快照不符為 Drifted、驗證一致才為 Synced。服務健康、緊急封鎖分開顯示。既有 Fleet Configuration Diff 比較主機，設定偏差則比較同一資源的期望值、已套用值與可驗證的實際值。
- **拒絕擴權**。Git 或 CI 中斷時不得切回直接寫入。可讀取標記時間的前版。無法確認授權新鮮度、隔離或撤銷狀態時，拒絕受影響的執行與資料讀取。到期本身即失效，無需等同步。已確認的撤銷即使同批其他設定失敗也須先封鎖。偏差初期僅告警及受控重同步，不自動刪除資源。
- **緊急封鎖**。經授權的任一方可對指定綁定立即拒絕呼叫，平台營運權限可停用指定 Runtime。獨立持久化限制、操作者、事由、複核期限及追蹤單，先阻擋新步驟、切斷受限串流，依執行能力另行處理在途工作。同步、重啟及回滾不得復活授權。期限到只告警，解除需完成設定核對、獨立審核及明確解鎖。例外通道不能新增權限。
- **回復**。以還原提交建立新 PR，依現行授權與相依重新驗證。禁止在 UI 任選舊版本直接覆蓋。父 Run 保留起始版本與關聯 ID，後續步驟仍檢查當前授權。回復設定不撤銷已發出的 PR、資料變更或其他外部副作用。備份還原須另涵蓋資料庫、秘密參照對應、稽核與封鎖紀錄。

## 5. GitOps 模式的畫面、導入及交付限制

- 沿用 Managed → Control Plane 的「設定管理」查看進階資訊。獲委派管理員從能力授權按「新增授權」，管理者從 Fleet 按「提出變更」，兩者進入相同的表單／YAML／預覽流程。一般使用者無需 Git 帳號。未獲授權者看不到原始 YAML、Git 路徑及跨租戶變更。
- 詳情分開顯示「目前生效」及「待套用」。僅有提案權時不得顯示直接儲存、立即套用或解除限制。衝突時保留本人的草稿，重新載入基準並重做差異。失敗時顯示上次成功版本與可執行的下一步。桌機和 375 px 均支援鍵盤、焦點返回及文字狀態。
- **導入順序**。既有 Managed 維持原模式，先盤點並歸戶、備份、去敏匯出、補齊受控參照、產生基準 PR。影子比對期間只讀，不得雙寫。短暫凍結舊設定寫入後重驗版本與語意差異，確認零非預期變更、可還原及管理員仍可登入，再切換唯一寫入者。切換失敗維持凍結並由受控維運程序恢復基準，禁止自動降級。新 HYB 部署從已審核基準啟動，首位管理員沿用既有受限初始化程序，後續角色異動納入 Git。
- **邊界**。Git 來源、信任根及同步身分由部署端設定。首次導入不得開放網頁修改其自身信任來源。Git 供應商、CI、同步程序部署形式及 IaC 工具可替換。Direct 不新增後端、Git 或網路依賴。
