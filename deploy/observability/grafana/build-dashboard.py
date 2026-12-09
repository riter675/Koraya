"""Generates koraya-api.json (Grafana dashboard). Run: python deploy/observability/grafana/build-dashboard.py"""
import json, pathlib

J = 'job="koraya-api"'
panels, y = [], 0


def row(title):
    global y
    panels.append({"type": "row", "title": title, "gridPos": {"h": 1, "w": 24, "x": 0, "y": y}, "collapsed": False})
    y += 1


def ts(title, targets, unit="short", x=0, w=8, h=8, desc=""):
    panels.append({
        "type": "timeseries", "title": title, "description": desc,
        "datasource": {"type": "prometheus", "uid": "prometheus"},
        "gridPos": {"h": h, "w": w, "x": x, "y": y},
        "fieldConfig": {"defaults": {"unit": unit, "custom": {"lineWidth": 2, "fillOpacity": 0}}, "overrides": []},
        "options": {"legend": {"displayMode": "list", "placement": "bottom"}, "tooltip": {"mode": "multi"}},
        "targets": [{"refId": chr(65 + i), "expr": e, "legendFormat": l} for i, (e, l) in enumerate(targets)],
    })


row("Traffic and errors")
ts("Requests per second", [(f'sum(rate(http_server_requests_seconds_count{{{J}, uri!~"/actuator.*"}}[$__rate_interval]))', "all"),
                           (f'sum by (status) (rate(http_server_requests_seconds_count{{{J}, uri!~"/actuator.*", status=~"[45].."}}[$__rate_interval]))', "{{status}}")], "reqps", 0)
ts("5xx ratio", [(f'sum(rate(http_server_requests_seconds_count{{{J}, status=~"5.."}}[$__rate_interval])) / sum(rate(http_server_requests_seconds_count{{{J}}}[$__rate_interval]))', "5xx")],
   "percentunit", 8, desc="Alert KorayaHighErrorRate above 2% for 10 min.")
ts("Latency p50 / p95 / p99", [(f'histogram_quantile({q}, sum by (le) (rate(http_server_requests_seconds_bucket{{{J}, uri!~"/actuator.*"}}[$__rate_interval])))', f"p{int(q*100)}") for q in (0.5, 0.95, 0.99)],
   "s", 16, desc="Alert KorayaLatencyHigh: p95 above 500 ms for 15 min.")
y += 8
ts("p95 by endpoint (top 10)", [(f'topk(10, histogram_quantile(0.95, sum by (le, method, uri) (rate(http_server_requests_seconds_bucket{{{J}, uri!~"/actuator.*"}}[$__rate_interval]))))', "{{method}} {{uri}}")], "s", 0, 24)
y += 8
row("Capacity")
ts("Database pool", [(f'sum(hikaricp_connections_active{{{J}}})', "active"), (f'sum(hikaricp_connections_idle{{{J}}})', "idle"),
                     (f'sum(hikaricp_connections_pending{{{J}}})', "waiting"), (f'max(hikaricp_connections_max{{{J}}})', "max")], "short", 0)
ts("JVM heap", [(f'sum by (instance) (jvm_memory_used_bytes{{{J}, area="heap"}})', "used {{instance}}"), (f'sum by (instance) (jvm_memory_max_bytes{{{J}, area="heap"}})', "max {{instance}}")], "bytes", 8)
ts("CPU", [(f'process_cpu_usage{{{J}}}', "process {{instance}}"), (f'system_cpu_usage{{{J}}}', "host {{instance}}")], "percentunit", 16)
y += 8
row("Background work")
ts("Outbox backlog", [(f'sum by (status) (fincore_outbox_backlog{{{J}}})', "{{status}}")], "short", 0)
ts("Oldest due outbox event", [(f'max(fincore_outbox_overdue_seconds{{{J}}})', "waiting")], "s", 8, desc="Alert KorayaOutboxStalled above 5 min.")
ts("Outbox outcomes", [(f'sum by (result) (rate(fincore_outbox_processed_total{{{J}}}[$__rate_interval]))', "{{result}}")], "ops", 16)
y += 8
ts("Imports", [(f'sum(rate(fincore_import_rows_total{{{J}}}[$__rate_interval]))', "rows/s"), (f'sum(increase(fincore_import_failed_total{{{J}}}[$__rate_interval]))', "failed")], "short", 0)
ts("Webhook deliveries", [(f'sum by (result) (rate(fincore_webhook_delivery_total{{{J}}}[$__rate_interval]))', "{{result}}")], "ops", 8)
ts("Failed sign-ins per minute", [(f'sum(rate(fincore_auth_login_failures_total{{{J}}}[$__rate_interval])) * 60', "failures")], "short", 16)
y += 8
row("Keys and backups")
ts("Encrypted values by key", [(f'sum by (key) (fincore_crypto_encrypted_values{{{J}}})', "{{key}}")], "short", 0,
   desc="legacy:* = values written before ADR-0021; a retired key may be removed once its count is 0.")
ts("Hours since last backup", [('(time() - max(koraya_backup_last_success_timestamp_seconds)) / 3600', "hours")], "short", 8, desc="Alert KorayaBackupStale above 26 h.")
ts("Minutes since last archived WAL", [('(time() - max(koraya_wal_last_archived_timestamp_seconds)) / 60', "minutes")], "short", 16)

dash = {"uid": "koraya-api", "title": "Koraya API", "tags": ["koraya"], "timezone": "utc", "schemaVersion": 39,
        "refresh": "30s", "time": {"from": "now-1h", "to": "now"}, "panels": [dict(p, id=i + 1) for i, p in enumerate(panels)]}
out = pathlib.Path(__file__).parent / "dashboards" / "koraya-api.json"
out.write_text(json.dumps(dash, indent=1) + "\n", encoding="utf-8")
print(f"{out}: {len(panels)} panels")
