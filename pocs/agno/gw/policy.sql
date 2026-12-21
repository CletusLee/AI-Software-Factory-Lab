CREATE TABLE IF NOT EXISTS gw_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL,
  snapshot jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS gw_lease (
  workload text NOT NULL, operation text NOT NULL, bucket text NOT NULL,
  owner_key text NOT NULL, digest text NOT NULL,
  renew_by timestamptz NOT NULL,
  terminal text,
  PRIMARY KEY (workload,operation)
);
CREATE INDEX IF NOT EXISTS gw_pending ON gw_lease(bucket) WHERE terminal IS NULL;

CREATE TABLE IF NOT EXISTS gw_run (
  runtime text NOT NULL, run_id text NOT NULL, owner_key text NOT NULL,
  correlation_id text NOT NULL, revision bigint NOT NULL,
  PRIMARY KEY (runtime,run_id)
);

CREATE TABLE IF NOT EXISTS gw_audit (
  seq bigserial PRIMARY KEY,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  correlation_id text NOT NULL, event jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS gw_audit_lookup ON gw_audit(correlation_id);
