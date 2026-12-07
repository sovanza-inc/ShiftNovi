ALTER TABLE "employees" ADD COLUMN "payroll_mappings" jsonb;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "payroll_excluded" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "payroll_mappings" jsonb DEFAULT '{}'::jsonb NOT NULL;