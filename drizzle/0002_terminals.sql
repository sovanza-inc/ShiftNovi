ALTER TYPE "public"."punch_type" ADD VALUE 'unspecified';--> statement-breakpoint
CREATE TABLE "device_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"op_code" integer NOT NULL,
	"operator" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"values" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"security" boolean DEFAULT false NOT NULL,
	"dedupe_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unknown_devices" (
	"serial_number" text PRIMARY KEY NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_ip" text,
	"push_version" text,
	"attempts" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "device_commands" ADD COLUMN "code" text NOT NULL;--> statement-breakpoint
ALTER TABLE "device_commands" ADD COLUMN "requested_by" uuid;--> statement-breakpoint
ALTER TABLE "device_commands" ADD COLUMN "result" jsonb;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "info" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "push_version" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "last_ip" text;--> statement-breakpoint
ALTER TABLE "device_events" ADD CONSTRAINT "device_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_events" ADD CONSTRAINT "device_events_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "device_events_device_dedupe_uq" ON "device_events" USING btree ("device_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "device_events_tenant_time_idx" ON "device_events" USING btree ("tenant_id","occurred_at");--> statement-breakpoint
ALTER TABLE "device_commands" ADD CONSTRAINT "device_commands_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_commands" ADD CONSTRAINT "device_commands_code_unique" UNIQUE("code");