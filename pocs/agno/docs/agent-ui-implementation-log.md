# Agno POC Agent UI 實作與驗證紀錄

<a id="gw-handoff"></a>
## GW｜Phase 2 APISIX Standalone 設計決策與交接

**狀態：2026-12-21 已在獨立 Compose 完成本機整合驗證，未部署到既有 Managed 或公司環境。** [任務](agent-ui-capability-plan.md#gw-plan) · [API 契約](agentos-api-contract.md#gw-contract) · [實測與缺口](agent-ui-verification-evidence.md#gw-local)

### 本機實作與交接

- GW-01、04、07、08 採用 APISIX 3.15.0 data_plane 與 YAML。forward-auth 缺少用戶端憑證設定，因此以同一網路命名空間中的 Nginx 處理 TLS 與兩個 mTLS 出口。原生埠和 APISIX HTTP 僅綁 loopback。設定匯出、節點檢查與回復見[操作說明](../gw/README.md)。
- GW-02、03、05、09 在 [Control Plane](../gw/control.mjs) 驗證來源與授權，透過 [PostgreSQL 政策](../gw/policy.mjs) 管理授權、預留、歸屬和事件。快照採遞增版本，停機重啟不覆蓋既有政策。分離自主與使用者工作負載。受理後重新取得上下文，APISIX 派送時再驗權。非同步回報可能晚於 POST，Remote 測試只重試讀取。首次驗證發現 Agno 終態大小寫差異，已正規化並加入回報對帳。
- GW-06 以 [Node 入口](../gw/ingress.mjs) 驗證 mTLS 與 RS256，[Python 入口](../gw/provider.py) 核對宣告、強制身分、SQLite 歸屬與冪等，呼叫未修改的 AgentOS。兩者必須共同使用。只允許無私有資料的固定模型，禁止上傳和任意工具。
- GW-10 以 [check.py](../gw/check.py) 執行整合與故障測試。獨立 Git 工作區 agent-ui-delivery 新增 invoke 路由、Fleet 與工作區管理轉接、手動探測及驗收狀態。增量備份見 [UI patch](../gw/agent-ui-4cab489.patch)，基準為該工作區 4cab489，已修改的工作區不需重套。

<a id="gw-decisions"></a>
### 七項設計決策及未採納部分的理由

原則為沿用公司共用 APISIX、保持 Agno 核心不變、減少每次執行的同步相依。以下記錄取捨，實際介面以 [GW 契約](agentos-api-contract.md#gw-contract) 為準。

| 提案 | 決定與理由 |
| --- | --- |
| 1. 取消一般呼叫預先建檔 | **部分採納**。自主服務的一般讀取或分析免先取得 operationId，避免每次增加往返。Workload Token 只能辨識 Runtime，同機 Developer 與 Viewer 無法藉此區分，因此使用者觸發仍須可信委派，身分缺失不能自動改成服務帳號。限定步驟須有父流程證明，具副作用的操作仍需穩定冪等鍵，避免重送產生兩張工單 |
| 2. 每台 Runtime 一組路由 | **採納**。以環境及主機分組，日常能力發布不牽動公司 YAML。拒用寬鬆的 runs* 作為授權白名單，因為查詢、取消、續接與執行的權限不同。必要時同組拆成多條方法與路徑規則 |
| 3. Provider 只在本地驗簽 | **採納，保留執行保護**。不重查政策、不重扣配額、不接控制台資料庫。代價是已簽發憑證在到期前仍可能有效。簽章與 jti 本身無法去重。HTTP 202 或串流斷線也不代表工作完成，精確配額仍需追蹤實際 Run |
| 4. 簡化串流及共機隔離 | **部分採納**。不侵入 Agno 串流迴圈、不在單一程序動態切換 DB 角色。既有串流可能繼續傳送，不能接受此風險的能力暫不開放串流。僅加 user_id／session_id 前綴無法限制向量檢索、工具、檔案及外部憑證。Impact Analysis 若會讀取私有原始碼，也要先證明隔離，否則採專屬部署 |
| 5. 以非對稱 JWT 防直連 | **採納簽證，拒絕只靠 aud**。aud 限制目標，持有有效 Bearer 者仍可能重送。保留 Gateway／管理端來源驗證及網路限制，避免同 VLAN 或 ACL 誤設時直通。見 [RFC 6750](https://www.rfc-editor.org/rfc/rfc6750.html) |
| 6. Control Plane 自身簽證 | **採納**。選用獨立管理通道，讓 APISIX 故障時仍可診斷。probe、workspace 限定來源、動作與本人範圍，不能成為跨租戶代理。保留共用主機全域資料遮蔽 |
| 7. Header、版本探針與 Remote | **採納**。插件順序與 Metadata 認證須依實際版本驗證。探針只能證明版本標記，不能證明每條路由都套用授權，因此每節點仍需正反測試。原生元件不帶認證時改用受控轉接，禁止匿名開放 |

### 實作順序與回復

1. **版本與相容性盤點**。公司僅確認 Standalone，先確認映像、File-driven YAML 或其他模式、插件順序、TLS、DNS、CI 擁有者及內部流量。用實際 Agno 3.2.1 映像記錄 RemoteAgent／RemoteWorkflow 的呼叫順序及憑證行為。現有 [agno-gateway](../integration/gateway.py) 是 OpenAI 相容轉接器，不能替代授權。原生驗證與 Middleware 若衝突，採用唯一受保護代理並關閉原生旁路。
2. **先保護入口再移除舊信任**。在隔離環境盤點 [Compose](../docker-compose.yml) 共用網路、Host Port、繼承金鑰、DB 帳號及 [Managed bridge](../docker-compose.managed.yml)。先驗證公鑰輪替、來源身分、FLT／MGD 通道及業務路由。切換時關閉舊憑證與替代入口，完成直連拒絕測試再開放。不可先移除金鑰而讓原生端點暫時匿名。
3. **先驗一條流程**。支付開發課 → Knowledge UAT → Impact Analysis，再加入保險系統部。確認服務自主執行與使用者委派分開，實測配額回收、重試、撤權和資料隔離。舊 HYB 去重邏輯可評估重用，不沿用開發用共用 HMAC 密鑰。
4. **分批交付及回復**。依 GW-08 逐節點驗證，版本漂移、載入失敗或隔離未通過即封鎖受影響入口。回復前先緊急停用，再還原已驗證的路由和網路設定。保留撤權、停用及稽核紀錄，重跑拒絕及隔離案例才解封。不得恢復共用金鑰或 Direct 旁路。

## CFG-09a

本機 [Managed Compose](../docker-compose.managed.yml) 分別設定多租戶與設定管理，預設 `true` 和 `versioned`。未使用這份 Compose 的應用程式仍預設 `legacy`。授權模式維持原值。重新建立 agent-ui 時才讀入新設定。

1. 既有部署若需維持直寫，重建前在 Compose 使用的環境指定 `CONTROL_PLANE_CONFIG_MODE=legacy`。使用 Git 流程的部署指定 `gitops` 並沿用原有同步設定。
2. 切換前確認 migrations、資料庫權限及兩位可登入的平台管理員。若本機只有 bootstrap 管理員，先在 legacy 的「帳號與權限 → 新增帳號」為另一位授權人員選擇 Platform Admin 和平台範圍。切換後建立本機帳號只建立身分，無法同時直寫角色。
3. 沿用原有 Compose 專案、環境檔、網路和密鑰掛載，以 `CONTROL_PLANE_CONFIG_MODE=versioned` 重新建置及建立 agent-ui。確認控制台顯示版本模式。若需要回復，先核對待審變更與已生效設定，再指定原模式重建。切換模式不會撤銷資料庫變更。
4. 進入「租戶與服務 → 租戶設定 → 新增租戶」，填寫原因並預覽送審。另一位平台管理員在「變更中心 → 平台層 → 待我審核」核准。沒有租戶時直接顯示平台層。租戶建立後另辦成員授權與基礎設施配置。

表單使用去除頭尾空白後的租戶識別碼作為變更目標。受控模式隱藏舊團隊、角色及主機直寫操作。設定管理依預覽結果區分儲存與送審，更新與刪除附帶所讀版本。詳見[驗收證據](agent-ui-verification-evidence.md#cfg-09a)。

**最新交接**　請先讀 [Phase 2 Tenant RBAC 實作交接](agent-ui-tenant-rbac-handoff.md)。該文件記錄本輪已完成與未完成的程式、測試及安全限制。TR-01～08 尚未完成。

### TR 交易式角色變更鎖定與真實資料庫盤點預演（本輪增量）

- `agent-ui-delivery/src/lib/server/controlPlane/tenantRoleStore.ts` 新增 `applyTenantRoleChangeInTx`：以租戶級 `pg_advisory_xact_lock` 與列鎖序列化同租戶寫入，於交易內重讀 `cp_tenants`、`cp_users`（涵蓋該租戶所有現有成員帳號狀態，修正原先僅查 `actor`/`target` 導致其他管理員被漏算的問題）、`cp_tenant_role_bindings` 與 `cp_tenant_role_binding_runtimes`；重驗 `checkTenantRoleChange`（自授權、受保護角色、委派範圍、最後有效 `tenant_admin`、預期版本）與 Runtime 歸屬／啟用／環境，再原子更新綁定與主機關聯。
- 新增 `agent-ui-delivery/src/lib/server/controlPlane/tenantMigrationInventory.ts`（`loadTenantMigrationInventory`、`runTenantMigrationPreflightFromDb`）：唯讀從真實 PostgreSQL 蒐集去敏快照並執行 `preflightTenantMigration`（不寫入、不輸出憑證秘密）。
- 驗證結果（2026-12-19）：
  - `npm run typecheck`：PASS（0 錯誤）。
  - ESLint（`tenantRoleStore.ts`、`tenantMigrationInventory.ts`、`tests/tenant-role-schema-live.mjs`）：PASS（0 錯誤）。
  - 全部單元測試 `*.test.mjs`（`node --experimental-strip-types`）：PASS（**150/150**）。
  - `node tests/tenant-role-schema-live.mjs`（隔離 `postgres:16-alpine`）：PASS，新增涵蓋委派限制、跨租戶 Runtime 拒絕、版本衝突、雙連線並發降級兩位 `tenant_admin` 僅一筆成功且第二筆回 `last_tenant_admin`，以及真實資料表唯讀遷移預演。
- 尚未完成：正式 API／審核套用接線、授權提供者切換、TR-04 前端成員與跨租戶艦隊介面、TR-05 雙向訂閱與執行隔離、TR-06～08 正式遷移與驗收。TR-01～08 維持未勾選。

### TR v1alpha2 角色預覽與訂閱 DB 驗證入口（本輪增量）

- 新增 `agent-ui-delivery/src/lib/server/controlPlane/tenantRoleWorkflow.ts`：
  - `previewTenantRoleChange`：唯讀預覽 `v1alpha2` `RoleBinding` 的 `create/update/delete`，對照即時 `cp_runtimes` 驗證 Runtime 歸屬與環境，並以 `cp_tenants`、`cp_users`、`cp_tenant_role_bindings` 執行 `checkTenantRoleChange`（委派、自授權、受保護角色、最後管理員、預期版本），回傳 `requiresPlatformApproval` 與變更欄位摘要 `diff`，不寫入資料庫。
  - `validateV1Alpha2SubscriptionWithDb`：對照啟用中的使用方 `cp_runtimes` 驗證 `v1alpha2` `ServiceSubscription` 結構與歸屬。
- 新增 `agent-ui-delivery/src/app/api/control-plane/v1/tenants/[tenantId]/members/preview/route.ts`（`POST`，含 CSRF 驗證與過渡期保守交集 `authorizeTenantMembers`；非平台管理員預設僅允許委派 `['developer', 'viewer']`，不隱含 `operator`）。
- 驗證結果（2026-12-19）：`npm run typecheck` PASS、相關檔案 ESLint PASS、`node tests/tenant-role-schema-live.mjs`（含 `previewTenantRoleChange` 唯讀／跨租戶阻擋與 `validateV1Alpha2SubscriptionWithDb` 實庫驗證）PASS。

### TR v1alpha2 角色提案送審與獨立審核套用核心（本輪增量）

- 擴充 `agent-ui-delivery/src/lib/server/controlPlane/tenantRoleWorkflow.ts`，重用既有 `cp_config_plans`、`cp_config_changes`、`cp_config_change_decisions` 與 `cp_config_revisions`：
  - `submitTenantRoleChangeProposal`：驗證後建立 `policy_version = 'tenant-rbac-v1alpha2'` 計畫與 `in_review` 變更單；支援冪等重試（`idempotencyKey`）、阻擋同租戶同目標並發待審（`pending_change_exists`），涉及 `tenant_admin` 時要求 `platform_reviewer`。不直接異動角色表。
  - `decideTenantRoleChangeInTx`：交易內鎖定變更單，拒絕非 `in_review`、過期 `change_revision`、自審（`self_approval_forbidden`）與無資格審核人；退回寫入不可變決議；核准時透過 `applyTenantRoleChangeInTx` 重新鎖定並重驗最後管理員／委派／版本／Runtime 歸屬，原子更新 `cp_tenant_role_bindings` 並寫入 `agent-platform/v1alpha2` 版本紀錄。
- 驗證結果（2026-12-19）：`npm run typecheck` PASS、相關檔案 ESLint PASS、`node tests/tenant-role-schema-live.mjs`（含完整送審→冪等重試→重複待審阻擋→自審阻擋→獨立核准套用→`cp_config_revisions` 稽核）PASS。
- 尚未完成：API 路由接線（送審／審核端點）、正式授權提供者切換（TR-02）、前端成員與跨租戶艦隊介面（TR-04）、雙向訂閱與執行隔離（TR-05）、正式遷移與全量回歸（TR-06～08）。TR-01～08 維持未勾選。

### TR-02/03/04 API 端點、授權轉接器、成員 UI 與正式建置（本輪增量，建置 `WnyukIgjpgjIUmVFZVeK1`）

- **TR-03 API 路由**：
  - `POST /api/control-plane/v1/tenants/[tenantId]/members/proposals`（CSRF、冪等、`submitTenantRoleChangeProposal` + 去敏稽核事件）
  - `GET /api/control-plane/v1/tenants/[tenantId]/members/changes`（列出租戶 `tenant-rbac-v1alpha2` 變更單與狀態篩選）
  - `POST /api/control-plane/v1/tenants/[tenantId]/members/changes/[changeId]/decisions`（CSRF、交易內 `decideTenantRoleChangeInTx` + 稽核事件）
  - `GET /api/control-plane/v1/platform/tenant-migration/preflight`（限 Platform Admin 唯讀執行 `runTenantMigrationPreflightFromDb`）
- **TR-02 授權轉接器**：新增 `agent-ui-delivery/src/lib/server/controlPlane/tenantAuthzAdapter.ts`（`legacy_only`、`dual_intersection`、`tenant_rbac_only`，嚴格取交集絕不聯集，平台管理員不隱含執行權）與 `tests/tenant-authz-adapter.test.mjs`。
- **TR-04 成員管理面板**：新增 `agent-ui-delivery/src/components/managed/ManagedTenantMembersPanel.tsx`（無 YAML、無 Team 篩選、切換租戶清空草稿與選取、串接預覽／送審／獨立核准退回 API）。
- **驗證結果（2026-12-19）**：
  - `npm run typecheck`：PASS（0 錯誤）
  - ESLint（全部新增檔案）：PASS（0 錯誤）
  - 全套單元測試 `*.test.mjs`：**154/154 PASS**
  - `node tests/tenant-role-schema-live.mjs`（隔離 `postgres:16-alpine`，修正並發降級競態後選取存活管理員）：**PASS**
  - 正式 `next build` + `check-direct-build.mjs`：**PASS**（建置 `WnyukIgjpgjIUmVFZVeK1`，263 來源檔／327 產物檔，Direct 隔離零污染）
- **仍待目標環境與後續切換**：實際將 `tenantAuthzAdapter` 接管 `providers.ts`／`rbac.ts`／Gateway／Fleet／SSE、將 `ManagedTenantMembersPanel` 掛入正式租戶與服務分頁、企業 IdP／Vault／跨租戶雙向 UAT 與 TR-08 正式切換。TR-01～08 維持未勾選。

### TR-02 設定旗標與 TR-04 成員管理面板正式掛載（本輪增量，建置 `Humz4_MRjf8EqEBXddqw9`）

- `agent-ui-delivery/src/lib/server/controlPlane/config.ts` 新增 `getTenantRbacMode()`（讀取 `CONTROL_PLANE_TENANT_RBAC_MODE`，支援 `legacy_only` 預設／`dual_intersection`／`tenant_rbac_only`，未知值拋出 `ControlPlaneConfigError` 拒絕啟動），並於 `tests/tenant-authz-adapter.test.mjs` 補齊測試。
- `agent-ui-delivery/src/components/managed/ManagedTenantsServices.tsx` 已於「成員與角色」分頁掛載 `ManagedTenantMembersPanel`（無 YAML、無 Team 篩選、切換租戶重置狀態、串接 `v1alpha2` 預覽／送審／審核端點）。
- 驗證結果（2026-12-19）：`npm run typecheck` PASS、全套單元測試 **155/155 PASS**、正式 `next build` + `check-direct-build.mjs` PASS（建置 `Humz4_MRjf8EqEBXddqw9`，263 來源檔／327 產物檔，Direct 隔離零污染）。

### TR-02 正式授權提供者與成員授權接線（本輪增量，建置 `JTR1gPvgLznz8Rf8Ty1s-`）

- `agent-ui-delivery/src/lib/server/controlPlane/types.ts`：`AuthzResource` 補上可選 `tenantId?: string | null`。
- `agent-ui-delivery/src/lib/server/controlPlane/providers.ts`：`PostgresAuthzProvider.authorize()` 依 `getTenantRbacMode()` 接入 `evaluateTenantRuntimeAuthz`：
  - `legacy_only`（預設）：零額外查詢、維持既有 Team 授權行為。
  - `dual_intersection`：強制同時符合舊授權與 `cp_tenant_role_bindings`（絕不聯集）。
  - `tenant_rbac_only`：僅依單一有效 Tenant RoleBinding（平台管理員不隱含業務執行權）。
- `agent-ui-delivery/src/lib/server/controlPlane/tenantMemberAccess.ts`：接入 `getTenantRbacMode()` 與 `evaluateTenantMembersReadAuthz`；移轉期間（`legacy_only` / `dual_intersection`）維持保守交集，僅 `tenant_rbac_only` 移除舊 Team 檢查。
- 驗證結果（2026-12-19）：
  - `npm run typecheck`：PASS（0 錯誤）
  - 全套單元測試 `*.test.mjs`：**155/155 PASS**（同步更新 `tests/tenant-members-route.test.mjs` stub）
  - `node tests/tenant-role-schema-live.mjs`（隔離 `postgres:16-alpine`）：**PASS**
  - 正式 `next build` + `check-direct-build.mjs`：**PASS**（建置 `JTR1gPvgLznz8Rf8Ty1s-`，263 來源檔／326 產物檔，Direct 隔離零污染）
- **仍待公司目標環境與上線前作業**：真實企業 IdP／Vault、雙租戶 UAT 端對端授權與撤權演練、逐項資料映射核准及 TR-08 正式切換至 `tenant_rbac_only`。TR-01～08 維持未勾選。

### TR-02 Fleet 批次權限計算接線（本輪增量，建置 `nOTMVgWuUQgaFRwyVvKZ8`）

- `agent-ui-delivery/src/lib/server/controlPlane/tenantRoleStore.ts` 新增 `readTenantRoleBindingsForUser`（單次查詢批次載入使用者於所有啟用租戶的角色綁定，避免 N+1，不一致受限範圍自動略過不擴權）。
- `agent-ui-delivery/src/lib/server/controlPlane/tenantAuthzAdapter.ts` 新增 `filterRuntimePermissionsByTenantRbac`。
- `agent-ui-delivery/src/lib/server/controlPlane/providers.ts`：`PostgresAuthzProvider.getRuntimePermissions()` 與 `getRuntimePermissionsBatch()` 已依 `getTenantRbacMode()` 套用過濾（`legacy_only` 零額外查詢、`dual_intersection` 嚴格取交集、`tenant_rbac_only` 平台管理員僅得 `read`/`test`、未歸戶主機一律拒絕）。
- 驗證結果（2026-12-19）：`npm run typecheck` PASS、全套單元測試 **156/156 PASS**、`node tests/tenant-role-schema-live.mjs` PASS、正式 `next build` + `check-direct-build.mjs` PASS（建置 `nOTMVgWuUQgaFRwyVvKZ8`，263 來源檔／326 產物檔）。

### 最終 CSRF 修正與隔離 PostgreSQL 全流程回歸（Run ID `ce7f5877`）

- `ManagedTenantMembersPanel.tsx` 改為共用 `./api` 的 `readCsrfToken()`（優先讀取記憶體 CSRF Token，再回退 Cookie `cp_csrf`）。
- 驗證結果（2026-12-19）：`npm run typecheck` PASS、`eslint ManagedTenantMembersPanel.tsx` PASS、`node tests/versioned-config-isolated-live.mjs`（Run ID `ce7f5877`，隔離建置＋臨時 PostgreSQL 16）：**全部通過**（`cfg09Migrations0001to0005Idempotent`、`cfg09LegacyWriteBlocked`、`cfg11DirectSaveV12ToV13`、`cfg12ReviewAndApplyV14`、`cfg11RollbackCreatesV15`、`cfg13DualPartyInPlatformApproval`）。

### TR-06～08 雙租戶切換、撤權與回復演練（本機隔離 PostgreSQL）

- 新增 `agent-ui-delivery/tests/tenant-rbac-cutover-drill.mjs` 並於隔離 `postgres:16-alpine` 實測通過：
  - `stageA_preflightGate`：**PASS**（未核准擴權被阻擋）
  - `stageB_dualIntersectionBidirectional`：**PASS**（嚴格交集、雙租戶 `pay`/`ins` 雙向隔離）
  - `stageC_tenantRbacOnlyAndPlatformSeparation`：**PASS**（`platform_admin` 僅得 `read`/`test`，不隱含執行權）
  - `revocationImmediateEffect`：**PASS**（`payAdmin` 降級 `payDev` → `viewer` 後立即拒絕執行）
  - `stageD_rollbackKeepsRevocation`：**PASS**（退回 `dual_intersection` 時已撤權帳號仍拒絕，不因舊表放行）
  - `accountDisablementGlobalRevoke`：**PASS**（帳號停用後跨租戶全域失效）
- 新增操作手冊：[agent-ui-tenant-rbac-cutover-runbook.md](agent-ui-tenant-rbac-cutover-runbook.md)（涵蓋企業 IdP、外部 Vault、preflight 放行閘門、`legacy_only` → `dual_intersection` → `tenant_rbac_only` 步驟及回復程序）。
- **明確界線**：本機無法存取貴司真實企業 IdP、外部 Vault 與正式環境資料映射核准，故未勾選正式上線切換（`TR-08`）。請由目標環境依手冊執行核准後切換。

### Docker Compose 實機 E2E（Keycloak 26.0 + Vault 1.18 + PostgreSQL 16 + 雙租戶 Upstream）

- 新增測試套件 [pocs/agno/tests/tenant-rbac-compose-e2e/](../tests/tenant-rbac-compose-e2e/)（`docker-compose.yml`、`realm-export.json`、`upstream-server.mjs`、`verify.mjs`），以真實 **Keycloak 26.0** OIDC Realm（`agno-tr-test`，`alice`/`bob`/`cletus`/`mary`）、**HashiCorp Vault 1.18** KV v2、**PostgreSQL 16** 與兩台帶 `/__test/calls` 計數器的 Upstream 實測並自動清理容器與 volume：
  - `vaultKvSecretRead`：**PASS**（資料庫僅存憑證參照，實密鑰由 Vault KV 讀取）
  - `postgresMigrations0001to0006`：**PASS**
  - `keycloakOidcAuthAndUserInfo`：**PASS**（需包含 `scope=openid profile email`）
  - `preflightBlocksUnapprovedExpansion`：**PASS**
  - `bidirectionalIsolationAndZeroUpstreamCalls`：**PASS**（拒絕案例皆回 403 且 `upstreamCalls === 0`）
  - `v1alpha2ReviewAndImmediateRevocation`：**PASS**（`bob` 送審→`alice` 獨立核准將 `cletus` 降級為 `viewer`，後續執行請求立即 403 且 upstream 次數不增加）
  - `pgDumpRestorePreservesRevocation`：**PASS**（真實 `pg_dump` / `psql` 還原至 `agent_control_plane_restore`，確認已撤權角色維持 `viewer` v2）
  - `keycloakOutageFailClosed`：**PASS**（停用 Keycloak 容器後 `/userinfo` 立即 fail-closed）
- **仍待貴司目標環境**：實際 AD/企業 IdP 群組屬性與 TLS 憑證、外部 Vault 集群與 AppRole 交付，以及正式環境舊資料的人工逐筆映射核准。

### TR 租戶政策及移轉預演基礎

新增 tenantRolePolicy.ts 的純授權判斷及 tenantMigrationPreflight.ts 的唯讀比較函式。兩者目前沒有接入正式授權提供者、API 或資料庫，不能作為新模式已啟用的證據。預演只接受呼叫端提供的盤點快照，未實作資料擷取、真實權限展開、核准或切換。TR-01～08 均維持待辦。執行 tenant-role-policy.test.mjs 與 tenant-migration-preflight.test.mjs 共八項通過，TypeScript 及相關檔案 ESLint 通過。

接續新增 0006 租戶角色過渡資料表、tenantRoleStore.ts 的唯讀查詢，以及 tenantConfigValidation.ts 的 RoleBinding 文件驗證。資料表目前不替代現有 Team 授權，也未接入設定審核或執行流程。受限 Runtime 清單為空或與模式不一致時讀取拒絕，避免空清單被當成全權。隔離 PostgreSQL 測試確認重複遷移、租戶成員唯一性、角色與環境約束、跨租戶主機拒絕、帳號／租戶停用及空受限範圍。新舊設定與政策測試共 19 項通過。尚須完成寫入、授權提供者、API、UI、資料盤點及切換，再驗證完整 TR-01～08。

另新增一般訂閱及步驟限定訂閱文件的結構驗證，尚未接入正式計畫與套用流程。隔離 PostgreSQL 另驗兩個連線同時建立同一租戶成員時只有一筆成功。執行 tests 目錄下全部 *.test.mjs 時須使用 node --experimental-strip-types，139 項測試通過。Direct 來源檢查通過。此為單元與回歸結果，不能替代跨服務及正式部署驗收。

### 介面增量交接

本次調整 HTML 與 agent-ui-delivery 前端。ManagedHeaderControls 加入登出確認，ManagedTenantSelector 在單租戶顯示名稱，多租戶在 Fleet 環境前切換。以 activeTenantId 重建 Fleet，避免舊查詢啟用先前租戶的主機。原型移除租戶設定首頁的 YAML，匯出留在變更歷史。現有正式查詢仍要求單一租戶標頭，不得以空值模擬全域查詢。跨租戶 Fleet、完整 TR 與正式環境驗證仍待交付。下方 TR 交接描述前一輪的範圍。

## TR｜下一階段交接（規格與 HTML 已調整，產品未實作）

先讀 [TR 任務表](agent-ui-capability-plan.md#tenant-rbac-tasks) 及 [單一租戶角色規格](agent-ui-tenant-rbac.md)。以下歷史段落中的 Team Admin、按團隊授權、四分頁與舊 schema 僅描述原版本。不得以舊 PASS 或原型截圖關閉 TR。

1. 在 agent-ui-delivery 中盤點身分來源、資料表、授權與快取、API 路由、測試 fixture 及匯入工具。列出 Team、team_admin、managedTeamIds、ownerTeamId、per_team 的實際用途，排除原生 Agno Team。先固定舊版等權比較測試，再做 TR-01／02。
2. 核對 src/lib/server/controlPlane/configAsCode.ts、versionedConfig.ts 及其儲存和套用端。拆開舊 Team 管理及 Agno 元件，落實新文件驗證、唯一約束、授權摘要、提供方核准、一般訂閱與指定步驟兩條路徑。保留既有 idempotency、審核、版本、gitops 同步、失敗與緊急封鎖。
3. TR-04／05 使用伺服器回傳的作用範圍及動作接 UI，先做一次完整 UAT 閉環，再擴充其餘情境。勿將 HTML 的角色索引、顯示名、模擬身分或固定資料轉成正式授權邏輯。
4. TR-06～08 依 [驗收清單](agent-ui-verification-evidence.md#tenant-rbac-tests) 補齊 PostgreSQL、API、瀏覽器、舊資料預演及回復證據。未驗項目保留待辦。本次不變更正式服務、資料庫、憑證、部署或 GitOps 設定。


本文件隨實作持續更新，供中斷後直接續接；最新 checkpoint 放在最上方。詳見[完整功能與驗收 checklist](agent-ui-capability-plan.md)與[UI 驗收及截圖證據](agent-ui-verification-evidence.md)。所有時間為台灣時間。只記錄本 POC 已觀察到的結果，不把其他 POC 的驗收結果移植成本 POC 證據。較早 checkpoint 的未勾選框代表當時尚未完成；目前待辦以本文件最上方「尚待資料、服務或裝置能力」及能力計畫中未完成主項／子項為準。

## Versioned Configuration Handoff

### 2026-12-19 CFG-09～15 本機實作與驗證 checkpoint（建置 `gz8IiJSVO0kO6toFHnoqB`）

- **CFG-09 模式與遷移**：`config.ts` 新增 `versioned`（未設定維持 `legacy`，未知值拒絕啟動）；`tenants.ts` 封鎖 `versioned` 下的舊設定直寫（回 `409 config_managed_by_platform`）；新增 `db/migrations/0005_versioned_configuration.sql`（`cp_config_revisions`、`cp_config_change_decisions`、`cp_tenants.quota_limits`、`cp_config_plans.decision/resource_keys/source_revision`、`cp_config_changes.intent/change_revision/approval_requirements/resource_keys/source_revision/blocked_reasons` 及 `blocked` 狀態）。
- **CFG-10 風險分類**：新增 `src/lib/server/controlPlane/versionedConfig.ts`，實作 `resolveTenantQuotaLimits`、`classifyVersionedPlanRisk`（核定內直存、超額送審、超硬上限或非正整數阻擋、純顯示欄位直存、混合批次取最嚴格、空差異 `no_change`）與 `evaluateApprovalProgress`（禁自審、同一人不可代表跨租戶雙方）。
- **CFG-11～13 交易式版本／審核／回復核心**：新增 `src/lib/server/controlPlane/versionedStore.ts`（`ensureBaselineRevisions`、`createVersionedPlan`、`commitOrSubmitVersionedChange`、`recordVersionedDecision`、`listConfigRevisions`），修正 `configStore.ts` 的 `environments` 排序正規化（避免 PostgreSQL 與 YAML 排序不一致誤判變更）。
- **API 路由**：新增 `/tenants/[tenantId]/config/changes/[changeId]/decisions`、`/platform/config/changes/[changeId]/decisions`、`/tenants/[tenantId]/config/revisions`、`/platform/config/revisions`；擴充 `configHandlers.ts` 支援 `reviewable=true`、`intent: 'save' | 'submit'` 與 `sourceRevision` 回復。
- **CFG-14 前端 UI**：升級 `ProposalDialog.tsx`（直接儲存按鈕 vs 送審按鈕、`applied` vs `in_review` 回饋）與 `ManagedTenantsServices.tsx`（保留四主分頁，第四頁改為 **變更中心**：待我審核／我的申請／變更歷史與「比較與回復」；租戶設定帶入伺服器 `quotaLimits` 提示）。
- **驗證結果**：
  - `tsc --noEmit`：PASS（0 錯誤）。
  - `eslint src`：PASS（0 錯誤，移除未用匯入後零警告）。
  - 單元測試：PASS（**126/126**，含新增 `tests/versioned-configuration.test.mjs`）。
  - `next build` + `check-direct-build.mjs`：PASS（建置 `gz8IiJSVO0kO6toFHnoqB`，245 來源檔／297 產物檔）。
  - `node tests/versioned-config-live-e2e.mjs`（Run ID `b383fac4`，實機 PostgreSQL 16 + 無任何 Git 環境變數）：**PASS**（`cfg09Migrations0001to0005Idempotent`、`cfg09LegacyWriteBlocked`、`cfg11DirectSaveV12ToV13`、`cfg12ReviewAndApplyV14`、`cfg11RollbackCreatesV15`、`cfg13DualPartyInPlatformApproval`）。
- **目標環境待驗（CFG-16）**：企業 IdP、外部 Vault、多副本跨節點失效通知與備份還原演練。

---

**歷史 CFG 交接**。本段保留先前交付背景，現行任務以 [TR-01～08](agent-ui-capability-plan.md#tenant-rbac-tasks) 為準。

### 接手前先核對現況

既有建置 x6vZwSBpAlgkoFbTr30lu 記錄了 HYB-05～10 的本機成果。角色範圍、目錄分頁、本人申請、withdrawn 和提案介面已有基礎，請先讀最新程式與測試。下方早期「待新增撤回」「只判斷 managedTeamIds」等描述屬歷史背景。以下路徑相對於 agent-ui-delivery。

| 次序 | 既有接手點 | 本輪差異 |
| --- | --- | --- |
| 09 | src/lib/server/controlPlane/config.ts、types.ts、db/migrations/0003 與 0004 開頭的遷移 | 現有 legacy、gitops 之外顯式加入 versioned。先盤點 cp_config_*、有效資源、稽核與封鎖，需擴充時新增遷移，不改已交付歷史 |
| 10～11 | 同目錄 configAsCode.ts、configYaml.ts、configStore.ts、rbac.ts、tenants.ts | 重用標準化、授權與相依檢查。先寫 20 → 25 可直存、20 → 40 需審、越權或 101 拒絕的測試。接上交易儲存、讀回、版本比較及回復 |
| 12～13 | configHandlers.ts、configStore.ts、hybridExecution.ts、src/app/api/control-plane/v1 | 重用 plans、changes、mine、withdraw、suspensions。新增真實審核資格、決策競爭及生效後重新驗權。GitOps 專用分支不能被當成新版通用寫入障礙，也不能關掉舊寫入保護 |
| 14～15 | src/components/managed 下 ManagedTenantsServices.tsx、ProposalDialog.tsx、ManagedConfigManagement.tsx、ManagedContext.tsx、api.ts | 保留四分頁及範圍隔離。將原「我的申請」併入變更中心，按伺服器決策區分直接儲存與預覽送審。YAML 匯入不走第二條路 |
| 16 | tests/tenant-permission-workflow.test.mjs、tests/multi-tenant-config-as-code.test.mjs 及既有 PostgreSQL / Playwright 測試 | 追加矩陣及版本切換測試，保留原模式的既有斷言。提交每條案例的實際結果與未驗證範圍 |

先完成一個垂直流程再擴充資源。公司實際核定額度、硬上限、審核授權群組及保留政策需由部署端確認。測試數字不得成為產品預設。選配 Git 鏡像無需先建。

## Tenant Permission Handoff

### 2026-12-19 HYB-05～10 本機實作與驗證 checkpoint（建置 `x6vZwSBpAlgkoFbTr30lu`）

- **HYB-05 授權範圍補齊**：
  - `src/lib/server/controlPlane/types.ts`、`rbac.ts`：新增 `DelegatedTeamAdminScope`、`isDelegableRole`、`getDelegatedTeamAdminScopes`、`canManageTeamInScope`，並讓 `evaluatePolicy` 同時核對 `teamId` 與 `environment`。
  - `src/lib/server/controlPlane/configAsCode.ts`：新增 `ActorAuthzContext`、`hasDelegatedScope`、`evaluateResourceAccess` 與逐筆目標檢查 `checkChangeAuthorization`（含提供方僅可 `delete` 自身發布之綁定、Team Admin 僅可委派一般角色、禁自授／升權、批內任一越界整批拒絕）。
  - `src/lib/server/controlPlane/configStore.ts`、`configHandlers.ts`：新增 `loadActorAuthzContext`，移除原先以 `managedTeamIds.length > 0` 判斷寫入與 YAML 可見性的寬鬆路徑；`createConfigPlan`、`submitConfigChange`（送審時重驗現況授權，預覽後撤權回 `403`）與 `GET C/resources` 皆改為逐資源／逐筆驗權。
- **HYB-06 整合能力授權**：
  - 升級 `src/app/api/control-plane/v1/tenants/[tenantId]/capabilities/route.ts`：支援 `q` 搜尋、`status` 篩選與先授權再統計分頁（`summary`）；分列單位訂閱狀態、`personalPermission`（本人執行權）、資料範圍、獨立 `pendingChange`（不覆蓋生效值）及後端計算之 `availableActions`。
  - 升級 `src/app/api/control-plane/v1/tenants/[tenantId]/publications/[id]/bindings/route.ts`：改用 `hasDelegatedScope` 並支援 `q`、`status`、`page`、`pageSize` 分頁。
- **HYB-07 共用變更流程與我的申請**：
  - 新增 `db/migrations/0004_tenant_permission_workflow.sql`（為 `cp_config_changes.status` 加入 `withdrawn` 狀態與 `created_by` 索引）。
  - `configStore.ts`、`configHandlers.ts`：新增 `withdrawConfigChange` 與 `POST /tenants/[tenantId]/config/changes/[changeId]/withdraw`、`POST /platform/config/changes/[changeId]/withdraw`（CSRF、原提交者、僅 `in_review`、冪等重送 200、競爭 409、稽核紀錄）；`applyTrustedConfigSnapshot` 拒絕套用 `withdrawn` 提案；`GET C/changes` 支援 `?mine=true` 與後端分頁。
  - 新增共用元件 `src/components/managed/ProposalDialog.tsx`（兩步填表／預覽差異、返回修改保留輸入、穩定 `Idempotency-Key`、409/412 衝突保護、`Esc` 關閉與焦點回復）。
- **HYB-08～10 統一介面**：
  - 升級 `src/components/managed/ManagedTenantsServices.tsx` 為「租戶與權限」四分頁：**能力授權**（關係圖每頁最多 5 筆／表格共用篩選與選取、桌面右側 `sticky` 詳情、使用／提供切換與比較使用單位、保留 HYB-03 預檢）、**成員與角色**（先列本人角色、既有成員選單、Team Admin 僅限一般角色、移除保留帳號）、**租戶設定**（Platform Admin 新增／改名配額／移除計畫並標明影響全租戶）、**我的申請**（`mine=true` 與撤回待審）。
- **驗證結果**：
  - `tsc --noEmit`：PASS（0 錯誤）。
  - `eslint src`：PASS（0 錯誤、0 警告）。
  - `node --experimental-strip-types --test agent-ui-delivery/tests/*.test.mjs`：PASS（**122/122**，含新增 `tests/tenant-permission-workflow.test.mjs`）。
  - `next build` + `check-direct-build.mjs`：PASS（建置 `x6vZwSBpAlgkoFbTr30lu`，239 來源檔／281 產物檔）。
  - `node tests/hyb-11-live-e2e.mjs`（Run ID `60e0db4c`，實機 PostgreSQL 16 + 正式版 Next.js + Playwright Chrome 1440／1024／375 px，臨時容器已自動清理）：**PASS**（`migrations0001to0004Idempotent`、`hyb05ScopedAuthzAndYaml`、`hyb06Scale1000And200AndPermissions`、`hyb07And08SubmitMineWithdraw`、`hyb09RoleDelegation`、`playwright1440_1024_375ZeroOverflow` 全數通過）。
- **公司目標環境待驗證項目**：真實 Git 供應商／受保護分支 CI、企業 IdP、外部 Vault 集群與跨副本多節點快取同步。

---

早期 HYB 設計交接（其後已完成部分實作）。歷史範圍以[HYB-05～11 任務表](agent-ui-capability-plan.md#tenant-permission-tasks)為準。[原型](agent-ui-ux-prototype.html#hybrid)示範操作，[既有本機結果](agent-ui-verification-evidence.md#config-as-code-verification)保留為回歸基準。以下路徑相對於 agent-ui-delivery，不把原型假資料或前端角色判斷移植成正式授權。

1. **先補授權測試（HYB-05）**。檢查 src/lib/server/controlPlane/tenants.ts、configHandlers.ts、configStore.ts。已有租戶標頭與成員檢查，但設定寫入入口和 YAML 可見性仍有以 managedTeamIds 數量判斷的路徑。先用同一人管理甲組、僅能看乙組的案例驗證目標範圍，再把共用判斷接至各入口。
2. **接通一筆申請（HYB-06、07）**。從 src/components/managed/ManagedTenantsServices.tsx 現有目錄出發，重用 ManagedContext.tsx、api.ts 和 ManagedConfigManagement.tsx 的計畫與送審邏輯。補本人篩選、撤回與衝突處理。既有列表含受影響租戶，不可直接當作「我的申請」。撤回尚缺專用處理與狀態，依[API 差異](agentos-api-contract.md#tenant-permission-contract)補測。
3. **逐項接表單（HYB-08～10）**。沿用 configAsCode.ts 六類設定模型、ManagedAccess.tsx 的成員選取與原有政策。逐項核對 Schema 與允許動作，不做通用表單建構器。新增欄位前先確認既有模型無法表達。
4. **交付（HYB-11）**。延伸 tests/multi-tenant-config-as-code.test.mjs、tests/multi-tenant-live-e2e.mjs，依[同編號驗收案例](agent-ui-verification-evidence.md#tenant-permission-acceptance)留存結果。實際公司 Git、CI、IdP、Vault 與多副本環境另列，不沿用本機通過結論。

## Config as Code Handoff

### 2026-12-18 Multi-Tenant（HYB-01～04）與 Config as Code（CFG-01～08）實作與實機驗收 checkpoint

- **完成基準**：獨立前端 `agent-ui-delivery`（正式建置 `alAc_kBn2T9-SuPR-lDZR`）已完成 **HYB-01～04** 與 **CFG-01～08** 本機實作、靜態檢查、118/118 單元測試、實機 PostgreSQL 16 + Next.js + Playwright（1440×900／375×900）E2E 驗收，並維持 Direct 模式與既有未切換 Managed 模式 100% 向下相容。
- **階段進度**：
  - [x] **Phase 1（DB Migration & 設定旗標）**：完成 `db/migrations/0003_multi_tenant_and_config_as_code.sql`（`cp_tenants`、`cp_tenant_members`、`cp_shared_services`、`cp_service_subscriptions`、`cp_config_plans`、`cp_config_changes`、`cp_config_sync_state`、`cp_config_suspensions`、`cp_workflow_run_dependencies` 及既有表之 `tenant_id` 欄位）、`config.ts`（`CONTROL_PLANE_MULTI_TENANT`、`CONTROL_PLANE_CONFIG_MODE`、`getGitOpsSourceConfig`）與 `types.ts`。
  - [x] **Phase 2（CFG-01/02/03/04/05/07/08 核心引擎）**：完成 `configYaml.ts`（零外部相依安全 YAML 解析與正規化，拒絕重複鍵、anchor/alias、tab 與 prototype 污染）、`configAsCode.ts`（六類資源 Schema、路徑與相依圖循環／跨環境檢查、Plan/Diff、雙邊審核政策與簽章證據驗證、到期立即失效與緊急封鎖優先判定、移轉切換就緒檢查）及 `configStore.ts`（交易式快照套用、冪等送審、獨立緊急封鎖與解鎖）。
  - [x] **Phase 3（HYB-01/02/03/04 與既有 API 隔離）**：完成 `tenants.ts`、`hybridExecution.ts`（HMAC-SHA256 短期委派憑證簽驗、消費方分區 fail-closed、`operationId` 原子去重、每租戶並行配額、Workflow Preflight），並於 `providers.ts`、`auth/me`、`fleet.ts`（租戶隔離快取鍵與共用主機全域 Queue/Approvals 遮蔽）、`users`、`runtimes`、`teams`、`role-bindings`、`agentos` 代理套用 `X-Tenant-Id` 強制檢核與 `gitops` 寫入阻擋（`409 config_managed_by_git`、`POST /users` 夾帶角色整筆原子拒絕）。
  - [x] **Phase 4（Control Plane API 路由）**：完成 `/me/tenants`、`/tenants/[tenantId]/{capabilities,bindings,publications/[id]/bindings,workflows/[id]/preflight,runtimes/[id]/runs/[runId]/dependencies}`、`/tenants/[tenantId]/config/{resources,plans,changes,changes/[changeId],sync,reconcile,suspensions}`、`/platform/config/{resources,plans,changes,sync,reconcile}`（刻意不開放公開 apply／直接回滾／直接解鎖／直接寫入綁定端點）。
  - [x] **Phase 5（前端 UI：HYB-01～04 & CFG-06）**：完成 `api.ts`（自動附帶 `X-Tenant-Id`）、`ManagedContext.tsx`（頁首租戶切換器與世代防過期回應隔離）、`ManagedTenantsServices.tsx`（服務目錄、訂閱清單、HYB-03 Preflight）、`ManagedConfigManagement.tsx`（已套用資源／變更申請／YAML 提案預覽／同步與偏差／緊急封鎖，無直接儲存旁路）與 `ControlPlane.tsx` 掛載。
  - [x] **Phase 6（完整測試與實機驗收）**：
    - `tsc --noEmit` 與 `eslint src`：PASS（0 錯誤、0 警告）。
    - `node --experimental-strip-types --test tests/*.test.mjs`：PASS（**118/118**，含新增 `tests/multi-tenant-config-as-code.test.mjs` 6 大組涵蓋 CFG-01～08 與 HYB-03）。
    - `next build` + `check-direct-build.mjs`：PASS（建置 `alAc_kBn2T9-SuPR-lDZR`，236 來源檔／273 產物檔，Direct 隔離零污染）。
    - `node tests/multi-tenant-live-e2e.mjs`（Run ID `23104f94`，實機 PostgreSQL 16 + 正式版 Next.js + Playwright Chrome 1440×900／375×900，臨時容器已自動清理）：**PASS**（Migration 冪等重跑、三租戶隔離、舊寫入 409 與 `POST /users` 原子拒絕、目錄與訂閱、Preflight、Plan／冪等送審／衝突、緊急封鎖立即阻擋 Preflight、Reconcile 拒絕任意分支、1440/375 px 零頁面錯誤與零水平溢出）。
- **尚待公司目標環境驗證項目**：實際公司 Git 供應商／受保護分支 CI、真實企業 IdP 群組同步、外部 Vault 集群與跨副本多節點快取同步。

早期設計紀錄（已由上方本機實作接續）｜完成[設定管理設計](agent-ui-config-as-code.md)、[介面修訂](agentos-api-contract.md#config-as-code-api)與[待驗收案例](agent-ui-verification-evidence.md#config-as-code-verification)。本次只修改文件，未建置 Git 整合、Schema、同步程序或新畫面。下方 HYB 原型的「已授權」為模擬結果。

1. 先做 CFG-01、02 與 HYB-01。以支付開發課、保險系統部、技術服務處建立 UAT 測試資料，盤點現有 users、teams、role-bindings、runtimes 寫入。特別檢查 POST /users 的選配角色建立流程。切換前保持既有部署行為。
2. CFG-03、04、05、08 以單一 Impact Analysis 訂閱走完預覽、雙方審核、合併、套用、拒絕與撤銷。舊 HYB 直接寫入綁定草案已撤回，不建立第二條寫入路徑。
3. CFG-06、07 驗收使用者提案及維運復原。正式啟用前核對[交付清單](agent-ui-capability-plan.md#config-as-code-scope)及全部隔離案例。Git 平台、審核群組、授權新鮮度上限、複核時限及實際庫隔離方式待部署方配置。

## Hybrid Multi-Tenant Handoff

2026-12-18（台灣）｜完成 [HYB 設計](agent-ui-capability-plan.md#hybrid-multi-tenant-scope)、[API 提案](agentos-api-contract.md#hybrid-multi-tenant-api) 與 [HTML 情境](agent-ui-ux-prototype.html)。Managed 的 Control Plane 新增「租戶與服務」，以獨立假資料演示單位自建項目、共用服務目錄、服務類別篩選、提供方授權清單、流程預檢、子 Run 逾時與查詢。Alice 可切三租戶（支付開發課、保險系統部、技術服務處），Bob／Cletus 僅支付開發課，Mary 僅保險系統部。此角色對照只供展示，正式租戶關係須由後端取得。

早期原型交接（已由上方本機實作接續）。當時規劃先建立兩個使用方與一個提供方 UAT 租戶、同名資料與受限測試帳號，驗證舊 Managed 路徑不能繞過租戶檢查，再接 單位自建流程 → Impact Analysis。未變更 agent-ui-delivery、原生 Workflow、資料庫或部署。[驗收界線](agent-ui-verification-evidence.md#hybrid-multi-tenant-verification)。

## Fleet Monitoring & Scale UI Handoff

### 2026-12-17 實作與雙模式驗收 checkpoint

獨立前端 `agent-ui-delivery`（正式建置 `S6-0uqiliRlfsVHPHNm3F`）已完成 **`FLT-01`～`FLT-08`** 實作、單元測試、Direct 無後端與 Managed 實機 PostgreSQL 16 驗收，並補齊 README 與實機截圖：

- **FLT-01（批次授權與後端分頁）**：`src/lib/server/controlPlane/{types,rbac,providers}.ts` 新增 `AuthzProvider.getRuntimePermissionsBatch` 與 `computeRuntimePermissionsBatch` 消除 N+1 查詢；`GET /api/control-plane/v1/runtimes` 支援 `page`、`pageSize`、`sort`（預設 `fault_first`）、`environment`、`teamId`、`health`、`q` 並維持先授權再計算全量 `summary` 與分頁。
- **FLT-02（多機狀態聚合器）**：新增 `src/lib/server/controlPlane/fleet.ts` 與 `/api/control-plane/v1/fleet/{summary,refresh}`，實作受控併發池（預設 6，上限 10）、單台 5s 逾時、20s TTL 快取與 Single-flight 去重、`(runtimeId, revision, credentialId, opsScopeHash)` 快取隔離、上游 401 隔離、Queue 503 `not_configured` 抑制與每使用者 10s 節流（429）；於 `POST/PATCH/DELETE /runtimes` 與 `/test` 串接快取失效。
- **FLT-03 / 05（Direct 受控批次檢查與搜尋釘選切換器）**：新增 `src/control/fleetPrefs.ts`（Direct／Managed 按 `userId` 隔離保存釘選上限 5 與最近切換上限 3，登出即清除）與 `src/control/checks.ts` 的 `runControlledBatchChecks`（上限 4 並行、略過缺 Token 連線、支援全部中止）。升級 `ConnectionManager.tsx` 與 `control.css` 的 `Select AgentOS` Popover（頂部固定搜尋框與環境膠囊、Pinned／Recent 分區、限高捲動、底部固定管理連結）。
- **FLT-04 / 06 / 07（多機看板、分頁、Sticky 詳情與折疊分組）**：沿用既有視覺基底升級 `ManagedFleet.tsx`、`ManagedContext.tsx`、`Connections.tsx` 與 `globals.css`（修正 375 px 頂部工具列換行），提供三視圖（雙欄＋Sticky 詳情／多機總覽表／狀態卡片牆）、異常優先排序、環境／團隊折疊分組、Managed 後端分頁（25／50）與 Direct 超過 20 筆自動分頁，以及選配 30s 前景自動刷新（背景分頁自動暫停）。
- **FLT-08（驗證與截圖）**：`tsc --noEmit`、`eslint src`（0 錯誤 0 警告）、112/112 單元測試（含 `tests/fleet-scale.test.mjs`）、`next build` + `check-direct-build.mjs`（210 來源檔／199 產物檔）、`tests/fleet-browser-verify.mjs`（Direct 24 台 0 平台請求＋Managed 28 台 1440／375 px 零溢出）與 `tests/fleet-managed-live-e2e.mjs`（實機 PostgreSQL 16 + 26 台登錄 + `/runtimes` 分頁 + `/fleet/summary` 聚合 + `/fleet/refresh` 429 節流，臨時容器已清理）全數通過。截圖存於 `agent-ui-delivery/docs/screenshots/fleet-*.png` 並已更新至 `agent-ui-delivery/README.md`。

### 2026-12-17 規劃交接

本次僅新增 [FLT-01～08 任務](agent-ui-capability-plan.md#fleet-monitoring--scale-ui-scope)、[待驗矩陣](agent-ui-verification-evidence.md#fleet-monitoring--scale-ui-verification)與 [API 草案](agentos-api-contract.md#fleet-monitoring--scale-ui-api)，尚未修改前端或後端程式碼。接手基準為已完成 `MGD-01～09` 驗收之獨立前端 `agent-ui-delivery`（建置 `v_WrRwvmDrueCHQmlhXKr`）。

| 順序 | 接手工作與現況盤點 | 主要涉及檔案（相對於 `agent-ui-delivery/`） |
| --- | --- | --- |
| FLT-01 | 目前 `GET /api/control-plane/v1/runtimes` 未分頁，且於 `for` 迴圈逐列 `await authz.getRuntimePermissions(...)` 造成 N+1 查詢。需改為批次載入權限綁定後計算，並補上 `page`、`pageSize`、`sort`、`health`、`teamId` 參數，維持先授權再計算 `summary` 與分頁。 | `src/app/api/control-plane/v1/runtimes/route.ts`、`src/lib/server/controlPlane/{providers,rbac}.ts` |
| FLT-02 | 新增伺服器端多機狀態聚合器（`fleet.ts`）與 `GET /fleet/summary`、`POST /fleet/refresh`。使用受控併發池（預設 6，上限 10）、單台逾時（預設 5s）、短時快取（TTL 15～30s）與 Single-flight 去重；依各台已記錄的能力狀態跳過已知 `not_configured`／`unsupported` 的選用服務（如 Queue 503），且上游 401 僅標記該台狀態不可觸發平台登出。 | `src/lib/server/controlPlane/fleet.ts`、`src/app/api/control-plane/v1/fleet/{summary,refresh}/route.ts` |
| FLT-03 | Direct 模式於瀏覽器端實作受控併發檢查佇列（上限 4 台並行），僅由使用者手動點擊觸發，跳過缺 Token 非公開項目，支援「全部中止」與 `AbortController` 頁面離開取消，確保開頁仍為 0 次背景請求。 | `src/control/checks.ts`、`src/components/control/Connections.tsx` |
| FLT-04 | 建立多機狀態總覽視圖（卡片／緊湊表格切換），整合異常台數、總待審數（附有效回報分母）、總排隊數與單台快捷入口；新增預設關閉的前景自動刷新開關（`visibilitychange` 隱藏即暫停）。點「進入工作區」才切換 `activeId`，不改變單機工作區隔離架構。 | `src/components/managed/{ManagedFleet,api}.tsx`、`src/components/control/Connections.tsx` |
| FLT-05 | 目前 `Select AgentOS` Popover（`ConnectionManager.tsx`）一次展開全部連線且無搜尋框，超過 15 台會撐滿視窗並把底部管理按鈕推出畫面。需改為頂部固定搜尋框與環境篩選、最上方顯示釘選（最多 5 台）與最近使用（最多 3 台）、清單區固定 `max-h` 捲動、底部 Footer 固定。 | `src/components/control/ConnectionManager.tsx`、`src/app/control.css` |
| FLT-06 | 目前 `ManagedFleet.tsx` 左側清單無分頁、右側詳情無 `sticky`，捲動深處點選會與右側詳情脫節；`Connections.tsx` 檢查結果亦固定在清單最底端。需分別補齊分頁（25/50 與 20/50）、桌面右側 `sticky` 獨立捲動詳情，及 375 px 抽屜／詳情返回定位。 | `src/components/managed/ManagedFleet.tsx`、`src/components/control/Connections.tsx`、`src/app/control.css` |
| FLT-07 | 補齊預設「異常優先（Fault-first）」排序、按環境／團隊折疊分組與單台釘選持久化（Direct 存 `localStorage` 非機密鍵；Managed 按 `userId` 隔離並於登出清除），核對長字串 `truncate` 與 375 px 零溢出。 | `src/control/connections.ts`、`src/components/managed/ManagedFleet.tsx`、`src/components/control/Connections.tsx` |
| FLT-08 | 補齊 50／200 台規模單元與 Playwright 1440／375 px 測試，及實機雙版本（`3.2.1` + `2.9.0`）混合離線／逾時／401／Queue 503 的聚合 E2E 腳本，維持 `check-direct-build.mjs` 通過。 | `tests/fleet-*.{test.mjs,mjs}`、`pocs/agno/tests/managed-e2e/verify.mjs` |

### 實作注意事項（防踩雷）

- **快取隔離紅線**：`FLT-02` 的伺服器端快取若跨使用者共享，必須以「該台 Runtime 的 `credentialId` + `revision` + 授權能力遮罩」作為快取鍵，不可把有 `approval.decide`／敏感摘要權限的聚合結果直接回傳給無權限的 `Viewer` 或其他團隊成員。
- **不把多機聚合變相做成跨機混寫**：總覽看板只提供「狀態讀取」、「單台重查」與「切換並進入該台工作區」；任何 Chat、Workflow 執行、Approval 決議或設定修改仍須在確認單一目標 Runtime 後執行。
- **Direct 零依賴回歸**：`FLT-03 / 05 / 06 / 07` 的 Direct 改動不得匯入任何 `src/lib/server/controlPlane/*` 模組，建置後必跑 `node scripts/check-direct-build.mjs`。

## Managed Control Plane Handoff

### 2026-12-17 實作與本機 Docker E2E 驗收 checkpoint

獨立前端 `agent-ui-delivery`（基於 `624f11b`，正式建置 `v_WrRwvmDrueCHQmlhXKr`）已完成 **MGD-01～09** 及所有子項（`01a/01b`、`03a/03b`、`04a`、`05a/05b/05c`、`06a`、`07a/07b`、`08a`、`09a`）之實作與本機 Docker E2E 驗收（報告：[managed-e2e-report.json](agent-ui-cap-321/managed-e2e-report.json)）：

- **MGD-01 / 01a / 01b（模式隔離與純前端交付）**：`src/app/page.tsx` 改為 Server Component，依 `CONTROL_PLANE_MODE`（預設 `direct`，未知值拒絕啟動且不回退 Direct）分派至 `DirectApp` 或 `ManagedApp`。`direct` 模式下所有 `/api/control-plane/v1/*` 回 404 且零平台請求、零 DB／Vault 初始化；新增純 UI Compose `pocs/agno/docker-compose.ui-only.yml`。`scripts/check-direct-build.mjs` 同步攔截原型示範按鈕與情境字串。
- **MGD-02（PostgreSQL 與版本化遷移）**：新增 `db/migrations/0001_control_plane_auth.sql`、`0002_runtime_registry.sql` 與 `scripts/cp-migrate.mjs`。分離 `cp_migrator`、`cp_app`、`agno_app` 角色、移除應用超級使用者權限、收緊 `PUBLIC` 權限並驗證 `agent_control_plane` 與 `ai` 跨庫隔離與 `pg_dump`。
- **MGD-03 / 03a / 03b（HashiCorp Vault 與 Compose）**：新增 `src/lib/server/controlPlane/{config,vault,db}.ts`、`pocs/agno/docker-compose.managed.yml`（支援外部 Vault 或 `--profile local-vault`）與 `pocs/agno/vault/vault.hcl`。透過 AppRole 取得短期動態 DB 租約、自動續租／換池／失效重連（拒絕 root token、禁止回退固定密碼）；KV 僅按需於授權後讀取。`GET /api/control-plane/v1/services` 限 Platform Admin 唯讀查看，開頁不探測外部選配整合。
- **MGD-04 / 04a（帳號、Argon2id、Session 與 CSRF）**：新增 `src/lib/server/controlPlane/{password,http}.ts`、`scripts/cp-bootstrap-admin.mjs`（限執行一次）與 `/api/control-plane/v1/auth/{login,me,logout,change-password}`、`/users`、`/[id]`、`/reset-password`、`/revoke-sessions`。採 `hash-wasm` 加鹽 Argon2id、登入滑動視窗限速（429）、`HttpOnly`/`SameSite=Lax` Cookie + Double-Submit Hash CSRF、跨分頁登出同步與最後管理員停用防護（409）。
- **MGD-05 / 05a / 05b / 05c（五角色 RBAC、可替換介面與稽核）**：新增 `src/lib/server/controlPlane/{types,rbac,providers,audit}.ts`、`/teams`、`/teams/[id]/{members,role-bindings}`、`/role-bindings`、`/audit-events`。實作五種固定角色、12 項預設全拒敏感動作、指定連線覆寫／衝突拒絕、Team Admin 委派邊界與防自授／升權；提供可替換的 `AuthProvider`／`AuthzProvider`（內建 `postgres` 與契約測試用 `enterprise_stub`）；稽核預設去敏 JSON 輸出至 stdout，未接查詢表時回 `not_configured`。既有 `/api/agentos` 於 Managed 模式回 403 封鎖，`/api/providers/*` 與 `/api/integrations/status` 套用 Managed 認證與授權。
- **MGD-06 / 06a / 07 / 07a / 07b / 08 / 08a（Runtime Registry、受控代理與管理畫面）**：新增 `src/lib/server/controlPlane/runtimes.ts`、`/runtime-options`、`/runtimes`、`/runtimes/[id]`、`/runtimes/[id]/test`、`/runtimes/[id]/agentos/[...path]` 及 `src/components/managed/{api,ManagedLogin,ManagedFleet,ManagedAccess,ManagedAudit,ManagedServices,ManagedApp}.tsx`。支援核准目的地／憑證參照、`service_account`／`per_team`、樂觀鎖 `expectedRevision`（409）、三段檢查（`/health`→`/info`→`/config`）、Prompt／Trace 去敏裁切、上游 401 隔離（不清除平台登入）、執行前確認與 1440／375 px 響應式介面。
- **MGD-09 / 09a（驗證與未驗範圍）**：`tsc --noEmit`、`eslint src`、109/109 Node 單元測試、`next build` + `check-direct-build.mjs`（206 來源檔／190 產物檔）與 `pocs/agno/tests/managed-e2e/verify.mjs` 全數通過；所有臨時容器已自動清理。公司實際 IdP／外部企業 Vault 集群與 TLS 憑證仍待公司環境實測。

### 2026-12-16 規劃交接

本次僅新增 [MGD-01～09 任務](agent-ui-capability-plan.md#managed-control-plane-scope)、[待驗矩陣](agent-ui-verification-evidence.md#managed-control-plane-verification)與 [API 草案](agentos-api-contract.md#managed-control-plane-api)。尚未修改前端、部署、DB 或 Vault。下方 NET、PROV 及雙機切換的完成紀錄只涵蓋當時版本。

| 順序 | 接手工作與現況 |
| --- | --- |
| MGD-01～03 | [Compose](../docker-compose.yml) 的 agent-ui 使用獨立前端建置，現有 agno-db 以示範帳號初始化，agentos 也用該帳號連線。先查實際角色與既有 volume，再建立專用權限、輪替舊憑證並更新使用端。只改初始化環境變數無法更新既有帳號。Managed 建議採獨立 Compose overlay，連外部 Vault 時不啟本機 Vault。 |
| MGD-04～05 | 在獨立前端的 Next.js server 模組建立 PostgreSQL 認證與授權。盤點既有 /api/agentos、/api/providers、/api/integrations 與瀏覽器直連入口。完成匿名、越權、撤銷及企業替換測試前，集中管理保持關閉。 |
| MGD-06～08 | 先補 registry migration 與受控代理，再接 Connections 和 Fleet。沿用原生 AgentOS 與既有能力偵測。瀏覽器舊設定不得自動上傳。 |
| MGD-09 | 回報獨立前端與本 POC 的 revision、映像、migration 版號、Compose 組合、測試結果及去敏證據。公司 IdP、授權來源與 Vault 登入方式仍待目標環境確認。 |

Vault 是本案選用的服務憑證管理方案。使用者密碼由 PostgreSQL 保存不可逆雜湊。應用程式取得 Vault 身分的材料須獨立交付，不能將常駐 token 寫回 Compose。參考 [Vault PostgreSQL](https://developer.hashicorp.com/vault/docs/secrets/databases/postgresql)、[AppRole](https://developer.hashicorp.com/vault/docs/auth/approle/approle-pattern)、[PostgreSQL Schema 權限](https://www.postgresql.org/docs/current/ddl-schemas.html)與 [OWASP 密碼儲存](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)。

### 2026-12-16 接手補充　最小部署優先

- 先讀[啟動依賴表](agent-ui-capability-plan.md#啟動依賴與交付限制)、[憑證分工](agentos-api-contract.md#managed-credential-ownership)與[五角色矩陣](agentos-api-contract.md#managed-authorization-matrix)。MGD-01a、03a、05a、07a 隨主項交付。先前討論的三角色版本已擴充為五角色。服務例子不代表要建立整合、服務容器或必填金鑰。
- 快速開始第一條路徑保留獨立前端的 yarn dev 與正式建置，另給只執行 UI 的容器方式。不要把既有 POC Compose 的 agent-ui → agentos → agno-db 依賴當作體驗前提。Managed 另列本機 Vault 與沿用公司 Vault 的啟動方式，不重複部署。
- 將 Direct 零設定、Managed 空 Registry 與選配失效列為獨立回歸。檢查建置時模組載入、環境變數驗證、Compose depends_on 和 healthcheck，避免隱性依賴。本次僅更新規格，尚未執行這些測試。

### 2026-12-16 原型對照交接

[互動原型](agent-ui-ux-prototype.html)已提供離線設計預覽。依[任務補充](agent-ui-capability-plan.md#mgd-原型對照與交付細節)、[互動契約](agentos-api-contract.md#managed-interaction-contract)與[待驗矩陣](agent-ui-verification-evidence.md#managed-interaction-verification)交付。子項跟隨主項，先完成模式隔離、登入及授權，再接 Registry。MGD-05b 在第二階段以隔離測試資源驗證，第三階段用真實 Registry 重跑。

| 原型入口 | 正式實作注意事項 |
| --- | --- |
| cpDirect、cpScenario、cpLogin | 只有 HTML 可載入範例、選身分、模擬故障及切換部署。正式版本用部署設定、真實 Session 與既有個人連線儲存機制。 |
| cpAdmin、editPerson | 原型以單一團隊、記憶體事件與切換按鈕展示結果。正式版使用後端有效綁定、可替換的認證授權來源與去敏事件。單純顯示成功訊息不代表密碼或 Session 已更新。 |
| cpFleet、editConnection | 原型自動配對的 Vault 標籤、模擬版本、檢查選單及 PAY-482 固定流程只供預覽。接入核准參照、真實三段檢查與既有執行頁，不把測試資料寫入 migration 或啟動設定。 |
| cpLayout、endSession | 原型為聚焦管理流程而收起 Managed 的既有工作區。正式導覽依權限保留可用頁面，路由、API 與串流各自執行授權。 |

本次只補規格與案例，不改 HTML 或正式程式。原型角色數量、示範名稱與畫面狀態不作為正式環境的預設資料。

## Intranet Deployment Handoff

### 2026-12-14 最終本機 checkpoint

獨立前端基於 `e183ebe`，修改與 README 截圖已提交至獨立前端 [`624f11b`](https://github.com/CletusLee/agent-ui/commit/624f11bfe93311aae562c56dde7f5882e65f3fbf)（另含 `ComponentDetails.tsx` 將 `0 failed` 但含未解析原生步驟之 Workflow references 提示調整為淺黃色資訊框且隱藏無效 Retry）。NET-01～05 實作與下列本機測試完成（依使用者確認，NET-03 以附圖 `picomatch`／`flatted` 修補範圍為準，不要求公司掃描器複掃）；公司實際鏡像與部署待目標環境確認。

- 字型改為封裝的 OFL-1.1 Geist／DM Mono；Chrome 封鎖外部與本機字型分別測試 Overview、Chat，保留 1440／375 px 圖片與繁中／程式碼回退樣本。README 使用合成資料圖解 Queue、離線與分庫狀態。
- Yarn 4.13.0、Linux x64 平台快取與 `yarn install --immutable` 完成；Docker 多階段採明示基底與登錄位置，安裝快取不進 runtime。以預備快取和不可路由登錄，`docker build --network none` 成功；獨立開發 Compose 啟動並回 HTTP 200。CI 已改為 self-hosted Node 22.6+，執行 lint、typecheck、98 單元與 build；尚未在公司 runner 執行。原有 `yarn format` 檢查有大量既有與暫存檔差異，CI 不依賴該歷史格式門檻。
- `picomatch` 2.3.2／4.0.7 分別套用上游 PR #202 的兩處 globstar 修補，`flatted` 鎖定 3.4.2。兩主版本的換行字元及 dotfile 迴歸在本機與容器內皆通過，容器內亦確認 `flatted` 版本與無全域快取（另註：Next.js 15.5.18 仍自帶編譯版 `next/dist/compiled/picomatch`）。依使用者 2026-12-14 確認，NET-03 不列入公司掃描器複掃門檻，本階段結案。
- Queue 的 stats／jobs 共用已確認的整體未設定證據；局部 jobs 403 不影響 stats，明確整體未設定可由任一端點回報。一般 503、空／非空資料、重查、舊連結、刷新、reload、延遲舊連線回應與展開才取 jobs 均有隔離測試。
- Approvals、Schedules、Knowledge、Metrics、Traces 的 35 個瀏覽器案例覆蓋空資料、未設定、401、403、404、503、逾時；分庫證據於同連線按 DB 記憶，切庫不互相覆蓋並支援局部重查。整台離線以共用 health 檢查判斷，單一來源故障不誤報整台離線。
- Node 單元 98/98、ESLint、TypeScript、Direct 隔離（含容器內 `check-direct-build.mjs --url http://127.0.0.1:3000`）、正式 build 與全套 10 支 NET 瀏覽器回歸（含 35/35 選用來源矩陣於最終正式映像複驗）全數通過。原生 Agno 3.2.1 暫時容器以 GET 驗證 Queue 503 與跨頁抑制；未呼叫模型、執行流程或寫入 AgentOS。臨時容器（`codex-net-ui`、`codex-net-agentos`、`codex-net-ui-dev`）已停止並移除，既有 `factory-*` 服務未更動。


### 2026-12-14 實作 checkpoint

使用者確認資安範圍限附圖的 `picomatch`／`flatted`；不再要求其他公司掃描清單。獨立前端基線 `e183ebe`，本次修改尚未提交或部署，原有未追蹤檔保留。

- NET-01：改用 `@fontsource/geist`／`@fontsource/dm-mono` 5.3.1（OFL-1.1），保留 CSS 變數及中文字型回退。正式 build 成功，隔離瀏覽器測試未見外部請求；字型封鎖及 1440／375 px 完整畫面待驗。
- NET-02：遷移 Yarn 4.13.0、`yarn.lock`、文件、CI、POC Dockerfile 和兩份開發／fixture Compose；Docker 使用目前 checkout、明示映像與登錄鏡像，Corepack 網路停用。快取齊備下停網 immutable 安裝通過，Compose 設定檢查通過；公司鏡像、自行預備 Yarn 的基底映像及容器建置／啟動尚未驗證。CI 需有預裝 Node、Yarn 快取與核准登錄的 self-hosted runner。
- NET-03：Yarn 解析 `picomatch` 2.3.2（anymatch、micromatch、readdirp）及 4.0.7（tinyglobby），`flatted` 3.4.2（flat-cache）。原 pnpm 鎖檔為 picomatch 4.0.4／flatted 3.3.2。後續 picomatch 公告未列修補版，交付映像亦未複掃，不宣稱漏洞全部修復。
- NET-04：3.2.1 明確 Queue 未設定回應會共享能力證據，停止 stats 與 jobs；一般 503 不作此推論。Overview 隱藏未設定摘要，Operations／System 提供重新檢查，jobs 改為展開才讀；有效稀疏計數的 queued 為 0，缺少或無效 counts 視為錯誤。跨連線遲到回應、reload、系統頁舊連結、jobs 403 與所有輪詢場景仍待驗。
- NET-05：保留既有 401／403／404／一般 503 分類與連線隔離；其他選用來源及整台離線的逐項恢復矩陣尚未完成。
- 驗證：95/95 單元、ESLint、TypeScript、正式 build 與 Direct 檢查通過；Playwright 正式版模擬 Queue 未設定、跨頁、重新檢查、空 counts 與延遲載入 jobs 通過。另以暫時 Docker 原生 Agno 3.2.1 執行唯讀跨頁驗證：health 200、Queue 503 後共 1 次 stats、0 次 jobs、375 px 無水平溢出；測試容器與 UI 已停止。`format` 檢查失敗，列出 221 個既有及暫存檔格式差異，未大規模改寫使用者檔案。未執行寫入、模型或工作流程。


2026-12-14（台灣）｜以下為原始接手紀錄，最新進度與使用者澄清見上方 checkpoint。公司回報受限網路無法取得字型、部署有 CVE，以及未啟用服務時 Overview 等頁面顯示 503。

- [ ] **NET-01／02**　工作區 `agent-ui-delivery/src/app/layout.tsx` 仍匯入 Google 字型。`package.json` 的 validate、`pnpm-lock.yaml`、POC 的 `Dockerfile.ui` 與 `docker-compose.ui-dev.yml` 仍使用 pnpm。移轉時同步檢查 CI、交付說明及 Docker 直接從 GitHub 取碼的步驟，核對映像實際取用的前端 commit。
- [ ] **NET-03**　目前本機 pnpm override 已有 `picomatch >=2.3.2`，鎖檔為 `picomatch@4.0.4`、`flatted@3.3.2`。先比對公司交付版與掃描報告，再決定升級、替換或限定版本，保留修補前後依賴路徑。
- [ ] **NET-04／05**　先重現未啟用與一般 503，對照 `src/control/capabilities.ts` 既有分類、`src/api/os.ts` 回應處理及 Overview、Operations、QueuePanel 的讀取與刷新路徑。追查首次判定是否傳到其他頁面，依[契約](agentos-api-contract.md#optional-service-api)補齊共用判定及復原，再逐項填寫[驗收矩陣](agent-ui-verification-evidence.md#intranet-deployment-verification)。

## Provider Implementation

2026-12-13（台灣）｜**Provider 架構已實作並提交至獨立前端 `agent-ui` [`e183ebe`](https://github.com/CletusLee/agent-ui/commit/e183ebe5fb68e168ce24ddc8dd10581794952124)（基於 `90470ab`，正式版建置 `xrGfqKVMViGD070xJhy-O`，另含全頁 `<select>` 與 `.cp-checkbox` 版面修正）。** [能力計畫](agent-ui-capability-plan.md#provider-scope) · [驗收證據](agent-ui-verification-evidence.md#provider-verification) · [API 契約](agentos-api-contract.md#provider-api)

**接手位置**　獨立前端 [`e183ebe`](https://github.com/CletusLee/agent-ui/commit/e183ebe5fb68e168ce24ddc8dd10581794952124)（已推送至 `CletusLee/agent-ui` `main`）完成 `src/providers/` 統一介面、七類呼叫端移轉、伺服器端整合路由、Manifest 匯出器與移轉指南，並新增 [provider-compose 實機驗收腳本](../tests/provider-compose/verify.mjs) 完成 Docker Compose 實機 `Agno 3.2.1`／`Agno 2.9.0` 與 `Langfuse v3` 端到端驗收。GitHub／GitLab／Jira 外部雲端 API 維持單元與本地端點驗證。

### 設計決策與責任

| 負責方 | 可依賴的介面 | 變更時的責任 |
| --- | --- | --- |
| Agent UI 工作區 | 統一的讀取結果和 CAP 狀態 | 顯示來源、部分結果與限制。畫面不解析 Factory 目錄、第三方回應或 Agno 私有型別。 |
| 原生與舊版轉接層 | AgentOS 公開 HTTP API、明確啟用的舊擴充 | 沿用既有傳輸、取消與認證規則。版本差異集中在對應的轉換與契約測試。 |
| Factory 或其他資料擁有者 | 自己管理的定義與公開 Manifest Schema | 自行維護匯出器。從 YAML 換成資料庫只改匯出端。匯出失敗不可阻止原生部署。 |
| 選用整合 | 已授權的外部 API 或標準快照 | 由選用的 UI 伺服器端模組或既有服務保管第三方憑證。瀏覽器端套件不得匯入伺服器密鑰或其相依模組。 |

### P0　先保留可獨立運作的原生路徑

- [x] **PROV-01**　建立 `src/providers/{types,scope,store,resolver}.ts` 與 `src/hooks/useProviders.ts`，定義 `MetadataProvider`（`getCapabilities`、`read`）、`ProviderScope`（不含 raw token 之 `scopeKey`）、`ProviderResult`（`status`、`sourceKind`、`providerId`、`coverage`、`matchStatus`、`reasonCode`、`checkedAt`、`retryable`）與 `sanitizeProviderReason`。`CapabilityInspector.tsx` 新增 `Provider & metadata sources` 面板，顯示七類來源設定、已載入 Manifest 版本及去識別化診斷。
- [x] **PROV-02**　`src/providers/nativeAgnoProvider.ts` 封裝原生讀取；`src/providers/derivedMetadataProvider.ts` 由可見 `/workflows` 與 `/workflows/{id}` 推導巢狀 `steps`／`else_steps` 反向引用（嚴格以 `step.type` 與 `step.ref` 比對，不以名稱推定），以 `scopeKey` 快取、去重、最多 4 並行並支援 `AbortSignal`，並區分完整零筆與部分失敗／未解析步驟。`ToolsExplorer.tsx` 亦改用 `runWithConcurrency(..., 4)`。實測修復 `ComponentDetails.tsx` 將 `caps` 物件放入 `useEffect` 依賴造成取消自已請求的問題，並穩定 `useActiveProviderScope` 的 memo 依賴。
- [x] **PROV-03**　`src/providers/legacyFactoryProvider.ts` 收斂全部七類 `/factory/*` GET。將 `ComponentDetails.tsx`、`WorkflowExplorer.tsx`（保留延遲擴充時先顯示原生步驟之特性）、`ToolsExplorer.tsx`、`Overview.tsx`、`SystemExplorer.tsx`、`WorkflowRunLauncher.tsx` 與 `ExperimentComparePanel.tsx` 全數移轉至 `src/providers/`（`src/components` 直接呼叫 `getFactory*` 次數為 0）。`MetadataSourcesPanel.tsx` 掛載於 `Connections.tsx`，支援每連線逐項切換 `native`／`manifest`／`provider`／`legacy` 並與 `Editor.tsx` 的 `/factory/*` 開關同步，無靜默切換。
- [x] **PROV-04**　以 `(connectionId, baseUrl, credentialVersion, dataVersion, deploymentId, projectId)` 隔離快取、Manifest 與診斷；`ConnectionManager.tsx` 於移除連線時清除對應 Provider 資料。`resolver.ts` 於原生 `403 Restricted` 時拒絕由 Manifest／舊擴充代為補出受限欄位；第三方 `401` 僅標記該整合受限，不呼叫 `invalidateToken()`。`check-direct-build.mjs --source`（168 檔）與正式產物檢查（103 檔）通過。
- [x] **PROV-05**　獨立前端執行 `tsc --noEmit`、`eslint src`、單元與路由測試（94/94 通過）、`next build`（建置 `huMxHbLlhBr-LUM1vPr6t`）、`check-direct-build.mjs`（200／404 驗證）、`tests/provider-browser.mjs`（31 次原生請求、0 次 `/factory/*`、375 px 寬度 375、0 頁面錯誤），並以 `pocs/agno/tests/provider-compose/verify.mjs` 啟動隔離 Docker Compose 實機驗證 `native-321`（`cletus/agno-agentos:3.2.1`）、`native-290`（`agno-factory-tempo-agentos:local`）、`factory-321` 及 `langfuse:3`，實測 I1～I5 雙向獨立、啟停 UI 前後獨立執行、`3.2.1 ↔ 2.9.0` 跨版切換與 `Manifest/Legacy` 回退全數通過（報告：[provider-compose-report.json](agent-ui-cap-321/provider-compose-report.json)）。

### P1　可分開交付的整合

- [x] **PROV-06**　於 `src/providers/{manifestSchema,manifestProvider}.ts` 定稿 Manifest `schema_version: "1.0"` 驗證器（限制 2 MiB／5000 筆、拒絕未知主版、重複 ID、`__proto__` 等禁用鍵及無效時間戳）、合成範例 `docs/examples/manifest-v1.example.json` 及受控 URL 讀取（HTTPS／loopback 檢查、`redirect: 'error'`、失敗不覆蓋舊快照），實作 `Matched`／`Outdated`／`Unverified`／`Missing`（僅 `os_id`＋版號只得 `Unverified`）。主專案新增 `pocs/agno/integration/export_manifest.py` 匯出 `pocs/agno/docs/examples/manifest-v1.factory.json`（26 agents、3 teams、2 workflows、14 skills），並經前端同份驗證器單測通過。
- [x] **PROV-07**　於 `src/providers/workItemsProvider.ts` 與 `src/app/api/providers/work-items/route.ts` 實作唯讀工單來源（支援本地 JSON 匯入、UI 伺服器端設定及第三方轉接）。`WorkflowRunLauncher.tsx` 選取工單／情境不觸發 POST，預設僅填入原生 `message` 欄位，除非選擇舊版 `/factory/work-items` 或顯式勾選才附帶 `X-Agno-Work-Id`／`X-Agno-Scenario-Id`。
- [x] **PROV-08**　新增 `src/app/api/providers/langfuse/runs/route.ts`、`[dataset]/[run]/route.ts` 與 `src/providers/langfuseProvider.ts`。金鑰僅存於 UI 伺服器端環境變數，支援專案白名單、分頁截斷標記、配對明細與分數、獨立 401/403/503/504 錯誤處理；停用或未設定時不影響原生 Traces、Metrics、Evaluations 與 Run Compare。
- [x] **PROV-09**　新增 `docs/providers-migration.md` 並更新 `README.md`，涵蓋能力對照表、權限與信任邊界、A/B/C/D 四種部署與環境變數範例、逐項移轉／回退步驟與發布檢查指令。

### P2　第三方擴充

- [x] **PROV-10**　新增 `src/lib/server/thirdPartyAdapters.ts`、`src/app/api/providers/manifest/route.ts` 與 `src/providers/thirdPartyProvider.ts`，支援 GitHub（Issues 工單與 Repo Manifest）、GitLab（Issues 工單與 Project Manifest）及 Jira（JQL 工單），以伺服器端 Allowlist、路徑防呆與共用 `MetadataProvider` 契約隔離轉換邏輯，未修改 AgentOS 或既有工作區元件。

**後續回填**　前端檔案均位於 `agent-ui-delivery/`（`pocs/agno/integration/export_manifest.py`、`pocs/agno/docs/examples/manifest-v1.factory.json` 與 `pocs/agno/tests/provider-compose/` 位於父專案）。目前實機 `AgentOS`（3.2.1 與 2.9.0）與 Self-Hosted `Langfuse v3` 容器均已完成 Docker Compose 端到端實測；若需連網測試 GitHub／GitLab／Jira 實際租戶帳號或提交 commit，可再依部署環境執行。

## Capability-Aware UI Implementation

### 2026-12-13 重開機後續驗

**最終接手位置**　獨立前端測試版本 `9c000b7`、正式版建置 `Hru5JGFJWdLY52ZenPaZx`。前端功能與 README 已推送至 `main` 的 `90470ab`，主專案驗收與測試已由 `27d0868` 推送。51 項能力的 155 個攔截情境、真實 3.2.1 原生回歸、跨 SQLite／PostgreSQL 設定比較、真實 Langfuse 合成 A/B、Direct／Mock 隔離及 88 項單元測試均通過。詳見[同版驗收](agent-ui-verification-evidence.md#2026-12-13-agentos-321-最終驗收)。合成測試的重現方式與資料限制均已記錄。

最後交叉驗證已完成。[報告](agent-ui-cap-321/factory-streams.json)記錄隔離 POC AgentOS 的三種擴充設定，各自執行 Agent、Team、Workflow，9/9 串流與歷史吻合。模型固定回覆，沒有工具或外部模型呼叫。UI-NATIVE.05 已結案。

封存 `agent-ui-9c000b7.zip` 已建立。本次測試容器、前端與佔用的連接埠均已停止。尚未驗外部 Trace 頁面或既有業務資料關聯，依使用者指示未驗證跨版本支援。

最終再以 `--streams` 驗證隔離 POC 於三種擴充設定的 9 筆 Agent／Team／Workflow 執行和歷史，均通過；所有臨時服務與容器已核對關閉。

**本輪續作起點（歷史）**　使用者要求繼續完成 3.2.1 剩餘驗收。三路並行處理 51 項能力的畫面及操作、Langfuse 有資料的 A/B，以及原生完整回歸。基線 `e635e05`；沿用 `coverage/cap-final2-1213` 正式建置。保留父專案所有既有未提交資料與前端的未追蹤目錄。

前端已保存本機 commit `9c000b7`（未推送），正式版 `Hru5JGFJWdLY52ZenPaZx` 對應其來源。51/51、155 個合成瀏覽器情境通過，88/88 單元通過。原生完整回歸和 Direct／Mock 通過；真實 Langfuse 有資料 A/B 正在重跑最後返回流程。驗收報告正持續複製至 `agent-ui-cap-321/`。

盤點發現 Knowledge 搜尋是使用者發起的 POST，成功並經頁面驗證後原診斷仍顯示未知。已修正只記錄成功或格式錯誤的安全狀態，不記錄查詢內容，舊連線結果不寫入新範圍。`tests/direct-isolation.test.mjs` 14/14 通過。待整合建置及畫面重測。

另發現 Models 工作區只讀設定摘要，而全域搜尋依 `/models` 狀態顯示，兩者可能不一致。已調整為有設定摘要就保留模型功能，缺摘要時讀 `/models`，失敗不影響 Tools。新版建置中，待矩陣測試驗證兩條來源。

真實隔離 Langfuse 已以合成資料通過 A/B 初驗，涵蓋 4 對、同輸入不同 ID、缺分、零分與返回。兩個來源的模型設定亦改為隨目前連線有效設定更新，避免使用過期摘要。整合前單元測試 88/88。最終版 `coverage/cap-final4-1213` 建置中，須以同版重測所有結果。

正式版 `Hru5JGFJWdLY52ZenPaZx` 已建置並於 3215 啟動。51 項矩陣、真實 Langfuse 四組及 A/B、SQLite／PostgreSQL／Bearer 與跨連線設定比較正各自重跑。此版完成與否待三份測試報告，不要依前版結果提前勾選。

**較早接手位置（歷史）**　`agent-ui-delivery` 當時為 `e635e05`。整合版 `6qZo_62Bls6OzuqIF1yeM` 的 3.2.1 實機 Factory 四組、Workflow 比較及 Session 競態修正均通過，86/86 單元測試通過。[驗收結果](agent-ui-verification-evidence.md#2026-12-13-agentos-321-續驗)附重跑方式、限制與證據。

前端交付封存位於工作區根目錄 `agent-ui-e635e05.zip`。所有本輪臨時服務、容器及測試連接埠已停止。父專案的文件和證據仍為未提交變更，需保留。尚待驗證 51 項能力逐一對應的全部畫面、按鈕與搜尋，以及 Langfuse 有資料的 A/B 明細。

使用者指定本輪只需支援 AgentOS 3.2.1，2.9.0 停止驗證。仍分別驗證 3.2.1 的真實擴充、Run 比較與能力矩陣，舊版測試僅為歷史觀察，非支援承諾。

已確認獨立前端 HEAD 為 `d2a22ac`，前次測試建置仍在 `coverage/cap-release`，父專案四份文件與驗收資料維持上次未提交狀態。平行驗證 2.9.0 串流與認證、真實 Factory 擴充直連、真實 Run 比較。主線負責啟動隔離前端、整合結果與記錄中斷接手點。原有未追蹤檔案保留。

隔離正式版 `StS46UtXUbwCQwG53ekMl` 已在 3215 啟動。新增 `tests/capability-matrix.test.mjs`，逐一核對 51 項 registry 的路徑、狀態、三種顯示模式與其他操作不受影響，通過。這是判斷函式測試，不代表 51 項畫面與瀏覽器請求皆已逐一驗證。

目前單元測試 81/81。2.9.0 的公開及 Bearer 隔離服務為 7829、7830，既有 Factory 部署在重開機後未運行，另建隔離服務核對。Run 比較正在核實原生回應的識別欄位與事件，不能在證據不足時自行推定 session 身分。

3.2.1 原生 Workflow 開啟事件儲存時，根開始與完成事件包含可核對的 Workflow、Run 和 Session 身分。已新增嚴格匹配及負面測試，正式版正在 `coverage/cap-1213` 建置。完成前的結果不能視為瀏覽器驗收。2.9.0 測試容器已按使用者範圍調整停止。

3.2.1 已實際重現 Chat 首次進入時 Session 清單慢回應覆蓋新執行的 Session。測試先留住清單、完成並核實執行已儲存、再放行舊清單，New Chat 後側欄缺該 Session。`tests/native-history-race.mjs` 與 `coverage/native-history-race.json` 記錄重現，正在修正並覆驗。Run 比較中間版 `Mhlm5BiaVrQD4PsGEb6xk` 在 3216。

`Mhlm5BiaVrQD4PsGEb6xk` 已以原生 3.2.1 隔離 SQLite 跑過 Workflow 比較正負案例，兩側 Trace 可讀。Session 競態修正已完成單測，正在建置整合版。Factory 七類實機中六類已直接讀取，Langfuse 啟動穩定性仍在查驗。最終版的重測結果待回填。

整合正式建置 `6qZo_62Bls6OzuqIF1yeM` 與 src 一致，86/86 單元測試通過。Session 正常、延遲清單及跨 Agent→Team 舊回應三案例通過，延遲組先核對資料已保存，再放行舊 GET，New Chat 可重新開啟。比較與七類擴充正在同版重驗。

2026-12-12（台灣）｜**關機接手點，原生 3.2.1 正式版通過。** [能力計畫](agent-ui-capability-plan.md#capability-aware-ui-scope) · [驗收證據](agent-ui-verification-evidence.md#capability-aware-ui-verification) · [API 契約](agentos-api-contract.md#capability-aware-ui-api)

**2026-12-12 歷史接手狀態**　當時本機 main 保存至 `d2a22ac`，尚未推送。正式版 `StS46UtXUbwCQwG53ekMl` 的 Workflow 詳情 SQLite 與 PostgreSQL 共 11/11。後續以本節最上方 2026-12-13 最新接手位置與驗證結果為準。

### 續作紀錄

1. 開工。父專案與獨立 Git 工作目錄 `agent-ui-delivery` 分開追蹤。前端 HEAD `3d08592`（文件更新，原生程式基線 `d89af71`），開工時兩邊均無已追蹤檔案的修改。保留現存未追蹤資料與舊 ZIP。關機後先跑 `git status --short` 和 `git -C agent-ui-delivery status --short`，前端程式只看後者。
2. 分工。主線處理 CAP-01～03、06、08、09 與其餘元件。三條並行工作分別處理導覽／Chat／搜尋、Overview／Operations／Data／Observe、UI-NATIVE.04～05 與 CAP-10 原生瀏覽器測試。先在獨立前端完成共用介面 `useCapabilities`，再整合測試。CAP-11 排在原生功能之後。未驗收項目仍保留空框。

**接手基線**　獨立前端 `d89af71` 已支援原生 Agno 3.2.1 直連與七項手動擴充。現有 `src/hooks/useExtension.ts` 只判斷目前連線是否已啟用該項，無法據此得知端點是否存在、使用者能否讀取或伺服器是否已配置。各工作區仍各自處理原生功能缺值與錯誤。下列變更限定於獨立前端，沿用 [Native 基線](#native-agentos-implementation)，不要求修改 AgentOS 或先部署 Metadata Service、SDK。路徑相對於 `agent-ui-delivery/`。

3. 23:04。`src/control/capabilities.ts`、`src/hooks/useCapabilities.ts`、store、選用擴充及 session.dbs 投影已加入。`node --experimental-strip-types --test tests/capabilities.test.mjs` 由缺模組到 3/3 通過。Overview、Operations、導覽正在接線。測試用 Docker `cap-native-sqlite`、`cap-native-minimal`、`cap-native-bearer` 分別使用 7815、7816、7817，`tests/native_fixture.py` 使用本機固定輸出模型。7814、3214 是開工前已有服務，勿停止。下一步整合 transport、診斷、工作區與回歸。

4. 23:09。共用 GET 去重、逾時、取消、連線版本、選用路由保護、System → Capabilities 與本頁顯示偏好已接上。導覽／路由單測 8/8、既有 Direct 隔離 7/7、第一次 TypeScript 檢查通過。原生開發版先驗 Bearer 串流與歷史，之後仍須重驗整合版。實機 7815 的 Queue 和 Knowledge 回應有明確設定提示。下一步補保護測試、正式版隔離建置、瀏覽器與畫面證據。

5. 23:13。更正 3214 是既有舊版。請用 3216 隔離開發版、3215 隔離正式版（`coverage/cap-prod`），勿將 3214 結果計入本版。全套單元 78/78，含 401 遲到、切換、重查與併發，開發版 `tests/workspace-capabilities.mjs` 初驗通過。3198 自建 Mock 已啟動。正式版第一輪因沙箱無法載入 Google Fonts，已獲准在隔離目錄重跑。前端修改尚未提交。

6. 23:20。`node --experimental-strip-types --test tests/*.test.mjs` 80/80。新增 DB 從空到有與單一元件拒絕執行的隔離案例。開發版 3216 → Bearer SQLite 與 PostgreSQL、A1、B/C 各七項 404 及恢復測試已通過。正式版初驗診斷與 Direct／Mock 通過。另修正 A1 無歷史仍顯示 View run。依要求分三路平行覆驗正式版，分別為公開 SQLite＋無 DB＋擴充、PostgreSQL＋Knowledge＋Observe、工作區故障與鍵盤。主線負責核對同版建置、診斷及隔離。報告暫存 `agent-ui-delivery/coverage/`。

7. 23:23。正式版 `yquUKSt3uD9LM01qFEg7s` 與前端 `src` 比對無差異，Direct 來源 148 檔及產物 87 檔通過。三路實測都成功，另有 SQLite 單筆 404 待查。診斷測試第一次過早離開 System 導致 Queue 尚未判定，改等該卡完成後兩輪通過。原生與注入情境各零寫入、零擴充。80/80、ESLint、Direct／Mock 1440 與 375 px 通過。代表圖及請求報告已移至父專案 `pocs/agno/docs/agent-ui-cap-321/`。另同步查舊版可用性、連線切換及 404。

8. 23:26。前端已在本機以 `fab0d23` 保存第一個可還原版本。透過獨立診斷重現 SQLite Workflow POST 收到 ID 後、串流完成前查詢同一筆詳情 404，結束後 200。已修改 WorkflowRunLauncher 的自動查詢時機，補上對應 ID 與首次詳情 200 斷言。建置中。另以 2.9.0 原生公開唯讀測十個工作區，62 個回應中 59 個 200、3 個 Queue 404。

9. 收尾。正式版、Mock、開發版與本輪臨時原生服務均已停止，五個 cap-native 容器已清除。既有 3214、7814 與部署未動。最終工作區故障及連線隔離共 199 次 GET，沒有擴充請求或寫入。

### P0 實作順序與分工

**第一階段　統一判斷依據**

- [x] **CAP-01　能力清單**　從 `src/api/routes.ts`、`src/api/os.ts` 和各工作區呼叫點盤點原生與選用能力。為每項登記資料來源、讀取與執行的差別、所屬入口及替代操作。將使用者是否啟用擴充與後端實際狀態分開。
- [x] **CAP-02　能力探索**　沿用 `src/control/checks.ts` 的 health、info、config 結果。需要時才讀取可用的 OpenAPI 宣告，並重用使用者開啟功能時的 GET 結果。合併同一範圍的重複讀取，禁止寫入探測、全站掃描及預設探測 `/factory/*`。
- [x] **CAP-03　狀態管理**　在 `src/store.ts` 與獨立判斷函式集中管理 Unknown、Checking、Available、Unsupported、Not Configured、Restricted、Error，記下來源、時間與安全原因。先寫狀態轉換測試，涵蓋成功空集合、401 重新認證、403 受限、單筆 404、宣告缺漏、逾時與恢復。資訊不足保留 Unknown。

**第二階段　用同一份能力狀態控制畫面與請求**

- [x] **CAP-04　動態導覽**　同步 `src/components/chat/Sidebar/Sidebar.tsx`、`src/app/page.tsx`、`src/control/workspaceRoutes.ts` 與全域搜尋。桌面及窄版共用規則，排除未選用的擴充後，所有子能力均確認不支援時才隱藏父入口，保留連線管理與診斷入口。
- [x] **CAP-05　動態工作區**　從 Overview 卡片、Agents／Teams、Data、Observe、System、Operations 各區塊開始，逐項套用顯示、停用、設定說明與重試規則。隱藏後重新排列版面，空清單保留空狀態，單項失敗不阻塞其他來源。
- [x] **CAP-06　請求控制**　在 `src/api/os.ts` 的對應呼叫與資料載入 hook 共用請求條件，覆蓋初始載入、背景更新及搜尋。已確認不支援或未選用的擴充不發請求，未知能力允許按需讀取。保留 `src/control/transport.ts` 的目標與身分檢查，不自動重送執行。

**第三階段　替代操作與連線隔離**

- [x] **CAP-07　功能降級**　沿用原生詳情、原生流程圖、手動訊息、Tools／Models、原生觀測及單筆 Run 檢視。檢查深連結、書籤、儲存檢視與瀏覽器返回，說明缺少的能力並提供有效去處。無歷史儲存時保留可用的即時 Chat。
- [x] **CAP-09　多連線隔離**　沿用 `commitConnections`、連線版本與取消訊號，依連線、目標及認證版本隔離。切換連線、改址、換 Token／使用者、偵測版本變更或手動重查時，取消或捨棄過期結果，重新確認當前能力。不得將 Token 當成索引或寫入診斷資料。

**第四階段　能力診斷**

- [x] **CAP-08　能力檢視**　在 `src/components/system/SystemExplorer.tsx` 加入 System → Capabilities，列出當前連線、版本、狀態統計、判斷來源、原因、確認時間與 Re-check。重查只更新目標範圍的唯讀結果，不展開原始回應、憑證或提示詞。

**第五階段　相容性回歸**

- [x] **CAP-10　相容性測試**　擴充 `tests/native-browser.mjs`、路由與狀態單元測試，搭配本機固定回覆模型建立最小配置、不同儲存與觀測、部分／完整擴充、權限及離線案例。支援範圍依使用者指定為 3.2.1。分別記錄真實服務與攔截測試，保留 Direct／Mock 隔離檢查。

### P1 使用者偏好

- [x] **CAP-11　Feature Visibility**　P0 規則穩定後再加入 Settings → Feature Visibility。Automatic 預設依狀態顯示，Show all 保留入口並說明限制，Developer mode 補充去識別化的路徑與診斷。切換偏好只影響呈現，不開啟擴充、不擴大權限或觸發額外掃描。

**交接方式**　CAP-01 定稿後，探索與狀態測試可平行準備。狀態介面穩定後，導覽、工作區與請求控制可分工。每項完成時補上前端 commit、變更檔案、執行指令、環境與驗收連結，受阻項目保留未勾選。下一步先從 CAP-01 盤點能力與既有呼叫位置。

## Native AgentOS Implementation

2026-12-12（台灣）｜**Agent UI 獨立開源相容性，原生 3.2.1 基線已實作，擴充與比較驗收範圍見下文。** [能力計畫](agent-ui-capability-plan.md#native-agentos-scope) · [驗收證據](agent-ui-verification-evidence.md#native-agentos-verification) · [API 契約](agentos-api-contract.md#native-agentos-api)

獨立前端 `3b09175` → `d89af71`，正式 build `GwXoVirFtBWX8Y36ppUeP`。本機驗收時在工作區根目錄產生 `agent-ui-d89af71.zip`，以 git archive 匯出，不依賴父專案。

| 工作 | 變更與結果 |
| --- | --- |
| .01 | 本機獨立 clone，以 pnpm 9.15.5 安裝鎖檔。以 [native.py](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/examples/native.py) 建立原生服務。Editor、checks、transport 與 store 支援明確選擇公開存取，仍須通過 config。 |
| .02 | 在舊版重現目錄為零和 /agents/draft。AgentExplorer 依類型獨立讀取，在頁面離開及連線失效時中止，失敗可重試。workspaceRoutes 隔離側欄導覽和明確深連結，並修正跨頁 run_id。 |
| .03 | Connection 加入七項可選設定，useExtension 只讀當前已通過檢查的連線。切換版本重建工作區，網址變更清除選項，重整不保存。WorkflowExplorer 分離清單、版本、執行時及擴充定義的請求。 |
| .04 | ComponentDetails、ToolsExplorer、WorkflowRunLauncher、Overview、SystemExplorer、ObservabilityExplorer 分別控制入口與替代內容。讀取失敗保留狀態。375 px 下調整標題與動作按鈕換行。 |
| .05 | 新增 [Chrome 測試](https://github.com/CletusLee/agent-ui/blob/d89af7198e7c7dde01a28084534cd640595814fd/tests/native-browser.mjs) 和 workspace-routes 單元測試。原生執行與歷史通過，Run 比較因識別欄位不足受阻。 |
| .06 | 更新 README、測試與 Workflow 說明，新增權限與版本矩陣、路徑清單、兩張本機範例截圖。保留上游 Agno MIT，核對本機連結與封裝。 |

原始問題紀錄與工作分解如下。

**接手位置**　獨立前端目前為 `3b09175`。先前以合成資料驗證過缺少擴充定義時可顯示原生工作流程圖。另一次既有部署曾出現 API 有 26 個 Agent 而 UI 顯示 0 筆，以及從 Workflows 轉到 Agents 後請求 `/agents/continuous-improvement` 的現象。該部署未確認與此版一致，兩項均已在舊版重現，與缺少補丁無關。

以下路徑相對於獨立前端。下列為原訂順序，成果見上表。

- [x] **UI-NATIVE.01**　先記錄乾淨 checkout、Node／pnpm、AgentOS 版本、測試資料與啟動方式。列出原生環境實際公開的路由和設定，保存首次連線的基準結果。
- [x] **UI-NATIVE.02**　從 `src/hooks/useChatActions.ts`、`src/store.ts`、`src/control/workspaceRoutes.ts`、`src/components/factory/AgentExplorer.tsx` 追查初始清單與跨頁 ID。先記錄失敗案例，再驗證修正後的請求與畫面。
- [x] **UI-NATIVE.03**　盤點 `src/api/routes.ts`、`src/api/os.ts` 與呼叫端，記錄能力資訊來源、未知狀態、重新探測條件及失效時機。區分原生與選用資料的載入生命週期。
- [x] **UI-NATIVE.04**　逐頁檢查 ComponentDetails、WorkflowExplorer、WorkflowRunLauncher、ToolsExplorer、Overview、SystemExplorer 和 ExperimentComparePanel。逐項記下原生替代內容、條件式顯示及錯誤處理。
- [x] **UI-NATIVE.05**　將可重現案例加入前端測試，分開記錄真實原生、擴充與模擬故障結果。整合檢查包含開發與正式模式，保留既有 Direct／Mock 隔離。
- [x] **UI-NATIVE.06**　依實測更新前端文件並核對範例、圖片、連結和授權。回填本節每項的 commit、變更範圍、驗證指令、結果與剩餘限制，再同步能力計畫的勾選狀態。

## CP Mock Implementation

2026-12-12（台灣）｜**CP-MOCK.01～.04 已在獨立前端完成並通過本機驗收。** [能力計畫](agent-ui-capability-plan.md#cp-mock-scope) · [驗收證據](agent-ui-verification-evidence.md#cp-mock-verification) · [API 契約](agentos-api-contract.md#cp-mock-api)

**交付位置**　主專案 `89ebba7`、獨立前端 `agent-ui-delivery` 的 `4a94f0f` 加工作目錄修改。路徑相對於前端 checkout。按 CP-00 的路徑、NUL 與 LF 正規化方式，`src/` 和 `tests/` 164 檔的 SHA-256 為 `72735321bceafa4da83e21a4338a5fb915fff5092638c52792c057b4f514834f`。另改 `package.json`、`tsconfig.json`、`scripts/check-direct-build.mjs` 和兩份 README。未改相依鎖檔、AgentOS、Compose、Docker 補丁或部署。

- [x] **CP-MOCK.01**　`pnpm dev:mock` 呼叫 `tests/control-browser.mjs --manual`。啟動前確認埠可用，固定綁定 `127.0.0.1:3198`。`coverage/isolated-ui/{manual,suite,frontend}` 各有自己的 `src`、`public` 和 `.next`。副本略過 `src/app/api` 和根目錄環境檔，只允許 Next 開發階段。手動版沒有自動操作腳本，忽略 `suite`。原自動測試仍可用 `--frontend`、`--sync`。手動版改檔後重新啟動。
- [x] **CP-MOCK.02**　直連 `src/app/page.tsx` 使用 `ConnectionSource.tsx` 與 `Controls.tsx` 的 `SourceChecks`。比對作用中 ID、網址、憑證和設定檢查，取 `/info` 既有的公開 `os_id`，開啟詳情不輪詢。一般資源回 401 時撤銷相應憑證，避免冒記一次 `/config` 的 HTTP 狀態或時間。兩種測試副本都換用 `tests/mock/` 的頁首和版面，含視窗標題、常駐橘色警示與 Simulated 來源詳情。
- [x] **CP-MOCK.03**　從 ControlPlane 拆出連線清單及頁首操作至 `Connections.tsx`。僅在手動副本換入範例清單、情境編輯器和側欄。沿用切換、檢查、取消及 Chat 流程，無真 Token 或備份入口。範例設定、檢視和對話限本頁記憶體，重設會重新載入。共用 `tests/control-data.js` 的營運資料。`tests/control-fixture.js` 鎖定手動攔截器，未知請求不轉送。僅明確選擇自動案例 `stream`、`search-stream` 可以保持串流開啟。
- [x] **CP-MOCK.04**　`tests/mock/Gate.tsx` 先確認攔截器完成安裝及來源相符，再掛載工作區。副本 HTTP 回應的 CSP 另限制網路。直連開發、正式建置前後和啟動前由 `scripts/check-direct-build.mjs` 檢查，失敗即停止。以 `tests/{fixture,direct-isolation}.test.mjs` 及 `tests/control-browser-check.mjs` 重跑本機檢查。舊 `control-tests.js` 改為等待換頁後的新增按鈕，避免在工作區短暫卸載時提早操作。

**原始基準**　新增入口前的 150 檔 SHA-256 為 `577fa7c89809ee9c687e9a478b289e66502078090da3cdc131acccaa13d21abc`。早期瀏覽器測試向副本注入測試腳本，名稱或網址無法證明已連線。原有反向檢查保留在[驗收證據](agent-ui-verification-evidence.md#cp-mock-verification)。

## CP Frontend Implementation

2026-12-12（台灣）｜**三項功能已實作，九項通過合成驗收。** 對照[能力計畫](agent-ui-capability-plan.md#cp-frontend-scope) · [驗收案例](agent-ui-verification-evidence.md#cp-frontend-verification) · [API 契約](agentos-api-contract.md#cp-frontend-api)。[原型](agent-ui-control-plane-prototype.html#control)的 `control-plan` 是靜態示意，既有 [CP-00 交接](#cp-00-implementation)與歷史測試結果維持原範圍。

前端基底為 `agent-ui-delivery` 的 `4a94f0f` 加本輪及既有工作目錄修改，以下路徑相對於該 checkout。沿用現有直連、憑證版本、取消與過期回應處理。不改 AgentOS、代理、Compose 或部署補丁。

### Operations Center

- [x] **CP-OPS.01**　在 `src/components/control/Operations.tsx` 沿用 `src/components/system/systemReads.ts`、`src/components/system/SystemOperations.tsx` 的管理資料與分頁。將 Overview 的近期 Session／父 Run 取樣抽到 `src/components/overview/recentActivity.ts` 共用，補 DB 選擇與各來源最後成功時間、讀取失敗及單獨重試。沿用按需展開工作與排程履歷。
- [x] **CP-OPS.02**　`src/control/events.ts` 和 `src/components/control/Attention.tsx` 將已載入資料整理為含來源、穩定識別、狀態、時間、依據的事件列。清單與原區塊共用讀取結果。把篩選、排序、時間單位轉換與缺值處理獨立測試，避免重讀及把未知值排成零。
- [x] **CP-OPS.03**　重用 `src/components/system/RelatedRun.tsx` 的 DB 選擇與身分核對，串接 Runs → Observe。`BackToOperations.tsx` 沿用 `src/store.ts` 記住的同連線、DB、頁次、捲動及焦點，原列消失時回到清單標題。換環境時捨棄舊選取。

### Run Compare

- [x] **CP-RUN.01**　`src/components/runs/RunExplorer.tsx` 從目前詳情開啟 `RunCompare.tsx`。Workflow 共用已載入的 Session，兩邊獨立分頁。沿用原分頁選取 A，以 `src/api/os.ts` 的 `getSessionRunAPI` 分別核對 A、B。更換基準取消舊請求，退出保留原 Run。不得呼叫 Workflow launcher。
- [x] **CP-RUN.02**　`src/components/runs/compare.ts` 沿用 Run 詳情與 `src/components/workflows/WorkflowExecution.tsx` 已核對的用量和耗時欄位，先統一單位、算出差額，再格式化。分開處理載入中、單側錯誤、缺值和真正的零。工具、輸入輸出及錯誤沿用既有可見範圍。
- [x] **CP-RUN.03**　`compare.ts` 延伸 `flattenWorkflowStepResults` 保留祖先路徑與可用的嘗試識別。先建立配對和歧義清單，再顯示差額。將 `openRunTraces` 的識別資料改由被點選的一側提供，沿用 Observe 的精確篩選。改為一次推入完整 Trace 網址，避免整理查詢參數時覆蓋返回頁。`BackToComparison.tsx` 提供同範圍的返回連結。

### Configuration Diff

- [x] **CP-DIFF.01**　在 `src/components/control/ControlPlane.tsx` 加入分頁並核對 Sidebar 路由。於 `src/store.ts` 的連線切換流程區分一般工作區資料及明確保留的快照。僅完成投影且來源仍有效的快照可保留，測試取消、清除、換憑證、移除連線及遲到回應。
- [x] **CP-DIFF.02**　沿用 `projectConfig` 及 Agent、Team、Workflow runtime 詳情讀取。在缺欄被轉為空清單前記錄來源完整性。`src/control/capture.ts` 每次最多並行四筆詳情，`src/control/configDiff.ts` 處理欄位白名單與比對規則。對照不同順序的清單、同名異 ID、未回傳版本與單側讀取失敗。不得將原始回應放進快照。
- [x] **CP-DIFF.03**　`src/components/control/ConfigurationDiff.tsx` 配合 `configDiff.ts`，從兩份快照各自建立反向索引。沿已確認的成員與步驟引用追查，去重並避免循環。標示未知關聯，每側每項工具至多顯示 100 條路徑。展開只讀記憶體。

**驗證**　`tsc --noEmit`、`next lint`、`eslint tests` 和兩個 checkout 的 `git diff --check` 通過。Next.js 提示 `next lint` 日後需遷移。Node 22 的 `tests/{operations,run-compare,config-diff}.test.mjs` 17/17 通過。加入搜尋、檢視、路由、API 資料完整性及比較回歸後共 48/48 通過。實際問題與重現方式見[問題及複驗紀錄](agent-ui-regression-log.md)。擴充 `tests/control-browser.mjs`、`tests/control-fixture.js`、`tests/control-tests.js` 和 `tests/control-frontend.js`。既有 3198 已在執行舊版，新增 `--frontend` 使用 3199 和獨立目錄，讓 `--sync` 可觸發重新編譯。詳見[測試輸出與未驗項](agent-ui-verification-evidence.md#cp-frontend-verification)。

## Global Search and Saved Views Implementation

2026-12-12（台灣）｜**六項已完成。前端為 `4a94f0f` 加工作目錄修改。** 同號對照見[能力計畫](agent-ui-capability-plan.md#global-search-and-saved-views-scope) · [驗收案例](agent-ui-verification-evidence.md#global-search-and-saved-views-verification) · [API 契約](agentos-api-contract.md#global-search-and-saved-views-api)。[原型](agent-ui-control-plane-prototype.html#control)的 `search-views-plan` 只展示靜態情境。下列路徑相對於 `agent-ui-delivery`，與比較及營運功能共用作用中連線與工作區。

### Global Search

- [x] **CP-SEARCH.01**　在 `src/app/page.tsx` 的共用頁首掛載 `src/search/GlobalSearch.tsx`，在窄版使用圖示。搜尋面板提供有名稱的輸入欄、分組結果、選取提示與結果筆數。處理上下鍵、Enter、Esc、焦點還原及關閉後清空輸入。避開可編輯欄位、輸入法組字和已開啟的對話框。
- [x] **CP-SEARCH.02**　從 `src/api/os.ts` 已有的 `projectConfig` 摘要、`src/components/catalog/ToolsExplorer.tsx` 及 Runs／Observe 已載入清單擷取必要欄位。`src/search/directory.ts`、`useSearchIndex.ts` 與 `useActivityIndex.ts` 在作用中連線的記憶體內建立索引與最近入口。精確 ID、名稱前綴、名稱包含依序排列，保留同名異 ID。依 `src/store.ts` 的作用中範圍更新，來源失效即撤下。
- [x] **CP-SEARCH.03**　抽出 `src/control/workspaceRoutes.ts` 共用 Sidebar 目的頁白名單。`useNavigate.tsx` 在離開前確認草稿與串流。`exact_record=1` 要求目的頁重讀仍符合完整父 Run 或 Trace 身分。選定精確查詢才讀詳情，處理補選、取消、遲到回應與查無資料。導覽沿用既有切頁保護，禁止以搜尋文字直接拼接網址。

### Saved Views

- [x] **CP-VIEW.01**　從 `src/components/runs/RunExplorer.tsx` 與 `src/components/observability/ObservabilityExplorer.tsx` 擷取已套用的篩選。`src/views/conditions.ts` 與 `SavedViews.tsx` 按工作區建立可儲存欄位清單及預覽，排除暫態選取、頁碼、游標與敏感內容。為 Metrics 固定 UTC 日期與近 7 天分開建模。
- [x] **CP-VIEW.02**　`src/views/useLocalViews.ts` 讀寫版本 1 的 `agent-ui:saved-views`，按連線 ID 隔離。搜尋面板與 My views 共用新增、更新、釘選、改名及刪除流程。處理重名、格式損壞、儲存禁用和容量不足。保留 CP-00 原連線儲存白名單與 `src/control/connectionFile.ts` 的備份格式。
- [x] **CP-VIEW.03**　套用前重新驗證連線與可見範圍，按 Sidebar 的路由規則重建查詢並清除舊詳情。以 `runs_pick=1` 等待選取 Session，重新套用相同網址亦重讀。`shared_view=1` 只掛載收件確認畫面。分享只取允許分享的條件，缺目標核對能力時停用並說明原因。

**版本與測試**　主專案 `89ebba7`，獨立前端 `4a94f0f` 加本機修改。按下節既有算法，`src/`、`tests/` 共 150 檔，SHA-256 為 `fce3faa43b0d9feb51f0336ceedd12067702f9451dbb2e5c3d3848752021ac45`。新增 `tests/search-views.js`、`tests/search.test.mjs`、`tests/saved-views.test.mjs`、`tests/workspace-routes.test.mjs`。瀏覽器結果與未驗項見[驗收證據](agent-ui-verification-evidence.md#global-search-and-saved-views-verification)，另見[問題及複驗紀錄](agent-ui-regression-log.md)。

## CP-00 Implementation

2026-12-12（台灣）｜**CP-00 純前端已完成，已通過隔離瀏覽器驗收。** [能力計畫](agent-ui-capability-plan.md#cp-00-scope)管理交付狀態。本節只追蹤純前端程式與驗證。每個編號先讀[契約](agentos-api-contract.md#cp-00-api)對應行，再依[驗收證據](agent-ui-verification-evidence.md#cp-00-verification)準備案例。本期不改 AgentOS、伺服器端路由、Compose 或部署補丁。離線驗收只需要瀏覽器與前端測試資料。

### 2026-12-12 增補工作

- [x] **CP-00.10**　先更新[能力清單](agent-ui-capability-plan.md#cp-00-scope)、[前端契約](agentos-api-contract.md#cp-00-api)、[測試案例](agent-ui-verification-evidence.md#cp-00-verification)與離線原型，再於獨立前端實作檔案編解碼、合併預覽、憑證還原與鍵盤／窄版操作。沿用舊儲存白名單與作用中連線規則。
- [x] **CP-00.11**　以瀏覽器測試在 React 啟動前注入已知屬性，對照無注入與無關屬性，確認只處理特定差異。

**增補交接**　獨立前端 `4a94f0f` 加工作目錄修改。按下節相同算法，`src/`、`tests/` 共 120 檔，SHA-256 為 `d1928e4bd26f5bb05765bd4a87c358378b0b359060a65e44c8bf6ff497fe5c6c`。增補原型 Git blob 為 `979139e97f554869f6947e74a65658d4fe8d5ecd`。

- `src/control/connectionFile.ts` 處理 v1 JSON、加密、解密、整檔驗證與 ID 合併。匯入前檢查每筆目標，不移植測試結果。補回 Token 時增加該筆版本、丟棄舊檢查。沿用 `commitConnections`，不主動連線。
- `src/components/control/ConnectionFiles.tsx`、`ControlPlane.tsx`、`src/app/control.css` 提供匯出、檔案預覽、解鎖與確認。兩份 README 收錄操作方式。離線原型不保存 Token 值，只支援一般設定檔。
- `src/app/AppBody.tsx`、`src/app/layout.tsx` 僅在用戶端初次渲染讀取既有的 `data-feedly-mini="yes"`。未加入 `suppressHydrationWarning`，未變動 Next.js 錯誤提示設定。測試副本使用相同的 AppBody。
- 更新 `tests/control-browser.mjs`、`tests/control-fixture.js`、`tests/control-tests.js`。執行 `corepack pnpm@9.15.5 run typecheck`、`corepack pnpm@9.15.5 run lint`、兩個 checkout 的 `git diff --check` 皆通過。Next 提示 `next lint` 日後需遷移。內建瀏覽器 13 組結果見[驗收紀錄](agent-ui-verification-evidence.md#cp-00-verification)。

### 2026-12-12 原 .01～.09 交接

主專案 `89ebba7`、獨立前端 `4a94f0f` 加工作目錄修改。前端 `src/`、`tests/` 共 117 檔，按相對路徑排序，每檔依次串接 UTF-8 路徑、NUL、LF 正規化內容的 SHA-256 為 `e9d796c729b95cdfeea1d87ea5926daf009b0d9ab947a91c1ad227ef816b8e19`。原有未提交的 POC 規劃與歷史紀錄保留。[同號驗收與實作截圖](agent-ui-verification-evidence.md#cp-00-verification)列出合成測試的結果。

| 項目 | 修改內容與主要檔案（相對於前端 checkout） |
| --- | --- |
| .01～.03 | `src/control/{connections,transport,checks}.ts`、`src/store.ts`、`src/api/{routes,os}.ts` 及 `src/lib/constructEndpointUrl.ts`。獨立 ID 與憑證版本、白名單保存、直連檢查、目標及請求範圍防護。 |
| .04～.06 | `src/components/control/{ConnectionManager,Controls,ControlPlane,Editor}.tsx`、`src/app/page.tsx`、Sidebar、AuthToken、SessionItem、ChatInput、WorkflowRunLauncher、useChatActions、useAIResponseStream、useAIStreamHandler、useSessionLoader。切換只中止本機接收，使用者明確 Stop 仍沿用原流程。觀察到瀏覽器可在 popstate 前還原舊 URL，已在渲染、送出請求與歷史更新前比對範圍，未確認歸屬時清掉舊資源選項。 |
| .07 | `src/components/control/Operations.tsx`、`src/components/system/{systemReads.ts,SystemOperations.tsx,SystemExplorer.tsx,RelatedRun.tsx}`、RunExplorer、ObservabilityExplorer、MetricsDashboard。共用安全投影、分頁、個別重試，按需讀取，核對 DB、元件、Session 及 Run。直連略過本機整合檢查。 |
| .08～.09 | `src/app/{globals,control}.css`、`tests/control-browser.mjs`、`tests/control-fixture.js`、`tests/control-tests.js`，兩份 README 和四張截圖。修正窄版第十個圖示裁切及 1024 px 欄名換行。 |

Node 22.17.0、pnpm 9.15.5、Next 15.5.18。`corepack pnpm@9.15.5 install --frozen-lockfile`、`corepack pnpm@9.15.5 run typecheck` 及 `corepack pnpm@9.15.5 run lint` 通過。Next 提示日後需遷移 `next lint`，ESLint 無警告或錯誤。`node tests/control-browser.mjs` 只啟動隔離的 Next 前端，使用 ChatGPT 內建瀏覽器。兩個 checkout 的 `git diff --check` 通過。未更動部署補丁、Compose、後端或相依鎖檔，未發佈映像。實機與 125% 縮放另列未驗。

### 開工前基準

- [x] **審閱基準**　[新 HTML](agent-ui-control-plane-prototype.html)保留原九個工作區的導覽位置，加入第十個入口。以 `control`、`editor`、`switcher`、`checksPanel`、`operations` 函式定位互動。舊 [UX 原型](agent-ui-ux-prototype.html)保留。模擬器的 `token` 是布林值，`probe` 在本機產生結果，不能當作正式登入或連線實作。
- [x] **版本定位**　主專案 `89ebba7`，獨立的 `agent-ui-delivery` checkout 為 `4a94f0f`。以下 `src/` 均相對於後者。原型只供比對。本次未修改正式程式或部署。
- [x] **現況差異**　目前 `src/store.ts` 只持久化 `selectedEndpoint`，單一 `authToken` 留在記憶體。切換端點會清除此值。歷史 Token 可跨重整的紀錄不適用 CP-00。`sessionStorage` 中的 Chat／Workflow 事件游標另行處理。

### 正式版實作順序

- [x] **CP-00.01　資料與生命週期**　先核對前端 checkout 與既有未提交變更。於 `src/store.ts` 與連線管理模組實作契約的持久化白名單、舊 `endpoint-storage` 遷移、記憶體 Token 及版本。分開 `activeId`、目前檢視的 `selectedId` 和編輯草稿。現有頁面讀取的 `selectedEndpoint`、`authToken` 由同一筆作用中資料供應，不能再由兩個欄位各自改寫。先測同 URL 雙身分及空清單。
- [x] **CP-00.02　直連與離線測試**　從 `src/api/routes.ts` 的 `resolveAgentOSRequestUrl` 查起。其 localhost／127.0.0.1 的 7777 自動改寫規則不能套到使用者新增的直連項目。盤點 `APIRoutes`、直接 `fetch`、`src/components/system/systemReads.ts`、Chat／Workflow 串流與附件。所有帶憑證的請求取用同一筆連線快照。測試時在瀏覽器端替換請求函式或攔截請求回傳合成資料，不啟動 mock server，不讓測試邏輯進入正式版。
- [x] **CP-00.03　獨立探測**　對照 `src/api/os.ts` 的 `getAgentOSHealthAPI`、`getAgentOSInfoAPI`、`getAgentOSConfigSummaryAPI` 與 `src/types/os.ts`。三個檢查各有取消、15 秒期限、HTTP 狀態與安全投影。目前部分函式直接呼叫 `fetch`，需驗證期限涵蓋讀取回應。修改 `src/hooks/useChatActions.ts`、頁首與側欄的連線判定，避免健康檢查成功或已輸入 Token 就宣告已授權。
- [x] **CP-00.04　連線清單及表單**　依原型 `fillList`、`editor`、`menu`、`dispose` 做清單、篩選、檢查詳情和右側編輯面板。區分新增、編輯、補 Token，確認刪除及清除範圍。編輯中的值只供該草稿測試，取消時丟棄。接回 `src/components/chat/Sidebar/AuthToken.tsx` 的遮罩入口，避免把舊 Token 回填到 DOM。
- [x] **CP-00.05　切換環境**　頁首、側欄、清單及 Save & switch 共用一次切換。先確認 PROD／草稿／執行中狀態，再驗證目標，成功才一起更新作用中 ID、憑證與連線版本。失敗保持原工作區。`src/hooks/usePrepareChatTransition.ts` 的 `prepareForTransition` 目前會呼叫 `stopRun()`。為環境切換分開處理本機退訂，保留使用者明確 Stop 的既有行為。
  - [x] **清理與競態**　檢查 `src/app/page.tsx` 的 Fragment key、`Sidebar.tsx` 的初始化 effect、`useAIStreamHandler.tsx`、`useSessionLoader.tsx` 及 `WorkflowRunLauncher.tsx`。即使 URL 或 Token 字串相同，換 ID 也要重設。取消舊讀取，忽略過時 callback，清除選取、草稿、訊息、附件及資料預覽。游標納入連線與資料範圍，清除憑證後不可用舊游標自動續跑。
- [x] **CP-00.06　頁框與路由**　同步 `src/app/page.tsx` 的 `viewLabels`、分支及頁首，`src/store.ts` 的 view 型別，`src/components/chat/Sidebar/Sidebar.tsx` 的 `WorkspaceView`、`EXPANDED_NAV_GROUPS`、收合圖示列、兩處 view 清單、`ROUTE_QUERY_KEYS` 與 `VIEW_QUERY_ALLOWLIST`。用 `?view=control` 進入 Connections，`control_tab=operations` 切換分頁。用現有 nuqs 歷史機制，不複製原型的 hash router。切換環境時清除舊範圍查詢鍵，返回時不得將舊資源套到新部署。
- [x] **CP-00.07　營運摘要**　沿用 `Overview.tsx`、`systemReads.ts`、`SystemOperations.tsx`、`QueuePanel.tsx` 和既有 Run／Trace 連結。重用分頁與安全欄位投影，核對 `runHref` 是否具有正確 DB、元件及 Session 證據。直連時略過 `SystemExplorer.tsx` 的本機整合探測，缺功能時標示不可用。待審、佇列及排程不建立第二份狀態。
- [x] **CP-00.08　跨頁回歸**　沿用 `src/app/globals.css` 與現有側欄收合行為。補齊窄版、焦點還原與失敗重試。在瀏覽器用合成回應建立兩個環境及同址不同身分。讓請求可延後、拒絕、取消及亂序完成，確認九個工作區的讀取和串流都遵守目前範圍。
- [x] **CP-00.09　純前端交接**　用 `agent-ui-delivery/package.json` 既有腳本執行 `pnpm run typecheck`、`pnpm run lint`，記錄命令與結果。對照原型驗證前端實作及測試，核對沒有新增伺服器依賴或帶入假登入。交接附前端版本、變更檔與驗收連結。實機、補丁與部署記錄不列為完成條件。

### 每次續作的紀錄格式

在本節新增一筆，沿用相同編號。程式完成才勾本節，測試結果另填驗收文件。若只有局部進度，保留未勾並明列缺口。

> 日期／CP-00.xx ｜ 已改檔案與行為 ｜ 前端版本 ｜ 執行命令與結果 ｜ 驗收條目連結 ｜ 尚未驗證、阻塞與下一步


## 2026-12-11｜Observe 桌面覆驗與窄版續作

- Docker CLI 已啟動正式 Agent UI、AgentOS、Langfuse 及隔離 fixture。以 `.env` 的既有 Token 在 ChatGPT 內建瀏覽器連線正式 UI，原生 Traces 成功回傳 0 筆。
- 隔離瀏覽器於 1440×1080 和 1030×750 比較 Traces、Metrics、Evaluations 的標題、DB、分頁列與內容區，三頁在同一尺寸的座標及寬度一致。既有正式 UI 的九個工作區在 375×844 文件及主內容均無水平溢位。
- 新增 `fixture-db-observe-edge`，可覆驗長 Trace 標題、單一 Span 缺時戳、精確 Run 往返、慢回應、日序列零執行、0% 成功率，以及 Session stats 503／Latency 504 的個別重試。已通過 Node 語法與隔離 HTTP 檢查。
- 依 HTML 原型將 680 px 以下的收合導覽改為頂部深色橫列，讓工作區使用全寬。展開後保留分組及設定，加入對話框語意和 Tab 循環，Escape 返回原控制。
- 完成 Traces 預設／專注工作台、精確連結與獨立重試，修正缺時間戳和鍵盤焦點。Metrics 補齊圖表、零值／缺值邊界、獨立重試、整頁刷新與比較來源。15 秒唯讀逾時與 URL query keys 均沿用。窄版捲動修正後，根因定位只捲動工作區。
- 正式資料的每日彙總顯示 42 次執行，營運 Runs 端點回 24 次。成功率卡顯示營運分母，前期比較標示營運來源。九張 ChatGPT 內建瀏覽器截圖已存入 Agent UI README 並納入 pinned-base patch。隔離／正式結果及未驗項見[驗收證據](agent-ui-verification-evidence.md#2026-12-11observe-工作台與窄版驗收)。
- 最終映像 `sha256:8dcb12e1d85fe4c9ce6f8cb816c9cb69d2a3639f9c349d640ad12e0548cf2e94` 已通過 pinned patch apply、Next.js compile、lint／TypeScript 及 5 個靜態頁面生成。正式 `localhost:3000` 與成品隔離驗收 `localhost:3002` 均為 Healthy。重整正式瀏覽器後已驗 42 次每日執行、21 Sessions、620,862 Tokens，營運分母 24 與成功率 83.3%。
- 待正式資料的驗收包含原生 Trace／Langfuse 對應與目前無紀錄或未配置的來源。已驗實際 375 px 與 300 px CSS 寬度；內建瀏覽器的 125% 縮放及完整逐控制項鍵盤稽核仍列待驗。

## 2026-12-11｜Observe 改版進行中

- 已接線 Metrics 儀表板及 Traces 工作台，TypeScript 檢查通過。隔離 fixture 的失敗 Trace、Metrics 完整／缺值／零值已在 ChatGPT 內建瀏覽器驗證；細節與限制見[驗收證據](agent-ui-verification-evidence.md#2026-12-11observe-隔離資料驗證進行中)。
- Workflow 圖的窄版已加入直向可選節點及條件／平行分支呈現；375 px 已驗分支、節點詳情與無整頁溢出。375 px Metrics 亦無整頁溢出；修正側欄重複導覽後已驗展開、Escape 收合及焦點返回。
- 已重產 pinned base patch，Docker production build 完成 patch apply、Next.js compile、lint／type 與靜態頁面生成，最終映像 `sha256:168e4d082ca1e9f18131fe2ec48ee91f3ad897ce81fc098c8b79d15d6ba2bfb7` 已部署至 `localhost:3000`；UI HTTP 200，透過 UI 代理的授權 Workflow 唯讀請求亦為 HTTP 200。內建瀏覽器可載入正式 Observe 頁，但該新分頁尚無 token，不能視為授權資料畫面驗收。`localhost:3003` 為連接合成資料的開發 UI；其驗證與正式資料分開記錄。
- 尚待完整精確過濾／競態、重試隔離、125% 縮放及鍵盤回歸，還有本輪截圖檔案加入 README。原生 Traces／Metrics 的真實正向資料與 Langfuse trace 對應仍須實際資料佐證。
- 切換查詢 scope 時，Trace、每日 Metrics 與營運端點已加入同步顯示隔離並取消舊請求；Session 多筆不猜配、Browser Back／Forward 和 Metrics 的一次慢／快 DB 切換已用 fixture 覆驗。其他延遲回應與切頁組合仍待測試。

## 2026-12-10｜Observe（Metrics 與 Traces）互動原型定案與接手規格（尚未實作）

- [x] 依能力計畫、API 契約與 Langfuse／Langflow 介面原則，完成 [agent-ui-ux-prototype.html](agent-ui-ux-prototype.html) 的 Observe → **Traces** 與 **Metrics** 互動原型更新，並以本機 Headless Chrome 目視核對桌面版（1440×1080）版面層次、Trace 長標題截斷、葉節點耗時計算與窄版 `minmax(0, 1fr)` 規則。本次**僅更新 HTML 原型與四份規格文件，未改動 `agent-ui-delivery` 或任何部署映像**。
- [ ] **接手實作範圍（僅限 Observe 前端呈現與狀態管理，不動後端 API）**：
  - 主要檔案：`agent-ui-delivery/src/components/observability/ObservabilityExplorer.tsx`、`agent-ui-delivery/src/components/observability/observe.module.css`（可依需求於 `src/components/observability/` 拆出純呈現子元件，如 `TraceWorkbench.tsx`、`MetricsDashboard.tsx`，維持 `ObserveTabs.tsx` 頁首與分頁列高度零位移）。
  - 既有 API client（`src/api/os.ts`）與型別（`src/types/os.ts`）已涵蓋 `/traces`、`/traces/{trace_id}`、`/trace_session_stats`、`/metrics` 及 6 個 `/os/metrics/*`，不須改寫後端或新增端點。
- [ ] **建議實作順序（供後續接手者逐步交付）**：
  1. **拆出獨立 Retry 狀態**：將現行 `ObservabilityExplorer.tsx` 共用的單一 `refreshKey` 改為每個 `/os/metrics/{name}` 與 `/trace_session_stats` 各自獨立的 retry trigger，確保單一端點重試只重查該來源、不閃爍或清除其他已載入卡片。
  2. **實作 Metrics（UX-08C）**：
     - 頂部精簡為單列條件列（7D／3D／1D 快速範圍、UTC 起訖日、選填 `table`、載入按鈕與「成本：API 未提供（不估算）」標示）。
     - 建立 4 張核心 KPI 卡（Runs、成功率／推算失敗率、Sessions、Tokens），嚴格沿用既有 `getFailureRateMetric` 與 `tokenTotalsComplete`（缺欄顯示 `Incomplete`、明確 `0` 顯示 `0`、0 runs 顯示 `N/A`）。
     - 以純 CSS Flex + inline SVG 建立主圖切換（`執行量`／`Tokens`／`延遲趨勢 P50·P95`）與點擊同步當日摘要條；右側以 CSS `conic-gradient` 甜甜圈與橫條呈現 `models`。
     - 下方左欄呈現 `latency`（Avg／P50／P95／Max 統一尺度橫條 + Avg TTFT／P95 TTFT／Model Call）；右欄改為精簡的 6 端點狀態與獨立重試清單（**勿再額外堆疊 6 張重複營運大卡**）。
     - 底部保留預設收合 `<details>` 的 `GET /metrics` 逐日明細表，點日期列同步圖表選取日。
  3. **實作 Traces（UX-08B）**：
     - 上方改為精簡一列篩選列（狀態切換 + 精確 `run_id`／`session_id`／查詢）與單行摘要條（含 `/trace_session_stats` 獨立錯誤／重試與可移除 filter chips）。
     - 撰寫純函式遞迴展平 `TraceDetail.tree`（`TraceNode.spans`），以 `Date.parse(start_time / end_time)` 計算相對 Waterfall 座標與葉節點耗時分布，並處理單筆 `TraceNode` 回應與時間戳缺席降級（不可產生 `NaN%`）。
     - 實作雙模式版面：預設「左清單（約 `300 px`，含 `min-width: 0` 省略防截斷）+ 右上瀑布圖／下 Input·Output 並排」；點 `專注檢視` 隱藏清單並改為左右雙欄。
     - 補齊錯誤根因一鍵定位、父節點展開／收合、`只看錯誤`、`↑`／`↓` 鍵盤切換 Span、Span 詳情三分頁（`輸入/輸出`、`Metadata`、`Raw JSON`；錯誤區塊一律置於 Input／Output 之前），以及「僅 `session_id` 多筆不自動開啟」與「`run_id` 查無結果不猜配」防護。
  4. **隔離 fixture 與回歸交付**：先於隔離 fixture 驗過[新 UX 驗收矩陣](agent-ui-verification-evidence.md#2026-12-10-observe-metrics-與-traces-新-ux-驗收規格)（含桌面、1030 px、375 px、125% 縮放與鍵盤），再以正式部署做授權唯讀回歸，最後從 pinned base 重產 `pocs/agno/agent-ui.patch` 並跑完 Docker production build（compile／lint／TypeScript／static generation）。
- [ ] **實作避雷清單（務必逐條檢查）**：
  - 禁止把原型的「範例情境」選單或任何合成資料放進正式 UI。
  - 禁止估算或顯示成本金額（`$`）；禁止引入額外重型圖表套件。
  - 禁止改名或刪除既有 `nuqs` URL query keys；禁止讓 Observe 三分頁的頁首／分頁列起點產生高度跳動。
  - 禁止在預設模式強塞「清單 + 瀑布圖 + Span 詳情」三欄並排；窄版單欄 Grid 一律用 `minmax(0, 1fr)`，不可用裸 `1fr`。
  - 禁止在葉節點分布條把父層與子層 Span 耗時重複加總，也不可把 `TraceNode.duration` 字串直接當數字相除。

## 2026-12-10｜其餘桌機工作區續作

- [x] 依能力計畫及 API 契約逐頁比對 Overview、Chat、Agents／Teams、Tools、Data 和 System。HTML 原型的表格、詳情及共用頁框樣式套用到其餘工作區，本輪以桌機為驗收範圍。
- [x] Overview 改用配置與健康摘要、本地近期 Session 的 Run preview 及管理端點回傳的待辦數字。DB 切換時舊結果不再顯示；各來源可獨立重試。
- [x] 隔離 mock 已加入桌機用 Session／Run、同名工具、Knowledge／Memory／Learnings／File System、Approvals、Schedules 和多頁 Queue 資料。保留既有 Workflow／Runs fixture。
- [x] Chat 恢復既有附件、Stop／Continue／Resume 及逐則回覆的精確 Run 導覽。Agents／Teams 新增並列目錄及詳情，優先呈現角色、模型、能力、成員、引用與跨頁入口。
- [x] Tools、Skills、Models 共用清單與詳情，已驗同名工具的不同 schema。Data 的四頁共用範圍與列表，File System 點檔案後才讀內容，換範圍即清除前一筆預覽。
- [x] System 顯示中央 Approvals、Schedules 與可按需載入的執行歷史，另有部署、整合、Queue、Registry 和管理能力區段。Overview 的待辦捷徑保留 System 區段定位。
- [x] ChatGPT 內建瀏覽器已驗桌機導覽、1030 px 版面、總覽精確連結、DB 慢回應隔離、Chat 執行控制、正向資料及空／錯誤情境。16 張桌機圖檔已在 Agent UI README 建立圖片索引。詳見[驗收證據](agent-ui-verification-evidence.md#2026-12-10-其餘桌機工作區)。
- [x] 正式及隔離 UI 已部署 `sha256:84e346fffb472fbd894eacb4fa2f6903bf59343ab49740f43979a3175c8c7534`。Docker 通過 pinned patch 套用、Next.js 編譯、lint／型別及靜態生成。正式瀏覽器授權後總覽讀到 5 筆有精確 Run 連結的近期 Session，且待辦捷徑可定位 System。使用同一 production build 的隔離瀏覽器完成合成文字附件送出及重載，原 Run 與附件下載連結皆恢復。

## 2026-12-10｜Workflow、Runs 與 Observe 續作

- [x] 以 Docker CLI 啟動既有 Agent UI、AgentOS、資料庫、Langfuse 與隔離 fixture。正式 UI 首頁、同源 health 和容器間 AgentOS health 均回 HTTP 200。
- [x] 在 ChatGPT 內建瀏覽器建立 Observe 回歸基準。舊版 1495×1253 的 Traces／Metrics 內容起點為 y=226 px，Evaluations 為 y=267 px。1030×750 下也相差 41 px；共用分頁列和內容寬度另有 5 px 差距。此測量使用隔離 fixture。
- [x] Observe 三個主分頁共用頁首寬度與捲動容器。Evaluations 的資料來源選擇列移入該分頁內容，評測詳情依 HTML 原型顯示分數、理由與輸入／輸出。新版在 1495×1253、1030×750 的三個分頁內容起點及寬度各自一致；深捲 Metrics 後切換與瀏覽器返回仍從該分頁的共同起點開啟。隔離資料確認原生評測 4／5 及 A/B 的 `finding_correct` 退步案例 1 → 0。
- [x] 操作者可以用鍵盤跳至工作區及開啟遮罩的 Auth Token 表單。正式服務以 `.env` Token 驗證唯讀同源 Workflow list 2 筆，三種 Session 類型每次查詢各回 5 筆。正式原生 Traces／Evaluations 均回空資料。
- [x] 隔離 AgentOS 新增具名歷史資料庫的 Team storage Workflow 與兩筆保存 Run，可以驗同名節點、依 ID 區分的重試、不同版本的 Run 結果及非空 compaction metadata。
- [x] Workflow 提供固定高度圖面、縮圖跳轉、Fit、鍵盤操作、選取節點定位和展開畫布。Graph、Step list、時間軸及 inspector 共用結果。精確 Run 在 Session 索引缺席時可驗證身分後獨立載入；跨頁導覽維持 DB、Workflow、Session 和 Run。
- [x] Launcher 將請求預覽與進階設定分開，關閉可回復原按鈕焦點。Runs 改用歷史表格與詳情，篩選／導覽以原子 URL 更新。隔離 fixture 驗證具名 DB、非空 compaction、版本差異、Run 往返、Pause／Continue、取消及背景重連。
- [x] 集中覆驗 375 px 的三個工作區及鍵盤導覽。ChatGPT 內建瀏覽器擷取七張桌面及兩張窄版圖，已存入 `agent-ui-delivery/docs/screenshots/`、嵌入 Agent UI README，並打包進可重建的 UI patch。詳見[驗收證據](agent-ui-verification-evidence.md#2026-12-10-workflowruns-與-observe)。
- [x] 正式及隔離 UI 皆部署 `sha256:dd42a6407fe75a85e7a7cef583be974ed89557e64916be3e38fd4db074b893e2`。Docker 建置通過 pinned patch 套用、Next.js 編譯、lint／型別及靜態生成。最終正式瀏覽器以 `.env` Token 連線並讀到兩個 Workflow；最終隔離瀏覽器在 375 px 確認可聚焦工作區、讀取 Step list 且頁面寬度維持 375 px。

## 2026-12-09｜新版 Agent UI 截圖交付

- [x] 使用 ChatGPT 內建瀏覽器擷取 Workflow Graph、Runs、Traces、Metrics、Evaluations 與 Langfuse A/B，並將截圖直接存入 `agent-ui-delivery/docs/screenshots/`，嵌入 Agent UI README。六張圖使用隔離 fixture 的合成資料，Token 欄位維持遮罩。
- [x] 修正先前「無法存檔」的判斷：`data:` 網址導覽曾被拒絕，但瀏覽器截圖 API 回傳的圖片資料可直接寫成 repo 檔案。舊 checkpoint 僅記錄當時狀況，不能視為目前限制。

## 2026-12-09｜Workflow、Runs 與 Observe 桌面調整

- [x] Workflow 將 Workflow 選取器移到上方，畫布、時間軸和右側節點詳情可並讀。Graph 提供實際縮放、拖曳、Fit、分組跳轉和 Step list，呈現條件分流、會合與並行節點。
- [x] Workflow／Runs 以 `type=workflow` 讀取 Workflow 父層 runs，並標示 Session 的 Agent／Team／Workflow 儲存來源。切換時取消舊請求並撤下舊結果。失效連結保留 URL 與重試提示。Workflow inspector 逐次呈現 attempts、時間、輸入輸出和原始證據。
- [x] Runs 改為可篩選的歷史表格，顯示工單、建立時間、狀態，保留 Workflow／Trace 精確導覽及個別 Retry。
- [x] Observe 固定主標題、DB 操作與分頁列，只有分頁內容捲動。評測採用原型的表格、右側詳情和 Langfuse A/B 案例比較。
- [x] 啟動既有 Langfuse 及依賴後重啟逾時的 AgentOS，`/health` 恢復回 `ok`，授權 Workflow、definition 和 session 查詢成功。隔離 fixture 與實際服務驗收分開記錄。
- [x] ChatGPT 內建瀏覽器已驗 1030×1253 Observe 三分頁的位置、Workflow 縮放與 Fit、Team storage 的 COMPLETED／ERROR／PAUSED，以及 Runs → Workflow／Trace 的精確 URL。已截取 Workflow Graph、Runs ERROR 和評測詳情。
- [x] 第一輪整合映像 `sha256:84e39700f9c091bb53ef78ae27a3413afae32fd1c40f57e3a4f6e1a638906bd5` 完成 Docker production build、pinned patch 套用、Next.js 編譯、lint／型別和靜態頁產生。部署後 UI HTTP 200，同源 `/api/agentos/health` 回 `ok`。授權唯讀抽查五筆真實 Workflow run 詳情均精確命中且 `COMPLETED`。
- [x] 接回曾遺漏的 Workflow Launcher。Run workflow 與 Manage selected run 保留工單／情境、實際訊息預覽、單次送出、取消、繼續和重連。送出後刷新精確 Session／Run。窄於 640px 預設 Step list，可手動切到 Graph。
- [x] ChatGPT 內建瀏覽器以隔離 fixture 驗收：同一筆 Run 暫停後 Continue 到 COMPLETED，回同一 Graph；取消後在 Runs 詳情讀回 CANCELLED；背景 Run 重載後從原事件位置續接並完成。詳見[驗收證據](agent-ui-verification-evidence.md#2026-12-09-workflowrunsobserve-desktop)。
- [x] 最終 Docker 映像 `sha256:167a2fd6c181093ada5e69224a20ec247d0ef4f6c22de4a554e04b19dbf83418` 已部署在 `localhost:3000`。pinned patch 套用、Next.js production 編譯、lint、型別、靜態頁產生均通過。正式頁面、同源 health 與附授權的 `/api/agentos/workflows` 均回 HTTP 200，Workflow 清單有 2 筆。
- [x] `localhost:3002` 的舊 fixture UI 在重啟時卡在 Next.js dev 編譯，mock `/health` 和正式 Token 驗證正常。用本機 Compose override 把 fixture UI 切到已編譯的最終映像，仍連隔離 mock。保留瀏覽器已輸入的 Token、按連線更新後顯示 `AgentOS connected`、Fixture Workflow 與原本 `COMPLETED` Run。
- [x] Graph、Runs、Traces、Metrics 及評測／A/B 桌面畫面已存成圖檔並嵌入 README。375px 僅確認 Workflow 無頁面橫向溢出，完整窄版驗收排在後續。

## 2026-12-09｜Workflow／Runs 桌面最終續驗

- [x] 依 [HTML prototype](agent-ui-ux-prototype.html)完成 Workflow Graph 的 true／false 分支、branch rejoin、parallel group 與巢狀節點排版；保留 zoom、Graph／Tree、Workflow／DB／Session／Run 選取、步驟詳情和 timeline。Workflow URL 可用 `factory_kind`／`factory_id` 精確選 Workflow，保留 `db_id`／`session_id`／`run_id`；未知 ID 有明確錯誤。
- [x] Step results 優先依 `step_id` 對應定義，重試彙整 attempts／outcomes；無明確 boolean 結果時顯示 `Recorded`。Timeline 顯示 API 回傳的 event time 與 duration，parallel 結果依 timestamp 排序；未知時間的結果保留來源順序。mapped、unmapped 與 ambiguous 結果均可檢視原始 JSON。
- [x] Runs Workflow detail 會在 input／output 區前顯示 run-level error，支援 JSON 與文字錯誤並明示未回傳的 input／output；保留 Workflow step results、events、executor runs、session state、metrics 及 raw response disclosures。`View workflow path` 保留 Workflow／DB／Session／Run context。
- [x] 隔離 fixture 在 ChatGPT in-app browser 通過：二筆 Workflow 精確 deep link；三種 Session storage；7-step conditional／parallel graph；completed run 8 筆結果（6 completed／2 recorded）、parallel timestamp 排序與未知時間 source order；含頂層錯誤及 unmapped failed step 的 ERROR run；Workflow ↔ Runs 回連及 Browser Back／Forward。Fixture 不呼叫模型、不寫入正式 AgentOS。Final Workflow graph、Workflow error run 與 Runs error detail 均在 browser tool output 擷取並目視檢查。
- [x] Workflow／Runs 共用的唯讀 GET 增加 15 秒 timeout；逾時會顯示可重試錯誤，呼叫端清理造成的 Abort 仍維持取消語意。此修正後 build 已部署為 image `sha256:6589d68912ce2475f362f1da85aa889f4569cb3b9e99f9fc65c2fd65e175350f`，production `localhost:3000` 回 HTTP 200。
- [x] 最新 `pocs/agno/agent-ui.patch` 對 pinned base `817a009b3d7e407b17b48872f5bbf1c5055b5955` 的 `git apply --check --binary` 通過；Docker production build 的 Next.js compile、lint／TypeScript validation 與 static generation 通過。Fixture 網址 `localhost:3002` 使用預置 `fixture-...` Workflow／Run 資料，不連正式 AgentOS。沒有執行測試套件。
- [ ] 截圖只能在 ChatGPT browser 工具輸出顯示，該工具沒有支援的 repository file-delivery API，安全政策亦禁止 alternate export；故尚不能把真實截圖嵌入 Agent UI README。README 已記錄此限制與畫面內容，等可用匯出功能再補圖檔。
- [ ] Docker inspect 顯示 AgentOS status running、restart count 0、沒有 healthcheck；從 AgentOS container 內對 `127.0.0.1:7777/health` 的 8 秒唯讀請求也逾時，主機 `/health` 12 秒、授權 `/workflows` 18 秒及 UI container 內 `/health` 20 秒同樣逾時。先前使用的 production tab 曾有遮罩 token 和 connected badge，但 Workflow definition／Runs 卡在載入；最新重整頁顯示 `NO TOKEN SET`／disconnected。使用者目前看到的 `localhost:3002` 是獨立的 `factory-agent-ui-fixture` Next.js dev container（`src` bind mount），fixture ID 對應預置資料，不能作為 production AgentOS 連線證據。故 production live Workflow／Runs 尚未驗收；connected badge 也不等於該 API 呼叫成功。AgentOS logs 持續回報 OTel export 無法解析 `langfuse-web`，本 checkpoint 未重啟或修改 AgentOS。
- [ ] 尚未驗：ambiguous／paused／stale 或 missing Run deep link、Run 切換競態、其他 DB／route history、375 px／125% zoom／完整 keyboard。Mobile UI polish 依使用者指示延後。下一步先恢復 AgentOS `/health` 與 `/workflows` API，再完成 live Workflow／Runs 驗收及有支援 screenshot file export 時嵌入 README。

## 2026-12-09｜Workflow／Runs 桌面切片完成

- [x] Workflows 依 UX prototype 串接 database、workflow、跨 storage session 與 saved-run selectors。Workflow sessions 合併 Workflow／Agent／Team storage，依 `workflow_id` 與 DB 過濾、去重、排序並分頁；selector 顯示 Agent／Team／Workflow 實際 storage type。
- [x] Workflow 定義加入 tree／zoomable graph 檢視、condition true／false branch、parallel group、目前 run 的 status overlay、巢狀 step result timeline、可唯一配對的 run evidence 與節點關係。Workflow URL 保存 `db_id`／`session_id`／`run_id`；修正 Sidebar canonical query allowlist 原先會清掉 Workflow run 選取的競態。
- [x] Runs 的 Workflow sessions 使用實際 AgentOS storage type 讀取 runs／details，保留 step outcomes、input／output、errors、events、executor runs、session state、token metrics 與 raw response disclosures；`View workflow path` 導覽攜帶 workflow／database／session／run context。
- [x] ChatGPT in-app browser 以隔離 synthetic fixture 驗收：7 steps、true／false branch、三個 parallel children、三種 storage sessions、selected run／timeline／detail，以及 Runs → Workflow 原 run 選取的回連；URL 顯示 `view=workflows` 時保留 session／run。另以精確 Runs deep link 直接載入 Workflow session／run，並實際驗證 Browser Back 回相同 Runs 詳情、Forward 回相同 Workflow Graph／run。Fixture 不連真實 AgentOS、不執行模型或寫入正式資料。最新 production UI 顯示使用者輸入的 token 為遮罩，但仍為 disconnected；從 Agent UI container 對 `http://agentos:7777/health` 的 5 秒唯讀請求逾時。AgentOS container 為 running，logs 有 `langfuse-web` DNS export failures，故不以此輪 fixture 結果代表 live data acceptance。
- [x] 修正並從 pinned base `817a009b3d7e407b17b48872f5bbf1c5055b5955` 重產 `pocs/agno/agent-ui.patch`；乾淨 pinned-base worktree 的 `git apply --check --binary` 通過。Docker production build 的 Next.js compile、lint、TypeScript validation 及 static generation 完成；image `sha256:4ace407dfe8cbf9629098b7a2e2069f0645a6bbf97fab65df9af6abc534763ae` 已部署，容器內 HTTP 200。
- [ ] 截圖已在 ChatGPT in-app browser 擷取並目視檢查，未能寫入 README 圖片：可用 browser 工具只提供畫面輸出，沒有 repository file-delivery API；其安全政策禁止使用其他 export surface。README 已記錄此限制，沒有以歷史暗色版截圖代替新淺色畫面。
- [ ] UX-03／UX-05 桌面正向 deep link 及 Workflow ↔ Runs Browser Back／Forward 子項已通過本輪隔離 fixture；驗收矩陣仍有正式 AgentOS 資料、錯誤／暫停／失效 deep links、Run 切換競態、375 px／125% zoom 和完整 keyboard 操作等覆驗。Mobile polish 依使用者指示延後。

## 2026-12-08｜側欄分組與 Mode 對比最終覆驗

- [x] Expanded sidebar 已依 UX-00 分組為獨立 Overview、Workspaces（Chat／Workflows／Runs）、Components & Data（Agents／Tools／Data）、Observe & Operate（Observe／System）；collapsed sidebar 仍保留原九個圖示入口。原有 `view`／query 導覽和選取目的地不變。
- [x] Mode 與 Agent selectors 使用深色表面和高對比字色；使用者回饋的 Sessions 白底淡字已改為深色卡片。新桌面畫面可見四組導覽、深色 Mode／Agent controls、已遮罩 token、AgentOS connected 及 Sessions 記錄。
- [x] 使用者在重載後重新輸入 token；ChatGPT in-app browser 顯示 connected，Agent／Session 清單已重新載入。Token 未寫入輸出、文件或畫面截圖。
- [x] 重新從 fork 基準 commit `817a009b3d7e407b17b48872f5bbf1c5055b5955` 產生完整 `agent-ui.patch`，Docker CLI production build 的 patch apply、Next.js compile、lint/type validation 與 static generation 通過。image `sha256:448123fbfc3f3ff213d8bbf4bb5db1bbe8ebb8c01585caf596c8c7a0895fc87c` 已部署；container 為 running，`http://localhost:3000/` 回 HTTP 200。
- [ ] 新畫面截圖已在 ChatGPT in-app browser 工具輸出擷取並目視檢查，但安全政策拒絕轉存至 repo 並禁止替代匯出路徑，故未能嵌入 README。Mobile polish 依使用者指示延後；375px／125% zoom／完整鍵盤驗收仍待後續處理。

## 2026-12-08｜依使用者回饋完成桌面工作區視覺調整

- [x] 修正 Sidebar selected 按鈕在 hover 時被共用 `hover:bg-accent` 覆蓋成白底的問題；選取項維持深藍灰底、白字和薄荷綠左側提示，其他項目 hover 維持深色系。Sessions 列、空狀態、選取列與 hover 延用高對比深底樣式。
- [x] 修正 Chat Sidebar Mode／Agent 下拉白底搭配淺色字的低對比；控制改用深色表面，無可選 Agent 時使用清楚的次要文字且不再套用 50% opacity。
- [x] 依工作區拆分平行修改並由主代理整合：`AgentExplorer.tsx`／`ToolsExplorer.tsx` 加入藍色選取提示與目錄數量 badge；`Overview.tsx` 移除重複的版本卡並整理 health 狀態；`DataExplorer.tsx` 加入資料類型選取提示；`ObservabilityExplorer.tsx` 改為底線 tabs；`SystemExplorer.tsx` 為成功 health 狀態加正向色；`WorkflowExplorer.tsx` 讓 1280px 桌面顯示清單／畫布／詳情三欄；Chat 使用者訊息及空狀態連結按鈕整理層級與 hover 對比。Runs 檢視後沒有明確桌面視覺缺口，未修改。
- [x] 各子工作區僅調整呈現元件；未改 API、資料請求、query 導覽或 Chat 串流邏輯。各子代理執行 `git diff --check`，整合後 Docker production build 另完成 patch apply check、Next.js 編譯、lint/type validation 與 static generation。
- [x] 從 Dockerfile 鎖定 fork commit `817a009b3d7e407b17b48872f5bbf1c5055b5955` 產生完整 `agent-ui.patch`，再以 Docker Compose CLI 部署。最終 image `sha256:028f409985273c983520590b777e008505a4494c0139ab626d0f8b9e77b52130`；`docker compose ... up -d --wait agent-ui` 顯示 healthy。Compose 顯示既有 fixture/dev orphan 提示，本次未清理其他容器。
- [x] ChatGPT in-app browser 以 1280×720 檢視 System、Agents、Workflows、Data、Overview、Observe、Tools 與 Chat。selected Sidebar hover 實測背景 `rgb(42, 61, 78)`、白字及薄荷綠 inset。使用者在 Chat 分頁輸入 token 後，AgentOS 顯示 connected，Sessions 記錄列背景 `rgb(27, 45, 61)`、標題 `rgb(223, 231, 240)`；另一個新分頁對 disabled Agent selector 驗得深底、次要文字 `rgb(164, 182, 198)` 且 opacity 1。
- [ ] 瀏覽器截圖已擷取並在 ChatGPT 工具輸出檢視，但轉存檔案被安全政策拒絕，且政策明示不得以其他途徑繞過；因此本輪仍無法把新圖檔嵌入 README。375px／mobile、125% zoom、完整 keyboard／focus 與各 workspace 資料狀態回歸仍待後續完成。

## 2026-12-08｜依 UX 原型調整桌面版 Agent UI

- [x] 以 `agent-ui-ux-prototype.html` 的共同頁框與色彩為準，更新 `agent-ui-delivery/src/app/globals.css`、`tailwind.config.ts`、`src/app/page.tsx` 與 Sidebar：新增白色頂部麵包屑／連線狀態列、深色單欄九項導覽、淺色工作區和一致的標題尺度；維持既有 workspace URL/query 與 AgentOS API。
- [x] 連線燈號和頁首狀態都要求 endpoint 已啟用且 token 存在，避免重整後殘留的 persisted `isEndpointActive` 被顯示成已連線。縮窄 Sidebar 的工作區按鈕為單欄，側欄背景及 selected／hover 狀態對齊原型。
- [x] Session 記錄、選取列、hover、刪除控制、載入 skeleton 與空狀態改用深色側欄表面和清楚的淺色文字，修正白底淡灰字難以閱讀的對比。
- [x] 透過 `docker compose -f docker-compose.yml build agent-ui` 完成 production build（Next.js compile、lint/type validation、static generation），再以 Docker CLI 部署；`docker compose ... up -d --wait agent-ui` 顯示 Agent UI healthy。最終 image `sha256:94830cf1338f95ba711006f304849cb14adc315843321ffe347cc5b44a27158c`。
- [x] ChatGPT in-app browser 重新載入最終 image，確認九個目的地、Data/File System 表單與新頁框。畫面 viewport 為 1309×1253；讀取 API 因本次重新載入後前端 token 為空而回 401，UI 正確呈現 disconnected／未授權，未把此狀態記為資料功能驗收。瀏覽器截圖已在工具輸出擷取及檢視。
- [ ] 截圖寫入 `agent-ui-delivery/docs/screenshots/` 並嵌入 README 未完成：ChatGPT in-app browser 安全政策拒絕把截圖轉存頁面，明示禁止透過其他途徑繞過；因此沒有產生圖檔。最終 Session 對比修正已建置／部署，當前含 token 的瀏覽器分頁未重整，因此本次未宣稱已在最終 image 上目視確認新列色。375 px／mobile、125% zoom、完整 keyboard 與各頁逐一視覺回歸仍待後續統一完成。

## Agent UI UX 改版接手清單

2026-12-08｜桌面共用頁框初版已實作並部署；UX-00 完整驗收、UX-01～UX-09 逐頁視覺整合仍待續作。這次的交接範圍包含 UX-00 共用框架與 UX-01～UX-09 全部工作區。[HTML 設計稿](agent-ui-ux-prototype.html)提供 Workflow、Runs、Evaluations 的互動樣式。其餘頁面依[逐頁規格](agent-ui-capability-plan.md#九個工作區)延伸。下方舊 checkpoint 仍是對應版本的實作紀錄。這次交付為四份文件的規劃更新。

| 順序 | 接手位置與實作內容 | 切片完成條件 |
| --- | --- | --- |
| 1．共用頁框（UX-00） | 從現有 Sidebar、頁面容器及 per-view query allowlist 著手。以設計稿的字級、間距、狀態、表格和詳情配置建立共用樣式。盤點九個 route 的載入、空、錯誤、局部重試、窄版與舊網址，使用相同的互動元件承接。 | 九個頁面皆可進入且能使用原本功能。桌面與窄版可回到選取項目，舊書籤可還原。 |
| 2．執行主路徑（UX-02～UX-05） | 以 `WorkflowExplorer`、`RunExplorer`、`AgentExplorer`／`ComponentDetails` 及 ChatArea、Chat Sidebar 為接手點。重用現有 API client、Session 合併與 exact Run 查詢。流程圖／階層清單／時間軸共用同一套節點選取及結果對應。調整 Chat、Agent／Team、Runs 的連結及行為狀態。 | 至少從 Agent／Team 或 Chat 走到對應 Run，另從 Workflow Run 走到正確節點再返回原詳情。確認跨類型 Session、結果缺漏和 Run 切換。 |
| 3．其餘工作區（UX-01、UX-06～UX-09） | 檢查 `Overview`、`ToolsExplorer`、`DataExplorer`／`FileSystemExplorer`、`ObservabilityExplorer`、`EvaluationPanel`／`ExperimentComparePanel`、`SystemExplorer`。沿用各來源的查詢與 Retry。完成 Traces、Metrics、兩種評測、四個 Data 子頁及 System 各管理區的同版式調整，補齊跨頁入口。 | 有資料時可選取及追查。缺資料、權限與局部故障仍可操作其他區。確認所有既有入口、分頁與篩選有對應。 |
| 4．整合與交付 | 先用隔離 fixture 檢查難以取得的情境，再用既有紀錄做授權唯讀回歸。由與原部署對應的 fork pinned base 產生 `pocs/agno/agent-ui.patch`，檢查可乾淨套用、Next build、lint、TypeScript 與 static generation。更新各切片完成狀態，記錄可重查的驗收環境。 | 九個工作區與適用子頁全部過[驗收矩陣](agent-ui-verification-evidence.md#agent-ui-ux-改版驗收計畫)。有待真實樣本的項目明列 fixture 驗收範圍與剩餘缺口。 |

接手時以 [Dockerfile.ui](../Dockerfile.ui) 中的 pinned commit、repo 的 UI patch 及對應部署紀錄確認起始版本。工作用 checkout 若和 patch／部署紀錄不同步，先把基線對齊再改。路由、欄位與版本限制以[改版資料契約](agentos-api-contract.md#agent-ui-ux-改版資料契約)為準。CSS、版面和讀取呈現可以逐切片合併，對外可驗收的版本以完整頁框與九個工作區的回歸為門檻。

## 2026-12-08 Durable Queue and FileSystem production checkpoint

- Added a read-only Durable Queue panel to System. It loads `/queue/stats` and paginated `/queue/jobs` independently, with separate loading, error, and Retry states. Corrected the management status probe from the invalid `/queue` route to `/queue/stats`.
- Added an allowlisted job summary projection for ID, job/component type and ID, status, attempt counts, and timestamps. Queue payload, error, user/session identifiers, idempotency data, and lock fields are not rendered. No AgentOS API schema or write operation changed.
- Regenerated `pocs/agno/agent-ui.patch` from the nested `agent-ui-delivery` checkout. Docker production build applied the patch and completed Next.js compilation, lint/TypeScript validation, and static generation. Running Agent UI image: `sha256:470f78957923a72bc18c152857bae385e5cb565eb0e31d04d803f4e8ad3edf7b`.
- Authenticated browser verification on the current image showed Queue stats with one `completed` job and page 1／1 containing one completed Agent run. Queue stats and job list both returned HTTP 200. System's six management status probes and Langfuse／Gateway／Backstage health checks returned HTTP 200. AgentOS deployment showed health OK／Agno 3.2.1 and 26 Agents／3 Teams／2 Workflows. The integration probes verify health only; they do not verify Langfuse trace correlation or Backstage catalog contents.
- Added a read-only FileSystem explorer to Data with explicit Agent or namespace scope, entry/file listings, search, pagination, and content preview only after the user opens a listed file. Response fields are allowlisted; user IDs and Agent ID arrays are not rendered, and file content remains in page memory. API inspection showed `sort_by=path` is invalid (422); the UI now uses supported `type` and `updated_at` sort keys. The build above includes this fix.
- Authenticated read-only GETs for FileSystem entries, files, search, and content using valid scoped parameters all returned the expected 404, `This agent does not have a filesystem`, for Testing Agent `factory-09`. In the browser, selecting that Agent and choosing Browse entries showed the dedicated unconfigured-scope message. No positive FileSystem fixture exists, so real file results, search matches, and content preview remain unverified.
- Captured and visually inspected the current System／Queue and Data／File System browser screens. The browser rejected the attempted `data:`-URL screenshot export under its URL security policy, so no image file was added. The README still needs the current screenshot once a supported export path is available.
- Verification was GET-only. No job, approval, schedule, model run, or other record was created or modified. No job payload/error or user/session identifiers were saved. Multiple Queue pages and mixed statuses remain unverified because the live list currently contains one completed record.

## 2026-12-07 F04 production Team detail sweep

- In the ChatGPT in-app browser, opened all three registered Team details: Governance, Knowledge, and Observability. Each page loaded its Factory instructions, AgentOS runtime model/delegate tool, member list, and Factory Workflow references.
- Governance displayed two members and its Continuous Improvement reference; Knowledge displayed four members and Software Delivery; Observability displayed four members and Continuous Improvement. Runtime member IDs matched the listed Factory members on each page.
- All three Teams use the `coordinate` mode in this deployment. The catalog contains no alternate mode fixture, so this confirms available mode rendering and does not compare unregistered modes.
- Member-to-Agent navigation/return was already browser-verified for Knowledge and Observability, and the Observability Team's persisted run already verified actual member delegation. No model calls or state changes were made during this read-only sweep.

## 2026-12-07 F13 model-backed Testing A/B and trace detail fix

- Fixed experiment detail lookup for Langfuse v3.227.1. The prior `client.api.observations.get_many(..., parse_io_as_json=True)` call targets an unsupported v2 observations route and was swallowed as an empty result. Details now use the supported `client.api.trace.get(trace_id=...).observations` response to match the dataset item's observation and return actual output plus Agno run/session identifiers.
- Restarted only the bind-mounted AgentOS service; health and authenticated list/detail GETs returned HTTP 200. The list now reports 2 datasets／4 runs (2 deterministic review-gate and 2 model-backed Testing runs), without truncation.
- The approved model-backed benchmark used only the two `development` items in `agno-factory-testing`: A and B each completed both cases using the configured `MiniMax-M3.1-Flash` model. Each side returned 2 actual outputs, 2 `finding_correct` scores (both 1.0), 2 Langfuse trace links, and 2 AgentOS run/session links. No holdout item was seeded or used.
- The ChatGPT in-app browser displayed both matched cases, 0 one-sided items, paired means／delta, completion status, actual output disclosures, and trace／AgentOS run links. The native AgentOS Evals endpoint remains a separately rendered successful empty state.
- This verifies comparator data mapping and run-to-trace association for the model-backed Agent target. Two cases and one run per variant are not sufficient for an adoption decision; additional repetitions/cases remain open. No prompt, model output, token, or record identifiers were retained in this log.

## 2026-12-07 F13 deterministic A/B and provenance acceptance

- The local `agno-factory-review-gate` dataset has two A/B runs, each with two cases. Authenticated AgentOS list/detail GETs returned HTTP 200; the details contain 4 cases, 8 score records and 4 Langfuse trace links in total. The ChatGPT in-app browser displayed 2 matched cases, 0 one-sided cases, paired score means and B−A deltas, case inputs/expected/actual outputs, comments, and trace links.
- This target calls `pending_approval()` directly. It did not call the configured model or create an AgentOS run, so these traces have no Agno run IDs and do not verify Testing skill quality. The dataset is a deterministic integration acceptance fixture, not a model-quality result.
- The latest deployed UI image is `sha256:eace7623811bd9d1287693f7714a483b42106cf8435432e70e51cc8b2a75d7c6`. Browser acceptance confirmed the masked token, `Configured model` label, nested metadata count summaries, and expandable runtime versions／model parameters／scenario revision／Langfuse image IDs. No token or screenshot was saved.
- Fixed the runner's container revision hash to read `/app/requirements.lock` (the image does not contain `/app/requirements.txt`); both deterministic variants then completed and became re-queryable.
- The comparator and model-backed AgentOS run／trace links are verified. Broader repetitions and an evidence-based adoption decision remain open.

## 2026-12-07 F13 read-only Langfuse A/B comparison delivery

- Added AgentOS read-only `GET /factory/experiments/runs` and `GET /factory/experiments/runs/{dataset_name}/{run_name}`. Both inherit AgentOS Bearer middleware, expose only runs whose whitelisted metadata has `poc=agno`, and return run/item inputs, expected/actual outputs, scores/comments, provenance, trace links and available Agno run/session identifiers. No dataset is created and no evaluation or model run is started.
- Added the Langfuse dataset A/B panel to Observability → Evaluations. It groups runs by dataset/target/dimension/split/agent, pairs items by dataset item ID, retains one-sided cases, warns on provenance differences, shows numeric paired averages/delta and categorical distributions, and stores run selections in `experiment_a` / `experiment_b` URL query keys.
- Regenerated `pocs/agno/agent-ui.patch` from the pinned upstream base. `git diff --check` and reverse apply-check passed. Docker production build completed Next compile, lint, TypeScript validation and static generation. Image `sha256:172ae5bdf73e272a6f6b3c2a77d89da41205edba05366c3313c5e90dce094bf2` is running; UI HTTP health returned 200. AgentOS was restarted to register the two routes.
- Authorized `GET /factory/experiments/runs` returned HTTP 200 with `dataset_count=0`, `returned_count=0`, `truncated=false`; no Authorization returned 401. The same-origin Agent UI proxy returned HTTP 200 with the same aggregate metadata. OpenAPI is 3.1.0 with 117 paths／149 operations／196 schemas; the two routes have no operation-level `security` field, but live middleware enforces Bearer auth.
- Langfuse server is 3.227.1. Its public datasets endpoint returned 0 datasets (read-only query); the v4 `/experiments` API returned 404 because that API is only available in v4 write mode. Current traces count was 17,373. No seed, model call or evaluation write was performed.
- After the user entered the token in the ChatGPT in-app browser, the masked token field remained visible and native Evals showed its successful empty state. The Langfuse panel displayed `No Agno POC dataset runs were returned by Langfuse` with 0 datasets／0 matching runs; pressing Refresh returned the same state. This verifies authorized browser empty-state rendering only. The earlier automatic-review rejection concerned staging the token in a temporary public UI file; no such file was created. No screenshot or token was saved. F13 remains open until a real, re-queryable dataset run enables paired output/score/trace verification.

## 2026-12-07 Workflow saved-result nested step mapping 修正與部署

- [x] 修正 Workflow Graph 只比對 `step_results` 根層、因而漏掉 AgentOS nested result 狀態的缺口。`WorkflowExplorer` 現遞迴展開 `steps` children，節點 matcher、selected-node inspector 與統計共用完整結果；`WorkflowStepResult` 型別加入 `steps?: WorkflowStepResult[]`。仍沿用唯一 step-name 對應與 ambiguous 防護，不以名稱重複的結果猜測節點。
- [x] 從 pinned upstream base 重產 `pocs/agno/agent-ui.patch`；patch check／reverse check 及 `git diff --check` 通過。Docker production build 通過 Next compile、lint／TypeScript、static generation；image `sha256:a532dea3e52f61c4faee946dc4abe198ebc264ecb76c3eeb54687022ad95661a` 已部署，只替換 `factory-agent-ui`。Compose health 為 Healthy，容器內 Node health probe HTTP 200。
- [x] ChatGPT in-app browser 重載既有 Software Delivery Workflow 深連結，saved run 回應顯示 3 results／2 root results；Graph summary 由 2/22 改為 3/22 mapped，3 completed、0 errors／paused／ambiguous、19 no matching result。這確認一筆實際 saved run 的巢狀 child 可映射；No matching result 仍可能是未走分支或 definition revision 差異，不能解讀為失敗。
- [x] 唯讀 AgentOS census 只記 aggregate：62 sessions；24 個 Workflow-related sessions；39 組 run/detail 查詢均 HTTP 200；24 個 run 有非空 `step_results`，共 52 個 results，沒有重複 result names；39 runs 狀態合計為 35 COMPLETED／4 CANCELLED。沒有記錄 ID、prompt 或 result body。
- [ ] F05 mapping 完整驗收仍待其他 Workflow／分支樣本、重複 step name 與歷史 definition revision；同時仍受 PAUSED fixture 缺少及其他無資料／未配置服務限制。未建立新 Workflow 或 model run。

## 2026-12-07 接續 checkpoint（Team Stop、背景 Resume 與附件 Session 還原已驗）

- [x] 依使用者指示透過 Docker CLI 啟動預設 Compose，`up -d --wait --no-build` 完成；既有 fixture/dev orphan containers 保留。AgentOS health、UI health proxy 與同源 proxy 恢復 HTTP 200。
- [x] `.env` 的 `OS_SECURITY_KEY` 已輸入 ChatGPT in-app browser 內 Agent UI 的遮罩欄位並儲存於該 tab 的 `sessionStorage`；未寫入文件或 terminal。Overview 首次載入在 AgentOS ready 前遇到 502，刷新後 health／version 正常，System Explorer 顯示 26 Agents、3 Teams、2 Workflows、69 Registry entries。Management read routes 與整合 health probes HTTP 200；Approvals／Schedules 0 records、Queue empty。
- [x] Team Stop live pass：Observability Team run 在 stream 中按 Stop，Chat 顯示 `Run cancelled`；Runs deep link 顯示 saved parent `CANCELLED`（2 messages／4 events）。Reload 精確深連結後仍保留 CANCELLED detail。IDs、prompt、model output 未保存。
- [x] Background Agent resume live pass：勾選 `Allow reconnect after a connection drop` 後開始 Agent run；收到 run/session URL 即 reload，UI 還原 saved user message 並提供 `Resume stream`；按下後重新接回 SSE，回覆完成。Runs saved detail 為 `COMPLETED`、7 messages、2 tool calls、13 events。回覆期間顯示的 2 tool calls 是本機唯讀工具；沒有檔案或外部服務操作。IDs、prompt、output 未保存。
- [x] Attachment live pass：以 87-byte synthetic `.txt` 透過 ChatGPT in-app browser 的 Agent composer 上傳。使用者訊息、Run input 均顯示 `text/plain` 檔名；離開後從 AgentOS Sessions 重新選取同一 Session，附件 metadata chip 完整還原。AgentOS 回覆確認收件，但同時呼叫兩個本機唯讀工具，並指出工作目錄沒有該 synthetic work item；故只驗 multipart 接受與 UI saved-session metadata restoration，不宣稱模型讀取附件 bytes。測試檔已刪除。未保存 run/session IDs、prompt、output、token 或附件內容。
- [x] Attachment rendering completion：patch 將 `input_media.files[].content` 保留至 4 MiB，saved message 以 data URL 產生下載連結。重新載入 saved Agent Session 後，browser DOM 確認 `text/plain` 檔名與下載連結存在。AgentOS media GET 回 503（此部署未設定 media storage），未驗 rich-media playback 或模型解析 bytes。
- [x] Production image `sha256:54b9689588f348ab1cc97a4d6091aba091fb61b37cfbff4bd994a54ee949f56a` build／deploy 完成，Docker production compile、lint／TypeScript、static generation 通過；容器 running、UI health endpoint HTTP 200。現行桌面側欄 9 個目的地已在 ChatGPT in-app browser 核對。
- [ ] 現行導覽截圖有從 browser 擷取並檢視，但安全政策拒絕透過 `data:` URL 匯出到工作區；未用替代路徑繞過。README 保留九個現行目的地清單且標示後續圖片為歷史圖，待支援的截圖匯出方式再補圖。Mobile polish 延後統一做。
- [x] GET-only PAUSED census：透過 AgentOS 容器中的既有 `.env` key 查詢三類 Sessions 與 Runs，只輸出狀態計數。Agent 13 sessions／19 runs、Team 17／31、Workflow 32／74（Workflow 也查 Team-typed sessions）；合計 Agent 1 CANCELLED／18 COMPLETED、Team 6／25、Workflow 6／68。未發現 PAUSED／PENDING／RUNNING run，沒有輸出或保留 IDs、prompts 或 bodies。因沒有可續行 fixture，本 checkpoint 不假稱 Continue 已驗。
- [ ] 續接待辦：取得可用 PAUSED fixture 後驗 Agent／Team／Workflow Continue 與 Workflow background resume；附件 bytes 被模型實際解析及 image／video／audio 播放；正向 Approval／Schedule、Knowledge／Memory／Learning／Trace／Eval 資料；完整 GET query／DB／pagination 邊界、真實 TCP abort／request-log 隔離、鍵盤／125% zoom。新桌面 screenshot file export 無 Browser 支援寫檔 API；README 先以現行 9 個桌面目的地和明確的歷史截圖註記避免誤讀。Mobile polish 延後。

## 收尾 checkpoint（2026-12-06；等待 ChatGPT browser 授權後續驗）

- [x] 已部署的 `factory-agent-ui` image 為 `sha256:f1da34ea4ca9a21d6e337c3f862fdb059cda61902ea6d548a8c83ad17d63ed70`，Docker inspect 確認容器 `running`。`factory-agentos` 使用 `cletus/agno-agentos:3.2.1`，容器亦為 `running`（image ID `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`）。本次只讀狀態檢查已確認兩個容器，不重啟或替換服務。
- [x] AgentOS 已以既有 PostgresDb 與 durable Queue 啟用 Approvals、Schedules、Components、Service Accounts 及 `/queue/stats`。管理清單目前是成功空集合；沒有建立／解析 approval、建立或觸發 schedule、重排 queue job 或啟動模型 run。UI 的分頁安全摘要、按需 schedule history 與 Queue aggregate counts 已包含在 production build 並部署。
- [x] API 契約及 OpenAPI inventory 已更新至 live 3.2.1 的 115 paths／147 operations／196 schemas；capability plan、README、實作紀錄與驗收證據均有 2026-12-06 最新狀態。
- [x] ChatGPT in-app browser 已停在 `http://localhost:3000/` 的 Agent UI。畫面可讀到 AgentOS health `OK`／Agno `3.2.1`；Factory revision、Sessions、Pending work sources 與 Registered components 顯示 401，AUTH TOKEN 欄位尚未授權。瀏覽器 URL policy 明確拒絕 `file://`，因此無法由瀏覽器讀取 `.env`；已呼叫 browser authentication takeover，接續需由使用者在該 UI 欄位手動貼上 `pocs/agno/.env` 的 `OS_SECURITY_KEY` 並按 Save。憑證沒有寫入終端或文件。
- [ ] 授權後先用 ChatGPT browser 重查 System Explorer 的 Approvals／Schedules／Components／Service Accounts／Queue；之後依能力計畫重驗 Team Stop 的取消畫面與 saved Run。最新取消 SSE 修正尚未做 Team live pass。不得將目前空集合當作正向資料驗收。
- [ ] 其餘待辦依[能力計畫](agent-ui-capability-plan.md)追蹤：PAUSED Continue 與背景中斷／Resume；正向 Approval／Schedule／Queue fixture；Knowledge instance／內容；Memory／Learning／Trace／Eval 非空資料；完整 runtime GET/query／DB／pagination sampling；真實 TCP abort／request-log 隔離；125% zoom／跨頁鍵盤驗收及新版截圖匯出。Mobile polish 依使用者指示延後。

## 接續點（2026-12-06；取消 SSE 錯誤呈現修正已部署）

- [x] `useAIStreamHandler` 的 create／continue／resume 對 `RunCancelled` 與 `TeamRunCancelled` 分流：清除暫停／可恢復狀態與 event cursor，不走一般 `RunError` 的 message error 更新路徑。最新 image `sha256:b7783f3b7ff9ee036f5839984502089771a6c24eb65ed58d9063207886859ede` 已由 Docker inspect 確認為目前 `factory-agent-ui` 執行 image，容器狀態 `running`。
- [x] 瀏覽器授權狀態已核對：目前 ChatGPT in-app browser 的 token 尚未輸入，授權 `/config` 回 401；先前 image 上 Team cancel 的資料庫 parent 狀態曾保存為 `CANCELLED`，但畫面顯示一般 stream error。不得把最新修正記成 Team Stop live pass。
- [x] 以 AgentOS 容器中既有 OS_SECURITY_KEY 作唯讀狀態抽查，僅列 status／集合計數：`/config`、Agents、Teams、Workflows、Sessions、Memories、Learnings、Eval runs、Traces、Registry 回 200；Memories、Learnings、Eval runs、Traces 的 `data` 都是空陣列。Knowledge config 無 `db_id` 回 503、指定唯一 session DB 回 404。Approvals、Schedules、Components、Queue、Service Accounts 回 503。容器內 UI `/` 與 `/api/agentos/health` 都回 200。Token 與 API 記錄內容未輸出。
- [ ] 待 ChatGPT in-app browser 輸入 `.env` 的 UI token 後，重做一次 Team Stop：確認 stream 以取消完成狀態結束、沒有通用 `Oops!` 錯誤呈現，並由精確 Run deep link／reload 確認 saved parent 為 `CANCELLED`。Token 不得寫入文件或終端輸出。其餘 paused Continue、background stream reconnect/reload catch-up、附件上傳與 saved media 仍依能力計畫追蹤。

## 接續點（2026-12-06；管理 API 與唯讀列表已啟用並部署）

- [x] AgentOS 原本將管理功能回 503 的原因是 `AgentOS(...)` 沒有傳入已使用的 PostgresDb。現在 `pocs/agno/app.py` 設定 `db=db`、`queue=QueueConfig(durable=True)`；queue 使用 AgentOS DB，scheduler 背景執行仍關閉。AgentOS 容器已重啟，Health HTTP 200。
- [x] Authenticated read-only routes `/approvals`、`/schedules`、`/components`、`/service-accounts`、`/queue/stats` 均由 503 轉為 200；四個 paginated lists 的 `data` 現為 0 筆，Queue stats 為空 counts。`/queue` root 路徑回 404，實際 API 是 `/queue/stats`。
- [x] Agent UI System Explorer 新增 Approvals／Schedules 列表、分頁與狀態、建立／解析時間等安全摘要；敏感的 approval context／requirements／tool args、schedule payload、schedule run input／output 不投影進畫面。Schedule history 依使用者點選才讀取最近 10 筆，能建立有 run/session/component 資料時的 Runs 深連結。Queue 面板顯示 aggregate counts，不讀取 queue run body。原 Queue status probe 改為 `/queue/stats`。
- [x] Docker production build 通過 Next compile、lint／TypeScript、static generation；image `sha256:f1da34ea4ca9a21d6e337c3f862fdb059cda61902ea6d548a8c83ad17d63ed70` 已部署。容器內首頁及 `/api/agentos/health` 回 200；透過新版同源 UI proxy 的 `/config`、`/approvals`、`/schedules`、`/components`、`/service-accounts`、`/queue/stats` 回 200。
- [ ] ChatGPT in-app browser 尚未輸入目前 tab 的 Token，授權 `/config` 仍回 401；最新 System 頁及空列表畫面待 browser 覆驗。沒有送出 approval resolution、schedule create／trigger／enable／disable、queue requeue 或 model run。
- [ ] F14／F15 正向資料欄位及 schedule history 仍缺真實 fixture；管理清單目前 0 筆。Knowledge 未配置 `contents_db`：無 DB 指定回 503，唯一 session DB 指定後回 404，需有實際 Knowledge instance 與內容來源才能完成。

## 新增接續點（2026-12-06；Agent Chat Stop 已 live 驗收並部署）

- [x] **修正 Agent／Team root run identity。** `useAIStreamHandler` 的 create、continue、resume handlers 現在只從 mode 對應的 `RunStarted`／`TeamRunStarted` 取得 root run ID；已有 root ID 後只接受相同 ID，不讓巢狀 Team member／Agent events 覆寫 cancel target。先前 Agent Stop 的一次嘗試在舊 image 回 `Failed to fetch` 並讓 run 完成，沒有算作成功；此後的驗收在新 image 成功。
- [x] **Agent Stop browser acceptance。** ChatGPT in-app browser 以有效同分頁 Token 建立一筆短 Agent Chat run，在生成期間按 Stop。Chat stream 停止，UI 顯示 `Run cancelled` 並提供精確 View run link；從該 link 進入 Runs，saved run detail 顯示 `CANCELLED`。重載同一 Runs 深連結後，Session、Run、DB filter 與 `CANCELLED` detail 都還原。沒有保留 run/session ID、提示或模型輸出。
- [x] **Build／部署。** `agent-ui.patch` 重新從鎖定 fork base `817a009b3d7e407b17b48872f5bbf1c5055b5955` 產生。Docker production build 的 patch apply、Next compile、lint／TypeScript 與 static generation 全部通過。image `sha256:81ea3eab17584f99941e036b91c0f047342c9ab66cbfce530f1b107725bbefc4` 已以 `up -d --no-deps agent-ui` 部署；container 為 running，`/api/agentos/health` 回 HTTP 200。
- [ ] **仍待 live 驗收。** Team Stop、Agent／Team／Workflow paused Continue、Chat background disconnect 後 UI Resume/reload catch-up、實際附件上傳與帶 media 的 saved Session 還原尚未驗。先前直接 AgentOS background resume probe 只證明 API resume，不替代 UI 驗收。

## 新增接續點（2026-12-06；Chat DB deep link、Agent/Team stream 驗收已部署）

- [x] **Chat `db_id` deep link 修正。** AgentOS 的 `/agents` list 對有配置 DB 的 Agent 回傳 `db_id`，但 Chat view 的全域 canonical query allowlist 未包含 `db_id`，故初始化／元件選取設定的 DB filter 會被立即清除，Session list 顯示「Select a session database」。Chat allowlist 已加入 `db_id`，切換 Agent／Team 時同步所選 entity 的 `db_id`，清除選取時移除 filter。
- [x] **Agent Chat 實際對話及 saved history reload。** ChatGPT browser 透過同分頁 `.env` Token 送出一筆無外部工具指示的短訊息；UI 收到 Agent 完整回覆，Run ID link 出現。修正後 Chat URL 保留 Agent 的 DB ID，Sessions list 載入歷史；選取該 session 並重新整理後，user 與 assistant 兩則 saved message 正確還原。Token 未輸出或寫入紀錄。
- [x] **Team delegation 實際驗收。** ChatGPT browser 對 Observability Team 要求 member 級簡短職責摘要並明確禁止外部服務／檔案／業務寫入。串流觸發 4 次 `DELEGATE_TASK_TO_MEMBER`，Team 回覆完成；精確 session 的 Team Runs 清單顯示 5 runs，選取本次 parent 後 detail 顯示 COMPLETED、8 messages、4 tool calls、35 events。Chat→Runs 深連結保留 Team type、component、session、run 與 DB filter；沒有記錄 ID、使用者提示或 output。
- [x] **Build／部署。** `agent-ui.patch` 對鎖定 fork base `817a009b3d7e407b17b48872f5bbf1c5055b5955` 乾淨套用；Docker production build 的 Next compile、lint／TypeScript、static generation 通過。Image `sha256:de29c3ace4b5657301dee94891dd9bce65a3b7ec59647bcac24a7d23d37b610c` 已以 `up -d --no-deps agent-ui` 部署，只替換 Agent UI。未新增或執行測試。
- [ ] **該 checkpoint 後續仍開放的項目。** Agent Stop 已由本文件最新接續點 live 驗收。附件與多媒體上傳／還原、Team Stop、Chat paused Continue、背景 stream disconnect 後 UI reconnect/reload catch-up，及 Workflow PAUSED continue 尚待驗收；Workflow create/cancel checkpoint 見下一節。

## 新增接續點（2026-12-06；Workflow UI create/cancel identity 修正已部署）

- [x] **ChatGPT in-app browser 實際 create 與 cancel。** 在 Software Delivery 的 PAY-482 `ready` launcher 檢視完整預覽後，由使用者明確操作 Run once 建立一筆 Workflow；串流進行時按 `Cancel this run`。唯讀 AgentOS API 確認 Workflow parent 已保存在所選的 Team-typed session，狀態為 `CANCELLED`。沒有 approve、publish 或 deploy；不保存 run/session ID、訊息內容或模型輸出。
- [x] **修正並驗證 parent/child event identity。** 首次 live browser stream 暴露巢狀 Agent／Team SSE events 可把 Run ID 與 status 誤套到 Workflow parent，造成深連結 404／狀態未確認。Workflow root identity 現只由 authoritative Workflow API response 或五種精確 Workflow lifecycle event 更新；child events 仍顯示在近期 event 摘要，但不能覆寫 root ID/status/session。取消後重載原始精確 session/run URL，Browser 顯示已保存的 `CANCELLED` parent、58 events 與 Run Details，不再回 404。
- [x] **Build 與部署。** 基於鎖定 fork 的完整 37-file patch 通過 Docker production build（patch apply、Next compile、lint／TypeScript、static generation）。Agent UI image `sha256:0c02584dab7f0794cea05db60ad98592c14049fb9d1497abe87843b0426932b6` 已以 `up -d --no-deps agent-ui` 部署，Docker inspect 顯示 container running；AgentOS 未重啟。未新增或執行測試。
- [ ] **F08 其餘狀態仍待 live 驗收。** 尚未從 UI 親自確認 PAUSED Workflow continue 或 Agent／Team continue、背景中斷後 UI Resume/reconnect 與 tab reload catch-up；目前可用 PAY-482 `ready` browser 操作只覆蓋 create、stream cancel、saved status 與 parent deep-link reload。

## 新增接續點（2026-12-06；Workflow Sessions 合併與 Run ID browser 驗收）

- [x] **根因已由唯讀資料比對確認。** AgentOS `/sessions?type=workflow` 依 `agno_sessions.session_type` 篩選；資料庫有 42 個不同的 Workflow run session IDs，其中 32 筆 session row 標記為 `workflow`、10 筆標記為 `team`，沒有缺少 session row。這解釋 Workflow run 可由該 Session 的 Runs GET 查到，卻不出現在 `type=workflow` Sessions list 的現象。沒有輸出或保存 ID、run data、prompt 或 model output。
- [x] **Runs Explorer 已恢復跨型別 Workflow Sessions。** Workflow 模式同時載入 `workflow`、`agent`、`team` session lists，選出 `workflow_id` 與目前 Workflow 相同的跨型別列，依 session ID 去重、按建立時間排序後套用 UI 分頁，並明確標示 runs 儲存在 Agent／Team session。維持同一 type／DB 的精確 Run deep-link fallback。
- [x] **Live API acceptance。** Software Delivery 的 `GET /sessions?type=workflow&component_id=software-delivery` 回 16 列；Agent／Team 清單中的相關列另有 6 筆 Team sessions，六筆皆有 `workflow_id=software-delivery`，且各自的 `GET /sessions/{id}/runs?type=workflow` 都回傳對應 Workflow run。same-origin UI proxy 授權 GET 驗證合併後 22 個唯一 sessions；未授權 GET 回 HTTP 401。`.env` 的 `OS_SECURITY_KEY` 只在 request header 使用，未列印或寫入紀錄。
- [x] **Production build 與部署。** 固定基底 `817a009b3d7e407b17b48872f5bbf1c5055b5955` 上的 37 檔 `agent-ui.patch` 通過乾淨 worktree apply check。Docker production build 的 patch apply、Next 編譯、lint／TypeScript 和 static generation 均通過；新 image `sha256:feb9173d5f89773f1b65db27ba35e99f95b2da43dda9486d26dbfaead3ba2bdc` 已以 `up -d --no-deps agent-ui` 部署，只替換 Agent UI。Agent UI 與 AgentOS 容器維持 running；既有 orphan containers 未移除。
- [x] **同分頁授權與 Run ID reload 已修正。** AgentOS key 僅寫入 `sessionStorage`；Run detail 查詢等 session／run list 完成後再執行。Docker production build 通過 Next compile、lint／TypeScript 與 static generation；image `sha256:2a7955fab7bf6e5e301d170fbf71ea51b068ae36da94c08b1ffd9fea9f13e3a8` 已只更新 Agent UI。ChatGPT browser 重整後 token 保持遮罩，授權資料與精確 Run detail 自動恢復。
- [x] **ChatGPT browser 已驗 F07 合併 UI。** Software Delivery Runs 顯示 22 筆／5 頁；跨型別列標示 Workflow runs 儲存在 Team session，所選 session 載入 6 筆 Workflow runs。選取 session／run URL 經 browser reload 後，Runs 清單與 Run detail 恢復。
- [x] **Workflow launcher preview 與 UI create/cancel 已驗。** 預覽選取 PAY-482 `ready` 的 work item/scenario 與完整訊息後，本 checkpoint 已由 UI 明確建立一次 run 並在 streaming 時取消；parent 保存為 `CANCELLED`，正確 reload 與 root/child event 修正的詳細證據見最新接續點。
- [ ] **F08 其他 lifecycle 仍待驗。** PAUSED continue、background resume/reconnect 與 reload catch-up 仍需 live acceptance。其他資料／服務／裝置缺口依[能力計畫](agent-ui-capability-plan.md)追蹤。

## 接手續作（2026-12-06；Agent UI 精確 Run 深連結修正已部署）

- [x] Docker CLI 已以 `docker compose -f pocs/agno/docker-compose.yml up -d --wait --no-build` 啟動預設 POC；Compose health wait 完成，未重建 images、未移除既有 fixture/dev orphan containers。AgentOS、Agent UI、Agno DB、Langfuse DB／Redis／ClickHouse／MinIO 等健康狀態可由 `docker compose ... ps --all` 查得。
- [x] **F07 精確 Run 深連結 fallback 已部署。** Runs Explorer 不再要求 session 先出現在 Sessions 清單才載入 run detail；Sessions 查詢完成或失敗後，若 URL 同時指定 session／run 且 session 未列出，就以目前 run type、DB、component scope 與精確 run ID 查詢，並驗證回傳的 run ID、可選 session ID，以及可用的 component ID。頁面只顯示該 Run 詳情並說明 session metadata／其他 runs 尚不可用。`SessionRunRecord.session_id` 為 optional。`docker compose -f pocs/agno/docker-compose.yml build agent-ui` 的 patch apply、Next production compile、lint／TypeScript 與 static generation 通過；image `sha256:2e09fa231c2edfabb4d63e43ce836499222e5033c72c038077095c94fb595c70` 已以 `up -d --no-deps agent-ui` 部署。沒有新增或執行測試。
- [x] **System 管理端點唯讀狀態已核對。** 使用 `.env` Token 經 Agent UI same-origin proxy 只讀 GET：Approvals、Schedules、Components、Queue、Service accounts 各回 HTTP 503；Registry 回 HTTP 200，`limit=100` 為 69 筆。沒有讀取或記錄管理端點的資料內容；畫面尚未以授權 browser 驗收。
- [x] `.env` 的 `OS_SECURITY_KEY` 僅在 AgentOS request Authorization header 使用，未輸出或寫入本紀錄。AgentOS `/health`、授權 `/config` 與 `/factory/work-items` 均 HTTP 200；回傳 26 Agents、3 Teams、2 Workflows，並列出 `PAY-482` 的 `ready`／`fail`／`stale`／`timeout` 情境。
- [x] 首次針對 PAY-482 `ready` 的 `POST /workflows/software-delivery/runs` 回 HTTP 200，收到 9 個 SSE event frames，並保存為 COMPLETED Workflow run。唯讀 run detail 顯示只有 2 個 step results；`Evidence Gate` 收到的 work ID 為 `UNKNOWN`、scenario 為空、recommendation 為 `UNKNOWN`，Workflow 因而走 Needs Evidence or Rework 的短路分支，未到 Agent／Team、候選變更或 candidate tests。這筆 run **不算 F08 成功路徑驗收**；未提交、未發布、未部署，也沒有取消／續行另一筆 run。
- [x] **work-item ID context 已驗證。** 重啟 AgentOS 載入 `native_workflows.py` 修改後再次送出 PAY-482 `ready`；授權 API create 200／9 SSE frames／Saved run COMPLETED。唯讀 run detail 中 Evidence Gate 的 work ID 已是 `PAY-482`，但 `scenario` 仍為 null、recommendation 為 `UNKNOWN`；確認 UI／middleware 欄位 `scenario_id` 尚未映射到 executor 使用的 `scenario` 欄位。run 只有 Evidence Gate／Readiness 2 steps，沒有進入 Agent／Team 或候選測試，因此仍不算 F08 成功路徑。
- [x] **情境欄位映射已部署並由正向 stream 驗證。** `request_data` 合併 AgentOS middleware 已驗證的 `work_id`、`scenario_id`、`fixture_id`、`skill_variant`、`workspace_id`，header context 優先於自由輸入；並將已驗證的 `scenario_id` 映射至 `scenario`，供 Evidence Gate 讀取。AgentOS 重啟載入掛載來源後，下一筆同情境 run 完成 Evidence Gate 並進入 Agent／Team 流程。
- [x] **情境修正後的第一筆 positive stream。** AgentOS 重啟載入 alias 修改後，PAY-482 `ready` 提交 HTTP 200；`WorkflowCompleted` 收到 3,755 SSE frames，含 16 個 StepStarted／StepCompleted、15 個 Agent RunCompleted、1 個 Team RunCompleted、36 個 model request completed 與 39 個 tool call completed，未出現 RunError。證明 Evidence Gate 已通過並進入 Agent／Team 路徑。這次腳本從巢狀事件解析 run／session identity 後未找到對應 run；沒有保存 ID，因此無法事後把這次 stream 對到資料庫項目。後續以明確 session ID 重跑 ready 並成功核對 saved parent，詳見下一項。
- [x] **明確 session 的 Workflow 保存路徑已驗。** 為避免重跑模型密集的 `ready` 路徑，使用 PAY-482 `stale` 建立一筆短路 run，form 明確帶入唯一 `session_id`。HTTP 200、9 SSE frames、1 個 WorkflowStarted 對應明確 session、WorkflowCompleted 且無 RunError；以該 session `GET /sessions/{id}/runs?type=workflow` 回 HTTP 200，查到 matching run，狀態 COMPLETED、2 個 step results。僅保存 aggregate；不記錄 ID、input 或 output。此只驗證兩步驟短路 run 的保存，不能代替 16-step ready run。
- [x] **明確 session 的 ready 路徑、候選測試與審查 gate。** 再以 PAY-482 `ready` 和唯一 `session_id` 送出後，create HTTP 200、3,765 SSE frames、16 個 StepStarted／StepCompleted、15 個 Agent RunCompleted、1 個 Team RunCompleted，WorkflowCompleted 且沒有 RunError。相同 session 的 `GET /sessions/{id}/runs?type=workflow` 回 200 並找到 COMPLETED parent；saved `step_results` 的 2 筆是兩個根節點，Readiness 內含巢狀執行路徑。新候選證據檔記錄 baseline `EXPECTED_FAIL`、candidate `PASS`、exit code 0、1 個變更檔與 2 個候選檔；[候選證據](../swarm-output/workspaces/pay-482/677c3b120e8a4afd94f8ab6178fee356/candidate-evidence.json)在 Git 忽略的本機 artifact 目錄。Workflow gate 回報 `UNKNOWN：等待人工審核`；沒有完成真人審核、commit、發布或部署。
- [ ] **仍待確認的 F07／F08 項目。** 以精確 session 查 Runs 可找到上述 ready parent；另以授權唯讀 API 查 Agent／Team／Workflow Sessions 得 8／13／32 筆且 type filter 正常，唯 Workflow list 仍停在 total_count 32、最新時間 03:52:39Z，未列該 parent。近三小時 AgentOS log aggregate 未見 Traceback、DB exception、save failure 或 ERROR。F07 的 direct run lookup 已實作並部署，尚未在授權 UI 中以該深連結驗收。ChatGPT in-app browser 無法連線一次性 localhost token bridge，故 Token 未輸入 UI；當前 browser 只能驗收不需 Token 的 health/runtime 與外部 health，以及記錄授權 API 為 401。F08 launcher、run-ID reload、停止／暫停／續行畫面仍待授權 browser 驗收。Token 未輸出或寫入文件，臨時 bridge 已關閉並刪除。

## 最新接手點（2026-12-05；Agent／Team background Chat image `5b059fe0…`）

### 2026-12-05 Agent／Team background run controls

- [x] **API 契約。** Live AgentOS 3.2.1 OpenAPI 確認 Agent 與 Team create-run multipart schema 均含 `background`（預設 `false`），Continue form schema 亦含此欄位；路由原始碼確認需在選取的元件配置資料庫。Streaming background run 使用相同 `/resume` 路由與 SSE event cursor。
- [x] **Chat 操作。** Composer 新增明確 opt-in；新 run 與 paused-run Continue 都傳送 checkbox 值，預設不使用背景模式。斷線後沿用現有 URL 的 run／session 和 tab event cursor 重接，頁面載入不會重送 run。Resume 中 checkbox disabled，避免把重接誤當作建立另一筆背景 run。
- [x] **建置／部署／唯讀檢查。** Docker Compose 僅 build／replace Agent UI；Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:5b059fe09a91f824f7ab5ffaaa3e0060f50125afe069cd8df7571e6687a700d1` 已部署；`/`、唯讀 `/api/agentos/health` 回 200，無 Token 的 `/api/agentos/config` 回 401。使用使用者授權從 `.env` 讀取的 OS key，same-origin 唯讀 `GET /api/agentos/agents` 回 200／26 筆；Token 未輸出或保存。
- [x] **AgentOS live stream 驗收。** 以資料庫已配置的 `sdlc-ticket-agent` 送一筆短背景 run；HTTP 200 的 SSE `RunStarted` 回傳 run／session／event index 後關閉原連線，再對同一 run 呼叫 `/resume`。Resume 回 HTTP 200、收到 232 個 event frames 並以 `RunCompleted` 結束；唯讀 Session runs GET 確認保存 run 為 COMPLETED。只建立一筆本機 Agent Session／run；沒有保存 ID、prompt 或 model output。
- [ ] **仍待 UI／延續驗收。** Live probe 是直接 AgentOS API request，尚未透過 Chat checkbox 操作；Team background stream、paused-run background Continue、UI Stop/cancel 與 browser reload/catch-up 畫面仍待驗。沒有送 Continue 或 cancel POST。

## 前次接手點（2026-12-05；reload-safe Chat Resume image `50b5df54…`）

### 2026-12-05 Resume after Chat tab reload

- [x] **Context reconstruction。** URL 的 `run_id`／`session`／Agent 或 Team query 加上目前 endpoint，重新組出同 tab interrupted-run context；復原前必須在已載入的 Session 中找到最後一組 user／agent messages，且兩者 `run_id` 都吻合。Session loader 現在把 saved run ID 放回每個 message；舊 run 的 cursor 不會使目前其他 run 顯示 Resume。
- [x] **不自動續接。** Event cursor 仍存在 tab `sessionStorage`。只有 cursor、URL scope 與已載入 message pair 全部相符時才顯示 Resume stream，仍須使用者明確按下才呼叫既有 AgentOS resume endpoint；未送 resume/run POST。
- [x] **建置／部署。** Docker patch apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:50b5df5483d41be65d6b08bcad60714c48aef8d83bfc2cde725f0933fe5fe1b3` 已部署；`/` 與唯讀 `/api/agentos/health` 均 HTTP 200。
- [ ] **仍待驗收。** 沒有造成真實中斷或保留游標的 Agent／Team tab；reload 後 Resume 按鈕與實際 catch-up event 順序待 browser/live SSE 驗證。若目前 URL 指向的不是 Session 最後一筆 run，UI 會隱藏 Resume。

## 前次接手點（2026-12-05；saved Chat multimedia production image `1edacdba…`）

### 2026-12-05 Saved Chat user attachments and media

- [x] **已保存對話還原。** Session loader 讀取每筆 AgentOS run 的 `input_media` 中 `images`／`videos`／`audios`／`files`，在 user message 保留附件類型與 API 已提供的名稱、MIME、大小及 URL。只對直接 URL 使用既有播放器；沒有 URL 的附件顯示 metadata chip。
- [x] **新提交訊息。** 使用者明確送出的 multipart FormData 檔案將其 filename、MIME type 與 size 保留在目前 Chat user message。選檔本身不會送 request；本次沒有送出 run／attachment POST。
- [x] **API／建置／部署。** 3.2.1 source 的 `RunSchema.input_media` 是 optional media mapping，extractor 分類為 `images`、`videos`、`audios`、`files`；AgentOS API 契約沒有變更。Docker patch apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:1edacdbaa9b16deb4b0030f2ce79fb2cee49d92d4a997aee69138ccb4e97b3cf` 已部署；`/` 與唯讀 `/api/agentos/health` 均 HTTP 200。
- [ ] **仍待驗收。** 沒有帶 media 的既有 Session fixture 或 browser auth session，故真實 `input_media` JSON serialization、附件連結可讀性及 image／video／audio 播放尚待確認。無 URL 的 bytes／media reference 不會被猜測成可播放資源。

## 前次接手點（2026-12-05；Chat delta-stream append production image `155a930f…`）

### 2026-12-05 AgentOS RunContent delta handling

- [x] **按 delta 顯示。** AgentOS 3.2.1 `RunContentEvent` 的 `content` 是每個輸出增量。Chat normal、Continue、Resume handlers 現在逐段原樣追加；移除依前一段內容做 prefix／substring 去重的邏輯，避免相鄰輸出重複字串時遺失文字。`RunCompleted` 仍採用事件中的完整最終輸出。
- [x] **來源／建置／部署。** 已唯讀查看 Docker 內 Agno 3.2.1 `agno/run/agent.py` 的 `RunContentEvent` 定義，以及 `agno/os/utils.py` 的 indexed SSE formatter。Docker patch apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:155a930fe7ff61529de5d702dc235ce51cfa3304da71eaa81d0c47e62c85f280` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均 HTTP 200。
- [ ] **仍待驗收。** 沒有啟動 run 或注入可控制的 repeated-delta fixture，故逐字重複 delta 與 Continue／Resume 追加順序仍待 live SSE 驗證。

## 前次接手點（2026-12-05；Agent／Team stream resume production image `652cf216…`）

### 2026-12-05 Agent／Team interrupted-stream Resume

- [x] **事件游標。** 每個 Agent／Team SSE chunk 若含 `event_index`，將 0-based index 存入 tab `sessionStorage`，key 依 endpoint、mode、component、session、run 區隔；沒有輸出 Token 或 run payload。完成／錯誤／取消後清除 cursor。
- [x] **明確重接。** 僅在 stream error、已有 run/session ID 和可讀 cursor 時保留 Resume stream action；按下後以 urlencoded `last_event_index`／`session_id` 呼叫同一 Agent／Team run 的 resume endpoint。回補事件會追加至既有部分回答，並可再次 Stop；4xx 不會無限顯示 Retry。
- [x] **建置／部署。** Docker patch apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:652cf21656475aefa05ebff55bbd5c63366ff93e36d78304020e148ab9f598f9` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均 HTTP 200。沒有送出 run 或 resume POST。
- [ ] **仍待驗收。** 沒有使用可控中斷 Agent／Team SSE stream，故 cursor event shape、resume catch-up、partial content 去重及 4xx UI 均未 live 驗證。Recovery context 僅存在目前 tab 的 React store，不在 refresh 後重建。

## 前次接手點（2026-12-05；Agent／Team paused-run continue production image `6a02574f…`）

### 2026-12-05 Agent／Team paused-run Continue

- [x] **Paused-run context。** 收到 AgentOS `RunPaused` 時保留 exact endpoint、mode、component ID、run ID 與 session ID；Chat 顯示 paused notice。Continue 只有在目前 URL／選取 context 與全部欄位相同時才顯示，避免切換 Agent、Team、session、run 或 endpoint 後續錯 run。
- [x] **明確續行。** 使用者按 Continue 後，可將 composer 文字當作 API `input`；Agent／Team endpoint 以 urlencoded `input`、`session_id`、`stream=true`、`background=false` 回傳 SSE，續行中仍可走既有 Stop/cancel。沒有自動 continue；未送出 continue POST。
- [x] **OpenAPI／build／deploy。** Live OpenAPI GET 確認四個 Agent／Team continue／resume 路由；Continue request schemas 支援 optional `input` 與 `session_id`，200 可回 SSE，403 可能代表待審核，409 代表 continuation 已排入或正在執行。本次只實作 Continue，未送 POST。Docker patch apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:6a02574fb7b22617ff4e3410cf435aa03f1532ee229c6bae571f0ec6184d0c83` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。
- [ ] **當時仍待驗收。** 該 image checkpoint 沒有 paused Agent／Team run 可供驗證 RunPaused、Continue、Stop 與 403／409 畫面；當時沒有 run／POST。Agent／Team background control 尚未實作；已於本文件最新 checkpoint 完成，background Agent API stream/resume 另有 live probe，Continue／Team UI 驗收仍待做。

## 前次接手點（2026-12-05；Chat memory activity production image `10312f9e…`）

### 2026-12-05 Agent／Team memory activity from SSE

- [x] **Memory update events。** 將 `UpdatingMemory`、`MemoryUpdateStarted`／`MemoryUpdateCompleted`、`TeamMemoryUpdateStarted`／`TeamMemoryUpdateCompleted` 映射成 Chat 最新 Agent 回覆旁的活動訊息；一般內容到達時停止顯示。Agent／Team run completed、error、cancel、stream error、catch/finally 與 Token reset 都會清除狀態。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:10312f9e82947c27119321b9dd0a49709730ae16ec93261785157ad16eabe4b7` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。沒有執行 run POST。
- [ ] **仍待驗收。** 本次未啟動 Agent／Team run，故 memory event 順序、狀態文字及瀏覽器顯示仍待 live stream 驗證；F02／F08 未完成。

## 前次接手點（2026-12-05；Chat file attachments production image `f8c8c23f…`）

### 2026-12-05 Chat file attachments production image `f8c8c23f…`

- [x] **Agent／Team 附件輸入。** Chat composer 可選多個檔案、移除單一附件並查看檔名。提交時保留 multipart `FormData`，以重複 `files` 欄位傳送 bytes；message 內列出附檔名，attachments-only submission 會建立清楚的 review message。送出仍需使用者按 Send／Enter，不會因選檔自動啟動 run。
- [x] **API contract。** Live 3.2.1 OpenAPI 的 Agent／Team run 為 `multipart/form-data`，required `message`、optional `files` array（images/audio/video/documents）和 `files_metadata` string。POC same-origin proxy 原樣保留入站 `content-type` boundary 與 body bytes；UI 只提交必要的 message/files，不臆造 `files_metadata` 物件 keys。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:f8c8c23f96be94f4cd54681eca03747ac2c5357aa031e65667b49088f68095fc` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。未送出 run 或附件 POST。
- [ ] **仍待驗收。** 沒有用實際 image/document/audio/video 對 Agent／Team 發送 run，亦無 browser auth session 可檢查附件選擇畫面；F02／F08 保持未完成。

## 前次接手點（2026-12-05；Sessions request isolation production image `2a3948e5…`）

### 2026-12-05 Sessions／Session detail stale-response isolation production image `2a3948e5…`

- [x] **Latest-request guard。** `getSessions` 和 `getSession` 以各自 request sequence 確認結果仍屬於最新 scope 才更新全域 store；舊 DB／component／session 回應和錯誤被忽略。sessions loading flag 只由最新 list request 清除；空 scope、離開頁面或 query 變更會 invalidation。
- [x] **Live run 的新 Session。** SSE run 建立新 session 時，Session watcher 不會用正在串流的 session GET 覆蓋 live Chat；run 完成後再讀取已保存 Session。SessionItem 共用 parent loader sequence，session load 競態不會由每一列各自的 hook 漏掉。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:2a3948e5731904fd0daf70bad5d16d012b7ceaf33df3b9ac7b9f621934759b55` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。沒有執行 run POST。
- [ ] **仍待驗收。** 尚未用延遲／反序 fixture 驗證 A→B 舊 list/detail response 隔離，或以真實新 Session stream 驗證 watcher 不覆蓋 live messages。

## 前次接手點（2026-12-05；stream error parsing production image `5def4d76…`）

### 2026-12-05 Chat stream HTTP error parsing production image `5def4d76…`

- [x] **非 2xx response。** Chat stream reader 讀取 response text，優先採 JSON `detail`／`message`／`error`，否則採 response body 純文字，並把 HTTP status／status text 一起顯示；錯誤詳情最多 500 字元。包含 proxy／gateway 回傳 HTML 或 plain text 的情況，不再只顯示 JSON parser exception。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:5def4d760c7562bacbc03f68ff68b5df0860a92c0a5428ebfb81f4e4c495bbc0` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。未送出 run POST。
- [ ] **仍待驗收。** 本次沒有 fixture 注入 JSON／純文字 stream 4xx/5xx；訊息組合與實際 error body 顯示仍待受控 stream probe。

## 前次接手點（2026-12-05；partial Chat response production image `2474bd72…`）

### 2026-12-05 interrupted Chat response rendering production image `2474bd72…`

- [x] **保留部分回答。** Agent 訊息收到 streaming error 時，若已有文字、音訊轉錄或多媒體，仍顯示該內容並在下方呈現錯誤原因；沒有部分內容時只顯示錯誤，不留無限 thinking loader。符合 F02 中斷保留已接收內容的呈現要求。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:2474bd72da93090ccf9becb9bededb2eb3c27844b1fa9e6d0b3e124f6d64eddf` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。沒有執行 run POST。
- [ ] **仍待 live 驗收。** 尚未建立可控制中途斷線的 Agent／Team stream，因此錯誤和部分內容同時出現的瀏覽器畫面尚待驗收；F02／F08 仍未完成。

## 前次接手點（2026-12-05；Chat context-transition cancellation production image `f835ff4c…`）

### 2026-12-05 Chat context-transition cancellation production image `f835ff4c…`

- [x] **對話情境切換。** New Chat、切換 Agent／Team mode 或選取 component、開啟另一個 Session 前先停止 active run。成功 cancel 後才清除／替換 Chat state；取消失敗會保留原畫面供重試。未到 run ID 時提供 local abort 和後端仍執行的明確警告。
- [x] **Session 載入與刪除。** 載入另一個 Session 等待 `GET` 成功後才更新 URL、選取和訊息；讀取失敗保留當前對話並提示錯誤。刪除目前 Session 前先取消 run，且 run ID 尚未抵達時不送 delete request。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:f835ff4c87c63a8240c0f6e4c3a95ec00d2ea76a07ccbffec56146130bb0eed5` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。沒有執行 run/cancel/delete POST；fixture／dev orphan containers 保留。
- [ ] **仍待 live 驗收。** 沒有以真實 stream 逐一操作 New Chat、模式／元件切換、Session load/delete；取消失敗與 local fallback 目前只有程式流程與 production build，尚無有效 browser auth session 和可控 run 的視覺驗收。

## 前次接手點（2026-12-05；Token change cancellation production image `a5f97fb7…`）

### 2026-12-05 Auth Token change／clear cancellation production image `a5f97fb7…`

- [x] **憑證更新安全停止。** Auth Token Save／Clear 會先檢查 active run，並共用 Chat／endpoint 的 AgentOS Agent 或 Team cancel request。遠端取消失敗時保留舊 Token、stream 和對話，避免更換憑證造成無法重試；取消成功後才套用新憑證並清除 endpoint-bound 狀態。run ID 尚未抵達時仍採 local abort，並提示後端可能續跑。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:a5f97fb75e488aad0f9b2b4be3edfcef4fde9c07c0fe97320069811419ca0120` 已部署；Agent UI `/` 與唯讀 `/api/agentos/health` 均回 HTTP 200。只替換 Agent UI container，fixture／dev orphan containers 保留。
- [ ] **仍待 live 驗收。** 沒有啟動 run 或送出 cancel POST，故未以真實 Agent／Team run 驗憑證更新時的 cancel response 和 UI state；F02／F08 仍未完成。

## 前次接手點（2026-12-05；Chat cancellation production image `88233cae…`）

### 2026-12-05 Chat Agent／Team run cancel production image `88233cae…`

- [x] **Chat Stop。** Streaming 時顯示 Stop。已收到 run ID 就呼叫精確 Agent／Team `POST /{agents|teams}/{component_id}/runs/{run_id}/cancel`，並附上已知 `session_id`；收到成功 response 後才 abort SSE，所以取消失敗時 stream 仍可繼續。run ID 尚未抵達時提供 local abort 並警告後端可能仍在跑。
- [x] **Endpoint 切換。** 保存不同 AgentOS endpoint 前先使用相同 active run context 取消目前 run；失敗時保留舊 endpoint、stream 和對話，讓使用者重試。Chat 與 Sidebar 共用 transient store 狀態，並未持久化 token 或 active run metadata。
- [x] **建置／部署。** Docker patch check/apply、Next production compile、lint／TypeScript 與 static generation 通過。Image `sha256:88233cae507b9e4371d70be6dece08424d6a8075da55ca4fe3e5d978a0cde3c8` 已部署；等待 Next 啟動後 Agent UI `/` 與 `/api/agentos/health` 都回 HTTP 200。只替換 Agent UI container，fixture／dev orphan containers 保留。
- [ ] **仍待 live 驗收。** 沒有啟動 Agent／Team run，也未送 cancel POST，因此沒有 live cancellation response、cancelled run detail 或 browser auth UI evidence。真實停止仍待明確操作的 run 才能驗；F02／F08 未完成。

## 前次接手點（2026-12-05；Chat run links production image `311764ae…`）

- [x] **Chat run/session navigation。** Chat SSE 收到任一含 `run_id` 的事件時更新 chat URL；有 run、session 與目前 Agent／Team ID 時，訊息區顯示 `View run … in Runs`。深連結包含 `view=runs`、session type、component ID、DB ID、session ID 和 run ID，Runs 會以精確識別條件載入。
- [x] **清除 stale run selection。** 新 Chat、切換 Agent／Team 或載入不同 session 時同步清除 `run_id`。同一 session 的訊息 reload 保留 URL run ID；中斷的 SSE 不清除已識別 run ID 或已收到的訊息內容。
- [x] **建置／部署。** POC patch 的 Docker `git apply --check` 與 Next production compile、lint/type validation、static generation 通過。Image `sha256:311764aeaecd216c850dbc4c04354d7e9c6a5fa7288955654dfb4635635720a4` 已部署；Agent UI `/` 回 HTTP 200。
- [ ] **仍待 live 驗收。** 本次沒有啟動 Agent／Team run，故沒有可觀察的真實 SSE run ID、途中取消後 deep link 或 Runs detail；沒有 browser auth session，尚未視覺檢查 link 呈現。F02 保持未完成。

## 前次接手點（2026-12-05；Work item/scenario selector production image `539c8c2d…`）

- [x] **Work item/scenario selector。** Workflow launcher 透過 `GET /factory/work-items` 讀取本機 fixture 的 ID、title、problem、acceptance criteria 和 scenario summaries；提供 work item/scenario 下拉選擇，並把選取脈絡加入實際 `message`。畫面同步顯示完整送出文字，使用者可在明確按 Run once 前檢視。
- [x] **POC request context validation。** run-create proxy 只轉送 `x-agno-work-id`／`x-agno-scenario-id` 兩個明確白名單 headers。AgentOS middleware 在呼叫 workflow 前驗證 workflow ID、work item 和該 work item 的 scenario；`load_work_item_context` 可將 scenario evidence 獨立於 candidate `fixture_id` 回傳。沒有開放一般 launcher 傳入 skill variant 或 workspace override。
- [x] **唯讀 API／契約。** 2026-12-05 透過 Agent UI proxy 使用本機 OS key：授權 `GET /factory/work-items` 為 200、無 Authorization 為 401；回傳 2 個項目（INVENTORY-101、PAY-482）與 4 個情境（fail、ready、stale、timeout）。OpenAPI 為 95 paths／136 operations／164 schemas，新 route ID 為 `factory_work_items_factory_work_items_get`。Token 沒有輸出。
- [x] **Build／部署。** `agent-ui.patch` 已更新，Docker `git apply --check`、Next production compile、lint/type validation 與 static generation 通過；image `sha256:539c8c2de5cf68f81383876d33b2bd47d4840a75b337acb1e90d71115af77941` 已部署。AgentOS 重啟載入新 middleware/context tool；容器內授權 GET 回 200。
- [ ] **仍待驗收。** 沒有送出 create/cancel/continue/resume POST，也未啟動 workflow、模型或測試工單；backend 的 run-create early rejection 和模型讀取 scenario evidence 尚未 runtime 驗證。沒有 browser auth session，尚無 launcher visual evidence。F08 維持未完成。

## 前次接手點（2026-12-05；Workflow run controls production image `bb72ef5d…`）

- [x] **Workflow run launcher。** Workflow 頁新增明確的 Run once 表單，欄位依 3.2.1 schema 支援 message、stream、可選 foreground/background、session_id、user_id、version 與 JSON factory_input。背景執行需資料庫，預設關閉；stream 預設開啟以取得事件與 run ID。
- [x] **Workflow 控制與重整還原。** 以已回傳的 run/session ID 提供 stream 中 Cancel、PAUSED 時 Continue、連線結果未確認或已保存 run 正在執行時 Resume。run ID 到手即寫入現有 `session_id`／`run_id` query；重整不會自動再送出，會直接載入指定 run。最後收到的 SSE `event_index` 暫存於 per-tab sessionStorage，resume 以 `last_event_index` 從該位置續接；Agno 的 `WorkflowCancelled`／`StepContinued` 會映射為 `CANCELLED`／`RUNNING`。使用者可明確重連或跳至 Graph，跳轉時重新抓取精確 run detail。雙擊由同步 submit lock 防護；HTTP 4xx 視為拒絕，5xx／斷線標示結果未確認且不自動重送。
- [x] **API contract。** POST create／continue／resume 使用 OpenAPI 指定的 `application/x-www-form-urlencoded`，cancel 不帶 body 並以可選 `session_id` query 定位。Factory input 原樣限為 JSON object 字串；continue requirements 必須是 JSON object array。沒有加入 AgentOS 未宣告的 `db_id` 或 idempotency 欄位。
- [x] **表單輸入語意。** 工單／情境放在必填 `message`；AgentOS 將 `factory_input` 定義為動態 workflow construction 的 JSON 參數，表單已分開標示，避免把兩者混為同一個 input contract。
- [x] **建置與部署。** `git apply --check`、Next production compile、lint／TypeScript 與 static generation 通過；image `sha256:bb72ef5de25bee120634d6109c7a8c8f4d63d87f049b4f208681c7ae90ced3b6` 已部署，只替換 Agent UI。啟動後 `/` 與 `/api/agentos/health` 回 HTTP 200；沒有清除 orphan containers。
- [ ] **真實 run 與畫面驗收仍待做。** 本次只唯讀取得 OpenAPI schema，沒有送出 create／cancel／continue／resume POST，也沒有啟動 Workflow、模型或測試工單。新控制面板尚未有已授權工作項目的實際 response/event 和 browser visual evidence；F08 保持未完成。

## 前次接手點（2026-12-05；production image `16741870…`）

- [x] **Workflow Graph saved-run 摘要。** 選取 saved run 後，banner 依目前 Workflow definition 的所有節點彙整唯一映射數、COMPLETED、ERROR、PAUSED、RECORDED、無匹配結果與 AMBIGUOUS，並列出 API 回傳的 saved step-result 總數。未匹配可能是未走到的分支或目前定義中不存在的節點，不代表失敗。只沿用既有 `step_results` 與名稱映射規則，沒有改 AgentOS API 契約。
- [x] **Workflow Graph per-step run details。** 選取節點後 Inspector 顯示唯一匹配的 saved result status；若有回傳則列出 error、executor、step-run ID。Ambiguous／無匹配結果保留說明，不猜測。沒有把完整 step content/input/output 展開，也沒有更動 API。
- [x] **Runs step-outcome summary。** Workflow Runs 詳情的摘要卡由單純 step-result 筆數改為總數加各 outcome 數量（completed／failed／paused／stopped／recorded），可直接對照 run-level status；沒有呼叫寫入 endpoint。
- [x] **建置與部署。** Docker `git apply --check`／apply、Next production compile、lint/typecheck 與 static generation 通過；image `sha256:1674187091e652d4cc2a62f6df0ab7feb2e82b23a2de6f8584649207a29e8512` 已部署，只替換 Agent UI container。等待 Next 啟動完成後 `/` 與 `/api/agentos/health` 均回 HTTP 200；fixture／dev orphan containers 保留。未新增或執行測試。
- [ ] **Partial/error Graph 瀏覽器驗收。** 真實 census 有 top-level COMPLETED 但一個 step `success=false` 的 saved run；本次 in-app browser 沒有 Token，且 loopback 臨時橋接 port 無法由 browser 連線，故沒有宣稱已驗 banner 實際呈現。Token 未寫入文件、URL 或工具輸出；之後可在授權 UI session 驗收。

## 前次接手點（2026-12-05；production image `c67ae828…`）

- [x] **Docker 啟動與 production build。** Docker CLI 執行 `docker compose -f pocs/agno/docker-compose.yml up -d --wait --no-build`，Compose health wait 通過；只 build／替換 `agent-ui`。固定 fork patch 的 `git apply --check`／apply、Next production compile、lint、TypeScript 與 static generation 通過。image 為 `sha256:18d0989b84e6eaa7d4e7a49be1e18bb341971eb12735a7c25f9fc0da43e1de8a`。原有 fixture／dev orphan containers 保留。
- [x] **Saved Workflow run → Graph。** Runs 的 Workflow run 詳情新增 `View workflow path`，以 Workflow ID、`db_id`、`session_id`、`run_id` 開啟 Graph，並以 `GET /sessions/{session_id}/runs/{run_id}?type=workflow&db_id=...` 讀取指定 saved run。既有 Continuous Improvement run 顯示 6 個 step results／6 個 Graph nodes 為 COMPLETED；只對唯一 step name 標記，無法唯一對應者會明示 ambiguous／no match。Run ID、status 及 revision 提示一併顯示。
- [x] **瀏覽器歷史還原。** Browser Back 從 Graph 回到原 Runs URL，重新載入同一 Session／Run 選取及 detail；Forward 回 Graph 深連結。Graph URL reload 保留識別 query。畫面說明 AgentOS 沒回傳歷史 Workflow revision，因此顯示目前 definition revision，不假稱是 run 當時版本。
- [x] **現有 Workflow run metadata census。** 唯讀查詢單一 configured DB 的 29 個 Workflow sessions／runs：全部 29 個 run status 為 COMPLETED，66 個 step results 中 65 個 `success=true`，1 個 PAY-482 Improvement 的 Observability step `success=false` 且帶 error；step response 以 `success`／`error`／`is_paused` 表達結果。這補充了 Graph status mapping 的真實資料形狀，未驗 Browser Graph 的 partial／error 畫面。未保存 run ID、input/output 或 error text；未執行 Workflow／模型。細節見 [API 契約](agentos-api-contract.md#2026-12-05-workflow-saved-run-metadata-census)。
- [x] **唯讀驗收與授權狀態。** 本輪只檢視既有資料，沒有執行模型、Workflow 或寫入資料。依使用者授權從 `.env` 取 key 供本機 UI 操作；reload 後 UI 記憶體 token 清除，重新輸入後 browser 收到 401。把同一 `.env` key 用於 Agent UI same-origin proxy 的唯讀 `GET /api/agentos/agents` 回 200，AgentOS 容器內唯讀 `GET /agents` 也回 200；因此服務／proxy 可接受 key，瀏覽器重新輸入流程仍待查。文件不含憑證。
- [ ] **仍未完成。** 歷史 Workflow revision／重複 step name 對應、其他 Workflow／分支 mapping；真實 Knowledge／Memory／Learning／Trace／Eval records、管理端點 503 的必要配置、正向 Run-to-Trace／Langfuse correlation、非空 compaction、真實 stream abort／request-log 隔離、125% zoom、完整跨頁鍵盤稽核及 screenshot repo 匯出仍待解；不以空集合或合成 fixtures 代替。

## 前次接手點（2026-12-04；production image `5d7ec519…`）

- [x] **Docker 啟動與 image 部署。** Docker CLI 以 `docker compose -f pocs/agno/docker-compose.yml up -d --wait --no-build` 啟動 POC 全服務，Compose health wait 通過；首頁與 `/api/agentos/health` 回 200。AgentOS 維持 3.2.1，Agno DB healthy。之後只建置並替換 Agent UI，最新 image ID 為 `sha256:5d7ec519e3d28b77a1fa2de9040bc0948ba417f88c4b4225cbaf643483119ff1`；沒有執行 `--remove-orphans`，fixture／dev orphan containers 保留。
- [x] **Chat 空狀態修正。** `SessionBlankState` 只有在所選 Agent／Team 確實存在、資料庫已選、endpoint 可用且讀取成功為空時才顯示 `No Session found`。未選元件顯示選取提示；未選 DB 會提示選擇資料庫；錯誤保留錯誤原因與 Retry。以 375px browser 驗到未選 Agent 時只顯示 `Select an agent to see the history.`。
- [x] **Sessions 401／Retry。** 無 Token 的唯讀 Chat probe 以 component/db query scope 觸發 AgentOS 401，側欄顯示 `Unable to load sessions`、`AgentOS returned 401 Unauthorized` 和 Retry；點 Retry 後再次取得 401，沒有退化成成功空集合。為保留 `db_id`，probe URL 未指定 `view=chat`；placeholder component／DB IDs 只用來觸發 auth failure，不代表真實 records，沒有寫入或執行模型。
- [x] **375px 版面。** 前一個 image `286b644…` 的 browser viewport／document／body 寬均為 375px，Chat welcome heading 未溢位；welcome 內容左右邊界落在 viewport 內。最新 image `5d7ec519…` 又在 375px viewport 驗到鍵盤 Chat navigation。Browser 沒有可支援的 screenshot repo export API。
- [x] **窄版側欄鍵盤焦點修正與 production 驗收。** 375px ChatGPT in-app browser 重現 Tab 會進入 opacity 0 的完整導覽。`Sidebar.tsx` 現在將收合內容設為 `inert` 並加 `aria-hidden`；保留可見的九個 icon controls。由固定 fork commit 產生 29 個 source files 的 `agent-ui.patch`，Docker patch check/apply 與 production Next build 通過。image `sha256:5d7ec519e3d28b77a1fa2de9040bc0948ba417f88c4b4225cbaf643483119ff1` 已部署；Tab 從收合按鈕經九個可見導覽後直接到 `Refresh all`，Enter 可開 Chat，Escape 關閉導覽並還焦點至 `Expand sidebar`。另抽查九個 workspace 頁面載入後均能 Tab 進主區第一個可用控制。完整頁內控制／dialog／graph 鍵盤稽核仍未完成。
- [x] **憑證處理。** 此次 401／Retry 驗收不需 Token；沒有把 Token 輸入 Agent UI。讀取 `.env` 的暫存剪貼簿與一次性橋接已清除，畫面保持 `NO TOKEN SET`，憑證未寫入文件或截圖。
- [ ] **仍未完成。** 真實 Knowledge／Memory／Learning／Trace／Eval records、管理端點 503 的必要配置、正向 Run-to-Trace／Langfuse correlation、非空 compaction、真實 stream abort／request-log 隔離、125% zoom、完整跨頁鍵盤稽核及 screenshot repo 匯出仍待解；不以空集合或合成 fixtures 代替。

## 前次接手點（2026-11-23；production image `1d2e02e…`）

- [x] **重開機後 Docker 恢復。** Docker CLI 確認 Engine 可用，`docker compose -f pocs/agno/docker-compose.yml up -d --wait --no-build` 恢復 Compose 服務，沒有因重開機重建 image。正式服務目前 running，Agno DB healthy；AgentOS 3.2.1 `/health` 為 200。Exited 的 `factory-agent-ui-fixture`／`factory-agentos-mock` orphan containers 保留未刪除。
- [x] **Runs DB deep-link source fix 正式建置與部署。** `docker compose -f pocs/agno/docker-compose.yml build agent-ui` 通過 patch check/apply、Next compile、lint、TypeScript 與 static generation，產生 image `sha256:335cab6a78137c56a89a6838968edaf798bd32b35ed98f774065bf3267924bb9`；只替換 Agent UI，未重建 AgentOS 或資料庫。UI `/`、`/api/agentos/health` 為 200，無授權 `/api/agentos/config` 為 401。第一次容器內 probe 過早得到 connection refused；Next `Ready` 後三項狀態皆符合預期。
- [x] **Final UI patch build／deploy。** 綁定 source 驗收後，Docker build 第一次在 `git apply --check` 失敗、沒有產生或部署 image。重生的 POC patch 正規化為 LF，並以 pinned fork base `817a009…` 的獨立 index 驗證可套用；隨後 Docker build 的 patch check/apply、Next compile、lint、TypeScript 和 static generation 全通過，image 為 `sha256:1d2e02ed08ceab93e13c05066c3021e6e0c0ab897385a2b8df07e93400e7258c`。Docker Compose 只重建／替換 `agent-ui`，沒有重啟 AgentOS、DB 或其他 POC 服務。
- [x] **Final image runtime/browser check。** Docker CLI 確認 `factory-agent-ui` 以新 digest running；`/`=200、`/api/agentos/health`=200、未授權 `/api/agentos/config`=401。AgentOS 為 `cletus/agno-agentos:3.2.1` 且 running，Agno DB running／healthy。ChatGPT in-app browser reload 載入新 UI，DOM accessibility tree 顯示 `Refresh AgentOS connection` 按鈕；無 Token 狀態下 Workflow detail requests 正確回 401。截圖只來自 ChatGPT browser screenshot API，留在工具輸出；沒有 repo export API。
- [x] **臨時驗收容器收尾。** synthetic `factory-agent-ui-fixture` 與 `factory-agentos-mock` 已停止；`factory-agent-ui-dev` 仍為此前已停止狀態。未執行 `--remove-orphans`，沒有移除任何既有容器、volume 或 image。
- [x] **新 image production browser check。** ChatGPT in-app browser 從 System 看到 AgentOS 3.2.1、26 Agents／3 Teams／2 Workflows、69 筆 Registry／7 頁、1 個 session DB；Langfuse、Gateway、Backstage health 均 200，授權後 Approvals、Schedules、Components、Queue、Service Accounts 均為 503。Runs 具名 `db_id` 深連結還原 Continuous Improvement Workflow 的 1 個 Session、1 個 COMPLETED run、6 個 step results、10 個 executor runs，URL 與 selector 保留 DB ID。畫面只在 browser tool output，未截桌面；新截圖無 API 可寫入 repo。
- [x] **F07 單 session cursor 初步核對。** 既有 Agent session 的三個 top-level run indices 為 0／1／2；limit=1 由 index 2 經 `before=2`、`before=1` 依序取得 1、0，`after=0` 取得 1，沒有跳號或重複。Team 的 `data` 同時包含 member child runs，不能以 raw array 長度代表 top-level pagination count。詳細 aggregate-only 結果見 [API 契約](agentos-api-contract.md#2026-11-23-session-run-cursor-audit)。
- [x] **擴大 F07 session-run 唯讀抽查。** 現有 DB 的 `/sessions` 回傳 47 sessions（7 Agent／11 Team／29 Workflow）；對全部 47 筆 GET `/sessions/{session_id}/runs` 均回 200。3 個多 run Agent sessions 的完整 index 都連續；每個都以 `limit=1` 通過 `before_run_index=max` 與 `after_run_index=min` 邊界及預期相鄰 index／`has_more`（3/3）。只保留 aggregate counts，不記 ID 或內容；涵蓋僅限目前單一 DB 與當時資料，P0.3 其餘 query／DB／page 邊界仍開放。見[API 契約](agentos-api-contract.md#2026-11-23-session-run-cursor-audit)。
- [x] **Workflow 詳情切換與 Sidebar 可及性修正。** `WorkflowExplorer` 的 `ComponentDetails` 加上 `${kind}:${id}` React key，避免切換元件時短暫沿用前一元件的 detail state；Sidebar refresh icon 加 `aria-label="Refresh AgentOS connection"`。隔離 fixture 在 ChatGPT in-app browser 由 Alpha Agent → Beta Agent → Gamma Team，最終 Team runtime／Factory details 載入後沒有殘留 Agent ID／內容；鍵盤 snapshot 確認 refresh button 的可及名稱，並以 Tab 檢查 members、references、collapse、9 個 workspace nav、token／view controls、搜尋及元件清單，未見 focus trap。synthetic fixture 不執行模型、不寫入 AgentOS；V03 完整鍵盤範圍與所有 production 細節仍未完成。ChatGPT browser screenshot API 的畫面留在工具輸出，無 repository 檔案匯出 API。
- [ ] **仍未完成的項目。** 正向 Run-to-Trace／Langfuse correlation、非空 compaction、Knowledge／Memory／Learning／Eval 真實 records、管理端點 503 的必要配置、真實 stream abort／request-log 隔離、實際 125% zoom、完整跨頁鍵盤稽核與新版 screenshot repo 匯出仍未完成。任何模型執行或資料寫入仍須有具體目標；不以空集合或 fixture 冒充 production evidence。

## 前一接手點（2026-11-22；production image `0a11f3…`，已由新 image 取代）

- [x] **窄版 Workflow 與 Metrics fixture。** 375×844 的 ChatGPT 內建瀏覽器中，3 個 synthetic parallel Graph children 在 272px 卡片寬度下單欄直向排列，文件／body 寬均 375px。只鍵盤 Tab 到 Graph node 後按 Enter 開啟 inspector；Tab／Shift+Tab trap、Escape／Close 焦點返回通過。Metrics fixture 的缺失 `total_tokens` 顯示 Incomplete、不顯示部分總和；2 runs／0% success 顯示 100% failure。AgentOS 3.2.1 source 與單日 browser request 已確認日期起訖包含當日；真實 failed run 與 Continuous Improvement production Graph 仍待可追查資料。
- [x] **Production 更新與清理。** Docker Compose build 通過（使用已通過編譯、lint、TypeScript 與 static generation 的快取層），只重建 `agent-ui`，當時 image `sha256:0a11f3d38a56df8924319a513a7c05f8395da99c123d901c3c28e55f3775465f`；首頁／health proxy 200，無授權 workflows 401。AgentOS 3.2.1 running、DB healthy；兩個 fixture containers 已停止。
- [x] **F16 外部健康檢查隔離。** 另以臨時 Docker network 跑 bind-mounted UI 與 AgentOS mock，不連接 Langfuse／Gateway／Backstage；ChatGPT browser 顯示三個 health check 均 UNREACHABLE，外部 Retry 後只更新三項檢查時間。Deployment／components／revision／storage／registry 等成功 AgentOS 卡片維持載入。未碰 production／外部服務；browser screenshot 在工具輸出，沒有受支援的 repo 檔案匯出方式。
- [x] **文件交接。** POC README 加入當前交付狀態；Agent UI repo README 更新功能、部署限制與 Token 行為，附上標明版本的歷史畫面。完整未完成項目以能力計畫為準。

## F07 隔離驗收與 Runs 深連結修正（2026-11-22）

- [x] 修正 `mock-agentos-fixture.mjs` 的 `/agents` 回應，使它與 `/config.agents` 一致提供 `fixture-agent`；先前 fixture 不一致會讓 Runs 將正確 component ID 當成不存在。
- [x] ChatGPT in-app browser 載入 `fixture-db-drop-once` 的 Runs 深連結：第一次 `/sessions` socket drop 經 same-origin proxy 顯示 `502 Bad Gateway`／Retry；Retry 後 mock 回 `200` 空集合，UI 顯示成功空狀態。
- [x] 載入 `fixture-db-slow-a` 並帶入只存在 `fixture-db-fast-b` 的 `fixture-fast-b-result` session ID：URL／selector 保留 slow-a，UI 顯示 Slow A result 清單與目前 DB／page 不存在該 session 的提示。載入不存在的 `missing-agent` component 時顯示 Agent not found，不顯示其他 component 的資料。
- [x] 驗收時發現 Chat initialization 會用預設 Chat component DB 覆蓋 Runs 的 `db_id`。`agent-ui-delivery/src/hooks/useChatActions.ts` 已限制此 DB 初始化只適用 Chat view／未設定 view；POC `agent-ui.patch` 已從固定 fork base 重新生成。bind-mounted Dev UI reload／deep link 驗收通過，Docker UI fixture 內 `pnpm exec tsc --noEmit` 通過。
- [x] 停止 `factory-agent-ui-fixture` 與 `factory-agentos-mock`；Docker CLI 確認 production `factory-agent-ui` 仍 running 且 image 為 `sha256:0a11f3d38a56df8924319a513a7c05f8395da99c123d901c3c28e55f3775465f`。本輪沒有 build 或部署新 image，也沒有停止 AgentOS／DB／Langfuse／Backstage。
- [x] F07 screenshots 只由 ChatGPT in-app browser API 擷取並目視檢查，留在 browser tool output；沒有擷取整個桌面。該 API 無 repo 檔案匯出方法，V05 圖檔交接維持未完成。
- [ ] 有真實關聯資料時的 Run-to-Trace 正向驗收及非空 compaction 仍待可用 records；本輪不建立 model run、不以 synthetic trace 取代。

## 前一 production checkpoint（2026-11-22；image `d2eb8f…`）

- [x] **Overview loading／error-state 保持資料庫選單。** `SourcePanel` 在 loading、error 且無 payload 時仍可選擇顯示固定 children；Recent sessions 永遠顯示 DB selector，config 尚在載入／401 時保留 URL 上的目前 DB，提示選項未載入，不保留舊 Token 的 DB list。ChatGPT browser final production reload 顯示 health/info 200、Factory/config/sessions 各自 401、無殘留 protected values，且 `AgentOS default` selector 仍可見。
- [x] **可重現的 Docker fixture setup 與 browser 驗收。** 新增 `mock-agentos-fixture.mjs` 及 `docker-compose.ui-fixture.yml`，Compose syntax validation 通過。隔離 mock 無 host port、fixture UI loopback-only 綁定 3002、bind-mount `agent-ui-delivery/src`；無真實 AgentOS token、DB mutation 或模型呼叫。ChatGPT in-app browser 驗成功空 sessions、403 no-permission／Retry、一次 HTTP 503 後 Retry 200、上游 socket drop 經 proxy 回 502 後 Retry 200。Slow DB A 切至 Fast DB B 後等待 A 延遲回應完成，UI 仍只顯示 B；loading／403 時 selector 和 Retry 都可見。
- [x] **F05 unknown step fixture 視覺驗收。** `/?view=workflows` 在 Tree 和 Graph 顯示 `Unsupported step (loop)`、`Unsupported step (router)`、`Unsupported step (custom_step)`。只驗 fallback labels，未知 step 執行語義和子分支仍未支援。Workflow Tree／Graph 與 Overview 403 截圖以 ChatGPT in-app browser screenshot API 擷取到工具輸出，未擷取整個電腦。
- [x] **Backstage Catalog Graph 修正。** `page:catalog-graph` 設 `rootEntityRefs: system:default/ai-factory`，Compose 將 app-config 唯讀掛載到 Backstage。Docker 重建 Backstage container 後 `/healthcheck`、`/catalog-graph` 為 200；ChatGPT in-app browser 顯示 Agents、Teams、Skills、Software Delivery、Continuous Improvement 節點和關係。唯讀 Catalog 有 48 entities（45 Components、Group、System、Location）、366 relations、0 unresolved targets。
- [x] **Agent／Team Workflow 引用矩陣唯讀覆核。** 從正在執行的 AgentOS 以 Bearer 授權 GET `/agents`、`/teams`、`/workflows` 及兩個 `/factory/workflows/{id}` definitions；只輸出 aggregate counts：2/2 definitions 成功、26 Agents 中 13 個被引用、3/3 Teams 被引用、0 個未解析的 Agent／Team refs。沒有輸出 Token、record IDs 或 definition body。UI 詳情頁的實際 browser 範例仍是 Testing Agent 與 Knowledge Team，其他頁面及 definition failure 隔離未逐一驗。
- [x] **唯讀分頁邊界抽樣。** 以 `limit=1` 對 Sessions、Memory、Learnings、Evals、Traces、Registry 查 page 1／2／999；全數 HTTP 200。Sessions 47 筆、Registry 69 筆（page 1／2 各 1 row、999 為 0）；Memory／Learnings／Evals／native Traces 各頁均 0 row／0 total pages。只輸出 status、回應 keys、row count 與 pagination metadata，未顯示或保存資料列。這是有限邊界樣本，不代表所有 GET 的 query／DB／page 組合。
- [x] **Final production build／deployment。** 完整 Docker build 通過 patch check/apply、Next compile、lint、TypeScript、static generation。第一次 deploy 後發現動態 `/api/agentos/[...path]` 未進入 patch、production 回 404；將新 route 加入 Git-generated patch，重建後 final image `sha256:d2eb8f10620c4e405bd360d1c14f436f3725b6f5e166c989abdb8c0df6d21b43` 已部署。Docker CLI：`/` 200、`/api/agentos/health` 200、無授權 `/api/agentos/workflows` 401；AgentOS 3.2.1 與 DB 未重建，DB healthy。
- [x] **Docker 收尾複核。** 停止本輪 `factory-agent-ui-fixture` 與 `factory-agentos-mock`；兩者現在為 exited，production `factory-agent-ui` 仍以 `sha256:d2eb8f…` running，AgentOS 3.2.1 running，Agno DB healthy。再次由 UI container 內查 `/`=200、`/api/agentos/health`=200、未授權 `/api/agentos/workflows`=401；未停止其他 Compose 服務。
- [x] **最終 browser 截圖紀錄。** ChatGPT browser screenshot API 擷取 final production Overview 401 狀態、fixture 403、Workflow Tree／Graph 與 Backstage Catalog Graph；畫面留在 browser tool output 並已目視核對，沒有 whole-computer screenshot。瀏覽器 API 仍沒有受支援的 repo 檔案輸出途徑，V05 file export 保持未完成。

## 前一 checkpoint 當時尚待資料、服務或裝置能力的項目（2026-11-22；已由上方最新狀態更新）

- 真實 AgentOS default 與具名 DB 都有近期 sessions；成功空清單已由隔離 mock fixture 驗證 UI 呈現，現行部署沒有 production empty response 可觀察。這是當前資料狀態，不是未完成的 Overview UI 行為。
- `/memories`、`/learnings` 是成功空集合；Knowledge config 回 404。尚無真實 Memory／Learning records 或已配置 Knowledge instance 可驗欄位、分頁與檢索來源。
- AgentOS native Traces／trace-session stats 為空。Langfuse 只有 0 datasets；2026-11-22 唯讀觀察 1 project／14,763 traces，10 筆 trace detail 抽樣未見 AgentOS run/session 關聯，故 F11/F13 的正向關聯與 A/B dataset run 仍未驗。沒有啟動新模型 run。
- FileSystem 四個 scoped GET 對 Testing Agent 回 404（未配置）；Media GET 回 503（storage 未配置），沒有 media key／內容。`/os/metrics/users` 因未設定 `user_directory` 回 503。
- F12 的缺欄位 Metrics 與 synthetic 0%-success fixture 已由上方 browser 驗收；AgentOS 3.2.1 source 確認 inclusive calendar-date bounds，2026-11-17 單日 browser request 亦成功。仍無真實 failed／0%-success run 可驗；F07 尚無 non-empty compaction record。
- Backstage Catalog Graph 空白問題已修正；目前整合缺口是 Langfuse trace↔AgentOS run mapping。外部 health failure isolation 已用獨立 Docker network 驗證，沒有停止任何真實外部服務。
- ChatGPT browser screenshots 已擷取並在工具輸出檢查，但無支援方法寫入 `docs/screenshots/`；實際 125% browser zoom 未驗。Workflow graph node inspector 的純鍵盤啟動與焦點返回已驗；完整跨頁 Tab 稽核仍缺。
- P0.3 的 62/70 GET bounded sweep 已加上 Sessions、Memory、Learnings、Evals、Traces、Registry 的 page 1／2／999 樣本；仍未覆蓋 8 個 file/content/media routes、整個 GET surface 的 query／DB／page 組合及非空 Knowledge／Trace／Eval fixtures。P0.4 真實 AgentOS/model stream TCP abort 與 request-log UI／紀錄隔離仍未驗。P3 寫入／模型操作尚無明確 test target，未執行。

## 前一個 production checkpoint（2026-11-22；image `813fe12…`）

- [x] **F07 AgentOS 3.2.1 filter contract 與 UI 修正。** 對既有 Workflow session 執行唯讀比較：不帶 filter／`status=COMPLETED`／`status=ERROR` 分別回 200、200、200；`ERROR` 為成功空結果。`status=FAILED` 回 400，回應列出的有效值為 `CANCELLED`、`COMPLETED`、`ERROR`、`PAUSED`、`PENDING`、`REGENERATED`、`RUNNING`。`created_after`／`created_before` 以 ISO 字串送出會回 422；相同時間的 Unix epoch 秒回 200。UI 現在使用七種 status allowlist，本地攔截 `FAILED`，並把日期欄位序列化為 epoch 秒。[API 契約](agentos-api-contract.md#f07-session-run-filter-contract-2026-11-22)
- [x] **F16 System source retry 與 DB 名稱呈現。** Deployment Retry 只查 health/info，Factory revision Retry 只查 revision；config/model cards 只重查 config（若 config 沒有 models 才呼叫 models fallback）。失敗後保留其他成功來源已載入值，並明確顯示 `/info` error。若 `display_name` 與 DB ID 相同，畫面以說明標示而不重複顯示。這些 UI 變更已包含於本次 production image。
- [x] **F03／F04 Workflow 反向關聯。** Agent／Team 詳情讀 AgentOS Workflow summaries 與每個 Factory Workflow definition，遞迴檢查條件 true／false 與 parallel steps 的穩定 component ID，列出引用該 Agent／Team 的 Workflow name／ID。每個請求可中止；全體載入失敗、definition partial failure、空 Workflow 和查無關聯分開呈現，部分失敗不誤報查無關聯。`ComponentDetails.tsx` 的 TypeScript 與 ESLint 通過。
- [x] **F05 Tree／Graph 與節點關係。** Workflow 頁新增可存取的 Tree／Graph toggle；Graph 依 Factory definition 畫序列連接、Condition true／false 分支及 responsive parallel members。節點 inspector 列 Previous／Next 與平行同組節點，支援點選跳到關係節點並顯示 path/type。`WorkflowExplorer.tsx` 的 TypeScript 與 ESLint 通過；未新增 run highlighting 或 Workflow 執行。
- [x] **F05 未知 step label fallback。** 未知 `step.type` 不再從 `STEP_TYPE_LABELS` 取得空字串；Tree、Graph branch/member、relation cards 和 selected-step inspector 都使用共用 `stepTypeLabel()`，顯示 `Unsupported step (<type>)`。未知型別的 child/執行語義不解析；沒有帶 `loop`／`router`／任意未知 type 的 definition fixture，故只以 production compile 驗證程式，不宣稱 browser 視覺驗收。
- [x] **Same-origin AgentOS proxy。** `routes.ts` 與 System status probe 對本機 AgentOS URL 使用同源 `/api/agentos`；Next route 以 server-only `AGENTOS_URL` 轉送 GET／POST／DELETE，轉送 allowlisted headers、query 與 POST body。Production 不含 proxy Token fallback。此路由解決 ChatGPT browser 對 localhost AgentOS 直接 fetch 連線重設的限制。
- [x] **Production build／Docker runtime。** 由 `agent-ui-delivery/src` 重新產生 `pocs/agno/agent-ui.patch`；Docker Compose build 完成 patch check/apply、Next compile、lint、TypeScript 與 static generation。Image 為 `sha256:813fe12a15be03f9ad5e4ba6b35216412e2a1ad1fe95b6e227c84ffa7d5a94fc`。Docker CLI 複核 `factory-agent-ui` running、port 3000、Compose project `agno-factory-local`；UI container 的 `/` 與 `/api/agentos/health` 回 200，無 Authorization 的 `/api/agentos/workflows` 回 401。Production container 未設定 `AGENTOS_PROXY_AUTH_TOKEN`。AgentOS 3.2.1 與 Agno DB 仍 running，DB healthy。
- [x] **ChatGPT browser feature verification。** 在來源 bind-mount 的 dev UI 以本機 `.env` 授權完成 F03 Testing Agent 的 2 Skills／4 Runtime tools、F04 Knowledge Team 4 個 members 與 Research 返回導覽、F05 Workflow Graph 的 true／false branches、兩組各 3 節點 parallel、Code Proposal 的 Previous／Next／siblings、F07 `FAILED` 本地拒絕、`ERROR` 成功空結果、台北時間範圍轉 UTC 並查到 1 筆 run，以及 F16 外部健康與 Approvals 單卡 Retry。臨時 dev-only Token fallback 與容器已移除；最終 production image 再以未授權 proxy 200／401 邊界驗證。Token 未輸出或寫入文件。
- [x] 本輪 browser 截圖只使用 ChatGPT in-app browser screenshot API，擷取 Knowledge Team、Workflow Graph、System 畫面並於工具輸出目視檢查；沒有擷取整個電腦。工具未提供受支援的 repo 圖檔匯出方式，因此 V05 的 repo 檔案項仍未完成。viewport 設定未生效（`innerWidth` 仍為 1280／1410），本輪 Graph／System 不列為 375px 驗收。
- [x] 新增 2026-11-22 bounded live GET survey：70 個 OpenAPI GET 中 62 個以 read-only request sampling、8 個 content/file/media routes 跳過；狀態彙總為 40×200、13×404、3×422、6×503。Generic unknown IDs／cursor 不能視為路由失效，並已對既有 Agent session 精確補查 runs、detail、checkpoints。完整限制見[API 契約](agentos-api-contract.md#bounded-live-get-sweep-2026-11-22)。

## 尚待資料、服務或裝置能力的項目（2026-11-22）

- AgentOS default 與具名 DB 目前都回傳近期 sessions；在此 813fe12 checkpoint 尚未有 successful-empty fixture，後續已用隔離 mock 驗 Overview 空狀態（見最新接手點）。目前 production 沒有空清單回應可供觀察。
- `/memories`、`/learnings` 都是成功空集合；Knowledge config 回 404，尚無真實 Memory／Learning record 或已配置 Knowledge instance 可驗欄位、分頁及檢索來源。
- 原生 AgentOS `/traces` 與 trace session stats 成功但回 0 筆。Langfuse API 目前可讀到 1 project、14,176 traces，但抽樣 observations 未見 AgentOS run/session key 或 top-level sessionId，故仍無法驗正向 run→trace 關聯；Langfuse datasets 為 0。AgentOS 日誌雖顯示 OTel exporter enabled，不能據此推定目前 traces 由本 POC run 產生。
- FileSystem 四個唯讀 GET 已抽查；Testing Agent `factory-09` 均回 404 `This agent does not have a filesystem`。未指定 scope 的 `/filesystem/files` 回 200／空陣列不等於已配置的空檔案庫。現有 sessions 未見 media key；Media GET 回 503 `Media storage is not configured on AgentOS`，未取得或下載媒體。
- `/os/metrics/users` 因 AgentOS 未設 `user_directory` 回 503；五個其他 metrics 有資料且 UI 已接通。未宣稱 user directory 可以由本 UI 配置。
- F12 已驗 1 個成功 run 的 0% failure、零 runs 的 N/A、明確回傳的 0 token 及無 daily rows 的日期；尚無真實 failed／0%-success run、缺失欄位 fixture 或日期邊界定義。
- 本輪啟動 agno-gateway 與 Backstage：Gateway health/report 為 200，現有報告日期 2026-11-14；Backstage Guest Catalog 有 45 entities，但 Catalog Graph 空白。Langfuse project API 回 1 project，trace API 有 14,176 traces，但沒有已驗 AgentOS run mapping。最新 System image 顯示三個外部 health endpoint 的 status／最後檢查時間，不代表整合關係已配對。
- ChatGPT in-app browser 可擷取並顯示新版畫面，但目前工具沒有受支援的 repo screenshot file output；新 3.2.1 圖片尚無法存入 `docs/screenshots/`。既有舊版圖片沒有改名冒充新版。此次 viewport override 也沒有改變 `innerWidth`，不能當作窄版驗收。
- 實際 125% zoom 仍無法由 ChatGPT in-app browser 設定；2026-11-22 已在 375px current browser 檢查 Runs 控制項／session／run／step 的 Tab 與 Enter，並遍歷側欄九個工作區、以 Enter 切頁、Escape 關閉 drawer 和驗證焦點返回。所有頁面內容的完整 Tab 稽核、graph node inspector、快速 DB 切換與斷線恢復仍待續。最新 image 已以 synthetic Agent stream 驗 endpoint 切換後畫面沒有晚到 callback；未證明 TCP disconnect，也未以真實 AgentOS／模型驗證。
- Overview 已加入 Approvals／Queue 的獨立可用狀態卡；目前兩個授權 GET 都回 503，UI 已明確說明設定不可用且不是成功空集合。此 checkpoint 的成功空 sessions fixture 後續已補驗，見最新接手點。
- P3 的 Workflow submit／cancel／continue、approvals、schedules、Knowledge import、Memory/Learning mutation 與 eval-run 尚未實際執行；它們可能建立資料、啟動模型或改變狀態，需有明確的 test target 與影響範圍後再驗。

其餘跨頁工作依 [能力計畫的未完成項目](agent-ui-capability-plan.md)追蹤；OpenAPI 路由存在只算契約盤點，不代表 runtime 已啟用或有資料。

## 歷史接手點（2026-11-22；image `c2f78c7…`，後續已更新）

### F03／F12 覆驗與 production image `c2f78c7…`（歷史 checkpoint；已由 `7fa925d…` 取代）

- [x] Agent 清單搜尋已不分大小寫、去除 query 前後空白，依名稱、ID、model name／ID／provider 比對；Agents／Teams 兩種清單各有對應 placeholder 與 aria label。Docker container 內 typecheck 通過；ESLint 對修改的兩個頁面通過。
- [x] Metrics Runs card 只有在 `total_runs > 0` 且 `success_rate` 是 0–100 有限數值時才顯示 `100 - success_rate`；零 runs 顯示 N/A，缺失／不合法欄位不推算。Legacy Metrics 保留 API 明確回傳的 0 token；欄位缺失或非數字顯示 Not returned，彙總標示 incomplete。日期直接呈現 API 的日期字串，避免瀏覽器時區轉換；預設七日範圍採本地日曆。
- [x] Docker dev container 執行 `pnpm exec tsc --noEmit` 與針對 `AgentExplorer.tsx`、`ObservabilityExplorer.tsx` 的 ESLint，均 exit 0。`pocs/agno/agent-ui.patch` 已從 fork source 更新；production Docker build 的 patch apply、Next compile、lint、TypeScript 與 static generation 均通過。
- [x] 使用 `docker compose -f pocs/agno/docker-compose.yml up -d --no-deps agent-ui` 部署 production image `sha256:c2f78c7b237b203bbfcd5bbbd9c9dbb5651cc94b97d237c05a1a97483eb88ec2`。Docker CLI 確認 UI、AgentOS、Agno DB 均 running 且 Compose project label 為 `agno-factory-local`；UI port 3000，容器內 `GET /` 200；AgentOS image／版本未變，仍為 3.2.1。
- [x] ChatGPT in-app browser 在 375px 驗收：搜尋 `factory-09` 只列 Testing Agent；`MiniMax-M3.1-Flash` 比對出 26 Agents、3 Teams；provider `OpenAI` 也可搜尋，切換至 Teams 時搜尋欄和列表正確切換。Metrics 的 `2026-11-17` 單日回 1 row／1 run、tokens 0、success rate 100%／failure rate 0%；`2026-11-18` 沒有 daily rows，Runs summary 為 0、failure rate 為 N/A。該頁 `innerWidth`、document/body 寬度皆 375px。
- [x] 同一 browser 重驗 Overview 的 Approvals／Queue 各回 503；按 Approvals Retry 只更新 Approvals 檢查時間，Queue 狀態未變。System 顯示 health OK、Agno 3.2.1、26／3／2 元件、1 DB、1 model；Registry 69 筆／7 頁。Langfuse、Gateway、Backstage health checks 各 200；此狀態不代表 trace/project 關聯可用。
- [x] Metrics 初次載入時資料庫選項顯示 `Failed to fetch`；按 UI Refresh 後選項成功出現。瀏覽器沒有提供可核對的失敗 HTTP status，亦未注入 TCP 故障，因此只記為一次暫時性 fetch 錯誤及重試恢復，不推斷原因。
- [x] 新版 Overview、Metrics、System、搜尋畫面使用 ChatGPT 內建瀏覽器 screenshot API 擷取並在工具輸出目視核對；沒有擷取整個電腦。工具沒有提供把影像寫入 repository 的受支援途徑，V05 保持未完成。
- [ ] 此 checkpoint 當時尚無真實 failed／0%-success run，亦未檢查日期邊界；日期 inclusive 規則已由後續 AgentOS source 與單日請求確認，見最新 checkpoint。實際 125% zoom 與新版 repo screenshot file 仍未取得。
- [ ] Langfuse 已有 traces 但沒有 dataset，且抽樣 traces 沒有 AgentOS run/session 對應欄位；F11/F13 的正向關聯與 A/B dataset run 仍待具備可追查來源的資料。

### F01 Pending work sources (image `337b6ded…`, superseded)

- [x] Overview 新增 Pending work sources 卡片：對固定唯讀路由 `GET /approvals` 和 `GET /queue` 分別載入、分別 Retry，且 Refresh all 會一起重查。401／403／503 與其他錯誤分開呈現；目前這兩個 Agno 3.2.1 授權 GET 都回 503，卡片清楚顯示「設定不可用，非空結果」。若 route 回 2xx，OpenAPI 沒有清單 schema，因此 UI 不會宣稱待辦數或 0。
- [x] 當時的 production image `sha256:337b6dedeea844d2f56543787c2e974ff2ebdb08fad01fd9c016c47ba93b9de3` 成功套用 patch、Next compile、lint、TypeScript、static generation，後由當時的 `c2f78c7…` image 取代；這些歷史部署後續已由最上方 2026-11-23 checkpoint 的 `1d2e02e…` image 取代。
- [x] Docker CLI 確認當時 `factory-agent-ui` running、port `3000`，容器內 `GET /` 回 HTTP 200。AgentOS 沒有重啟，維持 3.2.1。
- [x] ChatGPT in-app browser 當時在 `/?view=overview` 顯示 health、runtime info、Factory revision、5 筆近期 Sessions、26／3／2 components；Approvals 和 Queue 各自顯示授權 503 設定不可用。當時 image `c2f78c7…` 的 Retry 覆驗記錄在上方歷史 checkpoint；目前 image 見本文件最上方 `1d2e02e…`。
- [x] 窄版 Overview 使用 ChatGPT in-app browser screenshot API 擷取，畫面可見 Pending work sources、兩個 503 說明及各自 Retry。沒有擷取整個電腦；影像僅在當輪 browser tool output，V05 仍開放。
- [ ] AgentOS default 與具名 DB 都有近期 sessions，沒有成功但空的 Overview sessions fixture；不以合成清單冒充真實回應。

### Previous production image `0052fa…` and ChatGPT browser recheck (historical)

- [x] Bind-mounted dev UI 曾出現 Watchpack `ENOMEM` 且 browser 熱更新未能穩定反映 Team 狀態；當時依使用者授權停止 dev container，production build 部署 image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927`。該 checkpoint 先由 image `337b6ded…`、再由 `c2f78c7…`、`7fa925d…` 取代；目前 image 為最上方 2026-11-23 的 `1d2e02e…`，AgentOS 未重啟，版本仍為 3.2.1。
- [x] 修正初始化取回 Agents／Teams 後未寫入 Team state 的分支，production browser 授權後顯示 26 Agents／3 Teams（Governance、Knowledge、Observability），System Registry HTTP 200／69 records。
- [x] Registry browser 驗收：預設為 69 records／7 pages；page 2 載入不同 agents；`team` 類型篩選 3 筆；名稱 `Governance` 篩選 1 筆；Clear 還原 69 筆／7 頁。沒有保存 registry names、IDs 或 metadata values。
- [x] F04 production browser 驗收：Observability Team 有 4 members；點 `factory-21` 開 Agent 詳情後，URL 含 `factory_return_team=observability-team`；按 Back 後 URL 還原 Team、清除 return query，4 members 再次顯示。
- [x] 同一 image 在 ChatGPT in-app browser 375×844 viewport 實測 `innerWidth`／document width／body width 均 375px；System／Registry 控制及清單沒有水平溢位。桌面與窄版截圖由 Agent UI browser screenshot API 擷取並在工具輸出目視檢查；API 沒有 repo file export path，因此沒有 `docs/screenshots/` 新圖，也沒有擷取整個電腦桌面。
- [ ] 該次 ChatGPT browser 曾以窄版 viewport 顯示；目前使用的 CUA browser API 不提供 viewport override reset。image `337b6ded…` 的 Overview 與 image `c2f78c7…` 的搜尋、Metrics、Overview、System 已另做 375px 覆驗；125% 瀏覽器縮放仍未實測。現行 image 為 `1d2e02e…`，本輪 viewport override 未生效。

### Registry 唯讀面板與 bind-mounted dev loop（2026-11-22；image 439 初次驗收 checkpoint）

- [x] **F17 Registry records UI。** 在 System Explorer 加入 `GET /registry` 唯讀清單，含 type／name 篩選、10 筆分頁、URL query state、Retry，以及 description／provider／model ID／DB ID／toolkit／entrypoint 的白名單摘要；不顯示任意 metadata、不提供寫入，也不提供 DB filter。既有授權 API audit 回 200，總數 69：26 agents、3 teams、2 workflows、27 tools、9 functions、1 model、1 db；`limit=2&page=1` 的 meta 為 35 pages／69 total。沒有記錄 registry names、IDs 或 metadata values。
- [x] **image 439 production/browser 初次驗收（歷史 checkpoint）。** Image `sha256:439a8735afa27ddd42051f57642d045056e17effe2399a95f43b1a964d657a45` 的 built bundle 含 Registry panel。ChatGPT in-app browser 在新 System 分頁顯示清單、type／name filters、pagination；無 Token 時 `GET /registry` 顯示 401／Retry，health 仍為 200，外部 Langfuse／Gateway／Backstage health 各為 200。當時授權後的新面板讀取及篩選尚未驗；後續 0052 image 的授權結果見最上方最新 checkpoint。截圖留在 browser tool output，repo 匯出缺口統一由能力計畫 V05 追蹤。
- [x] **開發時不重建 image。** 新增 [docker-compose.ui-dev.yml](../docker-compose.ui-dev.yml)，以既有 `agno-factory-local-agent-ui` image 的 dependencies 啟動 `next dev`，並將工作樹 `/ui/src` bind mount；Docker inspect 確認 source path 與 localhost port。Next 15.5.18 顯示 Ready。AgentOS CORS 僅允許 port 3000，因此 dev service 使用同一 host port；測試 port 3002 會被 CORS 擋下。掛載版在 ChatGPT browser 的 AgentOS 直接讀取停留 LOADING，未宣稱 dev API 驗收通過。已停止 dev service、還原 production container；image ID 未改、沒有為此流程額外 build。
- **切換命令（從 repo root 執行）：**
  ```powershell
  docker compose -f pocs/agno/docker-compose.yml -f pocs/agno/docker-compose.ui-dev.yml --profile ui-dev stop agent-ui
  docker compose -f pocs/agno/docker-compose.yml -f pocs/agno/docker-compose.ui-dev.yml --profile ui-dev up -d --no-deps agent-ui-dev
  # 開發完成後還原 production container
  docker compose -f pocs/agno/docker-compose.yml -f pocs/agno/docker-compose.ui-dev.yml --profile ui-dev stop agent-ui-dev
  docker compose -f pocs/agno/docker-compose.yml up -d --no-deps agent-ui
  ```
- [x] **image 439 production restore（當時狀態）。** `factory-agent-ui` 曾以 image `sha256:439a8735afa27ddd42051f57642d045056e17effe2399a95f43b1a964d657a45` 啟動，Next production server Ready。ChatGPT browser reload 後 Registry panel 正常顯示無 Token 的 401／Retry；原有使用者分頁的 Token 沒有被讀取或轉移。當時後續 image 0052 為部署；目前部署與覆驗見最上方 `1d2e02e…` checkpoint。
- [x] **授權後 Registry 面板驗收。** ChatGPT browser 授權頁在 image `0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 顯示 69 筆／7 頁；page 2、`team` 3 筆、`Governance` 1 筆及 Clear 還原均已驗。Token 只以遮罩顯示，未記錄或複製 Token 值。
- [x] Registry 新版 System／Registry desktop 與 375px 畫面已由 ChatGPT browser screenshot API 擷取並在工具輸出顯示。repo 圖檔匯出限制統一追蹤於能力計畫 V05。

### image 439 部署與既有瀏覽器分頁核對（2026-11-22；歷史 checkpoint，後由 0052 取代）

- [x] 此 checkpoint 的 Docker 唯讀檢查確認 `factory-agent-ui` 以 `sha256:439a8735afa27ddd42051f57642d045056e17effe2399a95f43b1a964d657a45` 執行，狀態為 `running`，working directory 為 `/ui`。容器日誌顯示 Next.js 15.5.18 `Ready`；編譯 bundle 含 Registry panel。`factory-agent-ui`、`factory-agentos`（`sha256:833882bc…`）及 `factory-agno-db`（`sha256:b0108689…`）三者的 Compose project label 均為 `agno-factory-local`，狀態皆為 `running`。這是較早 image 439 的狀態，不是目前部署。
- [x] ChatGPT browser 現有分頁已顯示 production image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 的授權 Registry records／filters／pagination；Docker CLI 同步確認 `factory-agent-ui` running 並使用該 image ID。
- [x] Browser screenshot 只在工具輸出顯示；既往 localhost transfer attempt 回報 `fetch failed`，未產生檔案。新一輪只使用 Agent UI browser screenshot API，未再用整桌面截圖；repo 截圖匯出仍待支援路徑。

### F04 Team 成員返回導覽（2026-11-22）

- [x] `AgentExplorer` 現在在 Team 成員開啟 Agent 時，將來源 Team ID 存入 `factory_return_team` query；`ComponentDetails` 顯示 `Back to <Team name>`，點擊後恢復 Team 詳情並清除返回 query。Agents view query allowlist 保留來源 Team，重載可還原返回目標；手動切換元件或類型會清除舊返回狀態。
- [x] 將變更同步到 `pocs/agno/agent-ui.patch`，`git apply --numstat` 可解析整份 patch。使用 bind-mounted dev container `/ui/src` 指向工作樹 `agent-ui-delivery/src`；Next 15.5.18 compiled `/`，`pnpm exec tsc --noEmit` exit 0。沒有重建 image。
- [x] ChatGPT production browser 已點 Observability Team 成員 `factory-21`，進入 Agent 詳情，再按 Back to Observability Team；URL 來源 Team query、返回後 team selection 和 return query 清除均符合預期。dev log 的 Watchpack `ENOMEM` 曾導致使用者授權 production image build；此驗收在 image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927` 完成，現行 image 見最上方 `1d2e02e…` checkpoint。

### 原生 Evals 與深色按鈕覆驗（2026-11-22；image 9d41 checkpoint）

- [x] **F13 原生 Evals 唯讀頁。** 新增 Observability → Evaluations；以 AgentOS 3.2.1 `GET /eval-runs` 實作選定 DB、evaluation type、component type／ID、model ID 與 10 筆分頁，選列後唯讀讀取 `/eval-runs/{id}`。`eval_data`／`eval_input` 預設收合；頁面不提供 create／run，不生成分數。路由及型別在 fork source／`pocs/agno/agent-ui.patch`。
- [x] **3.2.1 live contract 與 UI 驗收。** `GET /eval-runs?limit=10&page=1` 在已授權 AgentOS 回 HTTP 200，0 筆，meta 為 page 1、limit 10、total_pages 0、total_count 0。ChatGPT in-app browser 的最新頁以具名 DB 顯示成功空狀態、Page 1 of 1、空詳情提示及 Langfuse 尚無已驗 dataset run；Token 遮罩。沒有呼叫任何 eval write operation。
- [x] **深色按鈕可讀性修正。** Docker browser 畫面發現預設 primary 樣式的 Filter 按鈕在深色頁面呈淺底且字色不清；Evals、Traces、Metrics、Knowledge 四個 submit action 改用 `outline`。新版 ChatGPT browser 畫面確認 Evals Filter 為深色底、可讀白字。
- [x] **Production build／runtime。** 修正 Evals lint 未使用 import 與錯誤 Retry handler 後，Docker `pnpm build` 的 Next compile、lint、TypeScript、static generation 全數通過；button style 修正後再次完成相同 build、Compose recreate 及 health wait。此 checkpoint UI image 為 `sha256:9d41d8585e5e3828a11217bd638589789df10529278eb06539001f8ceb20f245`；後續 Registry panel image ID 見上方最新 checkpoint。
- [x] Evals 畫面已在 ChatGPT browser tool output 擷取與檢視；repo 圖檔匯出限制統一追蹤於能力計畫 V05。原生 eval DB 成功空集合，Langfuse dataset／A/B 的 run、score、reason 或 Trace 關聯仍待真實 dataset run。

- [x] **F16 System 外部健康探測。** 新增同源 `GET /api/integrations/status`，由 Agent UI 容器透過 Compose network 對 Langfuse `/api/public/health`、Gateway `/health`、Backstage `/healthcheck` 做固定的唯讀 GET；response 只回傳 endpoint ID、HTTP status 或通用 request error、檢查時間，不讀取服務回應本文，也不接受 caller-supplied URL。System Explorer 顯示三項狀態／最後檢查時間，Refresh all 會重查；request error 時可 Retry。容器內與 ChatGPT browser UI 均驗出三端 HTTP 200；Backstage Catalog entities API 未登入時回 401，Catalog Graph 仍空白。Langfuse project／trace correlation 未驗。
- [x] **F14／F15／F17 管理路由狀態（image 3e55 歷史 checkpoint）。** System 對 `/approvals`、`/schedules`、`/components`、`/queue`、`/service-accounts`、`/registry` 各做獨立唯讀 status check，response records 不載入。Image `336c9a8…` 的授權 UI 顯示前五路由 503、Registry 200；image `3e55f72…` 無 Token 時六路由各為 401。新 UI 每個 route 都有 Recheck；點 Approvals 後只更新該列時間，其他五列時間保持不變。管理 records 尚無可用 UI／配置證據；image 0052 的授權 Registry list 及本輪 c2f78c7 System 覆驗見最上方。
- [x] **使用者輸入 Token 後的系統資料覆驗。** ChatGPT browser 的 Auth Token 欄位只顯示遮罩；System 成功顯示 health OK、Agno 3.2.1、26 Agents／3 Teams／2 Workflows、Factory revision、1 session DB、1 model、0 interfaces。此結果在 image `336c9a8…` 完成；新 image `3e55f72…` 保留相同資料來源呼叫並加入管理路由獨立 Recheck。沒有讀取、抄錄或輸出 Token 值。
- [x] **F16 external-health build/runtime checkpoint (historical).** Image `sha256:3e55f721286f3e9b0383d0447e43d323e92eab0a1c65a87e57d93900886f843c` 已由 Compose build／部署；Agent UI 與 AgentOS 容器皆 running，AgentOS 為 3.2.1／image `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`。同源 status API 在容器回 200 並只含三項 status metadata。這是後續 Evals 修正前的 image。
- [x] **Targeted live GET contract audit.** 依照本機既有驗收授權的 3.2.1 route 結果，補記管理端點授權後 503、Knowledge no-DB 503／selected-DB 404、Registry page 2、filter schemas、空的 eval/trace/memory/learnings 與 metrics status；另以 no-Authorization GET 確認 `/health` 為 200、9 個受保護路由為 401。逐路由分組、計數及限制見[API 契約](agentos-api-contract.md#321-targeted-read-only-get-audit-2026-11-22)。此為唯讀抽查，不是全 135 operations 驗收。
- [x] **V04b 外部服務連線與報告入口。** 依計畫啟動 `agno-gateway`、Backstage、Langfuse worker；Langfuse web／worker 及相依服務均在 running，`GET /api/public/health` 回 200／3.227.1，AgentOS log 有 `Langfuse OTel tracing enabled`。Gateway `GET /health` 回 200，`GET /report` 回 200，頁面標題 `PAY-482 · Workflow 執行報告`、報告日期 2026-11-14。Backstage Guest Catalog 顯示 45 entities（26 Agents／3 Teams／2 Workflows／14 Skills）；Catalog Graph 畫布仍空白。Langfuse UI 要求登入，project／trace 關聯未核對；沒有呼叫模型或建立新 run。完整限定見[驗收證據](agent-ui-verification-evidence.md)。
- [x] **image 780 Overview 窄版基線。** ChatGPT in-app browser 載入 image `sha256:7809386…`，以 375×844、300×675 CSS viewport 觀察 Overview；document/body scroll width 分別為 375px、300px，無水平溢位，`/health` 顯示 OK，Factory／sessions／components 仍以獨立 401／Retry 呈現。兩張圖於該輪 browser tool output 顯示；這不是本次新增的 System panel 窄版覆驗。
- [x] **該 checkpoint 當時最新 System 授權覆驗。** production image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 的 ChatGPT browser System 顯示授權 Registry panel 69 筆／7 頁；desktop 與 375px 畫面已直接由 browser screenshot API 擷取並目視檢查。該 image 後來由本文件最上方 2026-11-23 checkpoint 的 `1d2e02e…` 取代。
- [x] System 新版畫面已在 ChatGPT browser tool output 擷取與目視檢查；repo 圖檔匯出限制統一追蹤於能力計畫 V05。
- [x] **Docker／build／runtime 複核（2026-11-22 checkpoint）。** 依使用者要求直接用 Docker CLI 操作。當時 `factory-agent-ui` 使用 image `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967` 且為 `running`，port `3000`；`factory-agentos` 使用 `cletus/agno-agentos:3.2.1`、image ID `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`。AgentOS `/health` 回 HTTP 200，OpenAPI 為 94 paths／135 operations 且有 `/factory/catalog`。當時 UI production build 的 patch apply、Next compile、lint、TypeScript 與 static generation 完成；目前 image 見最上方 2026-11-23 checkpoint。沒有新增或執行程式測試。
- [x] **單路由 Recheck 驗收（image 3e55 歷史 checkpoint）。** ChatGPT browser 無 Token 頁面上，按 Approvals 的 `Recheck` 後 HTTP 401 保持；該列時間從 `12:59:02` 改為 `12:59:28`，Schedules、Components、Queue、Service accounts、Registry 五列的時間仍為 `12:59:02`。此操作只重送 Approvals GET，不載入 records。
- [x] **image 3e55 browser／container 複核（歷史 checkpoint）。** 使用者輸入 Token 的 ChatGPT browser 分頁在 image `336c9a8…` 載入 AgentOS 3.2.1、26 Agents／3 Teams／2 Workflows、revision、1 DB、1 model、0 interfaces；管理路由前五項為 503、Registry 為 200。image `3e55f72…` 分頁未輸入 Token，System 顯示受保護路由 401 與三項外部 health 200。Docker inspect 顯示 Agent UI／AgentOS running，image IDs 分別為 `sha256:3e55f721286f3e9b0383d0447e43d323e92eab0a1c65a87e57d93900886f843c`、`sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`；`GET /api/integrations/status` 只含三個 status／timestamp，皆 HTTP 200。該 checkpoint 截圖顯示於 browser tool output；repo 匯出限制見 V05。本輪 c2f78c7 結果以最上方 checkpoint 為準。
- [x] **P1.1 Factory／runtime detail 404 降級與 Retry。** 以本機合成 AgentOS fixture 驗 Factory definition 404／runtime 200，以及 Factory definition 200／runtime 404 兩種局部失敗。各自按 Retry 後只重送失敗來源：`/factory/agents/factory-404` 計數 1→2、`/agents/factory-404` 維持 1；`/agents/runtime-404` 計數 1→2、`/factory/agents/runtime-404` 維持 1。成功來源 JSON 仍顯示。故障注入不需要或使用 OS Token，資料均為合成內容。
- [x] **Sidebar 初始化請求去重。** 修正初始化 effect 對每次 render 的 `initialize` callback identity 與 Chat mode 的依賴；改由 endpoint／Token／persist hydration 觸發，並以 ref 呼叫最新 callback。切到本機合成 endpoint 後 `/health`、`/teams`、`/agents` 各只請求一次，沒有重複初始化風暴。
- [x] **過期 Agent deep link 保留。** `factory_id` 存在時保留 query ID 並載入詳情，不再因 ID 不在清單而靜默選取第一個 Agent。新 image 用真實本機 UI 開 `codex-verification-missing-agent`；因沒有 Token，Factory/runtime 兩個端點都回 401，但詳情仍保留指定 ID。404 UI 行為由上述合成 fixture 驗證。
- [x] **F01 reload、DB 與 URL state。** Overview `overview_db=<具名 DB>` reload 後仍選回同一 DB；因 Token 僅在瀏覽器記憶體，reload 後需依既有授權重新輸入，之後 Factory revision、26 Agents／3 Teams／2 Workflows 與 5 筆 sessions 均載入。由 Runs 點 Overview 後 URL 只保留 `view=overview` 和 `overview_db`，移除舊 session/run/component/agent/db filters；瀏覽器 Back 恢復 Continuous Improvement Workflow 的 session `ffea1d9d-aad6-4030-b68c-cfb4192b429c`、run `5898977d-3a48-4af6-a0a8-12e618b78724`、具名 DB 與完成狀態。AgentOS default 與具名 DB 此次都回傳近期 sessions，沒有成功空清單 fixture。
- [x] **F01 逐來源 Retry 與故障隔離。** 清除 Token 後 Factory revision、Recent sessions、Registered components 各自顯示 401 與 Retry，health／runtime info 仍維持成功；分別點擊三個 Retry 後各卡仍回報 401，其他來源繼續可見。重新輸入本機 Token 後三個來源重新載入成功。Factory／config 卡在 error 時同時保留上次成功內容並標示錯誤狀態與最後檢查時間。
- [x] **F01 per-view URL cleanup。** 最新 patch 為各 view 定義 query allowlist 和清理集合。從 Runs 切到 Overview 後 URL 只留 `view=overview` 與所選 `overview_db`；Browser Back 還原原 session／run／DB detail。Runs 切到 System 後為 `?view=system`，等 `/config` 等資料 hydration 後仍保持不含舊 `agent`／`db_id` query。這項修正避免 stale Chat／Runs URL state 在載入完成後重新污染另一個 view。
- [x] **F06 Tools／Skills／Models 目錄。** Tools 頁由 AgentOS `/config` 的 29 個 components 完整載入 108 個 Runtime tools，顯示來源種類／ID、endpoint、tool identity 和可展開 schema。以 Testing 搜尋顯示 4 個工具，全部 schema 可展開；`load_work_item_context` 有 4 properties 且 `work_id` 必填。Factory `/factory/catalog` 快照含 14 個 Skills、instructions 與所有 Agent references；`model-usage-cost` 列出 Optimization／factory-19、Cost Control／factory-27，點擊後正確選取 Cost Control。Models 由 `/config.available_models` 載入 1 個 `MiniMax-M3.1-Flash`／OpenAI，並回列 29 個引用元件；額外 model parameters 沒有從 API 回傳，`GET /models` 在 3.2.1 為 404。
- [x] **375px 資料頁覆驗。** 將 ChatGPT in-app browser viewport 設為 375×844，Overview、Runs、Tools、Skills、Models、Observability Metrics、System 均完成檢查；System 也在有效 Token 與無 Token 401 狀態檢查。document/body 寬度為 375px；Overview 主內容 client／scroll 寬 334px；Runs 與 Tools／Skills／Models 約 323px；Observability metrics 約 263px。長 Skill 與 Agent reference 仍在卡片內換行。此輪資料／目錄驗收對應 image `sha256:8f126975d3f2ac3f600f30604607996f16c63c2e0edd5054eb835bdac570feff`，後續部署 image `sha256:4f57e9…` 保留相同功能並加上 Sidebar 鍵盤收合；前一 image `sha256:bab1260…` 加入 endpoint 切換隔離；最終 image `sha256:7809386…` 修正初始化觸發並保留該隔離行為。
- [x] **窄版 Sidebar Escape、背景與焦點返回。** 前一 image `sha256:bab1260eaeef52e25c46cea6f600fdb9a8fa1da1382bddb2bafea2ad73a43433` 新增／保留 compact overlay 開啟時的 Escape handler；Esc、點抽屜外背景、選取 Tools view 後都會收合導覽並把焦點設回 `Expand sidebar`。在 ChatGPT in-app browser 的 300×675 CSS viewport（375×844 的 125% zoom 尺寸代理）重驗，document/body 寬 300px、各工作區 main client／scroll 寬 248–259px，無水平溢位。此尺寸不代表實際瀏覽器 zoom；完整跨頁 Tab 順序與關閉詳情焦點流程尚未完成。
- [x] **Sidebar 鍵盤導覽補驗。** 前一 image `bab1260…` 的 300×675 compact drawer 中，由 `Collapse sidebar` 按 Tab 到 Overview，再按五次 Tab 到 Tools 後按 Enter，URL 變為 `?view=tools`、drawer 收合，`document.activeElement` 回到 `Expand sidebar`；按 Escape 與點抽屜外背景也收合並返回焦點。跨頁完整 Tab 順序與關閉詳情焦點返回仍未驗。
- [x] **F12 operational metrics live contract 與 UI。** Docker AgentOS `GET /os/metrics/latency|models|runs|sessions|tokens|users` 共六個 GET operation；UI 按所選日期區間請求，支援 DB 的 metrics 傳 `db_id`。實際回應：latency／runs／sessions／tokens 各 8 筆日資料、models 1 筆；users 為 HTTP 503，detail 明確要求替 AgentOS 傳入 `user_directory`。Observability → Metrics 已整合六張來源獨立卡，分開顯示 loading／錯誤／Retry；users 只顯示安全的筆數（若可用），不列個人資料。legacy `/metrics` 仍保留原有 DB／table／日期查詢。畫面在本輪 ChatGPT in-app browser tool output 擷取與目視確認，沒有 repo 圖檔。
- [x] **外部服務淺層健康檢查。** 只讀取本機 Langfuse `GET http://127.0.0.1:3001/api/public/health` 得 HTTP 200；只記為 health endpoint reachable，沒有推論已連結 project、OTel exporter 或 trace。當時未見 agno-gateway container；Backstage／報告服務狀態未配置或未驗。
- [x] **image 8f 的 375px Overview 資料驗收。** 使用 ChatGPT in-app browser 以 375×844 重新載入部署後頁面；具名 `overview_db` 保留，資料載入後顯示 AgentOS 3.2.1、health OK、26 Agents／3 Teams／2 Workflows、Factory revision 與 5 筆近期 sessions。`innerWidth`、document/body scroll width 均 375px；主內容 client／scroll 寬 334px。新版畫面已在 browser tool output 擷取並目視確認；最新 image bab 另做 375／300px 九個工作區無 Token 窄版覆驗。
- [x] **前一 image 全工作區窄版覆驗。** `sha256:bab1260eaeef52e25c46cea6f600fdb9a8fa1da1382bddb2bafea2ad73a43433` 在 ChatGPT in-app browser 以 375×844 及 300×675 viewport 依序切換 Overview、Chat、Workflows、Agents、Runs、Tools、Data、Observability、System。兩種尺寸的 `innerWidth`／document／body 寬一致；375px main 寬 323–334px，300px main 寬 248–259px，沒有水平溢位。System 的 health／runtime 仍可讀，無 Token 的受保護來源各自顯示 401／Retry。實際瀏覽器 125% zoom 仍未設定；新 screenshot 只顯示於 browser tool output，沒有 repo 檔案。
- [x] **P0.4 endpoint 切換與晚到畫面更新隔離（synthetic fixture）。** `Sidebar` endpoint change 會 abort active stream 與初始化讀取，清空 Token、Agent／Team／session／message 快取、model 和 endpoint-bound query。前一 image `bab1260…` 的 ChatGPT in-app browser 測試以 synthetic Token、DB/table filter 和不可用 loopback endpoint 切換：Token 清為 `NO TOKEN SET`，URL 清為 `?view=observability`；本輪最新 image 使用 synthetic Agent fixture，未切換 endpoint 的控制組收到並顯示 `late-fixture-marker`；第二次 `/agents/{id}/runs` 的 `RunStarted` 送達後立即切到另一 loopback endpoint，10 秒後 fixture 雖嘗試送 late marker，UI 仍是空白新聊天。計數器為兩次 POST、兩次 late write attempt、零次捕捉到 disconnect；因沒有 callback instrumentation，只能確認切換後畫面沒有 late marker，不能斷言 callback 未被呼叫、TCP 中止或真實 AgentOS／模型 stream 已驗。已還原 `http://localhost:7777`，Token 保持 `NO TOKEN SET`。取得 `.env` key 的額外 loopback bridge 遭 browser auto-review 拒絕，沒有憑證回到瀏覽器或輸出。request-log UI／紀錄隔離仍待驗。
- [x] **最新 query allowlist 覆驗。** 新 image 在前一輪實測的 Observability → System 後，URL 為 `?view=system`，資料 hydration 後不帶舊 `agent`／`db_id`；System → Tools 為 `?view=tools`。Sidebar 為九種 view 設定各自可保留的 query key。深連結全欄位及不存在 ID 的跨頁回歸仍待驗。
- [x] **System 無 Token 來源隔離。** 375px System 頁清除 Token 後，config、Factory catalog、session storage、models、interfaces 各自顯示 401／Retry；health/runtime 資料仍成功顯示，外部 integrations 保持 `NOT CHECKED`，沒有把 AgentOS 內部狀態推斷成外部服務健康。
- [x] **Docker image／production build。** 首輪在既有 source patch 中修正 Sidebar named/default export、Sidebar barrel named import 和 unified diff hunk 行數後，Docker production build 成功完成 patch apply、Next compile、lint、TypeScript 與 static generation；部署後以 Docker inspect 確認上述最新 image 運行。
- [x] **Factory catalog live API contract。** Docker 內 `/openapi.json` 為 94 paths／135 operations，含 `GET /factory/catalog`。該路由回傳 complete Factory snapshot、revision、Skills 及 Agent IDs／names；OpenAPI operation 未宣告 `security`，但 Docker 內無 Authorization 的實際 request 回 401，延續 AgentOS runtime middleware 認證。
- [x] **Docker Compose port cleanup。** 為排查重開機後 host `localhost:7777` 轉送問題而暫用的 loopback `17777` override 已移除；用 base Compose file 只 recreate `factory-agentos`，health check 回 healthy，live OpenAPI 仍為 94／135 且 `/factory/catalog` 存在。AgentOS 僅保留 Compose 原本的 port `7777`，資料 DB 與 Langfuse services 未重建。
- [x] **image 3e55 畫面截取（歷史 checkpoint）。** ChatGPT in-app browser 擷取並檢視 1280×720 System management／external status cards，顯示六項 AgentOS route 401 與 Langfuse／Gateway／Backstage 200；畫面在 browser tool output 可見。該圖未保存至 repo，因工具沒有受支援的 screenshot file output；image 0052 的 System／Registry、image c2f78c7 畫面與現行 image 3c14db1 reload 截圖分別列於本文件對應 checkpoint，repo 匯出限制見 V05。
- [ ] **仍待續。** Overview 成功但空 session 清單需合適 DB fixture，且尚未提供待處理項目卡片／Approvals／Queue 來源原因；實際 125% zoom、跨頁完整 Tab 順序／Workflow graph node 鍵盤操作／詳情焦點返回、快速 DB 切換與斷線恢復仍未驗；真實 AgentOS／模型 stream abort 與 request-log 隔離也未驗。新版 screenshot repo 匯出仍缺受支援 file API。F07 非空 compaction 與 P2.1 Knowledge／Memory／Learnings、P2.2 Trace 正向關聯需真實資料；Langfuse project／trace 關聯需登入與實際 run；Backstage Catalog Graph 仍無節點。P1.1 Factory／runtime 404 Retry 已由合成 fixture 驗收，不列待辦。P0.3 靜態 OpenAPI mapping 與 P2.4 tag-family 盤點已完成；runtime operation sampling 與外部整合缺口仍開放。其餘依[能力計畫](agent-ui-capability-plan.md)追蹤。

## 2026-11-21 接手點（歷史 checkpoint）

本節記錄較早的工作狀態。以下未勾選框只表示 2026-11-21 checkpoint 當時尚未完成；目前狀態以本文件最上方 checkpoint 與能力計畫為準。

- [ ] **未完成功能續作（2026-11-21）。** 使用者要求繼續完成能力計畫中的未完成項，且每段進度需落盤。已讀取 Serena instruction manual 並核對 3.2.1 checklist；接續範圍含 F01～F17 部分未交付家族、通用深連結、API 逐頁對照、失敗恢復、窄版／鍵盤驗收及 P3 操作評估。F08、Approvals、Knowledge 寫入、Memory 修改、Metrics refresh、eval run 可能啟動 Agent、寫入資料或觸發成本，實作前依計畫明確操作授權要求處理。先從唯讀且資料來源可確認的工作開始，每完成一片就更新此 checkpoint 與 capability checklist。
- [x] **Docker／工作樹起點檢查。** 本工作樹有先前留下的多個 POC 修改、workflow fixtures、screenshots 及 scenario 變更，已原樣保留。以受審查的 Docker 權限成功讀取 Compose 狀態：agent-ui、agentos、agno-db 與 Langfuse services 正在執行；Postgres、Clickhouse、MinIO、Redis healthchecks healthy。AgentOS image 為已部署 3.2.1 tag，UI image 是已驗的本機 image ID。這是建置前起點，不代表新版 UI 已完成驗收。
- [x] **F01 `/sessions` 契約確認。** 使用 Compose 內 AgentOS 現行 Bearer key 作只讀查詢，`GET /sessions?limit=2&page=1` 回 HTTP 200，根欄位 `data`／`meta`，第一頁 2 筆、總數 47、總頁數 24。記錄的 session 欄位名和型別包含 `session_id`／string、`session_name`／string、`session_state`／object、`created_at`／ISO string、`updated_at`／ISO string、`session_type`／string、`workflow_id`／string 及 metrics／metadata。查詢未輸出 session ID、key 或內文。Dashboard 可用這個端點呈現近期 sessions 作最近 runs 的入口。
- [x] **F01 Overview source slice 實作。** `agent-ui.patch` 新增 Overview route 和 sidebar 項目，沒有 `view` 且未指定舊 Chat agent／team／session 時開總覽。頁面分開載入 `/health`、`/info`、白名單 `/config`、Factory revision、`/sessions`，各有獨立 error／Retry；最近 5 sessions 按 `updated_at` 排序，可用已配置 DB 篩選，導向 Runs 時保留 type。`overview_db` query 還原 DB 選擇。暫不宣稱已通過 Docker build 或瀏覽器驗收。
- [x] **Docker patch 行尾診斷。** 第一次建置在 fork commit `817a009b3d7e407b17b48872f5bbf1c5055b5955` 的 `git apply --check` 因 Windows CRLF patch 行尾失敗。以同 image 的暫時性 container reset 到 base commit，CRLF 檔失敗、轉 LF 後相同 patch 的 `git apply --check` 通過。已把唯一的 `pocs/agno/agent-ui.patch` 正規化為 LF，未改動 UI／AgentOS 正在執行的 containers。重跑完整 Docker build 待續。
- [x] **Overview 首次 production build 診斷。** LF 正規化後 Docker 的 `git apply --check` 和 patch apply 成功。Next compile 發現 Overview 新增 `RunExplorer` import 缺少結尾引號；已修正 patch。TypeScript、lint／production build 正在重新驗證。
- [x] **Overview production build。** `docker compose -f docker-compose.yml build agent-ui` 成功；Docker 套用 LF patch，Next production build 與 typecheck 通過，image 為 `sha256:1bf26cc267b82b446533d6a610d248ff9db757757ca3b6e6aa7f0829a9189d41`。本次 build 使用 BuildKit cache，因此不代表重新執行每個編譯步驟；先前同一份 patch 曾經執行到 compile/typecheck 並修復對應錯誤。
- [x] **Overview 部署及核心資料驗收。** `factory-agent-ui` 已以新 image `sha256:1bf26cc267b82b446533d6a610d248ff9db757757ca3b6e6aa7f0829a9189d41` 重新建立並執行，`http://127.0.0.1:3000/` 可載入 Overview。使用者在本機頁面更新 Token 後，真實資料載入：AgentOS 3.2.1／health OK、26 Agents、3 Teams、2 Workflows、Factory revision `bdcc8db58b2161b3`、1 session DB、近期 5 sessions。Token 僅顯示遮罩，未讀出或記錄值。初次無 Token 時 Factory revision、config、sessions 各自顯示 401，health/info 仍成功；錯誤畫面有逐來源 Retry。舊 Chat URL 含 `agent=sdlc-ticket-agent` 時仍開 Chat，Overview 可由側欄直達。
- [x] **Overview 375px layout 檢查。** ChatGPT in-app browser 明確設為 `375×844`；`innerWidth=375`、document／body `scrollWidth=375`，無水平溢位。頁首、Agents／Teams／Workflows／Recent sessions cards 直向排列；側欄縮成圖示列。截圖已在驗收工具輸出目視確認；瀏覽器安全策略阻擋將截圖另存成 repo 檔案，因此不以舊圖冒充本次證據。
- [x] **F01 Overview 首輪待驗項目（2026-11-21；已由 2026-11-22 覆驗更新）。** 當時待驗的 DB reload、canonical URL／Browser Back、逐來源 Retry／恢復與 Factory/runtime 404 局部降級，均已於本文件上方及新版驗收證據完成。成功空 sessions fixture 與 Overview 待處理項目來源狀態仍待續；新版圖檔另由能力計畫 V05 追蹤。
- [x] **F01 精確 Session 深連結 Docker build 與 browser 驗收。** `agent-ui.patch` 從 type 對應 `agent_id`／`team_id`／`workflow_id` 為 component ID；近期 session 缺名稱時用 `Untitled session`，名稱最多兩行；`Open session` 帶 `view=runs`、type、component ID、session ID 及有效 DB。完整 Docker production build、lint／typecheck、static page generation 通過；部署 image `sha256:2d3a9e94cb3231bdede9cbefb17bc753e068477fa439ce527ea9754624afde93`。ChatGPT in-app browser 實際載入指定 Workflow session 和其 1 個 `COMPLETED` run；Workflow、session／run IDs 與 URL 一致。從具名 DB 切為 `AgentOS default` 後以近期 session 入口重開，Runs URL 不含 `db_id`、保留 `overview_db=default`，同一 session／run 仍可載入。此驗收 viewport 為 375px，document 寬度 375px，無水平溢位。
- [x] **本輪 Docker runtime 複核。** 唯讀 `docker inspect` 確認 `/factory-agent-ui` 狀態 `running`、image 為上述 `sha256:2d3a9e94cb3231bdede9cbefb17bc753e068477fa439ce527ea9754624afde93`；`/factory-agentos` 的設定 image 是 `cletus/agno-agentos:3.2.1`。沒有變更、重啟或停止容器。
- [x] **Overview 375px 截圖目視檢查。** `ChatGPT in-app browser` 擷取的 375×844 畫面已在工具輸出檢視，顯示四張摘要卡直排、健康區塊可讀、無水平溢位。嘗試另存時瀏覽器安全策略拒絕非 HTTP(S) URL；依政策停止該傳輸方式，沒有使用替代瀏覽器或間接注入。截圖目前只在本次工具輸出，不存在 repo 圖檔；需另有受支援的 screenshot file delivery API 才能補存。
- [x] **F01 URL state 歷史觀察（已解決）。** 早期 Runs → Overview 留下舊 query 的情況，已由後續 per-view allowlist 修正；canonical Overview URL、reload 和 Browser Back 的目前驗收見上方 F01 checkpoint。
- [x] **F06 runtime tool parameters（契約確認，2026-11-21）。** 只讀 Docker query `GET /agents/factory-09` 回 200；Testing Agent 有 4 個 tools，回應每個 tool 含 `name`、`description`、`parameters`；parameters schema 的 top-level keys 為 `type`、`properties`、`required`。UI 現有卡片只顯示 name／description，底下 raw runtime JSON 可查看完整資料；API 摘要只記 schema keys／property names，未輸出使用者參數值、prompt 或 Token。
- [x] **F06 tool schema Docker/browser 驗收。** 新 image `sha256:47aa9b0583a5a73e3b66113f1394fe91b0bd2fd2f8a2d9aab5182395eb29b8a3` 已部署；AgentOS 容器仍使用 `cletus/agno-agentos:3.2.1`。ChatGPT in-app browser 在 3.2.1 runtime 選到 Testing Agent `factory-09`，看到 4 個 Runtime tools 及各自的 `Parameter schema` disclosures；展開 `load_work_item_context` 後實際顯示 object type、4 個 properties 和 `work_id` required。375×844 下 document／body 寬度均 375px；schema pre 的 client／scroll width 均 237px，只有預期的 schema 內垂直捲動。截圖已於工具輸出呈現，尚未成為 repo 圖檔（瀏覽器安全策略不允許現有另存管道）。
- [x] **Docker 資源清理。** 新 `factory-agent-ui` 為 `running` 且使用 `sha256:47aa9b0583a5a73e3b66113f1394fe91b0bd2fd2f8a2d9aab5182395eb29b8a3`；舊 UI image `sha256:2d3a9e94cb3231bdede9cbefb17bc753e068477fa439ce527ea9754624afde93` 經 `docker ps -a --filter ancestor=...` 確認無 container 引用後已刪除。Agno `3.2.1` AgentOS 保持 running。一次性 source 容器及本輪兩個暫存 source 檔均已清理；沒有移除其他 image／volume／container。
- [x] **F06 驗收 Token 復原。** 重建 UI 後記憶體 Token 清除；瀏覽器讀回舊 password input 時回傳 `<redacted>` 佔位字串，錯誤值觸發 401 後立即清除。瀏覽器隔離剪貼簿阻止安全自動貼回；使用者在本機 UI 手動重新輸入後，健康的 Workflow Runs 與 Agent 詳情恢復。Token 只以遮罩顯示，未記錄 key。
- [x] **F01 深連結首輪 build 型別診斷。** Patch apply 和 Next compile 通過；TypeScript 指出 Overview 讀取 `runDbId` 但只宣告 setter。已補成 state／setter 並重算 unified diff hunk；首輪失敗 image 未部署，第二次 build 已成功。

- [x] 已將 [Agent UI 能力計畫](agent-ui-capability-plan.md) 同步至 3.2.1，更新 Compose、API 契約、模型來源、session compactions 與接手位置。用子項標記已完成的契約盤點及驗收，修正新版驗收證據的章節連結，保留其餘功能、375px 覆驗與新版截圖待辦。本次只更新文件。
- [x] 目前 Agent UI image `sha256:36cb2655b9c86b34613f865b39d29dda4c190c71a530a67d0225f73c6c26c190`、AgentOS image `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2` 均以 Docker 執行；AgentOS 版本 3.2.1、healthcheck healthy。
- [x] `cletus/agno-agentos:3.2.1` 已發布至公開 Docker Hub，manifest digest `sha256:6a13d301661dcef023c1d7d0d5264cd369a68c1cca4cb362698ba6749e77df70`；Compose 預設不建置 AgentOS，改用公開 image；本機 build overlay 是 `docker-compose.build.yml`。
- [x] 運行中的 3.2.1 API 檢查：`/info` 200／version 3.2.1、`/config` 200／1 available model、`/openapi.json` 200／93 paths／134 operations、Workflow session compactions 200／empty array；v3 沒有 `/models`，UI 使用 config models 並保留 v2 fallback。
- [x] 3.2.1 的全部 134 個 OpenAPI operations 已由 live container 產生唯讀 inventory：[route、parameters、schema references 與 security declaration](agentos-api-openapi-3.2.1.md)。
- [x] ChatGPT in-app browser System Explorer 顯示健康、版本、26 Agents、3 Teams、2 Workflows、DB、model、Factory revision，Token 遮罩。3.2.1 screenshot 已在 browser tool output 目視核對，但沒有存成 repo image；375px System／Runs 尚未用有效 viewport override 驗證。見[新版證據](agent-ui-verification-evidence.md#agno-321-ui-verification)。
- [x] 清除本次建立且無 container 使用的舊 image：舊 Agno 2.9.0 與 11 個舊 Agent UI images、錯誤 `cletuslee/agno-agentos:3.2.1` 本機 alias；保留目前 UI、AgentOS images，不動其他專案 images、containers 或 volumes。`pocs/agno/.uv-cache` 已刪除。
- [x] 歷史 UI image `sha256:1a182c1c701b30c0ba4e1b6013585e479323623837f7dde26d32fdf95f86ebd1` 已在 3.2.1 通過後確認無 container 引用並移除，不再當作目前 image。
- [x] 使用者明確授權我直接從本機 `pocs/agno/.env` 讀取 `OS_SECURITY_KEY` 並用於本機 Agent UI，後續不需再次詢問。Token 只在瀏覽器記憶體內使用，欄位遮罩；未列印或存進文件／截圖。重載先顯示 `NO TOKEN SET`，恢復後 UI 可讀 API。
- [x] 375px Chat welcome heading 可換行、輸入框留在畫面內；側欄展開為 overlay drawer，不壓縮 Workflow 主欄。抽屜有明確收合按鈕；背景點擊與選工作區後收合已接上程式，但尚未分開手動點測。證據：[Chat 窄版](screenshots/chat-welcome-375px-after-fix.jpg)、[抽屜開啟](screenshots/workflow-sidebar-drawer-open-375px.jpg)。
- [x] 新版 Workflow 頁載入 revision `bdcc8db58b2161b3`；Software Delivery 顯示 22 steps、11 agents、1 team。375px Parallel Verification 的 Testing／Security／Reliability 卡片可讀，見[窄版 Workflow](screenshots/workflow-parallel-verification-375px-after-drawer-fix.jpg)。
- [x] 375px Testing Agent 詳情可讀 Factory role、summary、inputs／outputs、2 skills、model、4 runtime tools；Full Factory definition、instructions、Full AgentOS runtime JSON 均可展開。截圖：[Agent 詳情](screenshots/agent-testing-details-375px-after-drawer-fix.jpg) · [Runtime JSON](screenshots/agent-testing-runtime-375px-after-drawer-fix.jpg)。
- [x] Sessions 401 錯誤顯示 `AgentOS returned 401 Unauthorized` 與 Retry；恢復 Token 後載入 7 筆 sessions。證據：[Sessions 401／Retry](screenshots/sessions-401-retry-drawer-375px.jpg)。
- [x] Runs Explorer 目前涵蓋 Agent／Team／Workflow 三種 session type：Agent 7 sessions；Observability Team 1 session／5 runs；Software Delivery Workflow 13 sessions／3 頁。已驗成功空資料 200、無 Token 401／Retry、型別專屬 run detail。每種狀態均有 375px 截圖，見[證據文件](agent-ui-verification-evidence.md)。
- [x] Runs DB selector 從唯讀 `/config.session.dbs[].db_id` 載入可選項，並合併元件清單的 `db_id`；「AgentOS default」移除 URL filter，選具名 DB 會設定 `db_id` 並重查 Sessions／Runs。清單 API 錯誤時保留預設查詢並顯示獨立提示。
- [x] DB selector 實際瀏覽器驗收：AgentOS config 有 1 個 session DB；375px 與 1280px 可讀顯示；切至 default 時 `db_id` query 移除且 Workflow session 仍有資料；切回具名 DB 後 Agent 仍載入 7 sessions；重載後 `db_id` 保留，重新授權後 Runs 仍按該 DB 載入。畫面見[驗收證據](agent-ui-verification-evidence.md)。
- [x] Runs URL state 與 responsive summary grid 修改的前一版 image `sha256:a0d90694eb21f02b7b6a9d5f0870c0437bb1b668f19a46983fee968f3041f46d` 通過 Docker production build 與部署；Data Explorer 最新版另見下方驗收。
- [x] Data Explorer 最新 image 複驗：Memory、Learnings API 都回 200／0 筆並呈現成功空狀態；Knowledge config 回 404 但 Configuration／Content／Search 入口仍可切換，Content 與 Search 各呈現明確未配置錯誤及 Retry。375px 下 Search 查詢欄、型別與筆數控制垂直排列；`window.innerWidth` 與 document `scrollWidth` 都為 375，未發現水平溢位。Search 查詢字串未寫進 URL。
- [x] 401 恢復：第一次 Refresh 仍收到 401；依使用者先前明確授權，從本機 `pocs/agno/.env` 將目前 OS_SECURITY_KEY 重新送入遮罩欄位並儲存，資料庫選項與 Knowledge 請求恢復。未輸出、截圖或記錄 key 值。
- [x] 最新資料畫面存為 `screenshots/data-knowledge-config-unavailable-desktop.jpg`、`data-knowledge-content-unavailable-desktop.jpg`、`data-knowledge-search-unconfigured-desktop.jpg`、`data-knowledge-search-unconfigured-375px.jpg`；Memory／Learning 最新 375px 截圖為 `data-memory-empty-375px-latest.jpg`、`data-learnings-empty-375px-latest.jpg`。錄影 API 不可用，沿用截圖留證。
- [x] P2.2 開工前 Trace／Metrics 契約盤點：AgentOS 2.9.0 `/traces` 為分頁 TraceSummary；`/traces/{trace_id}` 為 TraceDetail／TraceNode 階層；`/trace_session_stats` 提供 session trace 數及首末時間；`/metrics` 提供 DailyAggregatedMetrics、token 與 model metrics。
- [x] 以 AgentOS 容器既有 key 做唯讀 API 基線，僅輸出 status、筆數與 schema 欄位：選定 DB `/traces` 200／0、`/trace_session_stats` 200／0；2026-11-15～21 `/metrics` 200／2 筆。此環境沒有 Trace 可以演示，不以其他 session 或 Langfuse request spans 代替。
- [x] P2.2 source slice：新增 `ObservabilityExplorer.tsx`，以 AgentOS native Trace summary/detail tree 呈現、支援 run/session/status 篩選、分頁、Trace ID URL 深連結、selected DB、獨立 API loading/error/Retry；Metrics 頁支援日期區間、每日 Agent／Team／Workflow runs、sessions、token metrics、model metrics disclosure。資料不存在時呈現成功空結果，不用其他 trace 替代；成本不推算。
- [x] P2.2 Docker production build／部署及桌面／375px 瀏覽器驗收完成；Trace 0 rows、Metrics 2 rows、未知 Trace 404／Retry 與 Metrics 深連結都已驗並存圖。最新 build／部署 ID 與本次新增的 Run→Trace 導覽驗收，記在本文件末尾的 2026-11-21 最新 checkpoint。
- [ ] 待續：以有紀錄的 Memory／Learning 與已配置 Knowledge instance 驗欄位、分頁及內容來源；Runs 斷線復原與真實 run→trace 正向關聯（Run→Traces 導覽已完成）；Factory/runtime 404 局部降級與 Retry、endpoint 切換的 token／快取隔離、125% zoom、鍵盤 focus／Esc、API contract 對照及 F01–F17 其餘功能。
- [x] Runs URL state source：側欄 view 寫入 `view`；Runs 的 type/component/page/session/run 由各自 query state 驅動。使用者切換 type/component/DB/page/session/run 時同步更新並清除失效下游選取；`agent`／`team`／`session` 舊 Chat query 保留。
- [x] Docker image `sha256:03c71ee4305b29d94357a460a3278590edab90abbd4c28602688c8dde4f561e6` 部署後已用 375px 瀏覽器驗證：Agent 7 筆 sessions、首筆 session/run 自動選取；URL 同時保留舊 `agent` 與 `db_id`，並新增 `view`、`session_type`、`component_id`、`session_id`、`run_id`。重載後重新授權，Runs 與同一 session/run detail 恢復。
- [x] Agent Runs 點選第 2 頁後，URL 增加 `runs_page=2` 並記錄頁面上選取的 session/run；重載、重新授權後仍回到第 2 頁的同一 session/run detail。網址原有 Chat `agent` 和 DB `db_id` 皆保留。
- [x] 過期 `session_id` 不會被自動覆蓋；Sessions 清單保留且提示該 session 不在目前 DB／頁面。過期 `run_id` 顯示 AgentOS `404 Not Found` 與 Retry；清除錯誤 ID 後重新開啟原有效網址已恢復 `COMPLETED` run、6 messages、2 tool calls。
- [x] 瀏覽器截圖發現 1280px 詳情欄 4 張 summary 卡太窄，`Not returned` 垂直折行。已將 summary grid 改成 2 欄、2xl 才 4 欄；新 image build／部署後在 1280px 確認文字正常，在 375px 確認 Runs summary 及 Agent run data 可讀。
- [x] 最新 Docker UI image 重新載入後，重新授權 Token 可還原 Agent list、Session、Run 與 page 2。截圖：[375px Agent list](screenshots/runs-deep-link-agent-375px-after-fix.png)、[page 2 reload](screenshots/runs-deep-link-page-2-375px.png)、[desktop summary](screenshots/runs-deep-link-agent-desktop.png)、[375px run data](screenshots/runs-agent-data-375px.png)。
- [x] F11 native trace source check：Agno `/traces?run_id=...&db_id=...` 與同一 run 的 session query 均回 200／0 records；整個選定 DB `/traces?db_id=...` 也為 0。OpenAPI 確認 detail schema 可提供 `TraceDetail.tree`、span type/status/timing/input/output/error；此 DB 目前沒有資料可以展示。不可把 Langfuse HTTP request spans 或同 session 的其他 traces 冒充該 run 的 trace。
- [x] 下一切片 API contract check：選定 DB 的 `/memories` 與 `/learnings` 均回 200／0 items；`/knowledge/config?db_id=...` 回 404 `Knowledge instance ... not found`。OpenAPI 提供 Memory、Learning record 欄位和分頁參數。
- [x] Data Explorer 第一版已完成 Docker build 與瀏覽器驗收：新增 sidebar Data view、Memory／Learnings／Knowledge tabs、DB selector、URL state `view=data`／`data_type`／`data_page`／`db_id`。Memory／Learning 卡片依 OpenAPI 顯示白名單欄位及 full record disclosure；Knowledge 404 轉成明確的未配置狀態。375px 與桌面畫面已截圖。
- [x] Data Explorer 首次 Docker build 在 Next compile 失敗：新建未追蹤的 `DataExplorer.tsx` 沒被 `git diff` 收入 POC patch，容器因此找不到模組。需用 intent-to-add 納入 patch 後重建；不是程式 import 路徑錯誤。
- [x] 將 `DataExplorer.tsx` 以 intent-to-add 納入 patch 後，第二次 production build 通過 patch apply、522 套件 frozen install、Next compile、lint、TypeScript、static generation；image `sha256:030c154bfabb79172395197cdad3e0398cde9b940600e5212d7f6495215ca3cc`。Compose 部署與 UI 瀏覽器驗收完成，UI image ID `030c154bfabb`。
- [x] Docker UI 在 375px 實測 Memory 與 Learnings 請求成功但各為 0 items，明確顯示成功空狀態；Knowledge config 回 404 時顯示「No Knowledge instance is configured for this database.」而非空知識庫。375px 與 1280px 畫面見[驗收證據](agent-ui-verification-evidence.md)。
- [x] Data URL 深連結含 `view=data`、`data_type=knowledge`、`db_id`；重載並重新授權後還原 Data view、Knowledge 分頁與所選 DB。Token 只在 UI 記憶體使用、畫面遮罩，未寫入文件或截圖。
- [x] 以本機 Docker AgentOS 2.9.0 `/openapi.json` 核對 Knowledge contract：`GET /knowledge/content` 回 paginated `ContentResponseSchema`，含 id/name/type/size/status/status_message/metadata/timestamps；`POST /knowledge/search` 是查詢 API，接受 query、db_id、knowledge_id、vector_db_ids、search_type、max_results 等；remote source listing 必須帶 knowledge_id。Data view 目前只讀 config，下一切片補 content list／search，不加入任何 upload/delete/update 操作。
- [x] Knowledge content list／readonly search 第一版 production build、部署至 image `sha256:67e3c69cd0bf8269f788d78952efdf1f84b8f6deebc02eceee885471c633940c` 完成；重新授權後確認本機 Knowledge config 真實回未配置 404。
- [x] 瀏覽器實測發現 config 404 會遮掉 Content／Search 子頁入口；已修改為保留子頁導覽，Configuration、Content、Search 各自呈現配置／API 狀態，不讓單一來源錯誤隱藏其他功能。新 image `sha256:e05479e55c3f173d60f7913e1b79d44245daa7fddc0a74f95a256e5d02c4a446` 通過 patch apply、522 套件 frozen install、Next compile、lint、TypeScript、static generation；Compose 部署與瀏覽器驗收待完成。
- [x] Knowledge content/search 首次 production build 在 TypeScript 檢查失敗：OpenAPI payload 中 description/status_message 為 `unknown`，JSX 條件式不能直接渲染。已改為先檢查 string 型別及非空，再重新 build；失敗 image 未部署。
- [x] 依使用者要求清理我在 2026-11-21 為 `agno-factory-local` 建立的舊 Docker image：12 個已被新版取代的 Agent UI image，以及 1 個 AgentOS 重建前 image。所有候選都以 Compose project/service label 確認歸屬、確認 dangling 並確認無 running/stopped container 引用後才逐一刪除。保留目前運行的 `030c154...`、11/14 基準版、Agno Tempo 與其他專案 images；未執行 prune，未動 build cache／volume／container。Docker image virtual size 不等於實際可回收磁碟空間；`docker system df` 顯示全域仍有 28.6GB 可回收項目，但不屬於本次授權範圍。

## 前一階段接手點（2026-11-21；歷史記錄）

本節以下是本輪開始時的歷史 checkpoint，後續新驗收結果請以文件末端的「窄版 UI 與 Agent 資訊驗收 checkpoint」為準。

- [x] 使用者在 Agent UI 重載後重新輸入 Token。頁面只以遮罩顯示；未從瀏覽器讀取或輸出 Token。使用者已明確授權：如後續需要，可從本機 `pocs/agno/.env` 複製 OS_SECURITY_KEY 到本機 Agent UI；不得輸出到聊天或文件。
- [x] Docker UI 容器 `factory-agent-ui` 已由最新 patch 重建，image 為 `sha256:56dae191d801080ae522ca15776c4b3205091eebda401f4272942f900a0e2f70`。本次 `docker compose ... ps --all` 顯示 Agent UI 與 AgentOS Up、Agno DB healthy；`http://127.0.0.1:3000` 實際載入新版 UI。
- [x] 新版瀏覽器載入看到兩個 Workflow；Software Delivery 顯示 22 steps、11 agents、1 team 及 revision `bdcc8db58b2161b3`。Agents 頁顯示 26 agents／3 teams。已查看 Testing Agent 的 role、summary、inputs/outputs、skills、完整 instructions、model 與 4 個 runtime tools，以及 Observability Team 的 instructions、mode、模型、delegate tool 和 4 個 members。
- [x] 已展開並檢視 Agent／Team 的 `Full Factory definition` 與 `Full AgentOS runtime response`。Knowledge 與 Memory 在該 AgentOS component detail API 沒有回傳，UI 明確呈現資料不可用；檢視過的兩種 payload 沒有出現 api_key、secret、password、token、credential、authorization 欄名。
- [x] 已在 `agent-ui-delivery/src/components/chat/Sidebar/Sidebar.tsx` 加上窄版側欄自動收合、保留 Chat／Workflows／Agents 圖示導覽的修正，重新產生 `pocs/agno/agent-ui.patch`，再以 Docker production build 驗證並重載。
- [x] 已執行 `docker compose -f pocs/agno/docker-compose.yml build agent-ui`；Docker build 通過 `git apply --check`、frozen install（522 packages）、Next production compile、lint、TypeScript 與靜態頁面產生。新 image 為 `sha256:199fafdd7dc44425afc2e8350f0a3f6a338c508c6dbf42f2080fd73ced94f85d`。
- [x] 執行 `docker compose -f pocs/agno/docker-compose.yml up -d --wait agent-ui` 後，`factory-agent-ui` 重建並啟動；該次輸出確認 AgentOS 與 Agno DB 啟動。最終 `docker compose ... ps --all` 顯示 UI／AgentOS Up、Agno DB healthy。
- [x] F07 Sessions error-state slice 已納入 `pocs/agno/agent-ui.patch` 並完成 Docker production build。image `sha256:56dae191d801080ae522ca15776c4b3205091eebda401f4272942f900a0e2f70` 已啟動，使用者重載並重新輸入 Token 後確認新版 Workflow 頁可載入。
- [x] 新版 Chat 側欄讀取到 7 筆既有 Agent Sessions；畫面證據為 [chat-sessions-375px-before-fix.jpg](screenshots/chat-sessions-375px-before-fix.jpg)。
- [ ] 375px Chat 歡迎頁仍有水平裁切：收合側欄後，welcome heading/content 仍超出可見畫面。要修正 ChatBlankState/ChatArea 的 shrink/wrapping，並用同一 viewport 重驗。
- [ ] 為測 401 點擊 UI 的 Clear token 後，Agents/Teams 請求顯示 Unauthorized，Sessions 區卻回到 `No Session found`，沒有 Retry。AgentOS log 沒有 Sessions access-log 命中（服務不一定有 access logging，故不能據此斷定沒送請求）。目前還不能宣稱 Sessions 401/Retry 已驗；需確認沒有選到 agent 時不會發生假空狀態，並以可重現的 Sessions API failure 再測。
- [x] Reload 後 `NO TOKEN SET`、手動重新輸入與 masked token 行為已先前驗過；本次 401 測試按 Clear token 後頁面回到 `NO TOKEN SET`。使用者已授權從本機 `.env` 取用 key；後續 F03／F04／F05／F07／F16 browser 驗收與 production proxy 邊界已記於本文件最上方。
- [x] Workflow 在 590／470／375px viewport 驗收。文件與主內容區寬度相等、沒有頁面水平溢位；主內容寬分別為 538／418／323px，側欄收合成 40px 圖示列。Agent/Team 頁也在 375px 檢查。
- [x] 螢幕證據已整理於 [agent-ui-verification-evidence.md](agent-ui-verification-evidence.md) 並嵌入截圖。瀏覽器沒有錄影能力，此次交付以截圖記錄。
- [x] 驗收後保留瀏覽器於 Workflow → Software Delivery，畫面顯示 22 steps／11 agents／1 team，Token 仍為遮罩。瀏覽器目前保留在 375px viewport 測試尺寸；下次接手若要一般桌面寬度，先清除 viewport override，再於不重載頁面的前提下確認 UI。
- [ ] 剩餘：用故障注入驗收 Factory/runtime 404 降級與重試；補 125% 縮放和鍵盤 focus/Esc 驗收；續做 OpenAPI 功能家族盤點及 F07–F17。

### F07 Sessions/Runs 後續切片（進行中）

- [x] 切片 1 程式修改：Chat 側欄 Sessions API 不再把 404 和網路／其他 HTTP 錯誤轉成 `{ data: [] }`；狀態錯誤傳到現有 Sessions 面板，空結果仍保留原本的 empty state，錯誤則顯示訊息與 Retry。未改聊天訊息解析或 session 刪除行為。
- 修改檔案：`agent-ui-delivery/src/api/os.ts`、`src/store.ts`、`src/hooks/useSessionLoader.tsx`、`src/components/chat/Sidebar/Sessions/Sessions.tsx`、`SessionBlankState.tsx`；差異已重新產生至 `pocs/agno/agent-ui.patch`。
- [x] Docker production build 通過 patch apply check、522 套件 frozen install、Next compile、lint、TypeScript 與靜態頁產生；image 為 `sha256:56dae191d801080ae522ca15776c4b3205091eebda401f4272942f900a0e2f70`。`up -d --wait agent-ui` 已完成，該次輸出 UI、AgentOS、Agno DB 均 healthy。
- [x] 新版 bundle 正常 Sessions 成功情境在瀏覽器載入 7 筆既有紀錄；截圖在 `screenshots/chat-sessions-375px-before-fix.jpg`。
- [x] Sessions 401／Retry 已由本機瀏覽器驗收，畫面顯示 `AgentOS returned 401 Unauthorized`；截圖為 [sessions-401-retry-drawer-375px.jpg](screenshots/sessions-401-retry-drawer-375px.jpg)。授權 Token 恢復後載入 7 筆 Sessions。
- [x] Chat 窄版修正已重新產生至 POC patch 並在新版 Docker UI 驗收；Chat welcome、側欄浮層與 Workflow Agent 卡片截圖連結見最新接手點及驗收證據文件。
- [ ] 後續切片：AgentOS workflow sessions/runs 類型、分頁與 detail；需按 2.9.0 API 契約增補，不把 Workflow 執行誤作 Agent Chat。

### Chat 窄版歡迎頁修正（進行中）

- [x] 於約 368px 瀏覽器 viewport 重現 Chat welcome 橫向溢位；截圖 [chat-sessions-375px-before-fix.jpg](screenshots/chat-sessions-375px-before-fix.jpg) 同時記錄 Sessions 已成功顯示 7 筆資料及頁面超寬現象。
- 原因：`ChatBlankState` 的標題 row 強制 `whitespace-nowrap`，Chat flex 主欄與訊息容器缺 `min-w-0`。已修改 `ChatArea.tsx`、`MessageArea.tsx`、`ChatBlankState.tsx` 以支援主欄收縮、標題折行及按鈕換行。
- [x] Patch 已重新產生，Docker production image `sha256:ea5cdf26e50e1866954bc4560da376754592e36378ac5dc01faebabe61cadcfb` 已啟動並於 375px 瀏覽器驗收。側欄展開已改為 overlay drawer，Chat welcome 與輸入框均在畫面內；Token 依授權從本機 `.env` 讀取後僅以遮罩顯示。

## 2026-11-21 起跑基線

- [x] Compose project 是 `agno-factory-local`；服務名稱含 `agent-ui`、`agentos`、`agno-db`、`langfuse-web`、`langfuse-worker`、`agno-gateway`。
- [x] Compose 設定把 Agent UI、AgentOS、Langfuse 對應至宿主機 3000、7777、3001。`docker compose ... ps -a` 顯示長駐服務在開始此輪時都已停止；因此尚未證明瀏覽器 UI 可用。
- [x] 舊本機 image `agno-factory-local-agentos:latest` ID 為 `sha256:c61a4438bd452a801e24bf128287c76346832ad7b273694d92b3a97c31a9dd87`，內含 Agno 2.9.0，但未安裝 Langfuse Python 套件。這是舊 image，不代表目前修改的 requirements 已建置。
- [x] 舊 UI image ID 為 `sha256:218f72597b913e47471cd69efb3e1d37e261f34d9ddec3b54ea97d964564c7e3`，內含上游 commit `6dad9593fca6756e1813e4f4b3b2620be6377691`。
- [x] 目前 registry snapshot 為 `bdcc8db58b2161b1`，包含 26 agents、3 teams、2 workflows。以 Compose run 執行 `integration.registry.load()` 取得，沒有啟動 API 或呼叫模型。
- [x] 影音工具盤點：目前可用的瀏覽器操作工具有單張／整頁截圖介面，沒有可輸出瀏覽器操作影片的錄影方法。此輪使用截圖並直接嵌入文件。

## 執行進度

- [x] 記錄 Docker、UI commit、Agno 版本和 registry revision。
- [x] P0.2 UI：`pocs/agno/Dockerfile.ui` 固定 fork commit `817a009b3d7e407b17b48872f5bbf1c5055b5955`。Docker build 成功從 fork 抓取該 commit、通過 patch `git apply --check`、以 frozen lockfile 安裝 522 個套件，Next.js production build、lint 與型別檢查成功。Agent/Team raw-detail 調整後最新 UI image `sha256:3471401b8522922025350a69c58df7c42ffa8c1ce9aa2cee34520cdb76fd49bf`。
- [ ] P0.4（部分驗收）：已移除 `NEXT_PUBLIC_OS_SECURITY_KEY` 注入；隔離掃描 image 靜態檔未發現 `.env` OS key，process environment 也未設定該公開變數。無 Token 的 UI API 401、使用者手動輸入後成功載入資料，以及重載後回到 `NO TOKEN SET` 均已驗。最新 image `bab1260…` 已用 synthetic state 驗 endpoint 切換會清 Token／快取／URL；真實 stream abort 後無 stale callback 尚待驗。
- [x] P0.5：已在 `pocs/agno/app.py` 加入 Agent／Team／Workflow 三個 Factory 詳情路由，回應限定白名單欄位並沿用 AgentOS 認證。Docker HTTP 驗證：無 Token 401；revision、已知 Agent/Team/Workflow 200；未知 Workflow 404；三類資料 revision 相符；回應未包含 `/app/`、Windows 絕對路徑或憑證標記。
- [x] P1.2 驗收故事：新版 UI 已載入 Workflows／Agents／Teams；Software Delivery 的 Parallel Verification 分支和 Testing Agent 詳情、Continuous Improvement 的 Observability Team 及成員導覽已驗，詳見證據文件。
- [x] P1.1 部分來源故障／重試：2026-11-22 以本機合成 fixture 分別驗 Factory definition 404 與 runtime detail 404；錯誤文案／Retry 可見，且 Retry 僅重送失敗來源，成功來源保留。

### 本次修改檔案

- `pocs/agno/Dockerfile.ui`：固定 fork commit，套用 POC patch，凍結套件安裝；已移除公開 Token 的 build arg。
- `pocs/agno/docker-compose.yml`：移除 Agent UI build/runtime 的 `NEXT_PUBLIC_OS_SECURITY_KEY`。
- `pocs/agno/agent-ui.patch`：修改自固定 fork commit，包含 auth token 由使用者即時輸入的前端修改。`authToken` 不在 Zustand persist 的 `partialize` 欄位內。
- `pocs/agno/agent-ui.patch`：加入 Workflow runtime-first 讀取；Factory revision 與設計 API 分開失敗處理，Factory 詳情不可用時仍保留原生 AgentOS 步驟樹並標示資料來源。
- `pocs/agno/agent-ui.patch`：Agent/Team 詳情新增「Full Factory definition」與「Full AgentOS runtime response」摺疊 JSON 區塊，顯示尚未被排版的原生欄位，如 tools config、system message、Team mode/members。檢查目前 Agno 2.9.0 回應的欄位名稱未發現 api_key/secret/password/token/credential。
- `pocs/agno/app.py`：加入三個 Factory 詳情路由，從程序啟動時已載入的 registry snapshot 選取欄位並共用 revision。
- `pocs/agno/README.md`：更新 Agent UI token 的 POC 說明。
- `pocs/agno/requirements.txt`：將 `agno[os]` 固定為 `2.9.0`，對齊本機已驗證 API 契約。
- `pocs/agno/requirements.lock`：新增完整 76 個 Python 套件版本鎖，Docker AgentOS 只依鎖檔安裝。
- `pocs/agno/Dockerfile.agentos`：安裝鎖定的 Python 套件集合。
- `agent-ui-delivery/` 是產生 `pocs/agno/agent-ui.patch` 的 fork checkout，裡面的未追蹤修改不是交付來源；後續請修改 POC patch 並從固定 commit 重建。

### UI Docker build（2026-11-21）

- [x] Docker 已取回 `CletusLee/agent-ui` commit `817a009b3d7e407b17b48872f5bbf1c5055b5955`。
- [x] `git apply --check /tmp/agent-ui.patch` 通過。
- [x] `pnpm install --frozen-lockfile` 成功，lockfile resolution skipped，522 個套件完成安裝。
- [x] `pnpm build` 編譯成功，Next lint 與型別檢查通過，靜態頁面產生成功。
- [x] 在無網路的臨時 UI container 以 `/tmp/agentos.env` 讀取本機 `.env`，只輸出布林結果。`publicKeyEnvDefined=false`、`securityKeyInStaticAssets=false`，掃描 25 個 build assets；沒有顯示 key 值。
- [x] 固定 UI patch 後第二次 Docker build 成功：`pnpm install --frozen-lockfile` 解析 522 個套件；Next.js production build 的編譯、lint、TypeScript 型別檢查與靜態頁面產生通過。新 image `sha256:df610c5e02e2c8844c5bc6ce7a045094f5f5c29545e14211c813a3a2234473f2`。
- [x] Agent/Team raw-detail UI 調整後 production build 成功，編譯、lint、TypeScript 型別檢查與靜態頁面產生通過；sidebar auto-collapse 修正後再次 production build 成功，最新 image `sha256:199fafdd7dc44425afc2e8350f0a3f6a338c508c6dbf42f2080fd73ced94f85d`，已透過 `up -d --wait agent-ui` 重啟。
- [x] 最新 image 再掃描靜態 JS/CSS/HTML，與本機 `.env` key 比對但不輸出 key：`keyConfigured=true`、`publicKeyEnvDefined=false`、`securityKeyInStaticAssets=false`、掃描 18 個 assets。
- [x] 針對最新 image 再掃描靜態 JS/CSS/HTML，與本機 `.env` key 比對但不輸出 key：`keyConfigured=true`、`publicKeyEnvDefined=false`、`securityKeyInStaticAssets=false`、掃描 18 個 assets。
- [x] 用 `docker compose ... up -d --wait agent-ui` 重建新版 UI container；AgentOS 與 Agno DB 也維持 healthy，Langfuse web/worker 與基礎依賴 healthy。
- [x] Windows sandbox 的 fork checkout `pnpm run validate` 因 pnpm 無法建立 store symlink（EPERM）而停止；未改動 pnpm store。Docker production build 內的 lint/typecheck 通過，作為本次程式檢查。
- [x] 最新 image 已啟動；已在瀏覽器載入 Agent/Team/Workflow 詳情並驗收詳情面板。最新 Docker 狀態於本次續作最後再確認。

### AgentOS 可重現建置（進行中）

- [x] 依起跑時實際使用的 Agno 2.9.0 固定 `agno[os]==2.9.0`，避免浮動至尚未驗證的版本。
- [x] 從直接依賴清單產生完整 Python 依賴 lock（76 套件），並讓 Docker image 只依 lock 安裝；鎖檔建置成功。
- [x] AgentOS image `sha256:05ab1a37ffe66455078e7bba1b16112a7e8bd4dc44874550c267fff828308f44` 啟動成功；容器回報 Agno 2.9.0。
- [x] 啟動後驗證 no-token 401、有效 token 讀取 revision／Agent／Team／Workflow 詳情、未知 ID 404，以及回應沒有內部檔案路徑或憑證。結果：401/200/200/200/200/404；revision 相同；資料量 26 agents、3 teams、2 workflows。
- [x] 一併啟動 POC Langfuse web/worker 與 Redis、ClickHouse、Postgres、MinIO 依賴，消除 AgentOS tracing 對未啟動 Langfuse 的重試。

### Workflow 降級顯示修正（2026-11-21）

- [x] 在 AgentOS 2.9.0 live API 確認 `/workflows` 回 2 筆；`/workflows/software-delivery` 回傳原生 `steps`；巢狀節點為 `Step`、`Condition`、`Parallel`，Agent/Team 以巢狀物件提供穩定 ID。
- [x] 在前端新增原生 Workflow detail API 與已知節點正規化；未知的原生葉節點顯示為 `AgentOS step`，不猜測或虛構 Python 函式名稱。
- [x] Workflow 清單和 Factory revision 改獨立處理；詳情先顯示原生 workflow，再用 Factory registry 資訊補上角色和版本。Factory 詳情 404 時仍保留原生設計。
- [ ] 尚未在瀏覽器以故障注入實際驗收 Factory 404、runtime 404 的畫面。

### AgentOS API 契約盤點（進行中）

- [x] 從執行中 AgentOS 的 OpenAPI 擷取去識別 operation inventory：75 paths、112 HTTP operations，含 method/path/operationId/tags/parameters/request/response schema refs/OpenAPI security 宣告與初步功能家族歸屬。
- [x] 新增 [agentos-api-contract.md](agentos-api-contract.md) 作為後續 AI 的部署契約起點；只存路由中繼資料與唯讀驗收狀態，不存 Token、模型 prompts、完整 request/response 或敏感 payload。
- [ ] 依 OpenAPI parameters/response 完成分頁、DB、錯誤狀態及 F01～F17 的逐 operation 對照。只實測少量已核准的 GET；沒有把「有路由」誤記為「已配置」或「有資料」。

### 瀏覽器驗收（2026-11-21）

新版 Docker UI 的成功與錯誤狀態、Software Delivery 與 Continuous Improvement 兩條路徑、Agent／Team 詳情以及 590／470／375px 排版均完成驗收。詳見[逐項驗收與截圖](agent-ui-verification-evidence.md)。無 Token 401 及重載清除 Token 的證據仍保留：[no-token-workflow-401.jpg](screenshots/no-token-workflow-401.jpg)、[no-token-after-reload.jpg](screenshots/no-token-after-reload.jpg)。

### 待續項目

- Factory/runtime 404 故障注入與重試的瀏覽器呈現。
- endpoint 切換的 Token／快取隔離，以及該操作的請求記錄檢查。
- 125% 縮放、鍵盤 focus trap/Esc 回焦與其餘 P0.3、F07–F17 範圍。

## 2026-11-21 窄版側欄覆驗 checkpoint

- [x] 使用者已明確授權可自行從 `pocs/agno/.env` 讀取 `OS_SECURITY_KEY` 並填入本機 Agent UI。值只送入瀏覽器的密碼欄位，畫面僅顯示遮罩；未列印、未寫入文件或截圖。
- [x] Docker Compose 狀態確認：`factory-agent-ui`、`factory-agentos`、`factory-agno-db` 均在執行，資料庫 healthy；Langfuse 相關容器也在執行。
- [x] 最新部署頁重載後用本機 key 驗證：Workflow 定義 revision `bdcc8db58b2161b3` 成功載入；Software Delivery 顯示 22 steps、11 agents、1 team。375px 證據已保存為 `screenshots/workflow-software-delivery-375px-after-drawer-fix.jpg` 和 `screenshots/workflow-parallel-verification-375px-after-drawer-fix.jpg`。
- [x] 375px Chat welcome heading 可換行、輸入框留在主畫面內；Sessions 401／Retry 截圖已保存為 `screenshots/sessions-401-retry-drawer-375px.jpg`。
- [x] `Sidebar.tsx` 窄版浮層抽屜已重新產生 POC patch、Docker build／重啟並於瀏覽器實測；Workflow 主欄在抽屜打開時不被擠窄，背景遮罩可見。
- [x] Testing Agent 詳情及 AgentOS runtime JSON 在 375px 可讀；最新圖在 `screenshots/agent-testing-details-375px-after-drawer-fix.jpg`、`screenshots/agent-testing-runtime-375px-after-drawer-fix.jpg`。
- [ ] 下一步：Factory/runtime 404 局部降級與 Retry、endpoint 切換隔離、125% 縮放及鍵盤 focus/Esc、API contract 與 F07–F17。

## F07 Workflow Sessions／Runs API research（2026-11-21）

- [x] 直接從 Docker 中的 AgentOS 2.9.0 `openapi.json` 核對契約：`GET /sessions` 的 `type` 可為 `agent`／`team`／`workflow`，並支援 `component_id`、`limit`、`page`；回應為 `data` + `meta`。
- [x] 確認唯讀 run 路徑：`GET /sessions/{session_id}/runs?type=workflow&db_id=...` 回傳 `WorkflowRunSchema[]`；`GET /sessions/{session_id}/runs/{run_id}?type=workflow&db_id=...` 回傳單筆 run。Workflow run 包含 `status`、`step_results`、`step_executor_runs`、`events`、`metrics`、`run_input` 等欄位。
- [x] 本機資料基線：Software Delivery 查到 13 筆 Workflow sessions；`page=1&limit=5` 回傳 5 筆並有 pagination meta。抽樣一筆 session 的 Runs endpoint 回 200，含 1 筆 `COMPLETED` Workflow run。只記錄筆數、狀態和 schema 欄名，不保存 session/run ID 或工作內容。
- [x] 實作 UI slice：新增唯讀 Runs 工作區，以 Workflow 篩選、分頁瀏覽 Sessions，檢視 session 的 run 狀態與步驟結果；完整 API payload 收在可折疊 JSON 區。沒有建立／續跑／取消等寫入動作。
- [x] 以 Docker UI 驗 `GET /sessions`、`GET /sessions/{id}/runs`、`GET /sessions/{id}/runs/{run_id}` 的實際回應並更新驗收證據；375px 載入 13 筆 Software Delivery Workflow sessions、每頁 5 筆共 3 頁，成功切至第 2 頁；選取的 run 顯示 `COMPLETED`、2 step results、0 executor runs、0 events。畫面見 `screenshots/workflow-runs-list-software-delivery-375px.jpg` 與 `screenshots/workflow-run-details-software-delivery-375px.jpg`。

## F07 Runs Explorer implementation checkpoint（2026-11-21）

- [x] Fork source has a new read-only `RunExplorer`: workflow selection, paginated workflow-session list, selected session’s run list, selected run details, step result summaries and expandable full session/run JSON. No create/continue/cancel/delete actions.
- [x] API layer now supports workflow session filtering plus `page`/`limit`, and typed `GET /sessions/{session_id}/runs` and `GET /sessions/{session_id}/runs/{run_id}` helpers.
- [x] Sidebar and workspace routing now include a Workflow Runs view.
- [x] 把 `RunExplorer.tsx` 納入 `pocs/agno/agent-ui.patch` 後完成 Docker production build；Next compile、lint、TypeScript 與 static generation 通過，image ID 為 `sha256:3ee9544960a42bfd05c9fbbfad742b8c2af0d6e394e8dd959ac95b4d37f46d8f`。
- [x] 第一次 Workflow Runs Docker build 暴露 packaging 漏項：新建的 `RunExplorer.tsx` 尚未納入 fork 的 `git diff` patch，Next 因找不到 `@/components/runs/RunExplorer` 而停止；本次未進入 TypeScript 檢查，也未部署失敗 image。
- [x] 把新檔納入 patch 後重跑 build；`docker compose -f pocs/agno/docker-compose.yml up -d --wait agent-ui` 成功。以瀏覽器重載確認新 image、用本機 `.env` 的授權 Token 讀到真實 Workflow session/run，並保存 375px list/detail 截圖。截圖不含 Token；Token 沒有寫入文件。

### F07 下一切片

- [x] 用本機 AgentOS 的授權唯讀 GET 核對 `type=agent`／`component_id=sdlc-ticket-agent` 有 7 筆 sessions、`type=team`／`component_id=observability-team` 有 1 筆；兩類 `/sessions/{id}/runs` 與 `/runs/{run_id}` 都回 200。抽樣 Agent run 回 1／3 筆、Team run 回 5 筆，detail 狀態均為 `COMPLETED`。Agent／Team payload 有 messages、tools、events、metrics 等欄位，不含 Workflow `step_results`；不保存 ID 或內容。
- [x] Runs Explorer source 已擴充 Agent／Team／Workflow 三種原生 session type。共用原始 run record 顯示通用欄位，Workflow 專屬 step results 條件呈現；不把 Agent／Team run 強制轉型成 Workflow run。
- [x] 元件清單隨 session type 變化，session detail 顯示元件名稱、ID 與目前 DB scope；載入／空資料／HTTP error／網路 error 使用獨立狀態呈現。既有 Workflow 13 sessions／3 頁回歸能力保留。
- [x] 更新後 Docker production build 通過 patch apply、522 套件 frozen install、Next production compilation、lint 與 TypeScript；image `sha256:1787b49a22f11a19178afd4cae52d741073906ea491300f2aa4753e5fdeaef85` 已建立。
- [x] 最新 Docker image `sha256:1787b49a22f11a19178afd4cae52d741073906ea491300f2aa4753e5fdeaef85` 已部署；375px 實際驗 Agent／Team／Workflow 三類 session 與 Runs。Agent：7 sessions、抽樣 run `COMPLETED`，6 messages／2 tool calls；Team：Observability 1 session／5 `COMPLETED` runs，抽樣 run 有 3 messages；Workflow：Software Delivery 13 sessions、5 筆／頁共 3 頁，抽樣 run `COMPLETED` 且有 2 step results。截圖列於[驗收證據](agent-ui-verification-evidence.md)。
- [x] 驗到成功但空的 200 狀態：Governance Team `0 sessions` 顯示明確空狀態，沒有偽裝成 API error；無 Token 時 component API 顯示 `AgentOS returned 401 Unauthorized` 與 Retry。從 `.env` 讀取授權 Token 後已恢復並顯示遮罩。
- [x] DB 選取與 desktop Runs 視覺已驗；`db_id` 在 reload 保留，但目前只測此 query 欄位，type/component/session/run 深連結及選取還原尚未實作／驗收。
- [ ] 404／斷線故障與真實 run→trace 正向關聯仍待處理；從 Workflow Run 導航至精確 Trace run filter 已驗，詳見本文件末尾最新 checkpoint。

## F07 Agent／Team run contract checkpoint（2026-11-21）

- [x] AgentOS 2.9.0 唯讀基線已由 Docker 內既有 `OS_SECURITY_KEY` 查詢：Agent `sdlc-ticket-agent` 有 7 筆 session，Team `observability-team` 有 1 筆；兩類 runs list 與 run detail 都回 200。抽樣 Agent session 有 1、3 筆 runs，Team session 有 5 筆，抽樣 detail 均為 `COMPLETED`。
- [x] 確認 Agent／Team run payload 可讀欄位包含 `messages`、`tools`、`events`、`metrics`、`run_input`、`content`，而 Workflow 的 `step_results` 為專屬欄位；只記欄名、數量和狀態，不保存 ID 或工作內容。
- [x] Fork source 已開始擴充共用 Runs Explorer：三種 session type、依類型載入元件、沿用 `/sessions` 分頁與 DB query、將 run type 明確帶入 runs/detail API，並將 Agent／Team message/tool/event 資料與 Workflow step results 分別呈現。
- [x] POC patch 已重新生成，Docker build、部署及瀏覽器驗收完成；三種 session type 和各自的 run detail、空狀態與 401／Retry 截圖都更新到能力計畫與驗收證據。

## P2.2 Observability 瀏覽器驗收 checkpoint（2026-11-21）

- [x] 已確認 Compose 重建的 `factory-agent-ui` 使用 image `sha256:c731f175e1d1ca7779f8c686a621c3cbb468ce5da82ab72a3ec0cef58bf049ac`；瀏覽器重新載入後側欄有 `Observe`，Observability workspace 可開啟。AgentOS 與 Agno DB 維持執行，DB healthy。
- [x] 使用者已授權可從 POC `.env` 複製本機 `OS_SECURITY_KEY`。只將 key 填入本機頁面的遮罩欄位；沒有列印或保存到文件／截圖。重載後 Token 回到 `NO TOKEN SET`，重新填入後 Metrics 與 Traces 可讀。
- [x] 桌面頁面驗證：`GET /traces` 與 `GET /trace_session_stats` 成功但各有 0 筆；UI 明確說明目前 DB 沒有 Trace。`GET /metrics` 的日期範圍為 2026-11-15 至 2026-11-21，回 2 日資料列，合計 35 runs、31 sessions、989,821 API-reported tokens；成本欄位標示未提供且不估算。
- [x] 375px 實際瀏覽器 viewport 驗證 Metrics 與 Traces：兩頁的 `window.innerWidth`／document scroll width 均為 375px，沒有水平溢位；手機版表單和摘要卡改為直向排列。截圖：[Metrics desktop](screenshots/observability-metrics-desktop.jpg)、[Metrics 375px](screenshots/observability-metrics-375px.jpg)、[Traces empty desktop](screenshots/observability-traces-empty-desktop.jpg)、[Traces empty 375px](screenshots/observability-traces-empty-375px.jpg)。
- [x] 以不存在的 `trace_id` 開啟深連結，Trace detail 區顯示 not-found 與 Retry，沒有用 0 筆清單假裝查到 detail。截圖：[Trace not found](screenshots/observability-trace-not-found-desktop.jpg)。此驗收用合成不存在 ID，只測錯誤狀態；未保存 trace ID 或真實內容。
- [x] 已從 AgentOS 2.9.0 實際 router 核對 `/metrics` 的 `table` 為可選字串；`get_db(dbs, db_id, table)` 在指定 table 時會確認該 table 已在該 DB 設定且存在，且 table 有值時 `db_id` 必填。
- [x] 依 AgentOS 2.9.0 router contract，在 fork source 新增 optional table 欄位、`metrics_table` URL state 和 GET query 傳遞；留白不傳 query，沿用 DB 預設。table 有值但 URL 無 `db_id` 時，UI 顯示選擇具名 DB 的說明並停止 request；這段 source 已包含在本文件後續記錄的 Docker image `25d2e4b...`。
- [x] 為避免使用者只能從別的頁面改 DB，Observability source 新增 Database selector，沿用 `getSessionDatabaseOptionsAPI`，URL 保留 `db_id`；切換範圍時清除 trace detail、page 與 table name。table input 同步 `metrics_table` query state。
- [x] 此 checkpoint 的 patch／build／部署、DB selector、`agno_metrics` table filter、URL reload 與 default DB 下 table precondition 已完成並有證據，最終 image 及 Compose 狀態見下方最新 checkpoint。無效／不存在 table 名稱的 AgentOS 錯誤狀態尚未從瀏覽器驗收。
- [ ] 真實資料庫目前沒有 native traces；仍待有真實 Trace 後驗 span tree、input/output、metadata、trace/run 精確關聯，以及此 AgentOS 版本的正向 detail schema。

## P2.2 DB／Metrics table 驗收與 Run→Trace gap checkpoint（2026-11-21）

- [x] 最新先行部署 image 為 `sha256:3c211d378f1032cd8fad5a9fc4ef241614035c250ccfb025bcb730e3115d9ec6`。Docker production build 的 patch apply、Next compile、lint、TypeScript、static generation 通過；`docker compose ... up -d --wait agent-ui` 後 UI、AgentOS、Agno DB 均 healthy。
- [x] 已確認目前 PostgreSQL 實際設定的 Metrics table 名稱為 `agno_metrics`；直接向 AgentOS 送出唯讀 `/metrics` request，`db_id + table=agno_metrics + 2026-11-15..2026-11-21` 回 200、2 rows、35 runs、31 sessions。容器 key 只作 Authorization header，未輸出值。
- [x] 實際操作 DB selector：`AgentOS default` 與具名 DB 選項載入；切到 default 會移除 `db_id` 並重設 table；有 table 卻未選具名 DB 時 UI 顯示 `Select a specific database before choosing a table.`，不送出 API request；選回具名 DB 後 `agno_metrics` 正常回傳。
- [x] 輸入 `agno_metrics` 並 Apply 後，URL 帶 `metrics_table=agno_metrics`；瀏覽器 reload／重新輸入本機 Token 後 DB、日期和 table 值還原，Metrics 仍有 2 rows。桌面與 375px 截圖已更新到[驗收證據](agent-ui-verification-evidence.md)；375px document 寬度 375，沒有水平溢位。
- [x] Fork source 在 selected run detail 加入 `View traces for this run`；同頁切換 Observability，設定 `view=observability`、`observability_view=traces`、精確 `trace_run_id` 與 page 1，保留 DB，清掉舊 trace session/status/detail filter。尚未建置。
- [x] 重產含 Run→Trace 導覽的 `pocs/agno/agent-ui.patch`，Docker production build／deploy；從真實 Workflow run 點擊並確認 workspace、`trace_run_id`、`db_id` 與成功空結果，已更新截圖。真實 Trace detail/span tree 仍待 native Trace fixture。
- [x] F16 System Explorer 已完成 Docker 部署及 Desktop 驗收；AgentOS health、版本、註冊元件、DB、model、interfaces/MCP 與 Factory revision 各按其來源呈現；未檢查的外部整合以中性 `Not checked` 標記。實際數字見本文件底部 F16 checkpoint。Token 輸入框遮罩，截圖未含原值。

## P2.2 最終部署與 Run→Trace 驗收 checkpoint（2026-11-21）

- [x] Docker production build 以目前 `pocs/agno/agent-ui.patch` 成功完成；Fork source commit 為 `817a009b3d7e407b17b48872f5bbf1c5055b5955`。Next production compilation、lint、TypeScript 與 static generation 通過。最終 image：`sha256:25d2e4b15ecc58f6c682bf95b7bba21a1e656771b8dfcd29f625aa292c8a38e9`。
- [x] `docker compose -f pocs/agno/docker-compose.yml up -d --wait agent-ui` 已部署；Docker inspect 確認 `factory-agent-ui` running 且 image 正確；Compose 狀態為 `factory-agentos` running、`factory-agno-db` healthy，Langfuse web／worker 及依賴也 running／healthy。沒有清理 Docker images、volumes 或其他容器。
- [x] 本機瀏覽器已用使用者預先輸入的 key 正常呼叫 AgentOS；UI 欄位保持遮罩。Metrics 的選定 DB、日期 `2026-11-15..2026-11-21` 與 `agno_metrics` table 顯示 2 日資料、35 runs、31 sessions、989,821 token；成本明確標示 API 未提供。表格及 run filter 證據：[Metrics table](screenshots/observability-metrics-table-filter-desktop.jpg)。
- [x] 從實際 Workflow run detail 點擊 `View traces for this run`，實際跳到 Observability／Traces，帶入相同 DB 和該 run 的精確 `trace_run_id`；清除舊 trace-specific filters。AgentOS 回成功空結果（0 traces／0 sessions with traces），UI 沒有以 Workflow steps 或外部 span 假造 trace。證據：[Run detail action](screenshots/workflow-run-traces-link.jpg)、[Run-filtered Trace result](screenshots/observability-run-trace-filter-empty-desktop.jpg)。
- [x] 畫面目視檢查完成：Workflow run detail 的「View traces」按鈕、所選 Run ID、6 個 step results／10 executor runs，以及 Trace 頁 Run ID filter、具名 DB、成功空結果皆可讀。375px Metrics／Traces 的 document width 等於 viewport 375px；證據見 `observability-metrics-375px.jpg`、`observability-traces-empty-375px.jpg`。
- [ ] 目前 Agno DB 沒有 native traces；無法驗真實 `/traces/{trace_id}` detail、span hierarchy／input-output 與正向 run-to-trace 關聯。要等此 DB 有可用原生 Trace fixture 後再勾選；不得以合成 span 取代。
- [ ] 下一步：驗證輸入不存在的 Metrics table 時 AgentOS error／Retry 顯示；取得 native Trace fixture 後驗 detail/span tree。接著完成 OpenAPI 75 paths／112 operations 與 F01–F17 逐項 endpoint/權限/資料狀態對照；續做 F06、F13–F17 唯讀覆蓋、斷線恢復／endpoint 隔離與 125%／鍵盤無障礙驗收。不要重建本次已部署 image，除非 source／patch 有改動。

## F16 System Explorer Docker／Desktop 驗收 checkpoint（2026-11-21，Agno 2.9.0 歷史記錄）

- [x] 直接查詢本機 AgentOS 2.9.0 唯讀 `/health`、`/info`、`/config`、`/models`，只記可公開摘要：各 endpoint 回 200；健康 status／初始化時間、Agno version 2.9.0、OS ID、auth mode、元件數與 MCP enabled 可從 `/health`／`/info` 讀到；`/config` 有 26 agents、3 teams、2 workflows、1 個 session DB、0 interfaces；`/models` 回 1 筆 model。沒有保存原始 config 或 credentials。
- [x] fork source 新增白名單 System API projection：`/config` 只回 component id/name/description、session `db_id`、interface id/name/type；不把 datasource、model、MCP OAuth 或連線字串完整物件傳到 React。`/models` 只投影 id/name/model/provider。
- [x] fork source 新增 System & integrations workspace 與側欄入口；排版以來源分區、獨立部分錯誤、Refresh/Retry、component list disclosures、DB/model/interface/MCP cards 呈現。Langfuse 以 local link 展示；Gateway／Backstage／report 標記為 AgentOS native API 無法判斷，未假稱可用。
- [x] `pocs/agno/agent-ui.patch` 已含 System Explorer、API/types、routing、store 與 Sidebar；Docker production build 完成並部署。最終 image：`sha256:1a182c1c701b30c0ba4e1b6013585e479323623837f7dde26d32fdf95f86ebd1`。本輪 source patch 變更外部整合卡狀態，Docker build 重新執行 `git apply --check`、patch apply、Next compile（25.9 秒）、lint/type check、static generation 全數成功。
- [x] Patch 產生注意：以 PowerShell `Set-Content` 寫 diff 會將 patch 轉為 CRLF，Docker `git apply --check` 對多個檔案失敗。已改用 `git diff --binary HEAD --output=../pocs/agno/agent-ui.patch` 直接由 Git 輸出原始 LF patch，隨後 Docker patch apply 與完整 production build 通過。
- [x] Compose 驗收：`factory-agent-ui` Up（port 3000）、`factory-agentos` Up（port 7777）、`factory-agno-db` Up (healthy)；Langfuse web／worker 及相依服務仍在執行。本輪沒有刪除任何 image、volume 或容器。
- [x] 使用者已預先輸入 key；Docker UI recreate 後頁面 reload 清除記憶體中的 Token，因此依既有授權由本機 `.env` 重新填入本機 Agent UI。瀏覽器只顯示遮罩，並未把 Token 輸出到聊天、文件或截圖。
- [x] Desktop 瀏覽器實際驗證 System & integrations，`/health`、`/info`、`/config`、`/models`、`/factory/revision` 均成功載入：Agno 2.9.0、health OK、26 Agents、3 Teams、2 Workflows、1 Session DB、0 interfaces、1 model（MiniMax-M3.1-Flash / OpenAI），MCP disabled；Factory revision `bdcc8db58b2161b3` 的 component counts 與 AgentOS config 一致。截圖：[System Explorer Desktop](screenshots/system-explorer-desktop.jpg)。
- [x] 視覺核對：Factory registry snapshot 是獨立卡片；config 失敗不會遮住 revision 成功資料。Agents／Teams／Workflows 清單各自可展開；外部 Gateway／Backstage/report 未從 AgentOS config 推測可用。外部整合原先錯誤顯示綠色 `Loaded`，已改為中性 `Not checked` 並在最終 Docker image／截圖確認。截圖中的 Token 維持遮罩。
- [ ] System Explorer 的 375px viewport、注入部分來源失敗，以及外部服務健康／連線尚未驗；因此 F16 整體與 P2.4 保持未完成。
- [ ] 不要將 config 原始 JSON、key、模型供應商憑證、DB DSN 或 MCP OAuth 欄位加入 UI／截圖。外部服務健康尚未透過服務端 readiness check 驗證。

## P2.2 Metrics unknown-table error checkpoint（2026-11-21）

- [x] 在 Docker UI 的 Observability → Metrics 選定具名 DB，輸入不存在的 table `codex_missing_table_verification` 並載入。UI 收到 AgentOS `500 Internal Server Error`，保留篩選內容並顯示 Retry。
- [x] 錯誤狀態的桌面排版清楚顯示 table、日期區間、DB 範圍、錯誤與 Retry；已保存畫面：[Unknown Metrics table error](screenshots/observability-metrics-unknown-table-error-desktop.jpg)。
- [x] 此測試是唯讀 GET；實際 API 回 500，文件按實際狀態記錄，未將其描述為 404。

## 使用者要求：Agno 升級至 3.2.1（2026-11-21，進行中）

- [x] 以官方 GitHub Releases 及 PyPI 核對：`agno==3.2.1` 已於 2026-11-17 發布且標為最新；目前 POC runtime 與 requirements 仍是 2.9.0。
- [x] 建立詳細升級與 UI 調整 checklist：[Agno 3.2.1 upgrade plan](agno-3.2.1-upgrade.md)。
- [x] 初步查 code migration：`Workflow(id=...)` 已符合 v3；搜尋未發現 v3 migration guide 列出的舊 HITL kwarg、移除 Agent/Team kwargs、`reasoning=True`、`continue_run(updated_tools=...)`、舊 JWT/MCPToolbox 參數。
- [x] 唯讀盤點 v2 schema：Agno tables 在 PostgreSQL schema `ai`，13 個 schema versions 均為 2.5.6；`agno_sessions` 有 47 筆、JSON runs 共 59 筆、metrics 3 筆、learnings／memories／knowledge／approvals／evals／components／schedules／service accounts 為 0，尚無 `agno_runs`。
- [x] migration 前備份已建立並通過 `pg_restore --list`，容器來源與本機副本 hash 一致。大小 1,903,799 bytes、SHA-256 `dba58add7cebf8f86e90d7e201486ccae0b57d651d6df202c14092ba8d27a4ea`；本機位置 `pocs/agno/backups/agno-db-v2-before-3.2.1.dump`，由 `.gitignore` 忽略。
- [x] `pocs/agno/requirements.txt` 已 pin `agno[os]==3.2.1`，`requirements.lock` 已用 Python 3.12 重解析；確認 lock 內 `agno==3.2.1`、`agnoctl==0.2.1`、`fastapi==0.165.0`、`pydantic==2.14.4`。uv 初次受隔離 cache 寫入及 DNS 限制，改在 POC 目錄設 cache 並允許 PyPI 連線後成功。
- [x] Docker AgentOS 3.2.1 production build 成功，image `sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`；Compose one-shot import 確認 `agno.__version__=3.2.1`、Factory app title `Agno AgentOS`、32 routes。首次 import 發現 v3 `Step` 移除 `on_error`，改為 `skip_on_failure=False` 並成功重載所有 Factory workflows。
- [x] 使用者要求前已停唯一 Agno DB writer `factory-agentos`；以 Agno 3.2.1 `MigrationManager(PostgresDb(...)).up()` 成功將 storage schema 遷移至 3.0.0。migration 複製 59 legacy session runs 至 `agno_runs`，re-key 掃描 0 learning rows 並回報所有 error/conflict counters 皆 0。
- [x] 遷移後唯讀核對：47 sessions、`agno_runs` 59 rows、legacy JSON backup runs 59、3 metrics、0 learnings；`agno_sessions.runs` 欄位仍存在，未執行 cleanup。15 schema-version records 為 3.0.0；空的 `agno_component_configs`、`agno_component_links`、`agno_service_accounts` 仍為 2.5.6，MigrationManager 無對應 migration；保留原表而未手動修改 schema。
- [x] 當時嘗試推送使用者指定的 `cletuslee/agno-agentos` namespace，但登入帳號 `cletus` 沒有權限；使用者隨後建立正確 repository `cletus/agno-agentos`，後續發布與驗證記錄見本文件最新 checkpoint。
- [x] 舊 Docker images 清理曾暫緩至 3.2.1 驗收完成；最新狀態與移除的明確 ID 見本文件最上方 Agno 3.2.1 checkpoint。

## Agno 3.2.1 image 發布、Compose 與 System Explorer checkpoint（2026-11-21）

- [x] 版本契約已直接從運行中的 `factory-agentos` 唯讀核對：`/info` 200、`agno_version=3.2.1`；`/config` 200，包含 1 個 `available_models` 摘要；`/openapi.json` 200、OpenAPI 3.1.0、93 paths／134 operations。`/models` 在 v3 回 404，UI 改由 `/config.available_models` 讀取並保留 v2 fallback。
- [x] 3.2.1 `GET /sessions/{session_id}/compactions` 對既有 Workflow session 回 200、空 array；schema 欄位為 `id`, `run_id`, `messages_compacted`, `tokens_before`, `tokens_after`, `created_at`, `archived`。UI 顯示成功 empty state，沒有 compaction summary／archived messages 假資料。
- [x] 使用者建立 Docker Hub repository `cletus/agno-agentos` 後，Agno image 已發布 tag `3.2.1`。本機 image config ID：`sha256:833882bc1e024e1acbc6ad9ce953c5b4b1bb0239451ea85f28a1ab17f8b013f2`；遠端 manifest digest：`sha256:6a13d301661dcef023c1d7d0d5264cd369a68c1cca4cb362698ba6749e77df70`。
- [x] 以未登入 Docker Hub API 確認 repository `is_private=false`、tag `3.2.1` 存在，架構為 linux/amd64。任何人可 `docker pull cletus/agno-agentos:3.2.1`；原先誤用的 `cletuslee/agno-agentos` push 被拒，沒有對該 namespace 建立遠端 tag。
- [x] 預設 `docker-compose.yml` 現在引用公開 image `cletus/agno-agentos:3.2.1`，已移除 AgentOS 預設本機 build；新增 `docker-compose.build.yml` 作為明確的本機重建 overlay。預設 `docker compose config --images` 只列出公開 AgentOS tag，`docker compose pull agentos` 成功。
- [x] 用預建遠端 tag recreate `factory-agentos` 後，Docker inspect 顯示 `.Config.Image=cletus/agno-agentos:3.2.1`、image ID 與已發布 image 一致；容器內 `agno.__version__=3.2.1`，Compose healthcheck healthy。
- [x] 使用者已在 ChatGPT in-app browser 重新輸入本機 Agent UI Token。System Explorer 顯示 `HEALTH OK`、Agno `3.2.1`、26 Agents、3 Teams、2 Workflows、Factory revision `bdcc8db58b2161b3`、1 session DB、1 model；Token 欄只有遮罩。新截圖在工作階段工具輸出中目視確認，但無法透過本次瀏覽器工具存成 repo 檔案。
- [ ] `docs/screenshots/system-explorer-3.2.1-desktop.jpg` 尚未存在；不要以舊版 `system-explorer-desktop.jpg` 替代。375px System／Runs 新版本驗收也待有生效的 viewport override 後執行。
- [x] 已解除錯誤候選 namespace `cletuslee/agno-agentos:3.2.1` 的本機 alias；仍在使用中的底層 image 維持 `agno-factory-local-agentos:latest`／`cletus/agno-agentos:3.2.1` 兩個 tag。

## 2026-11-22 Markdown checklist audit (historical pre-recheck snapshot)

- [x] 此較早 audit 曾統計各文件未勾選框；該數字包含歷史 checkpoint，且後續驗收已更新狀態，不再代表目前待辦數。請以本文件最上方最新 checkpoint 和能力計畫逐項未完成清單為準；勾選狀態不代替執行證據。
- [x] 此 pre-recheck checkpoint 的 ChatGPT in-app browser System 頁顯示 AgentOS 3.2.1、26 Agents／3 Teams／2 Workflows、1 session DB、1 model；Approvals／Schedules／Components／Queue／Service Accounts 為 HTTP 503，Registry 當時只有 HTTP 200 status card，沒有 records list/filter/pagination。這個 Registry 狀態已被 image `0052fa…` 的授權清單驗收取代；後續 image c2f78c7 也已被最上方 2026-11-23 checkpoint 的 `1d2e02e…` 取代。Langfuse、Gateway、Backstage 均為 health-only HTTP 200。
- [x] 本次 System 畫面已在 browser tool output 擷取並目視檢查；該工具未提供可寫入 repository 的 screenshot file API，因此沒有新建圖檔。
- [x] 較早 checkpoint 的 Docker Engine named pipe permission denied 已在後續恢復並驗收；當時 Docker CLI 確認 `factory-agent-ui` running、image ID `sha256:0052fa5430b7eed45fc2d78eb0e29f04f71c7cb76c57252fb28eb7927ade7967`，ChatGPT browser 授權 System／Registry UI 與該 image 相符。該 image 已被最上方 2026-11-23 checkpoint 的 `1d2e02e…` 取代。
- [ ] 能力計畫整體未完成。主要缺口仍是真實 Knowledge／Memory／Learning／Trace／eval 資料、Approvals／Schedules 等 503 能力、disconnect／跨 DB 深連結與 125%／完整鍵盤 focus 驗收、operation-level API contract、以及 repo 截圖匯出。

## 2026-11-22 375px System／Runs verification

- [x] ChatGPT in-app browser 啟用 viewport override 375×844，從 System 頁依序檢視部署資訊、元件／storage／model／interface、管理狀態與外部整合；再以側欄切換 Runs，保留遮罩 Token 與既有 URL deep link。System 直向卡片未見水平溢出。
- [x] Runs 載入 Continuous Improvement：1 session；run `5898977d-3a48-4af6-a0a8-12e618b78724` 為 COMPLETED，顯示 6 step results、10 executor runs、0 events、Not paused；Session compactions 成功空集合。窄版 screenshot 已在 browser tool output 顯示，未能另存 repo。
- [x] 此較早 System／Runs 檢查結束時已 reset viewport；後續 production image recheck 又設為 375×844，使用者 Escape 停止後續操作，因此目前 viewport override 仍在 375×844，尚待下次允許的 browser 操作 reset。Docker CLI image ID 核對結果見本文件最上方 checkpoint。
- [x] 嘗試以 ChatGPT in-app browser 的 Ctrl+Shift+= 兩次設定實際 zoom、再用 Ctrl+0 還原；畫面沒有可辨識的 viewport／排版變化，工具也沒有縮放狀態讀取介面。實際 125% zoom 仍維持未驗，不以快捷鍵嘗試或 CSS viewport 代理勾選通過。
- [x] 完成 P3.2 唯讀寫入責任評估並記錄於[能力計畫](agent-ui-capability-plan.md)：列出 run、approvals、schedules、Knowledge、Memory／Learning、eval／metrics refresh、Studio／service account／component／DB migration 的權限、精確目標、影響及防重複原則。沒有執行寫入或加入寫入按鈕。

