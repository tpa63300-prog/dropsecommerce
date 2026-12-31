import path from 'path';
import fs from 'fs';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createPool } from './index.ts';

export interface ProductionMigrationResult {
  ok: boolean;
  skipped: boolean;
  appliedMigrations: number;
  statementsExecuted: number;
  tableCount: number;
  message: string;
  error: string | null;
}

let lastMigrationError: string | null = null;
let migrationPromise: Promise<ProductionMigrationResult> | null = null;

export function getLastMigrationError(): string | null {
  return lastMigrationError;
}

export function isProductionMigrationHost(): boolean {
  return (
    process.env.SKIP_DEMO_SEED === 'true' ||
    Boolean((process.env.POSTGRESQL_ADDON_URI || '').trim()) ||
    Boolean((process.env.DATABASE_URL || '').trim())
  );
}

export async function countPublicBaseTables(): Promise<number> {
  const pool = createPool();
  const res = await pool.query<{ c: number }>(
    `SELECT COUNT(*)::int AS c FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '__drizzle_migrations'`
  );
  return Number(res.rows?.[0]?.c || 0);
}

const IDEMPOTENT_SAFETY_STATEMENTS: string[] = [
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "tiktok_channel" text DEFAULT 'both' NOT NULL`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "tiktok_auction_meta" jsonb DEFAULT '{}'::jsonb NOT NULL`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "supplier_sku" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "supplier_ean13" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "supplier_mpn" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "supplier_sku" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "supplier_ean13" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "product_variants" ADD COLUMN IF NOT EXISTS "supplier_mpn" text DEFAULT '' NOT NULL`,
  `CREATE TABLE IF NOT EXISTS "tiktok_live_sessions" ("id" serial PRIMARY KEY NOT NULL, "title" text NOT NULL, "tiktok_live_id" text DEFAULT '' NOT NULL, "status" text DEFAULT 'active' NOT NULL, "started_at" timestamp DEFAULT now() NOT NULL, "ended_at" timestamp, "notes" text DEFAULT '' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS "tiktok_live_auctions" ("id" serial PRIMARY KEY NOT NULL, "lot_number" text NOT NULL, "session_id" integer, "product_id" integer, "variant_id" integer, "product_sku" text DEFAULT '' NOT NULL, "product_ean" text DEFAULT '' NOT NULL, "product_title" text NOT NULL, "product_image_url" text DEFAULT '' NOT NULL, "recommended_price_ttc" double precision DEFAULT 0 NOT NULL, "sale_type" text DEFAULT 'live_auction' NOT NULL, "status" text DEFAULT 'draft' NOT NULL, "starting_price_ttc" double precision DEFAULT 1 NOT NULL, "bid_step_eur" double precision DEFAULT 2 NOT NULL, "reserve_price_ttc" double precision DEFAULT 0 NOT NULL, "winning_price_ttc" double precision DEFAULT 0 NOT NULL, "quantity" integer DEFAULT 1 NOT NULL, "auction_duration_sec" integer DEFAULT 30 NOT NULL, "payment_timeout_sec" integer DEFAULT 300 NOT NULL, "started_at" timestamp, "ended_at" timestamp, "payment_deadline_at" timestamp, "paid_at" timestamp, "cancelled_at" timestamp, "cancel_reason" text DEFAULT '' NOT NULL, "buyer_tiktok_handle" text DEFAULT '' NOT NULL, "buyer_full_name" text DEFAULT '' NOT NULL, "buyer_email" text DEFAULT '' NOT NULL, "buyer_phone" text DEFAULT '' NOT NULL, "buyer_address" text DEFAULT '' NOT NULL, "buyer_postal_code" text DEFAULT '' NOT NULL, "buyer_city" text DEFAULT '' NOT NULL, "buyer_country" text DEFAULT 'FR' NOT NULL, "customer_id" integer, "order_id" integer, "order_number" text DEFAULT '' NOT NULL, "stock_reserved" boolean DEFAULT false NOT NULL, "stock_deducted" boolean DEFAULT false NOT NULL, "tiktok_auction_ref" text DEFAULT '' NOT NULL, "tiktok_order_ref" text DEFAULT '' NOT NULL, "payment_status" text DEFAULT 'pending' NOT NULL, "notes" text DEFAULT '' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_tiktok_auctions_status" ON "tiktok_live_auctions" USING btree ("status","created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_tiktok_auctions_product" ON "tiktok_live_auctions" USING btree ("product_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_tiktok_auctions_session" ON "tiktok_live_auctions" USING btree ("session_id")`,
  `UPDATE "modules" SET "version" = '2.0.0', "latest_version" = '2.0.0', "description" = 'Synchronisation catalogue TikTok Shop, cockpit complet Enchères en Live (scanner code-barres EAN/SKU, chrono de paiement sans réservation de stock, remise en vente auto, annulation client, radio live) et import centralisé des commandes payées.', "capabilities" = '["offer_sync","order_import","tracking_push","live_auctions","barcode_scanner","payment_timer","live_radio","webhook_sync"]'::jsonb WHERE "code" = 'tiktok_shop'`,
  `CREATE TABLE IF NOT EXISTS "supplier_restock_orders" ("id" serial PRIMARY KEY NOT NULL, "order_number" text NOT NULL UNIQUE, "supplier_id" integer REFERENCES "suppliers"("id") ON DELETE SET NULL, "supplier_name" text NOT NULL, "supplier_code" text DEFAULT '' NOT NULL, "supplier_order_ref" text DEFAULT '' NOT NULL, "status" text DEFAULT 'brouillon' NOT NULL, "price_mode" text DEFAULT 'ht' NOT NULL, "vat_rate" double precision DEFAULT 20 NOT NULL, "shipping_cost_ht" double precision DEFAULT 0 NOT NULL, "shipping_cost_ttc" double precision DEFAULT 0 NOT NULL, "shipping_vat_rate" double precision DEFAULT 20 NOT NULL, "other_fees_ht" double precision DEFAULT 0 NOT NULL, "other_fees_ttc" double precision DEFAULT 0 NOT NULL, "other_fees_label" text DEFAULT 'Frais divers' NOT NULL, "currency" text DEFAULT 'EUR' NOT NULL, "items_total_ht" double precision DEFAULT 0 NOT NULL, "items_total_ttc" double precision DEFAULT 0 NOT NULL, "tax_total" double precision DEFAULT 0 NOT NULL, "total_ht" double precision DEFAULT 0 NOT NULL, "total_ttc" double precision DEFAULT 0 NOT NULL, "ordered_at" timestamp, "preparing_at" timestamp, "shipped_at" timestamp, "expected_delivery_at" timestamp, "received_at" timestamp, "status_history" jsonb DEFAULT '[]'::jsonb NOT NULL, "carrier_name" text DEFAULT '' NOT NULL, "tracking_number" text DEFAULT '' NOT NULL, "tracking_url" text DEFAULT '' NOT NULL, "stock_applied" boolean DEFAULT false NOT NULL, "stock_applied_at" timestamp, "stock_applied_by" text DEFAULT '' NOT NULL, "reception_status" text DEFAULT 'en_attente' NOT NULL, "reception_validated_at" timestamp, "reception_validated_by" text DEFAULT '' NOT NULL, "reception_notes" text DEFAULT '' NOT NULL, "notes" text DEFAULT '' NOT NULL, "created_by" text DEFAULT 'Admin' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_orders_status" ON "supplier_restock_orders" USING btree ("status","created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_orders_supplier" ON "supplier_restock_orders" USING btree ("supplier_id")`,
  `CREATE TABLE IF NOT EXISTS "supplier_restock_order_items" ("id" serial PRIMARY KEY NOT NULL, "restock_order_id" integer NOT NULL REFERENCES "supplier_restock_orders"("id") ON DELETE CASCADE, "product_id" integer REFERENCES "products"("id") ON DELETE SET NULL, "variant_id" integer REFERENCES "product_variants"("id") ON DELETE SET NULL, "product_name" text NOT NULL, "variant_label" text DEFAULT '' NOT NULL, "image_url" text DEFAULT '' NOT NULL, "our_sku" text DEFAULT '' NOT NULL, "supplier_sku" text DEFAULT '' NOT NULL, "manufacturer_code" text DEFAULT '' NOT NULL, "ean13" text DEFAULT '' NOT NULL, "quantity_ordered" integer DEFAULT 1 NOT NULL, "quantity_received" integer DEFAULT 0 NOT NULL, "quantity_applied_to_stock" integer DEFAULT 0 NOT NULL, "vat_rate" double precision DEFAULT 20 NOT NULL, "unit_price_ht" double precision DEFAULT 0 NOT NULL, "unit_price_ttc" double precision DEFAULT 0 NOT NULL, "line_total_ht" double precision DEFAULT 0 NOT NULL, "line_total_ttc" double precision DEFAULT 0 NOT NULL, "has_issue" boolean DEFAULT false NOT NULL, "issue_type" text DEFAULT '' NOT NULL, "issue_quantity" integer DEFAULT 0 NOT NULL, "issue_note" text DEFAULT '' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_items_order" ON "supplier_restock_order_items" USING btree ("restock_order_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_items_product" ON "supplier_restock_order_items" USING btree ("product_id","variant_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_items_ean" ON "supplier_restock_order_items" USING btree ("ean13")`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_items_sku" ON "supplier_restock_order_items" USING btree ("our_sku")`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "category_ids" jsonb DEFAULT '[]'::jsonb NOT NULL`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "default_category_id" integer`,
  `CREATE INDEX IF NOT EXISTS "idx_products_default_category_id" ON "products" USING btree ("default_category_id")`,
  `ALTER TABLE "company_settings" ADD COLUMN IF NOT EXISTS "product_required_fields_config" jsonb DEFAULT '{"enforceOnCreate":true,"enforceOnImport":true,"enforceOnUpdate":false,"allowZeroPurchasePrice":false,"allowZeroSalePrice":false,"fields":{"name":true,"shortDescription":true,"description":false,"metaTitle":false,"metaDescription":false,"slug":false,"sku":true,"ean13":true,"manufacturerCode":false,"weightKg":true,"dimensionsCm":false,"warrantyId":false,"conditionId":false,"categoryId":true,"subCategoryId":true,"defaultCategoryId":true,"brandId":false,"purchasePriceHt":true,"salePrice":true,"taxRuleId":true,"marginRuleId":false,"supplierShippingCostHt":false,"selectedCarrierIds":true,"shippingRuleId":false,"supplierOrInternalStock":true,"defaultSupplierId":false,"internalStockPositive":false,"depotLocation":false,"virtualStockPositive":false,"images":false,"videos":false,"variants":false,"features":false,"standards":false}}'::jsonb NOT NULL`,
  `ALTER TABLE "accounting_documents" ADD COLUMN IF NOT EXISTS "restock_order_id" integer`,
  `ALTER TABLE "accounting_documents" ADD COLUMN IF NOT EXISTS "restock_order_number" text DEFAULT '' NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "idx_acc_docs_restock" ON "accounting_documents" USING btree ("restock_order_id")`,
  `CREATE TABLE IF NOT EXISTS "supplier_restock_documents" ("id" serial PRIMARY KEY NOT NULL, "restock_order_id" integer NOT NULL REFERENCES "supplier_restock_orders"("id") ON DELETE CASCADE, "doc_type" text DEFAULT 'facture_fournisseur' NOT NULL, "title" text NOT NULL, "file_name" text NOT NULL, "original_file_name" text DEFAULT '' NOT NULL, "mime_type" text DEFAULT 'application/pdf' NOT NULL, "file_data_url" text NOT NULL, "file_size_bytes" integer DEFAULT 0 NOT NULL, "converted_from_original" boolean DEFAULT false NOT NULL, "document_ref" text DEFAULT '' NOT NULL, "document_date" text DEFAULT '' NOT NULL, "amount_ht" double precision DEFAULT 0 NOT NULL, "vat_rate" double precision DEFAULT 20 NOT NULL, "amount_vat" double precision DEFAULT 0 NOT NULL, "amount_ttc" double precision DEFAULT 0 NOT NULL, "notes" text DEFAULT '' NOT NULL, "send_to_accounting" boolean DEFAULT true NOT NULL, "accounting_document_id" integer REFERENCES "accounting_documents"("id") ON DELETE SET NULL, "uploaded_by" text DEFAULT 'Admin' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_docs_order" ON "supplier_restock_documents" USING btree ("restock_order_id","created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_docs_type" ON "supplier_restock_documents" USING btree ("doc_type")`,
  `CREATE INDEX IF NOT EXISTS "idx_restock_docs_acc" ON "supplier_restock_documents" USING btree ("accounting_document_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_orders_created_at" ON "orders" USING btree ("created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_orders_status_id" ON "orders" USING btree ("status_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_orders_customer_id" ON "orders" USING btree ("customer_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_order_items_order_id" ON "order_items" USING btree ("order_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_order_history_order_id" ON "order_history" USING btree ("order_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_employee_logs_created_at" ON "employee_logs" USING btree ("created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_acc_entries_date_journal" ON "accounting_entries" USING btree ("entry_date","journal_code")`,
  `ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "two_factor_mode" text DEFAULT 'inherit' NOT NULL`,
  `ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "totp_enabled" boolean DEFAULT false NOT NULL`,
  `ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "totp_secret_enc" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "totp_recovery_hashes" jsonb DEFAULT '[]'::jsonb NOT NULL`,
  `ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "allowed_ips" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "allowed_hours" jsonb DEFAULT '{"enabled":false,"start":"07:00","end":"21:00","weekdaysOnly":false}'::jsonb NOT NULL`,
  `CREATE TABLE IF NOT EXISTS "employee_sessions" ("id" serial PRIMARY KEY NOT NULL, "jti" text NOT NULL UNIQUE, "employee_id" integer REFERENCES "employees"("id") ON DELETE CASCADE, "employee_email" text NOT NULL, "employee_name" text DEFAULT '' NOT NULL, "role_name" text DEFAULT '' NOT NULL, "auth_mode" text DEFAULT 'native_admin' NOT NULL, "ip_address" text DEFAULT '' NOT NULL, "user_agent" text DEFAULT '' NOT NULL, "device_label" text DEFAULT '' NOT NULL, "two_factor_verified" boolean DEFAULT false NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "last_seen_at" timestamp DEFAULT now() NOT NULL, "expires_at" timestamp NOT NULL, "revoked_at" timestamp, "revoked_by" text DEFAULT '' NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_emp_sessions_emp" ON "employee_sessions" USING btree ("employee_id","revoked_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_emp_sessions_expires" ON "employee_sessions" USING btree ("expires_at")`,
  `CREATE TABLE IF NOT EXISTS "picking_waves" ("id" serial PRIMARY KEY NOT NULL, "wave_number" text NOT NULL UNIQUE, "status" text DEFAULT 'en_cours' NOT NULL, "assigned_picker" text DEFAULT 'Magasinier' NOT NULL, "cart_name" text DEFAULT 'Chariot #1' NOT NULL, "total_orders" integer DEFAULT 0 NOT NULL, "total_units" integer DEFAULT 0 NOT NULL, "picked_units" integer DEFAULT 0 NOT NULL, "order_ids" jsonb DEFAULT '[]'::jsonb NOT NULL, "cart_slots" jsonb DEFAULT '[]'::jsonb NOT NULL, "pick_lines" jsonb DEFAULT '[]'::jsonb NOT NULL, "notes" text DEFAULT '' NOT NULL, "started_at" timestamp DEFAULT now() NOT NULL, "completed_at" timestamp, "created_by" text DEFAULT 'Admin' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_picking_waves_status" ON "picking_waves" USING btree ("status","created_at")`,
  `CREATE TABLE IF NOT EXISTS "accounting_ledger_items" ("id" serial PRIMARY KEY NOT NULL, "party_type" text DEFAULT 'fournisseur_401' NOT NULL, "party_name" text NOT NULL, "auxiliary_account" text DEFAULT '' NOT NULL, "iban" text DEFAULT '' NOT NULL, "bic" text DEFAULT '' NOT NULL, "piece_ref" text NOT NULL, "issue_date" text NOT NULL, "due_date" text NOT NULL, "amount_total" double precision DEFAULT 0 NOT NULL, "amount_paid" double precision DEFAULT 0 NOT NULL, "status" text DEFAULT 'a_ech' NOT NULL, "lettrage_code" text DEFAULT '' NOT NULL, "reminder_count" integer DEFAULT 0 NOT NULL, "last_reminder_at" timestamp, "sepa_batch_id" text DEFAULT '' NOT NULL, "order_id" integer REFERENCES "orders"("id") ON DELETE SET NULL, "restock_order_id" integer REFERENCES "supplier_restock_orders"("id") ON DELETE SET NULL, "accounting_entry_id" integer REFERENCES "accounting_entries"("id") ON DELETE SET NULL, "notes" text DEFAULT '' NOT NULL, "created_by" text DEFAULT 'Comptable' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_acc_ledger_party_due" ON "accounting_ledger_items" USING btree ("party_type","due_date")`,
  `CREATE INDEX IF NOT EXISTS "idx_acc_ledger_status" ON "accounting_ledger_items" USING btree ("status")`,
  `CREATE TABLE IF NOT EXISTS "accounting_expense_reports" ("id" serial PRIMARY KEY NOT NULL, "report_number" text NOT NULL UNIQUE, "employee_id" integer REFERENCES "employees"("id") ON DELETE SET NULL, "employee_name" text NOT NULL, "expense_date" text NOT NULL, "category" text DEFAULT 'repas' NOT NULL, "merchant" text DEFAULT '' NOT NULL, "description" text NOT NULL, "km_distance" double precision DEFAULT 0 NOT NULL, "vehicle_fiscal_hp" integer DEFAULT 5 NOT NULL, "km_rate_applied" double precision DEFAULT 0 NOT NULL, "amount_ht" double precision DEFAULT 0 NOT NULL, "vat_rate" double precision DEFAULT 20 NOT NULL, "amount_vat" double precision DEFAULT 0 NOT NULL, "amount_ttc" double precision DEFAULT 0 NOT NULL, "receipt_file_name" text DEFAULT '' NOT NULL, "receipt_data_url" text DEFAULT '' NOT NULL, "account_number" text DEFAULT '625600' NOT NULL, "status" text DEFAULT 'soumise' NOT NULL, "reviewed_by" text DEFAULT '' NOT NULL, "accounting_piece_ref" text DEFAULT '' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_acc_expense_date" ON "accounting_expense_reports" USING btree ("expense_date")`,
  `CREATE INDEX IF NOT EXISTS "idx_acc_expense_status" ON "accounting_expense_reports" USING btree ("status")`,
  `CREATE TABLE IF NOT EXISTS "accounting_fixed_assets" ("id" serial PRIMARY KEY NOT NULL, "asset_code" text NOT NULL UNIQUE, "name" text NOT NULL, "category" text DEFAULT '2183_materiel_info' NOT NULL, "account_asset" text DEFAULT '218300' NOT NULL, "account_amort" text DEFAULT '281830' NOT NULL, "account_dotation" text DEFAULT '681120' NOT NULL, "acquisition_date" text NOT NULL, "commissioning_date" text NOT NULL, "supplier_name" text DEFAULT '' NOT NULL, "acquisition_cost_ht" double precision DEFAULT 0 NOT NULL, "residual_value_ht" double precision DEFAULT 0 NOT NULL, "duration_years" integer DEFAULT 3 NOT NULL, "depreciation_mode" text DEFAULT 'lineaire' NOT NULL, "status" text DEFAULT 'en_service' NOT NULL, "last_booked_year" integer DEFAULT 0 NOT NULL, "notes" text DEFAULT '' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_acc_fixed_assets_status" ON "accounting_fixed_assets" USING btree ("status")`,
  `CREATE TABLE IF NOT EXISTS "visitor_sessions" ("id" serial PRIMARY KEY NOT NULL, "session_key" text NOT NULL UNIQUE, "visitor_type" text DEFAULT 'human' NOT NULL, "bot_name" text DEFAULT '' NOT NULL, "bot_category" text DEFAULT '' NOT NULL, "customer_id" integer REFERENCES "customers"("id") ON DELETE SET NULL, "customer_name" text DEFAULT '' NOT NULL, "customer_email" text DEFAULT '' NOT NULL, "ip_address" text DEFAULT '' NOT NULL, "country_code" text DEFAULT '' NOT NULL, "country_name" text DEFAULT '' NOT NULL, "region" text DEFAULT '' NOT NULL, "city" text DEFAULT '' NOT NULL, "latitude" double precision, "longitude" double precision, "isp" text DEFAULT '' NOT NULL, "user_agent" text DEFAULT '' NOT NULL, "device_type" text DEFAULT 'desktop' NOT NULL, "browser" text DEFAULT '' NOT NULL, "os" text DEFAULT '' NOT NULL, "language_iso" text DEFAULT 'fr' NOT NULL, "source" text DEFAULT 'direct' NOT NULL, "referrer" text DEFAULT '' NOT NULL, "landing_url" text DEFAULT '' NOT NULL, "utm_source" text DEFAULT '' NOT NULL, "utm_medium" text DEFAULT '' NOT NULL, "utm_campaign" text DEFAULT '' NOT NULL, "entry_path" text DEFAULT '/' NOT NULL, "current_path" text DEFAULT '/' NOT NULL, "current_page_title" text DEFAULT '' NOT NULL, "current_page_type" text DEFAULT 'home' NOT NULL, "current_product_id" integer, "behavior_stage" text DEFAULT 'browsing' NOT NULL, "behavior_label" text DEFAULT '' NOT NULL, "page_views_count" integer DEFAULT 1 NOT NULL, "cart_items_count" integer DEFAULT 0 NOT NULL, "cart_total_ttc" double precision DEFAULT 0 NOT NULL, "cart_items_json" jsonb DEFAULT '[]'::jsonb NOT NULL, "exit_path" text DEFAULT '' NOT NULL, "exited_at" timestamp, "first_seen_at" timestamp DEFAULT now() NOT NULL, "last_seen_at" timestamp DEFAULT now() NOT NULL)`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "landing_url" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "utm_source" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "utm_medium" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "utm_campaign" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "behavior_stage" text DEFAULT 'browsing' NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "behavior_label" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "cart_items_json" jsonb DEFAULT '[]'::jsonb NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "exit_path" text DEFAULT '' NOT NULL`,
  `ALTER TABLE "visitor_sessions" ADD COLUMN IF NOT EXISTS "exited_at" timestamp`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_last_seen" ON "visitor_sessions" USING btree ("last_seen_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_type" ON "visitor_sessions" USING btree ("visitor_type")`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_customer" ON "visitor_sessions" USING btree ("customer_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_sessions_ip" ON "visitor_sessions" USING btree ("ip_address")`,
  `CREATE TABLE IF NOT EXISTS "visitor_activity_logs" ("id" serial PRIMARY KEY NOT NULL, "session_id" integer REFERENCES "visitor_sessions"("id") ON DELETE CASCADE, "session_key" text NOT NULL, "visitor_type" text DEFAULT 'human' NOT NULL, "bot_name" text DEFAULT '' NOT NULL, "customer_id" integer, "customer_email" text DEFAULT '' NOT NULL, "ip_address" text DEFAULT '' NOT NULL, "location_label" text DEFAULT '' NOT NULL, "country_code" text DEFAULT '' NOT NULL, "page_type" text DEFAULT 'home' NOT NULL, "path" text DEFAULT '/' NOT NULL, "page_title" text DEFAULT '' NOT NULL, "product_id" integer, "category_id" integer, "referrer" text DEFAULT '' NOT NULL, "user_agent" text DEFAULT '' NOT NULL, "device_type" text DEFAULT 'desktop' NOT NULL, "duration_sec" integer DEFAULT 0 NOT NULL, "event_type" text DEFAULT 'pageview' NOT NULL, "details" text DEFAULT '' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL)`,
  `ALTER TABLE "visitor_activity_logs" ADD COLUMN IF NOT EXISTS "details" text DEFAULT '' NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_created" ON "visitor_activity_logs" USING btree ("created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_session" ON "visitor_activity_logs" USING btree ("session_key")`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_type" ON "visitor_activity_logs" USING btree ("visitor_type")`,
  `CREATE INDEX IF NOT EXISTS "idx_visitor_logs_customer" ON "visitor_activity_logs" USING btree ("customer_id")`,
  `CREATE TABLE IF NOT EXISTS "shipping_packages" ("id" serial PRIMARY KEY NOT NULL, "code" text NOT NULL UNIQUE, "name" text NOT NULL, "package_type" text DEFAULT 'box' NOT NULL, "carrier_hint" text DEFAULT 'any' NOT NULL, "max_length_cm" double precision DEFAULT 24 NOT NULL, "max_width_cm" double precision DEFAULT 16 NOT NULL, "max_height_cm" double precision DEFAULT 3 NOT NULL, "tare_weight_grams" integer DEFAULT 25 NOT NULL, "max_weight_kg" double precision DEFAULT 2 NOT NULL, "packaging_cost_ht" double precision DEFAULT 0.35 NOT NULL, "is_lettre_suivie_compatible" boolean DEFAULT false NOT NULL, "is_default" boolean DEFAULT false NOT NULL, "is_active" boolean DEFAULT true NOT NULL, "sort_order" integer DEFAULT 10 NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_shipping_packages_active_sort" ON "shipping_packages" USING btree ("is_active","sort_order")`,
  `CREATE TABLE IF NOT EXISTS "shipping_labels" ("id" serial PRIMARY KEY NOT NULL, "label_number" text NOT NULL UNIQUE, "order_id" integer NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE, "order_reference" text NOT NULL, "wave_id" integer REFERENCES "picking_waves"("id") ON DELETE SET NULL, "provider" text DEFAULT 'native_sandbox' NOT NULL, "service_code" text DEFAULT 'colissimo_domicile' NOT NULL, "service_name" text DEFAULT 'Colissimo Domicile' NOT NULL, "carrier_id" integer REFERENCES "carriers"("id") ON DELETE SET NULL, "carrier_name" text DEFAULT 'Colissimo' NOT NULL, "tracking_number" text DEFAULT '' NOT NULL, "tracking_url" text DEFAULT '' NOT NULL, "package_id" integer REFERENCES "shipping_packages"("id") ON DELETE SET NULL, "package_name" text DEFAULT '' NOT NULL, "weight_kg" double precision DEFAULT 0.5 NOT NULL, "length_cm" double precision DEFAULT 20 NOT NULL, "width_cm" double precision DEFAULT 15 NOT NULL, "height_cm" double precision DEFAULT 10 NOT NULL, "parcels_count" integer DEFAULT 1 NOT NULL, "insurance_eur" double precision DEFAULT 0 NOT NULL, "signature_required" boolean DEFAULT false NOT NULL, "is_return_label" boolean DEFAULT false NOT NULL, "client_shipping_paid_ht" double precision DEFAULT 0 NOT NULL, "client_shipping_paid_ttc" double precision DEFAULT 0 NOT NULL, "carrier_cost_ht" double precision DEFAULT 0 NOT NULL, "packaging_cost_ht" double precision DEFAULT 0 NOT NULL, "handling_margin_ht" double precision DEFAULT 0 NOT NULL, "currency" text DEFAULT 'EUR' NOT NULL, "status" text DEFAULT 'generated' NOT NULL, "recipient_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL, "pickup_point_id" text DEFAULT '' NOT NULL, "pickup_point_name" text DEFAULT '' NOT NULL, "customs_data" jsonb DEFAULT '{}'::jsonb NOT NULL, "label_format" text DEFAULT '10x15' NOT NULL, "external_shipment_id" text DEFAULT '' NOT NULL, "external_label_url" text DEFAULT '' NOT NULL, "manifest_batch_ref" text DEFAULT '' NOT NULL, "live_tracking_status" text DEFAULT '' NOT NULL, "live_tracking_checked_at" timestamp, "notes" text DEFAULT '' NOT NULL, "printed_at" timestamp, "cancelled_at" timestamp, "created_by" text DEFAULT 'Magasinier' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_shipping_labels_order" ON "shipping_labels" USING btree ("order_id","created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_shipping_labels_status" ON "shipping_labels" USING btree ("status","created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_shipping_labels_tracking" ON "shipping_labels" USING btree ("tracking_number")`,
  `CREATE INDEX IF NOT EXISTS "idx_shipping_labels_provider" ON "shipping_labels" USING btree ("provider","service_code")`,
  `CREATE TABLE IF NOT EXISTS "consumable_suppliers" ("id" serial PRIMARY KEY NOT NULL, "code" text NOT NULL UNIQUE, "name" text NOT NULL, "website_url" text DEFAULT '' NOT NULL, "contact_email" text DEFAULT '' NOT NULL, "contact_phone" text DEFAULT '' NOT NULL, "account_number_ebp" text DEFAULT '401000' NOT NULL, "auxiliary_account" text DEFAULT '' NOT NULL, "notes" text DEFAULT '' NOT NULL, "is_default" boolean DEFAULT false NOT NULL, "is_active" boolean DEFAULT true NOT NULL, "sort_order" integer DEFAULT 10 NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_conso_suppliers_active" ON "consumable_suppliers" USING btree ("is_active","sort_order")`,
  `CREATE TABLE IF NOT EXISTS "consumables" ("id" serial PRIMARY KEY NOT NULL, "sku" text NOT NULL UNIQUE, "name" text NOT NULL, "category" text DEFAULT 'box' NOT NULL, "supplier_id" integer REFERENCES "consumable_suppliers"("id") ON DELETE SET NULL, "supplier_product_ref" text DEFAULT '' NOT NULL, "supplier_product_url" text DEFAULT '' NOT NULL, "photo_url" text DEFAULT '' NOT NULL, "purchase_price_ht" double precision DEFAULT 0 NOT NULL, "vat_rate" double precision DEFAULT 20 NOT NULL, "purchase_price_ttc" double precision DEFAULT 0 NOT NULL, "unit_label" text DEFAULT 'pièce' NOT NULL, "pack_quantity" integer DEFAULT 1 NOT NULL, "stock_current" integer DEFAULT 0 NOT NULL, "stock_incoming" integer DEFAULT 0 NOT NULL, "alert_threshold" integer DEFAULT 10 NOT NULL, "max_length_cm" double precision DEFAULT 25 NOT NULL, "max_width_cm" double precision DEFAULT 18 NOT NULL, "max_height_cm" double precision DEFAULT 10 NOT NULL, "tare_weight_grams" integer DEFAULT 50 NOT NULL, "max_weight_kg" double precision DEFAULT 5 NOT NULL, "is_lettre_suivie_compatible" boolean DEFAULT false NOT NULL, "use_in_shipping_hub" boolean DEFAULT false NOT NULL, "accounting_account" text DEFAULT '602600' NOT NULL, "notes" text DEFAULT '' NOT NULL, "is_active" boolean DEFAULT true NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_consumables_cat_active" ON "consumables" USING btree ("category","is_active")`,
  `CREATE INDEX IF NOT EXISTS "idx_consumables_supplier" ON "consumables" USING btree ("supplier_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_consumables_shipping" ON "consumables" USING btree ("use_in_shipping_hub","is_active")`,
  `CREATE TABLE IF NOT EXISTS "consumable_orders" ("id" serial PRIMARY KEY NOT NULL, "order_number" text NOT NULL UNIQUE, "supplier_id" integer REFERENCES "consumable_suppliers"("id") ON DELETE SET NULL, "supplier_name" text NOT NULL, "status" text DEFAULT 'a_commander' NOT NULL, "supplier_order_ref" text DEFAULT '' NOT NULL, "carrier_name" text DEFAULT '' NOT NULL, "tracking_number" text DEFAULT '' NOT NULL, "tracking_url" text DEFAULT '' NOT NULL, "shipping_cost_ht" double precision DEFAULT 0 NOT NULL, "vat_rate" double precision DEFAULT 20 NOT NULL, "total_ht" double precision DEFAULT 0 NOT NULL, "tax_total" double precision DEFAULT 0 NOT NULL, "total_ttc" double precision DEFAULT 0 NOT NULL, "ebp_synced" boolean DEFAULT false NOT NULL, "ebp_piece_ref" text DEFAULT '' NOT NULL, "ebp_accounting_doc_id" integer REFERENCES "accounting_documents"("id") ON DELETE SET NULL, "expected_date" text DEFAULT '' NOT NULL, "received_at" timestamp, "notes" text DEFAULT '' NOT NULL, "created_by" text DEFAULT 'Admin' NOT NULL, "created_at" timestamp DEFAULT now() NOT NULL, "updated_at" timestamp DEFAULT now() NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_conso_orders_status" ON "consumable_orders" USING btree ("status","created_at")`,
  `CREATE INDEX IF NOT EXISTS "idx_conso_orders_supplier" ON "consumable_orders" USING btree ("supplier_id")`,
  `CREATE TABLE IF NOT EXISTS "consumable_order_items" ("id" serial PRIMARY KEY NOT NULL, "consumable_order_id" integer NOT NULL REFERENCES "consumable_orders"("id") ON DELETE CASCADE, "consumable_id" integer REFERENCES "consumables"("id") ON DELETE SET NULL, "sku" text DEFAULT '' NOT NULL, "name" text NOT NULL, "supplier_product_ref" text DEFAULT '' NOT NULL, "supplier_product_url" text DEFAULT '' NOT NULL, "qty_ordered" integer DEFAULT 1 NOT NULL, "qty_received" integer DEFAULT 0 NOT NULL, "unit_price_ht" double precision DEFAULT 0 NOT NULL, "vat_rate" double precision DEFAULT 20 NOT NULL, "unit_price_ttc" double precision DEFAULT 0 NOT NULL, "line_total_ht" double precision DEFAULT 0 NOT NULL, "line_total_ttc" double precision DEFAULT 0 NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS "idx_conso_order_items_order" ON "consumable_order_items" USING btree ("consumable_order_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_conso_order_items_conso" ON "consumable_order_items" USING btree ("consumable_id")`,
  `ALTER TABLE "shipping_packages" ADD COLUMN IF NOT EXISTS "consumable_id" integer`,
];

async function applySafetyStatements(client: { query: (sql: string, params?: any[]) => Promise<any> }) {
  for (const stmt of IDEMPOTENT_SAFETY_STATEMENTS) {
    try {
      const addColMatch = stmt.match(/^ALTER TABLE "([^"]+)" ADD COLUMN IF NOT EXISTS "([^"]+)"/i);
      if (addColMatch) {
        const exists = await client.query(
          `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2 LIMIT 1`,
          [addColMatch[1], addColMatch[2]]
        );
        if (exists.rows?.length > 0) continue;
      }
      const createTblMatch = stmt.match(/^CREATE TABLE IF NOT EXISTS "([^"]+)"/i);
      if (createTblMatch) {
        const exists = await client.query(
          `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1 LIMIT 1`,
          [createTblMatch[1]]
        );
        if (exists.rows?.length > 0) continue;
      }
      const createIdxMatch = stmt.match(/^CREATE INDEX IF NOT EXISTS "([^"]+)"/i);
      if (createIdxMatch) {
        const exists = await client.query(
          `SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = $1 LIMIT 1`,
          [createIdxMatch[1]]
        );
        if (exists.rows?.length > 0) continue;
      }
      if (stmt.startsWith('UPDATE "modules"')) {
        const modCheck = await client.query(
          `SELECT "version" FROM "modules" WHERE "code" = 'tiktok_shop' LIMIT 1`
        ).catch(() => ({ rows: [] }));
        if (!modCheck.rows?.length || modCheck.rows[0].version === '2.0.0') continue;
      }
      await client.query(stmt);
    } catch (safeErr: any) {
      console.warn('[DB safety patch]', safeErr?.code || safeErr?.message);
    }
  }
}

