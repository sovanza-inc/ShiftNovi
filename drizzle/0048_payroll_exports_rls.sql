-- Tenant isolation for payroll exports (same policy as 0001_rls.sql).
ALTER TABLE payroll_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_exports FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON payroll_exports
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
