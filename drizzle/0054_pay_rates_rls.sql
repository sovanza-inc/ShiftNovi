-- Tenant isolation for pay rate changes and pay adjustments (same policy as 0001_rls.sql).
ALTER TABLE pay_rate_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE pay_rate_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON pay_rate_changes
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
ALTER TABLE pay_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE pay_adjustments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON pay_adjustments
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
