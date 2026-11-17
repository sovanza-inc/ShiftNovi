-- Tenant isolation for open-shift claims (same policy as 0001_rls.sql).
ALTER TABLE "shift_claims" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shift_claims" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "shift_claims"
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
