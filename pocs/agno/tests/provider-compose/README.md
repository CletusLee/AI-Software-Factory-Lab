# PROV-05 & PROV-08 Docker Compose Real-Container Verification

Runs an isolated, throwaway Docker Compose stack (`tmpfs` only, `--pull never`, random ephemeral credentials) alongside `agent-ui-delivery` production build (`next start` on `127.0.0.1:3000`) and headless Chrome Playwright.

## Services Verified
- `native-321` (`cletus/agno-agentos:3.2.1` on `127.0.0.1:7856`): pure unmodified Agno 3.2.1 AgentOS (`native_app.py`, zero `/factory/*` routes).
- `factory-321` (`cletus/agno-agentos:3.2.1` on `127.0.0.1:7857`): POC Factory AgentOS (`pocs/agno/app.py` with `/factory/*` routes).
- `native-290` (`agno-factory-tempo-agentos:local` on `127.0.0.1:7858`): pure unmodified Agno 2.9.0 AgentOS (`native_app.py`, zero `/factory/*` routes) for live cross-version upgrade/rollback verification (`I3`).
- `langfuse` (`langfuse/langfuse:3` + worker + Postgres + ClickHouse + Redis + Silo on `127.0.0.1:3101`): real self-hosted Langfuse v3 seeded via Python SDK (`../agent-ui-factory/seed.py`) and read via UI server-side `/api/providers/langfuse/*` (`PROV-08`).

## Run
```powershell
node pocs/agno/tests/provider-compose/verify.mjs
```
