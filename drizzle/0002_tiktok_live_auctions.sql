CREATE TABLE IF NOT EXISTS "tiktok_live_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"tiktok_live_id" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tiktok_live_auctions" (
	"id" serial PRIMARY KEY NOT NULL,
	"lot_number" text NOT NULL,
	"session_id" integer,
	"product_id" integer,
	"variant_id" integer,
	"product_sku" text DEFAULT '' NOT NULL,
	"product_ean" text DEFAULT '' NOT NULL,
	"product_title" text NOT NULL,
	"product_image_url" text DEFAULT '' NOT NULL,
	"recommended_price_ttc" double precision DEFAULT 0 NOT NULL,
	"sale_type" text DEFAULT 'live_auction' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"starting_price_ttc" double precision DEFAULT 1 NOT NULL,
	"bid_step_eur" double precision DEFAULT 2 NOT NULL,
	"reserve_price_ttc" double precision DEFAULT 0 NOT NULL,
	"winning_price_ttc" double precision DEFAULT 0 NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"auction_duration_sec" integer DEFAULT 30 NOT NULL,
	"payment_timeout_sec" integer DEFAULT 300 NOT NULL,
	"started_at" timestamp,
	"ended_at" timestamp,
	"payment_deadline_at" timestamp,
	"paid_at" timestamp,
	"cancelled_at" timestamp,
	"cancel_reason" text DEFAULT '' NOT NULL,
	"buyer_tiktok_handle" text DEFAULT '' NOT NULL,
	"buyer_full_name" text DEFAULT '' NOT NULL,
	"buyer_email" text DEFAULT '' NOT NULL,
	"buyer_phone" text DEFAULT '' NOT NULL,
	"buyer_address" text DEFAULT '' NOT NULL,
	"buyer_postal_code" text DEFAULT '' NOT NULL,
	"buyer_city" text DEFAULT '' NOT NULL,
	"buyer_country" text DEFAULT 'FR' NOT NULL,
	"customer_id" integer,
	"order_id" integer,
	"order_number" text DEFAULT '' NOT NULL,
	"stock_reserved" boolean DEFAULT false NOT NULL,
	"stock_deducted" boolean DEFAULT false NOT NULL,
	"tiktok_auction_ref" text DEFAULT '' NOT NULL,
	"tiktok_order_ref" text DEFAULT '' NOT NULL,
	"payment_status" text DEFAULT 'pending' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "tiktok_channel" text DEFAULT 'both' NOT NULL;
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "tiktok_auction_meta" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "tiktok_live_auctions" ADD CONSTRAINT "tiktok_live_auctions_session_id_tiktok_live_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."tiktok_live_sessions"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tiktok_live_auctions" ADD CONSTRAINT "tiktok_live_auctions_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tiktok_live_auctions" ADD CONSTRAINT "tiktok_live_auctions_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tiktok_live_auctions" ADD CONSTRAINT "tiktok_live_auctions_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tiktok_live_auctions" ADD CONSTRAINT "tiktok_live_auctions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_tiktok_auctions_status" ON "tiktok_live_auctions" USING btree ("status","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_tiktok_auctions_product" ON "tiktok_live_auctions" USING btree ("product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_tiktok_auctions_session" ON "tiktok_live_auctions" USING btree ("session_id");
--> statement-breakpoint
UPDATE "modules" SET "version" = '2.0.0', "latest_version" = '2.0.0', "description" = 'Synchronisation catalogue TikTok Shop, cockpit complet Enchères en Live (scanner code-barres EAN/SKU, chrono de paiement sans réservation de stock, remise en vente auto, annulation client, radio live) et import centralisé des commandes payées.', "capabilities" = '["offer_sync","order_import","tracking_push","live_auctions","barcode_scanner","payment_timer","live_radio","webhook_sync"]'::jsonb WHERE "code" = 'tiktok_shop';
