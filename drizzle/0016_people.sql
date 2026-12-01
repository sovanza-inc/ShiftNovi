CREATE TYPE "public"."availability_type" AS ENUM('modified', 'unavailable');--> statement-breakpoint
CREATE TYPE "public"."employment_status" AS ENUM('active', 'pending_start', 'on_leave', 'suspended', 'terminated', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."employment_type" AS ENUM('full_time', 'part_time', 'casual');--> statement-breakpoint
CREATE TYPE "public"."person_type" AS ENUM('employee', 'contractor', 'labour_hire', 'intern', 'student', 'volunteer', 'visitor');--> statement-breakpoint
CREATE TABLE "availability_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"type" "availability_type" NOT NULL,
	"details" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "employees_tenant_code_uq";--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "person_type" "person_type" DEFAULT 'employee' NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "date_of_birth" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "gender" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_name" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_relationship" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_phone" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "employment_type" "employment_type";--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "fixed_term" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "employment_status" "employment_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "additional_site_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "additional_team_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "manager_id" uuid;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "secondary_manager_id" uuid;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "probation_months" integer;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "probation_end" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "apprentice" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "system_access_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "regular_availability" jsonb;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "shift_preferences" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "work_restrictions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "hidden_nav" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "availability_periods" ADD CONSTRAINT "availability_periods_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_periods" ADD CONSTRAINT "availability_periods_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "employees_tenant_code_uq" ON "employees" USING btree ("tenant_id",lower("code"));