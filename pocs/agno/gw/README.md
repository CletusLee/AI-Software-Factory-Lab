# 多租戶 RemoteAgent 實戰｜從訂閱到 Workflow 執行

支付系統部（`payment`）想在付款審查流程中呼叫知識服務部（`knowledge`）的影響分析 Agent。兩邊各有一座 AgentOS。支付方只知道 **Gateway 網址和 Agent ID**，由提供方管理模型、資料及 Run。這份指南用 UAT 的 `payment-review` → `analyze` → `impact-analysis` 示範設定與驗收。

**先看結果。** 雙方核准後，Workflow 回傳 `Analysis completed`，提供端新增 1 筆 Run。撤權後，Gateway 回 403，必要步驟失敗，提供端新增 0 筆。保險系統部（`insurance`）仍可查詢同一 Agent 的 Metadata。這是固定回覆的測試模型，用來驗證連通、授權及隔離。

[架構與角色](#架構與角色) · [設定順序](#設定順序) · [UI 申請與審核](#ui-申請與審核) · [Workflow 執行順序](#workflow-執行順序) · [實測結果](#實測結果) · [本機重跑](#本機重跑) · [排查問題](#排查問題)

![支付方的 Capability Access 已顯示 impact-analysis Authorized，並行上限為 1](evidence/ui-active.png)

*圖 1　從左到右讀。支付方 → UAT 的 impact-analysis v1 → 知識服務部。下方 Tenant subscription 顯示租戶授權，My run access 顯示個人權限。兩欄都要看。實際執行時 Gateway 還會再驗證。*

## 架構與角色

`RemoteAgent` 是支付端 Workflow 裡的遠端呼叫客戶端。真正執行 `impact-analysis` 的是知識服務端。`insurance` 只作隔離對照，未部署第三座 AgentOS。

```mermaid
flowchart LR
    U["Agent UI<br/>申請與審核"] -->|套用| DB[("PostgreSQL<br/>Versioned 訂閱與 gw_policy")]
    P["payment · AgentOS<br/>payment-review / analyze"] -->|RemoteAgent · HTTPS| G["Nginx + APISIX<br/>knowledge.gw.test:9443"]
    I["insurance<br/>Metadata 對照"] -->|GET| G
    G -->|1. forward-auth| C["Gateway Control Plane<br/>驗證身分與授權"]
    C -->|讀取| DB
    C -->|2. 允許時簽發短效 JWT| G
    G -->|3. 核准才轉送| K["knowledge · AgentOS<br/>impact-analysis"]
    K -->|回報 Run 狀態| C
    K --> R[("SQLite<br/>Run 與擁有者")]
```

| 誰負責 | 設定與判斷 | 本機實作 |
| --- | --- | --- |
| 提供方 `knowledge` | 發布 Agent、契約版本、可見租戶，管理實際執行與 Run 歸屬 | [固定模型](provider_demo.py) · [Provider 邊界](provider.py) |
| 消費方 `payment` | 在 Workflow 的指定步驟呼叫遠端 Agent，處理成功和失敗 | [Workflow](consumer_os.py) · [第二座 AgentOS](compose.two-agentos.yaml) |
| Agent UI 的 Managed Control Plane | 管理租戶、Runtime、發布與訂閱的提案、核准、版本歷史 | [Versioned store](https://github.com/CletusLee/agent-ui/blob/8aa2a835c68ff451ac6d127c6a25e9ce25a4acd0/src/lib/server/controlPlane/versionedStore.ts) |
| Gateway 的 `control` | 每次依工作負載、委派主體、訂閱和配額決策，簽發短效憑證並稽核 | [服務入口](control.mjs) · [政策](policy.mjs) · [資料表](policy.sql) |
| Nginx 與 APISIX | TLS、路由、請求格式、流量限制及向 Control Plane 詢問授權 | [Nginx](apisix-nginx.conf) · [APISIX](apisix-config.yaml) · [路由產生器](apisix.py) |

### 兩條授權路徑

| | 自主服務 | Versioned 指定步驟 |
| --- | --- | --- |
| 適用情境 | 已核准的服務自行呼叫 | 某個 Workflow 的特定步驟代表使用者呼叫 |
| 範圍 | `scope=tenant`，工作負載 `payment` | `scope=step`，工作負載 `worker`、主體 `developer`、有效父 Run |
| 權限來源 | Registry 的有效授權 | Registry 上限與已套用的 Versioned 訂閱取交集 |
| 撤權方式 | 停用 grant，遞增 Registry revision | 變更中心核准撤銷，下一次授權即讀到變更 |
| 測試 | [two_agentos_check.py](two_agentos_check.py) | [versioned_check.py](versioned_check.py) |

同一消費租戶、環境、提供租戶、發布 ID、契約版本的有效授權只能選一種範圍。**若要讓 UI 審核控制某個步驟，須先綁定該步驟。** 只開啟 Versioned 模式，既有自主服務仍依 Registry 運作。

## 設定順序

### 1. 先對齊租戶、Runtime 與發布

| 欄位 | 本例值 | 用途 |
| --- | --- | --- |
| 消費租戶、環境 | `payment`、`UAT` | UI 選支付方 Runtime，Gateway 內部環境寫成 `uat` |
| 提供租戶、元件 | `knowledge`、`agent / impact-analysis` | 提供端啟用 Runtime，發布 `SharedService`，可見性 `listed`，允許 `payment` |
| 契約 | `publicationId=impact-analysis`、`contractVersion=v1` | 兩端必須一致，版本號和訂閱修訂號分開 |
| 消費步驟 | `workflowId=payment-review`、`stepId=analyze` | 限制哪個流程步驟能用，顯示名稱為 Remote impact analysis |
| 訂閱限制 | `actions=["invoke"]`、並行 1、逾時欄位 30 秒、有效期限 | 到期或停用即拒絕。`invoke` 不自動授予讀取或取消權限 |

先在提供端確認 Agent 存在，再到 **Control Plane → Tenants & Services → Capability Access → Provide (Publications)** 確認發布。核准後可在同頁的 **Compare consumer access** 查看支付方授權。[提供方畫面](evidence/ui-published.png)

### 2. 設定 APISIX 與 TLS

1. 在 [apisix.py](apisix.py) 的本機 Registry 指定 `environment=uat`、`runtimeId=knowledge`、`host=knowledge.gw.test`、`egressPort=19082`。`check.py` 會產生或檢查 `.local/apisix.yaml`。APISIX 使用 YAML 資料面模式，停用 Control API。
2. Nginx 在 `9443` 終止 TLS，限定 Host，再轉入 `127.0.0.1:9080` 的 APISIX。只有內部 `front` 網路能用這個服務名稱，主機沒有對外發布此連接埠。
3. `gw-uat-knowledge` 路由只接受原生 Agent、Team、Workflow 的 Metadata、建立 Run、讀取 Run、取消 Run。前置檢查會拒絕多餘查詢字串、重複標頭及模糊路徑。`limit-req` 按來源位址限流，速率 100、突發 200，與訂閱並行配額分開。
4. `forward-auth` 透過 `127.0.0.1:19081` 轉至 `https://control:8443/internal/v1/authorize`。授權成功後使用新的 Authorization，清除委派與操作標頭。`127.0.0.1:19082` 再轉至 `https://provider:8443`。兩個內部出口都由 Nginx 使用 mTLS，APISIX 的 upstream 重試次數為 0。
5. [節點驗收](apisix_gate.py) 核對設定摘要、未授權拒絕、授權 Metadata 與 `no-store`。Control Plane 不可用時回 503，禁止降級繞過授權。

<details><summary>查看本次匯出路由的設定截圖</summary>

![APISIX 路由摘要，含 Host、方法、forward-auth 與 upstream](evidence/gateway-route.png)

</details>

### 3. 設定 Control Plane 與 Gateway 綁定

Agent UI 使用下列模式。UI 帳號、Session、租戶歸屬及角色要先建好，參考 [租戶管理圖解](../README.md#factory-租戶管理圖解)。[UI migrations](https://github.com/CletusLee/agent-ui/tree/8aa2a835c68ff451ac6d127c6a25e9ce25a4acd0/db/migrations) 建立發布、訂閱、變更及修訂表。Gateway 的 `gw_policy` 另存工作負載、Runtime 和授權範圍。

```dotenv
CONTROL_PLANE_MODE=managed
CONTROL_PLANE_MULTI_TENANT=true
CONTROL_PLANE_CONFIG_MODE=versioned
```

下例是 [Versioned 聯測](versioned_check.py) 使用的 **Registry 步驟欄位節錄**。實際設定須帶入可信 Runtime UUID、完整授權目標、有效期限與工作負載。`managed` 代表實際 UI schema，測試使用隨機臨時 schema。勿把這段當作整份快照套用。

```json
{
  "scope": "step",
  "consumerRuntimeId": "11111111-1111-4111-8111-111111111111",
  "workflowId": "payment-review",
  "stepId": "analyze",
  "actions": ["invoke"],
  "versioned": {
    "schema": "managed",
    "providerRuntimeId": "44444444-4444-4444-8444-444444444444"
  }
}
```

- 兩個 UUID 分別對應支付方與知識方的 `cp_runtimes.id`。提供方在 Gateway 的本機識別名稱為 `knowledge`，不要把名稱填進 UUID 欄。
- 啟用此綁定時，Gateway 必須能在**同一個 PostgreSQL 資料庫**查詢 UI schema。預檢、預約與授權都會比對啟用中的 Runtime、發布、訂閱、`applied` 修訂、期限及緊急暫停。異動無須重寫 APISIX YAML。
- `GW_CERT_DIR`、`GW_CONSUMER_RUNTIME_ID`、`GW_PROVIDER_RUNTIME_ID` 屬於另一路 UI 委派與管理通道，見[交付設定](#ui-與交付)。本例 Workflow 經 RemoteAgent 直接呼叫原生 Gateway 路徑。

## UI 申請與審核

以下為隔離版 Agent UI 的**實際瀏覽器截圖**，使用三個測試帳號。畫面中的 `Legacy Team` 是這次 UI 示範的角色模式。這套 UI 使用模擬上游，實際 Gateway 聯測另以真實租戶 API 路由及兩座 AgentOS 執行。兩次測試共用案例名稱，資料庫及變更 ID 各自獨立。

1. **支付方提出申請。** 選擇支付系統部與 UAT，進入 **Control Plane → Tenants & Services → Capability Access → Use (Catalog)**。找到 `impact-analysis`，確認提供方、環境及版本，再按 **Request access**。[申請前的目錄](evidence/ui-start.png)
2. **指定步驟。** 選支付方 UAT Runtime，填 `payment-review`、`analyze`、並行上限 `1`、逾時 `30`、到期日和申請原因。請依實際流程替換表單的預設 Workflow 與 Step ID。

![支付方申請 impact-analysis，指定消費 Runtime、Workflow、Step、配額與期限](evidence/ui-request.png)

3. **預覽後送審。** 按 **Next · Preview changes**，確認兩方審核要求，再按 **Submit for review**。此時只建立待審變更，既有權限保持不變。[預覽差異](evidence/ui-preview.png) · [送審收據](evidence/ui-catalog.png)
4. **兩方分別核准。** 消費方獨立審核者到 **Change Center → Awaiting my review** 按 **Approve**，接著由知識方審核者核准。申請人不能自審，同一人不能代表兩方。[消費方待審](evidence/ui-consumer-review.png) · [第一票完成](evidence/ui-consumer-review-done.png)

![提供方 Change Center 已收到第一票，仍顯示 In review，等待第二方核准](evidence/ui-provider-review.png)

5. **確認生效。** 看到 [Approved and applied](evidence/ui-provider-review-done.png) 後，回到支付方 [Capability Access](evidence/ui-active.png) 確認 `Authorized`，再到 [Change history](evidence/ui-history.png) 核對修訂。`Run preflight` 用於檢查依賴與權限，不會建立 Provider Run。
6. **撤銷與恢復。** 選 [Revoke access](evidence/ui-revoke.png)，填寫原因並送審。聯測由獨立消費方審核者核准撤銷。恢復時建立新訂閱並重新取得兩方核准。撤權截圖只示範入口，實際拒絕結果見下表。

### 如何判斷訂閱已生效

| 動作 | 租戶 API 路徑尾段 | HTTP | 回應狀態 | 變更修訂 |
| --- | --- | ---: | --- | ---: |
| 預覽 | `POST /config/plans` | 200 | `review` | — |
| 送審 | `POST /config/changes` | 202 | `in_review` | 1 |
| 支付方審核 | `POST /config/changes/{id}/decisions` | 200 | `in_review` | 2 |
| 知識方審核 | `POST /config/changes/{id}/decisions` | 200 | `applied` | 3 |

路徑前綴為 `/api/control-plane/v1/tenants/{tenantId}`。**第一票 HTTP 200 仍是待審。** `changeRevision` 代表這筆提案的進度，套用後的訂閱有自己的 `revision`。Gateway 稽核另記 `changeId`、`subscriptionId`、`subscriptionRevision` 及 Registry 版次，方便回查授權來源。

## Workflow 執行順序

使用者或測試程式送出 `POST /workflows/payment-review/runs`。支付端 AgentOS 在內部 loopback `8001` 接收，進入必要步驟。下圖展開一次 Versioned 呼叫。

```mermaid
sequenceDiagram
    participant W as 支付方 Workflow
    participant R as RemoteAgent
    participant G as Nginx / APISIX
    participant C as Control Plane
    participant K as 知識方 AgentOS
    W->>C: 受信執行端取得步驟證明並預約配額
    W->>R: 執行 analyze
    R->>G: POST /agents/impact-analysis/runs
    G->>C: forward-auth 檢查原方法、路徑、身分與操作
    alt 訂閱有效且配額可用
        C-->>G: 簽發短效 JWT
        G->>K: mTLS 轉送至 Provider
        K-->>G: 回傳 run_id、狀態與內容
        G-->>R: 原生 AgentOS 回應
        R-->>W: Step 成功，Workflow COMPLETED
        K-->>C: 非同步回報終態，結清配額
    else 待審、撤權或授權服務故障
        C-->>G: 403 或 503
        G-->>R: 拒絕，Provider 新增 0 筆
        R-->>W: 必要步驟失敗，Workflow ERROR
    end
```

**注意預約時點。** 正式執行端在預約失敗時應停止。本機負向測試會再送一次相同條件的呼叫，特別驗證即使有人跳過預約，Gateway 仍會拒絕。測試驅動程式提供模擬父流程與短效證明，並在受隔離的 HTTP client 注入 worker 身分、`X-Execution-Context` 和 `X-Operation-Id`。這些值不由瀏覽器提供。

[consumer_os.py](consumer_os.py) 的自主呼叫節錄如下。RemoteAgent 只指定 Gateway 與 Agent ID，執行時才讀取掛載的工作負載 Token。兩座服務都關閉自動重送業務 POST。

```python
token = Path('/tokens/payment').read_text().strip()
remote = RemoteAgent('https://knowledge.gw.test:9443', 'impact-analysis')
result = await remote.arun('two-agentos-fixture', stream=False, auth_token=token)
```

- **授權時**，Control Plane 使用工作負載和委派證明解析實際身分，核對父流程、步驟及可執行動作。簽發的 JWT 最長 30 秒，這是授權憑證有效期，與表單的執行逾時分開。
- **執行時**，[Provider 入口](ingress.mjs) 驗證來源、簽章及路徑，轉給同一網路命名空間內的 `127.0.0.1:8000`。[原生邊界](provider.py) 依租戶、主體和步驟重建擁有者及 session，按 operation 與輸入摘要去重，寫入 `ownership.sqlite`。
- **回傳時**，固定模型回覆 `Analysis completed`，步驟只接受 `COMPLETED`。拒絕或遠端 Run 未完成會拋出去敏錯誤。必要步驟明確設為 `HumanReview(on_error=OnError.fail)`，防止 Agno 3.2.1 預設略過失敗。已啟動的 Provider Run 透過 [終態回報](status.mjs) 將 `ERROR` 對應到 `failed`。回報遺失或結果未知時需對帳。

## 實測結果

### Versioned 步驟授權聯測

2026-12-21 15:11 UTC，整輪 Registry 固定在 **83**。讀表時先看 Gateway 拒絕原因，再看外層 Workflow HTTP，最後以提供端獨立紀錄的 Run 增量判斷是否真的執行。

| 步驟訂閱狀態 | Gateway HTTP | Workflow HTTP | Provider 新增 Run | insurance Metadata |
| --- | ---: | ---: | ---: | ---: |
| 送審，尚未核准 | 403 | 500 | 0 | 200 |
| 雙方核准 | 200 | 200 | 1 | 200 |
| 暫時無法讀取訂閱表 | 503 | 500 | 0 | 200 |
| 撤銷已套用 | 403 | 500 | 0 | 200 |
| 新訂閱重新核准 | 200 | 200 | 1 | 200 |

**五次嘗試只新增兩筆 Run。** 資料表故障時，支付方沒有沿用舊授權。保險方走獨立的 Registry 授權，五次 Metadata 都回 200。這個對照只測讀取 Metadata。成功案例同時核對 `gw_audit` 中的訂閱與變更識別。[審核與執行原始結果](evidence/versioned-results.json) · [報告截圖](evidence/versioned-results.png)

### 兩座 AgentOS、跨租戶連通與 Versioned 整合狀態

另一次自主服務驗證於 15:10 UTC 進行。Registry **80 → 81 → 82** 分別對應允許、暫時停用支付方訂閱、還原。撤權時直接測試支付方 Agent POST 和 Metadata 都回 403，保險方 Metadata 回 200。外層 Workflow 回 500，依本次 session 查消費方 SQLite 的 `agno_runs` 確認為 `ERROR`。

![Registry 路徑的 Workflow 狀態與提供端新增筆數](evidence/registry-results.png)

[自主服務實測 JSON](evidence/registry-results.json) · [修正前的歷史截圖](evidence/two-agentos-results.png) · [問題與複驗紀錄](../docs/agent-ui-gw-01-10-test-findings.md)

上方資料表與報告截圖由去敏測試資料產生。獨立 UI 截圖來自 Agent UI build `dN5_ftIunsQazOmcYJxtu`。聯測在 Node 內載入[實際租戶路由](versioned-test.mjs)，使用 PostgreSQL Session、CSRF 和臨時 schema，透過消費方 ASGI Workflow 呼叫真實測試 Provider。正式工作流引擎、跨資料庫同步、企業 Vault 和公司網路 ACL 尚待驗收。

## 本機重跑

> **僅限隔離的 `agno-gw-local`。** 測試會暫停服務、替換測試政策和撤銷授權。請避免同時修改 Registry 或派送其他 Run，否則前後筆數無法歸因。兩個腳本都會在結束時還原原政策；若發現其他人已變更 revision，會停止覆寫。

需要 Docker Desktop Linux engine、Compose v2、Python 3.10+、OpenSSL、`agent-ui-delivery` 原始碼與本機 `agno-managed-cp-agent-ui:latest` 映像（含 pg、typescript）。其餘映像見 [compose.yaml](compose.yaml)。本機測試 APISIX 3.15.0，重新拉取 latest 前須確認外掛與格式。

從專案根目錄依序執行。每一步成功後再繼續。

```powershell
Set-Location pocs/agno/gw
python check.py
python two_agentos_check.py
python versioned_check.py
docker compose -f compose.yaml -f compose.two-agentos.yaml ps
```

| 命令 | 做了什麼 | 成功時看哪裡 |
| --- | --- | --- |
| [check.py](check.py) | 準備 PKI、驗證 APISIX、啟動服務，測政策、管理、Session、Remote 與故障回復 | `.local/evidence.json` 的 `result=passed` |
| [two_agentos_check.py](two_agentos_check.py) | 啟動 consumer-os，實測自主呼叫、撤權、還原 | `.local/two-agentos-results.json` 的 Run 增量為 1、0、1 |
| [versioned_check.py](versioned_check.py) | 建立臨時 schema，綁定測試步驟，送審、核准、故障、撤銷、重授權及清理 | `.local/versioned-results.json` 的 Run 增量為 0、1、0、0、1 |

`consumer-os` 由 [Compose overlay](compose.two-agentos.yaml) 啟動。若它已在執行且剛改過 Python，先執行 `docker compose -f compose.yaml -f compose.two-agentos.yaml restart consumer-os`。容器內的 `remote` 僅用於測 RemoteAgent、RemoteTeam 和 RemoteWorkflow。

```powershell
# 選用。從上述輸出重產三張報告圖及兩份 JSON，保留歷史截圖與 UI 圖
node capture_two_agentos.mjs

# 測試完成後停止服務並保留 volumes
docker compose -f compose.yaml -f compose.two-agentos.yaml stop
```

[報告產生器](capture_two_agentos.mjs) 需要 `agent-ui-delivery/node_modules/playwright-core` 與 Chrome。可用 `$env:GW_BROWSER_PATH` 指定 Chrome 或 Edge。新一輪的時間和版次會不同，更新文件時請以同一輪結果為準。`.local` 含憑證與測試密鑰，只分享去敏的 [evidence](evidence/)。

## 排查問題

| 現象 | 先檢查 |
| --- | --- |
| UI 顯示 Authorized，卻無法啟動 | 看個人權限、Runtime 所屬環境、實際 Workflow 與 Step ID、父 Run 及 preflight 原因。能力可見不代表每個步驟都可呼叫。 |
| Gateway 401／403 | 先看工作負載有效期和委派身分，再查授權範圍、兩方核准、訂閱到期、暫停紀錄與操作 ID。不要用瀏覽器 Cookie 代替 Token。 |
| Gateway 409／429 | 409 檢查是否同一 operation 帶入不同內容。429 分別查 APISIX 流量限制與尚未結束的並行租約。 |
| Gateway 503 | 查 `control`、mTLS、資料庫與 Versioned schema 是否可用。請保留拒絕行為，避免用放寬授權排錯。 |
| Workflow HTTP 500 | 先查 `agno_runs.status`、授權稽核、Provider Run 增量。500 本身無法區分撤權與下游故障。 |
| 收到 202 或連線中斷 | 辨別待審變更與派送收據。依原識別查證終態，避免換鍵重送未知結果的 POST。 |

<details><summary>其他 UI 回歸命令與適用範圍</summary>

從 `pocs/agno/gw` 切到 UI 專案。最後一項會建立獨立 build 與臨時 PostgreSQL，需 `pgvector/pgvector:pg16`。它使用測試上游，Gateway 聯測另跑 `versioned_check.py`。

```powershell
Set-Location ../../../agent-ui-delivery
node --experimental-strip-types --test tests/*.test.mjs
.\node_modules\.bin\tsc.cmd --noEmit --incremental false
node tests/versioned-config-isolated-live.mjs
```

</details>


## 信任與生命週期

- APISIX 只聽 loopback。共用網路命名空間的 Nginx 終止 TLS，分別以 mTLS 呼叫 Control Plane 和受保護 Provider。Consumer 只掛載自身 Token。Provider 只有公鑰，沒有政策庫、Vault、管理端憑證或共用 OS_SECURITY_KEY。原生 Uvicorn 只聽 Provider loopback，該命名空間只能容納受信程式。
- 本機 [Vault 初始化](vault-init.sh) 分開交付兩台自主服務與兩台使用者委派工作負載。測試用 dev Vault 重啟時從受限 volume 回填既有測試值。政策保留雜湊與期限，重啟不重設政策。初始快照與 Token 24 小時到期，本機憑證 7 天到期。過期後拒絕。正式環境須更換成公司 Vault、AppRole 或 Agent、受管金鑰及輪替流程。
- [registry.mjs](registry.mjs) 是已核准快照的操作入口。`docker compose exec -T control node registry.mjs show` 只輸出移除 Token 雜湊後的快照。由受信 CI 以 stdin 提交完整 UTF-8 JSON 至 `docker compose exec -T control node registry.mjs apply`，revision 必須加一，Workload 雜湊來自本機交付檔。只調整發布、訂閱及撤權不需更新 YAML。不得將此 CLI 對外開放。現有 HYB 的 step 資料列不會自動變成 tenant 授權。
- 本機 [簽證](policy.mjs) 為 RS256，預設 kid 為 gw-1。輪替先將新公鑰掛到驗簽端，GW_KEY_IDS 設逗號分隔白名單，簽發端同步更新 privateKey 與 kid，待舊委派全數過期再移除舊公鑰。不可混用 TLS 和 JWT 私鑰。
- 每次 HTTP 派送重驗政策。驗簽後由原生入口覆寫 user_id、session_id。範例只接受訊息和串流控制，不允許上傳、私人 Knowledge 或外部憑證。固定模型驗證資料路徑，無真實業務分析。202 受理紀錄只存摘要及關聯，程序中斷不自動重送。回報遺失、未知結果或租約逾期均需可信終態對帳，不應手動清空配額。

## UI 與交付

- UI 需 Managed、multi-tenant、非 legacy_only RBAC。GW_CERT_DIR 只掛載 ui.pem、ui.key、ca.pem。GW_CONSUMER_RUNTIME_ID 指向所屬租戶的委派 Runtime UUID，使用者、Runtime 及環境都要與授權快照一致。UI 只接入可解析 control 的前端網路。測試以 [session-test.mjs](session-test.mjs) 載入實際路由與 PostgreSQL Session。此測試使用臨時 schema 的建表權，禁止將同樣的 DB 權限賦予部署中的 UI。
- UI 和 control 的 GW_PROVIDER_RUNTIME_ID 必須一致，對應唯一 Knowledge UAT Registry UUID。啟用後，Fleet、連線檢查與受限工作區只能走管理通道。列表與其他全域資源不受支援。UI 可唯讀掛載 CI 證據至 GW_EVIDENCE_FILE，部署時分別設定 GW_CONFIG_HASH、GW_NETWORK_HASH。報告中的 runtimeId、runtimeRevision、設定與網路摘要皆須符合才顯示結果。執行 CI 時 GW_RUNTIME_REVISION 取自已核准設定。網路摘要涵蓋本機 Compose 與兩份閘道設定，外部 ACL 變更另需更新預期摘要及重新驗收。
- [apisix.py](apisix.py) 的 export / check 接受 JSON 相容 YAML，完整檔案含單一末行 #END。以 --registry 指定核准的固定主機與專用出口，--base 提供未受管基準檔。每個新增主機需配置相符 TLS 與 mTLS 出口。不可將整份帶有既有受管路由的檔案重複合併。逐節點執行 [apisix_gate.py](apisix_gate.py)，案例涵蓋每個受管及非受管主機。切換前先封鎖失敗節點，回復時保留政策及撤權資料，重驗成功才放行。
- 完整限制與待驗項目見[驗收矩陣](../docs/agent-ui-verification-evidence.md#gw-tests)。
