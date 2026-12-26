CREATE TABLE "notebook_entries" (
	"id" uuid PRIMARY KEY,
	"body" text NOT NULL,
	"link" text,
	"attachment_name" text,
	"attachment" bytea,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
