# Phase 2 Tenant RBAC｜UAT／PROD 切換與回復操作手冊

> **用途**：提供公司 UAT／PROD 正式切換 `CONTROL_PLANE_TENANT_RBAC_MODE`（`legacy_only` → `dual_intersection` → `tenant_rbac_only`）的執行步驟、放行閘門與回復程序。本機已通過隔離 PostgreSQL 雙租戶演練（`agent-ui-delivery/tests/tenant-rbac-cutover-drill.mjs`），**但公司實際 IdP、外部 Vault 與資料映射核准仍須於目標環境執行後才能勾選 TR-08。**

## 1. 切換前置條件（缺一不可）

1. **備份與回復演練**
   - 備份 `agent_control_plane` 資料庫（含 `cp_tenants`、`cp_teams`、`cp_team_members`、`cp_runtimes`、`cp_role_bindings`、`cp_tenant_role_bindings`、`cp_tenant_role_binding_runtimes`、`cp_config_revisions`、`cp_config_changes`、`cp_config_change_decisions`）。
   - 確認可在隔離環境還原並保留撤權／停用紀錄。
2. **企業 IdP 與外部 Vault**
   - 確認 `CONTROL_PLANE_AUTH_PROVIDER` / `CONTROL_PLANE_AUTHZ_PROVIDER` 於外部 IdP 斷線時 fail-closed（不回退本機密碼）。
   - 確認 Vault 短期動態 DB 憑證自動續租與 KV 憑證參照（`credential_id`）均有效且不含任何明文密鑰。
3. **唯讀盤點預演（TR-01 / TR-06）**
   - 以 `platform_admin` 呼叫 `GET /api/control-plane/v1/platform/tenant-migration/preflight`。
   - 確認：
     - 所有啟用 `cp_runtimes` 皆有唯一 `ownerTenantId`（無 `runtime_owner_unresolved`）。
     - 所有舊 `team_admin` 皆已逐項獨立審核（無未決 `legacy_admin_requires_review`）。
     - 無未核准的擴權（`unapproved_access_expansion` 為空）。
     - 所有 `per_team` 憑證參照已人工確認轉換（無 `legacy_credential_requires_review`）。

## 2. 階段切換流程

### 階段 A：部署新程式（維持 `legacy_only`）
- 套用 `0006_tenant_role_bindings.sql`。
- 維持 `CONTROL_PLANE_TENANT_RBAC_MODE=legacy_only`，確認既有業務零影響。

### 階段 B：影子收窄驗證（`dual_intersection`）
- 設定 `CONTROL_PLANE_TENANT_RBAC_MODE=dual_intersection` 並重啟服務。
- 此模式下，授權判斷強制取「舊授權 ∩ 新 `cp_tenant_role_bindings`」，**絕不取聯集**。
- 在 UAT 至少兩個租戶（例如 `pay` 與 `ins`）執行雙向驗證：
  - `pay` 成員不可讀取或執行 `ins` 的 Runtime，反之亦然。
  - 任一側撤權後下一次請求立即拒絕。
  - `platform_admin` 未另授租戶執行角色時，不可執行 `runtime.run` / `runtime.queue.manage`。

### 階段 C：正式切換單一授權來源（`tenant_rbac_only`）
- 確認階段 B 無未解阻擋、所有舊待審提案已結案或作廢，且取得業務與資安核准紀錄。
- 切換 `CONTROL_PLANE_TENANT_RBAC_MODE=tenant_rbac_only` 並重啟服務。
- 立即複驗：
  - 跨租戶雙向隔離。
  - 成員查詢僅依單一有效 `cp_tenant_role_bindings`（不再依賴舊 Team 委派）。
  - 帳號停用後全域立即失效。
  - `v1alpha2` 角色異動皆須經獨立審核，且最後一位有效 `tenant_admin` 並發降級受保護。

## 3. 失敗回復程序

1. 先封鎖受影響租戶或將 `CONTROL_PLANE_TENANT_RBAC_MODE` 切回 **`dual_intersection`**（不要直接切回 `legacy_only`，避免已在新表撤權的帳號被舊表放行）。
2. 重播所有在切換期間執行的撤權、帳號停用與緊急封鎖事件。
3. 重跑 `GET /api/control-plane/v1/platform/tenant-migration/preflight` 確認差集。
4. 確認無任何未核准擴權後，才可重新評估是否恢復服務或退回已驗證快照。
