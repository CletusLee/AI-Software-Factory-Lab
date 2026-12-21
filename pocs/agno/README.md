# Agno AI Factory local POC

**[多租戶 RemoteAgent 實戰](gw/README.md)**　支付方的 `payment-review` 如何經 APISIX 呼叫知識方的 `impact-analysis`，從 [Control Plane 申請與雙方審核截圖](gw/README.md#ui-申請與審核) 到 [Workflow 時序圖](gw/README.md#workflow-執行順序) 和 [撤權與恢復實測](gw/README.md#實測結果)。

## Managed Control Plane · 2026-12-17

**[Factory 租戶管理圖解](#factory-租戶管理圖解)** · [建立與審核](#建立與審核) · [成員與主機歸戶](#成員與主機歸戶) · [常見問題](#租戶常見問題)

Agent UI (`agent-ui-delivery`, build `WOWcbzbIX5hnYNdxsm6xj`) now supports both **Direct mode** (default, zero DB/Vault dependency) and **Managed Control Plane mode** (`MGD-01`–`MGD-09`, PostgreSQL + HashiCorp Vault dynamic DB leases + 5-role RBAC + Multi-AgentOS proxy).

- **Pure UI Direct quickstart (no DB/Vault/AgentOS)**: `docker compose -f pocs/agno/docker-compose.ui-only.yml up --build`
- **Managed Control Plane Compose overlay** (supports external Vault or `--profile local-vault`): [docker-compose.managed.yml](docker-compose.managed.yml) · [vault.hcl](vault/vault.hcl)
- **Migrations & one-time admin bootstrap**: `agent-ui-delivery/scripts/cp-migrate.mjs` and `agent-ui-delivery/scripts/cp-bootstrap-admin.mjs` (runs once on an empty DB; normal restarts require no admin password or static DB password).
- **Automated verification**: `node pocs/agno/tests/managed-e2e/verify.mjs` ([report](docs/agent-ui-cap-321/managed-e2e-report.json)), plus 109/109 unit tests in `agent-ui-delivery/tests/*.test.mjs`.
- **Docs & screenshots**: [Capability Plan](docs/agent-ui-capability-plan.md#managed-control-plane-scope) · [Implementation Log](docs/agent-ui-implementation-log.md#managed-control-plane-handoff) · [Verification Evidence](docs/agent-ui-verification-evidence.md#managed-control-plane-verification) · [API Contract](docs/agentos-api-contract.md#managed-control-plane-api) · [Agent UI README & Screenshots](../../agent-ui-delivery/README.md#managed-control-plane-enterprise-mode)

### Factory 租戶管理圖解

本節對應 [Agent UI `7449487`](https://github.com/CletusLee/agent-ui/tree/7449487e2ffd5830360f1177dd117a09d670cdc5)。Managed Compose 從主專案根目錄的 `agent-ui-delivery/` 建置，請使用該版本的原始碼重現此流程。

**第一次使用這台本機環境**，登入 [Agent UI](http://localhost:3000/?view=control)，確認頁首顯示 **Factory**，開啟 **AgentOS 管理**，環境選 **DEV**。應能看到 **TEST** 主機及其所屬團隊。只有一個租戶時，頁首直接顯示名稱。有多個租戶時，先切換租戶再選環境。

下圖是本機已完成的配置。全新部署不會自動建立這些帳號、角色或主機。

```mermaid
flowchart TB
    P["platform-admin<br/>平台管理員"] -->|成員資格| F["Factory 租戶<br/>factory"]
    L["Lead-Developer"] -->|成員資格| F
    L -->|Tenant Admin| F
    F -->|包含| T["所屬團隊"]
    L -->|Team Admin + Developer| T
    T -->|管理主機| R["TEST · DEV<br/>AgentOS"]
    F -->|主機歸戶| R
```

**圖一**　成員資格決定登入後可選哪些租戶。角色決定能執行哪些操作。主機還須歸入該租戶，才會出現在相應的主機清單。平台管理員可審核平台設定，執行業務工作仍須另有授權。

### 建立與審核

在 [Managed Compose](docker-compose.managed.yml) 中，多租戶與設定管理可各自調整。下表是本機使用的組合。直接啟動應用程式時，預設為 Direct，未設定的多租戶與設定模式分別為 `false`、`legacy`。

| 設定 | 本機值 | 控制的行為 |
| --- | --- | --- |
| `CONTROL_PLANE_MODE` | `managed` | 登入、平台管理與稽核 |
| `CONTROL_PLANE_MULTI_TENANT` | `true` | 租戶選擇與請求範圍 |
| `CONTROL_PLANE_CONFIG_MODE` | `versioned` | 站內預覽、審核與版本歷史。使用 `gitops` 時走外部審核及同步流程 |
| `CONTROL_PLANE_TENANT_RBAC_MODE` | `legacy_only` | 主機權限仍依團隊角色判斷，成員管理另檢查租戶角色 |

首次啟用站內審核前，先備妥兩位可登入的平台管理員。若只有初始管理員，請依[切換步驟](docs/agent-ui-implementation-log.md#cfg-09a)在 legacy 階段完成第二位管理員的設定。versioned 模式下「新增帳號」只建立身分。

```mermaid
sequenceDiagram
    participant A as 提案人
    participant C as 變更中心
    participant B as 另一位平台管理員
    A->>C: 預覽差異、填寫原因、確認送審
    C-->>A: in_review（租戶尚未建立）
    B->>C: 平台層 → 待我審核
    alt 核准並套用成功
        C-->>A: applied（租戶第 1 版）
    else 退回
        C-->>A: 查看原因，修正後重新提案
    end
```

**圖二**　開啟 [租戶與服務](http://localhost:3000/?view=control&control_tab=tenants-services) → **租戶設定 → ＋ 新增租戶**。尚未加入任何租戶的平台管理員可從平台層開始。申請人不能自審。

| 欄位 | Factory 範例 |
| --- | --- |
| 租戶 ID、顯示名稱 | `factory`、Factory |
| 組織單位代碼 | `org-factory` |
| 隔離方式 | `dedicated_schema` |
| 並行配額上限 | 10 |
| 表單帶入的環境 | DEV、UAT、PROD |

建立其他租戶時請使用新的穩定 ID。核准後先確認狀態為 `applied`。新租戶預設沒有成員或服務訂閱。隔離方式記錄在控制平面，實體 schema、資料庫或部署仍須另外配置。

### 成員與主機歸戶

| 目的 | 操作位置與檢查方式 |
| --- | --- |
| 讓帳號看見租戶 | 由部署管理員建立帳號與租戶的成員對應（`cp_tenant_members`）。重新登入，確認頁首出現租戶名稱。 |
| 指派 Tenant Admin | 已加入租戶的平台管理員選 **租戶與服務 → 成員與角色 → 成員與角色（單一有效租戶綁定）**。選既有帳號、Tenant Admin 和全部租戶環境，填原因後點 **預覽差異 → 送出獨立審核**。 |
| 審核 Tenant Admin | 另一位具備該租戶操作範圍的平台管理員在同頁 **角色變更審核紀錄** 選 **核准並套用**。租戶建立申請則在 **變更中心** 處理。 |
| 接入既有 AgentOS | 由部署管理員核對主機、所屬團隊及原有角色綁定，將三者映射到相同租戶。確認原有端點及團隊憑證對應仍有效。舊主機的租戶歸屬無法用一般名稱編輯完成。 |
| 保留既有開發權限 | 本例保留原有的 Developer 角色，另經審核加入全環境 Team Admin。使用 `legacy_only` 或 `dual_intersection` 時，非平台管理員管理成員還需完整的團隊管理範圍。 |
| 調整配額 | 在 **租戶設定** 查看核定值及硬上限。核定範圍內可直接儲存，超過核定值須送審，超過硬上限會被拒絕。 |

現行介面中的角色申請與登入成員對應分開維護。新租戶尚無成員時，先由部署管理員完成首次歸戶。切換授權模式前請參閱[移轉與回復手冊](docs/agent-ui-tenant-rbac-cutover-runbook.md)。

### 租戶常見問題

```mermaid
flowchart TD
    A{"頁首有 Factory 嗎？"} -->|沒有| B["確認租戶已生效、帳號已加入<br/>再重新登入"]
    A -->|有| C{"DEV 看得到 TEST 嗎？"}
    C -->|看不到| D["清除篩選，核對主機歸戶<br/>及所屬團隊的主機讀取權"]
    C -->|看得到| E{"需要哪種操作？"}
    E -->|管理成員| G["確認 Tenant Admin、全部環境<br/>及目前模式的團隊委派"]
    E -->|執行工作| H["確認主機健康、執行權限<br/>及團隊憑證對應"]
```

**圖三**　依序檢查租戶、主機與操作權限。若送審後找不到申請，先確認審核頁面、平台層或本租戶範圍，以及登入者是否為提案人。

進階查核可參閱 [API 契約](docs/agentos-api-contract.md#versioned-configuration-api) 和 [Chrome 與 PostgreSQL 驗收紀錄](docs/agent-ui-verification-evidence.md#cfg-09a)。

## Standalone Agent UI · 2026-12-13

The [standalone frontend](https://github.com/CletusLee/agent-ui#quick-start) now includes the **Metadata Provider** architecture at [`e183ebe`](https://github.com/CletusLee/agent-ui/tree/e183ebe5fb68e168ce24ddc8dd10581794952124) (extending the [`9c000b7`](https://github.com/CletusLee/agent-ui/tree/9c000b73267256e3d37e920644821b3d0f560d22) Agno 3.2.1 baseline). Without patching AgentOS or adding `/factory/*` routes, the UI derives Workflow references on the client and lets each connection opt into **Metadata Manifest v1** snapshots (exported from this POC via `python -m integration.export_manifest --output docs/examples/manifest-v1.factory.json`), read-only **Work Items** (local JSON, server URL/file, GitHub/GitLab/Jira), or server-side **Langfuse v3** A/B comparisons via **Control Plane → Connections → Metadata & Provider Sources**. See the [Provider capability plan](docs/agent-ui-capability-plan.md#provider-scope), [Provider verification evidence](docs/agent-ui-verification-evidence.md#provider-verification), and [ephemeral Docker Compose verification](tests/provider-compose/README.md) (`Agno 3.2.1 ↔ 2.9.0`, live Langfuse v3, `I1`–`I5`).

The earlier standalone baseline (`9c000b7`) was verified against Agno 3.2.1 with SQLite/PostgreSQL, public/Bearer auth, and the [native example](https://github.com/CletusLee/agent-ui/blob/9c000b73267256e3d37e920644821b3d0f560d22/docs/native-agentos.md). Choose **Connect without a token** for a public server or supply its AgentOS token. Leave **Optional /factory endpoints** unchecked for native use. For a Factory deployment, enable only the routes it provides.

The standalone checkout and the [Compose UI build](Dockerfile.ui) use different sources. The Compose build applies the Lab patch to a pinned earlier frontend revision. Use the standalone checkout to reproduce the [3.2.1 verification](docs/agent-ui-verification-evidence.md#2026-12-13-agentos-321-最終驗收), including streaming, session history and capability-aware navigation. **System → Capabilities** shows the current connection's results and supports a read-only **Re-check**. When session storage is absent, live Chat remains available without restored history.

The 3.2.1 checks cover SQLite and PostgreSQL, public and Bearer connections, seven Factory extensions and a synthetic Langfuse A/B comparison. The 51-capability interface matrix uses intercepted responses. A Workflow run without a top-level session ID can be compared when its stored root events verify the full identity. Agent and Team runs without sufficient identity evidence remain unavailable for comparison. External Trace pages and their correlation with existing production runs were not verified. [Capability plan](docs/agent-ui-capability-plan.md#capability-aware-ui-scope) · [Implementation notes](docs/agent-ui-implementation-log.md#capability-aware-ui-implementation) · [Acceptance evidence](docs/agent-ui-verification-evidence.md#2026-12-13-agentos-321-最終驗收) · [API contract](docs/agentos-api-contract.md#capability-aware-ui-api) · [Factory test setup](tests/agent-ui-factory/README.md)

## Agent UI Control Plane · 2026-12-12

[Run two live AgentOS instances](#two-local-agentos-instances) · [Import the tested profiles](docs/agentos-connections.json) · [View the live checks](#live-verification-on-2026-12-12)

The `agent-ui-delivery` frontend adds **Control Plane** after System. Overview remains the default. The [capability plan](docs/agent-ui-capability-plan.md#cp-00-scope) defines this release. The [proposal](docs/agent-ui-control-plane-plan.md) and [product comparison](docs/agent-ui-control-plane-research.md) cover future work.

- Open [Connections](http://localhost:3000/?view=control) and choose **Add AgentOS**. Use LOCAL with `http://localhost:7777` for a local deployment. Enter the existing AgentOS token in the masked field. **Save** works offline. **Save & switch** verifies configuration before activation. Only HTTPS is allowed in PROD.
- Use the header or sidebar to switch the nine original workspaces. Each profile has a separate in-memory token, even for identical URLs. After a reload, enter the token again or import an encrypted backup. Switching discards the previous deployment’s selections and stops local reception. Remote runs continue unless explicitly stopped.
- **Export** saves all local connection settings in JSON. To restore multiple tokens later, check **Include tokens in an encrypted backup**, confirm a password of at least 12 characters and download the file. Keep the password separately. Only tokens present in this tab can be backed up.
- **Import** a trusted file (up to 500 profiles, 1 MiB), unlock it if needed and review the destinations. Confirm to add new IDs and restore missing tokens on identical profiles. Existing settings and tokens are kept. Choose **Switch** when ready to verify a connection. No AgentOS request is made during file transfer. [Import preview](docs/screenshots/control-import.jpg) · [Mobile export](docs/screenshots/control-export-mobile.jpg)
- [Operations](http://localhost:3000/?view=control&control_tab=operations) reads pending approvals, queue counts and schedules for the active deployment. Expand jobs and schedule history as needed. Verified Run links include the database, component and session. Trace searches retain the exact Run and Session IDs.

- Use **Operations → Needs attention** to follow a failure, then **Runs → Compare runs** to select a baseline within the same database and component. [Configuration Diff](http://localhost:3000/?view=control&control_tab=configuration-diff) compares two deliberately captured configuration snapshots in this tab.
- Open **Search** with Ctrl+K or ⌘K. Pin a filter with **Save view → My views** in Runs or Observe. Reopening a Runs filter requires an explicit session selection. Shared filters require local target confirmation.

Run these commands from the repository root with Node.js 20+ and pnpm 9.15.5. Open the UI on port 3000 for direct connections. The browser must be able to reach the target and the AgentOS must allow the UI origin. CP-00 never redirects localhost:7777 to the Compose proxy.

```sh
# Clone once if the separate frontend checkout is missing.
git clone https://github.com/CletusLee/agent-ui.git agent-ui-delivery
cd agent-ui-delivery
pnpm install --frozen-lockfile
pnpm dev
```

**Direct** is the only data source for `pnpm dev` and for `pnpm build` followed by `pnpm start` on port 3000. Click the badge to verify the selected URL and the latest Health, Runtime and Configuration checks. **Connected** confirms readable configuration for that credential. It does not certify that a model will answer. A failed request stays failed.

For an offline demonstration run `pnpm dev:mock` in `agent-ui-delivery` and open [Control Plane on 127.0.0.1:3198](http://127.0.0.1:3198/?view=control). Look for the orange **MOCK DEVELOPMENT MODE** banner and **Simulated**. URLs are labels only. **Test scenarios** changes one of five sample deployments to healthy, missing credentials, 401, 403 or offline. Chat marks replies **SIMULATED**. Use sample text only. No AgentOS, proxy, database, real token or model call is needed. **Reset examples** or reload to discard changes. Close the tab, stop the preview with Ctrl+C and open port 3000 to return to Direct. See [isolation checks and evidence](docs/agent-ui-verification-evidence.md#cp-mock-verification).

For automated checks, stop the manual demo first, run `node tests/control-browser.mjs` and open [the test suite](http://127.0.0.1:3198/?view=control&suite=main). Only the automation copy recognizes `suite`. Use synthetic values only. The [verification record](docs/agent-ui-verification-evidence.md#cp-00-verification) lists the scenarios. The separate frontend checkout provides Control Plane. The Compose backend supports two instances, while the pinned UI patch and Docker UI image still use the earlier interface.

For the five additional frontend features, run `node tests/control-browser.mjs --frontend` in `agent-ui-delivery`. Open the [Operations demo](http://127.0.0.1:3199/?view=control&suite=demo) or [Search demo](http://127.0.0.1:3199/?view=control&suite=search-demo) on the isolated test origin. Use synthetic credentials only. See [comparison and operations evidence](docs/agent-ui-verification-evidence.md#cp-frontend-verification), [search and saved views evidence](docs/agent-ui-verification-evidence.md#global-search-and-saved-views-verification) and the [regression log](docs/agent-ui-regression-log.md).

The frontend recognizes an existing `data-feedly-mini="yes"` marker on `<body>` during hydration and keeps other Next.js diagnostics enabled. Reload older tabs after updating. Automated suites such as `preview` and `files` reset the test origin’s saved list.

![Connections with synthetic AgentOS profiles](docs/screenshots/control-connections.jpg)

[Operations](docs/screenshots/control-operations.jpg) · [Mobile connections](docs/screenshots/control-mobile.jpg) · [Mobile editor](docs/screenshots/control-editor-mobile.jpg)

## Two local AgentOS instances

The optional `dual` profile adds one API process. From `pocs/agno` with the [local environment configured](#clone-and-initialize), start only the two backends and their shared PostgreSQL service. Use the Direct frontend above on port 3000. The older Compose UI image lacks the connection manager.

```sh
docker compose --profile dual up -d agentos agentos-secondary
docker stats --no-stream factory-agentos factory-agentos-secondary
```

If a primary is already running with a healthy Compose database, use `docker compose up -d --no-deps agentos-secondary` alone. Stop the extra process with `docker compose stop agentos-secondary`. Its data persists. Plain `docker compose up -d` skips the optional service on a fresh start.

| LOCAL profile | Default browser URL | PostgreSQL schema | Output |
| --- | --- | --- | --- |
| Factory Primary | `http://127.0.0.1:7777` | `ai` | `./swarm-output` |
| Factory Secondary | `http://127.0.0.1:7779` | `ai_secondary` | `agentos_secondary_output` volume |

Set `AGENTOS_PORT` or `AGENTOS_SECONDARY_PORT` in `.env` to change host ports. The secondary listens on loopback only and runs one worker without reload, capped at 0.75 CPU and 768 MiB. Both services use the same model credentials, AgentOS key, definitions and Langfuse settings. Separate schemas keep sessions and queues apart within the same PostgreSQL account.

### Live verification on 2026-12-12

To reuse the tested URLs, download [agentos-connections.json](docs/agentos-connections.json) and choose **Import** in [Control Plane](http://127.0.0.1:3000/?view=control). Review both destinations and confirm. Choose **Add token** for each connection and supply the local `OS_SECURITY_KEY`. The file contains no credentials. If your primary uses the default port, edit its URL to use 7777 before connecting.

Port 7777 was occupied, so the test reused the existing primary on **7787** and started the secondary on **7779**. In [Connections](http://127.0.0.1:3000/?view=control), add each LOCAL URL, enter `OS_SECURITY_KEY` from `.env`, then choose **Test connection** and **Save & switch**. Use **Switch** to return to the primary.

| Check | Observed on both instances |
| --- | --- |
| Direct browser connection | Health, Runtime and Configuration returned HTTP 200. Each listed 26 agents, 3 teams and 2 workflows. |
| Model response via API | One short request to `POST /agents/sdlc-ticket-agent/runs` per instance completed with `PONG`. |
| Session isolation | Each new session returned 200 on its own instance and 404 on the other. |
| Operations after switching | Sessions, run previews, approvals, queue stats and schedules returned 200 from the selected port. The secondary returned an empty `counts` object, so Queued jobs shows a dash. |

After these checks, Docker reported 153.6 MiB for the secondary, with no restart or OOM kill. This sample covers light use only. Team and workflow execution were outside this check.

![Secondary active with both real connections and three successful checks](docs/screenshots/dual-secondary.png)

![Secondary Operations showing the test session and successful refreshes](docs/screenshots/dual-operations.png)

![Primary active again after switching back in the same tab](docs/screenshots/dual-primary.png)

## Earlier Agent UI deployment (2026-12-11)

The earlier Agent UI included nine workspaces, from Overview and Chat through Workflows, Data, Observe, and System. Observe provides native Trace searches, a span waterfall and inspector, daily and operational Metrics, native Evaluations, and read-only Langfuse A/B comparisons. The 375 px layout uses a compact top navigation and full-width workspace. The Agent UI README includes desktop and mobile screenshots. The [implementation log](docs/agent-ui-implementation-log.md) records the current image and deployment checks.

The earlier deployment recorded live Metrics and one completed Queue job on AgentOS 3.2.1. At that time, native Traces, Evaluations, Memory, Learnings, Approvals, and Schedules returned empty lists. Knowledge and the Testing Agent File System remain unconfigured. The [capability plan](docs/agent-ui-capability-plan.md) and [verification evidence](docs/agent-ui-verification-evidence.md) track production checks awaiting data, including Trace correlation and the remaining lifecycle and accessibility checks.

This POC loads the factory's shared agent, team, skill, and workflow definitions into Agno AgentOS. PAY-482 is an example code work item passed to the shared `software-delivery` workflow: it supplies acceptance criteria and a candidate change, runs tests in an isolated workspace, and proceeds through expert review to the human review gate. LibreChat, Backstage, and Langfuse provide chat, a catalog, and tracing.

PAY-482's external ticket, CI, revisions, human approval, and release are simulated. The example code and its three unit tests run locally. For each workflow run, the candidate change supplied by the work item is applied and tested in an isolated directory. Agents provide design and review recommendations. The workflow stops before human review, without committing or deploying.

## Architecture

```mermaid
flowchart LR
    U[User] --> B[Backstage<br/>Agent catalog and relationships]
    U --> C[LibreChat<br/>Agent and team chat]
    B -->|Select agent or team| C
    C --> G[Agno Gateway]
    G --> A[Agno AgentOS]
    U --> UI[Agno Agent UI]
    UI -->|Primary| A
    UI -.->|Optional Direct connection| S[Secondary AgentOS]
    A -->|ai| PG[(AgentOS PostgreSQL)]
    S -->|ai_secondary| PG
    S -.->|OpenTelemetry| L
    A -->|OpenTelemetry| L[Langfuse]
    B -->|Workflow report| R[HTML report]
    L --> LP[(PostgreSQL / ClickHouse<br/>Redis / object storage)]
    C --> M[(MongoDB)]
    B --> BP[(Backstage PostgreSQL)]
```

| Component | Function | Local entry point |
| --- | --- | --- |
| Backstage | Catalog and dependencies for 26 agents, 3 teams, and 2 workflows | http://localhost:7007 |
| LibreChat | Select an agent or team for text chat | http://localhost:3080 |
| Agent UI | Workflow／Agent／Team design details, sessions and run inspection | http://localhost:3000 |
| AgentOS | API for agents, teams, workflows, and sessions | http://localhost:7777/docs |
| Secondary AgentOS | Optional `dual` profile with separate sessions and queues | http://127.0.0.1:7779/docs |
| Langfuse | Traces, observations, graph, and timeline | http://localhost:3001 |
| Gateway | LibreChat-to-AgentOS adapter and HTML report entry point | http://localhost:7778/report |

The gateway maps the model ID selected in LibreChat to an AgentOS agent or team and maps each user and conversation to an AgentOS session. It supports text and returns the completed agent response. Backstage uses guest access. Langfuse traces and workflow graphs are available through the local service or HTML report.

## Prerequisites

- Docker Desktop with Docker Engine running and Compose supporting `!override` (tested with v2.40.3).
- Python 3.9 or later for setup. Docker images supply the Python packages used by the POC.
- Git and an API key for an accessible model provider. The first build downloads Backstage, LibreChat, other images, and packages, so allow time and several GB of storage.
- Available ports 3000, 3001, 3080, 5532, 7007, 7777, and 7778.

## Clone and initialize

The following commands work in PowerShell and macOS or Linux shells.

```sh
git clone https://github.com/CletusLee/AI-Software-Factory-Lab.git
cd AI-Software-Factory-Lab
cd pocs/agno
python integration/setup_env.py
```

If you choose a different clone directory name, enter that directory instead. The setup tool creates `.env` from `.env.example` and generates missing local service keys. Existing values are preserved when it is run again.

Edit `.env` and provide a model provider API key. The template defaults to the MiniMax OpenAI-compatible endpoint and model ID used for the local demo. Adjust all three fields for another compatible provider.

```dotenv
OPENAI_API_KEY=your-api-key
OPENAI_BASE_URL=https://api.minimax.io/v1
MODEL_ID=MiniMax-M3.1-Flash
```

The setup tool generates other service keys. Fill in `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` after creating a Langfuse project. Keys are stored in the Git-ignored `.env` and should not be committed.

## Start the services

The default Compose file uses the [public Agno AgentOS image `cletus/agno-agentos:3.2.1`](https://hub.docker.com/r/cletus/agno-agentos/tags); Docker Hub contains this version, so testers do not need to build AgentOS. The image supplies the pinned Agno/Python runtime. This POC still needs a clone because Compose mounts Factory definitions, workflow handlers, scenario fixtures, and integration code from the repository.

```sh
docker compose pull agentos
docker compose build backstage agent-ui
docker compose up -d
docker compose ps
```

To rebuild the AgentOS image locally after changing `requirements.lock` or `Dockerfile.agentos`, use the build overlay explicitly:

```sh
docker compose -f docker-compose.yml -f docker-compose.build.yml build agentos
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d agentos
```

This rebuild writes the same `cletus/agno-agentos:3.2.1` local tag. The first Backstage and Agent UI builds may take several minutes. Once database health checks and initialization complete:

### Iterate on Agent UI without rebuilding the image

For edits under `agent-ui-delivery/src`, use the dev overlay. It reuses the already-built Agent UI image for dependencies and bind-mounts the workspace source into a Next.js dev server. The production and dev services both use host port 3000, so switch between them:

```sh
# Stop production UI, then run the mounted source on port 3000
docker compose -f docker-compose.yml -f docker-compose.ui-dev.yml --profile ui-dev stop agent-ui
docker compose -f docker-compose.yml -f docker-compose.ui-dev.yml --profile ui-dev up -d --no-deps agent-ui-dev
docker compose -f docker-compose.yml -f docker-compose.ui-dev.yml --profile ui-dev logs --tail 50 agent-ui-dev

# Restore the production UI when the iteration is done
docker compose -f docker-compose.yml -f docker-compose.ui-dev.yml --profile ui-dev stop agent-ui-dev
docker compose -f docker-compose.yml up -d --no-deps agent-ui
```

Next dev is configured to hot-reload edits under `src/`; dependency, Next config, Dockerfile, or production build changes still need an image build. The original image used a same-origin proxy. The current development checkout calls the selected URL directly. Use the dev overlay for source iteration when Watchpack remains stable, and the production image for final build/runtime acceptance.

### Earlier proxy-based fixture

The port 3002 commands below apply to the pre-CP-00 source. The current frontend expects a browser-reachable URL and skips the container-only mock. Use the port 3198 suite above for CP-00.

For deterministic UI state and error-recovery checks without touching real AgentOS data, the fixture overlay runs a local mock and a bind-mounted UI on host port 3002. It uses fabricated responses, requires no AgentOS token, publishes no mock port, and is isolated from production data paths:

```sh
docker compose build agent-ui
docker compose -f docker-compose.yml -f docker-compose.ui-fixture.yml --profile ui-fixture up -d --no-deps agentos-mock agent-ui-fixture
docker compose -f docker-compose.yml -f docker-compose.ui-fixture.yml --profile ui-fixture logs --tail 50 agent-ui-fixture
```

Open `http://127.0.0.1:3002`. Available session DB fixtures include successful empty results, 403, one-time 503, one-time dropped connection, slow DB A, and fast DB B. `/?view=workflows` exposes unknown `loop`, `router`, and `custom_step` labels. The synthetic Metrics scenario is `/?view=observability&observability_view=metrics&metrics_start=2026-11-17&metrics_end=2026-11-18`; it returns an operational runs summary with `success_rate=0` and a daily row that omits `token_metrics.total_tokens`, allowing the UI's 100% failure-rate and incomplete-token states to be inspected. These are fabricated display fixtures only; they do not represent real failed runs, real token usage, or AgentOS date-boundary semantics. Stop only the fixture containers when finished:

```sh
docker compose -f docker-compose.yml -f docker-compose.ui-fixture.yml --profile ui-fixture stop agent-ui-fixture agentos-mock
```

1. Open Backstage, select **Guest**, and search the Catalog for an agent, team, or workflow. Component pages show catalog dependencies, and the workflow report shows the example flow and saved run data.
2. Open LibreChat, create a local account, and sign in. Select the **Agno** endpoint and a model such as `knowledge-team` or `sdlc-ticket-agent`.
3. Select `sdlc-ticket-agent` in LibreChat and check PAY-482's `passed` scenario for Release Review readiness. See the example prompt and actual response under [Screen captures](#screen-captures).
4. To run the shared multi-agent `software-delivery` workflow, use the AgentOS commands below. The LibreChat gateway currently exposes agents and teams as chat models and does not start that workflow from this single-agent conversation.

The shared agent, team, skill, and workflow sources are in `definitions/` at the repository root. After first startup or a definition change, use Python and Docker Compose from `pocs/agno/` to deploy them:

```sh
python integration/deploy.py validate
python integration/deploy.py deploy
python integration/deploy.py status
```

Deployment validates references, creates a local content-hash snapshot, generates the Backstage Catalog and LibreChat model list from the same version, recreates services, and checks AgentOS, gateway, and Backstage versions or targets. Container data volumes are retained. Backstage Catalog processing can be delayed, so deployment waits for it. If deployment fails and a previous version exists, it attempts a rollback. This local POC deployment can briefly interrupt services and is not an atomic cross-service switch.

```sh
python integration/deploy.py rollback
python integration/deploy.py rollback --revision <16-character-revision>
```

Snapshots reside in Git-ignored `deployment/releases/`. Rollback requires a previous successful deployment, and `status` lists available revisions. It rolls back definitions, not code, databases, or run records. If an interrupted deployment leaves `deployment/.deploy.lock`, confirm no deployment is running before manually removing the empty directory.

### Definitions and relationships

```text
../../definitions/
  agents/<agent-id>-<agent-name>/agent.json, prompt.md
  teams/<team-id>/team.json, prompt.md
  skills/<skill-id>/SKILL.md
  workflows/<workflow-id>/workflow.json
```

Each agent JSON contains its ID, inputs, outputs, and skills. `prompt.md` defines its role, tasks, output, and constraints. Agno loads skills through `Skills` / `LocalSkills`, with each agent bound only to its assigned skills. A skill is guidance that the model may read when needed, and its use on every run is not guaranteed. Teams list members available for delegation. Workflows specify order, conditions, parallel steps, and registered Python handlers. Handlers and tools remain in `native_workflows.py` and `app.py`. Adding a handler requires updating code and the validation allowlist.

Backstage Catalog component pages show agent and skill dependencies under **Depends on components**, and workflow pages list the agents used by the flow. These relationships are derived from the workflow definition. `dependsOn` refers to predecessor steps or skills, while team dependencies indicate members available for delegation. They are static possible relationships, not a record of direct model calls. The local **Catalog Graph** page did not display nodes during this capture, so the component pages below show the relationships. Use Langfuse traces for actual delegation, inputs, outputs, and timing. Python gates are not displayed as agents in agent-to-agent relationships.

`software-delivery`: Evidence Gate → (READY) Knowledge Team → Planner → Orchestrator → Architect → parallel Coder/Infrastructure/Integration → Apply Candidate Change in an isolated workspace → Candidate Verification using the acceptance command → (PASS) parallel Testing/Security/Reliability → Reviewer → Risk & Approval → await human review. Evidence mismatch, failed candidate tests, or a required agent failure stops the flow for evidence or rework, or yields `UNKNOWN`. `continuous-improvement` runs Observability Team → Governance Team → Improvement → Optimization, with checks that stop the flow on failure.

Compared with the factory reference architecture, rework after failed review, reassignment after failed verification, and Release/Documentation and knowledge ingestion after human approval are not yet automated. Candidate Verification runs deterministic tests. Testing, Security, and Reliability agents provide additional review recommendations, not a full security scan or formal QA. Knowledge Team is a fixed workflow step, while its actual member delegation varies by run. Enterprise permission enforcement, formal QA/Release gates, and complete Outcome and Delivery Flow observability remain unimplemented.

## Enable Langfuse observability

1. Open http://localhost:3001 and create a local account, organization, and project.
2. Create API keys in project settings and enter the public and secret keys in `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` in `.env`.
3. Recreate AgentOS to load the keys.

```sh
docker compose up -d --force-recreate agentos
docker compose logs --tail 50 agentos
```

When the logs show `Langfuse OTel tracing enabled`, send a question from LibreChat or Agent UI, then inspect the new trace in Langfuse Tracing. AgentOS uses the Langfuse OTLP endpoint inside the Docker network. AgentOS can run without Langfuse keys, but those runs will not be exported to Langfuse.

## How the shared workflow handles PAY-482

PAY-482 is an input to the shared factory workflow. `../../scenarios/pay-482/work-item.json` supplies the work ID, problem description, acceptance criteria, permitted files, candidate diff, and test command. Agents and the workflow are pre-registered from `../../definitions/` and executed by Agno.

The Agno adapter maps the lowercase work ID to `../../scenarios/<work-id>/work-item.json`. Each candidate workspace is stored under `swarm-output/workspaces/`. Other POCs can use their own scenario storage while preserving the work item and evidence semantics.

The defect is that the old payment ledger silently returned the previous amount when it received the same event ID with a different amount. The new regression test must fail against the faulty baseline. The candidate change raises `ValueError` for a different payload and retains the original entry, while retries with the same payload remain idempotent. The fix is also present in the shared example `../../scenarios/pay-482/payment_demo.py`.

The fix is:

```python
if event_id in self.entries:
    if self.entries[event_id] != amount:
        raise ValueError(f'conflicting payload for event {event_id!r}')
    return self.entries[event_id]
self.entries[event_id] = amount
return amount
```

`Software Delivery` executes these steps:

1. Evidence Gate reads the declared evidence scenario and determines readiness. External ticket, CI revision, and approval data are explicitly simulated. Actual candidate tests run after the change is applied.
2. Knowledge Team, Planner, Orchestrator, Architect, and parallel experts review the requirements and candidate change using the shared definitions.
3. Apply Candidate Change creates a unique `swarm-output/workspaces/<work-id>/<run-id>/` workspace, copies declared files from the faulty baseline, confirms the regression test fails, and applies the exact work item change. Mounted source outside the workspace is read-only.
4. Candidate Verification runs the work item's Python test command in that workspace and saves the diff, baseline failure output, and post-change test output.
5. Only passing acceptance results proceed through Testing/Security/Reliability, Reviewer, and Risk & Approval. The Reviewer must return a structured decision. Explicit blockers produce `READY_FOR_REWORK`, an unreadable decision produces `UNKNOWN`, and only a clear review reaches the human review gate.

Each Agno agent also has a `load_work_item_context` tool. Given a `work_id`, it returns that item's permitted source and test files, acceptance criteria, and only the project skills assigned to that agent and experiment variant. Work-item data is resolved for each call, so concurrent work items do not modify shared agent skill settings. `PAY-482` and `INVENTORY-101` demonstrate isolated project-specific rules.

The example applies a reviewed candidate diff supplied by the work item. The Coder Agent reviews and comments on it. **The POC does not yet have the LLM generate and directly apply a code patch.** The candidate workspace changes on disk, but the read-only source is not overwritten and no Git commit or deployment is created.

### Local code tests

```sh
docker compose exec -T agentos python -m unittest -v test_payment_demo
```

The unit tests cover a retry with the same payload, distinct events, and rejection of the same event ID with a different amount while retaining the original entry. Concurrency, database transactions, webhook signatures, and production release need further verification.

Run the four Software Delivery evidence scenarios and the Continuous Improvement workflow:

```sh
docker compose exec -T agentos python native_demo_run.py
```

| Scenario | Sample input evidence | Expected Software Delivery result |
| --- | --- | --- |
| `ready` | Simulated candidate and tested revisions match, and local tests pass | `READY_FOR_HUMAN_REVIEW` |
| `stale` | Simulated tested and candidate revisions differ | `NOT READY` |
| `timeout` | Simulated CI lookup times out | `UNKNOWN` |
| `fail` | Simulated concurrency check fails | `NOT READY` |

The `ready` path applies the PAY-482 candidate change and runs tests in the isolated workspace. The other scenarios stop at Evidence Gate. The script writes `swarm-output/native-results.json`, with candidate workspaces and regression evidence under `swarm-output/workspaces/`. Model calls may take time. If an improvement workflow step fails, the script exits nonzero and retains recorded results.

### Agent and workflow experiments

The experiment runner seeds hosted Langfuse datasets from the checked-in cases, calls the Agno API with W3C trace context and work-item headers, and records scores, model settings, installed Python package versions, definition revision, source-case revision, Agno run ID, and trace ID. Token counts and duration are included when AgentOS returns them; cost stays null until a reliable price source is configured. Dataset run names preserve each variant and repetition for comparison in Langfuse. Before seeding, verify that the self-hosted Langfuse server is version 3.63.0 or later for Python SDK v4 dataset experiments. The runner requires the configured Langfuse keys and a running AgentOS and Langfuse stack. For reproducible image tracking, set `LANGFUSE_WEB_IMAGE_ID` and `LANGFUSE_WORKER_IMAGE_ID` in `.env` to the outputs of `docker image inspect --format '{{.Id}}' langfuse/langfuse:3` and `docker image inspect --format '{{.Id}}' langfuse/langfuse-worker:3`; otherwise the run records `UNRECORDED`.

Seed or update the fixed datasets:

```sh
docker compose run --rm --no-deps agentos python native_experiment_run.py --seed
```

Run Testing A and B against the same dataset. A uses the agent's existing role skills. B adds the project skill selected by each work item:

```sh
docker compose run --rm --no-deps agentos python native_experiment_run.py --target agent --agent-id factory-09 --variant A --run-label trial-1
docker compose run --rm --no-deps agentos python native_experiment_run.py --target agent --agent-id factory-09 --variant B --run-label trial-1
```

The Testing development dataset includes complete PAY-482 coverage and a copy missing the original-ledger assertion. The INVENTORY-101 case is kept in a separate holdout dataset. Evaluator references stay in each dataset's expected output and are not included in the agent request. Compare the development runs under **Datasets → Experiments**. After selecting a candidate, run both variants once against the holdout with `--split holdout`. Repeat development comparisons for the Coder with `--agent-id factory-04`.

```sh
docker compose run --rm --no-deps agentos python native_experiment_run.py --target agent --agent-id factory-09 --variant A --split holdout --run-label holdout-1
docker compose run --rm --no-deps agentos python native_experiment_run.py --target agent --agent-id factory-09 --variant B --split holdout --run-label holdout-1
```

Compare the existing and candidate final review gate against fixed review outputs:

```sh
docker compose run --rm --no-deps agentos python native_experiment_run.py --target review-gate --dimension workflow --variant A --run-label trial-1
docker compose run --rm --no-deps agentos python native_experiment_run.py --target review-gate --dimension workflow --variant B --run-label trial-1
```

Run the full Software Delivery workflow against the same cases, holding the review gate fixed while comparing project skill variants:

```sh
docker compose run --rm --no-deps agentos python native_experiment_run.py --target workflow --dimension skill --variant A --run-label trial-1
docker compose run --rm --no-deps agentos python native_experiment_run.py --target workflow --dimension skill --variant B --run-label trial-1
```

Check each item's score and trace before selecting a version. Langfuse run aggregates do not replace review of critical regressions. Workflow and gate cases receive `outcome_correct` plus categorical `gate_violation` (`CLEAR`, `VIOLATION`, or `UNKNOWN`). A full workflow run stores its overall result on the experiment item. A direct agent run scores that agent's dataset item trace, which contains the agent observation and model/tool children. The gate dataset isolates deterministic gate behavior from LLM review quality.

### Recorded verification results

A local run using definition revision `bdcc8db58b2161b3` executed `docker compose exec -T agentos python native_demo_run.py --delivery-only`. All four Agno workflow runs were `COMPLETED` and matched their expected results. Run IDs below belong to that local AgentOS instance.

| PAY-482 evidence scenario | Agno Run ID | Workflow result | Candidate change and tests |
| --- | --- | --- | --- |
| `stale` | `eaf02df6-5311-406a-a90a-c2ed8a17d525` | `NOT READY` | No change applied; Evidence Gate blocked the run |
| `timeout` | `ecf928d8-1806-4648-820a-d378e5c4f998` | `UNKNOWN` | No change applied; Evidence Gate blocked the run |
| `fail` | `884827c0-560c-4589-8f04-984db940f420` | `NOT READY` | No change applied; Evidence Gate blocked the run |
| `ready` | `9eab0827-db2b-4a56-8116-5b63df7a5adb` | `READY_FOR_HUMAN_REVIEW` | `payment_demo.py` diff applied; baseline regression failed and post-change tests passed |

The `ready` run reached the state before human review. AgentOS gates confirmed the required agents, team, candidate change, and test steps succeeded. `released` remained `false`; approval and release were pending. Baseline output showed the work item's `test_same_event_with_conflicting_amount_is_rejected` failure, and all three PAY-482 tests passed after application. Candidate evidence and diff were saved in the ignored local artifact `swarm-output/workspaces/pay-482/62ff388d314749da93eb912ce95ec0fe/candidate-evidence.json`.

A separate `continuous-improvement` run, ID `5898977d-3a48-4af6-a0a8-12e618b78724`, completed the Observability Team, governance check, Governance Team, Improvement, and Optimization steps. Its response was saved in the ignored local artifact `swarm-output/continuous-improvement-run.json`. The `--delivery-only` invocation ran the four delivery scenarios separately from improvement. Omit the flag to run both in sequence.

The local Langfuse Public API returned HTTP 200. Five of the ten most recent traces were `POST /workflows/{workflow_id}/runs`, corresponding to the four Delivery scenarios and one Continuous Improvement run, confirming that AgentOS OTel traces reached Langfuse.

Additional checks passed for shared definitions, PAY-482 and evidence classification (4 tests), and Agno executors, the work item evidence gate, and the human review gate (5 tests). Run IDs and `swarm-output/` evidence belong to this local instance and are Git-ignored. New clones must rerun the demo for their own records. Individual model calls currently have a 90-second timeout. A provider timeout or agent failure blocks review with `UNKNOWN`.

## Screen captures

The following screenshots were captured from the local services on 2026-11-15. They are static evidence for the architecture and operation. Files are included under `docs/screenshots/` with relative paths. A new clone will have different Langfuse traces, AgentOS sessions, and run times. The captured UI contains Traditional Chinese text.

### Backstage: workflow and agent relationships

![Software Delivery workflow in the Backstage Catalog](docs/screenshots/backstage-software-delivery.png)

The `Software Delivery` Catalog page lists its agent dependencies and execution gates. The `dependsOn` description at right is a static path derived from the workflow definition. Parallel steps can assign multiple tasks at the same stage and do not imply calls between those tasks.

![Backstage Architect component and its agent and skill dependencies](docs/screenshots/backstage-architect-relations.png)

The Architect component shows a one-to-many relationship: it depends on Orchestrator and uses the `adr-documentation` and `idempotency-transaction-design` skills. These are catalog definition relationships rather than the execution timeline of a PAY-482 run.

### LibreChat: PAY-482 Release Review readiness

![Actual PAY-482 passed-scenario question and agent response in LibreChat](docs/screenshots/librechat-pay482-response.png)

In LibreChat, select **Agno → `sdlc-ticket-agent`** and enter the following prompt. This is the English translation of the Traditional Chinese prompt visible in the screenshot:

> Check whether PAY-482's passed scenario is ready for Release Review. Use candidate_revision `PASTE_THE_REVISION_FROM_THE_COMPLETED_WORKFLOW` from the latest workflow result. Call check_ticket_readiness and summarize the problem context (what happens when the same webhook event ID has a different amount), whether the candidate and tested revisions match, local acceptance test results, simulated evidence, recommended status, and next steps. Do not claim that a ticket was submitted, human approval obtained, or a release performed.

The captured response predates candidate-version matching and called `check_ticket_readiness` without a candidate revision. Current calls require the exact `candidate_revision` emitted by a completed workflow. Without a matching isolated-workspace result, the tool returns `UNKNOWN`. External ticket, CI commit, Spec, and Oracle approval details remain simulated.

This screenshot shows a single `sdlc-ticket-agent` chat. The LibreChat gateway currently routes agents and teams to AgentOS `/agents` and `/teams` runs; this chat does not apply the candidate code or run the multi-agent `software-delivery` workflow. To inspect that workflow's candidate workspace and human review gate, execute `native_demo_run.py` above and inspect the separate Langfuse workflow trace below.

### Agent UI: Ticket Readiness Agent response

![Agno Agent UI showing a PAY-482 Ready recommendation](docs/screenshots/agent-ui-sdlc-readiness.png)

This is a historical `SDLC Ticket & Spec Assistant` conversation for `scenario=passed`, captured before the tool required candidate-revision evidence. Current readiness checks use the revision returned by the workflow and the matching isolated-workspace test record. The screen marks Azure Boards and CI evidence as local simulated data.

### Langfuse: actual workflow trace

![Workflow traces received in Langfuse Tracing](docs/screenshots/langfuse-traces.png)

The trace list shows AgentOS `/workflows/{workflow_id}/runs` calls and other spans, including elapsed time, observation count, and token count. The following are actual `Software_Delivery.arun` trace graphs. The first shows the full control flow and the second enlarges the parallel branches. Click either image to see it at full size.

[![Full Langfuse Software Delivery trace graph](docs/screenshots/langfuse-workflow-graph.png)](docs/screenshots/langfuse-workflow-graph.png)

[![Parallel branches in the Langfuse Software Delivery trace graph](docs/screenshots/langfuse-workflow-graph-focused.png)](docs/screenshots/langfuse-workflow-graph-focused.png)

The selected workflow span shows `PAY-482`, `scenario=ready`, `READY_FOR_HUMAN_REVIEW`, and `released=false`, with QA/Release Owner approval pending.

![Actual PAY-482 Software Delivery input and output in Langfuse](docs/screenshots/langfuse-pay482-ready-result.png)

The Langfuse Trace ID and AgentOS Workflow Run ID are different identifiers. The POC does not currently write the Agno Run ID to the trace metadata, so consult the execution results table and Langfuse trace separately. The screenshot records the pre-human-review state with `released=false`.

## HTML report

After the run, generate the report from container data:

```sh
docker compose exec -T agentos python native_report.py
```

Open or share `swarm-output/native-report.html`, or access it locally at http://localhost:7778/report. The HTML report, run records, trace snapshots, and video are local artifacts excluded from Git. README screenshots under `docs/screenshots/` are available after cloning. The captured traces and Agent UI conversation are historical data from this environment. New clones must rerun the example to create their own records.

The report uses the current `native-results.json`. If matching `native-traces.json` and specified screenshots are available for the run session, the report generator includes them. The project does not yet automatically export each new Langfuse trace and screenshot to those files. In a new environment, inspect recent traces directly in Langfuse.

## Key files

| Path | Contents |
| --- | --- |
| `app.py` | AgentOS, database, demo tool, and Langfuse OTel configuration |
| `../../definitions/` | Shared agent, team, skill, workflow, and prompt definitions |
| `integration/registry.py`, `integration/deploy.py` | Definition validation, snapshots, deployment, revision checks, and rollback |
| `factory_swarm.py` | Legacy sequential demo and report data; not AgentOS's current definition source |
| `native_workflows.py` | Creates agents, teams, and workflows from definitions, with Python handlers such as evidence gates |
| `../../scenarios/pay-482/` | PAY-482 work item contract, faulty baseline, candidate change, and three unit tests |
| `../../benchmark/` | Shared scenarios and expected results |
| `integration/export_catalog.py` | Generates the Backstage Catalog and LibreChat model list from definitions |
| `integration/gateway.py` | LibreChat-to-AgentOS text chat adapter |
| `backstage/` | Backstage application and Docker build configuration |
| `native_demo_run.py`, `native_report.py` | Run scenarios and generate the HTML report |
| `docker-compose.yml` | Services, networks, and data volumes |

## Operations and limitations

```sh
docker compose logs --tail 100 agentos
docker compose logs --tail 100 backstage
docker compose logs --tail 100 librechat
docker compose stop
docker compose up -d
```

`docker compose down` removes containers and networks while retaining the default data volumes. Database volumes contain sessions, accounts, and Langfuse records. Back them up as needed before recreating an environment.

The local configuration uses Backstage Guest access, simplified service passwords, and local HTTP. The Agent UI asks for the AgentOS token at runtime and keeps it in memory for the current page session. The POC uses a shared OS security key and does not provide per-user authorization. External or multi-user use requires redesigned authentication, authorization, key handling, and network settings.

Backstage's live Langfuse summary, run revision lookup, and workflow trigger page are not yet implemented. The LibreChat gateway does not yet support attachments or token-by-token streaming. Model and tool behavior depends on the provider and actual evidence.
