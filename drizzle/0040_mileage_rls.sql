-- Tenant isolation for mileage (same policy as 0001_rls.sql).
ALTER TABLE mileage_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE mileage_trips FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON mileage_trips
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
ALTER TABLE mileage_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE mileage_attachments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON mileage_attachments
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