async function runMigrationsInternal(): Promise<ProductionMigrationResult> {
  if (!isProductionMigrationHost()) {
    // Exécuter quand même les correctifs idempotents (ADD COLUMN IF NOT EXISTS) sur l'environnement Cloud SQL géré
    try {
      const pool = createPool();
      const client = await pool.connect();
      try {
        await applySafetyStatements(client);
      } finally {
        client.release();
      }
    } catch (err: any) {
      console.warn('[DB managed safety patch]', err?.code || err?.message);
    }
    const tableCount = await countPublicBaseTables();
    return {
      ok: true,
      skipped: true,
      appliedMigrations: 0,
      statementsExecuted: 0,
      tableCount,
      message: 'Environnement Cloud SQL géré détecté : correctifs de schéma et index vérifiés.',
      error: null,
    };
  }

  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
  if (!fs.existsSync(path.join(migrationsFolder, 'meta', '_journal.json'))) {
    // Même sans dossier drizzle/, garantir les colonnes/tables/index critiques via applySafetyStatements
    try {
      const pool = createPool();
      const client = await pool.connect();
      try {
        await applySafetyStatements(client);
      } finally {
        client.release();
      }
    } catch (err: any) {
      console.warn('[DB safety fallback without drizzle/]', err?.code || err?.message);
    }
    const msg = `Dossier de migrations SQL introuvable (${migrationsFolder}) — correctifs idempotents appliqués.`;
    lastMigrationError = null;
    const tableCount = await countPublicBaseTables().catch(() => 0);
    return {
      ok: true,
      skipped: true,
      appliedMigrations: 0,
      statementsExecuted: 0,
      tableCount,
      message: msg,
      error: null,
    };
  }

  const migrations = readMigrationFiles({ migrationsFolder });
  const pool = createPool();
  const client = await pool.connect();

  let appliedMigrations = 0;
  let statementsExecuted = 0;

  try {
    await client.query(`SET statement_timeout = '60000'`);

    // Table de suivi directement dans le schéma "public" (aucun CREATE SCHEMA requis sur PostgreSQL 15+/18)
    await client.query(`
      CREATE TABLE IF NOT EXISTS "public"."__drizzle_migrations" (
        "id" serial PRIMARY KEY,
        "hash" text NOT NULL,
        "created_at" bigint
      )
    `);

    const appliedRes = await client.query<{ hash: string }>(
      `SELECT "hash" FROM "public"."__drizzle_migrations"`
    );
    const appliedHashes = new Set(appliedRes.rows.map((r) => r.hash));

    for (const migration of migrations) {
      if (appliedHashes.has(migration.hash)) {
        continue;
      }

      await client.query('BEGIN');
      try {
        for (let i = 0; i < migration.sql.length; i++) {
          const stmt = migration.sql[i]?.trim();
          if (!stmt) continue;

          const sp = `sp_mig_${i}`;
          await client.query(`SAVEPOINT ${sp}`);
          try {
            await client.query(stmt);
            await client.query(`RELEASE SAVEPOINT ${sp}`);
            statementsExecuted += 1;
          } catch (stmtErr: any) {
            const pgCode = String(stmtErr?.code || '');
            // 42P07 = duplicate_table, 42710 = duplicate_object (constraint/index), 42701 = duplicate_column
            if (pgCode === '42P07' || pgCode === '42710' || pgCode === '42701') {
              await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
              await client.query(`RELEASE SAVEPOINT ${sp}`);
              continue;
            }
            await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
            throw stmtErr;
          }
        }

        await client.query(
          `INSERT INTO "public"."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)`,
          [migration.hash, migration.folderMillis]
        );
        await client.query('COMMIT');
        appliedMigrations += 1;
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      }
    }

    // Correctif idempotent de sécurité : garantit toutes les colonnes/tables récentes (dont supplier_sku/supplier_ean13/supplier_mpn)
    await applySafetyStatements(client);

    const tableCount = await countPublicBaseTables();
    lastMigrationError = null;
    return {
      ok: true,
      skipped: false,
      appliedMigrations,
      statementsExecuted,
      tableCount,
      message:
        appliedMigrations > 0
          ? `Schéma PostgreSQL initialisé avec succès (${tableCount} tables prêtes, ${statementsExecuted} instructions exécutées).`
          : `Schéma PostgreSQL déjà à jour (${tableCount} tables détectées).`,
      error: null,
    };
  } catch (err: any) {
    const errMsg = err?.message || 'Erreur inconnue lors de la création des tables PostgreSQL.';
    lastMigrationError = errMsg;
    const tableCount = await countPublicBaseTables().catch(() => 0);
    return {
      ok: false,
      skipped: false,
      appliedMigrations,
      statementsExecuted,
      tableCount,
      message: errMsg,
      error: errMsg,
    };
  } finally {
    client.release();
  }
}

export async function runProductionMigrations(): Promise<ProductionMigrationResult> {
  if (!migrationPromise) {
    migrationPromise = runMigrationsInternal().finally(() => {
      migrationPromise = null;
    });
  }
  return migrationPromise;
}
