-- Tenant isolation for availability periods (same policy as 0001_rls.sql), and manager links.
ALTER TABLE "availability_periods" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "availability_periods" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "availability_periods"
  USING (app_bypass_rls() OR tenant_id = app_tenant_id())
  WITH CHECK (app_bypass_rls() OR tenant_id = app_tenant_id());--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_manager_fk" FOREIGN KEY ("manager_id") REFERENCES "employees"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_secondary_manager_fk" FOREIGN KEY ("secondary_manager_id") REFERENCES "employees"("id") ON DELETE SET NULL;--> statement-breakpoint
-- Person IDs: 1–9 letters or digits.
ALTER TABLE "employees" ADD CONSTRAINT "employees_person_id_format" CHECK ("code" ~ '^[A-Za-z0-9]{1,9}$') NOT VALID;
