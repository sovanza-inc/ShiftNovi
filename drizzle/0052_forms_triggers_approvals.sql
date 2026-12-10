ALTER TABLE "form_assignments" ADD COLUMN "trigger" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "form_requests" ADD COLUMN "review_step" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "form_requests" ADD COLUMN "approvals" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "form_templates" ADD COLUMN "approval_levels" integer DEFAULT 1 NOT NULL;