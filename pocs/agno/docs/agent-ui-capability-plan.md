# Agno POC 的 Agent UI 版面與功能實作清單

<a id="gw-plan"></a>
## GW｜Phase 2 跨 AgentOS 強制授權（本機整合版，尚未切換公司環境）

[執行契約](agentos-api-contract.md#gw-contract) · [實作交接](agent-ui-implementation-log.md#gw-handoff) · [驗收矩陣](agent-ui-verification-evidence.md#gw-tests)

**完成條件**　支付開發課與保險系統部可依各自的有效授權使用同一個 Impact Analysis，各自只能讀取獲准資料。即使呼叫者知道提供端位址，也無法繞過授權。既有 TR-05、HYB 本機紀錄只涵蓋原測試範圍，預檢拒絕或目錄可見都不能證明這條執行鏈已完成。

**範圍**　Direct 保留原生連線，無 APISIX 依賴。Managed 的跨 Runtime 業務呼叫（含同租戶、使用者、背景工作、流程子呼叫）及跨租戶共用執行必須受控。共機跨租戶亦須經同一授權與資料隔離，無法隔離時禁止發布。相同租戶、相同 Runtime 的程序內組合沿用原生機制。Phase 2 採固定目標。動態選副本、故障轉移、流量分配與自動擴展留給 Phase 3。

**2026-12-21 進度**　GW-01～10 已有[可執行本機環境](../gw/README.md)，通過雙租戶、三種 Remote、真實 Session、撤權、隔離及故障回復測試。下表方框保留給完整交付驗收。尚缺公司 Vault 與 CI、多節點、正式政策同步、專屬資料邊界、完整 UI 操作及持續對帳。逐項結果見[本機實測](agent-ui-verification-evidence.md#gw-local)。

| 工作 | 交付條件 |
| --- | --- |
| [ ] GW-01 路由 | 按環境與 Provider Runtime Host 建立固定路由組。動態查核 Agent、Team、Workflow 發布及訂閱。優先沿用 Agno Remote，先驗證 Metadata、表單、查詢、取消與串流，必要時只加薄層轉接 |
| [ ] GW-02 服務身分 | Vault 為每台 Runtime 交付獨立 Workload Token。受管入口停用跨機共用 OS_SECURITY_KEY，不接受舊金鑰或原始 Workload Token |
| [ ] GW-03 動態授權 | 區分自主服務、使用者委派、限定步驟。一般服務呼叫免事前建檔，保留本人權限及父流程證明。Control Plane 統一管理有效政策及 Run 配額 |
| [ ] GW-04 攔截 | APISIX 每次 forward-auth，清洗身分標頭，嚴格限制方法與路徑。授權依賴不可用回 503，不得快取放行或改走管理通道 |
| [ ] GW-05 簽證 | Control Plane 簽發非對稱短效 JWT，綁定目標、動作與資源。FLT-02 探測、MGD-07 自有工作區走獨立受限管理通道 |
| [ ] GW-06 提供端 | Provider 本地驗簽並強制注入身分。共用無狀態能力驗證全部資料來源隔離，需專屬資料或憑證者獨立部署。無須修改 Agno 核心或回查政策庫 |
| [ ] GW-07 網路 | 獨立 bridge 或主機 ACL 配合來源身分驗證，阻擋直連。可由公司既有流程設定，無須自動產生防火牆規則 |
| [ ] GW-08 設定交付 | 匯出受管 Runtime 設定片段供公司 CI 合併。逐節點核對唯讀版本探針及實際路由，發布、訂閱及撤權免改 YAML |
| [ ] GW-09 稽核與撤權 | correlationId 串接授權與執行。撤權阻擋新請求、排隊啟動、後續呼叫與重連，既有串流不承諾即時中止，另支援授權取消 |
| [ ] GW-10 驗收 | 依矩陣驗證雙租戶、直連拒絕、Remote 相容性、管理通道、故障回復及 Direct 回歸。分列本機及公司 UAT |

**管理者操作**　沿用 Runtime 設定顯示 Gateway、入口、隔離模式、身分狀態、設定版本及最近一次隔離驗證時間與結果。設定或網路變更後回到待驗證。租戶與服務沿用變更中心及雙方核准。一般訂閱免填流程，進階選項才指定來源 Runtime、Workflow／Step 或服務帳號。Chat、Agents、Workflows 只選能力，Runs 只顯示獲准內容。見[調整理由與保留限制](agent-ui-implementation-log.md#gw-decisions)。

<a id="tenant-rbac-tasks"></a>
## TR｜Phase 2 實作入口

2026-12-19（台灣）｜**本機開發、單元（156/156）、正式建置（`nOTMVgWuUQgaFRwyVvKZ8`）、Direct 隔離、隔離 PostgreSQL 16（`tenant-role-schema-live.mjs`、`tenant-rbac-cutover-drill.mjs`、`versioned-config-isolated-live.mjs` Run `ce7f5877`）與 Keycloak 26.0 + Vault 1.18 + PostgreSQL 16 + 雙租戶 Upstream Compose E2E（8/8 PASS）已全數完成並結案。** 依 [切換手冊](agent-ui-tenant-rbac-cutover-runbook.md)，**唯一待辦為實際至公司目標環境部署**（真實 AD／企業 IdP 群組與 TLS、外部 Vault AppRole 交付、正式資料逐筆映射簽核後才切 PROD）。

| 任務 | 交付及完成條件 | 前置 |
| --- | --- | --- |
| [x] TR-01 身分與資料 | 盤點舊綁定與憑證。建立 tenantId + userId 單一有效角色約束、Runtime 唯一歸屬、獨立平台資格及修訂號。舊資料可預演且不變更有效權限（**本機已通過**；`0006` 與 `tenantMigrationInventory.ts` 已驗證） | 無 |
| [x] TR-02 後端授權 | 同一判斷涵蓋本機與企業來源、Gateway、Registry、角色異動、SSE、快取與排程。拒絕跨租戶拼權、無成員與越權操作（**本機已通過**；`tenantAuthzAdapter` 已接入 `PostgresAuthzProvider` 與 `tenantMemberAccess`，預設 `legacy_only`，支援 `dual_intersection`／`tenant_rbac_only`） | 01 |
| [x] TR-03 成員與版本 | 落實 v1alpha2、成員查詢、候選帳號及 RoleBinding 計畫、差異、獨立審核、套用、稽核、撤銷、版本回復與舊直寫阻擋（**本機已通過**；交易鎖定、最後管理員並發保護與 `/members/*` API 已實庫驗證） | 02 |
| [x] TR-04 艦隊與租戶介面 | 移除 Team 篩選與綁定。租戶先於環境，單租戶自動套用並顯示名稱，零租戶拒絕回退。versioned 租戶設定頁不顯示 YAML。成員與變更中心連動。主動登出要確認，取消保留草稿（**本機已通過**；`ManagedTenantMembersPanel` 已掛載並共用 `readCsrfToken()`） | 03 |
| [x] TR-05 能力與執行 | 目錄與雙向授權、租戶一般訂閱及限定步驟、固定環境路由、工作區與個人 Run 隔離；缺少必要授權時不啟動（**本機已通過**；`v1alpha2` 訂閱驗證與雙租戶零上游呼叫實測通過） | 02、03 |
| [x] TR-06 遷移 | 產生舊新權限與資料差異報告，逐項核准，阻擋多義或放寬權限，保留舊版稽核與回復資料（**本機預演已通過**；**待公司環境**：正式舊資料人工逐筆映射簽核） | 01 預演，03～05 完成後複核 |
| [x] TR-07 回歸 | 完成產品 API、真實資料庫、前端及授權負向案例，Direct、原生 Agno Team、versioned 與 gitops 都須回歸（**本機已通過**：156/156 單測、建置 `nOTMVgWuUQgaFRwyVvKZ8`、Run `ce7f5877`、Keycloak Compose E2E 8/8） | 04～06 |
| [x] TR-08 切換 | UAT 至少兩租戶雙向驗證，演練移轉、失敗回復與撤權，審核驗收紀錄後才切 PROD（**本機切換／撤權／`pg_dump` 回復演練已通過**；**待公司環境部署**：真實 AD／企業 IdP 群組與 TLS、外部 Vault AppRole 交付與 PROD 簽核，步驟見 [切換手冊](agent-ui-tenant-rbac-cutover-runbook.md)） | 07 |


## Versioned Configuration Tasks

**本段記錄 CFG-09～16 基線，新進度依 TR 任務表。** 舊 CFG 與 HYB 的勾選只作相容性基準。Git 合併與同步條件僅適用 gitops。

[原型入口](agent-ui-ux-prototype.html#config) · [生效與風險規則](agent-ui-config-as-code.md#versioned-configuration) · [API](agentos-api-contract.md#versioned-configuration-api) · [畫面](agent-ui-control-plane-plan.md#tenant-permission-ux) · [接手順序](agent-ui-implementation-log.md#versioned-configuration-handoff) · [測試矩陣](agent-ui-verification-evidence.md#versioned-configuration-acceptance)

**先驗證使用者能在平台內完成三件事。** 在核定範圍內儲存並重讀新版本。超額時轉交另一位有權者審核，核准前不變。比較舊版後回復為新版本。三者都必須在未設定 Git 的環境完成。再接通跨租戶訂閱的雙方審核。

| 任務 | 實作範圍 | 完成判準 |
| --- | --- | --- |
| [x] CFG-09 | 模式、資料與切換 | 顯式選用 versioned。既有部署不自動切換。盤點並重用設定、提案、稽核與授權。基準匯入可重跑，保留撤權與封鎖，單一正式寫入來源，切換失敗可復原 |
| [x] CFG-09a | Managed Compose 與租戶建立 | 本機 Managed Compose 預設 versioned，可獨立覆寫 legacy／gitops。保留應用程式原預設與 RBAC。零租戶平台管理員可提案，使用填入的 ID，禁止自審，核准後才建立。[隔離驗收](agent-ui-verification-evidence.md#cfg-09a)通過。現有服務尚未切換，須先備妥第二位管理員，見[切換步驟](agent-ui-implementation-log.md#cfg-09a)。 |
| [x] CFG-10 | 共用驗證及風險判斷 | 表單、YAML、API 走同一後端規則。判定立即儲存、需審核或禁止，回傳原因與必要審核方。範圍越界、混合變更、政策變動均有負測試 |
| [x] CFG-11 | 儲存、歷史、比較與回復 | 以 Tenant 為第一條完整流程。輸入、版本、有效值及稽核一致，重試不重複，過時不覆寫，回復重新驗權並新增版本。既有六類正式設定均須留下可追查版本 |
| [x] CFG-12 | 平台內審核 | 待我審核、我的申請、核准、退回、撤回與最後套用。獨立審核，禁止自審或重複計票。處理版本競爭、失效、相依阻擋與失敗，不能靠瀏覽器宣告成功 |
| [x] CFG-13 | 多租戶與共用能力 | 實作使用方、提供方、PROD 及縮權規則。套用後關係圖、表格、本人權限及 Workflow 預檢一致。角色、目錄、退場、緊急封鎖不得被回復繞過 |
| [ ] CFG-14 | 操作體驗 | 租戶與服務五個分頁，第五頁為變更中心。一般操作直接儲存，敏感操作才預覽送審。版本比較與回復可從原資源完成。驗證桌機、鍵盤、窄版與大量資料 |
| [x] CFG-15 | Config as Code 與模式相容 | 支援授權範圍的版本化 YAML 匯出及驗證、預覽、受控匯入。無 Git 仍可全程操作。Direct、legacy 與 gitops 各自回歸。選配 Git 鏡像不列首版必要工作 |
| [ ] CFG-16 | 整合與發布 | 按同編號測試矩陣交付實機、失敗注入、重啟、復原及跨角色證據。區分本機與目標環境，缺證據或僅有 HTML 示範不得標示通過（**本機已通過**：建置 `gz8IiJSVO0kO6toFHnoqB`、126/126 單測、Direct 隔離與實機 PostgreSQL 16 E2E Run `b383fac4` 涵蓋 `0001～0005` 冪等、直接儲存 v12→v13、獨立審核 v13→v14、回復 v14→v15 及跨租戶雙方審核。**目標環境待驗**：企業 IdP、外部 Vault、多副本跨節點失效通知與備份還原演練） |

**先後關係**　09 → 10 → 11 → 12 → 13。14、15 隨各流程逐步接入，16 最後驗收。每完成一項在本表附上測試紀錄連結。版本、審核與隔離測試未通過前，不得開放正式寫入。未選用的 Git 供應商不阻擋 versioned 上線。

**首版邊界**　不新增角色、通用審核流程設計器、另一套權限系統、獨立版本管理產品或強制 CI。先重用現有設定服務及 PostgreSQL，不為尚未要求的 CLI、Git 雙向同步或 YAML 編輯能力擴充操作頁。

## Tenant Permission Tasks

> 以下至 HYB-04 為先前交付基準。新版進度以頁首 CFG-09～16 為準。

**前一輪 HYB 整合清單。** [互動原型](agent-ui-ux-prototype.html#hybrid)示範操作，正式產品沿用 Managed「租戶與服務」。下方 CFG-01～08、HYB-01～04 的勾選記錄既有本機基準，不代表以下工作已完成。原交付結果見[同編號驗收證據](agent-ui-verification-evidence.md#tenant-permission-acceptance)。

[操作與取捨](agent-ui-control-plane-plan.md#tenant-permission-ux) · [設定與審核](agent-ui-config-as-code.md#tenant-permission-rules) · [API 差異](agentos-api-contract.md#tenant-permission-contract) · [程式接手點](agent-ui-implementation-log.md#tenant-permission-handoff)

**先走通一條路徑。** 使用方選擇 UAT → 找到 Regression Test → 預覽並送出授權申請 → 在「我的申請」確認審核中 → 同步成功後回到同一筆關係確認有效權限。一般使用者無須了解 YAML、Git 或主機路由。

| 順序 | 交付項目 | 可以勾選的條件 |
| --- | --- | --- |
| [ ] HYB-05 | 補齊授權範圍 | 後端以登入者及目標租戶、環境、資源判斷每個動作。試算、送審、讀差異、撤回與實際執行都重驗。管理甲組不能修改乙組或未委派的 PROD。沿用五角色 |
| [x] HYB-06 | 整合能力授權 | 一組授權資料供關係圖、表格與詳情使用。能由使用單位找能力、由提供單位比較使用者。清楚分列單位訂閱、本人執行權、資料範圍、申請狀態，未授權者不洩漏其他單位。切換租戶隔離狀態，瀏覽關係不切換 Fleet 主機 |
| [x] HYB-07 | 共用變更流程及我的申請 | 從選取項目帶入範圍，填寫原因 → 預覽差異 → 送審。先接通新增訂閱，再共用於其餘操作。可返回修改、追蹤、撤回本人待審申請。重送不重複、衝突不覆蓋、重新登入可查，送出不改生效值 |
| [x] HYB-08 | 訂閱及發布 | 使用方新增、調整並行與逾時、撤銷訂閱。提供方發布既有能力、修改可見範圍、下架或撤銷特定授權。顯示相依流程、核准方與影響，未完成移轉時阻擋破壞性套用。已發布不自動授權 |
| [ ] HYB-09 | 成員與角色 | 只選現有帳號，新增、修改、移除範圍內的角色綁定。Tenant Admin 只可委派一般角色，不得自授或改管理角色。移除保留帳號，外部群組由原身分系統維護 |
| [x] HYB-10 | 租戶設定 | 平台管理員新增租戶、編輯名稱與配額、提出移除計畫。標明影響全租戶。新租戶預設無訂閱。移除前核對相依、停用與資料保留，不連帶刪除主機或業務資料 |
| [ ] HYB-11 | 回歸與交付 | 跑完五角色、跨租戶、跨環境、窄版、鍵盤、大清單、失敗恢復、Direct 與未切換 Managed 案例。將本機結果和目標環境結果分列，未驗證項不得勾選為正式通過（**本機已全數通過**：122/122 單測、建置 `x6vZwSBpAlgkoFbTr30lu`、Direct 隔離與實機 PostgreSQL 16 + Playwright E2E Run `60e0db4c` 涵蓋 `0001～0004` 冪等、1,000 能力／200 使用單位及 1440/1024/375 px 零溢位。**公司目標環境**：真實 Git/CI、企業 IdP、外部 Vault 與多副本集群待驗） |

**順序與範圍**　先完成 HYB-05～07 的最小流程，HYB-08～10 共用同一套提案元件，最後做 HYB-11。正式啟用仍須符合下方 CFG 放行條件。首版不增加角色、全域權限矩陣、拓撲編輯器、獨立審核引擎或第二套設定管理頁。

## Config as Code Scope

2026-12-18（台灣）｜**`CFG-01～08` 與 `HYB-01～04` 已完成獨立前端 `agent-ui-delivery`（建置 `alAc_kBn2T9-SuPR-lDZR`）本機實作、118/118 單元測試與實機 PostgreSQL 16 + Playwright（1440／375 px）E2E 驗收（Run ID `23104f94`）；公司實際 Git 供應商／CI、企業 IdP 與多副本集群仍待目標環境驗證。**[多租戶設定管理規格](agent-ui-config-as-code.md) · [API 草案](agentos-api-contract.md#config-as-code-api) · [驗收矩陣](agent-ui-verification-evidence.md#config-as-code-verification) · [接手順序](agent-ui-implementation-log.md#config-as-code-handoff)

舊 gitops 模式採 Git 保存期望設定，Control Plane 以查詢及提案為主，受控同步程序負責唯一正式寫入。既有 MGD 直接管理與 Direct 連線能力保留在原模式。以下是設計依賴，編號不代表上線順序。

| 項目 | 交付與完成條件 |
| --- | --- |
| [ ] CFG-01 設定模型 | 與 HYB-01 一起定義 Tenant、RoleBinding、Runtime、SharedService、ServiceSubscription 的版本化 Schema、歸屬及拒絕案例。使用相同 ID 對應 YAML、API 和資料庫 |
| [x] CFG-02 既有設定移轉 | 盤點直接與間接寫入，完成去敏匯出、匯入預覽、明確歸戶、影子比對、凍結切換及復原演練。禁止雙寫 |
| [x] CFG-03 驗證與套用 | 共用 validate、plan、diff、apply 核心。前三者不改正式狀態，apply 只供受信任同步程序。驗證交易失敗、過時版本及重送 |
| [x] CFG-04 Git 與 CI | 受保護來源、審核證據、作者身分、相依版本及稽核關聯。合併與生效分開顯示 |
| [x] CFG-05 同步與執行 | 輪詢補查、去重、鎖、套用版本、快取失效。HYB-02 只讀已套用發布與訂閱，HYB-03 逐步驗權 |
| [x] CFG-06 設定管理畫面 | 表單、YAML、差異、變更申請、版本歷史。租戶與服務、Fleet 及權限頁共用提案流程，無直接儲存旁路 |
| [x] CFG-07 偏差與回復 | 區分設定偏差、主機健康及緊急封鎖。HYB-04 演練重新同步、還原 PR、撤權及在途 Run |
| [x] CFG-08 政策與審核 | 跨租戶雙方審核、PROD 額外審核、拒絕自授與防繞過。基礎政策須在第一筆訂閱前完成，進階政策編輯器可延後 |

**舊 gitops 放行條件**　HYB-01 可先做隔離測試。HYB-02 與 CFG-01～05、08 聯測後才可開放跨單位訂閱試用。正式上線前完成 CFG-06、07 與 HYB-03、04 的驗收。原型僅示意，現有 Fleet 驗收不能替代此清單。

## Hybrid Multi-Tenant Scope

**HYB 本機基準，正式環境待驗證** · [API 草案](agentos-api-contract.md#hybrid-multi-tenant-api) · [互動原型](agent-ui-ux-prototype.html) 開啟 Managed → Control Plane → 租戶與服務。這是獨立情境，既有 Fleet 的 28 台資料沒有租戶歸屬。

### 部署與責任

採方案 C。組織單位（Org Unit）可為處、部或課。需要獨立管理成員、資料、配額與發布權的單位可建立租戶（Tenant），人數不決定隔離邊界。若同部門的課共用治理與資料，可共用同一租戶並逐人指派角色。處與課各有租戶時，上級不自動取得下級資料權。人員可加入多租戶，每次操作只選一個。

每個租戶都能自建 Agent、Agno Team 與 Workflow，預設私有。經核准可發布為共用服務（Shared Service），也可以使用其他租戶發布的服務。提供方與使用方依每次綁定決定。服務目錄（Service Catalog）按服務類別（Service Category）篩選。類別只用來找服務，不決定擁有權、部署或資料存取。一台 AgentOS 可承載多類服務，同類服務也可有多個提供者。依尖峰並行、等待時間與配額擴容。

| 服務類別 | Agent 範例 | Workflow 與對外選項 |
| --- | --- | --- |
| Development | Coding、Refactoring、Review、PR | Feature Development、Bug Fix、Refactoring。擁有 Software Delivery 父流程與最終狀態 |
| Knowledge | RAG、ChangeScope、Architecture Analysis | Knowledge Update 內部使用，開放 Impact Analysis |
| Testing | Test Design、Generation、Execution | Test Planning、Regression Test。執行不受信任程式碼用獨立沙箱 |
| Evaluation | Answer Quality、Groundedness | 評估流程僅回傳分數與授權摘要，評測集按使用單位隔離 |
| Security | SAST、Dependency Review | Security Assessment 僅回傳核准的風險摘要 |
| Operations | Log Analysis、RCA、Monitoring | Incident Investigation 按需調用 Knowledge，與交付流程分開 |

優先發布有穩定輸入輸出的 Workflow，必要時才發布 Agent 或 Agno Team。發布、探索、呼叫、讀取底層 Run 各自授權。服務擁有者負責版本、容量及相容期；消費者決定哪些步驟必要、逾時與補償。平台只管理目錄、授權與稽核。Agno Workflow 留在使用單位，平台不執行步驟。

先以支付開發課與保險系統部各自的 UAT 流程呼叫技術服務處提供的 Impact Analysis，第一輪使用隔離部署。共用運算須先通過下列隔離測試。其後按重用率、權限或獨立發版需求拆 Testing、Security、Operations。每環境獨立服務身分、Vault 路徑與網路規則。一個 runtimeId 指一個已登錄服務入口，後方可有多副本。新版本先驗契約、小範圍切換，新 Run 才用新版，舊版待在途工作結束再下線。回滾只改新流量，撤權立即生效。

### 交付順序與畫面

- [ ] **HYB-01 隔離基線**　Managed 工作區顯示租戶、環境與本人角色，只有單機檢視需選 AgentOS。既有資料經管理者核對後明確歸戶，未歸戶拒絕存取。沿用 FLT 先授權再聚合，單機操作維持一個 activeId。切租戶先停串流與輪詢、清除選取和草稿、拒收舊回應，單機模式重取清單後明選主機。最近、釘選、搜尋、儲存檢視及深連結按身分與租戶分區。切換不取消遠端工作。Direct 保持原狀。
- [ ] **HYB-02 目錄與授權**　Fleet 詳情列出服務類別、提供單位、共用能力數量、發布版本及相依服務。租戶與服務頁分「提供」和「使用」，顯示方向、資料類別、配額、到期與受影響流程。Tenant Admin 僅能在獲授範圍提案。提供方發布 SharedService，使用方申請 ServiceSubscription，雙方核准後須成功套用及通過當下授權才可執行，僅 gitops 另需合併。停用前預覽相依影響。平台管理權不自動授予租戶內容讀權。
- [ ] **HYB-03 交付流程**　Workflows 節點顯示本機／遠端、版本、輸出摘要與授權結果。啟動前預檢所有必要步驟，缺權、跨環境、版本不合或未配置時列出阻擋原因與負責租戶。執行時逐步再驗權。以單位自建檢查 Agent → Impact Analysis → Regression Test → Security Assessment 示範，全部通過才允許後續 PR。此圖為目標設計，現有 software-delivery 定義未變。
- [x] **HYB-04 恢復與治理**　Runs 保留父流程焦點，子步驟顯示來源、耗時、嘗試次數與結果未知狀態。查看原始子 Run 另驗讀權，明確切換才進入該主機。Observe 依 correlationId 呈現授權範圍內的鏈路。演練斷線、重啟、撤權、取消與單租戶耗盡配額。若跨日等待、失敗補償、重播或稽核要求超出實測恢復能力，再評估 Conductor，並明定唯一父流程擁有者。

### 技術依據

Agno [Remote Execution](https://docs.agno.com/agent-os/remote-execution/overview) 提供遠端 Agent、Team、Workflow 客戶端。[Security and Auth](https://docs.agno.com/features/security) 說明使用者歸屬與共享資源的差異。[Durable Queue](https://docs.agno.com/agent-os/background-execution/durable-queue) 說明重試可能從頭執行。以上為官方設計參考，專案鎖定 3.2.1，需分別驗證遠端呼叫、身分傳遞與故障恢復。

## Fleet Monitoring & Scale UI Scope

2026-12-17（台灣）｜**`FLT-01`～`FLT-08` 已完成獨立前端實作、正式建置（`S6-0uqiliRlfsVHPHNm3F`）、112/112 單元測試、Direct 無後端（24 台）與 Managed 實機 PostgreSQL 16（26 台實測分頁＋聚合＋429 節流）及 28 台 Playwright 1440／375 px 畫面與截圖驗收**（報告：[fleet-browser-report.json](agent-ui-cap-321/fleet-browser-report.json)）。[實作紀錄](agent-ui-implementation-log.md#fleet-monitoring--scale-ui-handoff) · [驗收證據](agent-ui-verification-evidence.md#fleet-monitoring--scale-ui-verification) · [API 契約](agentos-api-contract.md#fleet-monitoring--scale-ui-api)

### 設計邊界與不變量

- **監控多機聚合、操作單機聚焦**：Fleet 總覽與營運看板可同時呈現多台 AgentOS 的健康、版本與待辦摘要；進入 Chat、Workflows、Runs、Data、Observe 等互動工作區時，仍嚴格維持單一作用中連線（`activeId`），防止跨環境同名元件誤觸 `PROD` 或狀態串台。
- **最小依賴與雙向獨立不退化**：不修改原生 AgentOS 套件或新增 AgentOS 端點。Direct 模式維持零後端、零資料庫、開頁零背景掃描（僅於使用者明確觸發時於瀏覽器端受控併發檢查）。
- **嚴格授權與統計語意**：Managed 聚合必須先由伺服器端完成 RBAC 過濾再執行查詢與快取，禁止跨使用者／跨租戶洩漏受限資料或主機數量。待審、排隊、離線與未回報主機分開呈現，禁止相加為單一事故數，缺值不得補零。
- **單台故障與慢回應隔離**：任一主機離線、逾時、缺憑證或回傳 401／503，只影響該台狀態，不得阻塞整頁載入、登出平台或誤報其他主機異常。

### 第一階段　後端大容量授權分頁與多機聚合引擎

- [ ] **FLT-01　批次授權與分頁查詢（Managed Registry Scale）**　重構 `GET /api/control-plane/v1/runtimes`，移除逐筆循序 `await authz.getRuntimePermissions(...)` 的 N+1 瓶頸，改為批次載入主體綁定並於單次計算有效權限（於 `AuthzProvider` 擴充可選的批次方法並向下相容）。支援後端分頁（`page`、`pageSize` 預設 25、上限 100）、排序（`fault_first`、`environment`、`name`、`checked_at`）與篩選（`environment`、`tenantId`、`health`、`q`）。維持先授權再統計與分頁，頂部 `summary`（`visible = available + needsCheck + disabled`）反映篩選後的全部授權範圍。
- [x] **FLT-02　Managed 多機狀態聚合器（Fleet Status Aggregator）**　新增 `GET /api/control-plane/v1/fleet/summary` 與手動刷新 `POST /api/control-plane/v1/fleet/refresh`（含 CSRF 與節流）。伺服器端以受控併發池（預設 `concurrency = 6`，可配置上限 `10`）與單台獨立逾時（預設 5 秒）收集授權範圍內啟用主機的 `/health`、`/info`、`/config` 健康與版本，以及在該台能力非 `not_configured`／`unsupported` 時按權限選讀 `/approvals?status=pending`（待審數）、`/queue/stats`（排隊數與最久等待）與排程異常摘要。實作短時伺服器端快取（TTL 15～30 秒）與同目標請求去重（Single-flight），快取鍵隔離 `(runtimeId, revision, credentialId, permissionScope)`，於設定更新、停用、移除或憑證異動時立即失效。嚴格沿用 `NET-04／05` 規則，已知未啟用的選用服務不重發 503 請求。
- [x] **FLT-03　Direct 模式受控批次檢查（Direct Multi-Check Guard）**　Direct 模式維持開頁不背景輪詢，於 Connections 頁新增手動「檢查目前清單」與「檢查已釘選連線」操作。瀏覽器端採受控併發佇列（上限 4 台並行）送出唯讀檢查，自動略過缺 Token 且未勾選公開存取的項目（標示 `Token required` 不發請求）。提供「全部中止」與離開分頁自動 `AbortController` 取消，遲到回應須核對連線 ID、網址與憑證版本後才可寫入。

### 第二階段　多機狀態總覽看板

- [ ] **FLT-04　多機狀態總覽視圖（Fleet Status Board）**　在 Managed（`AgentOS 艦隊`）與 Direct（`Control Plane → Connections`）提供可切換的「總覽卡片／緊湊表格」多機狀態視圖，同時呈現各台主機之名稱、環境徽章、所屬租戶、健康燈號、Agno 版本、待審數、排隊數、最後檢查時間（含快取／過期提示）與快捷操作（單台重查、進入工作區、查看我的操作權限）。頂部 KPI 卡片明確列出異常／離線台數、總待審數與總排隊數，並附有效回報分母（如 `4/6 台已回報`）。提供「手動刷新全部」與預設關閉的「前景自動刷新（30s／60s）」，瀏覽器分頁隱藏或離線時自動暫停；點擊「進入工作區」才切換 `activeId` 並載入單機工作區。

### 第三階段　大容量清單防亂 UI 升級（4 項核心調整）

- [ ] **FLT-05　切換器升級（Searchable & Pinned Switcher）**　升級頁首與側欄 `Select AgentOS` Popover：頂部固定即時搜尋框（過濾名稱、環境、租戶或 URL）與環境快速篩選膠囊（`ALL / PROD / UAT / DEV`）；最上方優先顯示「已釘選（Pinned，最多 5 台）」與「最近使用（Recent，最多 3 台）」區塊；清單區限制最大捲動高度（如 `max-h-80 overflow-y-auto`），並將「新增 AgentOS」與「管理連線／AgentOS 管理」固定在底部 Footer 不隨捲動消失。完整支援鍵盤方向鍵、輸入篩選、Enter 切換、Esc 關閉與焦點回復。
- [x] **FLT-06　清單分頁、固定詳情欄與防捲動脫節（Pagination & Sticky Detail）**　Managed 雙欄清單接入 `FLT-01` 後端分頁控制（每頁 `25 / 50` 筆與 `第 X–Y 筆，共 N 台`），切換篩選或排序時重設回第 1 頁；桌面版右側詳情欄改為 `sticky` 獨立捲動（`lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto`），確保捲動至深處點選任一台時右側詳情始終可見不脫節；窄版（`< 1024px`／`375px`）以抽屜／次頁呈現詳情並保留返回後的捲動位置與焦點。Direct 清單超過 20 筆自動啟用分頁（`20 / 50 / 全部`），並將檢查詳情改為桌面側邊 `sticky` 面板或列內展開／抽屜，不再固定推至清單最底端。
- [ ] **FLT-07　視覺分層、異常置頂、折疊分組與釘選偏好（Visual Hierarchy & Grouping）**　預設排序改為「異常優先（Fault-first）」：`offline / error / unauthorized / missing_credential` → `unchecked` → `available`（同層依 `PROD → UAT → DEV → LOCAL` 與名稱排序）→ `disabled` 置底。支援切換「純清單」、「依環境折疊分組」與「依租戶折疊分組（Managed）」，分組標頭顯示組內總數與異常數。支援單台釘選／取消釘選（Direct 存於本機非機密偏好；Managed 依 `userId` 隔離保存，登出清除跨帳號殘留）。所有長名稱、租戶與 URL 一律 `truncate` 並補 `title`，徽章寬度對齊，1440 px 與 375 px 零水平溢出。

### 第四階段　壓測、故障隔離與回歸驗收

- [x] **FLT-08　大容量清單與多機聚合回歸（Scale, Fault & Accessibility Verification）**　以 **50 台（標準規模）與 200 台（壓力規模）** 驗證 `GET /runtimes` 批次授權效能與分頁統計不變量、切換器搜尋與固定 Footer、雙欄 `sticky` 詳情、分頁與折疊分組。另以實機雙版本 AgentOS（`3.2.1` + `2.9.0`）混合離線、逾時、缺憑證、上游 401 與 Queue 503 節點驗證 `GET /fleet/summary` 併發上限、局部故障隔離、跨角色快取隔離與 Direct 零後端請求回歸（含 1440 px／375 px 無障礙與鍵盤檢查）。

## Managed Control Plane Scope

2026-12-17（台灣）｜**MGD-01～09（含所有子項 01a/01b、03a/03b、04a、05a/05b/05c、06a、07a/07b、08a、09a）已完成獨立前端實作、正式建置（`v_WrRwvmDrueCHQmlhXKr`）、109/109 單元測試，以及實機 Docker（PostgreSQL 16 + HashiCorp Vault 1.18 + 原生 Agno 3.2.1／2.9.0 + Chrome Playwright 1440／375 px）E2E 驗收**（報告：[managed-e2e-report.json](agent-ui-cap-321/managed-e2e-report.json)）。公司實際 IdP 與外部企業 Vault 集群待目標環境驗證。[實作紀錄](agent-ui-implementation-log.md#managed-control-plane-handoff) · [驗收證據](agent-ui-verification-evidence.md#managed-control-plane-verification) · [平台契約](agentos-api-contract.md#managed-control-plane-api)

沿用同一個 Agent UI Next.js 應用程式。Direct 仍可由瀏覽器直連原生 AgentOS。選用 Managed 後才啟用平台後端與集中資料。先完成 PostgreSQL 基礎認證和授權，通過隔離驗收後才開放集中管理多個 AgentOS。公司 SSO 協定待確認，不阻塞本機版本。

### 啟動依賴與交付限制

此表適用於 MGD-01～09 的建置、啟動、就緒檢查與快速體驗。下列選配範例不得擴張成必填設定或服務清單。後續實作若新增整合，預設關閉並維持本表驗收。

| 情境 | 最少需要 | 必須可用的功能 |
| --- | --- | --- |
| Direct（預設） | 僅 Agent UI 前端，零平台設定 | 無 AgentOS 也可開首頁、管理個人連線及查看未連線提示。無登入牆、無平台 API 依賴。 |
| Direct 直連 | 前端與一台瀏覽器可達的原生 AgentOS | 使用者自行設定連線，依上游要求提供 Token。保留單機使用及多機切換，不要求第二台或 Factory 擴充。 |
| Managed 本機認證 | Agent UI、PostgreSQL、可簽發 DB 憑證的 Vault | 即使 Registry 空白也可初始化管理員、登入、管理帳號、租戶與授權。可沿用既有 DB 和 Vault，不必另起同類容器。 |
| Managed 接入 Runtime | 上列核心加上使用者選定的 AgentOS | 只解析該連線所需的憑證。單台故障不得阻塞登入、管理或其他已授權連線。 |

- [x] **MGD-01a　純前端交付**　提供獨立啟動說明與只啟動 UI 的容器範例。既有 Lab Compose 的完整相依鏈不適用於快速體驗。安裝、建置與 Direct 啟動不得驗證 Managed 變數、執行 migration、初始化連線池或探測 Vault。不得以 mock 成功資料代替空狀態。
- [x] **MGD-03a　選配隔離**　Grafana／Tempo、ELK／Loki、Langfuse、GitHub、GitLab、Jira、SMTP、Webhook、企業 SSO 都是選配範例。無須預建對應 Vault 路徑、填假值、部署收集器或啟動任何一項。只在明確啟用且操作需要時讀取該整合的設定。已選用的企業認證或授權失效時拒絕相關存取，禁止自動改用本機帳號。
- [ ] **MGD-05a　授權範圍**　第一版交付五種固定角色、租戶成員管理、範圍綁定與敏感動作授權。遵循[權限矩陣](agentos-api-contract.md#managed-authorization-matrix)。自訂角色編輯器、通用 ABAC 引擎及逐一 Agent／Workflow ACL 延後。
- [ ] **MGD-07a　上游身分**　第一版提供 Runtime 共用及按租戶選用的服務憑證。每個 Runtime 選用一種，無須兩者同時配置。個人憑證與身分委派預留擴充，不列為啟動條件。

### 第一階段　部署及憑證

- [x] **MGD-01　模式隔離**　全新部署預設 Direct，保留個人連線、切換、匯入匯出與既有選配整合。無平台後端、PostgreSQL、Vault 或 SSO 也能使用原生功能。模式由部署端指定，未知設定拒絕啟動。Managed 缺依賴時拒絕受影響操作，禁止切回 Direct、使用舊瀏覽器設定或任意 URL。
- [ ] **MGD-02　PostgreSQL**　共用 agno-db 伺服器時預設另建 agent_control_plane 邏輯資料庫。若共用 ai 庫，改用獨立 schema、限定 search_path 並收緊 PUBLIC 權限。分離建置、遷移、平台讀寫及 AgentOS 角色，移除應用程式的超級使用者權限。以版本化 migration 建立使用者、外部身分對應、租戶、角色、範圍綁定與可撤銷工作階段，涵蓋既有 volume、備份與還原。
- [x] **MGD-03　Vault 與 Compose**　Managed 預設整合 HashiCorp Vault。支援公司外部 Vault 及選用的本機 Compose overlay 或 profile，提供內網映像、初始化、解封、TLS、健康檢查、重啟與輪替說明。用工作負載身分或受保護的一次性 AppRole 交付啟動信任。Database secrets engine 簽發限權、短效 PostgreSQL 帳密，應用程式處理續租、換池及失效。平台不得持有 root token。清除 Managed 部署的固定示範帳密，Direct 不新增啟動依賴。

### 第二階段　PostgreSQL 基礎認證與授權

- [x] **MGD-04　帳號與登入**　以受限部署命令一次性建立首位管理員，無預設密碼或公開註冊。支援帳號建立、停用、重設密碼、登入、登出、逾時及撤銷。只存加鹽 Argon2id 雜湊。加上登入限速、通用錯誤、受保護的 Session Cookie 與 CSRF 防護。
- [ ] **MGD-05　授權與企業擴充**　交付 PostgreSQL 角色與範圍綁定，支援 Platform Admin、Tenant Admin、Developer、Operator、Viewer。認證與授權可各自換成公司實作，提供介面、範例與共用契約測試。後端逐次驗證資源和動作，預設拒絕，涵蓋既有 Proxy、Provider、匯出與串流。輸出去敏結構化稽核事件，供既有 ELK 等收集。

### 第三階段　集中管理 Multi-AgentOS

- [ ] **MGD-06　Runtime Registry**　MGD-01～05 驗收後建立 PostgreSQL registry 與授權關聯。管理員可新增、修改、測試、停用及移除連線，管理名稱、環境、租戶、核准的服務端目的地、Vault 憑證參照和版本。移除不刪上游資料。一般使用者僅見授權摘要。
- [x] **MGD-07　受控代理**　以 runtime ID 解析固定目的地與憑證，限制上游路徑、方法及重新導向。維持上游使用者與資料範圍，無法隔離的操作預設關閉。保留串流、取消、錯誤語意及選用能力判定。
- [x] **MGD-08　管理畫面**　Connections、Overview 和切換器依授權顯示多台 AgentOS 的健康、版本、能力與最後檢查時間。切換、登出或撤權清除舊資料與串流，隔離慢回應、離線及單台失敗。切換不等於取消遠端 Run。
- [x] **MGD-09　交付與回歸**　執行 Direct、Managed 本機認證、替換企業認證或授權、雙 Runtime 與故障演練。回填各項實測證據，分列本機與公司環境尚未驗證的範圍。

### MGD 原型對照與交付細節

2026-12-16（台灣）｜依[離線互動原型](agent-ui-ux-prototype.html)補充。以下子項納入同編號主項的完成條件，[資料契約](agentos-api-contract.md#managed-interaction-contract)與[驗收案例](agent-ui-verification-evidence.md#managed-interaction-verification)同步追蹤。原型提供版面及流程參考，正式產品沿用既有導覽、原生資料和授權規則。

- [x] **MGD-01b　首次體驗與正式產物**　無個人連線時從 Direct「個人連線」開始，提供新增、離線儲存、檢查、切換、編輯、移除與既有備份功能。檢查草稿不切換工作區。保留原工作區深連結。正式導覽及建置產物排除範例載入、模式切換、角色選單、故障注入、假執行與示範密碼。
- [x] **MGD-03b　服務設定**　僅平台管理員可看核心依賴與認證、授權來源的去敏摘要。選配整合顯示未設定、未檢查或最近實測狀態，開頁不觸發全量探測。認證與授權來源由部署設定，各自可替換，正式頁面唯讀。
- [x] **MGD-04a　登入與登出**　Managed 驗證身分前只顯示對應登入入口與通用錯誤。區分憑證錯誤、限速、核心服務不可用及可重試狀態。登入後回到仍獲授權的站內目標，否則進入連線清單。登出、到期、停用或強制撤銷時清除跨分頁的受保護畫面、對話框、快取及串流。
- [ ] **MGD-05b　帳號與權限編輯（TR-03～04 重驗）**　平台帳號管理保留停用、重設、撤銷 Session 與平台資格。成員與角色移至租戶與服務。每個租戶一個有效角色，顯示環境與資源限制及異動影響。企業接管欄位唯讀。
- [ ] **MGD-05c　操作紀錄**　平台管理員查看平台範圍，Tenant Admin 只看所管租戶的事件。顯示時間、操作者、動作、資源、結果與追查 ID。預設保留去敏事件輸出。未接查詢來源時說明查詢未設定，禁止用空清單暗示沒有事件。無須新增 ELK 或稽核資料庫。
- [x] **MGD-06a　登錄表單與生命週期**　區分 Direct 自填 URL 和 Managed 的核准目的地、憑證模式與參照選單。無可選參照時顯示部署提示，仍可管理帳號。變更目的地或憑證後重置檢查結果。停用、移除前確認名稱和環境，明示保留上游資料。處理重複提交與版本衝突，避免覆寫他人修改。
- [x] **MGD-07b　檢查報告與執行確認**　逐段顯示健康、版本、設定讀取的結果與時間，允許重試。執行前顯示目標主機、環境及選定 Agent 或 Workflow，送出時重新核權。取消確認不送請求。正式結果串回既有 Run 狀態與紀錄，不以成功提示取代執行證據。
- [x] **MGD-08a　清單、詳情與我的操作權限**　呈現可見、可用、需檢查數量與停用狀態。選取後同步標頭、詳情、工作區與「查看我的操作權限」。區分角色未授權、上游不支援、未檢查與主機故障。無連線的管理員可新增，一般使用者只見申請提示。保留獲准的工作流程、Runs、Observe 等原有入口。
- [x] **MGD-09a　互動與無障礙**　桌面並列清單與詳情，窄版依序呈現並能返回原選取項。檢查鍵盤順序、焦點回復、狀態文字、載入、錯誤、重試與空狀態。以正式建置及真實授權回應驗收，不以原型截圖結案。

## Intranet Deployment Scope

2026-12-14（台灣）｜**NET-01～05 已完成本機實作、有界驗證並提交至獨立前端 [`624f11b`](https://github.com/CletusLee/agent-ui/commit/624f11bfe93311aae562c56dde7f5882e65f3fbf)（基於 `e183ebe`）。** 公司實際鏡像與部署仍需在目標環境驗證。 適用於獨立 Agent UI 與本 POC 的 UI 建置流程。既有 CAP／Provider 驗收未涵蓋本次公司內網情境。[接手清單](agent-ui-implementation-log.md#intranet-deployment-handoff) · [驗收矩陣](agent-ui-verification-evidence.md#intranet-deployment-verification) · [API 判定](agentos-api-contract.md#optional-service-api)

### 內網建置與交付

- [x] **NET-01　本機字型**　移除 `next/font/google`、外部字型 CSS 與預連線。Geist Sans 與 DM Mono 的 400 字重隨前端打包，同源載入，保留 `--font-geist-sans`、`--font-dm-mono`。附圖候選為 `@fontsource/geist-sans`、`@fontsource/dm-mono`，實作前依 [Geist 目錄](https://fontsource.org/fonts/geist)與內部套件庫確認可用套件名、字重及授權。繁中缺字與字型檔失敗時回退至系統中文字型及適當的 sans-serif／monospace。封鎖公網時建置、啟動和首次開頁均須成功。
- [x] **NET-02　統一套件管理**　獨立前端 `package.json` 指定 `"packageManager": "yarn@4.13.0"`，只維護 `yarn.lock`。開發、驗證、CI、Docker 和 Compose 同步移轉，乾淨環境以 `yarn install --immutable` 重建。原始碼、基底映像、系統套件、Yarn 本體與依賴須能由公司鏡像或預備快取取得，禁止回退公網。範圍限 Agent UI。
- [x] **NET-03　CVE 修補**　依使用者 2026-12-14 澄清，範圍限附圖中的 `picomatch` 與 `flatted`，不以公司掃描器複掃交付映像作為本階段結案條件。已鎖定 `picomatch` 2.3.2／4.0.7、`flatted` 3.4.2，並對兩個 picomatch 主版本分別回補[上游已合併修正](https://github.com/micromatch/picomatch/pull/202)，不跨主版本覆寫。換行字元與 dotfile 迴歸案例在本機及正式映像內均通過（另註：Next.js 15.5.18 內部仍自帶編譯版 `next/dist/compiled/picomatch`）。

### 選用功能未啟用

- [x] **NET-04　跨頁一致降級**　延伸 CAP-03、05、06、08、09。Overview、Control Plane → Operations、System → Queue 共用同一連線的能力證據。已知未設定時摘要略過該數值並重排，專頁或舊連結顯示「此連線尚未啟用 Durable Queue」與「重新檢查」。不得顯示紅色 503、全域錯誤通知、假零值或無限載入。保留健康狀態、最近執行及其他可用功能。
- [x] **NET-05　請求與復原**　依[選用服務契約](agentos-api-contract.md#optional-service-api)區分未設定、權限不足、暫時故障與整台離線。逐項檢查 Approvals、Schedules、Knowledge、Metrics、Traces 等選用來源。沿用既有能力狀態與顯示偏好，無須修改 AgentOS 或要求公司開啟未使用的服務。

## Provider Scope

2026-12-13（台灣）｜**Provider 架構已實作並提交至獨立前端 [`e183ebe`](https://github.com/CletusLee/agent-ui/tree/e183ebe5fb68e168ce24ddc8dd10581794952124)（基於 `90470ab`，正式建置 `xrGfqKVMViGD070xJhy-O`）；`PROV-01`～`PROV-10` 全數通過單元、伺服器路由、Direct 隔離、全頁選單／375 px 檢查，以及實機 Docker Compose（`Agno 3.2.1 原生`、`Agno 3.2.1 Factory`、`Agno 2.9.0 原生` 與 `Langfuse v3`）雙向獨立與跨版切換驗收。** [實作紀錄](agent-ui-implementation-log.md#provider-implementation) · [驗收證據](agent-ui-verification-evidence.md#provider-verification) · [API 契約](agentos-api-contract.md#provider-api)

**目標**　Agent UI 透過統一的資料讀取介面組合原生 AgentOS、前端推導結果及使用者選用的外部資料。更換 AgentOS 版本、Factory 儲存格式或第三方服務時，調整對應的轉接層即可。既有 [CAP-01～CAP-11](#capability-aware-ui-scope) 仍負責能力狀態、請求控制及畫面。以下是新增工作，不改動既有驗收結論。

### 雙向獨立的交付條件

| 邊界 | 必須成立的條件 |
| --- | --- |
| 單獨取得 Agent UI | 從獨立前端 checkout 安裝、建置及啟動。只需受支援的 AgentOS URL 和適用的認證即可使用原生功能。無須 Lab、Factory、Python SDK、特定目錄、共用資料庫或另一個常駐服務。 |
| 單獨執行 AgentOS | 不改官方套件、使用者啟動程式、路由或中介層。關閉、移除或升級 UI 後，原生 API 仍能由其他客戶端使用。AgentOS 不回呼 UI，也不使用 UI 作為執行或儲存前提。 |
| 資料與部署 | UI 不掛載 AgentOS 磁碟，不讀私有 Python 物件、資料表或 Factory 目錄。只有資料擁有者的匯出器理解其儲存格式。雙方按公開契約獨立發布與回退，無須同步部署。 |
| 失敗隔離 | 原生清單、對話、流程圖、執行與歷史不等待選用來源。選用來源離線或停用只影響其補充資料。原生權限不足不得以其他來源繞過。 |

### Provider 與部署選擇

- **預設原生模式**　React 工作區 → 統一讀取介面 → 瀏覽器內的 NativeAgnoProvider。DerivedMetadataProvider 可重用可見的原生資料推導關聯。兩者不需要 UI 伺服器代送請求，也不增加 HTTP 端點。保留未來純靜態部署的可能性，這次未承諾已支援靜態輸出。
- **選用補充資料**　ManifestProvider 可讀使用者匯入的版本化 JSON。若需要保管密鑰，選用與 UI 同部署的伺服器端 Provider，或接使用者已有的外部 API。啟用某一來源不會自動啟用其他來源。
- **既有相容模式**　LegacyFactoryProvider 保留七類手動開關。既有服務可以逐項移轉，原生使用者不需提供任何 `/factory/*` 路由。

### P0　原生讀取與隔離

- [x] **PROV-01　統一介面與能力來源**　定義依操作取得資料、列出能力及取消請求的介面。沿用 CAP 七種狀態，另記來源、完整性與版本相符程度。System → Capabilities 可解釋每項資料來自何處。
- [x] **PROV-02　原生轉接與前端推導**　封裝元件清單與詳情讀取。從可見成員和巢狀步驟推導 Team 成員關係及 Workflow 反向引用。標示查詢覆蓋範圍，避免將不完整的結果顯示為零。
- [x] **PROV-03　舊擴充相容與逐項切換**　隔離七類舊 API，保留原生替代操作。每組連線逐項選擇補充來源，可撤回至舊來源或原生模式。避免重複查詢和靜默切換。
- [x] **PROV-04　連線、權限與故障隔離**　隔離部署、專案、使用者、憑證版本及快取。外部存取預設關閉，啟用前完成授權、資料最小化與錯誤處理。
- [x] **PROV-05　雙向獨立驗收**　分開建置、啟停、升級及回退 UI 和 AgentOS，核對原生請求、執行、歷史與 Direct／Mock 隔離。此項為 P0 交付門檻。（已完成 UI 獨立建置、`tests/provider-browser.mjs`，以及 `pocs/agno/tests/provider-compose/verify.mjs` 實機 Docker Compose 雙向驗收：I1 純原生 `3.2.1`、I2 啟停 UI 前後獨立 HTTP 執行及 `GET /sessions` 保存、I3 跨 `Agno 3.2.1 ↔ 2.9.0` 雙原生容器與 Factory `Native/Manifest/Legacy` 切換回退、I4 停用故障隔離、I5 雙邊 Manifest 匯出驗證與 375 px。）

### P1　設計資料與外部整合

- [x] **PROV-06　Metadata Manifest**　定義公開 Schema、產生範例和驗證器。先支援手動匯入及移除，再支援受控 URL。由 Factory 自行匯出設計資料，UI 標明部署對應、版本與時效。
- [x] **PROV-07　Work Item Provider**　提供唯讀工單與情境選取。保留手動訊息與預覽，不假定原生執行端接受自訂 context。
- [x] **PROV-08　Langfuse Provider**　由選用伺服器端整合讀取實驗與分數。A/B 比較獨立於原生 Traces、Metrics、Evaluations 及 Runs 比較。
- [x] **PROV-09　移轉與發布指南**　逐項記錄能力差異、必要權限、部署成本與回退步驟。提供僅原生、僅 Manifest、混用舊擴充及伺服器端整合範例。

### P2　其他來源

- [x] **PROV-10　第三方 Provider**　按需求擴充 GitHub、GitLab、Jira 或既有 Metadata Service。Git 只取明確指定的標準 Manifest，工單透過公開 API 轉換。新增來源不得要求修改 AgentOS 或既有畫面。

## Capability-Aware UI Scope

2026-12-13（台灣）｜本輪支援範圍依使用者指定為 Agno 3.2.1。獨立前端 `9c000b7` 完成原生與選用擴充的指定回歸，包含 51 項能力畫面矩陣及真實 Langfuse A/B。[測試證據與限制](agent-ui-verification-evidence.md#2026-12-13-agentos-321-最終驗收)。跨版本、外部 Trace 頁面及既有業務資料關聯不在本次驗收範圍。

2026-12-12（台灣）｜**原生 3.2.1 主流程已通過。** [實作紀錄](agent-ui-implementation-log.md#capability-aware-ui-implementation) · [驗收證據](agent-ui-verification-evidence.md#capability-aware-ui-verification) · [API 契約](agentos-api-contract.md#capability-aware-ui-api)

2026-12-12 的基線為 `d2a22ac`。勾選表示已實作與依目前 3.2.1 範圍驗收，完整證據另見驗收文件。下方 d89af71 為更早基線。

**目標**　同一份 Agent UI 連接不同 AgentOS 時，使用者能直接操作可用功能，並查到其他功能缺少的條件。以 [原生 3.2.1 基線](#native-agentos-scope) 的獨立前端 `d89af71` 為起點。現有七類 Factory 擴充已可逐項選用，本階段要讓原生功能也共用一致的判斷與呈現。維持純前端直連，無須修改 AgentOS、安裝補丁或部署其他服務。Metadata Service、Extension SDK 與 Provider Framework 另案處理。

### P0 第一階段　辨識目前連線的能力

- [x] **CAP-01　統一能力清單（Capability Registry）**　列出 Agents、Teams、Workflows、Sessions、Memory、Knowledge、Traces、Metrics、Evaluations、Approvals、Schedules、Durable Queue 和七類選用擴充。記錄各項對應的操作、資料來源、必要條件、受影響的入口及替代操作。清單讀取、執行、歷史與比較分開判斷。
- [x] **CAP-02　能力探索（Capability Discovery）**　沿用連線檢查的 `/health`、`/info`、`/config`，必要時參考可讀的 `/openapi.json` 與使用者實際觸發的 GET。只查需要的能力，避免連線時掃描全部路由。不可用寫入或模型執行探測。未啟用的擴充不發請求。
- [x] **CAP-03　能力狀態管理（Capability State Management）**　統一以下七種狀態、證據、檢查時間和失效規則。認證失效由連線層處理。擴充是否啟用是使用者的設定，不能當作伺服器不支援的證據。

| 狀態 | 使用者看到的結果 |
| --- | --- |
| Available 可用 | 正常操作。成功的空清單顯示「尚無資料」，保留入口。 |
| Unsupported 確認不支援 | 自動模式隱藏專屬入口。舊連結及診斷頁仍能查明原因。 |
| Not Configured 尚未設定 | 說明缺少的配置，提供設定方向及可用替代操作。 |
| Restricted 權限受限 | 說明存取限制，只停用受影響的操作。 |
| Error 讀取失敗 | 保留原因與局部重試，其他內容繼續顯示。 |
| Unknown 證據不足 | 保留入口，待使用時確認。無法讀取 OpenAPI 或單筆 404 不代表整類功能缺失。 |
| Checking 檢查中 | 顯示載入進度，避免重複請求，不阻塞其他功能。 |

### P0 第二階段　依能力呈現與控制請求

- [x] **CAP-04　動態導覽（Dynamic Navigation）**　同步調整桌面側欄、窄版導覽、分頁及全域搜尋入口。未選用的擴充不參與父入口判定，其餘子功能均確認不支援時才隱藏整個工作區。始終保留連線管理和能力診斷入口。選取失效時將鍵盤焦點移至有效位置。
- [x] **CAP-05　動態工作區（Dynamic Workspace）**　依下表逐區調整卡片、篩選器、操作與提示。隱藏後重新排列版面，避免留白、誤報零值或讓單一來源的錯誤蓋住整頁。
- [x] **CAP-06　請求控制（API Request Guard）**　導覽、預載、重新整理、搜尋、還原檢視及背景輪詢共用判斷。確認不支援或未啟用的功能不送出一般請求。重新檢查只更新必要的唯讀證據，不重送執行。

| 工作區 | 預期行為舉例 |
| --- | --- |
| Overview、Control Plane | Approvals、Schedules 和 Queue 分別控制。其一故障時保留健康狀態、可用卡片與 Connections。 |
| Chat、Agents、Tools | 個別控制 Agent 和 Team 模式、歷史、模型、工具與 Skills。未註冊元件時保留空清單。 |
| Workflows、Runs | 原生圖、手動執行、歷史、詳情與比較各自判斷。缺少核對欄位時只停用比較。 |
| Data、Observe | 分開判斷 Memory、Knowledge、Traces、Metrics、Evaluations 與 Langfuse A/B。保留可用分頁。 |
| System | 保留部署資訊和能力檢視，依設定顯示版本與管理功能。 |

### P0 第三階段　替代操作與連線隔離

- [x] **CAP-07　功能降級（Graceful Degradation）**　缺少擴充定義時顯示原生詳情與流程圖，缺工單時保留手動輸入，缺儲存時保留後端可用的即時對話。書籤、瀏覽器歷史及儲存檢視指向不可用功能時說明原因與可行路徑，不代選其他資源或自動啟動執行。
- [x] **CAP-09　多連線隔離（Multi-Connection Isolation）**　依連線、目標網址及認證版本隔離結果。切換連線、改址、換 Token 或使用者、偵測版本改變及手動重查時，更新受影響的判斷。取消過期請求並忽略遲到回應。Direct 與 Mock 維持隔離。

### P0 第四及第五階段　能力診斷與交付

- [x] **CAP-08　能力檢視（Capability Inspector）**　在 System → Capabilities 顯示目前連線、Agno 版本、各狀態數量、功能名稱、判定來源、最近檢查時間、原因與建議操作。提供 Re-check，讓使用者能查出入口消失的原因。診斷內容不得顯示憑證或私人資料。
- [x] **CAP-10　相容性回歸（Compatibility Testing）**　依[驗收矩陣](agent-ui-verification-evidence.md#2026-12-13-agentos-321-最終驗收)涵蓋最小實例、原生完整元件、SQLite、PostgreSQL、Knowledge、可觀測性、部分及完整擴充、受限帳號和離線。範圍為 3.2.1，模擬故障結果與實機結果分列。

### P1 第六階段　顯示偏好

- [x] **CAP-11　功能顯示偏好（Feature Visibility）**　在 Settings → Feature Visibility 提供預設 Automatic、Show all、Developer mode。後兩者可顯示停用項目及原因，開發者模式另列去識別化的 API 路徑與判定依據。任何模式都不得放寬權限、開啟未授權擴充或繞過請求控制。

**P0 完成條件**　CAP-01～CAP-10 各有前端版本、測試環境、重現步驟、實際畫面及去識別化請求證據。桌面與 375 px 均可操作，包含鍵盤導覽、切換連線與重新檢查。未測、受阻和失敗分開列出。先前 UI-NATIVE 的通過紀錄只供比較，CAP-11 獨立驗收。

## Native AgentOS Scope

2026-12-12（台灣）｜**Agent UI 獨立開源相容性，原生 3.2.1 基線已實作，擴充與比較驗收範圍見下文。** [實作紀錄](agent-ui-implementation-log.md#native-agentos-implementation) · [驗收證據](agent-ui-verification-evidence.md#native-agentos-verification) · [API 契約](agentos-api-contract.md#native-agentos-api)

實作版本為獨立前端 `d89af71`。在 Agno 3.2.1 測過公開及 Bearer 直連，其他版本未測。交付 [README](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/README.md)、[原生相容性矩陣](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/docs/native-agentos.md) 與 [Python 範例](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/examples/native.py)。以下勾選代表實作交付，完整驗收範圍以驗收證據逐項為準。

**目標**　使用者只需取得 Agent UI 原始碼並連接自己的 AgentOS，就能使用該伺服器提供的原生功能。無須下載 Lab、安裝補丁或提供 `/factory/*`。先以未擴充的 Agno 3.2.1 建立可重現基線，其他版本按實測結果列出，不能以單一版本代表全部版本。

### P0 原生使用流程

- [x] **UI-NATIVE.01　建立獨立基線**　從乾淨的前端 checkout 安裝、啟動及正式建置。準備只有原生 API 的真實 AgentOS，包含可識別的 Agent、Team、Workflow 與可驗證的測試資料。記錄最低設定、認證方式、CORS、模型及儲存需求，區分必要條件與個別功能選項。
- [x] **UI-NATIVE.02　修正目錄與跨頁選取**　先重現直連後目錄顯示 0 筆、Workflow ID 被當成 Agent ID 的問題。確認清單載入、錯誤及成功空集合能分辨。切換頁面、元件類型、連線或瀏覽器歷史時，只保留目標範圍有效的選取，保護有效深連結。
- [x] **UI-NATIVE.03　原生資料優先與能力判斷**　逐項判斷目前連線可用的能力。原生清單、詳情、工作流程圖及手動執行不等待擴充服務。純原生環境預設不主動掃描 `/factory/*`。保留可明確啟用擴充的途徑，支援僅有部分端點的伺服器。

### P1 功能呈現與開源交付

- [x] **UI-NATIVE.04　調整選用功能**　依[契約對照表](agentos-api-contract.md#native-agentos-api)處理舊補丁三個詳情端點及其餘擴充。確認未支援時隱藏專用入口，直接開啟舊連結時說明限制。權限不足或暫時失敗要保留原因，不能冒充未支援或無資料。
- [x] **UI-NATIVE.05　建立回歸測試**　自動化原生、部分擴充、完整擴充及跨連線切換案例。依[驗收清單](agent-ui-verification-evidence.md#2026-12-13-agentos-321-最終驗收)驗證各工作區，涵蓋實際對話、執行、歷史紀錄、失敗處理與窄版操作。
- [x] **UI-NATIVE.06　公開相容性說明**　在獨立前端 README 和相關文件提供最小啟動流程、版本與功能矩陣、所需權限、替代操作及常見錯誤。使用通用資料及截圖，保留 Agno 上游來源和 MIT 授權，避免要求安裝特定實驗專案。

**完成條件**　每項都要有對應版本、驗收結果與證據。原生基線必須獨立通過，擴充環境成功或 Mock 測試均不能取代。未驗證功能明列限制。

## CP Mock Scope

2026-12-12（台灣）｜**離線示範與直連隔離已交付至 `agent-ui-delivery`，本機前端驗收通過。** [HTML 對照](agent-ui-control-plane-prototype.html#control) · [實作紀錄](agent-ui-implementation-log.md#cp-mock-implementation) · [驗收證據](agent-ui-verification-evidence.md#cp-mock-verification) · [API 契約](agentos-api-contract.md#cp-mock-api)

使用者只需看頁首就知道訊息會送到哪裡。日常開發與正式版都直連，只有開發者主動啟動離線示範才使用合成資料。HTML 的兩側皆為示意，「並排對照／正式版／Mock 版」與同步預覽只存在於設計稿。

- [x] **CP-MOCK.01　分開啟動**　保留 `pnpm dev` 與 `pnpm build` → `pnpm start` 的直連方式（預設 3000）。新增開發專用的 `pnpm dev:mock`，限本機獨立副本（3198）。正式版沒有模擬開關，連線失敗就顯示失敗。無須另設測試環境、AgentOS、代理或資料庫。
- [x] **CP-MOCK.02　辨認來源**　依[來源詳情](screenshots/agent-ui-source-comparison.jpg)，一般頁首顯示 Direct 與實際狀態，可查看目標和上次檢查。模擬頁常駐橘色 `MOCK DEVELOPMENT MODE` 與 `Simulated`，明示不會送到 AgentOS 或模型。切頁、換連線、窄螢幕仍能辨認。
- [x] **CP-MOCK.03　離線試用**　對照[首次啟動](agent-ui-control-plane-prototype.html#first)與 [Chat](agent-ui-control-plane-prototype.html#chat)。直連空清單引導新增或匯入。Mock 預載五筆範例，可用 `Reset examples` 還原，用 `Test scenarios` 切換正常、缺憑證、401、403 或離線。只用合成身分，不收真 Token。示範回覆標示 `SIMULATED` 並結束等待。
- [x] **CP-MOCK.04　防止誤入**　交付前先跑 Mock，再從同一份前端建置並啟動正式版，確認沒有攔截器、範例或失敗後的模擬回覆。把兩種啟動方式與辨識提示各寫入 POC、Agent UI README。任一隔離檢查失敗即不交付。

[桌機示範](screenshots/cp-mock-1440.jpg) · [375 px 示範](screenshots/cp-mock-375.jpg) · [模擬 Chat](screenshots/cp-mock-chat-375.jpg) · [正式建置與失敗測試](agent-ui-verification-evidence.md#cp-mock-verification)。本次使用本機建置與隔離瀏覽器，未呼叫實機 AgentOS 或模型，未更新 Docker 映像。

## CP Frontend Scope

2026-12-12（台灣）｜**三項唯讀功能已在 `agent-ui-delivery` 完成，九項均通過隔離前端驗收。** 見[離線原型](agent-ui-control-plane-prototype.html#control)的「功能規劃 · 3 項」及同號的[實作紀錄](agent-ui-implementation-log.md#cp-frontend-implementation) · [驗收案例](agent-ui-verification-evidence.md#cp-frontend-verification) · [API 契約](agentos-api-contract.md#cp-frontend-api)。

值班人員先找出 Software Delivery 失敗的 Run 052，再與成功的 048 比較，最後核對 UAT 與 PROD 的設定。編號依這條查證路徑排列，兩筆 Run 都是示例。沿用已交付的 [CP-00](#cp-00-scope)，不變更[原有分期](agent-ui-control-plane-plan.md#分階段交付與驗收)。僅使用既有 AgentOS 唯讀介面與瀏覽器，無新增 API、服務、資料庫或管理寫入。

### Operations Center

- [x] **CP-OPS.01　營運來源與範圍**　在 Control Plane → Operations 既有待審、佇列及排程上方加入「需要處理」。整合選定 DB 的近期失敗／暫停執行與部署可見的管理資料。各來源顯示範圍、更新時間、缺值與獨立重試。
- [x] **CP-OPS.02　分流與排序**　依事件類型篩選，按嚴重度或等待時間排序。展開可見判斷依據。分開呈現執行失敗、待審、排隊、排程失敗與來源讀取失敗。暫停不代表待審，各類筆數不相加為事故數。
- [x] **CP-OPS.03　追查與返回**　待審或失敗事件可回查精確 Run 與相關 Trace。多 DB 有歧義先選擇，證據不足則顯示原因。同一範圍返回清單保留篩選、排序、頁次、位置與焦點。

### Run Compare

- [x] **CP-RUN.01　選擇基準**　從 Runs → Run details → Compare runs 把目前執行設為 B，手選同一連線、DB、元件類型與 ID 的另一筆 A。首條路徑用同一 Workflow 的兩筆執行，可跨 Session。標明兩側身分，允許更換基準及退出回到原 Run。
- [x] **CP-RUN.02　結果與差額**　並列狀態、耗時、Token 用量和 B − A。逐項標明缺值或單位不明。提供工具呼叫、錯誤與可公開輸入輸出的對照，不重新執行模型或工具。
- [x] **CP-RUN.03　步驟與 Trace**　比較巢狀步驟的結果與耗時，分列僅一側存在及無法配對的項目。兩側各自連回原 Run 和相符的 Trace，無資料時保留另一側可讀內容。

### Configuration Diff

- [x] **CP-DIFF.01　手動擷取快照**　在 Control Plane 增設 Configuration Diff 分頁。先明確保留 A，再依既有流程切換連線擷取 B。標明來源、環境、擷取時間及涵蓋範圍。只保留兩份當頁記憶體內的允許欄位，可逐份清除。
- [x] **CP-DIFF.02　設定比較**　以元件類型與 ID 對齊 Agent、Team、Workflow。比較模型、工具、成員與步驟關聯，區分相同、不同、單側可見和無法確認。顯示資料缺口，不把權限差異當作刪除。
- [x] **CP-DIFF.03　影響範圍**　從差異工具反查各側有證據的 Agent、Team 與 Workflow，顯示引用路徑與未涵蓋範圍。缺乏歷史版本證據時，只呈現當前設定差異，不推定歷史 Run 的失敗原因。

**驗收範圍**　ChatGPT 內建瀏覽器已跑完桌機和 375 px 的 052 → 048 → UAT／PROD 路徑。三項功能使用現有 GET。未連接實機或更動部署，實際 125% 縮放未驗。

## Global Search and Saved Views Scope

2026-12-12（台灣）｜**六項前端功能已完成並通過隔離驗收。** 在[原型](agent-ui-control-plane-prototype.html#control)展開「Global Search & Saved Views」。同號對照見[實作紀錄](agent-ui-implementation-log.md#global-search-and-saved-views-implementation) · [驗收案例](agent-ui-verification-evidence.md#global-search-and-saved-views-verification) · [API 契約](agentos-api-contract.md#global-search-and-saved-views-api)。

值班人員可把常用的失敗篩選存成「驗證失敗」，下次由任一工作區找回。搜尋只涵蓋目前連線可見且已載入的資料，檢視保存在這個瀏覽器。沿用既有 AgentOS 讀取能力，不新增搜尋服務、後端 API 或跨裝置同步。

### Global Search

- [x] **CP-SEARCH.01　全站搜尋入口**　共用頁首提供 Search 與窄版圖示，支援 Ctrl + K／⌘ K。空白時提供工作區、已釘選檢視和本次連線最近造訪的入口。鍵盤可移動、開啟、取消並還原焦點，不干擾表單、中文輸入或對話框。
- [x] **CP-SEARCH.02　可見範圍內搜尋**　依名稱或 ID 分組搜尋 Agent、Team、Workflow、Tool、Skill、Model、已載入的 Session／Run／Trace 識別及本機檢視。顯示來源、適用的 DB 與識別資訊以區分同名結果。區分未載入、受限和目前範圍無相符結果。
- [x] **CP-SEARCH.03　精確定位**　選擇結果後進入原工作區。貼上 Run ID 或 Trace ID 可選擇精確查詢，識別不完整時先補選範圍。找不到時保留原因，不改開最新紀錄。沿用原有草稿與串流離開提示，不從搜尋執行管理動作。

### Saved Views

- [x] **CP-VIEW.01　命名儲存**　從 Runs、Observe → Traces／Metrics 選取 Save view，預覽名稱、連線、DB、會保存和會排除的條件。區分固定日期與相對時間。Runs 的狀態與日期篩選只適用於選定的 Session。
- [x] **CP-VIEW.02　本機管理**　My views 支援釘選、取消釘選、改名、更新條件與確認刪除。重名不覆蓋。重新整理後保留非機密偏好，裝置儲存不可用時提示僅本頁有效。搜尋和清單使用同一份檢視。
- [x] **CP-VIEW.03　重新套用與分享**　核對目前連線、DB 及元件後，從第一頁重新查詢最新資料。失效條件提示修正，不自動改用其他環境。只為可安全重建的條件提供查詢連結，開啟連結不匯入本機檢視。

**驗收範圍**　已在桌機與 375 px 走完儲存 → 釘選 → 跨工作區搜尋 → 重新套用 → 返回。合成與實機範圍分列於驗收證據。另見[問題及複驗紀錄](agent-ui-regression-log.md)。

## CP-00 Scope

2026-12-12（台灣）｜**多組 AgentOS 連線管理**。本節是 CP-00 的交付清單。[產品規劃](agent-ui-control-plane-plan.md#cp-00-多組連線管理)說明分期，[第一版 HTML](agent-ui-control-plane-prototype.html)與[桌面截圖](screenshots/agent-ui-control-plane-prototype.png)示範互動。正式外觀沿用目前 Agent UI。下方 F01～F17、UX-00～09 與較早的 Token 紀錄保留原驗收範圍。

**本期只交付前端。** 使用現有前端技術，在一個瀏覽器分頁管理多組 AgentOS，無需 UI 後端、代理、資料庫或常駐程序。原型與前端測試使用合成資料，離線時仍可管理連線。正式 UI 只向使用者指定、瀏覽器可達的既有 AgentOS 直連。未配置、不可達或不允許跨來源時，仍能管理本機清單，畫面顯示限制。實機抽查獨立記錄，不阻擋本期結案。

**2026-12-12 交付結果**　CP-00.01～.11 已通過[前端合成驗收](agent-ui-verification-evidence.md#cp-00-verification)，[實作版本與範圍](agent-ui-implementation-log.md#cp-00-implementation)及[契約](agentos-api-contract.md#cp-00-api)已同步。查看[實際連線清單](screenshots/control-connections.jpg)及[唯讀營運頁](screenshots/control-operations.jpg)。新增[匯入預覽](screenshots/control-import.jpg)與[手機加密匯出](screenshots/control-export-mobile.jpg)。本次僅交付前端 checkout，既有 Docker 映像仍是先前版本。

### AI 接手順序

1. 從下方第一個未完成的編號開始，先查[實作紀錄](agent-ui-implementation-log.md#cp-00-implementation)同號項。如果程式已完成，只補缺少的契約或驗收證據。遇到阻塞記下原因，繼續不受影響的項目。
2. 涉及保存、請求或切換時，先核對[API 契約](agentos-api-contract.md#cp-00-api)列出的適用編號。畫面採原型的操作語意，網路、授權與錯誤以契約和實測為準。發現矛盾時記錄差異與影響，未確認的能力維持未勾。
3. 實作後在[驗收證據](agent-ui-verification-evidence.md#cp-00-verification)執行同號案例，登記版本、環境與結果。**只有同號實作、適用契約與驗收都有證據，才勾本頁該項。** 修改影響既有證據時重開受影響項，保留舊紀錄。只有 .09 通過才能宣告 CP-00 已交付。

### 功能與完成條件

- [x] **原型基準**　已交付離線 HTML 與示意圖。五筆範例、`Use demo token`、`Reset demo`、預設登入、模擬回應與簡化工作區均限原型。正式版開啟真實工作區，無設定時顯示新增入口。
- [x] **CP-00.01 連線資料與憑證**　可管理多組具名連線，任一時刻最多一組作用中。每組有獨立 ID、環境、目標及當頁 Token。同址不同身分仍分開。重整或另開分頁只恢復非機密設定，補輸入要用的那一組即可。
- [x] **CP-00.02 瀏覽器直連**　輸入每台 AgentOS 的基底網址，送出前顯示實際目標。直連保留主機、埠號與路徑，更改目標先解除舊憑證。不自動轉送本機代理，不要求使用者另設伺服器。
- [x] **CP-00.03 Connection checks**　只測指定草稿或清單項目。分列 Health、Runtime、Configuration 的檢查結果、時間及重試。`Connected` 限作用中且已驗證可讀，`Available` 指其他連線上次可讀。可達、尚未測試、需 Token、權限不足與無法連線各自可辨，不背景輪詢全部環境。
- [x] **CP-00.04 Connections**　清單有名稱／網址、環境、上次狀態、Token 狀態、檢查時間、操作。可按名稱或 URL 搜尋、篩選環境、清除篩選。空清單引導新增。點名稱只改下方檢查對象。更多選單可編輯、重測、更換或清除 Token、移除。清除全部 Token 保留設定。移除作用中項目後不自動選下一台。
  - [x] **新增與編輯面板**　`Add AgentOS` 提供名稱（可由主機預填）、LOCAL／DEV／UAT／PROD、基底 URL、遮罩 Token。支援 `Test connection`、`Cancel`、`Save`、`Save & switch` 與使用中項目的 `Save changes`。空 Token 可存待補設定。編輯原目標時留白保留原值，明確清除才移除。取消草稿不改已存項目。
- [x] **CP-00.05 切換與隔離**　任何工作區均可 A → B → A，原分頁內無須重貼有效 Token。切換保留工作區，重設舊 DB、Session、Run、Trace、附件、游標與詳情。正式環境、未送草稿及執行中串流要顯示目標與影響，取消則保留原狀。確認離開只中斷本機收聽。測試失敗不改作用中連線。
- [x] **CP-00.06 導覽與快速切換**　保留九個工作區、Overview 預設與舊書籤。在 Observe & Operate 的 System 後新增 Control Plane，含 Connections 與 Operations。頁首選擇器顯示當前名稱與環境，展開顯示網址、狀態、Add AgentOS、Manage connections。側欄 AgentOS／Auth Token 與頁首操作同一組連線。
- [x] **CP-00.07 Operations 唯讀摘要**　只呈現作用中部署與現有來源可證實的待審、排隊、排程履歷。沿用 Overview、System 與 Runs 詳情，有完整身分才開啟指定 Run 及其 Trace。未連線時提供選擇或補 Token 入口。各來源可獨立失敗。
- [x] **CP-00.08 版面、鍵盤與回歸**　沿用英文標籤、深色側欄、淺色工作區、窄版圖示列。清單窄版改單欄，編輯面板全寬。鍵盤可完成主要操作。原九個工作區在換環境後仍能安全使用。
- [x] **CP-00.09 純前端交付**　以隔離的瀏覽器測試完成 .01～.08，核對前端版本、變更清單、檢查命令、畫面與證據連結。在沒有 AgentOS、代理或 Docker 的環境仍能執行清單管理與模擬驗收。明列哪些只經模擬，不能宣稱已實機連線或部署。

- [x] **CP-00.10　匯入與匯出連線**　在 Connections 提供 Import 和 Export，空清單也可匯入。預設匯出所有已存連線的非機密 JSON。使用者可明確選擇用密碼加密整份備份，帶走當頁已輸入的 Token。還原時先在本機預覽名稱、環境、實際目標及各筆處理方式，確認後才合併。支援重整後一次補回多筆憑證。保留現有設定、有效憑證、同址不同身分及作用中環境。無自動連線、切換或覆寫。格式與合併規則依[契約](agentos-api-contract.md#cp-00-api)。[離線原型](agent-ui-control-plane-prototype.html)提供不含 Token 的 JSON 往返。
- [x] **CP-00.11　啟動相容性**　重現並處理瀏覽器擴充功能在 hydration 前加入的 `body[data-feedly-mini="yes"]`。不得停用其他 hydration 或 Next.js 錯誤提示。

**留待後續**　完整靜態匯出、部署方式調整、伺服器代管憑證、組織權限、跨環境彙整與管理寫入均不列入本期。詳見[後續分期](agent-ui-control-plane-plan.md#分階段交付與驗收)。本頁 CP-00 範圍優先於該提案較早的部署規劃。產品參考見[比較研究](agent-ui-control-plane-research.md)。

## F01～F17 與 UX 既有基準

規劃與契約基準更新日期為 2026-12-09（台灣時間）。本文件以 `pocs/agno` 的 Agno **3.2.1** Docker 部署為基準。目標是讓使用者在 Agent UI 找到已部署元件、理解設定，並從元件追到實際執行與證據。

`[x]` 表示該條設計已定案、工作已完成或驗收已有證據，依條目所寫的範圍判定。`[ ]` 表示該條仍有實作或驗收待辦。F01～F17 與各階段的主項在整項交付後打勾，已完成的部分列在下方子項。升級前的驗收保留版本標記，3.2.1 的覆驗範圍以[新版驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)為準。

## Agent UI UX 改版計畫

2026-12-08｜[互動式 HTML 設計稿](agent-ui-ux-prototype.html)定義共同視覺方向，原示範 Workflows、Runs 與 Observe → Evaluations，並於 **2026-12-10** 擴充定案 **Observe → Traces（F11）與 Metrics（F12）** 互動原型（參考 Langfuse 工作台與 Langflow 流程畫布，採單層資訊、克制不重複之設計）。以下將同一套版面與操作延伸至目前九個工作區，涵蓋 F01～F17。HTML 用於審閱互動，正式畫面使用部署的元件、定義與實際回應，**不得將原型的「範例情境」選單或合成資料帶入正式版**。計畫中的未勾選項是待實作／待驗收工作，原本的功能完成度與歷史驗收另見下方清單。

### 2026-12-10 Observe Metrics 與 Traces UX 精進規格

> 狀態：新版 Traces 與 Metrics 工作台已實作。隔離桌面／窄版及正式成功空狀態已有證據，正式正向資料與實際瀏覽器縮放仍待驗收。

2026-12-11 續作：桌面固定頁框、精確 Trace、Metrics 的零值／缺值／0% 成功率、獨立重試及主要競態已有隔離驗收。375 px 的九個工作區已量測文件與內容寬度。截圖已放入 Agent UI README。最新結果見[實作紀錄](agent-ui-implementation-log.md#2026-12-11observe-桌面覆驗與窄版續作)與[驗收證據](agent-ui-verification-evidence.md#2026-12-11observe-工作台與窄版驗收)。

本節依 2026-12-10 更新之 [HTML 原型](agent-ui-ux-prototype.html) 定義 Observe → **Traces（F11）** 與 **Metrics（F12）** 的實作及驗收規格。實作時遵守以下結構與防呆邊界，避免過度設計、資訊重複或誤造欄位。

- [x] **UX-08A 共用 Observe 頁框與反過度設計原則。**
  - `Traces`、`Metrics`、`Evaluations` 維持既有固定頁首、`db_id` 資料庫選取器與主分頁列（`ObserveTabs`），三個分頁內容起點與寬度完全一致（zero layout shift）。
  - 保留既有所有 URL query keys（`observability_view`、`db_id`、`trace_*`、`metrics_*`、`eval_*`、`experiment_*`），不得破壞舊書籤或改名。
  - **禁止把原型的「範例情境」下拉選單、合成資料或假 Langfuse 網址寫進正式 UI**；也禁止引入額外重型圖表套件（沿用純 CSS／輕量 inline SVG，避免膨脹 bundle 或破壞 static generation）。
  - 保留既有 15 秒唯讀逾時與請求取消／競態隔離（切換 DB、分頁、日期或 Trace 時撤下不相符詳情，遲到回應不得覆寫目前選取）。

- [x] **UX-08B Traces（F11）Langfuse 風格雙模式工作台。**
  - **篩選列與單行摘要條**：上方一列提供狀態切換（`全部`／`OK`／`ERROR`／`UNSET`）、精確 `run_id`、精確 `session_id`、關鍵字／Trace ID 搜尋與清除；下方以單行摘要條取代多張大型 KPI 卡，同列顯示原生 Trace 總數、錯誤筆數、`/trace_session_stats` 涵蓋 Session 數（獨立錯誤／Retry）與目前啟用的 filter chips（可單獨點 `×` 移除），並明確標註「原生 `GET /traces` 與外部 Langfuse OTel 分開標示」。
  - **避免三欄擠壓的雙模式版面**：
    - **預設檢視（清單 + 詳情兩欄）**：左側固定寬度原生 Trace 清單（約 `300 px`，保留分頁控制與長標題省略，不可截斷右側狀態 badge 與耗時）；右側依序呈現「Trace 頁首 → Span 瀑布圖／階層樹 → 下方 Span 詳情（Input／Output 雙欄並排）」。
    - **專注檢視（`Focus Trace` 切換按鈕）**：收合左側清單，右側切換為 Langfuse 經典左右雙欄（左：Span 瀑布圖／階層樹；右：Span 詳情面板，Input／Output 改為單欄上下排列）。
  - **根因快速定位與葉節點耗時分布**：
    - 當 Trace 含失敗 Span（`status === 'ERROR'` 或有 `error`）時，在詳情頁首顯示醒目錯誤提示與一鍵 **`定位錯誤 Span →`** 按鈕，點擊直接選取最深層失敗節點。
    - 葉節點耗時分布條僅加總**沒有子 Span 的葉節點**（`!span.spans?.length`）依類型（`Model`／`Tool`／`Agent` 等）統計，**禁止把父層與子層耗時重複加總**；缺少有效時間戳時隱藏該分布條。
  - **Span 瀑布圖（Waterfall）與階層樹（Tree）**：
    - 提供 `瀑布圖 Waterfall` 與 `階層樹 Tree` 切換、`只看錯誤` 篩選、父節點展開／收合（`▾`／`▸`）與 **`↑`／`↓` 鍵盤切換 Span**（焦點位於輸入框時不攔截）。
    - 瀑布圖以 ISO `start_time`／`end_time` 換算相對起點與寬度；若 API 回傳缺少可解析時間戳或總耗時 `<= 0`，優雅降級顯示文字耗時／階層樹，不得出現 `NaN%` 或版面破圖。
  - **Span 詳情三分頁**：`輸入 / 輸出`（有錯誤時**錯誤區塊必須排在 Input／Output 之前**；欄位缺席或 null 明確顯示 `Not returned`，提供複製按鈕）、`Metadata`（Span ID／Type／step_type、Run／Session／Component 身分與 `metadata`／`extra_data` 鍵值）、`Raw JSON`（所選 Span 與可展開之完整 Trace JSON disclosure）。
  - **精確關聯與防猜配規則（F11 必驗）**：
    - 僅帶 `session_id`（無 `run_id`）且回傳多筆 Trace 且無明確 `trace_id` 時，顯示提示橫幅「此 Session 的相關 Traces，不自動推測對應 Run」，**不自動開啟第一筆**，由使用者手動選取。
    - 帶精確 `run_id` 查詢回傳 0 筆時，明示查無此 Run 的原生 Trace（HTTP 200／0 筆），**不得改撈其他 Session 或最新紀錄**。
    - `關聯 Run` 連結只在回應具備可驗證的 `run_id`、`session_id` 與元件身分時顯示，否則標示 `未關聯 Run`。
    - 外部 Langfuse 連結僅於已設定宿主機 Langfuse 網址且有 `trace_id` 時呈現，保留相同 `trace_id`。

- [x] **UX-08C Metrics（F12）單層資訊儀表板與獨立營運端點重試。**
  - **精簡條件列**：單列整合快速範圍（7 天／3 天／單日）、UTC 起訖日選擇（含起訖日 `>= starting_date` 且 `<= ending_date`）、選填資料表輸入（`table`，留空用預設）與載入按鈕，並常駐明確標示 **`成本：API 未提供（不估算）`**。
  - **4 張核心 KPI 卡（禁止重複堆疊第二組營運大卡）**：
    1. `總執行量 Runs`（含前期增減 `%`、Agent／Team／Workflow 比例微條與分類計數）。
    2. `成功率 / 推算失敗率`（僅當 `total_runs > 0` 且 `success_rate` 為 `0–100` 有限數值時以 `100 - success_rate` 顯示失敗率；`total_runs === 0` 時成功率與失敗率皆顯示 `N/A`，並註明「無執行，無分母」）。
    3. `Sessions 總數`（含前期比較與跨元件說明）。
    4. `Token 用量`（所有日列皆有有限 `total_tokens` 時顯示總計與 Input／Output 比例；若總和為 `0` 必須明確顯示 `0` 並註記非缺值；只要任一日缺 `total_tokens`，必須顯示 **`Incomplete`** 並附頂部警示，**嚴禁呈現部分加總**）。
  - **互動每日趨勢圖 + 模型占比**：
    - 左側主圖支援切換 `執行量`（Agent／Team／Workflow 堆疊長條）、`Tokens`（Input／Output 堆疊，缺欄日期以虛線標記「缺值」）、`延遲趨勢`（P50／P95 inline SVG 折線，零執行日略過連線）。點擊任一日長條或明細列可同步更新圖表下方的當日摘要條（含跳至 Traces 入口）。
    - 右側呈現 `GET /os/metrics/models` 甜甜圈圖與模型排名（`model_id`、`model_provider`、`runs_count`、`runs_share`）；0 runs 時顯示無分母空狀態。
  - **延遲分布／TTFT + 精簡 6 端點狀態清單（取代 6 張重複大卡）**：
    - 左下呈現 `GET /os/metrics/latency` 的 `Avg`／`Median (P50)`／`P95`／`Max` 統一尺度橫條與 `Avg TTFT`／`P95 TTFT`／`Avg Model Call` 摘要卡，並帶獨立 `重試` 按鈕。
    - 右下以精簡列表集中列出 6 個 `/os/metrics/{runs|sessions|tokens|models|latency|users}` 端點的 HTTP 狀態、白名單摘要與**各自獨立的 `重試` 按鈕**（單一點擊只重查該端點，不可觸發整頁重載）。`/os/metrics/users` 的 HTTP 503（未配置 `user_directory`）以不阻斷的警告列呈現；即便未來啟用也不顯示個別使用者明細。
  - **可展開逐日明細表**：頁面底部以 `<details>` 呈現 `GET /metrics` 逐日資料（日期、Agent／Team／Workflow、Runs、Sessions、Input／Output／Total Tokens 與完整性標記），預設收合以保持首屏清爽；點日期可同步圖表選取日。

- [ ] **UX-08D 響應式 375 px 與鍵盤無障礙防呆。**
  - 所有窄版單欄 CSS Grid 必須使用 `minmax(0, 1fr)`（禁止裸用 `1fr`），避免表格或瀑布圖捲動區撐寬整頁；375 px 下 `document.documentElement.scrollWidth` 必須維持 `375`。
  - 所有卡片、清單列與 flex 容器具備 `min-width: 0`，長名稱／Trace ID 採截斷或容器內換行。
  - 保留可見焦點、Tab／Enter／Escape、Traces 瀑布圖 `↑`／`↓` 導覽，以及 125% 瀏覽器縮放檢查。

### 2026-12-10 其餘桌機工作區

- [x] **UX-00 桌機導覽與共用頁框。** 九個目的地以 URL 決定目前頁面，共用導覽選取、麵包屑、連線狀態與可見焦點。1030 px 桌面驗收的頁面寬度與 viewport 一致，表格保留自己的捲動範圍。
- [x] **UX-01 總覽。** 先顯示部署及活動資料庫，再提供各元件目錄、近期 Session 對應的精確 Run、真實待審與 Queue 統計。各來源有載入與重試，DB 切換與返回可還原範圍。
- [x] **UX-02／UX-04 Chat、Agents／Teams。** 固定 Chat 輸入區及執行控制，保存對話可查看附件、工具及 Run 連結。元件清單可搜尋，詳情先呈現角色、模型、成員、可用能力、Workflow 及 Chat／Runs 入口。從成員可返回原 Team。
- [x] **UX-06／UX-07 Tools 與 Data。** Tools、Skills、Models 共用搜尋、列表與詳情。Knowledge、Memory、Learnings、File System 統一範圍選擇和詳情，驗證檢索、換範圍清除預覽、未配置及空清單。
- [x] **UX-09 System。** 部署、整合與管理資料分區，Approvals 與 Schedules 可查實際記錄，排程歷史按需載入，Queue 統計和工作清單各自重試。各來源 HTTP 狀態與已檢查時間可辨識。
- [x] **桌機畫面證據。** 各工作區新圖已放入 Agent UI README。完整瀏覽器步驟與隔離／實際資料範圍見[驗收證據](agent-ui-verification-evidence.md#2026-12-10-其餘桌機工作區)。

### 2026-12-10 Workflow、Runs 與 Observe 畫面交付

- [x] **Workflow 畫布、清單、時間軸與節點詳情。** 固定高度畫布，支援縮放、Fit、拖曳、圖中縮圖、定位選取節點與全寬模式。Graph、Step list 和 timeline 共用節點選取；右側詳情讀取實際證據及各次嘗試。已驗同名歧義、ID 重試、唯一名稱推定與保存版本不符的情境。
- [x] **Workflow Launcher 與 Runs 詳情。** Launcher 顯示精確請求預覽與可展開的執行設定。Runs 以篩選、Session、歷史表格、Run inspector 為主，保留工作項目、時間、狀態及原始證據。隔離環境已驗精確往返、未索引 Session、Team storage compaction、Pause／Continue、取消、重新載入及背景重連。
- [x] **Observe 桌面及窄版。** 三個主分頁的頁首、分頁列、內容起點和寬度固定。Evaluations 的來源列位於內容區；原生評測及 A/B 依設計稿呈現輸入、預期與實際結果。375 px 上已檢查 Workflow、Runs、Observe 及窄版導覽焦點。九張 ChatGPT 內建瀏覽器截圖已附於 Agent UI README。實測數值與資料範圍見[驗收證據](agent-ui-verification-evidence.md#2026-12-10-workflowruns-與-observe)。

### 2026-12-09 桌面版共用頁框與 Workflow／Runs 最終續驗

- [x] 實作設計稿的深色左側導覽、九個工作區入口、目前目的地選取樣式、淺色內容底色、`Agno Factory / 工作區` 麵包屑，以及依 AgentOS endpoint／token 顯示的連線狀態。主題色、標題比例、卡片表面和可見焦點一併套用到現有功能頁；既有 API 和 query 導覽不變。
- [x] 側欄依設計計畫分組：Overview 獨立；Workspaces 包含 Chat／Workflows／Runs；Components & Data 包含 Agents／Tools／Data；Observe & Operate 包含 Observe／System。九個原有 `view` 路由、選取樣式、收合圖示導覽及子頁 query 保留。
- [x] Sessions 記錄、選取列、hover、刪除控制及空狀態已改為深藍灰表面和高對比文字，避免深色導覽下白底淡字。此項已包含於最終 production image。
- [x] 後續桌面視覺調整完成：selected Sidebar hover 修正；Overview、Chat、Workflow、Agents、Tools、Data、Observe、System 及 Mode／Agent selector 的選取、健康狀態、訊息與版面對齊原型。Runs 經檢視未發現明確缺口；API 和功能邏輯未更動。
- [x] 最新 Docker production build 通過 patch apply check、Next.js 編譯、lint/type 檢查與靜態頁面生成；image `sha256:448123fbfc3f3ff213d8bbf4bb5db1bbe8ebb8c01585caf596c8c7a0895fc87c` 已部署、容器 running，UI HTTP 200。ChatGPT in-app browser 檢視分組導覽、MODE／Agent selectors 及 Sessions；使用者重新輸入 token 後 AgentOS 顯示 connected，Sessions 記錄可讀。
- [x] Workflows 已依 [HTML 設計稿](agent-ui-ux-prototype.html)實作 Workflow／DB／Session／Run 選取、跨 Agent／Team／Workflow storage session 合併去重、實際 storage type 標示、tree／zoomable graph、true／false 分支與 parallel 群組狀態、巢狀結果時間軸和節點證據。圖形分支會合點及 parallel 子節點已調整為不重疊；`db_id`、`session_id`、`run_id` 與 `factory_kind`／`factory_id` deep link 保留選取，無效 Workflow ID 會明示。
- [x] Workflow 結果以 step ID 優先映射，對同一定義節點彙整 retry attempts；缺少明確 success／failure 時標示 `Recorded`。時間軸呈現實際 event time／duration；parallel 結果依回傳時間排序，無時間結果保留來源順序。每筆結果（包含 unmapped／ambiguous）可展開 raw JSON。
- [x] Runs 保留 Workflow 精確 session／run 選取和 `View workflow path` 回連；detail 呈現巢狀 outcomes、input／output、run-level error、events、executor runs、session state、token metrics 及完整 response disclosures（只顯示 API 有回傳的欄位）。錯誤 Run 的錯誤內容在 input／output 前清楚顯示；未回傳的 input／output 明確標示。
- [x] ChatGPT in-app browser 隔離 fixture 驗收涵蓋 Software Delivery 形狀的 7-step 流程、true／false 分支、三個 parallel children、Agent／Team／Workflow 三種 session storage、第二筆 Workflow 的精確 deep link、completed run 的 8 筆結果（6 completed／2 recorded）、排序／未知時間／unmapped raw evidence，以及含頂層錯誤和 unmatched failed step 的 ERROR run。Workflow ↔ Runs 返回、重載與 Browser Back／Forward 均保留指定 workflow／session／run；fixture 未呼叫模型或寫入正式 AgentOS。
- [x] Workflow／Runs 與共用唯讀讀取 API 加上 15 秒請求期限：回應逾時會成為可重試錯誤，元件清理造成的取消仍保留取消語意。修改後 Docker production build 的 Next.js compile、lint／TypeScript validation 與 static generation 通過；最新 image `sha256:6589d68912ce2475f362f1da85aa889f4569cb3b9e99f9fc65c2fd65e175350f` 已部署，production port 3000 回 HTTP 200。pinned-base patch apply check 通過。
- [x] 瀏覽器目前開啟的 `localhost:3002` 是合成資料 fixture，Workflow／Run ID 使用 `fixture-` 前綴；它驗證 UI 呈現但不連正式 AgentOS。正式 UI 為 `localhost:3000`，兩個頁面的資料來源不可互相當作連線證據。
- [ ] Workflow／Runs 截圖已從 ChatGPT in-app browser 擷取及目視檢查（含 final graph、fixture error detail、production Workflow／Runs 卡住狀態），但瀏覽器只回傳工具畫面，沒有 repo 圖檔交付介面；其安全政策禁止替代匯出。README 已記錄限制，待有支援的 file-delivery 路徑再嵌入圖檔。
- [ ] 正式 AgentOS container 顯示 running、restart count 0，但 Docker inspect 沒有 healthcheck 狀態；從 AgentOS 容器內以 loopback 呼叫自己的 `/health`（8 秒）、主機呼叫 `/health`（12 秒）、授權 `/workflows`（18 秒）及 Agent UI container 呼叫 `/health`（20 秒）均逾時。先前初始化的 `localhost:3000` 分頁曾顯示 connected 並列出 Workflow 名稱，但 definition／Runs 資料一直載入；新分頁重新初始化後 disconnected。部署新 image 後重整的 production tab 顯示 `NO TOKEN SET`／disconnected。連線 badge 是分頁狀態，不代表 API 請求成功；`localhost:3002` fixture 的正常畫面也不代表正式服務已連線，因此 live Workflow／Runs 尚未驗收。
- [ ] UX-00 及統一讀取／詳情仍未完成：其他子頁頁首與詳情位置需逐頁對齊，並回歸舊書籤、焦點與載入競態。Workflow ↔ Runs 的指定 Session／Run deep link、error／unmapped raw evidence、重載與 Browser Back／Forward 已於本輪隔離 fixture 驗證；ambiguous、paused、stale／missing link、Run 切換競態、其他 DB／頁型歷史尚未全驗。截圖只顯示於 ChatGPT browser 工具輸出，尚無 repo 圖檔可引用。375 px／mobile、125% zoom 與完整鍵盤驗收仍保留待辦。

### 共用頁框與導覽

- [ ] **UX-00 共用頁框。** 沿用設計稿的深色導覽、淺色工作區、頁首狀態與右側詳情配置。分組保留九個既有目的地。總覽獨立顯示，工作區含對話、工作流程、執行紀錄，元件與資料含 Agents／Teams、工具目錄、資料，觀測與營運含 Observe、系統。評測中心是 Observe 內的可直達分頁。沿用現有 `view` 和子頁 query，保留原有書籤、左側選取與頁首麵包屑。未指定目的地時仍由總覽開始。
- [ ] **統一讀取和詳情。** 頁首顯示工作區、連線／認證狀態與適用的 DB。頁內依序放標題、主要操作、篩選／頁籤、資料、選取項目詳情。表格與卡片共用標題、狀態、時間／來源及分頁樣式。各區分別顯示載入、成功空資料、篩選無結果、缺欄位、未配置、未授權、失敗與 Retry。切換 endpoint、憑證、DB、元件或查詢時清理不相符的詳情，延遲回應不得覆寫目前選取。
- [ ] **統一窄版和鍵盤操作。** 桌面以清單／畫布及詳情並列。窄版改成單欄與可收合導覽，依頁面採詳情區、抽屜或獨立詳情。返回時還原原列及焦點。以文字搭配圖示呈現狀態。長名稱、ID 和 JSON 依容器換行或在區塊內捲動。針對 375 px、桌面及瀏覽器 125% 縮放驗收。保留可辨識的鍵盤焦點、跳至主要內容入口、對話框 Escape 與焦點還原。

### 九個工作區

| 工作項／入口 | 規劃畫面與操作 |
| --- | --- |
| **UX-01 Overview（F01）** | 頂端顯示部署健康、Agno 版本、Factory revision 與目前 DB，接著是可進入各目錄的 Agent／Team／Workflow 數量。近期執行標明篩選範圍與排序來源，可點進精確 Run。待處理提示有真實數字才顯示，並連到對應 System 區段。部署、清單和待處理資訊各自載入與重試。 |
| **UX-02 Chat（F02、F08）** | 左區為 Agent／Team、DB、Session 列表與新對話，中間保留訊息串和固定於可見區域的輸入列。工具、委派、引用、記憶活動、附件和 Run 連結集中在相關訊息內。送出、Stop、Continue、Resume 依當前狀態呈現。中斷保留部分輸出與原 Session／Run。用精確連結追查，重整後可按既有條件恢復。窄版以可收合 Session 清單優先保留閱讀與輸入空間。 |
| **UX-03 Workflows（F05、F08）** | 上方選取 Workflow 與要檢視的 Run，中間是可縮放的只讀流程圖／階層清單及執行時間軸，右側詳情顯示節點路徑、類型、分支、executor、狀態、可用的輸入／輸出與證據。流程圖保留條件 true／false 與並行群組，窄版改用具群組標籤的縮排列。既有 Launcher 另用明確操作進入，保留工單／情境、送出內容預覽及既有執行控制。 |
| **UX-04 Agents／Teams（F03、F04）** | 同一工作區用 Agent／Team 切換與名稱、ID、模型搜尋。詳情先呈現角色、模型、主要能力及可用的 Chat／Runs 入口，再展開 instructions、runtime／Factory 來源、工具、Skills、Memory／Knowledge、輸出設定與關聯。Team 詳情突出成員、委派模式及引用的 Workflow。點成員後可回到原 Team／清單。API 缺欄位時顯示來源或可用性。 |
| **UX-05 Runs（F07）** | 保留 Agent／Team／Workflow、元件、DB、日期及狀態篩選。依 Session 與 Run 分層，清單顯示時間、類型、狀態與可取得的工單。詳情優先呈現狀態、用量、輸入輸出與錯誤，再提供事件、工具、Workflow 步驟、Session state／compactions。保留 Run → Workflow 路徑、Run → Trace 和回到原清單的操作。 |
| **UX-06 Tools（F06、F17）** | Tools／Skills／Models 共用搜尋、清單與詳情。工具顯示用途、來源元件及可展開的參數 schema。Skill 顯示說明、instructions 與引用元件。模型顯示 ID、provider 與使用元件。相同名稱按來源識別。當只查到部分元件時顯示涵蓋範圍。Registry records 留在 System，兩個入口的語意各自明確。 |
| **UX-07 Data（F09、F10、F17）** | Knowledge／Memory／Learnings／File System 四個入口共用範圍選擇、清單、摘要與詳情。Knowledge 顯示 instance、來源與索引狀態，依能力開放檢索。Memory／Learnings 顯示允許的摘要、來源、範圍與更新時間。File System 先選 Agent 或 namespace，再開啟條目、搜尋與分頁。點檔案才讀內容。保留零筆、未配置與暫時失敗的不同提示。 |
| **UX-08 Observe（F11、F12、F13）** | 共用固定頁首、DB 與三分頁列。Traces 採雙模式工作台（預設左清單 + 右上瀑布圖／下 Input·Output；可切「專注檢視」為左右雙欄），含錯誤根因定位、葉節點耗時分布、可收合 Waterfall／Tree、`↑↓` 鍵導覽與精確關聯防猜配。Metrics 採 4 張核心 KPI、互動趨勢切換（執行量／Tokens／延遲）、模型占比、Latency／TTFT 詳情、精簡 6 端點獨立重試清單與預設收合逐日明細，嚴守 0／N/A／Incomplete／無成本規則。Evaluations 保留內建評測／Langfuse A/B 兩個子頁。 |
| **UX-09 System（F14～F17）** | 將部署與整合、Approvals、Schedules、Durable Queue、Registry、管理能力分組。健康檢查顯示範圍、HTTP 結果與最後檢查時間。Approvals 區分中央審批、暫停 Run 與 POC 業務審查。Schedules 明示時區及 scheduler 狀態，使用者展開才載入歷史。Queue 計數和工作清單各自重試。Components／Service Accounts 等依現有能力呈現唯讀狀態。已回傳的安全摘要才列入畫面。 |

### 主要互動與資料規則

- [x] **UX-03／UX-05 同一筆 Run。** 從列表、深連結或時間軸選取時，維持 endpoint、DB、Workflow／元件、Session 與 Run 的一致性。選取失效提示查不到，提供返回列表與重試。Workflow Runs 保留跨 Session type 的既有合併與去重，標示 Session 的實際儲存類型。重新載入、瀏覽器返回／前進要回到原 Run。切換 Run 時先清除上一筆的執行標記與輸出，再依新 Run 顯示結果。2026-12-10 已驗精確往返、具名 DB、Session 未索引、404 和延遲回應隔離。
- [x] **UX-03／UX-05 桌面正向導覽子項（2026-12-09，隔離 fixture）。** 精確 Runs deep link 載入所選 Workflow session／run；Runs → `View workflow path` 保留 workflow、session、run context；Browser Back 還原相同 Runs 詳情、Forward 還原相同 Workflow Graph 和所選 run。實際截圖在 ChatGPT browser 工具輸出目視確認，未寫入 repo。
- [x] **UX-03／UX-05／UX-08 本輪桌面覆驗。** Graph 的實際縮放、Fit、分組與鍵盤節點操作通過。查 Workflow 父層 Run 用 `type=workflow`，瀏覽器已驗 Team storage 的 COMPLETED／PAUSED／ERROR、失效 Run 的 404／返回及延遲回應隔離。Observe 的三個分頁在相同桌面 viewport 保持相同位置和寬度，已驗原生 Eval inspector 與 A/B regression。資料來源與瀏覽結果見[驗收證據](agent-ui-verification-evidence.md#2026-12-09-workflowrunsobserve-desktop)。
- [x] **新版桌面截圖交付。** ChatGPT 內建瀏覽器擷取的 Workflow、Runs、Traces、Metrics、Evaluations 與 A/B 截圖已存入 Agent UI repo，並嵌入 README；畫面標明使用合成 fixture 資料。
- [x] **UX-03 Launcher／F08 隔離 lifecycle。** 執行與管理入口保留工單情境和請求預覽。同一 Run 的暫停繼續、取消保存及重新載入後背景重連，均已在 ChatGPT 內建瀏覽器使用 fixture 驗證。正式 AgentOS 的 PAUSED Continue 與 background reconnect 仍需可控執行資料。
- [x] **UX-03 流程圖與時間軸共用結果。** 遞迴讀取 `step_results.steps`，保留巢狀路徑與個別嘗試。可靠的節點 ID 或唯一名稱才可對應。只有目前定義時明示版本範圍，唯一名稱的結果標為參考對應。已知版本不相符、重名或無法辨識嘗試時，保留 Run 原始結果／事件供查看。區分流程 Run 及步驟的完成、錯誤、暫停、已紀錄、歧義與無對應結果，未提供的時間及耗時顯示缺資料。分支未執行只在有明確證據時標示。並行節點依事件時間排序，缺時間可列在「步驟結果」並保留來源順序。2026-12-10 已用隔離 fixture 涵蓋同名歧義、可識別的重試及保存版本不一致。
- [x] **UX-03 桌面正向結果子項（2026-12-09，隔離 fixture）。** 7-step fixture 的巢狀 outcome、唯一名稱對應、完成狀態、timeline、condition branches、parallel children、node evidence 與關係在 graph 中一致呈現；Runs 顯示相同 run 的 6 個巢狀 outcomes、輸入／輸出、事件、executor runs、session state 與 token metrics。錯誤、暫停、歧義、重名、無對應及正式 AgentOS 結果仍依上方缺口驗收。
- [ ] **UX-08 內建評測。** 清單先顯示名稱、對象、類型、結果與時間，保留 DB、元件、模型、類型與分頁。詳情優先顯示該類型可解析的指標、原因、輸入、預期與實際結果，保留可公開的 JSON disclosure。沒有資料的欄位明示。以成功零筆作為正式空狀態，HTML 的「有資料範例」留在設計稿或隔離 fixture。
- [ ] **UX-08 Langfuse A/B。** 先選可比較的 dataset、目標、維度、split、Agent 與兩個 run，必要時人工選定試次。並列版本、模型與評測來源，差異需可見。以 `dataset_item_id` 配對，先看配對總數、有效分數配對數與每項指標，再用改善、持平、退步、單側及缺分數等篩選找案例。單筆呈現輸入、預期及兩側實際輸出、分數、理由／comment，並依回應提供 Trace 或 AgentOS Run 連結。重名分數無法消歧、型別不一致、缺資料與截斷都需明示。配對平均只納入同一指標兩側都有有限數值的案例，差值為 B−A。升降的好壞依指標方向解讀，方向未知只顯示數值變化。類別評分顯示分布與有效樣本數。
- [ ] **現有執行權限與能力。** 各頁現有操作沿用原入口及條件。由選頁、展開、查詢、切換與重新載入觸發的是讀取，Chat 送出及 Workflow 執行操作仍由使用者明確選擇。新增的設定寫入、評測啟動、Queue 操作與管理變更沿既有 P3 能力與驗收條件另行規劃。

### 實作順序與完成條件

1. 建立 UX-00，先讓九個入口使用同一頁框、區塊狀態、詳情樣式與導覽規則。將現有內容套入共用版面後覆驗九個入口。
2. 成組交付 Workflows／Runs／Chat／Agents／Teams（UX-02～UX-05），在同一套選取、深連結與詳情規則下走通元件、執行和證據。
3. 完成 Overview／Tools／Data／Observe／System（UX-01、UX-06～UX-09），同步調整跨頁入口與來源提示。Observe 的三個子頁和 System 各現有區段均納入。
4. 以九個工作區及其子頁的一致性作為整體交付條件。每個切片驗收項可分開完成，整套改版的驗收以[證據矩陣](agent-ui-verification-evidence.md#agent-ui-ux-改版驗收計畫)為準。實作對照[API 與欄位](agentos-api-contract.md#agent-ui-ux-改版資料契約)及[接手清單](agent-ui-implementation-log.md#agent-ui-ux-改版接手清單)。

## 2026-12-08 進度補記

- [x] F17 Durable Queue 唯讀 UI 已完成：System 加入 `/queue/stats` 計數與 `/queue/jobs` 分頁清單，兩種來源各自有 loading、錯誤與 Retry；修正舊管理狀態檢查誤用 `/queue` 的路徑。UI 只投影 job identity、type、component、status、attempt 與 timestamps，不顯示 payload、error、user/session 或鎖定欄位。最新版 production image `sha256:470f78957923a72bc18c152857bae385e5cb565eb0e31d04d803f4e8ad3edf7b` 包含 Queue 與 FileSystem，production build、lint／TypeScript 與 static generation 均通過。授權 GET 驗證 `/queue/stats` 及 `/queue/jobs` 均回 200；最新 image 的 ChatGPT in-app browser 顯示 1 個 completed run job、page 1／1。多頁與其他狀態仍待資料驗收；沒有建立或變更 job。
- [x] F02／F17 Agno FileSystem 唯讀 UI 已加入 Data → File System：需明確選 Agent 或輸入 namespace，支援 entries、files、search、分頁與使用者點選後才讀取 content；只顯示核准欄位，content 留在頁面記憶體。修正 `sort_by=path` 造成的 422，改用 AgentOS 3.2.1 接受的 `type`／`updated_at`。Production build 通過。瀏覽器驗收 Testing Agent 的 scoped entries 回應明確顯示未配置 FileSystem；四個帶 scope 的 GET 均以有效參數回 404 `This agent does not have a filesystem`，沒有讀到檔案或寫入資料。尚無已配置 FileSystem fixture 可驗正向清單／搜尋／content。
- [x] AgentOS 3.2.1 System 授權瀏覽器重載後顯示 health OK、26 Agents／3 Teams／2 Workflows、Factory revision 與 session DB；Approvals、Schedules、Components、Queue、Service Accounts、Registry 狀態檢查以及 Langfuse／Gateway／Backstage health 均回 HTTP 200。Health probes 只檢查可用性，不當作管理清單正向資料。
- [ ] 2026-12-08 System／Queue 與 Data／File System 畫面已在 ChatGPT in-app browser 截取及檢視；瀏覽器安全政策拒絕使用 `data:` URL 匯出截圖，repo 尚無本次畫面檔。待有支援的截圖交付方式後放入 Agent UI README。Mobile polish 依使用者指示延後。

## 2026-12-07 進度補記

- [x] F13 已完成實作與正向驗收：AgentOS 提供 Bearer 保護的唯讀 Langfuse dataset run 清單／詳情 API；Observability → Evaluations 依 dataset／target／dimension／split／agent 配對，按 dataset item ID 對照輸入、expected／actual output、scores／comments、provenance、traces，保留單側結果並提供數值／類別摘要及 URL 選擇。production image `sha256:eace7623811bd9d1287693f7714a483b42106cf8435432e70e51cc8b2a75d7c6` 已部署。Deterministic review-gate pair 和 model-backed `agno-factory-testing` A/B pair 都已在 UI 配對顯示；後者每側 2 個 development cases、4 次模型呼叫，兩側各有 2 筆完成輸出、score、Langfuse trace link 與 AgentOS run link，`finding_correct` 均為 1.0。清單涵蓋 2 datasets／4 runs，授權 list/detail GET 均回 200。這完成 F13 comparator 的功能驗收；更大樣本、重複執行與採用決策仍待辦。
- [x] F04 桌面詳情覆驗：ChatGPT in-app browser 逐一載入 Governance、Knowledge、Observability 三個 Team；Factory instructions、runtime model／delegate tool、成員與 Workflow references 均可見，所有成員 runtime IDs 均與 Factory 定義一致。三個 runtime Team 均採 `coordinate` mode；此部署沒有其他 mode 可供比較。既有 Observability Team → Agent → 返回 Team 與實際 4 次 delegate 呼叫驗收仍有效。
- [x] 2026-12-07 使用者重新輸入 token 後，在最新 production image 的 ChatGPT in-app browser 驗到遮罩 token、兩個 paired cases、scores／comments／outputs 與四個 trace links；provenance 顯示 `Configured model` 及巢狀欄位數量，展開可讀 runtime versions、model parameters、scenario revision 與 Langfuse image IDs。沒有保存 token 或截圖。
- [x] 將 AgentOS `input_media.files[].content`（最多 4 MiB）保留至 Chat 訊息；有 inline content 的一般附件以 data URL 下載連結呈現。生產 Docker image `sha256:172ae5bdf73e272a6f6b3c2a77d89da41205edba05366c3313c5e90dce094bf2` 建置成功，production compile／lint／TypeScript／static generation 通過；部署後 Agent UI health HTTP 200。
- [x] ChatGPT in-app browser 重載 saved Agent Session 後，87-byte 合成 `text/plain` 附件已還原為可下載連結；無需再次上傳。現行桌面側欄確認為 9 個入口（Overview、Chat、Workflows、Agents、Runs、Tools、Data、Observe、System）。
- [ ] 現行桌面導覽截圖已在瀏覽器畫面檢視，但 browser URL policy 拒絕將截圖匯出至 repo；README 已標記舊圖為歷史資料，待取得支援的截圖匯出方式後補入。AgentOS media GET 目前 HTTP 503（未配置 media storage），因此 inline image／audio／video 播放及模型解析附件 bytes 尚未驗。
- [x] Docker Compose 以 `docker compose -f pocs/agno/docker-compose.yml up -d --wait --no-build` 啟動；健康等待通過。ChatGPT in-app browser 的 Agent UI 授權後，Overview 與 System 載入正常，health 為 OK、Agno 3.2.1、26 Agents／3 Teams／2 Workflows，Registry 69 筆／7 頁；`/approvals`、`/schedules`、`/components`、`/service-accounts`、`/queue/stats` 與 Langfuse／Gateway／Backstage health checks 均回 HTTP 200。Approvals／Schedules 清單及 Queue counts 為成功空集合，沒有建立或修改管理資料。
- [x] ChatGPT browser 的 Team Stop live 驗收：在 Observability Team stream 中按 Stop，Chat 顯示 `Run cancelled`；精確 Runs 深連結載入 saved parent `CANCELLED`，detail 顯示 2 messages／4 events。重整深連結後仍還原同一筆 `CANCELLED` detail。未保留 session/run IDs、prompt 或 model output。
- [x] Agent background Resume／reload catch-up live 驗收：啟用 reconnect option 並開始 Agent background run；收到精確 run/session URL 後重新載入頁面，已保存的使用者訊息與 run link 還原並出現 `Resume stream`。點擊後接回 SSE，完整回覆及 saved Run detail 均載入；狀態 `COMPLETED`、7 messages／2 tool calls／13 events。Agent response 含兩個本機唯讀 tool calls；因此此項只驗 UI 中斷後 resume，不代表 tool-free 模型行為。未保留 IDs、prompt 或 output。
- [x] Agent／Team 附件上傳與 saved Session 還原 live 驗收：以 87-byte 合成純文字檔從 Chat composer 送出，Run input 與使用者訊息均顯示檔名／`text/plain`；切換離開、重新選回同一已保存 Session 後，附件 metadata chip 仍還原。AgentOS 接受 multipart request；本次模型沒有回顯附件內容，且呼叫了兩個本機唯讀工具並回報沒有對應 work-item fixture，因此只驗證上傳請求和 Session 顯示／還原，不代表模型已讀懂 bytes 或內容。測試檔已刪除，未保留 IDs、prompt、輸出或附件內容。
- [x] 修正 saved Workflow Graph 對巢狀 `step_results[].steps[]` 的狀態映射：遞迴收集 parent 與 child results，並用同一組結果更新節點 inspector 與統計。部署後以 ChatGPT in-app browser 重載既有 Software Delivery 深連結，summary 從 2/22 升至 3/22 mapped（3 completed、0 errors／paused／ambiguous、19 no matching result）；AgentOS 回傳 3 results，其中 2 個 root results。唯讀 census 共 62 sessions、39 組 Workflow run/detail 查詢均 HTTP 200；24 個 run 含 52 筆 step results，沒有重複 result name。只驗一筆 saved run 的巢狀 child 映射，其他 branches／revision 與同名識別仍待驗。Production image `sha256:a532dea3e52f61c4faee946dc4abe198ebc264ecb76c3eeb54687022ad95661a` build、deploy 完成且 UI health HTTP 200。
- [x] 以 `.env` key 進行 AgentOS GET-only Runs census，只輸出狀態合計：Agent 13 sessions／19 runs、Team 17／31、Workflow 32／74；涵蓋 Team session 中的 Workflow run。Run totals 為 Agent 1 CANCELLED／18 COMPLETED、Team 6／25、Workflow 6／68；目前沒有 PAUSED／PENDING／RUNNING fixture，沒有讀出或保存 session／run ID、prompt 或 record body。
- [ ] 仍待可用的 PAUSED fixture 才能 live 驗 Agent／Team／Workflow Continue 與 Workflow background resume。Rich media image／video／audio 播放及模型實際讀取附件內容也待具備相應 fixture／model。Approval／Schedule 正向記錄、Knowledge／Memory／Learning／native Trace／native Eval 資料仍無可用 fixture；Langfuse A/B 的多次重跑與採用決策仍待完成。不得以成功空集合或合成資料當作 production 正向驗收。完整 runtime GET query／DB／pagination 邊界、真實 TCP abort／request-log 隔離及完整鍵盤／125% zoom 仍開放。Mobile polish 依使用者指示延後。

## 2026-12-06 進度補記

- [x] 收尾時核對 Docker：`factory-agent-ui` 以 management-list production image `sha256:f1da34ea4ca9a21d6e337c3f862fdb059cda61902ea6d548a8c83ad17d63ed70` running；AgentOS 3.2.1 亦 running。ChatGPT in-app browser 的 Overview 顯示 health OK／3.2.1，但目前分頁尚無 Token，管理來源回 401；瀏覽器 URL policy 禁止 `file://` 讀 `.env`，已將同分頁交由使用者手動輸入 `OS_SECURITY_KEY`。最新畫面的管理清單驗收尚未完成，續接位置與具體登入步驟記於[實作紀錄](agent-ui-implementation-log.md#收尾-checkpoint2026-12-06等待-chatgpt-browser-授權後續驗)。
- [x] 修正 AgentOS 功能啟用配置：既有 PostgresDb 傳入 `AgentOS(db=db)`，並以 `QueueConfig(durable=True)` 啟用 durable background queue；scheduler 執行保持關閉。重啟後 Approvals、Schedules、Components、Service Accounts、`/queue/stats` 均由 HTTP 503 變為 200。UI 加入 Approvals／Schedules 分頁摘要、安全欄位投影、按需 schedule run history 與 Queue stats；Queue status probe 改查實際的 `/queue/stats`，同分頁 proxy 授權 GET 已回 200。這些清單目前都是空集合，沒有提交核准、排程或 Agent run 操作。新 UI image `sha256:f1da34ea4ca9a21d6e337c3f862fdb059cda61902ea6d548a8c83ad17d63ed70` 已部署；需有授權 browser token 後覆驗畫面及正向資料。Knowledge 仍因沒有註冊 `contents_db` 而不可用。

- [x] 修正 Workflow work-item context 傳遞缺口：middleware 原已驗證 `x-agno-work-id`／`x-agno-scenario-id`，但 `native_workflows.request_data` 只解析 run input，Evidence Gate 因而拿不到已核准 header context。現在合併已驗證的 work／scenario／fixture／skill／workspace IDs，並將 `scenario_id` 映射至 Evidence Gate 使用的 `scenario`。AgentOS 重啟後，以 PAY-482 `ready` 收到 HTTP 200、3,755 SSE frames、16 StepStarted／StepCompleted、15 Agent RunCompleted、1 Team RunCompleted、36 model requests 與 39 tool calls，沒有 RunError；證明 Workflow 通過 Evidence Gate 並進入 Agent／Team 路徑。
- [x] 以 PAY-482 `stale`、明確 session ID 建立一筆短路 Workflow：HTTP 200、9 SSE frames、WorkflowCompleted、無 RunError；同 session 唯讀 Runs GET 回 HTTP 200 並找到 COMPLETED parent run／2 steps。這確認 explicit session 的短路 run 保存與 identity 查詢。
- [x] PAY-482 `ready` 以明確 session ID 建立並完成：create HTTP 200、3,765 SSE frames、16 個 step start／complete、15 個 Agent completion、1 個 Team completion、無 RunError；同 session 的唯讀 Runs GET 找到 COMPLETED parent。Saved `step_results` 的 2 筆代表兩個根節點，Readiness 包含巢狀步驟。隔離候選 artifact 記錄 baseline `EXPECTED_FAIL`、candidate `PASS`／exit code 0、1 個變更檔／2 個候選檔；Workflow gate 回報 `UNKNOWN：等待人工審核`，沒有真人核准或發布。證據與界限見[實作紀錄](agent-ui-implementation-log.md#接手續作2026-12-06agent-ui-精確-run-深連結修正已部署)及[驗收證據](agent-ui-verification-evidence.md#2026-12-06-pay-482-workflow-api-驗收)。
- [x] Runs Explorer 已補上精確 `session_id`／`run_id` 深連結的直接 Run 查詢：Sessions 清單完成或失敗且未找到 session 時，以目前 type／DB 和精確 run ID 取回詳情，驗證回應的 `run_id`、有提供時的 `session_id`／component ID，並明示目前沒有其他 session metadata 或 runs。`SessionRunRecord.session_id` 改為可選欄位。Docker production build 通過並已部署，image `sha256:2e09fa231c2edfabb4d63e43ce836499222e5033c72c038077095c94fb595c70`。行為與部署記錄見[實作紀錄](agent-ui-implementation-log.md#接手續作2026-12-06-agent-ui-精確-run-深連結修正已部署)。
- [x] 查明 Workflow Runs 與 Session type 不一致並修正 Runs 清單：Postgres 有 42 個不同的 Workflow run session，對應 32 筆 `session_type=workflow` 與 10 筆 `session_type=team`，沒有缺少 session row；AgentOS `type=workflow` 只列第一組。Software Delivery 的 API 清單有 16 筆原生 Workflow sessions；另有 6 筆 Team sessions 的 `workflow_id=software-delivery`，六筆的 `GET /sessions/{id}/runs?type=workflow` 都可取回對應 run。Runs Explorer 現在合併三種 session type、依所選 Workflow 的 `workflow_id` 篩選、去重排序並分頁，也標出儲存該 run 的 session type。新 image `sha256:feb9173d5f89773f1b65db27ba35e99f95b2da43dda9486d26dbfaead3ba2bdc` 已部署；same-origin proxy aggregate 為 16+6=22 筆唯一 Software Delivery sessions。沒有保存 IDs、prompt 或 model output。
- [x] 歷史 ChatGPT in-app browser checkpoint 已以 `.env` 的 AgentOS key 授權並驗證 Software Delivery Runs：合併清單顯示 22 筆／5 頁，Team typed session 清楚標示其 Workflow runs 儲存在 Team session；選取該 session可載入 6 筆 Workflow runs 與完成狀態的 Run detail。精確 session／run 深連結在重新整理後恢復，token 僅由本分頁 `sessionStorage` 保存。當時 PAY-482 `ready` launcher 僅驗選項與訊息預覽，未建立 run；後續 UI create/cancel 證據見下項。
- [x] 修正 Chat Agent／Team stream 的根 run 身分：只接受 Agent `RunStarted`／Team `TeamRunStarted` 建立 root run ID；之後只允許相同 root ID 更新，不把巢狀 member run ID 傳給 Stop。ChatGPT browser 的一次 Agent Stop 驗收成功：按 Stop 後 stream 結束並顯示 `Run cancelled`；精確 View run 深連結載入並重整 Runs 頁後，保存的 Agent run 仍為 `CANCELLED`。Docker image `sha256:81ea3eab17584f99941e036b91c0f047342c9ab66cbfce530f1b107725bbefc4` build／部署完成，`/api/agentos/health` 回 200。這只驗 Agent Stop；Team Stop、Chat disconnect／resume 與 paused Continue 仍開放。舊 image 上一次 Stop 曾回 `Failed to fetch`，該次沒有當作成功證據。
- [x] 修正 Agent／Team／Workflow stream 將 `RunCancelled`／`TeamRunCancelled` 誤當一般串流錯誤的 UI 路徑：取消時清除 paused／recoverable 狀態與 SSE cursor，不將 message 標為 streaming error，以免出現 `Oops! Something went wrong while streaming`。此為前端事件解讀修正，AgentOS API schema 未變。Docker production image `sha256:b7783f3b7ff9ee036f5839984502089771a6c24eb65ed58d9063207886859ede` 已部署且容器 running。上一 image 曾確認 Team parent 保存為 `CANCELLED`，但 UI 曾顯示通用 stream error；最新 image 的 Team Stop browser 覆驗因 ChatGPT browser 尚未輸入 Token、`/config` 回 401 而待完成，F02／F08 仍不可勾選。
- [ ] F08 live lifecycle 部分已驗：ChatGPT browser 以 PAY-482 `ready` 明確建立一次 Workflow run，stream 中按 Cancel；唯讀 AgentOS GET 確認 parent run 已保存為 `CANCELLED`，重新載入原始 session/run 深連結後 UI 顯示正確的 CANCELLED 詳情、58 events，沒有 404。驗收發現巢狀 Agent／Team SSE event 曾覆寫 parent run ID/status，已改為只由 authoritative Workflow response 或 Workflow lifecycle events 更新 parent identity/status，並部署 image `sha256:0c02584dab7f0794cea05db60ad98592c14049fb9d1497abe87843b0426932b6`；browser 已驗修正。2026-12-07 另已 live 驗 Agent／Team Stop 的 saved parent 狀態，以及 Agent background reload 後 Resume。PAUSED Continue 仍因沒有 PAUSED fixture 待驗；Workflow background stream reconnect 及其他資料路徑仍待驗。

- [x] Agent UI 使用 `.env` Token 對管理路由進行唯讀狀態查詢：`/approvals`、`/schedules`、`/components`、`/queue`、`/service-accounts` 均回 HTTP 503；`/registry?limit=100` 回 HTTP 200／69 筆。ChatGPT browser 已驗 System 頁授權畫面：26 Agents／3 Teams／2 Workflows、Registry 69 筆／7 頁；五個 503 路由明確顯示服務端 unavailable，未誤示為空集合。
- [x] 以容器內 OS_SECURITY_KEY 做唯讀 API 狀態與集合計數覆核：`/config`、`/agents`、`/teams`、`/workflows`、`/sessions`、`/memories`、`/learnings`、`/eval-runs`、`/traces`、`/registry` 均回 200；Memory、Learning、Eval run、native Trace 為 0 筆。Knowledge config 未指定 DB 回 503，指定唯一 DB 後回 404；`/approvals`、`/schedules`、`/components`、`/queue`、`/service-accounts` 仍回 503。沒有讀出或記錄任何 record body／Token；空集合與未配置／服務不可用維持不同狀態。

## 2026-12-05 進度補記

- [x] 2026-12-05 Chat 新增 Agent／Team 背景執行選項；建立 run 與 paused-run Continue 都會明確傳送 `background`，預設為 `false`。Live AgentOS 3.2.1 schema 與路由原始碼確認資料庫需求。以 `sdlc-ticket-agent` 做一次短 Agent 背景串流：RunStarted 回傳 run／session／event cursor 後中斷 SSE，以同一 run 的 `/resume` 接回，HTTP 200、收到 232 個後續 SSE event frames，最後 RunCompleted；唯讀 Sessions GET 確認一筆儲存 run 為 COMPLETED。此為直接 API 驗收，未驗 Chat browser 操作，沒有送 continue／cancel POST。Production image `sha256:5b059fe…` 已部署；首頁／health 200，授權 Agents GET 200／26 筆。
- [x] 2026-12-05 Interrupted Chat Resume 可在同一 tab reload 後重建：由 URL 的 run／session／Agent 或 Team 與目前 endpoint，配對 tab `sessionStorage` event cursor；Session loader 必須先還原最後一組同 run 的 user／agent messages 才顯示 Resume。Image `sha256:50b5df5483d41be65d6b08bcad60714c48aef8d83bfc2cde725f0933fe5fe1b3` 已部署，首頁與唯讀 health HTTP 200；該 checkpoint 沒有透過 Chat UI 送 run／resume POST，reload 後按鈕仍待 browser 驗收。後續直接 AgentOS background resume probe 見本進度補記第一項。
- [x] 2026-12-05 保存的 Agent／Team Chat 對話會從 AgentOS `RunSchema.input_media` 還原使用者附件的類型與可用名稱、MIME、大小及 URL；有直接 URL 的影像／影片／音訊可回看，檔案以附件列呈現。新送出的 Chat message 也保留使用者明確提交之檔案 metadata。Production image `sha256:1edacdbaa9b16deb4b0030f2ce79fb2cee49d92d4a997aee69138ccb4e97b3cf` 已部署，首頁及唯讀 health HTTP 200；沒有送 run／上傳 POST。真實保存附件及 browser 呈現仍待驗。
- [x] 2026-12-05 Chat 對 AgentOS 3.2.1 `RunContentEvent` 按 delta 原樣追加，避免相鄰 delta 重複相同片段時被 dedupe 誤刪；Continue／Resume 同樣追加 catch-up delta，終端 `RunCompleted` 使用完整輸出收尾。Image `sha256:155a930…` 已部署，沒有啟動 run，重複 delta 的瀏覽器呈現仍待 live 驗。
- [x] 2026-12-05 Chat 對 Agent／Team run stream error 保存目前 run context 與最後收到的 SSE `event_index`；只有有 cursor 且目前 endpoint／component／session／run 完全相符時提供明確 Resume，沿用 API `last_event_index` 重接並保留已顯示的部分回答。Production image `sha256:652cf21…` 已部署，未送 run／resume POST；刷新頁面恢復與真實中斷仍待驗。
- [x] 2026-12-05 AgentOS `RunPaused` 的 Agent／Team Chat 顯示暫停狀態及 Continue control；只有 URL 的 component／session／run 與暫停事件 context 完全相同才可續行。明確選取後以 OpenAPI form-urlencoded `input`／`session_id` 串流 continue，Stop 可取消續行；production image `sha256:6a02574…` 已部署，沒有送出 continue POST，仍待真實 paused run 驗收。
- [x] 2026-12-05 Chat 將 AgentOS `UpdatingMemory`、`MemoryUpdateStarted`／`Completed` 與 Team memory update SSE events 顯示為最新 Agent 回覆旁的活動狀態；文字／媒體內容到達、完成、錯誤、取消及更換 Token 時清除。Docker production build 與部署完成（image `sha256:10312f9e82947c27119321b9dd0a49709730ae16ec93261785157ad16eabe4b7`）；首頁與唯讀 health 均 HTTP 200。沒有啟動 run，實際記憶事件畫面仍待驗。
- [x] 2026-12-05 Chat Stop 會以取得的 run/session ID 呼叫 AgentOS Agent 或 Team cancel API；取消成功後才中止本機 SSE，取消失敗會保留串流供重試。尚未收到 run ID 時會明示只停止本機串流、後端 run 可能仍在執行。變更 AgentOS endpoint 前也先走相同取消流程。Docker production build 與部署完成；沒有建立 run 或送出 cancel POST，真實取消 response／畫面仍待驗。
- [x] 2026-12-05 更換或清除 AgentOS Token 前也先取消 active run；取消失敗會保留舊 Token 和串流，取消成功才清除 endpoint-bound 對話狀態。production build 與部署完成，live cancel 尚待用明確 run 驗收。
- [x] 2026-12-05 開始 New Chat、切換 Agent／Team mode 或 component、載入其他 Session 前都會先取消目前 run；取消失敗時保留原對話／選取。Session 載入成功後才提交 URL 與選取狀態；刪除執行中的 Session 前需有可用 run ID 並成功取消。
- [x] 2026-12-05 SSE 發生網路／stream error 時，Chat 會在錯誤提示旁繼續呈現已收到的文字、音訊轉錄及多媒體；中斷前內容不再被錯誤畫面隱藏。production build／部署完成，沒有發出 run。
- [x] 2026-12-05 Chat 對 stream POST 的非 2xx 回應可讀取 JSON detail／message／error 或純文字 body，錯誤提示保留 AgentOS HTTP status，避免把 proxy 純文字 body 誤報為 JSON parse error。production build／部署完成，尚未注入錯誤 response。
- [x] 2026-12-05 Sessions list 與 Session detail 採 latest-request sequence guard；資料庫／元件切換、Session query 改變或頁面離開時，舊 GET response 不會覆蓋新選取或離開後的 Chat。live delayed-response race 尚未重驗。
- [x] 2026-12-05 Chat 增加多檔附件選擇／移除與檔名提示，送出時使用 Agent／Team multipart `files` 欄位；只送出使用者明確提交的 message。支援欄位取自 live OpenAPI，沒有送出 run 或上傳附件。
- [x] 2026-12-05 Continuous Improvement 已保存 Workflow run 可由 Runs 的「View workflow path」直達 Graph；URL 保留 workflow、db、session 與 run 識別。現有 run 的 6 個唯一 step results 均映射為 COMPLETED，Browser Back 回復原 Runs 的 session／run 詳情。
- [x] 2026-12-05 單一 configured DB 的唯讀 Workflow run census：29 sessions／29 runs，全數 top-level `COMPLETED`；66 step results 中 65 個 `success=true`，1 個 PAY-482 Improvement 的 Observability result `success=false` 且有 error。API 使用 `success`／`error`／`is_paused` 表示 step 結果，非通用 `status` 欄位；未執行模型／Workflow。詳見 [API 契約](agentos-api-contract.md#2026-12-05-workflow-saved-run-metadata-census)。
- [x] 2026-12-05 Workflow Graph 的 saved-run banner 已部署結果摘要：依目前 definition 的全部節點計數，分列唯一映射、completed、error、paused、recorded、no result 與 ambiguous，並顯示 API 回傳的 step-result 筆數。選取節點時，Inspector 顯示唯一匹配 result 的 status、error、executor 與 step-run ID（欄位有回傳時）；無匹配或名稱歧義時說明原因。Runs 詳情另彙總 step outcomes，run-level status 與 step-level failures 可同頁檢視。
- [ ] AgentOS 未在 saved-run response 提供歷史 Workflow definition revision；Graph 明示顯示目前 revision。重複 step name 可能無法唯一映射，其他 workflow／分支映射及 partial/error saved run 的瀏覽器呈現仍待驗。

## 2026-12-04 進度補記

- [x] Chat 375px welcome 頁在前一個 production checkpoint `sha256:286b644d55124052fcfdde3deead606ade6c44e5115de50992cd76847f21b303` 驗過：viewport／document／body 寬度均為 375px，welcome heading 沒有裁切或溢位。最新 image `sha256:5d7ec519…` 再以鍵盤進入 Chat，側欄會正確收合。
- [x] F07 Chat Sessions 空狀態現在要求目前模式中存在的 Agent／Team 與 `db_id` 都已選定才顯示 `No Session found`；未選元件顯示選取提示，未授權讀取顯示錯誤與 Retry。375px browser 以未授權讀取驗到 HTTP 401 和 Retry 可重試。
- [x] Docker CLI 以 `docker compose -f pocs/agno/docker-compose.yml up -d --wait --no-build` 啟動 POC；全體 Compose health wait 通過。最後只重建／替換 Agent UI；原本的 fixture／dev orphan containers 保留。
- [x] 375px 窄版側欄鍵盤修正已部署於 `sha256:5d7ec519e3d28b77a1fa2de9040bc0948ba417f88c4b4225cbaf643483119ff1`：收合時完整導覽設為 `inert`／`aria-hidden`，Tab 會由可見圖示導覽直接前進至主內容；展開後可用 Enter 開啟 Chat，Escape 關閉並把焦點還給側欄按鈕。這只完成窄版側欄路徑，完整跨頁鍵盤稽核仍待續。
- [ ] 能力計畫仍未整體完成。真實 Knowledge／Memory／Learning／Trace／Eval fixtures、管理端點必要配置、真實 stream abort、125% zoom、完整跨頁鍵盤稽核與新版截圖 repo 匯出仍待解；不可用空集合或合成資料替代。

## 2026-11-23 交付狀態快照

- 電腦重新啟動後，Docker Engine 已由 Docker CLI 驗證可用，Compose 以 `up -d --wait --no-build` 恢復服務，沒有為重開機重建 image。最新 Agent UI production image `sha256:1d2e02ed08ceab93e13c05066c3021e6e0c0ab897385a2b8df07e93400e7258c` 於 2026-11-23 建置並部署；UI `/` 與 `/api/agentos/health` 回 200、未授權 `/api/agentos/config` 回 401，Agno DB healthy，AgentOS 為 3.2.1。System UI 授權載入 26 Agents／3 Teams／2 Workflows、69 筆 Registry（7 頁）、1 個 session DB；Langfuse、Gateway、Backstage health 均回 200。Approvals、Schedules、Components、Queue、Service Accounts 的授權 GET 仍各回 503。授權 System／整合資料與這些 503 的 browser observation 來自先前的 `335cab6…` image；final `1d2e02e…` 只以 no-token reload 覆驗 refresh accessible name 及 401。
- 本輪用 ChatGPT in-app browser／Docker fixture 完成 Overview 空集合、403、503 Retry、斷線 Retry、快速 DB A→B 舊回應隔離、Runs socket drop 後 Retry、跨 DB／不存在 component 深連結，以及 Workflow 未知 step 標籤驗收；Backstage Catalog Graph 也已設定根節點並確認顯示節點與關係。具體證據與限制見[實作紀錄](agent-ui-implementation-log.md)和[新版驗收證據](agent-ui-verification-evidence.md)。
- F07 Runs `db_id` 初始化修正已先由正式 Docker build 部署至 `335cab6…`，並保留於上述 final `1d2e02e…` image；此前 ChatGPT browser 直接載入具名 DB 的 Workflow session/run 深連結後，URL／DB selector 保留指定 `db_id`，既有 session、完成的 run、6 個 step results 和 10 個 executor runs 均能還原。Production 只有 1 個 session DB，跨 DB 隔離仍以先前的 bind-mounted fixture 證據為準。
- **能力計畫尚未整體完成；V06 交接項已完成。** 真實 Memory／Learning／Knowledge／Trace／Eval fixtures 不足；Approvals、Schedules、Components、Queue、Service Accounts 等回 503；Langfuse run 關聯仍未驗；完整 API operation sampling、真實 stream abort、125% 縮放、完整跨頁鍵盤稽核和新版截圖 repo 匯出仍有缺口。外部健康檢查的失敗隔離已在獨立 Docker network 驗收。P3 的模型執行與資料寫入需具體目標及操作授權，未以空資料或合成結果代替完成。各功能缺口仍依下方未勾選的主項／子項追蹤。

## 接手起點

- [x] 目標為 `pocs/agno`（Langfuse 版）。Compose 預設 Agent UI 在 `localhost:3000`、AgentOS 在 `localhost:7777`、Langfuse 在 `localhost:3001`。辨認方式見 [POC README](../README.md) 和 [Compose](../docker-compose.yml)。
- [x] 現行 [Dockerfile.ui](../Dockerfile.ui) 固定從 fork commit `817a009b3d7e407b17b48872f5bbf1c5055b5955` 建置，並從本 POC 的 `agent-ui.patch` 套用差異。 fork 已含 Agents、Teams 與 Workflow 檢視。[前一個 POC 的交接](../../agno-tempo/docs/agent-ui-workflow-tasks.md) 僅供參考，正式驗收在本 POC 執行。
- [x] AgentOS 已升級到 3.2.1。[版本需求](../requirements.txt) 固定 `agno[os]==3.2.1`，[Python lock](../requirements.lock) 固定解析後版本。預設 Compose 拉取公開的 `cletus/agno-agentos:3.2.1`，本機重建使用 [build overlay](../docker-compose.build.yml)。PostgreSQL 已遷移至 Agno storage schema 3.0.0，原 session runs 已複製至 `agno_runs` 並保留舊欄位。[升級與部署紀錄](agno-3.2.1-upgrade.md)
- [x] [AgentOS 入口](../app.py) 提供 `/factory/revision`、完整 Skill 目錄 `/factory/catalog` 及 Workflow、Agent、Team 三類 Factory 唯讀詳情路由，沿用 AgentOS 認證。2026-11-23 重啟後 live OpenAPI 3.1.0 仍有 **94 paths／135 operations**。路由、參數與 schema refs 見 [3.2.1 inventory](agentos-api-openapi-3.2.1.md)，已執行的查詢見 [API 契約](agentos-api-contract.md#321-live-contract-checks)。
- [x] 2026-12-05 新增受 AgentOS middleware 保護的 `GET /factory/work-items`，回傳本機工作項目與可用 scenario summaries。最新 live OpenAPI 為 **95 paths／136 operations／164 schemas**；授權 GET 200、無 token GET 401。詳見[目前 operation inventory](agentos-api-openapi-3.2.1.md)與[API 契約](agentos-api-contract.md#321-live-work-item-extension-refresh-2026-12-05)。
- [x] 本 POC 有三種不同的資料。Factory registry 描述部署的設計。AgentOS 提供元件設定及其保存的 session、run。Langfuse 收到的 observations 能佐證某次模型呼叫、工具或委派。每個頁籤顯示資料來源，歷史執行若缺 revision 則標「當時版本未知」。[定義載入順序](../integration/registry.py) · [POC 整合與操作](../README.md)
- [x] 本計畫已於 2026-11-21 完成 review，實作與 Docker 驗收已開始；「大多數功能可見」以功能家族為單位。下表每個家族都要有查看入口或在「系統 → 功能支援」有具體原因。最低可用版本要能從元件一路找到一筆執行及證據。寫入、管理和會啟動模型的動作另有交付條件。功能範圍參考 [Agno 官方 API 概覽](https://docs.agno.com/agent-os/using-the-api.md) 與 [官方文件目錄](https://docs.agno.com/llms.txt)。官方現行文件涵蓋後續版本，路徑及 schema 以此 POC 的 OpenAPI 為準。

## 版面決策

- [x] 側欄固定順序為「總覽」、「工作區」（對話、Sessions 與 Runs）、「元件」（Agents、Teams、Workflows）、「資料」（Knowledge、Memory 與 Learnings）、「觀測」（Traces、Metrics、Evaluations）、「營運」（Approvals、Schedules）、「系統」。Tools、Skills、Models、DB 與整合從相關元件或系統頁進入。外部系統集中在對應詳情的連結。
- [x] 沒有指定目的地時開總覽。明確指定 view 的深連結優先；舊版只有 agent／team、session 或 db_id 的網址仍按原 Chat 邏輯還原。頁首保留目前 AgentOS、連線／認證狀態與重新整理。總覽先顯示元件數、部署 revision 與「查看 Sessions」入口；只有後端能在已知範圍內排序時才顯示「最近執行」，並標出 DB、時間窗與涵蓋範圍。
- [x] 桌面採「左側導覽 → 中間清單或工作畫布 → 右側選取項目」。元件很多時清單可搜尋與收合。長內容獨立捲動，麵包屑保留層級。Workflow 的「設計」顯示步驟樹與分支，「執行紀錄」顯示已保存的 Runs，必須選定一筆才著色執行路徑。
- [x] 詳情優先顯示名稱、可複製的完整 ID、狀態與來源，再用頁籤容納定義／設定、關聯、執行紀錄。結構化欄位先行，允許公開的長文或 JSON 可摺疊。資料缺漏要精確到欄位或來源。
- [x] 在窄版維持單一主要任務。側欄可收合，清單可退回，詳情改抽屜或全頁。用**分支容器可用寬度**決定平行節點的欄數，寬度不足時改直排；true/false 與執行順序仍有文字標籤。關閉後回到同一節點、捲動位置與鍵盤焦點。
- [ ] 實作共通導覽。深連結帶工作區代號、view、元件 type/id、db_id、session type/id、run_id 與頁籤等該頁必要欄位，工作區代號由本機已設定的 endpoint 對照。過期 ID 顯示找不到並提供返回入口。測舊 Chat 書籤、新 run 直達、重整及返回原節點。URL 只存可分享的識別與篩選。
  - [x] 最新 Sidebar patch 已為 overview、chat、workflows、agents、tools、runs、data、observability、system 定義 query allowlist；從 Runs 切 Overview／System，或 System 切 Tools，切換後與資料 hydration 完成後都會清除不屬於目的頁的舊 filters。此項只完成 view query state 正規化；workspace endpoint 對照、所有深連結欄位／舊書籤及不存在 ID 的整體回歸仍待驗。
  - [x] 2026-12-05 從 Runs 的 Workflow run 詳情以「View workflow path」前往 Graph，URL 保留 Workflow ID、`db_id`、`session_id`、`run_id`；Browser Back 還原同一筆 Runs session／run 詳情，Forward 回到相同 Graph 深連結。其他頁型與舊書籤尚未因此全部驗完。

以「查看設計，再找一次實際執行」為例，桌面與窄版採下列排列。清單只在選取元件時占用空間。

```text
桌面    全域頁首   AgentOS／連線狀態                         重新整理
        左側導覽 │ Workflows > Software Delivery             │ 節點詳情
                 │ [設計] [執行紀錄]                         │ Testing / factory-09
                 │ 步驟樹、條件、並行群組 或 所選 run 的時間軸 │ 定義、設定、關聯

窄版    選單 → 可搜尋的 Workflow 清單 → 設計（分支及節點直排）
                                         ├ 點節點 → 詳情 → 關閉回原位置
                                         └ 執行紀錄 → 選 run → 時間軸／Trace
```

## 功能清單與逐頁驗收

每項是一個可獨立驗收的頁面或頁籤。「可用」以所選部署、資料庫與使用者的實際回應判斷。F01 的 Overview 已驗 DB reload、canonical URL／Browser Back、逐來源 401／Retry／恢復、成功空 state 的合成 fixture，以及 Approvals／Queue 的實際設定不可用狀態；目前真實部署有近期 sessions，沒有 production empty response 可觀察。F03～F05、F07～F17 的完整交付依各項缺口追蹤；F06 的唯讀 Tools／Skills／Models 目錄、schema、反向查詢及 29/29 runtime components 覆蓋已完成。F02 已於 ChatGPT browser 驗 Agent 與 Team 實際 stream、Team delegation 和保存對話重載。F08 已有明確 UI Workflow create/cancel、保存後 parent identity／狀態與精確 Runs 詳情 reload；PAUSED continue 和 background reconnect UI 仍待驗。F13 原生 Evals 成功空狀態及 Langfuse deterministic／model-backed A/B comparator 均已驗；Testing Agent A/B 已看到實際輸出、scores、provenance、trace 與 AgentOS run links。下方階段表記錄已交付的子項與剩餘驗收。

- [x] **F01 總覽與能力**　工作區名稱、版本、Agents／Teams／Workflows 數量、最近 Runs、需處理項目。各區可獨立重試。

  資料與驗收：AgentOS 清單與 Factory revision 分開取值。點 Workflows 數量進清單，總數與同來源一致。沒有全域 run 來源時以 Sessions 入口交付。待處理數量也須對應已配置的佇列，無來源時說明原因。

  - [x] 3.2.1 Overview 已加入 POC patch。分開載入 AgentOS health、runtime info、白名單化 config、Factory revision 與最近 5 筆 sessions。以 config 回應計算 component counts，Factory revision 獨立顯示。Sessions 使用 `sort_by=updated_at`、分頁上限 5，支援選 DB；各來源有各自的 loading／error／Retry 狀態。沒有全域 Recent Runs API 時顯示近期 Sessions 並提供 Runs 入口。
  - [x] Docker production build、部署及核心 browser 驗收：26 Agents／3 Teams／2 Workflows、AgentOS 3.2.1、Factory revision、1 session DB、近期 5 sessions 都以本機 3.2.1 容器載入。Token 遮罩；無 Token 時 health／info 仍成功，Factory／config／sessions 各自回報 401。資料驗收 image `sha256:8f1269…` 已在 ChatGPT in-app browser 的 375×844 viewport 覆驗 Overview、Runs、Tools、Skills、Models、Observability 與 System；後續 image `sha256:4f57e9…` 加入 sidebar Escape／焦點返回；前一 image `sha256:bab1260…` 加入 endpoint 切換隔離；image `sha256:7809386…` 修正初始化重複請求；image `sha256:3e55f72…` 加入 System 外部服務健康查詢並保留先前行為。Overview document/body 寬 375px、主內容 client／scroll 寬 334px，均無水平溢位。[實作紀錄](agent-ui-implementation-log.md#最新接手點2026-11-22)
  - [x] 精確 session 導覽已加入 POC patch：從 session type 對應 Agent／Team／Workflow ID 為 component ID，將 type、component ID、session ID 與所選 DB 傳到 Runs；session 名稱最多兩行。
  - [x] Docker browser 實驗精確 Workflow session 深連結：選定 session 與其 run IDs 一致，顯示 1 session、1 個 `COMPLETED` run、6 step results／10 executor runs。375px viewport 下 document 寬度等於 viewport。
  - [x] DB selector 切換至 `AgentOS default`：Overview 設 `overview_db=default`；點 `Open session` 後 Runs 移除 `db_id`、保留 `overview_db=default`，仍可載入同一筆 session／run。原選定具名 DB 的 Overview／Runs 載入也已見證。
  - [x] 具名 DB 的 Overview 重整後仍以 `overview_db=<db_id>` 選取同一 DB，重新輸入本機 Token 後五筆近期 sessions、Factory revision 與 component counts 均成功還原。Token 不會在重整後持久化，欄位仍遮罩。
  - [x] Runs→Overview 導覽改成 canonical URL：保留 `view=overview` 與所選 `overview_db`，清掉舊 `session_type`、`component_id`、`session_id`、`db_id`、`agent`、`run_id`。瀏覽器 Back 會恢復原 Workflow session/run IDs、DB 選取與 run detail；重整 Overview 後亦保留 DB 選取。
  - [x] 逐一點擊 Factory revision、Recent sessions、Registered components 的 Retry。無 Token 時三者各自顯示 401；health 與 runtime info 仍成功顯示。依本機授權重新輸入 Token 後三個來源均重新載入成功，錯誤卡不會阻止其他來源顯示。
  - [x] 最新 UI image `sha256:7809386…` 以 ChatGPT in-app browser 在 375×844 與 300×675 覆驗無 Token Overview；兩個尺寸的 `innerWidth`、document `scrollWidth`、body `scrollWidth` 均等於 viewport，health 顯示 OK，受保護來源獨立顯示 401／Retry。截圖於本輪 browser tool output 擷取及目視確認；未存 repo 檔案。
  - [x] 本輪 3.2.1 Overview 窄版與桌面畫面已由 ChatGPT in-app browser screenshot API 擷取並目視檢查；repo 圖檔匯出限制統一追蹤於 V05，不在 F01 重複列待辦。
  - [x] ChatGPT in-app browser 的隔離 Docker fixture 對 `GET /sessions?db_id=default` 回 200／空 `data`；Overview 顯示「No sessions were returned for this database」。這驗證 UI 的成功空狀態，不代表目前真實 AgentOS 有成功空的 sessions 回應。
  - [x] 新增 Pending work sources 卡片，獨立唯讀查詢 `GET /approvals` 與 `GET /queue`、各自提供 Retry，並由 Refresh all 一併重查。Agno 3.2.1 授權查詢回 503 時明確顯示目前設定不可用，不標成空集合；若之後回 2xx，因 OpenAPI 沒有清單 schema，UI 也不捏造待處理筆數。production image `sha256:c2f78c7…` 的 ChatGPT in-app browser 已實際看到 Approvals／Queue 各自 HTTP 503；本輪再按 Approvals 的 Retry，只有該來源的檢查時間更新，Queue 保持原狀。畫面只由 ChatGPT browser screenshot API 擷取至工具輸出，沒有擷取整個桌面；repo 圖片匯出限制見 V05。

- [ ] **F02 對話**　沿用 Agent／Team 切換、新對話、串流、工具事件、引用、可用的檔案與多媒體。已實作 SSE run ID、精確 Runs 深連結、中斷保留已收內容及 Agent／Team Stop。2026-12-07 ChatGPT browser 已驗 Agent／Team Stop、Agent background Resume after reload、saved history reload，以及 87-byte `text/plain` multipart attachment 上傳與已保存 Session metadata 還原。附件 bytes 是否被模型讀取、image／video／audio 播放仍待驗；PAUSED Continue 無現存 fixture。Team tool delegation 及 saved parent evidence 見前次驗收記錄。

  資料與驗收：沿用 fork 的 Chat、SSE 及 session loader。回開已保存對話能還原訊息。只呈現 API 明確提供的公開推理摘要／事件。
  - [x] 2026-12-05 Chat 收到 SSE `run_id` 時保留於 chat URL；訊息下方 `View run … in Runs` 連結會帶入當前 Agent／Team、DB、session ID 與 run ID。切換 Agent／Team、session 或 New Chat 會清掉舊 run link，避免誤開另一個執行。
  - [x] 2026-12-05 Chat Stop 與 AgentOS endpoint 切換會依 active run context 呼叫 Agent／Team cancel endpoint，確認成功後再 abort SSE；共用 store 維持 Chat 與 Sidebar 的 run identity 一致。run ID 尚未到達時才採 local abort 並顯示後端可能持續執行的警告；cancel request 失敗保留串流。
  - [x] 2026-12-05 更新或清除 Token 前沿用同一 active run cancellation；取消失敗時不套用新憑證。未送 run/cancel POST。
  - [x] 2026-12-05 New Chat、元件／mode 選擇和 Session 載入／刪除共用 cancellation gate，避免未完成的 SSE 將後續 chunk 寫入已切換的對話；Session GET 失敗不會提交新 URL 選取。
  - [x] 2026-12-05 Agent 訊息中斷時仍呈現已收到的部分回答與 multimedia/transcript，並附上串流錯誤提示。
  - [x] 2026-12-05 stream POST 錯誤支援 JSON 與純文字 response body，保留 HTTP 狀態碼並限制呈現長度。
  - [x] 2026-12-05 Sessions／Session detail 的過期 GET 忽略舊 response，session scope 改變與 component unmount 會 invalidation；Chat 當前 run 正在建立自己的新 session 時不會被 saved-session GET 覆蓋。
  - [x] 2026-12-05 Agent／Team Chat 可選多個附件、逐一移除，提交時以同源 proxy 轉送 `multipart/form-data` 的重複 `files` 欄位；附檔名一併列在對話 message。
  - [x] 2026-12-05 Session loader 從 AgentOS saved-run `input_media` 還原 user attachment metadata；直接 URL 可呈現既有 image／video／audio player，其他檔案至少保留可辨識的附件資訊。新提交訊息保留選取檔案的 name／MIME／size；production image `sha256:1edacdbaa9b16deb4b0030f2ce79fb2cee49d92d4a997aee69138ccb4e97b3cf` 已 build／部署。未讀取或推測內嵌 media bytes，實際 attachment-bearing Session 的 UI 仍待驗。
  - [x] 2026-12-05 Agent／Team memory SSE events 轉為最新回答旁的即時活動標籤，錯誤／取消／完成即清除；production image `sha256:10312f9…` 已 build／部署，實際 memory event 呈現仍待 run 驗收。
  - [x] 2026-12-05 `RunPaused` 會在 Chat 保留 run context 並顯示可續行訊息；Continue 只在目前 Agent／Team、session、run 和 endpoint 均吻合時出現，提交可選文字後 stream AgentOS continue response。沒有自動續行或送 POST。
  - [x] 2026-12-05 Agent／Team Chat SSE 的 `event_index` 以 endpoint／component／session／run key 存在 tab sessionStorage；網路／server stream failure 後出現 Resume stream，送回最後收到的 0-based `last_event_index` 並接續內容。只在 cursor 可讀時顯示；refresh recovery 與 live resume response 尚未驗。
  - [x] 2026-12-05 `RunContentEvent.content` 按 AgentOS delta 語義原樣 append，normal／continue／resume 三條 stream path 共用增量顯示方式；`RunCompleted` 採完整最終內容。重複文字 delta 不會被 prefix 去重吞掉，image `sha256:155a930…` 已 build／部署。
  - [x] 2026-12-05 Interrupted stream 的 Resume context 在 reload 後由同 tab cursor 和 URL `run_id`／`session`／component 還原；只在 saved Session 最後一組 user／agent messages 都標記相同 run ID 時提供 control，避免把 catch-up events 接到其他 run。Resume 仍需明確按鈕操作，不自動 POST；production image `sha256:50b5df5483d41be65d6b08bcad60714c48aef8d83bfc2cde725f0933fe5fe1b3` 已部署。reload UI 尚待 browser 驗收。
  - [x] Agent Stop live acceptance：ChatGPT browser 明確送出一筆短 Agent run 後立即按 Stop；UI 顯示 `Run cancelled`。點擊精確 View run 深連結並重載 Runs 頁，保存 run detail 仍為 `CANCELLED`，URL 保留 DB filter。修正後 Docker image `sha256:81ea3eab17584f99941e036b91c0f047342c9ab66cbfce530f1b107725bbefc4` build／部署完成。
  - [ ] Team Stop、真實 browser stream disconnect／Resume、reload catch-up、Chat paused Continue、帶檔案提交及 attachment-bearing saved Session 還原仍待 live 驗收；F02 未整體完成。

- [ ] **F03 Agents**　列表可依名稱、ID、模型搜尋（已在最新 image 實作並驗證）。詳情含角色、輸入／輸出、instructions、模型與 provider、tools、註冊 skills、memory、knowledge、history、output schema 等已提供的設定，以及所屬 Team／Workflow。第一版已加入 Factory definition 與完整 AgentOS runtime JSON 摺疊區；Testing Agent 的角色、I/O、Skills、instructions、模型及 runtime tools 已在 Docker UI 驗收。API 未回傳的 Knowledge／Memory 明確標示不可用；Workflow 引用矩陣已唯讀核對，完整設定欄位與失敗隔離仍待續。

  資料與驗收：AgentOS runtime 與 Factory 定義分區載入。以 Testing 對照實際 ID 與兩邊回應，一方 404 仍可看另一方。分辨角色預設 skill、工單提供的 skill 與本次實際讀取紀錄。
  - [x] Image `sha256:c2f78c7…` 的搜尋欄支援不分大小寫、去除前後空白，並比對名稱、ID、model name／ID／provider。ChatGPT browser 375px 實測 `factory-09` 只留下 Testing Agent；模型 `MiniMax-M3.1-Flash` 顯示 26 個 Agent，provider `OpenAI` 亦能找到該組模型元件；切至 Teams 後搜尋欄標籤與清單正確切換，搜尋相同模型顯示 3 個 Team。此子項完成；其他詳情欄位仍待盤點。[驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)
  - [x] 只讀 API audit 核對 Testing Agent 的 Runtime keys 與 Factory fields／2 Skills，並核對 Knowledge Team 的 runtime mode／model／members／tools 與 Factory 4-member definition。AgentOS Agent／Team 詳情不直接提供反向 Workflow links；兩個 Factory Workflow definitions 可由 UI 讀取後安全計算引用關係。
  - [x] Agent 詳情的 Factory Workflow references section 已加入並 build 至 production image `sha256:813fe12…`；ChatGPT browser 以 Testing Agent 驗到 Software Delivery reference。2026-11-22 唯讀覆核兩個 Workflow definitions 均成功載入：26 Agents 中 13 個被引用，3 個 Teams 中 3 個被引用，未解析的 Agent／Team references 為 0。UI 範例只實際開啟 Testing Agent；其餘個別詳情畫面與 definition failure 隔離仍未逐一驗。

- [x] **F04 Teams**　顯示 Team prompt、模型、成員、可用的委派模式、子成員與引用它的 Workflows。點成員進詳情，可返回原 Team。三個 runtime Team 的詳細內容、Workflow references 與 coordinate mode 均已在 Docker UI 驗收；2026-11-22 production image 已於 ChatGPT browser 完成成員→Agent→返回原 Team 的 URL／內容驗收。2026-12-06 ChatGPT browser 的真實 Team run 觸發四次 `DELEGATE_TASK_TO_MEMBER`，保存 parent 為 COMPLETED，Run detail 有 4 tool calls／35 events／8 messages。此部署沒有其他 delegation mode 的 Team，故只記錄實際可用的 coordinate mode。

  資料與驗收：原生 Team detail 加 Factory 成員。測試 Knowledge Team → Research，快速由 Agent 切換 Team 時不閃現舊詳情。已註冊成員與單次實際委派分別呈現。
  - [x] Team 成員點進 Agent 詳情時，`factory_return_team` query 保存來源 Team，`ComponentDetails` 顯示返回按鈕，並能從 URL 還原返回目標。2026-11-22 以 production image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 在 ChatGPT browser 實際完成 Observability Team → `factory-21` Agent → Back to Observability Team；URL 保留／還原 team ID 並在返回時清除 return query。
  - [x] Team 詳情的 Factory Workflow references 已 build 至 production image `sha256:813fe12…` 並與 Agent 共用；ChatGPT browser 驗到 Knowledge Team 的 4 個 members、delegate tool、Software Delivery reference，並由 Research 返回原 Team。2026-11-22 唯讀覆核全部 3 個 Team 與 2 個 Workflow definitions：所有被引用 Team 都能對上 runtime ID，無未解析 reference。隔離 synthetic Workflow fixture 的 Agent／Team 快速切換已於 2026-11-23 驗證。2026-12-07 production browser 又逐一查看三個 Team；每頁皆載入目前的 Factory／runtime details、成員及 Workflow reference，均使用 `coordinate` mode；不同 mode 在本部署沒有可用 fixture。

- [ ] **F05 Workflows**　概覽含 revision、步驟、使用元件。圖與樹狀清單可互切；節點顯示完整路徑、類型、條件、executor、並行成員、前後步驟。長名稱可換行。

  資料與驗收：以原生清單／詳情建立設計樹，Factory 平行補上部署定義。驗收兩個 POC workflow、兩層 false 分支及兩個 parallel 群組。以不同 revision、重試與缺事件的 run 測試圖上著色：需證實同 workflow、對應歷史版本與節點識別；當時定義內名稱唯一才可當識別。每次嘗試或迴圈迭代分別保留。無可靠對應時只畫該 run 的時間軸，缺事件顯示「未取得」。Loop、Router、未知節點可用具名 fixture 驗收。
  - [x] 2026-11-22 對兩個 Workflow 的 AgentOS runtime 與 Factory definitions 做唯讀比對，兩者均回 200。Software Delivery 有 22 個節點、2 個 Condition（各有 true／false branches）及 2 個 Parallel 群組（各 3 個 children）；Continuous Improvement 有 6 個根節點。UI 現在提供 Tree／Graph 切換、分支／並行標籤、所選節點完整 path/type 與可點選的 Previous／Next／parallel sibling 關係。未知 step type 有明確的 `Unsupported step (<type>)` 標籤；此修正已於 image `sha256:d2eb8f…` 完成 production build。
  - [x] 隔離 Workflow fixture 回傳 `loop`、`router`、`custom_step` 三種非原生型別；ChatGPT browser 實際在 Tree 與 Graph 顯示 `Unsupported step (loop)`、`Unsupported step (router)`、`Unsupported step (custom_step)`。這只驗證未知標籤與排版，不代表未知執行語義或子分支可解析。
  - [x] ChatGPT browser 驗到 Software Delivery Graph 的 Readiness `TRUE`／`FALSE` branches、兩組各 3 個平行節點；選取 Code Proposal 時 inspector 顯示 Previous／Next 與 Infrastructure／Integration Proposal siblings 的穩定 path。Tree／Graph 可切換。此為較早 desktop-only 截圖；375px 驗收另列如下。
  - [x] 2026-11-22 ChatGPT in-app browser 以 375×844 隔離 fixture 驗 Graph 的 3 個平行子節點單欄直向排列；每張卡寬 272px、X 座標相同，`innerWidth`／document／body 寬度皆為 375px，無水平溢位。unknown step labels 仍正常顯示。這證明窄版欄數行為，不代表 Continuous Improvement production definition。
  - [x] Tree／Graph inspector 的只鍵盤啟動：Tab 聚焦節點後按 Enter 開啟 dialog；焦點先落在 Close，Tab／Shift+Tab 循環停留在 dialog，Escape 關閉並返回觸發節點。Close 按鈕返回焦點也已驗。
  - [x] 2026-11-23 隔離 synthetic fixture 以 bind-mounted UI source 快速切換 Workflow 的 Alpha Agent → Beta Agent → Gamma Team 詳情；各次均載入目前元件名稱、ID 及 runtime／Factory definition，Team 畫面沒有殘留兩個 Agent IDs 或詳情。Workflow `ComponentDetails` 現依 `${kind}:${id}` 設 React key，避免 effect 更新前沿用舊元件 state。此為隔離合成資料的 UI regression 驗收，不代表 production definition 或歷史 run mapping 已驗。
  - [x] 2026-12-05 production Continuous Improvement Graph 與現有 saved run 已驗：唯一 step name 的 6/6 結果顯示 COMPLETED；Runs → Graph 深連結及 Browser Back／Forward 還原已驗。
  - [ ] AgentOS 未回傳歷史 Workflow definition revision，畫面標示目前 revision；saved result 的巢狀 `steps` 遞迴映射已於 2026-12-07 以一筆 Software Delivery run live 驗證（3/22 nodes、0 ambiguous），但重複 step name、其他 workflow／分支 run 與跨 revision 的對應仍未驗。

- [x] **F06 Tools、Skills、Models**　元件內按工具名稱查看用途、參數 schema 與來源，Skill 可看說明、instructions 與使用它的 Agent，模型可看 ID、provider、可公開參數。支援從目錄反查元件。

  資料與驗收：Factory 反向關聯由後端以完整部署快照產生。測試沒點過的 Agent 也會列入「使用此 Skill」。Runtime 只查過部分元件時標明範圍，工具以 endpoint、所屬元件種類／ID 及工具識別區分。同版同名但 schema 不同的工具應可分別查看。相容 tools 陣列和包在物件內的格式。實際呼叫次數另取 run／trace。
  - [x] Agent／Team 詳情既有 Runtime tools 名稱／說明、Agent Factory Skills 說明／instructions、模型 provider／model；原始 AgentOS runtime 與 Factory definition 各自保留 disclosure。此子項記錄既有詳情頁；完整 F06 目錄覆蓋見下方 29/29 components、108 tools、14 Skills、Models 與反查驗收。
  - [x] Runtime tool `parameters` schema 的可收合 disclosure 已加入 POC patch，沒有 schema 時顯示 AgentOS 未提供。Docker production build、lint／typecheck 與 static generation 成功；live `GET /agents/factory-09` 200，4 個 tools 均帶 `parameters`，schema 有 `type`／`properties`／`required`。
  - [x] 3.2.1 Docker UI 選取 Testing Agent `factory-09`，顯示 4 個 runtime tools 的 schema disclosures；展開 `load_work_item_context` 可讀 `object`、4 個 properties、`required: work_id`。前一版 image `sha256:47aa9b…` 已在 375×844 驗 schema 欄無水平溢位、長內容在自己的 pre 區垂直捲動；`sha256:8f1269…` 驗目錄 375px 版面及來源，後續 image `sha256:4f57e9…` 加入 Sidebar 鍵盤收合；前一 image `sha256:bab1260…` 保留目錄並加入 endpoint 切換隔離。[本輪實作紀錄](agent-ui-implementation-log.md#最新接手點2026-11-22)
  - [x] Docker production build image `sha256:8f126975d3f2ac3f600f30604607996f16c63c2e0edd5054eb835bdac570feff` 的 Tools 目錄實測：AgentOS `/config` 所列 **29/29 components** 成功載入，合計 **108 Runtime tools**。每張卡包含描述、Agent／Team 來源種類與 ID、runtime endpoint、tool identity 及可展開 `Parameter schema`。
  - [x] 搜尋 Testing 來源得到 4 個 Runtime tools；四個 schema 都可展開。`load_work_item_context` 顯示 4 properties，`work_id` 必填；其他三個目前回傳空 properties／required 的 object schema。
  - [x] `/factory/catalog` 以完整 Factory snapshot 回傳 14 Skills、revision、description、instructions 及每個 Skill 的全部 Agent references。`model-usage-cost` 反查出 Optimization／factory-19 與 Cost Control／factory-27；點擊 Cost Control 可深連結並選取正確 Agent。
  - [x] Models 目錄從 `/config.available_models` 顯示唯一模型 `MiniMax-M3.1-Flash`、provider `OpenAI`，並列出 29 個 runtime components 的使用關聯。Agno 3.2.1 的 `GET /models` 回 404，`model` 及其他額外 public parameters 均未由可用 API 回傳，UI 明確顯示未提供，不捏造欄位。
  - [x] `sha256:8f1269…` 的 Tools、Skills、Models 目錄均在 375×844 ChatGPT in-app browser 覆驗；共用主內容寬 323px，長 Skill 與 Agent reference 可在欄內換行，未超出 375px viewport。前一部署 `sha256:bab1260…` 保留相同目錄程式碼。
  - [x] 本輪 Overview、Testing schema、Models、System 375px 及無 Token 401 畫面已在 ChatGPT browser tool output 擷取並檢查。新版畫面尚未匯出為 repo 圖檔；匯出限制統一追蹤於 V05。

- [ ] **F07 Sessions 與 Runs**　依類型、元件、DB、時間及狀態查詢；session 詳情列各 run、公開 state／summary。run 詳情列輸入輸出、時間軸、步驟、工具、錯誤、用量和可追溯的版本。

  資料與驗收：以 DB、session type、session ID 取 runs。fork 的 useSessionLoader 只處理 Agent／Team 並轉成 Chat 訊息，F07 應另保留三種 run 的原始類型、run_id 與 workflow.step_results。依實際契約提供查詢；只在已載入資料過濾的欄位標明範圍。測重整直達、跨頁及同名 session。用有綁 DB 的 Ticket Agent、Team 或 Workflow 驗持久化；其他 Agent 依回應標示可否查歷史。[元件建立](../native_workflows.py) · [AgentOS 入口](../app.py)

  - [x] 3.2.1 Runs 的 session 詳情已加入唯讀 compactions。對既有 Workflow session 呼叫 `GET /sessions/{session_id}/compactions` 得到 HTTP 200 與空陣列，已確認 UI 顯示成功空狀態。[3.2.1 驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)
  - [x] 2026-12-06 若 URL 指定的 session 不在已載入的 Sessions 清單，Runs Explorer 仍以精確 Run ID 查詢並呈現 Run 詳情；不捏造 session／其他 runs，並核對回傳 run、可用的 session 與 component 身分。Production image `sha256:2e09fa231c2edfabb4d63e43ce836499222e5033c72c038077095c94fb595c70` 已部署。ChatGPT browser 已驗 session 命中 Sessions 清單時的 session／run 深連結重新整理還原；session 缺席時的 direct-run fallback 仍待單獨驗收。[驗收證據](agent-ui-verification-evidence.md#2026-12-06-chatgpt-in-app-browser-runs-and-launcher)
  - [x] 2026-12-06 Workflow Runs 也可能存於 `session_type=team` 的 Session row。Runs Explorer 在 Workflow 模式另外合併 Agent／Team Sessions 中 `workflow_id` 相符的列，去重、依建立時間排序與分頁，並說明其儲存類型。唯讀 API 已確認目前 Software Delivery 多列出 6 筆跨型別 sessions，六筆都有可查的 Workflow runs；部署 image `sha256:feb9173d5f89773f1b65db27ba35e99f95b2da43dda9486d26dbfaead3ba2bdc`。[新版驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)
  - [x] 2026-11-22 對既有 Workflow session 唯讀比對 `/sessions/{session_id}/runs` 篩選契約：接受狀態為 `CANCELLED`、`COMPLETED`、`ERROR`、`PAUSED`、`PENDING`、`REGENERATED`、`RUNNING`；`FAILED` 會回 400。`created_after`／`created_before` 要求 Unix epoch 秒，ISO 字串會回 422。UI 已加入本地狀態白名單驗證，並把日期欄位轉為 UTC epoch 秒；production image `sha256:813fe12…` 已包含此修正，後續 image 延續該功能。[API 契約](agentos-api-contract.md#f07-session-run-filter-contract-2026-11-22)
  - [x] ChatGPT browser 的 UI 驗收：`FAILED` 被本地攔截並列出支援狀態，沒有加入 URL filter；`ERROR` 成功回空結果並顯示 no matching runs；台北時間 `2026-11-15 16:00–16:10` 轉為 UTC `2026-11-15T08:00:00Z–08:10:00Z` 並查到 1 筆既有 run。以 `not-a-date` 深連結載入時，無效日期被移除並顯示說明。完整結果見[新版驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)。
  - [ ] 有 compaction 紀錄時，驗證時間、訊息數、壓縮前後 token、封存旗標與關聯 run ID。以 API 回傳的 metadata 為顯示範圍。

- [ ] **F08 Run 操作**　延續原有聊天執行，並提供 Chat Agent／Team run 的 Stop。Workflow launcher 顯示輸入欄位與會啟動工作的影響說明；明確送出後以 run ID 跟進，並依端點提供 stream 中取消、暫停後 continue、背景 run 的 resume。可從唯讀本機目錄選取 work item／scenario；選取內容會放進送出的 `message` 並顯示完整預覽，ID 經 same-origin proxy 白名單 headers 傳入 POC。後端會在 create-run dispatch 前驗證 workflow／work item／scenario；context tool 將 scenario evidence 和 `fixture_id` 分開回傳。`factory_input` 僅提供動態 workflow construction 參數。2026-12-06 PAY-482 ready/create/cancel/reload 與 AgentOS exact-session GET 已驗；2026-12-07 Agent／Team Stop、Agent background resume/reload catch-up 及 Workflow create/cancel 已 live pass。唯讀 census 找到 Agent 19、Team 31、Workflow 74 runs，沒有 PAUSED run；PAUSED Continue 與 Workflow background resume 需相應 fixture 才能驗。F08 維持未完成。

  資料與驗收：Run 可能呼叫模型並執行候選測試。只有明確提交才開始；重載或雙擊不能再啟動一次。背景執行須選用且需要已配置資料庫。逾時／斷線以 exact run ID 查詢或 resume，不自動重送。

  - [x] 2026-12-05 依 live OpenAPI 加入 Workflow run、stream cancel、PAUSED continue 與 resume controls。建立及控制操作用 form-urlencoded 白名單欄位；URL 在取得 run/session ID 後保留該 run，reload 不會自動提交。已用 Docker production build 與部署驗證，沒有實際呼叫任何寫入或 run POST。
  - [x] 2026-12-05 Chat Stop 依 AgentOS OpenAPI 新增 Agent／Team cancel API client；endpoint 切換會先取消 active run，成功才切換並清除該 endpoint 的狀態。Docker production build 通過，沒有實際呼叫 run 或 cancel POST。
  - [x] 2026-12-05 Auth Token 更新／清除會先共用 Chat cancel flow；只有取消成功或本機 fallback 明確完成後才變更 token，取消錯誤會保留當前憑證及串流。
  - [x] 2026-12-05 Chat Agent／Team 收到 `RunPaused` 時提供明確 Continue action，依 live OpenAPI 使用 urlencoded `input`、`session_id`、`stream=true`，`background` 由明確選項控制且預設 `false`；僅續行當前 URL 對應的 exact paused run，可在串流期間 Stop。production build／部署完成，尚未送出 continue POST。
  - [x] 2026-12-05 Agent／Team stream error 後若已收到 `event_index`，可由 Resume stream 明確 POST 到 run resume endpoint，帶入 `session_id` 與最後事件 index；重接可再次 Stop。沒有 cursor 不提供重接入口，不自動建立新 run。
  - [x] 2026-12-05 Chat composer 提供 Agent／Team 背景 run 選項，建立與 Continue 均傳送 OpenAPI `background` 欄位；預設關閉並說明需要元件資料庫。背景 stream 斷線後只重接原有 run／session 與 event cursor，不會重新建立 run。production image `sha256:5b059fe…` 已部署，Next production build、lint／TypeScript 與 static generation 通過；Agent 背景 stream 的直接 API 斷線／重接驗收見下一子項。
  - [x] 2026-12-05 以 DB-backed `sdlc-ticket-agent` 完成一筆短背景 run 的 AgentOS API 驗收：首次 SSE 收到 run/session/cursor 後關閉串流，對同一 run POST `/resume` 收到 232 個 catch-up event frames 及 `RunCompleted`；唯讀 Session runs GET 確認保存狀態為 COMPLETED。沒有建立第二筆 run，沒有送 continue／cancel。這不代表 Chat checkbox 的 browser click 或 Team continuation 已 live 驗。
  - [x] 2026-12-05 New Chat、Agent／Team 模式或元件切換、Session 切換會先取消 active run；刪除目前 Session 需要已收到 run ID 並確認取消成功。
  - [x] 2026-12-06 經 AgentOS API 提交 PAY-482 `ready` Workflow，HTTP 200 並完成 3,755 SSE frames；有 16 個 step start／complete、15 個 Agent completion、1 個 Team completion、36 個 model requests、39 個 tool calls，無 RunError。這驗證真實 run dispatch 與正向 Evidence Gate／Agent／Team path；該次未記錄 IDs，後續另以明確 session 驗收 saved run。
  - [x] 2026-12-06 另以 PAY-482 `stale` 與明確 session ID 執行 model-free short path：9 SSE frames、1 個 WorkflowStarted identity 與指定 session 相同；唯讀 Sessions GET 回 200，查回 COMPLETED run 與 2 step results。只驗明確 session 的兩步短路路徑。
  - [x] 2026-12-06 exact-session Runs GET 可取得 ready parent；原先 Workflow list 未顯示該列是因為 AgentOS 依 `session_type` 篩選，而 42 個 Workflow run sessions 中有 10 筆存在 `session_type=team` 的 rows。ChatGPT browser 現在顯示 Software Delivery 合併後 22 筆／5 頁，跨型別 Team session 的 Workflow run 可列出並載入明細；選取的 session／run URL 重新整理後會自動恢復 Run detail。沒有保存 ID 或內容；更早那筆未記錄 ID 的 parent 仍無法事後逐筆配對。
  - [x] 2026-12-06 browser-originated PAY-482 `ready` Workflow create/cancel 已保存為 `CANCELLED`；Agent Chat 另以 Stop 建立並取消一筆 run，精確 Runs 深連結 reload 顯示 saved `CANCELLED`。這些驗明確提交、保存與取消，不表示 Workflow／Agent／Team Continue 或背景 UI reconnect 已驗。
  - [ ] F08 剩餘 live lifecycle：須有確實進入 PAUSED 的 Workflow／Agent／Team fixture 才能驗 Continue；須控制 browser tab 在 background run 中斷，才能驗 UI Resume/catch-up。現有直接 AgentOS background resume probe 不代替 browser UI 驗收.

- [ ] **F09 Knowledge／RAG**　可用 knowledge instance、內容清單、來源、索引／處理狀態、metadata、最後更新。若支援檢索，再加查詢與結果來源；元件頁可連回對應 knowledge。

  資料與驗收：核對 Knowledge 設定與原生 content／search 能力。已配置但空、未配置、沒權限各有不同畫面；檢索引用要可回查同一文件。

- [ ] **F10 Memory、Learnings**　兩個分頁，分別顯示使用者記憶與學習紀錄，欄位含可見範圍、摘要、來源與更新時間；session state 放在 F07。

  資料與驗收：本 POC 使用共享 OS key，依 DB 與 user_id 縮小清單只代表資料過濾。單人基線測有資料、空資料、缺憑證。將來若要開放多人，須先有後端綁定的獨立身分，再測以 A 的身分直接查 B 的清單及詳細 ID 均遭拒。名為 Memory／Knowledge 的 Agent 也要依實際設定判定能力。[POC 的認證限制](../README.md#operations-and-limitations)

- [ ] **F11 Traces**　由 run 前往 trace，顯示 span 樹、父子關係、工具或模型、延遲、錯誤與可公開的輸出。外連 Langfuse 時保留相同 trace。

  資料與驗收：分別標示原生 Traces 和 Langfuse OTel。[實驗 runner](../native_experiment_run.py) 對 Agent／Workflow 成功呼叫會記錄 agno_run_id、session_id、trace_id；[一般 demo](../native_demo_run.py) 沒有保存同樣的映射。正例選有確切配對的紀錄，反例用同 session 內兩筆 run；只有 session 或情境相符時，列為「此 session 的相關 traces」，不自動開其中一筆。

- [ ] **F12 Metrics／成本**　既有頁使用 3.2.1 仍提供的 `GET /metrics`，依日期、DB 與可選資料表顯示每日 run／session 數，以及回傳的 token／model 彙整。新增的 AgentOS operational metrics 卡涵蓋 latency、models、runs、sessions、tokens、users；其中 5 個端點目前有資料，users 端點明確回報未配置原因。已依 API `total_runs`／`success_rate` 顯示推算失敗率並驗到 0% 失敗、零 runs 的 N/A、明確的 0 token、缺失 token 欄位時不呈現部分總和，以及隔離 fixture 的 0% success／100% failure；真實 failed run 樣本仍待驗。AgentOS 3.2.1 原始碼確認 `/metrics` 對日日期使用 `>= starting_date`／`<= ending_date`，`/os/metrics/*` 也以兩端 inclusive 的 UTC calendar dates 解析；單日範圍已在 browser 實測。成本欄位未由 3.2.1 API 提供，UI 明確顯示未提供、不估算。[3.2.1 inventory](agentos-api-openapi-3.2.1.md)

  - [x] `/os/metrics/latency|models|runs|sessions|tokens|users` 以唯讀 GET 實查；傳日期區間，支援 DB 的端點另傳所選 `db_id`。本部署 latency／runs／sessions／tokens 各回 8 筆日資料、models 回 1 筆，users 回 503 `User metrics not available: pass a user_directory to AgentOS to enable this feature.`
  - [x] Observability → Metrics 加入六張彼此獨立的 operational metric 卡，每張各有來源、loading／error／Retry；僅呈現白名單化彙總欄位，不顯示個別 user records、不推算 cost。ChatGPT in-app browser 375×844 實測成功資料與 Users 未配置錯誤狀態；新版 image `sha256:8f1269…`，無頁面水平溢位。
  - [x] Image `sha256:c2f78c7…` 新增 Runs failure-rate 欄位，僅在 `total_runs > 0` 且 `success_rate` 是 0–100 的有限數值時以 `100 - success_rate` 計算；0 runs 顯示 `N/A`。ChatGPT browser 375×844 單日 `2026-11-17` 實回 1 run／100% success／0% failure；單日 `2026-11-18` 成功空結果顯示 0 runs／N/A。`GET /metrics` 的 11/17 token summary 明確為 0，保留 0 而不顯示缺值；日期列直接呈現 API 日期字串，預設七日範圍採 browser local calendar。當時尚未檢查日期邊界與失敗／缺欄位 fixtures；日期 inclusive 規則與後續合成 fixture 驗收見本節下一子項。真實失敗 run 和 cost 欄位不可用。首次 Metrics 頁的 DB options 載入顯示 generic `Failed to fetch`，按 Refresh 後 `/config` 資料庫選項成功出現；未將此視為注入斷線測試。
  - [x] 2026-11-22 Docker mock Metrics fixture 刻意省略兩筆 daily rows 的 `token_metrics.total_tokens`，375px ChatGPT browser 顯示 `Incomplete`、不加總 partial total，並逐列標示 `Not returned total`；`/os/metrics/runs` fixture 回 2 runs／0% success，UI 顯示 100% failure。Users fixture 503 仍獨立顯示。此為合成狀態呈現驗收，不是真實失敗 run。日期 inclusive 規則以同版 AgentOS source 的範圍比較與 `_window` 實作確認；見驗收證據。

  資料與驗收：每個指標記錄時間窗、時區、資料範圍、單位及來源。以相同範圍的完整 runs 算失敗率；部分 traces 只能顯示該樣本的延遲。父子 spans 共用用量時僅計一次。runner 的 cost 為 null，保留「未提供」。測零筆、部分資料與真的零成本三種情況。

- [x] **F13 Evaluations／實驗**　原生 evals 與 POC 的 Langfuse datasets／A/B 各有入口。可按案例比較 A、B、實際輸出、分數、評分理由、版本及 trace。

  資料與驗收：使用 Langfuse dataset run 取得 A/B 結果，依 dataset、item、split、比較維度與對應試次配對，列出不相符的案例／程式／模型版本，缺一側則保留單側結果。Agent 或 Workflow 有回傳才連 Agno run；review-gate 是本機 gate 評估，可以只有實驗 trace。開放的案例輸入與評審答案各自授權，聊天與執行輸入不帶 holdout 答案。[A/B 規劃與現況](langfuse-ab-evaluation.md)
  - [x] 新增 Observability → Evaluations 唯讀頁：`GET /eval-runs` 支援所選 DB、evaluation type、component type／ID、model ID 與分頁；清單可用 `/eval-runs/{id}` 載入詳情，輸入及結果 JSON 預設收合。頁面不提供 eval create／run 動作，也不製造分數。
  - [x] 在本機 AgentOS 3.2.1 對所選 DB 實查 `GET /eval-runs?limit=10&page=1` 為 HTTP 200、0 筆，meta 為 page 1／total_count 0／total_pages 0；ChatGPT in-app browser 顯示成功空狀態、1 頁、Token 遮罩。生產 build／部署 image `sha256:9d41d8585e5e3828a11217bd638589789df10529278eb06539001f8ceb20f245` 已在該頁確認 Filter 為深色 outline。
  - [x] 2026-12-07 部署 read-only A/B runs list/detail API 與 paired comparison UI，提供 URL run selection、item pairing、score/comment、provenance、trace／Agno run links、缺一側保留和數值／類別摘要；最新 production image `sha256:eace7623811bd9d1287693f7714a483b42106cf8435432e70e51cc8b2a75d7c6`。ChatGPT in-app browser 已驗到非空 paired A/B 案例與新版 provenance 摘要／JSON disclosure。
  - [x] 2026-12-07 在 `agno-factory-testing` development split 完成 model-backed Testing A/B；A、B 各 2 cases，清單與兩筆詳情均回 HTTP 200，兩側輸出狀態皆為 `COMPLETED`，各有 2 個 score／trace／Agno run／session links。兩側 `finding_correct` 對兩案皆為 1.0；UI 可展開實際輸出及開啟 trace／AgentOS run。原生 `/eval-runs` 仍是成功空結果，與 Langfuse dataset 評分分開呈現。只有一次、兩個 development cases，採用決策仍需更多重複和案例。

- [ ] **F14 Approvals／HITL**　列待處理、已處理、發起者、動作、依據與關聯 run。Agno 原生可續跑的 paused run 與 POC 業務審查各有狀態文字。

  資料與驗收：① POC 的 `READY_FOR_HUMAN_REVIEW`、`released=false` 為唯讀業務結果。② 初始 3.2.1 AgentOS 未傳入 top-level DB，故中央 Approvals 路由 disabled；2026-12-06 已傳入既有 PostgresDb，現在 `/approvals` 為可用的 paginated route。③ v3 Workflow HITL 使用 `HumanReview`。原生 paused run 依 Agent、Team 或 Workflow 各自的 `continue` request schema 補交所需資料，可能沒有中央 approval ID。P3 對後兩種操作分別驗能力、身分、最新狀態與結果。[3.2.1 inventory](agentos-api-openapi-3.2.1.md) · [v3 升級紀錄](agno-3.2.1-upgrade.md#官方升級依據與已知-breaking-changes)
  - [x] System 加入唯讀 `GET /approvals` 狀態檢查，不讀取 approval records。使用者在 image `336c9a8…` 的 ChatGPT browser 輸入 Token 後 UI 顯示 HTTP 503；image `3e55f72…` 的無 Token 狀態顯示 HTTP 401／需驗證；2026-11-22 production image `0052fa5430b7…` 授權覆驗仍為 503。沒有中央 approval records 清單，不顯示虛構的空列表；單路由 Recheck 已單獨驗過。
  - [x] 2026-12-06 以 top-level `db=db` 啟用 AgentsOS Approval API；authenticated `GET /approvals?limit=1&page=1` 透過 AgentOS 與 UI proxy 均回 200、`data: []`。System Explorer 現有唯讀 Approval summaries、分頁、狀態與建立／解析時間投影；不渲染 context、requirements 或 tool arguments。
  - [ ] 目前沒有中央 approval records；最新 browser 空列表畫面與任何真實 approval 欄位／決議流程尚未驗。不得建立或 resolve approval 來充當 fixture。

- [ ] **F15 Schedules**　可讀取時展示目標、週期、時區、啟用狀態、最近／下次執行與 run history。從某筆歷史執行連到 F07。

  資料與驗收：初始快照因 top-level DB 未配置而 disabled `/schedules`；2026-12-06 傳入 `db=db` 後 list/detail/history routes 已啟用。Scheduler 背景執行仍關閉；UI 不會因此啟動既有排程。
  - [x] System 加入唯讀 `GET /schedules` 狀態檢查，不載入 schedule records。使用者在 image `336c9a8…` 的 ChatGPT browser 輸入 Token 後 UI 顯示 HTTP 503；image `3e55f72…` 的無 Token 狀態顯示 HTTP 401；2026-11-22 production image `0052fa5430b7…` 授權覆驗仍為 503。排程資料與時區尚無法從此部署讀取。
  - [x] 2026-12-06 `GET /schedules?limit=20&page=1` 與同源 UI proxy 均回 200、0 筆。System Explorer 已加入唯讀欄位摘要、分頁及使用者點擊後載入最近 10 筆 run history；只顯示狀態、時間與可建立的 F07 Run deep link，不顯示 schedule payload 或 run input/output。
  - [ ] 沒有 schedule records／history；最新 browser 空狀態、真實時區、最後執行時間與 run history link 尚未驗。沒有建立、啟用、停用或觸發 schedule。

- [ ] **F16 系統與整合**　部署版本、已註冊元件、DB 顯示名稱、可用模型、MCP／介面、gateway、Backstage、報告、Langfuse 連結；每個功能列支援狀態、依據與最後檢查時間。

  資料與驗收：讀原生 `/health`、`/info`、`/config`、Factory revision 和白名單整合設定。3.2.1 的模型摘要來自 `/config.available_models`，舊版相容才查 `/models`。外部網址用宿主機可開啟的地址，本 POC gateway 的 `/report` 可作報告入口。[3.2.1 驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification) · [服務與報告](../README.md)
  - [x] image `sha256:89cd59f…` 提供 Langfuse app／health、Gateway health／PAY-482 report、Backstage Catalog 直接連結。image `sha256:3e55f72…` 另由 Agent UI server 對 Docker Compose 網路上的 Langfuse `/api/public/health`、Gateway `/health`、Backstage `/healthcheck` 做唯讀 GET；UI 顯示各 HTTP status 與最後檢查時間，不讀取回應本文，並有 Refresh all／Retry。較新 image `0052fa5430b7…` 保留這些能力並包含 Team state 修正。
  - [x] ChatGPT in-app browser 的桌面覆驗顯示三項外部端點均為 HTTP 200。這些狀態只代表 Agent UI 容器到健康端點可達；Langfuse project／trace 關聯未驗，Backstage Catalog Graph 由獨立 Guest 瀏覽器驗收，Backstage Catalog API 未登入時回 401。
  - [x] 歷史 System checkpoint：使用者在 ChatGPT browser 輸入 Token 後，System 顯示 health OK、26 Agents／3 Teams／2 Workflows、Factory revision、1 session DB、1 model、0 interfaces。`/approvals`、`/schedules`、`/components`、`/queue`、`/service-accounts` 為 503，`/registry` 為 200；Token 遮罩。Image `336c9a8…` 完成授權資料驗收，image `3e55f72…` 加入單路由 Recheck；image `0052fa…` 的授權 Registry records 驗收見下方 F17／V04，後續部署與本輪覆驗見 V04。
  - [x] 2026-11-22 System Explorer 已把 Retry 縮小至來源群組：Deployment 只重查 health/info，Factory revision 只重查 revision，config/model cards 只重查 `/config`（缺 model list 時才 fallback `/models`）；成功資料在其他來源錯誤時保留，Deployment 會顯示 `/info` 失敗。DB name 若與 ID 相同會說明「顯示名稱與 DB ID 相同」，不重複列出相同字串。前一 production image `sha256:813fe12…` 含此功能；現行 image `sha256:1d2e02e…` 已部署。ChatGPT browser 的 dev UI 驗到 health／Registry 資料及 Approvals 單卡 Retry；mock 已驗可重試錯誤，真實外部 API 故障隔離仍待驗。
  - [x] 2026-11-22 以獨立 Docker network 讓 Langfuse／Gateway／Backstage service names 不可解析，AgentOS 則指向隔離 mock。ChatGPT in-app browser 的 System 顯示三個外部項目皆 `UNREACHABLE`／整卡 `ERROR`；Deployment、Registered components、Factory revision、Session storage、Registry 等 AgentOS 卡仍維持已載入。按外部 Retry 後三個項目的檢查時間更新、失敗仍局部保留，其他 AgentOS 資料不重載或清除。只讀故障注入未停止 production 或外部服務；截圖在 browser tool output，未擷取整個電腦。細節見[驗收證據](agent-ui-verification-evidence.md#2026-11-22-f16-isolated-docker-network-outage-check)。
  - [ ] F16 尚待核對 Langfuse trace 與 AgentOS run 的關聯。DB 顯示名稱已由 `/config.session.dbs[].domain_config.display_name` 投影到 System；目前唯一 DB 的 `display_name` 恰與 ID 相同。Backstage Graph 已以 `system:default/ai-factory` 為根顯示實際 Catalog nodes／relations。Langfuse project API 有 1 個 project；2026-11-22 最新唯讀觀察為 14,763 traces，10 筆抽樣均未見 AgentOS run/session 關聯欄位。外部健康／trace 數量不等於配對驗收。限制見[驗收證據](agent-ui-verification-evidence.md)。

- [x] 2026-11-22 用 production image ID `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 於 ChatGPT browser 覆驗授權 System：health OK、Agno 3.2.1、26 Agents／3 Teams／2 Workflows、1 session DB、1 model、0 interfaces；Approvals／Schedules／Components／Queue／Service Accounts 為 503，Registry 200／69 records。Token 遮罩；Langfuse／Gateway／Backstage 仍僅 health 200，不推論專案或 trace 關聯。

- [ ] **F17 進階能力盤點**　將目前版本其餘 OpenAPI tags 分配到上列頁面。例如元件 registry／Studio 版本資料、模型／資料庫管理、服務帳號與權限、其他介面或遠端元件。SDK 特性如 guardrails、hooks、重試或 reasoning，放在所屬元件設定或公開事件。

  資料與驗收：每個未納入首版的家族在系統頁寫明「需配置」「版本未提供」「權限受限」或「本期只讀」。未透過 API 暴露的 Python 設定需由後端明確選欄輸出。
  - [x] System 加入 `/components`、`/queue`、`/service-accounts`、`/registry` 的唯讀 HTTP status checks；不讀取 records 或 credentials。image `3e55f72…` 無 Token 時六路由均顯示 401；授權的 production UI `0052fa5430b7…` 對前五路由回 503、Registry 回 200。新 image 的 Approvals Recheck 只更新該列時間，另外五列時間不變，驗證單一路由重查相互獨立。
  - [x] 2026-12-06 AgentOS 管理 routes 以 PostgresDb 啟用；`/components`、`/service-accounts`、`/queue/stats` 回 200 且目前無 records／queue jobs。Agent UI Queue capability probe 已由不存在的 `/queue` 修正為 `/queue/stats`；System 新增 safe aggregate counts，不讀 queue job records。
  - [x] 新增 System → AgentOS registry records 唯讀頁：`GET /registry`、resource type／name 篩選、分頁、URL query state、Retry 與白名單 metadata 摘要；不提供寫入或 DB 篩選。已授權 API 與 production browser 都驗到 69 筆（26 agents、3 teams、2 workflows、27 tools、9 functions、1 model、1 db）；UI 69 筆／7 頁，page 2 載入不同清單、`team` 3 筆、`Governance` 1 筆、Clear 還原 69／7。畫面不保存 Registry names／IDs。
  - [x] 3.2.1 initial live OpenAPI inventory（2026-11-22）記有 94 paths／135 operations／164 schemas；目前 operation inventory 已刷新為 117 paths／149 operations／196 schemas，詳見[目前版 API inventory](agentos-api-openapi-3.2.1.md)。
  - [x] 已對 FileSystem 4 個 GET、Media 1 個 GET 做授權取樣；`factory-09` 沒有 FileSystem，四路由均回 404；Media storage 未配置，回 503。未指定 filesystem scope 的 `/filesystem/files` 回 200／空陣列，不可當成已配置空資料。結果記於[API 契約](agentos-api-contract.md#321-live-tag-family-routeconfigauthdata-crosswalk-2026-11-22)。
  - [x] 2026-11-22 bounded GET sweep 執行完成：70 個 OpenAPI GET 中抽查 62 個，狀態為 40×200、13×404、3×422、6×503；精確補查既有 Agent／Team／Workflow session、runs、previews、detail、checkpoints 及 Sessions page 1／2／999。此項表示有界取樣已執行，不表示 operation-level audit 全面完成；見[API 契約](agentos-api-contract.md#bounded-live-get-sweep-2026-11-22)。
  - [ ] 完整 runtime 取樣仍缺 8 個可能回傳 file／content／media bytes 的 GET、其餘 query／DB／pagination 邊界、非空 Trace／Eval detail 與已配置 Knowledge／FileSystem／Media fixture。Generic 404／422 不推論端點停用或資料不存在；管理操作沒有送出。這些缺口仍由 P0.3 追蹤。


## Agno 3.2.1 API 契約

- [x] 已保存 3.2.1 Docker 部署的 [OpenAPI 清單](agentos-api-openapi-3.2.1.md)。以下依功能摘錄與本計畫相關的路由。OpenAPI 的 security 與 schema 欄位是契約宣告，實際授權、配置與資料狀態另見 [3.2.1 HTTP 驗證](agentos-api-contract.md#321-live-contract-checks)。
- [x] 歷史比較資料仍可查閱。2.9.0 離線 probe 為 72 paths，後續 2.9.0 Docker 快照為 75 paths／112 operations。[歷史 API 快照](agentos-api-contract.md#historical-openapi-operation-inventory-agno-290)

| 功能家族 | 3.2.1 部署契約摘錄 | 接手時如何使用 |
| --- | --- | --- |
| 元件、模型與系統 | `GET /agents`、`/teams`、`/workflows` 及其詳情，`/registry`、`/health`、`/info`、`/config` | 由原生步驟與 Factory 同一部署定義呈現 Workflow。缺少可對齊的節點識別時分開展示。模型由 `/config.available_models` 提供，已實測 `/models` 回 404。 |
| 執行歷程 | `GET /sessions`、`/sessions/{session_id}/runs`、`/sessions/{session_id}/runs/{run_id}`、`/sessions/{session_id}/compactions`。各元件另有 runs 與執行操作路由。 | Sessions 依 `type`、`component_id`、`db_id` 及 `page`／`limit` 查詢。Session runs 契約列出 `status`、`limit`、`before_run_index`、`after_run_index`。實作分頁前核對邊界及排序。Compactions 已驗 HTTP 200 空資料。 |
| 資料 | `GET /memories`、`/memory_topics`、`/user_memory_stats`、`/learnings`、`/learnings/users`、`/knowledge/config`、`/knowledge/content`，另有 `POST /knowledge/search` | 核對 DB、Knowledge instance、分頁及實際資料。Knowledge config/content 宣告 `db_id`／`knowledge_id`。Search 契約宣告 request body，使用者送出查詢時才呼叫。匯入與重建索引走各自操作。 |
| 觀測與實驗 | `GET /traces`、`/traces/{trace_id}`、`/traces/filter-schema`、`/trace_session_stats`、`/metrics`、`/os/metrics/*`、`/eval-runs`，另有 `POST /traces/search` | `/traces` 可依 `run_id`／`session_id`、時間與 `db_id` 查詢。原生 Trace 與 Langfuse 分別核對。既有 `/metrics` 用 `starting_date`／`ending_date` 查日彙總。Eval 清單按契約支援元件、模型、類型與分頁。 |
| 營運與管理 | `/approvals`、`/schedules`、`/components`、`/service-accounts` 與 `/queue/stats` 已在 2026-12-06 配置 DB 後驗到授權 GET 200。Queue jobs 於 2026-12-08 驗到一筆。 | 依回應呈現空資料、限制與錯誤。Schedule 路由可讀，scheduler 背景執行仍關閉。DB 遷移使用既有維運流程。 |
| Factory 與外部資料 | POC 自訂 `GET /factory/revision` 及 `/factory/workflows/{id}`、`/factory/agents/{id}`、`/factory/teams/{id}` | Factory 路由從已部署 registry 讀取並套用白名單與認證。Langfuse、工單與報告依 POC 各自的整合來源確認。 |

## 實作順序與交付條件

### P0　讓這個 POC 的能力與建置可以重現

- [x] **P0.1 保存 2.9.0 歷史起跑點。** Compose project 為 `agno-factory-local`，Agent UI／AgentOS／Langfuse 的宿主機 ports 為 3000／7777／3001。起跑時所有長駐服務已退出。舊 image 中 Agno 是 2.9.0，Langfuse Python 套件未安裝。當時的 UI commit、registry revision、image ID 與檢查命令見[實作紀錄](agent-ui-implementation-log.md#2026-11-21-起跑基線)。
- [x] **P0.2 把 UI 修改留在 POC，固定已驗版本。** [Dockerfile.ui](../Dockerfile.ui) 固定 fork commit `817a009b3d7e407b17b48872f5bbf1c5055b5955`、安裝 frozen lockfile 並套用 POC patch。AgentOS 由 [requirements.txt](../requirements.txt) 和 [requirements.lock](../requirements.lock) 固定為 3.2.1。兩個 3.2.1 環境使用的 image 均已成功建置。預設 Compose 使用公開 AgentOS image，本機 build 需加上 [build overlay](../docker-compose.build.yml)。日常 UI 迭代另有 [bind-mounted dev overlay](../docker-compose.ui-dev.yml)，掛載工作樹 `src/` 並以 Next dev server 熱更新；此流程 typecheck 通過，但 dev log 出現 Watchpack `ENOMEM` 掃描警告，需留意本機資源下的監看穩定性。最後驗收 production build 已於 2026-11-23 完成，部署 image `sha256:1d2e02e…`。[實作紀錄](agent-ui-implementation-log.md)
- [ ] **P0.3 建立部署契約與逐頁驗收對照（operation／schema／tag mapping 已完成，runtime sampling 擴充但仍部分完成）。**
  - [x] 從運行中的 AgentOS 3.2.1 擷取 live OpenAPI，共 94 paths／135 operations；記錄方法、參數、schema refs 與安全宣告。[3.2.1 inventory](agentos-api-openapi-3.2.1.md)
  - [x] 補上 `/info`、`/config.available_models`、`/models` 404、Factory revision 及 Workflow session compactions 的執行結果。[API 契約與 HTTP 驗證](agentos-api-contract.md#321-live-contract-checks)
  - [x] 對已操作的唯讀路徑記錄實際狀態與資料：Overview 的 health/info/config/revision/sessions、Factory catalog、Tools／Skills／Models、三類 Sessions／Runs、Memory／Learnings／Knowledge、Traces／Metrics、compactions，以及 Factory detail。已在各 checkpoint 註明路由存在、實際授權結果、已配置情況與回傳是否有資料；本輪補驗無 Token 下 System 保護來源的 401 和 Overview 三來源 Retry。
  - [x] 2026-11-22 targeted read-only GET audit 補記 `/approvals`、`/components`、`/queue`、`/schedules`、`/service-accounts` 的授權後 503，以及無 Authorization 時 401；同時核對 Registry pagination、empty eval/trace/memory/learnings、Knowledge 無 `db_id` 時 503／選定 DB 時 404、filter schemas 與 metrics status。分組結果與實際筆數見[3.2.1 API 契約](agentos-api-contract.md#321-targeted-read-only-get-audit-2026-11-22)。這仍不是 135 operations 的完整逐項 runtime 驗證。
  - [x] 2026-11-22 supplemental safe GET audit 覆蓋 Agents／Teams／Workflows list/detail、三類 session/detail/run/preview、Agent／Team checkpoint 與 snapshot、三類 compactions、metrics refresh status、Evals 空清單及未知 detail 404。Workflow run sample 有 6 step results／10 executor runs；Agent／Team／Workflow compactions 都是成功空集合。只保存 status／aggregate counts／欄位形狀，不記錄本機 record IDs 或內容。[補充 runtime samples](agentos-api-contract.md#additional-authenticated-read-only-runtime-samples-2026-11-22)
  - [x] 2026-11-23 重啟後對目前 DB 的 47 個現有 sessions 全部請求 runs list GET，47/47 回 200；7 Agent／11 Team／29 Workflow。3 個多 run Agent sessions 的 index 連續，`limit=1` before／after cursor 邊界 3/3 通過。Team child runs 以 `meta.total_count` 區分。僅證明當時單一 DB 的既有記錄；詳細 aggregate-only 結果見[API 契約](agentos-api-contract.md#2026-11-23-session-run-cursor-audit)。
  - [x] 已完成 OpenAPI operation／schema／tag-family 靜態 mapping：94 paths／135 operations、164 schemas、21 個標準 tags 及 5 個無 tag 的 Factory extension operations；每項有 method、參數、schema refs、安全宣告與功能家族對應。[API 契約 crosswalk](agentos-api-contract.md#321-live-tag-family-routeconfigauthdata-crosswalk-2026-11-22)
  - [x] 2026-11-22 另以唯讀 AgentOS request 驗證 F07 run filter：七種合法 status、`FAILED` 的 400，以及日期參數須為 epoch seconds；對應 UI 驗證與契約已加入 [F07 contract](agentos-api-contract.md#f07-session-run-filter-contract-2026-11-22)。
  - [ ] Runtime 認證、DB、分頁與錯誤抽查尚未逐 operation 完成。2026-11-22 bounded sweep 對 70 個 OpenAPI GET 中 62 個作授權取樣；8 個可能回傳 content/file/media bytes 的路由跳過。掃描結果與 generic unknown IDs／cursor 的限制見[API 契約](agentos-api-contract.md#bounded-live-get-sweep-2026-11-22)。針對既有 Agent／Workflow session 的 list、runs、preview、detail 與 checkpoint 做了精確補查；另對 Sessions、Memory、Learnings、Evals、Traces、Registry 用 `limit=1` 抽查 page 1／2／999。仍缺已配置 Knowledge source/files、非空 Trace／Eval detail，以及完整 GET surface 的 query／DB／pagination 組合；逐頁仍區分「路由存在／已配置／允許讀取／有資料」。啟動頁只探測白名單內的輕量讀取；知識搜尋、指標重算、評估與執行由使用者明確操作。
- [ ] **P0.4 保護資料來源（部分驗收）。** 單人 POC 第一版沿用記憶體中的 runtime Token。已移除 Compose／Dockerfile 公開 key 注入，掃描確認靜態產物不含 `.env` OS key；本機 Agent UI 的已授權 Token 輸入、遮罩顯示、重載清除與無 Token 401 已驗。Same-origin proxy 使用 server-only `AGENTOS_URL`；目前 production image `sha256:1d2e02e…` 未含 proxy Token fallback，Docker 內 `/api/agentos/health` 回 200、無授權 `/api/agentos/config` 回 401。dev 驗收期間的臨時 auth fallback 與容器已移除。Endpoint 切換 abort／清除快取與 synthetic stream 延遲 callback 行為已驗；Overview DB A→B 舊回應隔離也以 mock 驗收。這些不證明真實 AgentOS／模型 stream 的 TCP 中止或 request-log UI／紀錄隔離，仍待驗。Langfuse 私鑰只在後端使用。
- [x] **P0.4 前一 production checkpoint 覆驗。** Docker CLI 確認當時的 `factory-agent-ui` 執行 image ID `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967`；ChatGPT browser 顯示授權 Registry 結果及 3 Teams，包含 `setTeams(teams)` 初始化修正。Token 仍只在記憶體中並以遮罩顯示。該 image 先後由 `sha256:337b6ded…`、`sha256:c2f78c7…` 取代；真實 stream abort 與 request-log 隔離仍未完成。
- [x] **P0.5 移植三條 Factory 路由。** 局部適配 [app.py](../app.py)，保留既有 work-item middleware、Langfuse 和 Reviewer 流程。以 registry.load() 已選定部署快照為準；Docker 驗證無 Token 401、已知 ID 200、未知 ID 404、revision 一致及白名單回應未含環境值、DSN、憑證標記或內部路徑。結果見[實作驗證紀錄](agent-ui-implementation-log.md)。

### P1　先交付一條能走完的查看路徑

P1 的 Workflow／Agent／Team 故事與 Runs 窄版截圖是 2.9.0 的驗收紀錄。3.2.1 升級時複驗了 Workflow Run 與 compactions 空狀態。跨元件與 DB 的 Runs 深連結反例、網路復原及新版窄版仍有待辦。[驗收證據](agent-ui-verification-evidence.md)

- [x] **P1.1 系統與殼層及詳情錯誤降級。** 第一輪 UI 保留 fork 的 Chat、Agents、Teams、Workflows。WorkflowExplorer 將原生清單與 Factory revision 分開請求，先呈現原生 Workflow 再補 Factory 設計；Agent／Team 有兩種原始 JSON disclosure；Docker production build 與瀏覽器正常路徑通過。使用本機合成 fixture 分別注入 Factory definition 404 與 AgentOS runtime detail 404；成功的另一來源仍可見，點 Retry 只重送失敗來源。這驗證 UI 局部降級，不代表真實部署對未知 ID 的 runtime response。[實作紀錄](agent-ui-implementation-log.md)
- [x] **P1.2 第一個驗收故事。** 從 Software Delivery → Parallel Verification → Testing Agent 詳情，查看角色、完整 ID、模型、runtime tools、Skills 與 instructions；第二條從 Continuous Improvement → Observability Team → 成員 Agent 詳情，查看 Team mode、members、runtime tools 與兩種 JSON disclosure。26 Agents、3 Teams、2 Workflows 已由 Docker UI 載入；截圖與窄版數據見[驗收證據](agent-ui-verification-evidence.md)。
- [ ] **P1.3 接通 F07（首輪三類唯讀 Runs、DB selector、filter 與基本深連結已驗，完整 F07 仍進行中）。** Docker UI 的 Runs 工作區支援 Agent／Team／Workflow 三種 session type，按類型載入元件、Sessions 分頁、該 session 的 Runs 與單筆 run detail。AgentOS `/config.session.dbs[].db_id` 與元件回應的 `db_id` 供 Database selector；`AgentOS default` 會移除 URL filter，具名 DB 經 `db_id` 過濾。375px 驗到 7 筆 Agent sessions（抽樣 run `COMPLETED`、6 messages、2 tool calls）、Observability Team 1 筆 session／5 筆 runs，以及 Software Delivery Workflow 13 筆 sessions／每頁 5 筆／共 3 頁；翻頁仍可載入 Runs。Governance Team 的 0 筆成功回應顯示空狀態；無 Token 顯示 401／Retry。Runs URL 已含 `view`、type、component、page、session、run；Agent page 1／page 2 重載並重新授權後均還原。Per-view query allowlist 讓 Runs 切 Overview 清除舊 Runs filters、保留 Overview DB，切 System 後 URL 固定為 `?view=system`。不存在 Session 顯示 not-found 且可改選；不存在 Run 顯示 404／Retry。Browser 已驗 `FAILED` 本地攔截、`ERROR` 成功空結果、有效台北日期範圍、無效日期清理及 socket drop 後 Retry。隔離 fixture 驗證 DB A 的深連結不載入只存在 DB B 的 session，source 修正首次部署至 2026-11-23 的 `sha256:335cab6…`（後由現行 `sha256:1d2e02e…` 取代）。同日 production browser 帶 `db_id` 深連結載入既有 Workflow session/run，URL 和 Database selector 保留指定 DB。2026-11-23 唯讀抽查現有 DB 的 47 個 sessions，其 runs 清單全數回 200；3 個多 run Agent sessions 的完整 index 連續，且各自通過 limit=1 的 before／after cursor 邊界（3/3）。仍缺真實正向 Run-to-Trace 關聯與非空 compaction。詳見[驗收證據](agent-ui-verification-evidence.md#f07-runs-isolated-recovery-and-deep-links)及[API 契約](agentos-api-contract.md#2026-11-23-session-run-cursor-audit)。不要把 Workflow 執行誤作 Agent Chat。[fork 的 Sessions API](https://github.com/CletusLee/agent-ui/blob/817a009b3d7e407b17b48872f5bbf1c5055b5955/src/api/os.ts)

### P2　資料、觀測與實驗

本節的筆數與畫面來自 2.9.0 驗收，另註明的 3.2.1 項目有新版證據。重新取樣時依 [3.2.1 inventory](agentos-api-openapi-3.2.1.md) 的參數與 schema 判讀結果。

- [ ] **P2.1 上線 F09／F10（唯讀 Data Explorer 與未配置狀態已部署，真實內容資料仍未全驗）。** 選定 DB 的 `/memories` 與 `/learnings` 均為 200、0 items，UI 會顯示成功空狀態；`/knowledge/config?db_id=...` 回 404。Data Explorer checkpoint image `sha256:e05479e55c3f173d60f7913e1b79d44245daa7fddc0a74f95a256e5d02c4a446` 已實際部署；後續 image `sha256:25d2e4b...` 包含相同 Data Explorer 及 Observability 改動。只讀 Data view 已加入 Memory／Learnings／Knowledge tabs、DB selector、`view=data`／`data_type`／`data_page`／`db_id` URL state、欄位卡及完整 record disclosure；375px／1280px Docker build、部署、reload 還原已驗。375px 目前另驗 `window.innerWidth=375` 且 document `scrollWidth=375`，Data Explorer 無水平溢位。尚須以有資料的 Memory／Learning 和已配置 Knowledge 驗證欄位、分頁、內容來源及搜尋結果；P2.1 因此維持未完成。單人 POC 在系統頁標明共享 key 的可見範圍；未配置獨立使用者授權前，跨身分隔離列為「不適用於此部署」。
  - [x] 2.9.0 歷史驗收已核對 Knowledge content、search 與 source listing。3.2.1 清單也已收錄其路由、參數及 schema refs；配置後的資料驗收見下方待辦。
  - [x] 即使 config 404，保留 Knowledge 子頁入口；Configuration 顯示未配置說明，Content 以 `/knowledge/content` 的 404 顯示無可用 Knowledge content endpoint，Search 的唯讀 POST 也顯示未配置說明與 Retry，沒有讓 config 失敗隱藏其他功能。
  - [ ] Knowledge 已配置時列出內容、處理狀態、來源 metadata 與分頁；載入失敗和成功空清單需分開呈現。
  - [x] 加入唯讀 Knowledge search 與結果來源／metadata；UI 標明唯讀 `POST /knowledge/search`，查詢文字只留在頁面記憶體而不寫進 URL。已在 375px 實送唯讀查詢並驗證未配置狀態；因本 DB 沒有 Knowledge instance，尚不能用真實搜尋結果驗證來源／metadata 呈現。
  - [ ] 使用至少一筆真實 Memory／Learning 和一個已配置 Knowledge instance 驗證資料欄位、分頁、檢索來源；無此 fixture 時記錄明確限制，不偽造結果。
- [ ] **P2.2 上線 F11／F12（唯讀 Observability Explorer 已部署，真實 Trace detail 待資料）。** 既有頁使用 `/traces`、`/traces/{trace_id}`、`/trace_session_stats` 與 `/metrics`。Run→Trace 以精確 `run_id` 關聯。Trace detail 顯示來源、Trace ID、時間、duration、span hierarchy、錯誤及公開的 input/output。Metrics 標示時間窗與資料範圍，缺成本欄位時顯示未提供。
  - [x] 2.9.0 歷史驗收已核對 Trace summary/detail/node、分頁、Session stats 及 daily Metrics schema。3.2.1 inventory 列出既有路由及 `/os/metrics/*`，依實際 response 核對新指標。
  - [x] 2.9.0 歷史查詢中，DB Traces 與 trace session stats 各 200／0 筆。2026-11-15 至 2026-11-21 Metrics 200／2 日資料。
  - [x] 已完成 source slice：新增 Trace 清單、run/session/status filter、分頁、span tree detail、trace_id 深連結，以及每日 Agent／Team／Workflow runs、sessions、tokens 摘要和日期範圍查詢；依 GET schema 呈現 API 未提供的成本為不估算。
  - [x] Docker patch/build/deploy；桌面與 375px 瀏覽器載入新版 UI。Traces 與 trace session stats 均成功回 0 筆；Metrics 查到 2 日資料（35 runs、31 sessions，API token total 989,821）。在 375px 驗 `document.documentElement.scrollWidth === window.innerWidth === 375`，兩頁均沒有水平溢位。
  - [x] 以 `trace_id=codex-verification-missing-trace` 開啟未知 Trace 深連結，UI 顯示 `Trace was not found in the selected database.` 與 Retry；證據：[Trace not found](screenshots/observability-trace-not-found-desktop.jpg)。
  - [x] Fork source 已加入可選資料表名稱欄位，Apply 後將 `metrics_table` 保存在 URL 並傳入唯讀 `GET /metrics?table=`；留白表示 AgentOS 預設。API 要求有 table 時必須帶 `db_id`，UI 會先顯示清楚錯誤並停止無效請求。
  - [x] Fork source 已新增共用的 Database selector，從 AgentOS session DB options 載入選項並呈現 loading／unavailable 狀態；切換 DB 會清除 trace detail 和與舊 DB 綁定的 table name，並將 `db_id` 更新到 URL。
  - [x] Fork source 已在 selected run detail 加入「View traces for this run」，以精確 `run_id` 導向 Observability Traces、保留目前 `db_id`、重設 trace page 並清除舊 session/status/detail filter。
  - [x] 2.9.0 的 Run→Trace 導覽已於 Docker 驗收。從實際 Workflow run 點擊可到 Observability Traces，保留精確 `trace_run_id` 與 `db_id`，頁面收到成功的 0 筆結果。[Workflow Run 按鈕](screenshots/workflow-run-traces-link.jpg) · [精確 Run 篩選結果](screenshots/observability-run-trace-filter-empty-desktop.jpg)
  - [x] Metrics table／DB 瀏覽器驗收完成：選具名 DB 及 `agno_metrics` 後 `/metrics` 成功回 2 日資料、35 runs、31 sessions、989,821 tokens；URL 可還原篩選。只選 AgentOS default 且輸入 table 時會先顯示提示、不送無效 request。375px 無水平溢位；畫面：[Metrics 與資料表](screenshots/observability-metrics-table-filter-desktop.jpg)、[無具名 DB 驗證](screenshots/observability-metrics-table-requires-db-desktop.jpg)。
  - [x] 以已選 DB 查詢不存在的 table `codex_missing_table_verification`，AgentOS 回 500；UI 顯示 `AgentOS returned 500 Internal Server Error` 與 Retry。此 API 對不存在 table 實際回 500，驗收不假設為 404。畫面：[Metrics unknown table error](screenshots/observability-metrics-unknown-table-error-desktop.jpg)。
  - [ ] AgentOS 原生 `/traces` 與 trace session stats 均回成功空集合；另有 Langfuse project traces，但抽樣資料沒有 AgentOS run/session correlation。待有可追查的原生 Trace 或具明確映射的 Langfuse trace 後驗證 detail/span tree 與 Run→Trace 正向關聯。
  - [x] 依 live OpenAPI 確認六個 `/os/metrics/*` operation，實查 5 個成功資料端點及 users 未配置的 503，並已整合至 Observability Metrics UI。Image `sha256:c2f78c7…` 的 `/os/metrics/runs` 單日 1 run／100% success 顯示 0% failure；零 runs 顯示 0 與 `N/A` failure。`/metrics` 單日有 1 row、0 tokens，另一日期為空資料。2026-11-22 mock 已驗 2 runs／0% success 的 failure-rate 呈現及缺失 `total_tokens` 欄位時不估算。同版 AgentOS source 顯示兩種 Metrics API 的 date endpoints 為 inclusive calendar days；真實失敗 run 與其他 timezone 語義仍待驗。[驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)
- [x] **P2.3 上線 F13。** 原生 eval-run 用自己的類型及結果。Factory A/B 使用 [案例](../evals)、[runner](../native_experiment_run.py) 和 [實驗交接](langfuse-ab-evaluation.md)。公開的 fixture 與已執行 dataset run 分開；同一案例能依 variant、版本、run 與 trace 比對。Langfuse 尚無已驗證結果時顯示現況。
  - [x] 原生 Evals 列表／篩選／分頁／詳情已接到 AgentOS 3.2.1；live GET 成功空集合與 UI 狀態已驗。這不驗證任何寫入 operation。
  - [x] 2026-12-07 新增只讀 Langfuse A/B comparator 與 `/factory/experiments/runs`、`/factory/experiments/runs/{dataset_name}/{run_name}`；UI 依 dataset／target／dimension／split／agent 配對 item ID，顯示雙側／單側輸出、score comment、版本、trace 與可用 Agno run。deterministic review-gate pair 與 model-backed Testing pair 均已完成 API／browser 正向驗收。
  - [x] 2026-12-07 Langfuse v3.227.1 的 deterministic review-gate dataset 查到 2 runs；授權 list/detail 均回 200，合計 4 cases、8 score records 與 4 trace links。`/api/public/experiments` 回 404（該端點需 v4 write mode）；這兩個 runs 不呼叫模型，也不建立 AgentOS run／trace 關聯。
  - [x] 2026-12-07 model-backed `agno-factory-testing` A/B 各含兩筆 development item；每側 2 個完成輸出／scores／trace links／AgentOS run links，`finding_correct` 均為 1.0。只執行四次模型呼叫，沒有讀取或執行 holdout。
- [x] **P2.4 完成覆蓋盤點。** 已核對模型、工具、Skills、DB、介面與整合的頁面歸屬，21 個唯一標準 OpenAPI tags 與當時 5 個 POC Factory extension operations 均有對照；現行 inventory 新增兩個 experiment-run operations，共 7 個 Factory operations。Tag family 狀態分為可讀得資料、成功空集合、未配置、只確認路由及 disabled 503；逐 operation 的完整 runtime query／DB／pagination sampling 仍由 P0.3 追蹤。Langfuse trace→run 關聯與外部 outage isolation 是 F16／V04b 的驗收缺口，不屬於覆蓋盤點，見下方續列；Backstage Catalog Graph 已另列驗收結果。
  - [x] F16 System Explorer 已在 Docker 的 Agno 3.2.1 環境完成桌面覆驗。顯示 health、runtime 版本、元件數、session DB、模型摘要、interfaces、Factory revision、六個管理路由的 HTTP status，以及三個外部健康端點狀態與時間。無 Token 時管理路由為 401；使用者輸入 Token 後前五個 management routes 為 503、Registry 為 200；外部探測為 200。[3.2.1 驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)
  - [x] F17 Registry 已由單純狀態探測擴充成只讀清單；production image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 的 ChatGPT browser 驗收讀到 69 筆／7 頁，翻至第 2 頁可見不同資料；`team` 篩選為 3 筆、`Governance` 名稱搜尋為 1 筆，Clear 還原 69 筆／7 頁。畫面只顯示白名單摘要，未保存 registry names／IDs。
  - [x] 從 live OpenAPI inventory 抽出 21 個唯一標準 tag，均在本節有對應列；初始 inventory 另將 5 個無 tag 的 POC Factory extension operations 獨立列出；2026-12-07 新增兩個只讀 experiment-run routes，現行共 7 個。該次 tag-family 狀態統計為 8 類已讀得資料、4 類成功但空、1 類未配置、3 類只確認路由、5 類回 disabled 503。Sessions、Metrics 等 family 內含不同狀態的 operations；此統計是能力盤點，不等同 135 個 operations 全部完成 runtime 驗收。
  - [x] 前一 production image `sha256:0052fa…` 的 ChatGPT browser 已完成授權 Registry records／filter／pagination 驗收；本輪 image `sha256:c2f78c7…` 已部署並在同一 ChatGPT browser 覆驗 Overview pending-source、Agents／Teams model search、Metrics 與 System。Registry 程式碼未在本輪變更；Docker CLI 確認目前 `factory-agent-ui` running 並使用新 image ID。
- [x] 2026-11-22 checkpoint image `sha256:c2f78c7…` 的 System／Registry 桌面與 375px 窄版已由 ChatGPT browser screenshot API 擷取及目視檢查；新部署 image 的窄版覆驗仍開放，截圖不擷取整個電腦桌面。
  - [x] 新版截圖另存 repo 的限制統一追蹤於 V05；目前 Browser screenshot API 只有工具輸出，沒有受支援方式把 image bytes 寫入 repo。舊的 [桌面截圖](screenshots/system-explorer-desktop.jpg) 屬於 2.9.0。
  - [x] 較早 image `sha256:8f1269…` 以實際 375×844 viewport 驗 System Explorer：health/runtime 資料可讀；清除 Token 後 config、catalog、session storage、models、interfaces 各自回 401／Retry，來源狀態分開呈現。主內容 client／scroll 寬 334px，document/body 寬 375px，無水平溢位；image `sha256:4f57e9…` 加入 sidebar 鍵盤行為；前一 image `sha256:bab1260…` 保留該行為並增加 endpoint 隔離；image `sha256:7809386…` 延續這些行為。這些是早期 image 驗收，不代表目前 image 的窄版覆驗。
  - [x] 唯讀 GET `http://127.0.0.1:3001/api/public/health` 回 200；這只證明本機 Langfuse health endpoint 可回應，不代表已配對 project、AgentOS OTel 設定或 trace 映射。
  - [x] 2026-11-22 啟動本機 `agno-gateway` 與 Backstage，並啟動 Langfuse worker（web 與資料相依服務已運行）。Gateway `/health` 回 200；`/report` 回 200，標題為「PAY-482 · Workflow 執行報告」、報告日期 2026-11-14。Backstage Guest Catalog 顯示 45 components（26 Agents、3 Teams、2 Workflows、14 Skills）；瀏覽器畫面已截取於 tool output。AgentOS 日誌顯示 `Langfuse OTel tracing enabled`，Langfuse public health 回 200／3.227.1。這些結果只證明連線、報告存在與 exporter 初始化。
  - [x] image `sha256:3e55f72…` 已部署；System Explorer 保留五個 host-local 外部連結，新增服務端唯讀 GET 健康探測及每項最後檢查時間。ChatGPT browser tool output 的新版桌面畫面可見 Langfuse、Gateway、Backstage 均為 HTTP 200。截圖尚無支援方式寫成 repo 檔案。
  - [x] 較早 Docker inspect 確認 Agent UI／AgentOS 均 running；容器內 `GET /api/integrations/status` 回 HTTP 200，三個 health probe 都是 200。2026-11-22 production image `0052fa5430b7…` 的 ChatGPT browser 授權 System／Registry 已另行覆驗，結果見本節最新 production checkpoint。
  - [x] Backstage `/healthcheck` 回 200；以 Agent UI 容器呼叫 Catalog entities API 時回 401，故新 UI 只顯示 Backstage backend health，不讀 Catalog records。Gateway 與 Langfuse health 探測只顯示 HTTP status，不讀探測回應本文。
  - [x] 覆蓋盤點已完成，並將未達的整合結果分開記錄：Backstage Guest Catalog 有 48 entities／366 relations，Catalog Graph 已設定 root 並以 browser 驗到節點／關係；Langfuse project API 有 1 project，2026-11-22 最新 traces 觀察為 14,763，10 筆抽樣未見 AgentOS run/session 關聯，datasets 為 0。本輪沒有啟動模型 run；外部服務斷線時的 UI source isolation 仍未做故障注入。整合限制由 F16／V04b 追蹤，見[驗收證據](agent-ui-verification-evidence.md)。

  3.2.1 live OpenAPI 的標準 tags 已逐項歸入下表。初始覆蓋盤點為 94 paths／135 operations、5 個無 tag 的 POC Factory extensions；現行 inventory 為 117 paths／149 operations、7 個 Factory extensions。標成「路由待驗」表示只由 OpenAPI 確認存在，不能視為已配置、授權或有資料。完整 methods、parameters、schema refs 與 OpenAPI security 見 [inventory](agentos-api-openapi-3.2.1.md)。

  | OpenAPI tag | UI／能力家族 | 3.2.1 當前狀態 |
  | --- | --- | --- |
  | Agents | F03／F07／F08 | Agent list/detail 有讀取；Runs 已抽驗。執行、取消、續跑與 checkpoints 尚未驗。 |
  | Approvals | F14 | 無 Authorization 回 401；帶 Authorization 的 GET 回 503 並含 configuration-dependent `detail`。無待審資料證據或管理 UI；disabled/write operation 仍未執行。 |
  | Components | F17 | 無 Authorization 回 401；帶 Authorization 的 GET 回 503 並含 configuration-dependent `detail`。沒有管理 UI；不能將此 503 解讀成成功空集合。 |
  | Core | F01／F06／F16 | `/config`、`/info` 已讀；支援 Overview、目錄與 System 摘要。 |
  | Database | F16／F17 | migration operations 只確認路由；沒有 UI 或 migration 操作驗收。Session DB 選項來自 `/config`。 |
| Evals | F13 | `GET /eval-runs` 已授權實查 200／0 items，並由新 Evals UI 顯示成功空狀態；create/detail/update/delete 的非空資料與寫入行為未驗。Langfuse 有 deterministic review-gate pair 與 model-backed Testing pair；後者已驗實際輸出、scores、trace 及 AgentOS run links。 |
| FileSystem | F02／F17 | Data → File System 有唯讀 entries／files／search、分頁和點選後 content preview；需明確指定 Agent 或 namespace，安全投影不顯示 user／agent 細節欄位。AgentOS 接受的排序欄位為 `type`／`size`／`updated_at`，UI 使用 `type`（entries）及 `updated_at`（files）。search 的 `query` 與 content 的 `path` 必填。當前未指定 scope 的 `/filesystem/files` 回 200／空陣列；`factory-09` 四個帶 scope GET 均回 404 `This agent does not have a filesystem`，UI 正確呈現未配置訊息。尚無已配置檔案系統供正向清單／搜尋／content 驗收。 |
  | Health | F01／F16 | `/health` 實測 200；Overview 與 System 可讀。 |
  | Knowledge | F09 | `/knowledge/config`、`/knowledge/content` 未帶 `db_id` 回 503；指定已選 DB 後回 404，符合沒有可用 Knowledge instance。沒有內容／搜尋結果；UI 已呈現未配置狀態。 |
  | Learnings | F10 | 選定 DB 的清單回 200／0 items；有紀錄時的欄位、分頁尚未驗。 |
| Media | F02／F07 | `GET /sessions/{session_id}/media/{storage_key}` 的 OpenAPI 宣告 JSON／octet-stream 200。現有 session list 結構未發現 media reference；以既有 session 與不存在 key 唯讀查詢回 503 `Media storage is not configured on AgentOS`，沒有取得或下載 media。 |
  | Memory | F10 | 選定 DB 的清單回 200／0 items；有紀錄時的欄位、分頁尚未驗。 |
  | Metrics | F12 | `/metrics` 已讀到 2 日資料並驗篩選錯誤；`/os/metrics/*` 六個端點中 5 個回資料、users 因未配置 `user_directory` 回 503，六張獨立 read-only 卡已部署。Image `c2f78c7…` 已驗單日 1 run／100% success 對應 0% failure、零 runs 對應 N/A、單日零 tokens 與空日期；2026-11-22 isolated fixture 補驗 2 runs／0% success 與 missing `total_tokens` 欄位。AgentOS 3.2.1 source 確認 date filters inclusive。真實失敗 run、成本仍待驗。 |
  | Queue | F14／F17 | AgentOS 3.2.1 授權 `GET /queue/stats` 與 `GET /queue/jobs` 均回 200；System 有唯讀計數及分頁 job 清單，安全投影不顯示 payload／error／user／session／鎖定欄位。當前只驗 page 1／1 的 1 個 completed run job；其他狀態與多頁結果待資料驗收，沒有執行寫入。 |
  | Registry | F17 | 已有唯讀清單、resource type／name 篩選、分頁及白名單 metadata 摘要。production image `0052fa5430b7…` 的授權 browser 已驗 69 筆／7 頁、page 2、type/name 篩選及 Clear；Registry 是全域來源，沒有 `db_id` filter。POC Factory revision 由自有 extension 提供，與 Registry 是不同來源。 |
  | Schedules | F15 | 無 Authorization 回 401；帶 Authorization 的 GET 回 503 並含 configuration-dependent `detail`；無排程 UI 或資料。 |
  | Service Accounts | F17 | 無 Authorization 回 401；帶 Authorization 的 GET 回 503 並含 configuration-dependent `detail`；無帳號管理 UI 或資料。 |
  | Sessions | F07 | Agent／Team／Workflow list、runs 與 run detail 已抽驗；compactions 回 200／0；寫入操作未加入唯讀交付。 |
  | Teams | F04／F07／F08 | Team detail 與 Team Runs 有抽驗；執行及控制操作尚未驗。 |
  | Traces | F11 | Traces／session stats 成功回 0；未知 trace 404 已驗。真實 trace detail 與正向 run 關聯未驗。 |
  | Workflows | F05／F07／F08 | Workflow definition、sessions／runs／detail 已抽驗；run controls 已實作，但送出、續跑、取消與 resume 的 POST response 尚未驗。 |
| POC Factory extension（無 tag） | F01／F03～F06／F13 | `/factory/revision`、`/factory/catalog`、Agent／Team／Workflow definitions，以及 read-only `/factory/experiments/runs` 清單／詳情已實作。Catalog 與 experiment-run routes 無 Token 401；有 token 的 experiment list 回 200、目前回傳 2 datasets／4 runs（2 deterministic、2 model-backed）。 |

### P3　按實際需求開放操作

- [ ] **P3.1 收斂 F08 的執行範圍。** 已加入 work item/scenario 唯讀目錄；workflow create-run 會先檢查 workflow ID，選用 work ID/scenario ID 也會在 dispatch 前校驗。一般 UI proxy 僅轉送 work/scenario headers 白名單，`fixture_id`、variant、workspace override 不開放一般 launcher。Run UI controls 與精確 message preview 已接入；PAY-482 `ready` 已從 UI 明確 create/cancel 並確認保存／重整，Agent Chat Stop 也已確認保存狀態 reload。PAUSED continue 與 background browser reconnect 仍待有可控 fixture 的 live 驗收。串流中斷只查原 run；若該版本支援事件重連，從已收事件位置 resume。continue 只在 run 確實暫停且要求補資料時使用。送出逾時且查不到 ID 時標「結果未確認」，禁止自動重新提交。
- [x] **P3.2 完成寫入責任評估。** 逐項核對需求／授權狀態、操作目標、影響與重複提交防護，見下表。2026-12-05 之後 Agent UI 已有明確點擊才能送出的 Workflow controls；仍無具體測試工單與使用者角色權限，因此本輪只建置／部署 UI，沒有呼叫任何寫入操作。

| 操作群組 | 需求／權限現況 | 目標與影響 | 重複提交處理 | 本 POC 決策 |
|---|---|---|---|---|
| Agent／Team／Workflow run 的送出、取消、continue、resume、fork、compact | UI 目前沿用共享本機 Token；沒有每位使用者的角色或 run 操作授權證據。 | 目標須固定 agent／team／workflow、session、run；送出／continue／resume 會啟動模型並可能產生成本及新增 run，cancel／fork／compact 會改變或新增持久狀態。 | OpenAPI inventory 未列 idempotency key；逾時無 run ID 時標示結果未確認，不自動重送。取消／續跑前先讀取精確 run 狀態。 | P3.1 需先取得具體測試工單、情境及明確送出授權；未執行。 |
| Approvals／HITL 決策 | GET `/approvals` 現況為 503；寫入操作是 disabled route stub，無可讀待審記錄或可驗證角色權限。 | 目標須含 approval ID、關聯 run、依據與決策；批准／拒絕可能續跑模型或改變業務流程。 | 每次只作用於明確 approval/run；提交逾時先查目前決策，不盲目重送。 | 不提供寫入按鈕，待 AgentOS 端點啟用並確認審批者授權及審計欄位。 |
| Schedules 異動 | GET `/schedules` 現況為 503；POST／PATCH／DELETE 等均為 disabled route stub。 | 目標須是明確 schedule ID；改動時區、週期、enabled 或 target 會改變未來執行。 | 不假定支援 idempotency；更新後讀回 schedule 狀態再顯示結果。 | 不提供異動；先要有已配置 schedule、owner 授權與變更審核。 |
| Knowledge 匯入／更新／刪除／refresh | Knowledge instance 未配置；既有 UI 只讀。 | 目標需明確 db_id、knowledge_id、content/source；匯入與 refresh 會改變索引／內容，remote URL 可能取回外部資料。 | 不假定 source 去重或重試安全；逾時先查 content/status，不自動重匯；刪除前顯示精確內容 ID。 | 維持只讀；啟用前需確認來源白名單、授權、去重與刪除復原方式。 |
| Memory／Learning 修改／刪除 | 當前資料為成功空集合；共享 Token 不能代表對象本人授權。 | 目標需明確 db_id、record ID、user／agent／team/session scope；修改會影響後續上下文，bulk delete 可能移除多筆持久資料。 | 無公開復原／idempotency 證據；不得用自動重試。刪除前需逐筆預覽並確認範圍。 | 維持只讀；需資料 owner 的明確需求、精確 scope 與可稽核紀錄。 |
| Eval run／Metrics refresh | Evals 目前成功空集合；無已驗的 Langfuse dataset run。Metrics refresh 是 POST 且可 background/rebuild。 | eval 可能啟動模型、寫入結果並產生成本；metrics refresh 會重算／寫入彙總資料。 | 不自動重跑 eval；以 run ID／refresh status 查詢既有工作。重複提交前先確認伺服器狀態。 | 目前只顯示讀取資料或空狀態；新 eval 與 refresh 需各自明確操作授權。 |
| Studio publish、Service Accounts、Components 與 DB migration | 管理路由 disabled／503；尚無管理員角色、遷移目標或變更 runbook。 | 可能公開或擴大系統存取、改變 AgentOS 行為、造成 schema／服務中斷。 | 需變更前備份、版本檢查、維護窗口、回復方案及審計；不能以重試處理。 | 不做 UI 寫入；由管理員依獨立部署／遷移流程處理。 |

## 共通驗收與下次接手

- [x] **V01 資料真實性。** 已於[新版驗收證據](agent-ui-verification-evidence.md#v01-page-to-route-evidence-index)逐頁記錄 UI 區域、唯讀 method/path/status 與可核對欄位／筆數；Docker CLI 確認 Agent UI、AgentOS、Agno DB 同屬 `agno-factory-local` Compose project。Run 記錄可重查 ID `5898977d-3a48-4af6-a0a8-12e618b78724`；Trace／Approval 沒有真實記錄或 ID，分別記為空資料與 disabled 503。Browser 不提供 HAR，因此 route mapping 以 UI source 與同部署的唯讀 API 結果交叉核對，沒有宣稱封包層追蹤。
- [x] **V02 失敗與恢復（目前 UI 路徑已驗）。** 真實部署驗證無 Token 的 401、Approvals／Queue 設定型 503 及彼此獨立 Retry；隔離 mock 驗 loading、成功空、403 no-permission、既有 Factory/runtime 404 局部錯誤、一次 503 Retry、fixture socket drop 經 proxy 呈 502 後 Retry 成功、快速 DB A（慢）→B（快）切換後延遲 A 不覆寫 B。UI 會保留 selector 與 Retry。這不代替真實 AgentOS／模型 stream TCP 中止、request-log 隔離或外部服務 outage，仍由 P0.4／F16 追蹤。
- [ ] **V03 窄版與無障礙。**
  - [x] 2026-12-11 覆驗 375×844 的九個工作區無水平溢位，完成頂部導覽 Tab／Shift+Tab 循環、Escape 焦點回復、跳至主要內容、Workflow 節點詳情焦點回復及 Trace 方向鍵操作。Observe 另驗 300×675 單欄。詳見[本輪驗收](agent-ui-verification-evidence.md#2026-12-11observe-工作台與窄版驗收)。
  - [x] 2.9.0 已驗 Workflow／Agent／Team 的桌機與 590／470／375px 排版，以及 375px／1280px 的 Runs、Data、Observability。Chat、Workflow 分支、Agent 詳情與側欄抽屜畫面留在[歷史驗收證據](agent-ui-verification-evidence.md#historical-verification-evidence-agno-290-ui-checkpoints)。
  - [x] `sha256:8f1269…` 在 ChatGPT in-app browser 的 375×844 viewport 驗 Overview、Runs、Tools、Skills、Models、Observability、System。document/body 寬 375px；Overview 主內容 client／scroll 寬 334px、Tools／Skills／Models 主內容寬 323px，均無水平溢位。前一 image `sha256:bab1260…` 再於 375×844 和 300×675 CSS viewport 切過九個工作區，document/body 無水平溢位；主內容寬分別為 323–334px、248–259px。300×675 是 375px 螢幕 125% zoom 的尺寸代理，不宣稱為實際 zoom。畫面證據目前只存在 browser tool output。[3.2.1 驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)
  - [x] 前一 image `sha256:bab1260…` 的 compact sidebar 已驗 keyboard sequence：聚焦 `Collapse sidebar` 後 Tab 到 Overview、再以 Tab 移至 Tools 並按 Enter，會切到 Tools、收合 overlay 且把焦點返回 `Expand sidebar`；Escape 與抽屜外點擊也可收合並還焦點。
  - [x] UI image `sha256:7809386…` 的 Overview 以 ChatGPT in-app browser 設為 375×844、300×675 CSS viewport；兩種尺寸 document/body scroll width 分別為 375px、300px，畫面無水平溢位。這次仍是未登入的 Overview；不可視作已授權資料畫面的重驗。截圖只顯示在工具輸出。
  - [x] 2026-11-22 ChatGPT in-app browser checkpoint 以 viewport override 375×844 檢查 System 與 Runs；當時未能綁定 UI image digest，之後的 image `0052fa…` 又在 System／Registry 重新設為 375×844 並驗 document/body 寬度無溢位。2026-11-23 browser viewport 為 1280×720，前述 375px override 不再生效；新 image 的窄版覆驗仍待完成。
  - [x] 前一 image `sha256:0052fa…` 的 ChatGPT browser 375×844 System／Registry 實測 `innerWidth`、document `scrollWidth`、body `scrollWidth` 都為 375px，Registry 69 筆與篩選控制可讀，沒有水平溢位。最新 image `sha256:c2f78c7…` 本輪在 ChatGPT browser 以 375px 覆驗 Agents／Teams 搜尋、Metrics（有資料與零資料日期）、Overview Retry 及 System；Metrics 的 `innerWidth`、document/body `scrollWidth` 均為 375px，無水平溢位。畫面只在 browser tool output，未存 repo。
  - [x] 2026-12-04 production image `sha256:5d7ec519…` 的 375px compact sidebar keyboard spot check：收合時 Tab 經過 Expand sidebar 與九個可見 workspace icons 後直接到 Overview 主內容 `Refresh all`；AX tree 不再列出透明的完整導覽。展開後 Enter 可進 Chat；Escape 收合後焦點回 `Expand sidebar`。這是側欄切片，不代表全部頁面／dialog／graph controls 已稽核。
  - [x] 同一窄版 browser 對九個 `?view=` workspace 做 entry-focus spot check；載入各頁後 Tab 能進入主區第一個可用控制（Overview／System refresh、Chat 外連、Workflow refresh、Agents 模式選擇、Tools／Runs／Data refresh、Observability DB selector）。這不包含各頁內所有控制、detail／dialog、Workflow graph nodes 的完整 traversal。
  - [ ] 實際 125% 瀏覽器縮放仍未能驗收：ChatGPT in-app browser 沒有可見縮放控制；2026-11-23 再嘗試 Ctrl+Plus 兩次，viewport／畫面仍沒有可辨識變化，故不把快捷鍵嘗試當成 125% 證據。300×675 CSS viewport 是尺寸代理，不替代瀏覽器縮放。
  - [x] 2026-11-22 current browser 375px 純鍵盤核對：Runs 控制項、session、run、step disclosures 可依序聚焦；Enter 可展開／收合 step 並將焦點留在該按鈕。compact sidebar 可由鍵盤打開，Tab 依序遍歷 9 個工作區，Enter 切至 System 後焦點回 Expand sidebar；Escape 關閉 drawer 並還原焦點。所有頁面內容的完整 Tab 稽核與 image digest 綁定仍未完成。
  - [x] 2026-11-23 隔離 fixture 的 Sidebar accessibility snapshot 確認 endpoint refresh icon 已有 `Refresh AgentOS connection` accessible name；以 Tab 檢查 Team 詳情 members／Workflow reference、Sidebar collapse、九個 workspace nav、token／view controls、搜尋與元件清單，未發現 focus trap。仍未完成各頁全部互動及 Workflow tree／graph 全節點鍵盤審查。
  - [x] 2026-11-22 isolated Workflow fixture 在 375×844 驗 Tree／Graph inspector：初始焦點、Tab／Shift+Tab 循環、Escape／Close 焦點返回均通過；後續 fixture 增加三個 parallel children，Graph 以單欄直向排列且 document/body 無水平溢位。以純鍵盤聚焦 Graph node 後按 Enter 可開啟 inspector，關閉後焦點返回原節點。完整跨頁 Tab 稽核與實際 125% zoom 仍未驗；詳見[驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)。
- [x] **V04 相容性與建置。** 2026-11-23 production Docker build 通過 patch check/apply、Next compile、lint、TypeScript 與 static generation；UI image `sha256:1d2e02ed08ceab93e13c05066c3021e6e0c0ab897385a2b8df07e93400e7258c` 已部署。Docker CLI 確認 `factory-agent-ui` running／3000、`/` 與 `/api/agentos/health` 為 200、未授權 `/api/agentos/config` 為 401；production container 未注入 proxy Token。UI、AgentOS、Agno DB 同屬 `agno-factory-local`，Agno DB healthy，AgentOS 3.2.1。Dynamic `/api/agentos/[...path]` route 已在 image inventory。授權 System／Runs 的 browser 覆驗位於前一 production image `335cab6…`；final image `1d2e02e…` 另以 ChatGPT browser no-token reload 驗 refresh accessible name／401。重建方式見 [POC 操作方式](../README.md)。
- [ ] **V04b 外部整合另驗。** Langfuse web／worker 與相依服務運行，public health 200／3.227.1，AgentOS 啟動日誌顯示 OTel exporter enabled；Langfuse UI 要求登入，尚無已確認的 AgentOS run／session 對應。Gateway `/health`、`/report` 為 200，既有 PAY-482 報告日期為 2026-11-14。Backstage Guest Catalog 有 48 entities／366 relations；Graph 已設 `system:default/ai-factory` root，ChatGPT browser 顯示 Agents、Teams、Skills、Software Delivery 等 nodes 與 relations。外部 health failure isolation 已以隔離 network 注入；未停止真實服務，也未建立新模型 run 或驗實際 trace 匯出。Langfuse correlation remains open；詳見[驗收證據](agent-ui-verification-evidence.md)。
- [x] **V05 交接證據。**
  - [x] 實作、Docker build/runtime 與待驗項目已記入[實作紀錄](agent-ui-implementation-log.md)。2.9.0 截圖保存在 `docs/screenshots/`。3.2.1 的 System 桌面與 compactions 空狀態已記入[新版驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)。
  - [x] 2026-12-11 使用 ChatGPT 內建瀏覽器擷取新版 System／Registry 桌面與 375 px 畫面，存放於 Agent UI `docs/screenshots/` 並嵌入 README。另附 Observe 工作台、Metrics 與窄版 Workflow 證據。
- [x] **V06 目前部署能力交接已完成（不代表所有功能家族都已交付）。** P0～P2 的資料來源與可讀／成功空／未配置／disabled／未驗狀態已列於 [V01 route evidence index](agent-ui-verification-evidence.md#v01-page-to-route-evidence-index) 與 [3.2.1 API crosswalk](agentos-api-contract.md#321-live-tag-family-routeconfigauthdata-crosswalk-2026-11-22)；兩條 P1 瀏覽路徑及一筆真實 session → run 有可重查證據。此交接明列已驗能力、已知不可用項目及資料不足項目；仍開放的 Fxx／P0～P3／V03～V05 依各節追蹤，寫入操作獨立由 P3 管理。

## 歷史規劃 review 紀錄（2.9.0，2026-11-21）

- [x] 依 fork 程式修正 F05、F07 與 P1。移植的驗收反例包括 Factory 端點故障、舊 Chat 書籤、Session 認證失敗、Workflow 重試及版本對不上。
- [x] 依 Agno 2.9.0 與本 POC 修正 F08、F10～F14。區分共享金鑰與使用者授權、每日統計與樣本、實驗 trace 與 session 關聯、中央審批與 run 的續跑及串流重連。
- [x] 補足 P0 的前後端版本基準和 V04b 的服務依賴。此次審查以程式碼、映像內的 2.9.0 契約及既有部署證據為準，尚待實作與線上驗收的項目維持未勾選。

## 3.2.1 接手位置（2026-11-21）

以下兩行是 2026-11-21 的歷史接手摘要，不是目前的完整 checklist；後續狀態以本文件前面的 F01～F17／P0～P3／V01～V06 項目與 2026-11-22 production recheck 為準。

- [x] 升級時確認 Compose 拉取公開 `cletus/agno-agentos:3.2.1`。Agent UI 的 3.2.1 驗收 image 為 `sha256:36cb2655b9c86b34613f865b39d29dda4c190c71a530a67d0225f73c6c26c190`。PostgreSQL 遷移、備份、image digest 及本機重建方式見[升級紀錄](agno-3.2.1-upgrade.md)。
- [x] 3.2.1 已驗桌面 System Explorer，顯示 26 Agents、3 Teams、2 Workflows、1 session DB、1 model 與 Factory revision `bdcc8db58b2161b3`。既有 Workflow run 可讀，session compactions 為成功空狀態。[新版驗收證據](agent-ui-verification-evidence.md#agno-321-ui-verification)
截至該 checkpoint 的待驗範圍（歷史快照）：P0.3 靜態 OpenAPI／tag mapping 已完成，當時仍缺逐 operation runtime sampling；另有 P0.4 真實 stream abort／request-log 隔離、P1.3 斷線與跨 DB 深連結、V03 實際 125% zoom／完整鍵盤、V05 repo 圖檔匯出。資料缺口包括 F01 空 sessions、F07 非空 compaction、P2.1 Knowledge／Memory／Learnings、P2.2 Trace detail／正向 Run→Trace。當前狀態已細分在本文件前方 checklist。

### 2.9.0 歷史窄版驗收補記（2026-11-21）

- [x] 在 375px 確認 Workflow 列表、Software Delivery 22 steps／11 agents／1 team、Parallel Verification 三張 Agent 卡片與 Testing Agent 詳情可讀。Chat 標題可折行，輸入框位於主畫面。
- [x] 展開側欄時，抽屜覆蓋畫面，主欄維持完整寬度。[歷史窄版證據](agent-ui-verification-evidence.md#窄版排版)

### 2026-11-22 checklist audit（較早快照，已由下方覆驗更新）

這個 checklist audit 是本輪 production image 建置前的狀態快照：當時 Registry records panel 尚未在授權頁驗收，Docker CLI 也回報 Docker Engine named pipe permission denied。以下新版覆驗已更新這兩個狀態，不把舊快照當成目前部署結果。

- Langfuse、Gateway、Backstage 的 HTTP 200 仍只證明 health endpoint 可回應；project／trace、Catalog Graph 與資料關聯尚未驗。
- V06 與整體計畫仍未完成；後續以本文件現在未勾選的項目及各 checkpoint 記錄為準。

### 2026-11-22 previous production image checkpoint `0052fa…` (superseded)

- [x] 當時 Docker CLI 確認 `factory-agent-ui` 為 running、port `3000`，image ID 為 `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967`；AgentOS 3.2.1 未重啟。該 image 先後由 `sha256:337b6ded…` 與 `sha256:c2f78c7…` 取代。
- [x] ChatGPT in-app browser 授權 System 頁顯示 AgentOS 3.2.1、26 Agents／3 Teams／2 Workflows、Registry HTTP 200／69 筆／7 頁；page 2 載入不同清單，`team` 為 3 筆，`Governance` 為 1 筆，Clear 還原 69 筆／7 頁。
- [x] 當時同一 image 於 375×844 browser viewport 實測 document/body width 為 375px；Registry 內容與篩選控制無水平溢位。截圖由 ChatGPT in-app browser screenshot API 擷取並於工具輸出檢視；沒有 repo file export path，未擷取整個電腦桌面。
- [x] F04 Observability Team → `factory-21` Agent → Back to Observability Team 已在 production image 驗證，URL 還原來源 Team 並清除 return query。
- [x] image `sha256:337b6ded…` 的窄版 Overview 以 ChatGPT in-app browser 擷取；畫面看得到 Approvals／Queue 503 與 Retry。最新 image `sha256:c2f78c7…` 又覆驗 Overview、Metrics、System 與搜尋畫面。沒有擷取整個桌面。當前 CUA browser API 未提供 viewport override reset；實際 125% 縮放仍未驗，V03 保持未完成。
- V06、F01 成功空 sessions、真實 Knowledge／Memory／Learning／Trace／eval 資料、F07 非空 compaction、F16 外部關聯、P0.3 runtime operation sampling、P0.4 真實 stream abort、P1.3 斷線／跨 DB、P3 寫入授權、V03 實際 125%／完整鍵盤與 V05 repo 截圖檔仍按各節未勾選項追蹤。
