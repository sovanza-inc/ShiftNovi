-- Same tenant isolation as 0001_rls.sql for the new tenant-owned table.
-- unknown_devices is deliberately left without RLS: it holds only serial numbers that no workspace owns yet.
ALTER TABLE "device_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "device_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "device_events"
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());
