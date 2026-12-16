CREATE TABLE "study_tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"short_label" text NOT NULL,
	"description" text,
	"categories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exams" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_tracks_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "assessment_results" DROP CONSTRAINT "assessment_results_exam_check";--> statement-breakpoint
ALTER TABLE "ce_chapters" DROP CONSTRAINT "ce_chapters_category_check";