ALTER TABLE "qa_items" ADD COLUMN "passage_id" text;--> statement-breakpoint
ALTER TABLE "qa_items" ADD COLUMN "source_url" text;--> statement-breakpoint
-- Records already saved from a batch row take that row's IDs, so they stay if the batch is deleted.
UPDATE "qa_items" SET "passage_id" = "batch_rows"."passage_id", "source_url" = "batch_rows"."source_url" FROM "batch_rows" WHERE "batch_rows"."item_id" = "qa_items"."id";
