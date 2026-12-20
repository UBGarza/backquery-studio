CREATE TABLE "app_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"openai_api_key" text,
	"model" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qa_items" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "qa_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"artist" text NOT NULL,
	"topic" text NOT NULL,
	"passage" text NOT NULL,
	"query" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
