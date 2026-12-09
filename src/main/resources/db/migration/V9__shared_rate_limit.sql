-- Shared fixed-window rate-limit counters (ADR-0005, superseded by ADR-0015). UNLOGGED: counters are
-- disposable (a crash resets them, which only relaxes limits briefly) and writes skip the WAL.
CREATE UNLOGGED TABLE rate_limit_window (
    bucket_key   VARCHAR(200) NOT NULL,
    window_start BIGINT       NOT NULL,
    hits         INT          NOT NULL,
    expires_at   TIMESTAMPTZ  NOT NULL,
    PRIMARY KEY (bucket_key, window_start)
);
CREATE INDEX rate_limit_window_expiry_idx ON rate_limit_window (expires_at);
