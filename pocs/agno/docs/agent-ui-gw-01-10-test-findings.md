# GW-01～10 本機測試與問題紀錄

## 兩座 AgentOS 修正與複驗（2026-12-21）

- **GW-01／09 已修正。** Agno 3.2.1 的 `HumanReview.on_error` 預設為 `skip`。[消費方 Workflow](../gw/consumer_os.py) 現在明確設定 `OnError.fail`，遠端 Run 未完成也視為步驟失敗。重跑 [two_agentos_check.py](../gw/two_agentos_check.py) 觀察到 revision 67／68／69 的 Provider 新增 Run 分別為 1／0／1。撤權時 Gateway 回 403，Workflow HTTP 500，並按本次 session 在消費方 SQLite 確認 Run 為 `ERROR`。不接受只有 HTTP 500 或錯誤文字的結果。
- **GW-10 已補上同一 PostgreSQL 內的步驟授權整合。** [Gateway](../gw/policy.mjs) 對明確綁定 Versioned 的步驟，在預檢、配額預約及實際授權時讀取已核准套用的訂閱。查詢故障即拒絕，不沿用舊權限。授權稽核分別記錄 Registry revision、訂閱 ID、訂閱 revision 與 changeId。未綁定的既有 Registry 授權維持原行為。
- **另修正撤權無人可審。** 實測刪除訂閱時變更進入 `in_review`，審核要求卻為空，核准回 403。[Versioned 風險分類](https://github.com/CletusLee/agent-ui/blob/8aa2a835c68ff451ac6d127c6a25e9ce25a4acd0/src/lib/server/controlPlane/versionedConfig.ts) 已為縮權與撤銷指定獨立的消費方審核者。恢復時建立新訂閱並重新經雙方核准。

[Versioned 聯測](../gw/versioned_check.py) 由同一組租戶 API 路由建立與審核變更。測試期間 Gateway Registry revision 不變，核准成功時另核對授權稽核中的訂閱 ID、revision 與 changeId。

| Versioned 狀態 | payment 呼叫 Gateway | Provider 新增 Run | insurance Metadata |
| --- | ---: | ---: | ---: |
| 待審 | 403 | 0 | 200 |
| 雙方核准套用 | 200 | 1 | 200 |
| 訂閱資料表暫時不可讀 | 503 | 0 | 200 |
| 撤銷已套用 | 403 | 0 | 200 |
| 新訂閱雙方核准 | 200 | 1 | 200 |

上述測試以實際 Session、CSRF、租戶路由、消費端 ASGI Workflow 及 Provider 執行。受信父流程由測試程式提供，未操作瀏覽器，也未驗證跨資料庫同步。重跑步驟和適用範圍見 [GW README](../gw/README.md#versioned-步驟授權聯測)。下方保留原始發現與歷史截圖。

## 兩座 AgentOS 續測（2026-12-21）

本輪依要求只記錄發現，**未修正既有產品或 Agno 程式**。重跑方式與去敏截圖見 [GW README](../gw/README.md#兩座-agentos跨租戶連通與-versioned-整合狀態)。

### GW-01／GW-09｜遠端步驟失敗時 Workflow 外層仍顯示 COMPLETED（修正前）

- 環境：兩座隔離 AgentOS 3.2.1；payment 的 `payment-review` Workflow 透過 `RemoteAgent` 呼叫 knowledge 的 `impact-analysis`；Gateway 政策 revision 61 → 62 → 63。
- 重現：revision 61 正常呼叫；revision 62 用 `registry.mjs apply` 停用 payment 的該訂閱後再執行 Workflow；最後還原並以 revision 63 再次執行。撤權時另測同一 payment workload 的 Agent 執行 POST 與 Metadata 均回 403，insurance Metadata 對照回 200，提供端 SQLite Run 新增 0；恢復後新增 1 且步驟成功。
- 實際：撤權後遠端步驟回 `success=false`、`error="remote invocation denied or unavailable"`，但 Workflow HTTP 回 200，外層 `status="COMPLETED"`，內容為 `Step skipped due to error`。測試中的 executor 拋出例外且 `skip_on_failure=False`。先前以 `StepOutput(success=False)` 測試也觀察到外層 `COMPLETED`。
- 影響：若部署方只看 HTTP 或 Workflow 頂層狀態，會把跨服務失敗誤認為成功。應依契約確認 Agno 的預期語意與上層狀態映射；本輪不修改 Agno 或既有產品程式。測試 fixture 的錯誤訊息刻意合併拒絕和不可用，因此不以該訊息單獨判定 HTTP 403。
- 證據：[去敏測試 JSON](../gw/evidence/two-agentos-results.json)、[測試報告截圖](../gw/evidence/two-agentos-results.png)、[Workflow fixture](../gw/consumer_os.py)、[測試腳本](../gw/two_agentos_check.py)。

### GW-10｜Versioned 變更中心與 Gateway 政策的整合缺口（修正前）

此次查閱 [Versioned store](https://github.com/CletusLee/agent-ui/blob/8aa2a835c68ff451ac6d127c6a25e9ce25a4acd0/src/lib/server/controlPlane/versionedStore.ts)、[Gateway registry](../gw/registry.mjs) 與 [Gateway fixture](../gw/fixture.mjs)：UI 的設定資源與 Gateway `gw_policy` 為不同儲存／套用路徑；本機未見已驗證的 Versioned 核准變更自動投影到 Gateway 的流程。本輪沒有實測 UI 訂閱異動後 Gateway 的行為，因此此項是**已辨識整合缺口／交付阻塞，不是已重現的 UI 異動後錯誤結果**。

隔離 Versioned 測試 Run ID `d809e6de` 的 7 項檢查通過，但它使用模擬上游；兩座 AgentOS 測試則透過 Gateway registry CLI 直接改快照。兩者不能拼接成 Versioned 控制跨服務權限已通過的證據。後續應在同一環境以 UI 建立、核准、套用、撤銷及恢復訂閱，同步觀察 Gateway 生效版本、實際 Provider Run、跨租戶對照及同步故障；本輪未實作修復。

## 修正後複驗

下方保留修正前的觀察。七項問題均已在本機重現並修正。並行重試依 [API 契約](agentos-api-contract.md#L239) 判定，同鍵同內容經重新授權後須對應同一 Run。

| 項目 | 修正與驗證 |
| --- | --- |
| GW-09 終態與撤權 | [終態處理](../gw/status.mjs) 將 AgentOS `ERROR` 統一映射為 `failed`。確認拒絕時同步更新派送與租約。503 等未知結果保留配額，等待可信回報。 |
| GW-03 快照與配額 | [政策](../gw/policy.mjs) 拒絕重複使用者、發布、衝突的有效訂閱和無效 actions。派送依同一筆授權決策判斷是否預約配額，忽略過期或停用授權。 |
| GW-03／10 並行重試 | [派送](../gw/dispatch.mjs) 在同一筆 PostgreSQL 交易中建立收據與預約配額。[回歸測試](../gw/policy.test.mjs) 同時送出 12 次同鍵請求，檢查共用收據且只派送一次，異內容仍回 409。 |
| GW-03／05 訊息長度 | [UI 共用檢查](https://github.com/CletusLee/agent-ui/blob/8aa2a835c68ff451ac6d127c6a25e9ce25a4acd0/src/lib/server/controlPlane/gateway.ts) 同時限制 32,000 個 UTF-16 碼元與 65,536 個 UTF-8 位元組。Invoke 與管理工作區都在轉送前拒絕超限訊息。 |

另修正 [GW-08 驗收工具](../gw/apisix_gate.py)，要求授權成功的 Metadata 帶有 `no-store`，並按每個受管案例的 Host 與 Port 測負向情境。[匯出器](../gw/apisix.py) 比對 Host 時先移除連接埠再去除尾點。已驗證匯出器拒絕重疊設定，尚未證實實際 APISIX 會將兩條路由匹配到同一入口。

修正適用於後續操作，沒有批次清除舊的未結租約或重送未知結果的請求。公司環境與長任務的驗收限制仍適用。

## 原始測試紀錄

- 日期：2026-12-21（UTC）
- 範圍：依 [能力計畫](agent-ui-capability-plan.md)、[實作紀錄](agent-ui-implementation-log.md)、[驗收證據](agent-ui-verification-evidence.md)、[API 契約](agentos-api-contract.md) 及 [GW 重跑說明](../gw/README.md) 測試 GW-01～10。
- 結果：已重現 7 項問題；其他測試通過或受本機環境限制。**本輪沒有修改程式碼，也沒有修復問題。**

## 已重現問題

### GW-09｜AgentOS `ERROR` 沒有被當成終態，配額和派送紀錄無法收尾（P1）

AgentOS 3.2.1 的 Runs API 失敗狀態是 `ERROR`，見 [API 契約](agentos-api-contract.md#L1143)。Gateway 的 SSE 回報、政策終態判斷與派送收尾只承認 `completed`、`failed`、`cancelled`：

- [ingress.mjs](../gw/ingress.mjs#L13) 會漏掉已先收到 Run ID、之後才收到 `ERROR` 的 SSE 終態事件。
- [policy.mjs](../gw/policy.mjs#L536) 將 `ERROR` 寫成 `pending`，不設定 lease `terminal`。
- [dispatch.mjs](../gw/dispatch.mjs#L10) 的 `reconcile` 忽略 `ERROR`；直接 JSON 回應分支也不會把它映射為終態，見 [dispatch.mjs](../gw/dispatch.mjs#L146)。

**本機重現：**在 disposable Control Plane 暫時將 payment → impact-analysis 訂閱設為 `maxConcurrent=1`，預約 operation、簽發請求後，以 `policy.finish({claims, status: 'ERROR', runId})` 回報；另對一筆合成的 `accepted` dispatch 呼叫 `reconcile`。測試 finally 區塊刪除合成 Run／lease／dispatch rows，並還原政策快照。

```text
ERROR result: {"leaseTerminal":null,"reportOutcome":"pending"}
AgentOS ERROR dispatch receipt state: accepted
```

影響：發生一次 `ERROR` 後，quota lease 留在未終態集合；同一限制桶可能持續拒絕新 operation。派送收據也無法經回報完成 reconciliation。此問題未由既有成功 Run 測試觸發；既有 coverage 只驗證 `completed`。

### GW-03｜重複 Subscription 快照可套用，但會拒絕有效請求（P2）

[policy.mjs](../gw/policy.mjs#L69) 驗證了部分陣列唯一性，沒有驗證 Subscription 的唯一鍵。決策時卻要求符合條件的 grants 恰好一筆（[policy.mjs](../gw/policy.mjs#L375)、[policy.mjs](../gw/policy.mjs#L412)）。因此重複資料會通過 `replace()`，之後讓該能力的請求回 403。

**重現：**使用內存 DB mock 建立兩筆完全相同的有效 Subscription；`replace(snapshot)` 成功，再用有效 workload token 查詢該 Agent Metadata。

```text
duplicate snapshot accepted; matching metadata request denied: 403 denied
```

### GW-03｜已過期的限流 Subscription 仍會觸發 quota reserve（P2）

[dispatch.mjs](../gw/dispatch.mjs#L111) 以 `.some()` 檢查是否有任何含 `maxConcurrent` 的 Subscription，沒有排除過期或停用項目。後續政策決策只保留有效 grants；若仍有效的 grant 不限流，`reserve()` 會因沒有 `limit` 回 403，雖然一般 `authorize()` 可通過。

**重現：**同一 Subscription tuple 放一筆有效、不限流 grant 和一筆已過期、`maxConcurrent=1` 的舊 grant；使用有效 workload 對同一 invoke 分別呼叫 `authorize()` 與 `reserve()`。

```text
authorize active unmetered grant: invoke
reserve against active unmetered grant rejected: 403 denied
```

### GW-03｜Registry 接受缺少 workload actions 的設定，之後拒絕該 workload（P2）

[policy.mjs](../gw/policy.mjs#L69) 的 snapshot validation 沒有要求 workload `actions` 為有效陣列；授權時 [permits](../gw/policy.mjs#L14) 對缺少的陣列回傳 false。這讓錯誤設定能通過 `replace()`，但有效 Metadata 請求回 403。Users 與 Subscriptions 的 actions 欄位也沒有完整的陣列／值域驗證。

**重現：**使用內存 DB mock 建立有效 workload，但省略 `actions`；`replace(snapshot)` 成功，再以該 workload 查詢已發布 Agent。

```text
snapshot missing workload actions accepted; request denied: 403 denied
```

## 執行結果

| 測試 | 結果 |
| --- | --- |
| `python check.py`（GW Compose 整合） | 連跑兩次皆 exit 0。每次 APISIX exporter/gate 4/4、PostgreSQL policy tests 6/6；network 0 Run，policy/revocation 5 Run，management/delegation 3 Run，UI Session 1 Run，RemoteAgent／RemoteTeam／RemoteWorkflow 共 9 Run。Control 停機回 503 後復原 200；Edge 停止時拒連，APISIX 停止時仍可走受限 management probe，復原後 Gateway 200。 |
| Agent UI Node tests | `node --experimental-strip-types --test tests/*.test.mjs`：172 passed、0 failed、4 suites。 |
| TypeScript | `tsc --noEmit --incremental false`：通過。 |
| GW-06 Provider ASGI | 以暫存 SQLite 測身分覆寫、相同 operation 重播、異內容 409、檔案／Knowledge filter／background 拒絕、跨 tenant／subject／source 的 Run read/cancel 拒絕：通過。暫存 DB 在測試程序結束時清除。 |
| Gateway HTTP 邊界 | 另測 PUT、DELETE、OPTIONS、錯誤 POST、query、重複斜線、尾斜線、continue/resume 路徑：全部非 200（回應為 400/403/404）；Provider Run 數量前後相同（100）。 |

完整套件通過不會掩蓋上面四項缺陷；套件目前沒有包含對應的錯誤政策快照或 `ERROR` 終態案例。

## 已知功能限制與尚未能驗證的交付條件

以下列為 coverage／交付限制，沒有把它們誤判成已重現的執行錯誤：

- **GW-01：**本機 Remote 測到 Metadata、表單、multipart message、SSE、Run read、已完成 Run 的 cancel。沒有測執行中的 cancel、resume/reconnect 或實際檔案上傳；gateway 路由會拒絕 continue/resume，Provider 不接受 file 欄位。若交付要求完整 Agno Remote 相容，這是功能缺口。
- **GW-02／05：**本機 Vault dev 與單一 key 流程通過；企業 Vault/AppRole、正式輪替、多把公鑰切換未驗。
- **GW-03：**雙租戶與本機父子步驟／quota 測試通過；正式流程引擎、多跳呼叫、Control Plane 自動政策同步未驗。
- **GW-04／08：**目前是單節點隔離 Compose。公司插件/TLS 信任鏈、錯誤 2xx 全鏈故障、多節點漂移及回復未驗。另 [compose.yaml](../gw/compose.yaml#L90) 使用 `apache/apisix:latest`，但 README 記錄 APISIX 3.15.0；Control Plane 也使用 `agno-managed-cp-agent-ui:latest`。Tag 未固定，後續重跑不能保證相同映像。
- **GW-06／07：**Provider fixture 是無私有資料的固定模型。專屬 DB、向量庫、備份隔離、實際副作用、公司 Host Port／ACL／防火牆／替代代理未驗。
- **GW-09：**沒有長任務續租、斷線漏報、SSE 清理或瀏覽器取消流程的端到端測試。
- **GW-10：**Node/TypeScript 測試通過，沒有對既有 Managed、Direct、公司 GitOps 執行整套線上瀏覽器回歸。

參考驗收文件原本列出的本機及公司 UAT 缺口仍適用，見 [GW 驗收矩陣](agent-ui-verification-evidence.md#L36)。本報告只反映這次本機可用環境和 disposable fixture 的證據，不代表公司 UAT 或 PROD 驗收。

## 第二輪續測（2026-12-21）

### 新增確認問題

#### GW-09｜撤權發生在 quota reserve 後，拒絕派送但不釋放 lease（P1）

[dispatch.mjs](../gw/dispatch.mjs#L128) 先 reserve quota，再以非同步工作派送。測試在 reserve 完成後、模擬 Gateway 回應前撤銷 Subscription；派送結果為 403，dispatch 標成 `denied`，但沒有 Run 可回報終態，也沒有清理 lease 的路徑。`gw_lease.terminal` 保持 NULL。重新啟用同一 quota grant 後，下一個 operation 被這筆孤兒 lease 擋下。

**本機重現：**在隔離 Control Plane 暫時啟用 `maxConcurrent=1`，呼叫實際 `dispatch.accept()`；把其下游 `fetch` 替換成一次性測試攔截器，在該時點停用 Subscription 並回傳 403。接著重新啟用 grant 後嘗試另一個 `policy.reserve()`。finally 區塊移除合成 dispatch／lease 並還原原政策。

```text
revoke-after-reserve impact: {"dispatchState":"denied","leaseTerminal":null,"restoredSubscriptionRetryStatus":429}
```

這與上面的 `ERROR` 終態問題不同：這個案例沒有啟動 Provider Run，quota 在授權已撤銷時就被預留；重新發布後仍會因未終態 lease 而拒絕新工作。

#### GW-03／GW-05｜Unicode 訊息長度檢查單位不一致（P2）

Agent UI invoke route 以 JavaScript 字元數限制 32,000（`route.ts:63-66`）；管理工作區 helper 也用字元數（[gateway.ts](https://github.com/CletusLee/agent-ui/blob/8aa2a835c68ff451ac6d127c6a25e9ce25a4acd0/src/lib/server/controlPlane/gateway.ts#L129)）。Control Plane 轉送時則以 UTF-8 byte 數限制 65,536（[control.mjs](../gw/control.mjs#L49)、[dispatch.mjs](../gw/dispatch.mjs#L35)）。多位元文字會通過 UI 驗證，送達 Control Plane 後才被拒絕。

**邊界重現：**`'漢'.repeat(21845)` 為 65,535 bytes，可通過兩端；`'漢'.repeat(21846)` 為 65,538 bytes，仍通過 UI 的 32,000 字元檢查，卻超過 Control Plane 上限。實際 UI route harness 用 22,000 個字元（66,000 bytes）確認請求送到下游 guard 後回 400，UI 回應 `invoke_rejected`：

```text
oversize CJK invoke: {"characters":22000,"bytesSent":66000,"uiStatus":400,"uiCode":"invoke_rejected"}
```

#### GW-03／GW-10｜同一 Idempotency Key 的併發重試會得到 409（P2／契約待確認）

[dispatch.mjs](../gw/dispatch.mjs#L99) 先插入 `checking` 收據。另一個同 operation 請求在第一個尚未完成 reserve／authorize 時讀到 `checking`，會被回 409；UI 會將它呈現為 `invoke_rejected`，而不是回傳同一收據。既有測試在初次 202 後等待，再重試，所以沒有碰到這個併發視窗。

**本機重現：**在 disposable DB 中暫停第一個 `INSERT INTO gw_dispatch` 回傳後的工作，同時送出完全相同的 operation；下游用測試 403 回應，未建立 Provider Run。測試後刪除合成收據。

```text
concurrent idempotent retry: {"firstStatus":"accepted","secondStatus":409,"finalState":"denied"}
```

如果 API 契約允許同 key 的同時重試回 409，這屬已觀察到的競態行為；如果同 key 必須始終重用同一 receipt，則是 idempotency 功能缺陷，需要把「checking」狀態納入契約與驗收。

### 對既有重複 Registry 問題的補充

GW-03 的 `validateSnapshot()` 不只接受重複 Subscription，也接受重複 user identity 與重複 publication。內存 DB mock 測得兩類快照都能 `replace()`，而相符的委派 Metadata 請求都回 403。這些情況同屬「設定套用成功、授權時因需唯一匹配而拒絕」問題。

```text
duplicate user snapshot accepted; delegated metadata denied: 403 denied
duplicate publication snapshot accepted; delegated metadata denied: 403 denied
```

### 新增通過項目

- Provider ASGI 使用暫存 SQLite 並發送 20 個相同 operation：只建立 1 筆 operation 與 1 筆 Run，回應狀態為 200／202，所有非空 Run ID 相同。
- 上述 revoke-after-reserve、併發 receipt 與 Unicode 測試沒有改動程式碼。測試後 GW Compose stack 已停止，保留本機測試 volume。

本次續測仍無法證明「100% 沒有 bug」；有限測試只能提高已覆蓋行為的信心。尚未接入公司 Vault、實際 host ACL、多節點與正式 Managed／Direct 瀏覽器環境的驗收限制仍適用。

### GW-08 驗收 Gate 的額外缺口（未計入上述 7 項執行期問題）

續查 [apisix_gate.py](../gw/apisix_gate.py#L80) 發現，已授權請求的回應只檢查 HTTP 200 與 body `id`，忽略 `Cache-Control`；現有 [apisix_test.py](../gw/apisix_test.py#L71) 的 mock 已用正向回應沒有 cache header 的情境呼叫 gate，仍會通過。此外，`--local-negative` 只對 `cases[0]` 執行畸形 URI／重複標頭案例，多 managed Host 時其他節點路由沒有同樣負向覆蓋。這是 GW-08 驗收工具的可證實 coverage 缺陷，不代表目前 Nginx runtime 已觀察到可快取回應；Nginx 設定本身有 `no-store`。

### 未定性的 APISIX host 正規化線索

本機 `build()` 試例接受 company base route `host=knowledge.gw.test.:443`，同時也生成 managed `knowledge.gw.test` route：

```text
normalized-host overlap accepted: 3
```

目前尚未以真實 APISIX 對照這兩種 Host 的實際匹配、優先序及外部入口正規化，因此只列為待驗線索，不計為已確認 runtime bug。
