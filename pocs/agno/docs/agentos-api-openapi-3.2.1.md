# Agno AgentOS 3.2.1 OpenAPI operation inventory

Refreshed from the running Docker AgentOS on 2026-12-07 (Taipei time). OpenAPI 3.1.0; 117 paths; 149 HTTP operations; 196 component schemas. The live app includes POC-local `/factory/catalog`, `/factory/work-items`, and read-only `/factory/experiments/runs` extensions in addition to upstream Agno 3.2.1 routes. The request uses the local container Bearer key in memory and does not print or save it.

The table records path/query parameters and schema references only. It does not store request/response examples, credentials, prompts, or raw configuration. The OpenAPI security column records the document declaration; runtime authorization must still be verified separately.

| Method | Path | operationId | Tags | Parameters (in:name) | Request schema | Success response schema | OpenAPI security |
|---|---|---|---|---|---|---|---|
| GET | `/agents` | `get_agents` | Agents | none | none | inline | operation |
| GET | `/agents/{agent_id}` | `get_agent` | Agents | path:agent_id | none | #/components/schemas/AgentResponse | operation |
| GET | `/agents/{agent_id}/runs` | `list_agent_runs` | Agents | path:agent_id, query:session_id, query:status | none | inline | operation |
| POST | `/agents/{agent_id}/runs` | `create_agent_run` | Agents | path:agent_id | #/components/schemas/Body_create_agent_run | inline | operation |
| GET | `/agents/{agent_id}/runs/{run_id}` | `get_agent_run` | Agents | path:agent_id, path:run_id, query:session_id | none | inline | operation |
| POST | `/agents/{agent_id}/runs/{run_id}/cancel` | `cancel_agent_run` | Agents | path:agent_id, path:run_id, query:session_id | none | inline | operation |
| GET | `/agents/{agent_id}/runs/{run_id}/checkpoints` | `list_agent_run_checkpoints` | Agents | path:agent_id, path:run_id, query:session_id | none | inline | operation |
| GET | `/agents/{agent_id}/runs/{run_id}/checkpoints/{message_index}` | `get_agent_run_checkpoint_snapshot` | Agents | path:agent_id, path:run_id, path:message_index, query:session_id | none | inline | operation |
| POST | `/agents/{agent_id}/runs/{run_id}/continue` | `continue_agent_run` | Agents | path:agent_id, path:run_id | #/components/schemas/Body_continue_agent_run | inline | operation |
| POST | `/agents/{agent_id}/runs/{run_id}/resume` | `resume_agent_run_stream` | Agents | path:agent_id, path:run_id | #/components/schemas/Body_resume_agent_run_stream | inline | operation |
| POST | `/agents/{agent_id}/sessions/{session_id}/compact` | `compact_agent_session` | Agents | path:agent_id, path:session_id, query:user_id | none | inline | operation |
| POST | `/agents/{agent_id}/sessions/{session_id}/fork` | `fork_agent_session` | Agents | path:agent_id, path:session_id, query:user_id | none | inline | operation |
| GET | `/approvals` | `list_approvals_approvals_get` | Approvals | query:status, query:source_type, query:approval_type, query:pause_type, query:agent_id, query:team_id, query:workflow_id, query:user_id, query:schedule_id, query:run_id, query:limit, query:page | none | #/components/schemas/PaginatedResponse_ApprovalResponse_ | operation |
| GET | `/approvals/count` | `get_approval_count_approvals_count_get` | Approvals | query:user_id | none | #/components/schemas/ApprovalCountResponse | operation |
| DELETE | `/approvals/{approval_id}` | `delete_approval_approvals__approval_id__delete` | Approvals | path:approval_id | none | none | operation |
| GET | `/approvals/{approval_id}` | `get_approval_approvals__approval_id__get` | Approvals | path:approval_id | none | #/components/schemas/ApprovalResponse | operation |
| POST | `/approvals/{approval_id}/resolve` | `resolve_approval_approvals__approval_id__resolve_post` | Approvals | path:approval_id | #/components/schemas/ApprovalResolve | #/components/schemas/ApprovalResponse | operation |
| GET | `/approvals/{approval_id}/status` | `get_approval_status_approvals__approval_id__status_get` | Approvals | path:approval_id | none | #/components/schemas/ApprovalStatusResponse | operation |
| GET | `/components` | `list_components` | Components | query:component_type, query:page, query:limit, query:include_deleted | none | #/components/schemas/PaginatedResponse_ComponentResponse_ | operation |
| POST | `/components` | `create_component` | Components | none | #/components/schemas/ComponentCreate | #/components/schemas/ComponentResponse | operation |
| DELETE | `/components/{component_id}` | `delete_component` | Components | path:component_id, query:expected_current_version | inline | none | operation |
| GET | `/components/{component_id}` | `get_component` | Components | path:component_id, query:include_deleted | none | #/components/schemas/ComponentResponse | operation |
| PATCH | `/components/{component_id}` | `update_component` | Components | path:component_id | #/components/schemas/ComponentUpdate | #/components/schemas/ComponentResponse | operation |
| GET | `/components/{component_id}/configs` | `list_configs` | Components | path:component_id, query:include_config | none | inline | operation |
| POST | `/components/{component_id}/configs` | `create_config` | Components | path:component_id | #/components/schemas/ConfigCreate | #/components/schemas/ComponentConfigResponse | operation |
| GET | `/components/{component_id}/configs/current` | `get_current_config` | Components | path:component_id | none | #/components/schemas/ComponentConfigResponse | operation |
| DELETE | `/components/{component_id}/configs/{version}` | `delete_config` | Components | path:component_id, path:version | none | none | operation |
| GET | `/components/{component_id}/configs/{version}` | `get_config` | Components | path:component_id, path:version | none | #/components/schemas/ComponentConfigResponse | operation |
| PATCH | `/components/{component_id}/configs/{version}` | `update_config` | Components | path:component_id, path:version | #/components/schemas/ConfigUpdate | #/components/schemas/ComponentConfigResponse | operation |
| POST | `/components/{component_id}/configs/{version}/set-current` | `set_current_config` | Components | path:component_id, path:version | inline | #/components/schemas/ComponentResponse | operation |
| POST | `/components/{component_id}/restore` | `restore_component` | Components | path:component_id | none | #/components/schemas/ComponentResponse | operation |
| GET | `/config` | `get_config` | Core | none | none | #/components/schemas/ConfigResponse | operation |
| POST | `/databases/all/migrate` | `migrate_all_databases` | Database | query:target_version | none | inline | operation |
| POST | `/databases/{db_id}/migrate` | `migrate_database` | Database | path:db_id, query:target_version | none | inline | operation |
| DELETE | `/eval-runs` | `delete_eval_runs` | Evals | query:db_id, query:table | #/components/schemas/DeleteEvalRunsRequest | none | operation |
| GET | `/eval-runs` | `get_eval_runs` | Evals | query:agent_id, query:team_id, query:workflow_id, query:model_id, query:type, query:limit, query:page, query:sort_by, query:sort_order, query:db_id, query:table, query:eval_types | none | #/components/schemas/PaginatedResponse_EvalSchema_ | operation |
| POST | `/eval-runs` | `run_eval` | Evals | query:db_id, query:table | #/components/schemas/EvalRunInput | #/components/schemas/EvalSchema | operation |
| GET | `/eval-runs/{eval_run_id}` | `get_eval_run` | Evals | path:eval_run_id, query:db_id, query:table | none | #/components/schemas/EvalSchema | operation |
| PATCH | `/eval-runs/{eval_run_id}` | `update_eval_run` | Evals | path:eval_run_id, query:db_id, query:table | #/components/schemas/UpdateEvalRunRequest | #/components/schemas/EvalSchema | operation |
| GET | `/factory/agents/{agent_id}` | `factory_agent_definition_factory_agents__agent_id__get` | untagged | path:agent_id | none | inline | not declared |
| GET | `/factory/catalog` | `factory_catalog_factory_catalog_get` | untagged | none | none | inline | not declared |
| GET | `/factory/experiments/runs` | `factory_experiment_runs_factory_experiments_runs_get` | untagged | none | none | inline | not declared |
| GET | `/factory/experiments/runs/{dataset_name}/{run_name}` | `factory_experiment_run_detail_factory_experiments_runs__dataset_name___run_name__get` | untagged | path:dataset_name, path:run_name | none | inline | not declared |
| GET | `/factory/revision` | `factory_revision_factory_revision_get` | untagged | none | none | inline | not declared |
| GET | `/factory/teams/{team_id}` | `factory_team_definition_factory_teams__team_id__get` | untagged | path:team_id | none | inline | not declared |
| GET | `/factory/work-items` | `factory_work_items_factory_work_items_get` | untagged | none | none | inline | not declared |
| GET | `/factory/workflows/{workflow_id}` | `factory_workflow_factory_workflows__workflow_id__get` | untagged | path:workflow_id | none | inline | not declared |
| GET | `/filesystem/content` | `read_filesystem_content` | FileSystem | query:namespace, query:agent_id, query:path, query:user_id, query:offset, query:limit | none | #/components/schemas/FileSystemContentResponse | operation |
| GET | `/filesystem/entries` | `list_filesystem_entries` | FileSystem | query:namespace, query:agent_id, query:directory, query:sort_by, query:sort_order, query:page, query:limit | none | #/components/schemas/FileSystemListResponse | operation |
| GET | `/filesystem/files` | `list_filesystem_files` | FileSystem | query:agent_id, query:namespace, query:query, query:sort_by, query:sort_order, query:page, query:limit | none | #/components/schemas/FileSystemTableResponse | operation |
| GET | `/filesystem/search` | `search_filesystem` | FileSystem | query:namespace, query:agent_id, query:query, query:directory, query:user_id, query:page, query:limit | none | #/components/schemas/FileSystemSearchResponse | operation |
| GET | `/health` | `health_check` | Health | none | none | #/components/schemas/HealthResponse | not declared |
| GET | `/info` | `get_info` | Core | none | none | #/components/schemas/InfoResponse | not declared |
| GET | `/knowledge/config` | `get_knowledge_config` | Knowledge | query:db_id, query:knowledge_id | none | #/components/schemas/ConfigResponseSchema | operation |
| DELETE | `/knowledge/content` | `delete_all_content` | Knowledge | query:db_id, query:knowledge_id | none | inline | operation |
| GET | `/knowledge/content` | `get_content` | Knowledge | query:limit, query:page, query:sort_by, query:sort_order, query:db_id, query:knowledge_id, query:parent_id | none | #/components/schemas/PaginatedResponse_ContentResponseSchema_ | operation |
| POST | `/knowledge/content` | `upload_content` | Knowledge | query:db_id, query:knowledge_id | #/components/schemas/Body_upload_content | #/components/schemas/ContentResponseSchema | operation |
| DELETE | `/knowledge/content/{content_id}` | `delete_content_by_id` | Knowledge | path:content_id, query:db_id, query:knowledge_id | none | #/components/schemas/ContentResponseSchema | operation |
| GET | `/knowledge/content/{content_id}` | `get_content_by_id` | Knowledge | path:content_id, query:db_id, query:knowledge_id | none | #/components/schemas/ContentResponseSchema | operation |
| PATCH | `/knowledge/content/{content_id}` | `update_content` | Knowledge | path:content_id, query:db_id, query:knowledge_id | #/components/schemas/Body_update_content | #/components/schemas/ContentResponseSchema | operation |
| POST | `/knowledge/content/{content_id}/refresh` | `refresh_content` | Knowledge | path:content_id, query:db_id, query:knowledge_id | none | #/components/schemas/ContentResponseSchema | operation |
| GET | `/knowledge/content/{content_id}/status` | `get_content_status` | Knowledge | path:content_id, query:db_id, query:knowledge_id | none | #/components/schemas/ContentStatusResponse | operation |
| POST | `/knowledge/remote-content` | `upload_remote_content` | Knowledge | query:db_id, query:knowledge_id | #/components/schemas/Body_upload_remote_content | #/components/schemas/ContentResponseSchema | operation |
| POST | `/knowledge/search` | `search_knowledge` | Knowledge | none | #/components/schemas/VectorSearchRequestSchema | #/components/schemas/PaginatedResponse_VectorSearchResult_ | operation |
| GET | `/knowledge/{knowledge_id}/sources` | `list_content_sources` | Knowledge | path:knowledge_id, query:db_id | none | inline | operation |
| GET | `/knowledge/{knowledge_id}/sources/{source_id}/files` | `list_source_files` | Knowledge | path:knowledge_id, path:source_id, query:prefix, query:limit, query:page, query:delimiter, query:db_id | none | #/components/schemas/SourceFilesResponseSchema | operation |
| GET | `/learnings` | `list_learnings` | Learnings | query:learning_type, query:user_id, query:agent_id, query:team_id, query:session_id, query:namespace, query:entity_id, query:entity_type, query:limit, query:page, query:sort_by, query:sort_order, query:db_id, query:table | none | #/components/schemas/PaginatedResponse_LearningResponse_ | operation |
| POST | `/learnings` | `create_learning` | Learnings | query:db_id, query:table | #/components/schemas/LearningCreate | #/components/schemas/LearningResponse | operation |
| GET | `/learnings/users` | `list_learning_users` | Learnings | query:learning_type, query:user_id, query:limit, query:page, query:sort_by, query:sort_order, query:db_id, query:table | none | #/components/schemas/PaginatedResponse_LearningUserStats_ | operation |
| DELETE | `/learnings/users/{user_id}` | `delete_learning_user` | Learnings | path:user_id, query:learning_type, query:db_id, query:table | none | none | operation |
| DELETE | `/learnings/{learning_id}` | `delete_learning` | Learnings | path:learning_id, query:db_id, query:table | none | none | operation |
| GET | `/learnings/{learning_id}` | `get_learning` | Learnings | path:learning_id, query:db_id, query:table | none | #/components/schemas/LearningResponse | operation |
| PATCH | `/learnings/{learning_id}` | `update_learning` | Learnings | path:learning_id, query:db_id, query:table | #/components/schemas/LearningUpdate | #/components/schemas/LearningResponse | operation |
| DELETE | `/memories` | `delete_memories` | Memory | query:db_id, query:table | #/components/schemas/DeleteMemoriesRequest | none | operation |
| GET | `/memories` | `get_memories` | Memory | query:user_id, query:agent_id, query:team_id, query:search_content, query:limit, query:page, query:sort_by, query:sort_order, query:db_id, query:table, query:topics | none | #/components/schemas/PaginatedResponse_UserMemorySchema_ | operation |
| POST | `/memories` | `create_memory` | Memory | query:db_id, query:table | #/components/schemas/UserMemoryCreateSchema | #/components/schemas/UserMemorySchema | operation |
| DELETE | `/memories/{memory_id}` | `delete_memory` | Memory | path:memory_id, query:user_id, query:db_id, query:table | none | none | operation |
| GET | `/memories/{memory_id}` | `get_memory` | Memory | path:memory_id, query:user_id, query:db_id, query:table | none | #/components/schemas/UserMemorySchema | operation |
| PATCH | `/memories/{memory_id}` | `update_memory` | Memory | path:memory_id, query:db_id, query:table | #/components/schemas/UserMemoryCreateSchema | #/components/schemas/UserMemorySchema | operation |
| GET | `/memory_topics` | `get_memory_topics` | Memory | query:user_id, query:db_id, query:table | none | inline | operation |
| GET | `/metrics` | `get_metrics` | Metrics | query:starting_date, query:ending_date, query:user_id, query:db_id, query:table | none | #/components/schemas/MetricsResponse | operation |
| POST | `/metrics/refresh` | `refresh_metrics` | Metrics | query:db_id, query:table, query:user_id, query:background, query:rebuild_from | none | inline | operation |
| GET | `/metrics/refresh/status` | `get_metrics_refresh_status` | Metrics | query:db_id, query:table | none | #/components/schemas/MetricsRefreshStatusResponse | operation |
| POST | `/optimize-memories` | `optimize_memories` | Memory | query:db_id, query:table | #/components/schemas/OptimizeMemoriesRequest | #/components/schemas/OptimizeMemoriesResponse | operation |
| GET | `/os/metrics/latency` | `get_os_latency_metrics` | Metrics | query:starting_date, query:ending_date, query:user_id, query:db_id, query:timeout_seconds | none | #/components/schemas/OSLatencyMetricsResponse | operation |
| GET | `/os/metrics/models` | `get_os_model_metrics` | Metrics | query:starting_date, query:ending_date, query:user_id, query:db_id, query:timeout_seconds | none | #/components/schemas/OSModelMetricsResponse | operation |
| POST | `/os/metrics/refresh` | `refresh_os_metrics` | Metrics | query:db_id, query:timeout_seconds | none | #/components/schemas/OSMetricsRefreshResponse | operation |
| GET | `/os/metrics/refresh/status` | `get_os_metrics_refresh_status` | Metrics | query:db_id, query:timeout_seconds | none | #/components/schemas/OSMetricsRefreshStatusResponse | operation |
| GET | `/os/metrics/runs` | `get_os_run_metrics` | Metrics | query:starting_date, query:ending_date, query:user_id, query:db_id, query:timeout_seconds | none | #/components/schemas/OSRunMetricsResponse | operation |
| GET | `/os/metrics/sessions` | `get_os_session_metrics` | Metrics | query:starting_date, query:ending_date, query:user_id, query:db_id, query:timeout_seconds | none | #/components/schemas/OSSessionMetricsResponse | operation |
| GET | `/os/metrics/tokens` | `get_os_token_metrics` | Metrics | query:starting_date, query:ending_date, query:user_id, query:db_id, query:timeout_seconds | none | #/components/schemas/OSTokenMetricsResponse | operation |
| GET | `/os/metrics/users` | `get_os_user_metrics` | Metrics | query:starting_date, query:ending_date | none | #/components/schemas/OSUserMetricsResponse | operation |
| GET | `/queue/jobs` | `list_queue_jobs` | Queue | query:status, query:session_id, query:user_id, query:limit, query:page, query:sort_by, query:sort_order | none | #/components/schemas/PaginatedResponse_QueueJobSchema_ | operation |
| GET | `/queue/jobs/{job_id}` | `get_queue_job` | Queue | path:job_id | none | #/components/schemas/QueueJobSchema | operation |
| POST | `/queue/jobs/{job_id}/requeue` | `requeue_queue_job` | Queue | path:job_id, query:clear_cancellation, query:force | none | #/components/schemas/QueueJobSchema | operation |
| GET | `/queue/stats` | `get_queue_stats` | Queue | none | none | inline | operation |
| GET | `/registry` | `list_registry` | Registry | query:resource_type, query:name, query:page, query:limit | none | #/components/schemas/PaginatedResponse_RegistryContentResponse_ | operation |
| GET | `/schedules` | `list_schedules_schedules_get` | Schedules | query:enabled, query:limit, query:page | none | #/components/schemas/PaginatedResponse_ScheduleResponse_ | operation |
| POST | `/schedules` | `create_schedule_schedules_post` | Schedules | none | #/components/schemas/ScheduleCreate | #/components/schemas/ScheduleResponse | operation |
| DELETE | `/schedules/{schedule_id}` | `delete_schedule_schedules__schedule_id__delete` | Schedules | path:schedule_id | none | none | operation |
| GET | `/schedules/{schedule_id}` | `get_schedule_schedules__schedule_id__get` | Schedules | path:schedule_id | none | #/components/schemas/ScheduleResponse | operation |
| PATCH | `/schedules/{schedule_id}` | `update_schedule_schedules__schedule_id__patch` | Schedules | path:schedule_id | #/components/schemas/ScheduleUpdate | #/components/schemas/ScheduleResponse | operation |
| POST | `/schedules/{schedule_id}/disable` | `disable_schedule_schedules__schedule_id__disable_post` | Schedules | path:schedule_id | none | #/components/schemas/ScheduleStateResponse | operation |
| POST | `/schedules/{schedule_id}/enable` | `enable_schedule_schedules__schedule_id__enable_post` | Schedules | path:schedule_id | none | #/components/schemas/ScheduleStateResponse | operation |
| GET | `/schedules/{schedule_id}/runs` | `list_schedule_runs_schedules__schedule_id__runs_get` | Schedules | path:schedule_id, query:limit, query:page | none | #/components/schemas/PaginatedResponse_ScheduleRunResponse_ | operation |
| GET | `/schedules/{schedule_id}/runs/{run_id}` | `get_schedule_run_schedules__schedule_id__runs__run_id__get` | Schedules | path:schedule_id, path:run_id | none | #/components/schemas/ScheduleRunResponse | operation |
| POST | `/schedules/{schedule_id}/trigger` | `trigger_schedule_schedules__schedule_id__trigger_post` | Schedules | path:schedule_id | none | #/components/schemas/ScheduleRunResponse | operation |
| GET | `/service-accounts` | `list_service_accounts_service_accounts_get` | Service Accounts | query:include_revoked, query:limit, query:page, query:sort_by, query:sort_order | none | #/components/schemas/PaginatedResponse_ServiceAccountResponse_ | operation |
| POST | `/service-accounts` | `create_service_account_service_accounts_post` | Service Accounts | none | #/components/schemas/ServiceAccountCreate | #/components/schemas/ServiceAccountCreateResponse | operation |
| DELETE | `/service-accounts/{service_account_id}` | `revoke_service_account_service_accounts__service_account_id__delete` | Service Accounts | path:service_account_id | none | none | operation |
| DELETE | `/sessions` | `delete_sessions` | Sessions | query:user_id, query:db_id, query:table, query:delete_media | #/components/schemas/DeleteSessionRequest | none | operation |
| GET | `/sessions` | `get_sessions` | Sessions | query:type, query:component_id, query:user_id, query:session_name, query:limit, query:page, query:sort_by, query:sort_order, query:db_id, query:table | none | #/components/schemas/PaginatedResponse_SessionSchema_ | operation |
| POST | `/sessions` | `create_session` | Sessions | query:type, query:db_id | #/components/schemas/CreateSessionRequest | inline | operation |
| GET | `/sessions/filter-schema` | `get_sessions_filter_schema` | Sessions | none | none | #/components/schemas/FilterSchemaResponse | operation |
| POST | `/sessions/search` | `search_sessions` | Sessions | query:db_id, query:table | #/components/schemas/SessionSearchRequest | #/components/schemas/PaginatedResponse_SessionSchema_ | operation |
| DELETE | `/sessions/{session_id}` | `delete_session` | Sessions | path:session_id, query:user_id, query:db_id, query:table, query:delete_media | none | none | operation |
| GET | `/sessions/{session_id}` | `get_session_by_id` | Sessions | path:session_id, query:type, query:user_id, query:db_id, query:table | none | inline | operation |
| PATCH | `/sessions/{session_id}` | `update_session` | Sessions | path:session_id, query:type, query:user_id, query:db_id, query:table | #/components/schemas/UpdateSessionRequest | inline | operation |
| GET | `/sessions/{session_id}/compactions` | `get_session_compactions` | Sessions | path:session_id, query:type, query:user_id, query:db_id, query:table | none | inline | operation |
| GET | `/sessions/{session_id}/media/{storage_key}` | `get_session_media` | Media | path:session_id, path:storage_key, query:type, query:user_id, query:db_id, query:table, query:redirect | none | inline | operation |
| POST | `/sessions/{session_id}/rename` | `rename_session` | Sessions | path:session_id, query:type, query:user_id, query:db_id, query:table | #/components/schemas/Body_rename_session | inline | operation |
| GET | `/sessions/{session_id}/run-previews` | `get_session_run_previews` | Sessions | path:session_id, query:type, query:user_id, query:created_after, query:created_before, query:status, query:db_id, query:table | none | inline | operation |
| GET | `/sessions/{session_id}/runs` | `get_session_runs` | Sessions | path:session_id, query:type, query:user_id, query:created_after, query:created_before, query:status, query:limit, query:before_run_index, query:after_run_index, query:db_id, query:table | none | inline | operation |
| GET | `/sessions/{session_id}/runs/{run_id}` | `get_session_run` | Sessions | path:session_id, path:run_id, query:type, query:user_id, query:db_id, query:table | none | inline | operation |
| GET | `/teams` | `get_teams` | Teams | none | none | inline | operation |
| GET | `/teams/{team_id}` | `get_team` | Teams | path:team_id | none | #/components/schemas/TeamResponse | operation |
| GET | `/teams/{team_id}/runs` | `list_team_runs` | Teams | path:team_id, query:session_id, query:status | none | inline | operation |
| POST | `/teams/{team_id}/runs` | `create_team_run` | Teams | path:team_id | #/components/schemas/Body_create_team_run | inline | operation |
| GET | `/teams/{team_id}/runs/{run_id}` | `get_team_run` | Teams | path:team_id, path:run_id, query:session_id | none | inline | operation |
| POST | `/teams/{team_id}/runs/{run_id}/cancel` | `cancel_team_run` | Teams | path:team_id, path:run_id, query:session_id | none | inline | operation |
| GET | `/teams/{team_id}/runs/{run_id}/checkpoints` | `list_team_run_checkpoints` | Teams | path:team_id, path:run_id, query:session_id | none | inline | operation |
| GET | `/teams/{team_id}/runs/{run_id}/checkpoints/{message_index}` | `get_team_run_checkpoint_snapshot` | Teams | path:team_id, path:run_id, path:message_index, query:session_id | none | inline | operation |
| POST | `/teams/{team_id}/runs/{run_id}/continue` | `continue_team_run` | Teams | path:team_id, path:run_id | #/components/schemas/Body_continue_team_run | inline | operation |
| POST | `/teams/{team_id}/runs/{run_id}/resume` | `resume_team_run_stream` | Teams | path:team_id, path:run_id | #/components/schemas/Body_resume_team_run_stream | inline | operation |
| POST | `/teams/{team_id}/sessions/{session_id}/fork` | `fork_team_session` | Teams | path:team_id, path:session_id, query:user_id | none | inline | operation |
| GET | `/trace_session_stats` | `get_trace_stats` | Traces, Traces | query:user_id, query:agent_id, query:team_id, query:workflow_id, query:start_time, query:end_time, query:page, query:limit, query:db_id | none | #/components/schemas/PaginatedResponse_TraceSessionStats_ | operation |
| GET | `/traces` | `get_traces` | Traces, Traces | query:run_id, query:session_id, query:user_id, query:agent_id, query:team_id, query:workflow_id, query:status, query:start_time, query:end_time, query:page, query:limit, query:db_id | none | #/components/schemas/PaginatedResponse_TraceSummary_ | operation |
| GET | `/traces/filter-schema` | `get_traces_filter_schema` | Traces, Traces | none | none | #/components/schemas/FilterSchemaResponse | operation |
| POST | `/traces/search` | `search_traces` | Traces, Traces | query:db_id | #/components/schemas/TraceSearchRequest | inline | operation |
| GET | `/traces/{trace_id}` | `get_trace` | Traces, Traces | path:trace_id, query:span_id, query:run_id, query:db_id | none | inline | operation |
| GET | `/user_memory_stats` | `get_user_memory_stats` | Memory | query:limit, query:page, query:user_id, query:db_id, query:table | none | #/components/schemas/PaginatedResponse_UserStatsSchema_ | operation |
| GET | `/workflows` | `get_workflows` | Workflows | none | none | inline | operation |
| GET | `/workflows/{workflow_id}` | `get_workflow` | Workflows | path:workflow_id, query:version | none | #/components/schemas/WorkflowResponse | operation |
| GET | `/workflows/{workflow_id}/runs` | `list_workflow_runs` | Workflows | path:workflow_id, query:session_id, query:status, query:factory_input | none | inline | operation |
| POST | `/workflows/{workflow_id}/runs` | `create_workflow_run` | Workflows | path:workflow_id | #/components/schemas/Body_create_workflow_run | inline | operation |
| GET | `/workflows/{workflow_id}/runs/{run_id}` | `get_workflow_run` | Workflows | path:workflow_id, path:run_id, query:session_id, query:factory_input | none | inline | operation |
| POST | `/workflows/{workflow_id}/runs/{run_id}/cancel` | `cancel_workflow_run` | Workflows | path:workflow_id, path:run_id, query:session_id | none | inline | operation |
| POST | `/workflows/{workflow_id}/runs/{run_id}/continue` | `continue_workflow_run` | Workflows | path:workflow_id, path:run_id | #/components/schemas/Body_continue_workflow_run | inline | operation |
| POST | `/workflows/{workflow_id}/runs/{run_id}/resume` | `resume_workflow_run_stream` | Workflows | path:workflow_id, path:run_id | #/components/schemas/Body_resume_workflow_run_stream | inline | operation |
