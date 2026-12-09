-- Tenant isolation for production (same policy as 0001_rls.sql).
ALTER TABLE production_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_activities FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON production_activities
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
ALTER TABLE production_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_records FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON production_records
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
ALTER TABLE production_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_attachments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON production_attachments
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
