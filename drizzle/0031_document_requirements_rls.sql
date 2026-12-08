-- Tenant isolation for required documents (same policy as 0001_rls.sql).
ALTER TABLE document_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_requirements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON document_requirements
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
