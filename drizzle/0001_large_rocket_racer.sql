CREATE TABLE "product_feature_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"feature_id" integer NOT NULL,
	"feature_value_id" integer,
	"custom_value" text DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_feature_values" (
	"id" serial PRIMARY KEY NOT NULL,
	"feature_id" integer NOT NULL,
	"value" text NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_features" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"public_name" text NOT NULL,
	"unit" text DEFAULT '' NOT NULL,
	"show_in_product_sheet" boolean DEFAULT true NOT NULL,
	"show_in_filters" boolean DEFAULT true NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_feature_assignments" ADD CONSTRAINT "product_feature_assignments_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_feature_assignments" ADD CONSTRAINT "product_feature_assignments_feature_id_product_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."product_features"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_feature_assignments" ADD CONSTRAINT "product_feature_assignments_feature_value_id_product_feature_values_id_fk" FOREIGN KEY ("feature_value_id") REFERENCES "public"."product_feature_values"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_feature_values" ADD CONSTRAINT "product_feature_values_feature_id_product_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."product_features"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_prod_feat_assign_prod" ON "product_feature_assignments" USING btree ("product_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_prod_feat_assign_feat" ON "product_feature_assignments" USING btree ("feature_id");--> statement-breakpoint
CREATE INDEX "idx_product_feature_values_feat" ON "product_feature_values" USING btree ("feature_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_product_features_active_sort" ON "product_features" USING btree ("is_active","sort_order");