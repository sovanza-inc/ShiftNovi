CREATE TYPE "public"."mileage_status" AS ENUM('submitted', 'approved', 'rejected', 'correction_requested', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."vehicle_type" AS ENUM('personal', 'company');--> statement-breakpoint
CREATE TABLE "mileage_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mileage_trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"trip_date" date NOT NULL,
	"from_place" text NOT NULL,
	"to_place" text NOT NULL,
	"purpose" text NOT NULL,
	"vehicle_type" "vehicle_type" DEFAULT 'personal' NOT NULL,
	"registration" text,
	"tenth_km" integer NOT NULL,
	"odo_start" integer,
	"odo_end" integer,
	"rate_cents" numeric(8, 2) NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" "mileage_status" DEFAULT 'submitted' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "mileage_settings" jsonb;--> statement-breakpoint
ALTER TABLE "mileage_attachments" ADD CONSTRAINT "mileage_attachments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mileage_attachments" ADD CONSTRAINT "mileage_attachments_trip_id_mileage_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."mileage_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mileage_attachments" ADD CONSTRAINT "mileage_attachments_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mileage_trips" ADD CONSTRAINT "mileage_trips_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mileage_trips" ADD CONSTRAINT "mileage_trips_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mileage_trips" ADD CONSTRAINT "mileage_trips_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mileage_trips_employee_idx" ON "mileage_trips" USING btree ("tenant_id","employee_id","trip_date");--> statement-breakpoint
CREATE INDEX "mileage_trips_status_idx" ON "mileage_trips" USING btree ("tenant_id","status");