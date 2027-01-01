# Product measures

Definitions used to judge KORAYA (ADR-0026). They count useful tasks, never time spent or screens opened. All figures
cover only people who agreed to usage measurement: always give the number of spaces next to a rate.

## Definitions
| Measure | Entreprise | Personnel |
|---|---|---|
| **Activated** | An accepted import and a decision (match or expense) within 14 days | A declared balance and 3 operations on 2 different days within 7 days |
| **Useful cycle** | A month with an import, a decision or a month review | A week with an operation or a balance |
| **Retention at N** | Share of spaces with a useful cycle N cycles after their first one | Same |
| **Found useful** | "Utile" answers among all answers to the month review | Same, for the monthly summary |

These thresholds are starting assumptions. Review them after the first 20 to 30 measured spaces.

## Queries
Run as the schema owner or `fincore_system`. Days are in UTC, which is Lomé time.

```sql
-- Activation rate, full windows only
SELECT space_kind, count(*) AS spaces, round(100.0 * avg(activated::int), 1) AS activated_pct
FROM product_activation WHERE window_ends_at < now() GROUP BY space_kind;

-- Retention by cycle
WITH first AS (SELECT space_key, space_kind, min(cycle_start) AS c0 FROM product_useful_cycle GROUP BY 1, 2)
SELECT f.space_kind,
       CASE f.space_kind WHEN 'PERSONAL' THEN (c.cycle_start - f.c0) / 7
            ELSE (date_part('year', age(c.cycle_start, f.c0)) * 12 + date_part('month', age(c.cycle_start, f.c0)))::int END AS cycle,
       count(*) AS spaces
FROM first f JOIN product_useful_cycle c USING (space_key, space_kind) GROUP BY 1, 2 ORDER BY 1, 2;

-- Import funnel, and whether remembered columns avoid rejections
SELECT properties ->> 'mapping' AS mapping, count(*) FROM product_event WHERE name = 'import_submitted' GROUP BY 1;
SELECT properties ->> 'result' AS result, count(*) FROM product_event WHERE name = 'import_finished' GROUP BY 1;

-- How long an expense waits for a decision
SELECT properties ->> 'delay' AS delay, count(*) FROM product_event WHERE name = 'expense_decided' GROUP BY 1;

-- Usefulness (insight_feedback has no consent condition: it is an answer the person chose to give)
SELECT insight, count(*) AS answers, round(100.0 * avg(useful::int), 1) AS useful_pct FROM insight_feedback GROUP BY 1;

-- An experiment: activation by arm (replace the flag key)
SELECT e.arm, count(*) AS spaces, round(100.0 * avg(a.activated::int), 1) AS activated_pct
FROM product_activation a
JOIN (SELECT DISTINCT space_key, experiments ->> 'personal.first_operation' AS arm FROM product_event) e USING (space_key)
WHERE a.window_ends_at < now() AND e.arm IS NOT NULL GROUP BY 1;
```

## Guardrails
A gain on one line does not count if one of these gets worse: reminders switched off, "Pas utile" answers, refusals of
measurement, support requests, import rejections, account closures.

## Not measured
- **Conversion to paid**: KORAYA sells nothing today, so there is no funnel to measure.
- Time in the application, number of visits, screens opened: deliberately absent.
