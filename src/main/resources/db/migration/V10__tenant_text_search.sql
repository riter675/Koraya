-- Description search under row-level security (ADR-0014, ADR-0017).
-- ILIKE is not LEAKPROOF, so with RLS active PostgreSQL refuses to evaluate it inside an index scan and the
-- trigram index is ignored (sequential scan of every tenant's rows). This function runs as its owner, so the
-- index is usable, and takes the tenant from the same transaction-local setting as the RLS policies: it can
-- never return another tenant's ids, and returns nothing when no tenant is set (fail closed).
CREATE FUNCTION transaction_ids_matching(pattern text) RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
AS $$
    SELECT id FROM financial_transaction
    WHERE organization_id = app_current_org() AND description ILIKE pattern ESCAPE '\'
$$;
REVOKE ALL ON FUNCTION transaction_ids_matching(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION transaction_ids_matching(text) TO fincore_app;
