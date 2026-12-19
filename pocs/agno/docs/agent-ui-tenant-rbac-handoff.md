# Phase 2 Tenant RBAC 實作交接

**狀態。尚未完成，不可視為已切換或可上線。** 目前系統正式授權仍由舊 Team 與 `cp_role_bindings` 決定。新租戶角色資料表及政策只完成部分基礎與唯讀 API，未接入授權提供者、變更計畫或 UI。不要將 TR-01～08 勾選完成，不要以新增資料表代表資料已移轉。

## 工作目錄與規格

- 產品原始碼及獨立 Git 工作區為 `D:/Code/agno-factory-local/agent-ui-delivery`。
- 閱讀 [TR 核心規格](agent-ui-tenant-rbac.md)、[TR 任務表](agent-ui-capability-plan.md#tenant-rbac-tasks)、[API 契約](agentos-api-contract.md#tenant-rbac-api)、[設定模型](agent-ui-config-as-code.md#tenant-binding) 和 [驗收矩陣](agent-ui-verification-evidence.md#tenant-rbac-tests)。
- [HTML 原型](agent-ui-ux-prototype.html#hybrid) 展示預期體驗，模擬身份、審核及範例資料不可轉成正式授權邏輯。
- 兩個工作區均有大量既有未提交及未追蹤檔案，包含前幾輪 CFG／HYB 實作。開始前執行各自 `git status --short`，保留這些變更。不要 reset、清空或把未知檔案當成可刪除的測試產物。本次測試使用的隔離建置位於 `agent-ui-delivery/.next/versioned-live-*`，不需清理才能接手。

## 已完成的局部工作

1. `db/migrations/0006_tenant_role_bindings.sql` 建立獨立的 `cp_tenant_role_bindings` 及限制主機關聯表。角色與環境受資料庫約束，`(tenant_id,user_id)` 唯一，主機透過複合外鍵限制歸屬。此 migration 是過渡結構，不修改或停用舊授權。空的受限主機集合在讀取端拒絕，不能解讀成全部主機。
2. `tenantRolePolicy.ts` 實作獨立的固定角色／Runtime 動作判斷和成員清單讀權。平台管理權不自動包含執行。該政策目前**未接入** `PostgresAuthzProvider`、企業授權、Gateway 或 Fleet。
3. `tenantConfigValidation.ts` 提供 v1alpha2 RoleBinding 與 ServiceSubscription 結構驗證。它目前**未接入** `configAsCode.ts`、Graph、YAML 解析、計畫或套用。它不驗證完整發布相依、審核、配額與循環。
4. `tenantRoleChange.ts` 實作單獨的角色變更預檢，涵蓋自授權、委派範圍、受保護角色、最後管理員及預期版本。`tenantRoleStore.ts` 已新增 `applyTenantRoleChangeInTx`，以租戶級 `pg_advisory_xact_lock` 與列鎖在交易內重新載入租戶環境、全部成員帳號狀態、現行綁定與有效 `tenant_admin` 數量，重驗委派／最後管理員／Runtime 歸屬與環境／預期版本後原子寫入 `cp_tenant_role_bindings` 與 `cp_tenant_role_binding_runtimes`。目前已由隔離 PostgreSQL 並發測試驗證，尚未接入正式變更審核與 API 套用流程。
5. `tenantMigrationPreflight.ts` 比較呼叫者提供的權限快照，報告新增、縮減、未歸戶、舊管理角色和憑證問題。已新增唯讀 `tenantMigrationInventory.ts`（`loadTenantMigrationInventory`、`runTenantMigrationPreflightFromDb`）可從真實 PostgreSQL 蒐集去敏快照並執行預演（不寫入資料、不輸出秘密）。尚未實作來源完整性簽證、核准、匯入及切換，其結果不可直接作為上線切換判定。
6. `tenantRoleStore.ts` 實作租戶角色、成員及候選帳號的唯讀查詢。`GET /tenants/{tenantId}/members` 與 `GET /tenants/{tenantId}/member-candidates` 使用 `tenantMemberAccess.ts`。非平台管理員在過渡期同時需要完整舊 Team 委派與新 Tenant Admin 綁定。為避免擴權，候選清單對非平台管理員限既有同租戶 Team 的帳號。這是**保守過渡行為**，不代表最終 Tenant 授權已切換。
7. `configAsCode.ts` 的設定資源回應新增 `configResourceForReader`，未獲完整設定讀權者只能收到明列的摘要，不可用 JSON 繞過 YAML 限制，其他使用者的角色綁定會在分頁前過濾。
8. `configAsCode.ts` 要求更新及刪除帶預期 revision。`versionedStore.ts` 的回復不再替呼叫者自行補最新 revision。新增 `configRevisionLock.ts`，在直接儲存及最後核准套用的交易內鎖定目標並重新核對版本。需要持續檢查跨 API 寫入、批次操作、失敗碼及審核時權限競爭。
9. 既有前端已有登出確認、單租戶選擇器簡化等上一輪修改。它仍大量使用 Team 模型，不能視為 TR 介面完成。

## 驗證紀錄與界線

- 最新正式建置：`nOTMVgWuUQgaFRwyVvKZ8`（`Direct UI inputs passed (263 files)`、`Direct UI build passed (326 files)`）。
- 在產品工作區使用 `node --experimental-strip-types` 執行全部 `tests/*.test.mjs`，最後結果 **156 項通過**（含 `tenant-authz-adapter.test.mjs`、`getTenantRbacMode` 與 `filterRuntimePermissionsByTenantRbac` 測試）。Windows PowerShell 下可透過 Node 枚舉測試檔執行：

```powershell
node --experimental-strip-types -e "const fs=require('fs');const cp=require('child_process');const f=fs.readdirSync('tests').filter(x=>x.endsWith('.test.mjs')).map(x=>'tests/'+x);const r=cp.spawnSync(process.execPath,['--experimental-strip-types','--test',...f],{stdio:'inherit'});process.exit(r.status??1)"
```

- `npm run typecheck` 和本次新增及修改檔案的 ESLint 通過。`git diff --check` 無空白錯誤，Git 顯示現有 LF／CRLF 提示。
- `node tests/tenant-role-schema-live.mjs` 使用隔離 `postgres:16-alpine` 測試 migration 重跑、同租戶成員唯一性與並發插入、角色／環境約束、跨租戶主機限制、停用帳號與租戶、成員分頁、候選搜尋、過渡成員 API 權限，以及版本鎖競爭。Docker 容器由測試在 finally 移除。此測試對 API 身分驗證和部分授權來源使用 stub，不能取代真實 Session E2E。
- `node tests/versioned-config-isolated-live.mjs` 在隔離目錄建立 Next.js production build，使用臨時 PostgreSQL 執行既有 `versioned-config-live-e2e.mjs`，直接儲存、審核套用、回復及雙方審核通過。此建置快照早於最後補入的角色變更純函式、候選清單調整，不代表這些新部分已完成完整產品 E2E。
- 未部署、未執行正式資料移轉、未修改現有環境的使用者授權。不得聲稱 TR 全部完成。

## 尚未完成及建議接手順序

1. **TR-01、TR-06**。實作真實 PostgreSQL 快照及可重跑移轉預演。由可信資料來源展開 Team 使用者、各 Runtime、環境、敏感動作、憑證和訂閱，計算新舊權限差異。處理多義綁定與唯一 owner，不可自動擴權或把舊 step 訂閱改成 tenant scope。加入審核及不含秘密的盤點報告。新表尚未成為正式權威來源。
2. **TR-02**。依規格完成單一有效 Tenant RoleBinding 的授權提供者。統一修訂 `providers.ts`、`rbac.ts`、`tenants.ts`、Fleet、Runtime、代理、SSE、排程和企業授權適配器。平台管理與業務執行分開，範圍取交集，不得取新舊授權聯集。修訂身份與權限的快取失效及已撤權的持續請求。切換之前須有保守的移轉與回復機制。
3. **TR-03**。把 v1alpha2 RoleBinding 及 tenant／step ServiceSubscription 接到既有計畫、變更中心、獨立審核、交易套用、稽核與版本回復。正式 apply 必須從資料庫重新載入身分、委派與目標，交易內鎖定後重驗最後管理員和 revision。實作 DB 約束、重複請求、失敗原子性、失效審核與最後管理員並發測試。不要只把純驗證函式接到 UI。
4. **TR-04**。在正式 Managed UI 實作原型的成員與角色、Tenant Admin、跨租戶的授權 Fleet、個人角色及工作區切換。串接新成員查詢、受控候選與變更中心。移除組織 Team 綁定與相關 UI，保留 Agno Team。現有成員查詢的 Team 交集是遷移期限制，應在切換唯一授權來源時安全取代。
5. **TR-05**。接通能力目錄、提供與使用視角、一般／步驟訂閱、雙方審核、直接與 Workflow 呼叫、固定環境路由及使用方資料隔離。重新驗權、配額、期限與必要步驟，確保不得取得提供方原始 Run 或主機內容。
6. **TR-07、TR-08**。執行 [完整驗收矩陣](agent-ui-verification-evidence.md#tenant-rbac-tests)，含真實 Session、PostgreSQL、授權負向、瀏覽器、Direct、Agno Team、versioned、gitops、慢回應、串流、移轉及回復。UAT 通過、逐項核准與資料映射確認後才執行正式切換。部署或正式資料異動應遵循使用者後續授權及環境流程。

