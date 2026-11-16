-- Tenant isolation for timesheet approvals and pay-period locks (same policy as 0001_rls.sql).
ALTER TABLE "timesheet_approvals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "timesheet_approvals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "timesheet_approvals"
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());--> statement-breakpoint
ALTER TABLE "pay_period_locks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pay_period_locks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "pay_period_locks"
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
