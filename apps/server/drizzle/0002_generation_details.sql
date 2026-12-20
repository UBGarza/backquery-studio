ALTER TABLE "qa_items" ADD COLUMN "generated_query" text;--> statement-breakpoint
ALTER TABLE "qa_items" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "qa_items" ADD COLUMN "duration_ms" integer;--> statement-breakpoint
ALTER TABLE "qa_items" ADD COLUMN "input_tokens" integer;--> statement-breakpoint
ALTER TABLE "qa_items" ADD COLUMN "output_tokens" integer;--> statement-breakpoint
ALTER TABLE "qa_items" ADD COLUMN "reasoning_tokens" integer;