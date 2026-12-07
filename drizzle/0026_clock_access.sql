ALTER TABLE "employees" ADD COLUMN "mobile_access" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "clock_policy" jsonb;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "mobile_modules" text[];--> statement-breakpoint
ALTER TABLE "invites" ADD COLUMN "method" text DEFAULT 'email' NOT NULL;--> statement-breakpoint
ALTER TABLE "invites" ADD COLUMN "sent_to" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "mobile_defaults" jsonb DEFAULT '{}'::jsonb NOT NULL;