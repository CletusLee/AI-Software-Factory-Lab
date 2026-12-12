# Agent UI 控制台的產品比較與取捨

查閱日期為 2026-12-12。以下區分官方產品設計、Agno 固定版本原始碼，以及本專案的部署紀錄。交付順序與驗收條件見[企業控制台功能規劃](agent-ui-control-plane-plan.md)。本次未操作部署環境。

**建議先讓值班人員能回答三個問題。** 目前連到哪個環境？哪些執行需要處理？我有權採取什麼行動，事後能從哪裡查證？保留一個可獨立部署的前端，讓 AgentOS、既有身分系統與監控平台分別負責執行、認證與持續監測。

## Agno Control Plane 如何分工

| 使用情境 | 官方行為與依據 | Agent UI 建議 |
| --- | --- | --- |
| 切換環境 | [連線設定](https://docs.agno.com/agent-os/connect-your-os)可記錄名稱、端點與標籤。[瀏覽器直接呼叫選定的 runtime](https://docs.agno.com/features/control-plane)，切換時對話與執行資料留在原環境。 | 固定顯示環境與端點，先做單一作用中連線。切換時中止舊讀取與串流，清除工作區所選紀錄，拒收遲到回應。各組 Token 分別留在本頁記憶體，僅供其綁定的連線使用。斷線與取消遠端執行分開。 |
| 判斷連線能力 | [AgentOS API](https://docs.agno.com/agent-os/using-the-api) 通常可透過 `/info` 查詢版本與驗證模式，`/config` 提供元件和資料庫設定。僅開放匿名產品功能的 Public Surface 可能對兩者回傳 404。[功能顯示](https://docs.agno.com/features/control-plane)取決於部署配置與使用者權限。 | 將「可連線」「已認證」「可讀資料」「允許操作」分開顯示。逐項查證，清單為空時只說明當前身分能看到的結果。 |
| 編輯 Agent 與管理工作 | [Studio 與 Company](https://docs.agno.com/features/control-plane) 分別提供資料庫元件編輯，以及目標、專案與任務檢視。 | 本專案已用 [definitions](../../../definitions/README.md) 共享定義。優先做版本差異與變更來源連結，避免編輯器產生第二份主檔。工單沿用 Factory 的 work item，等有可靠的歸屬、狀態與同步契約再評估任務管理。 |
| 登入及授權 | [官方託管版](https://docs.agno.com/features/security)由控制面簽發 JWT，AgentOS 驗證。[組織角色](https://docs.agno.com/agent-os/security/authorization/roles)與自架環境的角色分開管理。[安全設定](https://docs.agno.com/agent-os/security/overview)將 JWT 驗證、權限檢查及使用者資料隔離分開，共用金鑰缺少逐路由權限。 | 自架版沿用組織身分提供者與 AgentOS。瀏覽器不持有簽章私鑰。由伺服器判斷授權及資料範圍，前端只呈現已確認的權限。 |
| 處理待核准工具 | [Approvals](https://docs.agno.com/agent-os/approvals/overview) 區分阻擋執行的核准和事後稽核。決議與繼續執行分別檢查權限。開啟使用者隔離時，非管理員即使有寫入範圍也可能收到 404。 | 待辦只列待決紀錄。顯示安全摘要、目標與關聯 Run，證據不足時維持唯讀。送出決議後回讀狀態，另行確認 Continue，避免把 404 解讀為整個部署沒有此功能。 |
| 追查失敗與排程 | [控制面](https://docs.agno.com/agent-os/control-plane)提供 Session、Trace 樹狀圖和瀑布圖，可查排程歷史、啟停與手動觸發。 | 從失敗紀錄直接到既有 Run 與 Trace 檢視。分開呈現排程設定、背景執行器狀態和上次執行結果，僅在可查證時提供操作。 |

## 其他產品提供的設計參考

| 參考產品 | 官方能力與依據 | 適合引入的部分與限制 |
| --- | --- | --- |
| LangSmith Deploy | [控制面](https://docs.langchain.com/langsmith/control-plane)保存部署狀態和版本，由資料面的 listener 輪詢更新，並呈現部署與佇列指標。 | 先顯示實際部署版本、佇列壓力及相關連結。建立部署、回滾和持續同步交給既有部署系統。 |
| LangSmith Monitor / Test | [告警](https://docs.langchain.com/langsmith/alerts)可依環境設定錯誤率、延遲、成本等門檻，從通知回到符合條件的 Runs。[評註佇列](https://docs.langchain.com/langsmith/annotation-queues)支援指定評審、評分準則與進度。 | 讓外部告警連回同環境與查詢範圍。品質評註和執行授權分開處理。持續監測與多人指派需要能在關閉分頁後繼續運作的系統。 |
| Langfuse | [環境篩選](https://langfuse.com/docs/observability/features/environments)可跨頁套用。[實驗比較](https://langfuse.com/docs/evaluation/experiments/compare-experiments)可從平均分追到退步案例及其 Trace，建議固定資料集與評測器版本。 | 延伸既有 A/B 比較，列出退步與缺漏案例，以及兩側版本。資料不完整時標示「無法判定」。篩選條件只負責呈現，資料存取仍由來源授權。 |
| Swagger UI | [靜態發佈](https://swagger.io/docs/open-source-tools/swagger-ui/usage/installation/)只需 HTML、CSS 與 JavaScript。[設定](https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/)支援多份具名 API 規格，預設關閉憑證持久化及網址參數覆寫設定。 | 借用靜態部署及具名清單的模式。部署時只分發非機密設定，深連結只接受已知連線代號，不能指定接收憑證的任意網址。 |

## 對照本專案的 AgentOS 3.2.1

- **現有介面可沿用。** [2026-12-11 交付紀錄](../README.md#agent-ui-delivery-status-2026-12-11)已列出九個工作區、原生 Trace、Metrics 與 Langfuse A/B 比較。[本機契約](agentos-api-contract.md)記載 Overview 取最近五個 Session 的最新父層 Run。這批樣本不足以計算全環境失敗率。Langfuse 比較來自 Factory 自訂路由，其他部署需另行確認。
- **無專屬後端和純靜態部署要分開驗收。** [目前部署](../README.md#iterate-on-agent-ui-without-rebuilding-the-image)有同源 `/api/agentos` 代理。[安全限制](../README.md#operations-and-limitations)記載頁面只在記憶體保存共用金鑰，缺乏個人授權。建議保留代理相容模式，另驗證靜態網站直連 AgentOS 時的跨來源請求與串流。
- **既有 runtime 有可選的授權能力。** [v3.2.1 AgentOS](https://raw.githubusercontent.com/agno-agi/agno/v3.2.1/libs/agno/agno/os/app.py) 可配置角色、使用者隔離與稽核。[同版 Authorization](https://raw.githubusercontent.com/agno-agi/agno/v3.2.1/libs/agno/agno/os/authz/authorization.py) 的 `audit` 與 `trust_token_scopes` 預設為 `False`。啟用受管角色後，若再開放 JWT scopes，[兩者任一授權即可](https://docs.agno.com/agent-os/security/authorization/managed-roles)。[本機 OpenAPI 快照](agentos-api-openapi-3.2.1.md)未列出 `/authz`。[Factory 自訂路由](../app.py)也應逐一驗證不同身分的存取結果。
- **可列出與可操作須分開驗證。** [本機 OpenAPI](agentos-api-openapi-3.2.1.md)列有核准決議及排程啟停、觸發路由。[本機驗收紀錄](agentos-api-contract.md)只證實相關清單可讀，排程背景執行器仍關閉。Software Delivery 的人工審查關卡可停在 `UNKNOWN`，不應推定存在可對應的 AgentOS 核准請求。沒有明確的關聯與操作結果時，一律保留未確認狀態。
