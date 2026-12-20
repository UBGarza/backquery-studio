ALTER TABLE "app_settings" ADD COLUMN "provider" text DEFAULT 'openai' NOT NULL;--> statement-breakpoint
ALTER TABLE "qa_items" ADD COLUMN "provider" text;