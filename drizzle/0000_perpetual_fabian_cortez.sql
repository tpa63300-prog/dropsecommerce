CREATE TABLE "accounting_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"account_number" text NOT NULL,
	"label" text NOT NULL,
	"account_class" integer DEFAULT 7 NOT NULL,
	"account_type" text DEFAULT 'general' NOT NULL,
	"vat_rate" double precision,
	"ebp_code" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "accounting_accounts_account_number_unique" UNIQUE("account_number")
);
--> statement-breakpoint
CREATE TABLE "accounting_bank_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"statement_id" integer NOT NULL,
	"tx_date" text NOT NULL,
	"value_date" text DEFAULT '' NOT NULL,
	"label" text NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"amount" double precision DEFAULT 0 NOT NULL,
	"matched_entry_id" integer,
	"is_pointed" boolean DEFAULT false NOT NULL,
	"pointed_by" text DEFAULT '' NOT NULL,
	"pointed_at" timestamp,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_bank_statements" (
	"id" serial PRIMARY KEY NOT NULL,
	"bank_name" text NOT NULL,
	"iban" text DEFAULT '' NOT NULL,
	"period_label" text NOT NULL,
	"file_name" text DEFAULT '' NOT NULL,
	"file_data_url" text DEFAULT '' NOT NULL,
	"opening_balance" double precision DEFAULT 0 NOT NULL,
	"closing_balance" double precision DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'en_cours' NOT NULL,
	"imported_by" text DEFAULT 'Comptable' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"doc_category" text DEFAULT 'facture_achat' NOT NULL,
	"title" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text DEFAULT 'application/pdf' NOT NULL,
	"file_data_url" text NOT NULL,
	"supplier_or_party" text DEFAULT '' NOT NULL,
	"document_ref" text DEFAULT '' NOT NULL,
	"document_date" text DEFAULT '' NOT NULL,
	"amount_ht" double precision DEFAULT 0 NOT NULL,
	"vat_rate" double precision DEFAULT 20 NOT NULL,
	"amount_vat" double precision DEFAULT 0 NOT NULL,
	"amount_ttc" double precision DEFAULT 0 NOT NULL,
	"suggested_account" text DEFAULT '607000' NOT NULL,
	"suggested_journal" text DEFAULT 'AC' NOT NULL,
	"ai_scanned" boolean DEFAULT false NOT NULL,
	"ai_confidence" integer DEFAULT 0 NOT NULL,
	"extracted_notes" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'a_valider' NOT NULL,
	"is_pointed" boolean DEFAULT false NOT NULL,
	"pointed_by" text DEFAULT '' NOT NULL,
	"pointed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"entry_number" text DEFAULT '' NOT NULL,
	"journal_code" text DEFAULT 'VE' NOT NULL,
	"entry_date" text NOT NULL,
	"account_number" text NOT NULL,
	"account_label" text DEFAULT '' NOT NULL,
	"auxiliary_account" text DEFAULT '' NOT NULL,
	"label" text NOT NULL,
	"piece_ref" text DEFAULT '' NOT NULL,
	"debit" double precision DEFAULT 0 NOT NULL,
	"credit" double precision DEFAULT 0 NOT NULL,
	"vat_rate" double precision DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"order_id" integer,
	"accounting_doc_id" integer,
	"status" text DEFAULT 'brouillard' NOT NULL,
	"is_pointed" boolean DEFAULT false NOT NULL,
	"pointed_by" text DEFAULT '' NOT NULL,
	"pointed_at" timestamp,
	"lettrage_code" text DEFAULT '' NOT NULL,
	"created_by" text DEFAULT 'Système' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_export_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"direction" text DEFAULT 'export' NOT NULL,
	"format" text NOT NULL,
	"file_name" text NOT NULL,
	"period_start" text DEFAULT '' NOT NULL,
	"period_end" text DEFAULT '' NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"total_debit" double precision DEFAULT 0 NOT NULL,
	"total_credit" double precision DEFAULT 0 NOT NULL,
	"created_by" text DEFAULT 'Comptable' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_journals" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"journal_type" text DEFAULT 'ventes' NOT NULL,
	"default_counterpart_account" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "accounting_journals_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "ai_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"default_model" text DEFAULT 'gemini-4-hydrogen' NOT NULL,
	"thinking_level" text DEFAULT 'LOW' NOT NULL,
	"editorial_tone" text DEFAULT 'Professionnel, rassurant et orienté conversion e-commerce' NOT NULL,
	"seo_system_prompt" text DEFAULT 'Tu es un expert SEO e-commerce PrestaShop. Rédige des titres accrocheurs, des descriptions structurées et des balises meta optimisées pour le référencement naturel.' NOT NULL,
	"category_mapping_prompt" text DEFAULT 'Associe chaque produit fournisseur à la catégorie la plus pertinente de la boutique en justifiant brièvement ton choix.' NOT NULL,
	"sav_system_prompt" text DEFAULT 'Tu es un conseiller SAV e-commerce courtois et efficace. Réponds en français de manière claire, empathique et précise en utilisant les données de la commande.' NOT NULL,
	"translation_prompt" text DEFAULT 'Traduis fidèlement la fiche produit en adaptant les expressions commerciales et SEO à la langue cible.' NOT NULL,
	"auto_translate_langs" jsonb DEFAULT '["en","de","es","it"]'::jsonb NOT NULL,
	"auto_seo_on_import" boolean DEFAULT true NOT NULL,
	"brand_voice_guidelines" text DEFAULT 'Mettre en avant la garantie 2 ans, l’expédition suivie et les bénéfices concrets pour le client.' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"feature" text DEFAULT 'other' NOT NULL,
	"model" text DEFAULT 'gemini-4-hydrogen' NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"total_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_eur" double precision DEFAULT 0 NOT NULL,
	"employee_email" text DEFAULT 'system' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_video_projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"product_id" integer,
	"product_sku" text DEFAULT '' NOT NULL,
	"platform" text DEFAULT 'tiktok' NOT NULL,
	"aspect_ratio" text DEFAULT '9:16' NOT NULL,
	"duration_sec" integer DEFAULT 15 NOT NULL,
	"hook_text" text DEFAULT '' NOT NULL,
	"voiceover_script" text DEFAULT '' NOT NULL,
	"voice_style" text DEFAULT 'dynamique_fr' NOT NULL,
	"cta_text" text DEFAULT 'Disponible maintenant sur notre boutique !' NOT NULL,
	"show_price" boolean DEFAULT true NOT NULL,
	"price_label" text DEFAULT '' NOT NULL,
	"show_logo" boolean DEFAULT true NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"music_mood" text DEFAULT 'upbeat_tech' NOT NULL,
	"brand_color" text DEFAULT '#2563EB' NOT NULL,
	"scenes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rendered_video_url" text DEFAULT '' NOT NULL,
	"thumbnail_url" text DEFAULT '' NOT NULL,
	"hashtags" text DEFAULT '' NOT NULL,
	"ai_prompt_notes" text DEFAULT '' NOT NULL,
	"created_by" text DEFAULT 'Admin' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attribute_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"public_name" text NOT NULL,
	"group_type" text DEFAULT 'select' NOT NULL,
	"is_color_group" boolean DEFAULT false NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attribute_values" (
	"id" serial PRIMARY KEY NOT NULL,
	"group_id" integer NOT NULL,
	"name" text NOT NULL,
	"color_hex" text DEFAULT '' NOT NULL,
	"texture_url" text DEFAULT '' NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "background_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"job_type" text NOT NULL,
	"title" text DEFAULT 'Tâche asynchrone' NOT NULL,
	"supplier_id" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"priority" integer DEFAULT 5 NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"total_items" integer DEFAULT 0 NOT NULL,
	"processed_items" integer DEFAULT 0 NOT NULL,
	"success_count" integer DEFAULT 0 NOT NULL,
	"error_count" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"next_retry_at" timestamp,
	"locked_by" text DEFAULT '' NOT NULL,
	"locked_at" timestamp,
	"started_at" timestamp,
	"completed_at" timestamp,
	"last_error" text DEFAULT '' NOT NULL,
	"result_summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brands" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"website" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "brands_name_unique" UNIQUE("name"),
	CONSTRAINT "brands_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "carrier_ranges" (
	"id" serial PRIMARY KEY NOT NULL,
	"carrier_id" integer NOT NULL,
	"zone_id" integer NOT NULL,
	"min_val" double precision DEFAULT 0 NOT NULL,
	"max_val" double precision DEFAULT 5 NOT NULL,
	"price_ht" double precision DEFAULT 5.9 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "carriers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"delay_text" text DEFAULT '48h à 72h ouvrées' NOT NULL,
	"tracking_url" text DEFAULT '' NOT NULL,
	"billing_mode" text DEFAULT 'weight' NOT NULL,
	"handling_fee_ht" double precision DEFAULT 0 NOT NULL,
	"free_shipping_threshold" double precision DEFAULT 0 NOT NULL,
	"apply_tax" boolean DEFAULT true NOT NULL,
	"tax_rule_id" integer,
	"module_code" text DEFAULT '' NOT NULL,
	"min_days" integer DEFAULT 2 NOT NULL,
	"max_days" integer DEFAULT 4 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "carriers_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"parent_id" integer,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "cms_pages" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"page_type" text DEFAULT 'cms' NOT NULL,
	"editor_mode" text DEFAULT 'html' NOT NULL,
	"content_html" text DEFAULT '' NOT NULL,
	"content_text" text DEFAULT '' NOT NULL,
	"blocks_config" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"meta_title" text DEFAULT '' NOT NULL,
	"meta_description" text DEFAULT '' NOT NULL,
	"meta_keywords" text DEFAULT '' NOT NULL,
	"robots_index" boolean DEFAULT true NOT NULL,
	"robots_follow" boolean DEFAULT true NOT NULL,
	"show_in_footer" boolean DEFAULT true NOT NULL,
	"footer_column" text DEFAULT 'informations' NOT NULL,
	"show_in_header" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "cms_pages_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "company_doc_sections" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"doc_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"section_id" integer NOT NULL,
	"doc_type" text NOT NULL,
	"title" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text DEFAULT 'application/pdf' NOT NULL,
	"file_data_url" text NOT NULL,
	"page_count" integer DEFAULT 1 NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"issue_date" text DEFAULT '' NOT NULL,
	"expiry_date" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"uploaded_by" text DEFAULT 'Administrateur' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_name" text DEFAULT 'Ma Boutique Dropshipping SAS' NOT NULL,
	"trade_name" text DEFAULT 'Logiciel e-commerce dropshipping' NOT NULL,
	"siret" text DEFAULT '894 210 547 00024' NOT NULL,
	"vat_number" text DEFAULT 'FR52894210547' NOT NULL,
	"address" text DEFAULT '42 Avenue de la République' NOT NULL,
	"postal_code" text DEFAULT '75011' NOT NULL,
	"city" text DEFAULT 'Paris' NOT NULL,
	"country_iso" text DEFAULT 'FR' NOT NULL,
	"email" text DEFAULT 'contact@boutique-pro.fr' NOT NULL,
	"phone" text DEFAULT '+33 1 84 60 12 90' NOT NULL,
	"website" text DEFAULT 'https://boutique-pro.fr' NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"timezone" text DEFAULT 'Europe/Paris' NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"storefront_logo_url" text DEFAULT '' NOT NULL,
	"favicon_url" text DEFAULT '' NOT NULL,
	"prep_delay_min" integer DEFAULT 1 NOT NULL,
	"prep_delay_max" integer DEFAULT 2 NOT NULL,
	"prep_delay_unit" text DEFAULT 'jours ouvrés' NOT NULL,
	"prep_delay_logo_url" text DEFAULT '' NOT NULL,
	"show_prep_logo" boolean DEFAULT false NOT NULL,
	"show_prep_on_product" boolean DEFAULT true NOT NULL,
	"show_prep_on_cart" boolean DEFAULT true NOT NULL,
	"order_layout_config" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"log_retention_days" integer DEFAULT 90 NOT NULL,
	"auto_purge_logs" boolean DEFAULT false NOT NULL,
	"workspace_modules_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rgpd_settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"storefront_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"contact_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"brand_logo_config" jsonb DEFAULT '{"widthPx":96,"heightPx":96,"fitMode":"contain"}'::jsonb NOT NULL,
	"admin_ui_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"customer_auth_config" jsonb DEFAULT '{"requirePasswordOnStorefront":true,"allowGuestCheckout":true,"allowSelfRegistration":true,"sendWelcomeEmailWithPassword":true,"minPasswordLength":8,"emailVerificationMode":"non_blocking","requireEmailConfirmationField":true,"enableEmailTypoSuggestions":true,"showPasswordVisibilityToggle":true,"verificationCodeExpiryMinutes":20,"verificationRedirectTarget":"cart","verificationEmailSubject":"Confirmez votre adresse email — {shop_name}","verificationEmailBody":"Bonjour {first_name},\n\nMerci d’avoir créé votre compte client sur {shop_name}.\n\nPour sécuriser votre compte et être certain de bien recevoir vos confirmations de commande, factures et suivis de colis, confirmez votre adresse email en cliquant sur le bouton ci-dessous ou en saisissant le code : {verification_code} (valable {expiry_minutes} minutes).\n\nVous serez automatiquement redirigé vers votre panier / espace client.\n\nÀ très vite,\nL’équipe {shop_name}","verificationEmailButtonLabel":"Confirmer mon email et accéder à mon panier"}'::jsonb NOT NULL,
	"marketplace_stock_config" jsonb DEFAULT '{"enabled":true,"autoDeductOnMarketplaceOrder":true,"fallbackSourceWhenZero":"internal","lowStockAlertThreshold":3,"matchByFamily":true,"autoRestoreOnCancelOrRefund":true}'::jsonb NOT NULL,
	"rio_ioss_config" jsonb DEFAULT '{"rioNumber":"","eoriNumber":"","iossEnabled":true,"autoIncludeOnChinaOrders":true,"thresholdEur":150,"customsNotes":"Déclaration import Chine (numéro RIO / IOSS) pour envois <= 150 € HT vers l’UE."}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"customer_id" integer,
	"customer_name" text NOT NULL,
	"customer_email" text NOT NULL,
	"order_id" integer,
	"order_reference" text DEFAULT '' NOT NULL,
	"selected_product_skus" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"template_key" text DEFAULT '' NOT NULL,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'nouveau' NOT NULL,
	"admin_reply" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cookie_consents" (
	"id" serial PRIMARY KEY NOT NULL,
	"visitor_id" text NOT NULL,
	"ip_hash" text DEFAULT '' NOT NULL,
	"essential" boolean DEFAULT true NOT NULL,
	"analytics" boolean DEFAULT false NOT NULL,
	"marketing" boolean DEFAULT false NOT NULL,
	"preferences" boolean DEFAULT false NOT NULL,
	"consent_version" text DEFAULT 'v1' NOT NULL,
	"user_agent" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countries" (
	"id" serial PRIMARY KEY NOT NULL,
	"iso_code" text NOT NULL,
	"name" text NOT NULL,
	"zone_id" integer,
	"shipping_allowed" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "countries_iso_code_unique" UNIQUE("iso_code")
);
--> statement-breakpoint
CREATE TABLE "cron_execution_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"marketplace_code" text DEFAULT 'all' NOT NULL,
	"marketplace_name" text DEFAULT 'Master CRON' NOT NULL,
	"task_type" text DEFAULT 'master' NOT NULL,
	"trigger_source" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'success' NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"items_processed" integer DEFAULT 0 NOT NULL,
	"orders_imported" integer DEFAULT 0 NOT NULL,
	"trackings_pushed" integer DEFAULT 0 NOT NULL,
	"offers_synced" integer DEFAULT 0 NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cron_locks" (
	"lock_key" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"acquired_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "currencies" (
	"id" serial PRIMARY KEY NOT NULL,
	"iso_code" text NOT NULL,
	"name" text NOT NULL,
	"symbol" text NOT NULL,
	"exchange_rate" double precision DEFAULT 1 NOT NULL,
	"decimals" integer DEFAULT 2 NOT NULL,
	"symbol_position" text DEFAULT 'after' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"last_rate_updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "currencies_iso_code_unique" UNIQUE("iso_code")
);
--> statement-breakpoint
CREATE TABLE "customer_downloads" (
	"id" serial PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"order_id" integer NOT NULL,
	"customer_id" integer,
	"product_id" integer,
	"manual_id" integer,
	"file_name" text NOT NULL,
	"lang_iso" text DEFAULT 'fr' NOT NULL,
	"source_type" text DEFAULT 'manual' NOT NULL,
	"file_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp,
	"download_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "customer_downloads_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" serial PRIMARY KEY NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"company" text DEFAULT '' NOT NULL,
	"marketplace_source" text DEFAULT 'boutique_directe' NOT NULL,
	"marketplace_customer_id" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"country_iso" text DEFAULT 'FR' NOT NULL,
	"has_separate_billing_address" boolean DEFAULT false NOT NULL,
	"billing_address" jsonb,
	"bank_ribs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"password_hash" text DEFAULT '' NOT NULL,
	"password_updated_at" timestamp,
	"loyalty_points" integer DEFAULT 0 NOT NULL,
	"referral_code" text DEFAULT '' NOT NULL,
	"referred_by_code" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "delivery_badges" (
	"id" serial PRIMARY KEY NOT NULL,
	"stock_state" text NOT NULL,
	"label" text NOT NULL,
	"sub_label" text DEFAULT '' NOT NULL,
	"icon_name" text DEFAULT 'truck' NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"show_logo" boolean DEFAULT false NOT NULL,
	"color" text DEFAULT '#16A34A' NOT NULL,
	"min_days" integer DEFAULT 1 NOT NULL,
	"max_days" integer DEFAULT 3 NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "delivery_badges_stock_state_unique" UNIQUE("stock_state")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" text DEFAULT 'invoice' NOT NULL,
	"number" text NOT NULL,
	"order_id" integer,
	"customer_id" integer,
	"status" text DEFAULT 'emise' NOT NULL,
	"total_ht" double precision DEFAULT 0 NOT NULL,
	"tax_total" double precision DEFAULT 0 NOT NULL,
	"total_ttc" double precision DEFAULT 0 NOT NULL,
	"issue_date" timestamp DEFAULT now() NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "documents_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "ean_registry" (
	"id" serial PRIMARY KEY NOT NULL,
	"ean13" text NOT NULL,
	"prefix" text DEFAULT '37' NOT NULL,
	"country_iso" text DEFAULT 'FR' NOT NULL,
	"source" text DEFAULT 'generated' NOT NULL,
	"supplier_id" integer,
	"product_id" integer,
	"variant_id" integer,
	"is_verified_unique" boolean DEFAULT true NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ean_registry_ean13_unique" UNIQUE("ean13")
);
--> statement-breakpoint
CREATE TABLE "ean_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"auto_generate_on_create" boolean DEFAULT true NOT NULL,
	"auto_generate_for_variants" boolean DEFAULT true NOT NULL,
	"default_country_iso" text DEFAULT 'FR' NOT NULL,
	"default_prefix" text DEFAULT '37' NOT NULL,
	"avoid_chinese_prefix_by_default" boolean DEFAULT true NOT NULL,
	"replace_duplicate_supplier_eans" boolean DEFAULT true NOT NULL,
	"supplier_policies" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_email" text NOT NULL,
	"employee_name" text DEFAULT 'Administrateur' NOT NULL,
	"role_name" text DEFAULT 'Super Admin' NOT NULL,
	"action" text NOT NULL,
	"resource" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" serial PRIMARY KEY NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text NOT NULL,
	"role_name" text DEFAULT 'Gestionnaire Catalogue' NOT NULL,
	"is_super_admin" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"permissions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"require_login_credentials" boolean DEFAULT true NOT NULL,
	"session_timeout_minutes" integer DEFAULT 480 NOT NULL,
	"password_hash" text DEFAULT '' NOT NULL,
	"hidden_menus" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allow_all_modules" boolean DEFAULT true NOT NULL,
	"allowed_module_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "employees_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "external_scrape_drafts" (
	"id" serial PRIMARY KEY NOT NULL,
	"site_id" integer,
	"site_name" text DEFAULT '' NOT NULL,
	"site_domain" text DEFAULT '' NOT NULL,
	"source_url" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_product_id" integer,
	"sku" text DEFAULT '' NOT NULL,
	"ean13" text DEFAULT '' NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"brand_name" text DEFAULT '' NOT NULL,
	"short_description" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"price_ttc_scraped" double precision DEFAULT 0 NOT NULL,
	"price_ht_scraped" double precision DEFAULT 0 NOT NULL,
	"tax_rate" double precision DEFAULT 20 NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"availability" text DEFAULT 'unknown' NOT NULL,
	"stock_quantity" integer DEFAULT 0 NOT NULL,
	"category_id" integer,
	"sub_category_id" integer,
	"brand_id" integer,
	"margin_rule_id" integer,
	"sale_price_ht" double precision DEFAULT 0 NOT NULL,
	"sale_price_ttc" double precision DEFAULT 0 NOT NULL,
	"margin_amount" double precision DEFAULT 0 NOT NULL,
	"margin_percent" double precision DEFAULT 0 NOT NULL,
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"variants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"specifications" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"raw_meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sync_enabled" boolean DEFAULT true NOT NULL,
	"last_scraped_at" timestamp DEFAULT now() NOT NULL,
	"last_price_change_at" timestamp,
	"last_sync_error" text DEFAULT '' NOT NULL,
	"created_by" text DEFAULT 'Admin' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_scrape_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"site_id" integer,
	"site_domain" text DEFAULT '' NOT NULL,
	"draft_id" integer,
	"product_id" integer,
	"action" text DEFAULT 'scrape' NOT NULL,
	"status" text DEFAULT 'success' NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_scrape_sites" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"domain" text NOT NULL,
	"base_url" text DEFAULT '' NOT NULL,
	"sync_enabled" boolean DEFAULT true NOT NULL,
	"price_sync_frequency" text DEFAULT '24h' NOT NULL,
	"availability_sync_frequency" text DEFAULT '6h' NOT NULL,
	"stock_qty_sync_frequency" text DEFAULT '12h' NOT NULL,
	"auto_update_product_price" boolean DEFAULT true NOT NULL,
	"auto_disable_out_of_stock" boolean DEFAULT true NOT NULL,
	"default_tax_rate" double precision DEFAULT 20 NOT NULL,
	"default_shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"default_margin_rule_id" integer,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"last_synced_at" timestamp,
	"last_sync_status" text DEFAULT 'idle' NOT NULL,
	"last_sync_message" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "external_scrape_sites_domain_unique" UNIQUE("domain")
);
--> statement-breakpoint
CREATE TABLE "footer_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"column_key" text DEFAULT 'informations' NOT NULL,
	"label" text NOT NULL,
	"link_type" text DEFAULT 'cms' NOT NULL,
	"target_value" text NOT NULL,
	"open_new_tab" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gift_cards" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"initial_amount_eur" double precision DEFAULT 50 NOT NULL,
	"remaining_balance_eur" double precision DEFAULT 50 NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"purchaser_email" text DEFAULT '' NOT NULL,
	"purchaser_name" text DEFAULT '' NOT NULL,
	"recipient_email" text DEFAULT '' NOT NULL,
	"recipient_name" text DEFAULT '' NOT NULL,
	"personal_message" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"order_reference" text DEFAULT '' NOT NULL,
	"expires_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "gift_cards_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "google_ads_campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"campaign_type" text DEFAULT 'search' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"objective" text DEFAULT 'sales' NOT NULL,
	"daily_budget_eur" double precision DEFAULT 20 NOT NULL,
	"target_orders_per_month" integer DEFAULT 30 NOT NULL,
	"target_avg_basket_eur" double precision DEFAULT 65 NOT NULL,
	"target_roas" double precision DEFAULT 3.5 NOT NULL,
	"product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"negative_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"cost_eur" double precision DEFAULT 0 NOT NULL,
	"conversions" integer DEFAULT 0 NOT NULL,
	"revenue_eur" double precision DEFAULT 0 NOT NULL,
	"google_campaign_id" text DEFAULT '' NOT NULL,
	"ai_recommendation" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_ads_payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"amount_eur" double precision DEFAULT 0 NOT NULL,
	"due_date" text DEFAULT '' NOT NULL,
	"paid_at" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"payment_method" text DEFAULT 'CB Entreprise' NOT NULL,
	"google_invoice_ref" text DEFAULT '' NOT NULL,
	"billing_threshold_eur" double precision DEFAULT 500 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_center_state" (
	"id" serial PRIMARY KEY NOT NULL,
	"google_ads_customer_id" text DEFAULT '' NOT NULL,
	"merchant_center_id" text DEFAULT '' NOT NULL,
	"search_console_property" text DEFAULT '' NOT NULL,
	"google_tag_id" text DEFAULT '' NOT NULL,
	"search_console_verification_token" text DEFAULT '' NOT NULL,
	"consent_mode_v2_enabled" boolean DEFAULT true NOT NULL,
	"monthly_budget_cap_eur" double precision DEFAULT 900 NOT NULL,
	"completed_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"excluded_shopping_product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_news_digest" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"novice_goal_settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "languages" (
	"id" serial PRIMARY KEY NOT NULL,
	"iso_code" text NOT NULL,
	"name" text NOT NULL,
	"native_name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "languages_iso_code_unique" UNIQUE("iso_code")
);
--> statement-breakpoint
CREATE TABLE "loyalty_ledger" (
	"id" serial PRIMARY KEY NOT NULL,
	"customer_id" integer,
	"customer_email" text NOT NULL,
	"type" text DEFAULT 'earn_order' NOT NULL,
	"points_delta" integer DEFAULT 0 NOT NULL,
	"euro_value" double precision DEFAULT 0 NOT NULL,
	"order_reference" text DEFAULT '' NOT NULL,
	"referral_code" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "margin_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"priority" integer DEFAULT 10 NOT NULL,
	"source_type" text DEFAULT 'all' NOT NULL,
	"condition_match" text DEFAULT 'all' NOT NULL,
	"calc_type" text DEFAULT 'percentage' NOT NULL,
	"value" double precision DEFAULT 45 NOT NULL,
	"extra_fixed_fee_ht" double precision DEFAULT 0 NOT NULL,
	"marketplace_fee_percent" double precision DEFAULT 0 NOT NULL,
	"min_margin_amount_ht" double precision DEFAULT 0 NOT NULL,
	"min_sale_price_ttc" double precision,
	"max_sale_price_ttc" double precision,
	"min_purchase_ht" double precision DEFAULT 0 NOT NULL,
	"max_purchase_ht" double precision DEFAULT 99999 NOT NULL,
	"category_id" integer,
	"category_operator" text DEFAULT 'is' NOT NULL,
	"sub_category_id" integer,
	"brand_id" integer,
	"brand_operator" text DEFAULT 'is' NOT NULL,
	"supplier_id" integer,
	"supplier_operator" text DEFAULT 'is' NOT NULL,
	"external_site_domain" text DEFAULT '' NOT NULL,
	"external_site_match_mode" text DEFAULT 'contains' NOT NULL,
	"only_in_stock" text DEFAULT 'any' NOT NULL,
	"has_variants_condition" text DEFAULT 'any' NOT NULL,
	"is_pack_condition" text DEFAULT 'any' NOT NULL,
	"has_shipping_condition" text DEFAULT 'any' NOT NULL,
	"min_shipping_ht" double precision DEFAULT 0 NOT NULL,
	"min_stock_qty" integer,
	"max_stock_qty" integer,
	"min_weight_kg" double precision,
	"max_weight_kg" double precision,
	"keyword_contains" text DEFAULT '' NOT NULL,
	"keyword_excludes" text DEFAULT '' NOT NULL,
	"warehouse_country_iso" text DEFAULT '' NOT NULL,
	"include_supplier_shipping" boolean DEFAULT true NOT NULL,
	"free_shipping_by_adding_cost" boolean DEFAULT false NOT NULL,
	"rounding_rule" text DEFAULT '0.90' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "marketplace_push_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_code" text NOT NULL,
	"action_type" text DEFAULT 'create_products' NOT NULL,
	"scope_type" text DEFAULT 'all' NOT NULL,
	"category_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"include_variants" boolean DEFAULT true NOT NULL,
	"total_products" integer DEFAULT 0 NOT NULL,
	"total_variants" integer DEFAULT 0 NOT NULL,
	"success_count" integer DEFAULT 0 NOT NULL,
	"error_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"triggered_by" text DEFAULT 'Admin' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_cdn_assets" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"source_url" text NOT NULL,
	"cdn_url" text DEFAULT '' NOT NULL,
	"storage_provider" text DEFAULT 'local_proxy' NOT NULL,
	"format" text DEFAULT 'webp' NOT NULL,
	"width" integer DEFAULT 0 NOT NULL,
	"height" integer DEFAULT 0 NOT NULL,
	"original_size_bytes" integer DEFAULT 0 NOT NULL,
	"optimized_size_bytes" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"last_error" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "module_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_code" text NOT NULL,
	"level" text DEFAULT 'info' NOT NULL,
	"action" text NOT NULL,
	"message" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "module_mappings" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_code" text NOT NULL,
	"mapping_type" text NOT NULL,
	"local_key" text NOT NULL,
	"local_label" text DEFAULT '' NOT NULL,
	"remote_key" text NOT NULL,
	"remote_label" text DEFAULT '' NOT NULL,
	"extra_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "modules" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"version" text DEFAULT '1.0.0' NOT NULL,
	"latest_version" text DEFAULT '1.0.0' NOT NULL,
	"author" text DEFAULT 'Core SaaS' NOT NULL,
	"description" text NOT NULL,
	"capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_installed" boolean DEFAULT false NOT NULL,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"webhook_url" text DEFAULT '' NOT NULL,
	"last_sync_at" timestamp,
	"last_sync_status" text DEFAULT 'jamais' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "modules_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "newsletter_campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"subject" text NOT NULL,
	"html_content" text DEFAULT '' NOT NULL,
	"text_content" text DEFAULT '' NOT NULL,
	"target_lang" text DEFAULT 'all' NOT NULL,
	"status" text DEFAULT 'brouillon' NOT NULL,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "newsletter_subscribers" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"first_name" text DEFAULT '' NOT NULL,
	"last_name" text DEFAULT '' NOT NULL,
	"lang_iso" text DEFAULT 'fr' NOT NULL,
	"source" text DEFAULT 'vitrine' NOT NULL,
	"status" text DEFAULT 'abonnee' NOT NULL,
	"consent_rgpd" boolean DEFAULT true NOT NULL,
	"unsubscribe_token" text NOT NULL,
	"subscribed_at" timestamp DEFAULT now() NOT NULL,
	"unsubscribed_at" timestamp,
	CONSTRAINT "newsletter_subscribers_email_unique" UNIQUE("email"),
	CONSTRAINT "newsletter_subscribers_unsubscribe_token_unique" UNIQUE("unsubscribe_token")
);
--> statement-breakpoint
CREATE TABLE "order_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"status_id" integer,
	"status_name" text NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"email_sent" boolean DEFAULT false NOT NULL,
	"pdf_attached" text DEFAULT 'none' NOT NULL,
	"created_by" text DEFAULT 'Système' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"product_id" integer,
	"variant_id" integer,
	"supplier_id" integer,
	"sku" text NOT NULL,
	"product_name" text NOT NULL,
	"variant_label" text DEFAULT '' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price_ht" double precision DEFAULT 0 NOT NULL,
	"unit_price_ttc" double precision DEFAULT 0 NOT NULL,
	"unit_cost_ht" double precision DEFAULT 0 NOT NULL,
	"tax_rate" double precision DEFAULT 20 NOT NULL,
	"stock_source" text DEFAULT 'internal' NOT NULL,
	"marketplace_stock_code" text DEFAULT '' NOT NULL,
	"supplier_order_ref" text DEFAULT '' NOT NULL,
	"supplier_order_status" text DEFAULT 'non_transmise' NOT NULL,
	"supplier_order_url" text DEFAULT '' NOT NULL,
	"supplier_tracking_number" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_statuses" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT '#DBEAFE' NOT NULL,
	"text_color" text DEFAULT '#1E3A8A' NOT NULL,
	"is_valid" boolean DEFAULT true NOT NULL,
	"is_paid" boolean DEFAULT false NOT NULL,
	"is_shipped" boolean DEFAULT false NOT NULL,
	"is_delivered" boolean DEFAULT false NOT NULL,
	"allow_invoice_pdf" boolean DEFAULT false NOT NULL,
	"allow_delivery_pdf" boolean DEFAULT false NOT NULL,
	"allow_purchase_order_pdf" boolean DEFAULT true NOT NULL,
	"allow_credit_slip_pdf" boolean DEFAULT false NOT NULL,
	"pdf_template_type" text DEFAULT 'none' NOT NULL,
	"send_email" boolean DEFAULT false NOT NULL,
	"email_subject" text DEFAULT 'Mise à jour de votre commande {order_ref}' NOT NULL,
	"email_html_template" text DEFAULT '<p>Bonjour {firstname},</p><p>Le statut de votre commande <strong>{order_ref}</strong> est désormais : {status_name}.</p>' NOT NULL,
	"email_text_template" text DEFAULT 'Bonjour {firstname},
Le statut de votre commande {order_ref} est désormais : {status_name}.' NOT NULL,
	"attach_product_manuals" boolean DEFAULT false NOT NULL,
	"custom_attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"refund_mode" text DEFAULT 'none' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "order_statuses_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"reference" text NOT NULL,
	"customer_id" integer,
	"marketplace_source" text DEFAULT 'boutique_directe' NOT NULL,
	"marketplace_order_id" text DEFAULT '' NOT NULL,
	"status_id" integer,
	"carrier_id" integer,
	"tracking_number" text DEFAULT '' NOT NULL,
	"tracking_url" text DEFAULT '' NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"subtotal_ht" double precision DEFAULT 0 NOT NULL,
	"shipping_ht" double precision DEFAULT 0 NOT NULL,
	"tax_total" double precision DEFAULT 0 NOT NULL,
	"total_ttc" double precision DEFAULT 0 NOT NULL,
	"cost_total_ht" double precision DEFAULT 0 NOT NULL,
	"estimated_margin_ht" double precision DEFAULT 0 NOT NULL,
	"promo_code" text DEFAULT '' NOT NULL,
	"discount_ht" double precision DEFAULT 0 NOT NULL,
	"discount_ttc" double precision DEFAULT 0 NOT NULL,
	"is_guest" boolean DEFAULT false NOT NULL,
	"payment_method_code" text DEFAULT '' NOT NULL,
	"payment_method_name" text DEFAULT '' NOT NULL,
	"payment_status" text DEFAULT 'en_attente' NOT NULL,
	"payment_transaction_id" text DEFAULT '' NOT NULL,
	"payment_risk_score" integer DEFAULT 0 NOT NULL,
	"payment_details" jsonb,
	"refund_details" jsonb,
	"shipping_address" jsonb NOT NULL,
	"billing_address" jsonb NOT NULL,
	"customer_note" text DEFAULT '' NOT NULL,
	"internal_note" text DEFAULT '' NOT NULL,
	"private_attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "orders_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "page_views" (
	"id" serial PRIMARY KEY NOT NULL,
	"page_type" text DEFAULT 'home' NOT NULL,
	"path" text DEFAULT '/' NOT NULL,
	"page_title" text DEFAULT '' NOT NULL,
	"product_id" integer,
	"category_id" integer,
	"language_iso" text DEFAULT 'fr' NOT NULL,
	"source" text DEFAULT 'direct' NOT NULL,
	"session_key" text DEFAULT '' NOT NULL,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pdf_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"next_number" integer DEFAULT 1001 NOT NULL,
	"accent_color" text DEFAULT '#1E40AF' NOT NULL,
	"header_text" text DEFAULT '' NOT NULL,
	"legal_mentions" text DEFAULT 'TVA applicable selon l’article 256 du CGI. Pénalités de retard : 3 fois le taux légal.' NOT NULL,
	"footer_text" text DEFAULT 'Merci pour votre confiance.' NOT NULL,
	"email_subject" text DEFAULT 'Votre document {doc_name} ({doc_number}) — Commande {order_ref}' NOT NULL,
	"email_body" text DEFAULT 'Bonjour {customer_name},

Veuillez trouver ci-joint votre document {doc_name} ({doc_number}) relatif à votre commande {order_ref}.

Cordialement.' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"show_logo" boolean DEFAULT true NOT NULL,
	"show_vat_breakdown" boolean DEFAULT true NOT NULL,
	"theme_id" text DEFAULT 'pdf_classic_paris' NOT NULL,
	"style_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"blocks_config" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "pdf_templates_type_unique" UNIQUE("type")
);
--> statement-breakpoint
CREATE TABLE "product_conditions" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"google_condition" text DEFAULT 'new' NOT NULL,
	"marketplace_code" text DEFAULT 'NEW' NOT NULL,
	"badge_color" text DEFAULT '#16A34A' NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"show_on_storefront" boolean DEFAULT true NOT NULL,
	"show_on_pdf" boolean DEFAULT true NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "product_conditions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "product_images" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"url" text NOT NULL,
	"meta_title" text DEFAULT '' NOT NULL,
	"alt_text" text DEFAULT '' NOT NULL,
	"legend" text DEFAULT '' NOT NULL,
	"is_cover" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_manuals" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer,
	"import_draft_id" integer,
	"title" text DEFAULT 'Notice d’utilisation' NOT NULL,
	"status" text DEFAULT 'en_preparation' NOT NULL,
	"schematized" boolean DEFAULT true NOT NULL,
	"pdf_file_names" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source_images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expiration_days" integer DEFAULT 30 NOT NULL,
	"expiration_date" timestamp,
	"attach_on_order_status_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_pack_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"pack_product_id" integer NOT NULL,
	"component_product_id" integer NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_reviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"customer_id" integer,
	"author_name" text NOT NULL,
	"author_email" text DEFAULT '' NOT NULL,
	"rating" integer DEFAULT 5 NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"verified_purchase" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"show_in_footer" boolean DEFAULT false NOT NULL,
	"admin_reply" text DEFAULT '' NOT NULL,
	"helpful_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_standards" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"region" text DEFAULT 'EU' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"logo_url" text DEFAULT '' NOT NULL,
	"mandatory_text" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "product_standards_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "product_supplier_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"variant_id" integer,
	"supplier_id" integer NOT NULL,
	"supplier_sku" text NOT NULL,
	"supplier_product_url" text DEFAULT '' NOT NULL,
	"purchase_price_ht" double precision DEFAULT 0 NOT NULL,
	"shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"virtual_stock" integer DEFAULT 0 NOT NULL,
	"buffer_stock" integer DEFAULT 3 NOT NULL,
	"lead_time_days" integer DEFAULT 5 NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"last_synced_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "product_variants" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"sku" text NOT NULL,
	"ean13" text DEFAULT '' NOT NULL,
	"manufacturer_code" text DEFAULT '' NOT NULL,
	"label" text NOT NULL,
	"attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"purchase_price_ht" double precision DEFAULT 0 NOT NULL,
	"supplier_shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"sale_price_ht" double precision DEFAULT 0 NOT NULL,
	"sale_price_ttc" double precision DEFAULT 0 NOT NULL,
	"internal_stock" integer DEFAULT 0 NOT NULL,
	"virtual_stock" integer DEFAULT 0 NOT NULL,
	"buffer_stock" integer DEFAULT 2 NOT NULL,
	"marketplace_stocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stock_activation_mode" text DEFAULT 'manual' NOT NULL,
	"weight_kg" double precision DEFAULT 0.3 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "product_variants_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "product_videos" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"title" text DEFAULT 'Vidéo produit' NOT NULL,
	"url" text NOT NULL,
	"source_type" text DEFAULT 'url' NOT NULL,
	"poster_url" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_warranties" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"duration_months" integer DEFAULT 24 NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"show_on_storefront" boolean DEFAULT true NOT NULL,
	"show_on_pdf" boolean DEFAULT true NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "product_warranties_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" serial PRIMARY KEY NOT NULL,
	"sku" text NOT NULL,
	"ean13" text DEFAULT '' NOT NULL,
	"manufacturer_code" text DEFAULT '' NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"short_description" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"meta_title" text DEFAULT '' NOT NULL,
	"meta_description" text DEFAULT '' NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"category_id" integer,
	"sub_category_id" integer,
	"brand_id" integer,
	"tax_rule_id" integer,
	"margin_rule_id" integer,
	"shipping_rule_id" integer,
	"default_supplier_id" integer,
	"selected_carrier_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"free_shipping" boolean DEFAULT false NOT NULL,
	"additional_shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"carrier_price_overrides" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"purchase_price_ht" double precision DEFAULT 0 NOT NULL,
	"supplier_shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"include_shipping_in_price" boolean DEFAULT false NOT NULL,
	"sale_price_ht" double precision DEFAULT 0 NOT NULL,
	"sale_price_ttc" double precision DEFAULT 0 NOT NULL,
	"margin_amount" double precision DEFAULT 0 NOT NULL,
	"margin_percent" double precision DEFAULT 0 NOT NULL,
	"internal_stock" integer DEFAULT 0 NOT NULL,
	"virtual_stock" integer DEFAULT 0 NOT NULL,
	"buffer_stock" integer DEFAULT 3 NOT NULL,
	"low_stock_threshold" integer DEFAULT 5 NOT NULL,
	"depot_location" text DEFAULT '' NOT NULL,
	"supplier_warehouse_stocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"marketplace_stocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stock_activation_mode" text DEFAULT 'manual' NOT NULL,
	"weight_kg" double precision DEFAULT 0.3 NOT NULL,
	"length_cm" double precision DEFAULT 15 NOT NULL,
	"width_cm" double precision DEFAULT 10 NOT NULL,
	"height_cm" double precision DEFAULT 5 NOT NULL,
	"has_variants" boolean DEFAULT false NOT NULL,
	"is_pack" boolean DEFAULT false NOT NULL,
	"is_draft" boolean DEFAULT false NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"is_new" boolean DEFAULT false NOT NULL,
	"is_selected" boolean DEFAULT false NOT NULL,
	"standard_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"custom_compliance_note" text DEFAULT '' NOT NULL,
	"warranty_id" integer,
	"condition_id" integer,
	"supplier_docs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_module" text DEFAULT 'manual' NOT NULL,
	"external_product_id" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "products_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text DEFAULT '' NOT NULL,
	"discount_type" text DEFAULT 'percentage' NOT NULL,
	"discount_value" double precision DEFAULT 10 NOT NULL,
	"scope_type" text DEFAULT 'all' NOT NULL,
	"product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"category_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"start_date" timestamp,
	"end_date" timestamp,
	"min_order_ttc" double precision DEFAULT 0 NOT NULL,
	"max_uses" integer DEFAULT 0 NOT NULL,
	"used_count" integer DEFAULT 0 NOT NULL,
	"badge_text" text DEFAULT 'Offre spéciale' NOT NULL,
	"badge_logo_url" text DEFAULT '' NOT NULL,
	"show_logo" boolean DEFAULT false NOT NULL,
	"badge_bg_color" text DEFAULT '#DC2626' NOT NULL,
	"badge_text_color" text DEFAULT '#FFFFFF' NOT NULL,
	"display_zones" jsonb DEFAULT '["product_page","product_card","cart","dedicated_promo_page"]'::jsonb NOT NULL,
	"show_end_date" boolean DEFAULT true NOT NULL,
	"show_before_after_price" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rgpd_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"customer_id" integer,
	"customer_email" text NOT NULL,
	"request_type" text DEFAULT 'export' NOT NULL,
	"status" text DEFAULT 'en_attente' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"processed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "sav_csat_surveys" (
	"id" serial PRIMARY KEY NOT NULL,
	"ticket_id" integer,
	"ticket_number" text DEFAULT '' NOT NULL,
	"order_reference" text DEFAULT '' NOT NULL,
	"customer_name" text DEFAULT '' NOT NULL,
	"channel" text DEFAULT 'boutique_directe' NOT NULL,
	"rating" integer DEFAULT 5 NOT NULL,
	"nps_score" integer DEFAULT 9 NOT NULL,
	"resolved_in_hours" double precision DEFAULT 4 NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sav_quick_replies" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"category" text DEFAULT 'suivi' NOT NULL,
	"lang_iso" text DEFAULT 'fr' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"shortcut" text DEFAULT '' NOT NULL,
	"usage_count" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sav_rma_returns" (
	"id" serial PRIMARY KEY NOT NULL,
	"rma_number" text NOT NULL,
	"order_id" integer,
	"order_reference" text DEFAULT '' NOT NULL,
	"customer_id" integer,
	"customer_name" text DEFAULT '' NOT NULL,
	"customer_email" text DEFAULT '' NOT NULL,
	"reason" text DEFAULT 'retractation' NOT NULL,
	"resolution_type" text DEFAULT 'refund' NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"product_summary" text DEFAULT '' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"return_carrier" text DEFAULT '' NOT NULL,
	"return_tracking_number" text DEFAULT '' NOT NULL,
	"refund_amount_eur" double precision DEFAULT 0 NOT NULL,
	"proof_photo_url" text DEFAULT '' NOT NULL,
	"customer_notes" text DEFAULT '' NOT NULL,
	"internal_notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "sav_rma_returns_rma_number_unique" UNIQUE("rma_number")
);
--> statement-breakpoint
CREATE TABLE "sav_tickets" (
	"id" serial PRIMARY KEY NOT NULL,
	"ticket_number" text NOT NULL,
	"order_id" integer,
	"order_reference" text DEFAULT '' NOT NULL,
	"customer_id" integer,
	"customer_name" text DEFAULT '' NOT NULL,
	"customer_email" text DEFAULT '' NOT NULL,
	"channel" text DEFAULT 'boutique_directe' NOT NULL,
	"subject" text NOT NULL,
	"category" text DEFAULT 'question' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"assigned_to" text DEFAULT '' NOT NULL,
	"sla_hours" integer DEFAULT 24 NOT NULL,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"internal_notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "sav_tickets_ticket_number_unique" UNIQUE("ticket_number")
);
--> statement-breakpoint
CREATE TABLE "sav_warranties" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer,
	"order_reference" text DEFAULT '' NOT NULL,
	"customer_id" integer,
	"customer_name" text DEFAULT '' NOT NULL,
	"product_id" integer,
	"product_name" text NOT NULL,
	"serial_number" text DEFAULT '' NOT NULL,
	"warranty_type" text DEFAULT 'legal_24m' NOT NULL,
	"duration_months" integer DEFAULT 24 NOT NULL,
	"start_date" text DEFAULT '' NOT NULL,
	"end_date" text DEFAULT '' NOT NULL,
	"extension_price_eur" double precision DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"claim_notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seo_audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"target_type" text DEFAULT 'product' NOT NULL,
	"target_id" integer,
	"target_label" text DEFAULT '' NOT NULL,
	"mode" text DEFAULT 'ai' NOT NULL,
	"score_before" integer DEFAULT 0 NOT NULL,
	"score_after" integer DEFAULT 0 NOT NULL,
	"changes_summary" text DEFAULT '' NOT NULL,
	"employee_name" text DEFAULT 'Admin' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipping_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"supplier_id" integer,
	"category_id" integer,
	"carrier_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"free_shipping" boolean DEFAULT false NOT NULL,
	"additional_shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"priority" integer DEFAULT 10 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipping_zones" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"countries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_api_health" (
	"id" serial PRIMARY KEY NOT NULL,
	"supplier_id" integer NOT NULL,
	"supplier_name" text NOT NULL,
	"requests_per_second_limit" double precision DEFAULT 2 NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"circuit_state" text DEFAULT 'closed' NOT NULL,
	"circuit_opened_at" timestamp,
	"cooldown_minutes" integer DEFAULT 15 NOT NULL,
	"stock_drop_guard_pct" integer DEFAULT 80 NOT NULL,
	"last_request_at" timestamp,
	"last_success_at" timestamp,
	"last_error_at" timestamp,
	"last_error_message" text DEFAULT '' NOT NULL,
	"total_requests_24h" integer DEFAULT 0 NOT NULL,
	"total_errors_24h" integer DEFAULT 0 NOT NULL,
	"avg_latency_ms" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_api_health_supplier_id_unique" UNIQUE("supplier_id")
);
--> statement-breakpoint
CREATE TABLE "supplier_delta_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"supplier_id" integer,
	"product_id" integer NOT NULL,
	"supplier_sku" text DEFAULT '' NOT NULL,
	"content_hash" text DEFAULT '' NOT NULL,
	"last_purchase_price_ht" double precision DEFAULT 0 NOT NULL,
	"previous_purchase_price_ht" double precision DEFAULT 0 NOT NULL,
	"price_delta_pct" double precision DEFAULT 0 NOT NULL,
	"last_stock" integer DEFAULT 0 NOT NULL,
	"previous_stock" integer DEFAULT 0 NOT NULL,
	"quarantined" boolean DEFAULT false NOT NULL,
	"quarantine_reason" text DEFAULT '' NOT NULL,
	"synced_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_import_drafts" (
	"id" serial PRIMARY KEY NOT NULL,
	"supplier_id" integer NOT NULL,
	"title" text NOT NULL,
	"supplier_sku" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"imported_product_id" integer,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_purchase_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"supplier_id" integer,
	"supplier_name" text NOT NULL,
	"supplier_code" text DEFAULT '' NOT NULL,
	"module_code" text DEFAULT '' NOT NULL,
	"dispatch_mode" text DEFAULT 'api' NOT NULL,
	"supplier_order_ref" text DEFAULT '' NOT NULL,
	"supplier_order_url" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'envoyee_api' NOT NULL,
	"warehouse_country" text DEFAULT 'FR' NOT NULL,
	"carrier_name" text DEFAULT '' NOT NULL,
	"carrier_service" text DEFAULT '' NOT NULL,
	"estimated_days_min" integer DEFAULT 2 NOT NULL,
	"estimated_days_max" integer DEFAULT 5 NOT NULL,
	"shipping_cost_ht" double precision DEFAULT 0 NOT NULL,
	"items_total_ht" double precision DEFAULT 0 NOT NULL,
	"tax_total" double precision DEFAULT 0 NOT NULL,
	"total_ht" double precision DEFAULT 0 NOT NULL,
	"total_ttc" double precision DEFAULT 0 NOT NULL,
	"estimated_margin_ht" double precision DEFAULT 0 NOT NULL,
	"blind_dropshipping" boolean DEFAULT true NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tracking_numbers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"api_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"api_response" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"rio_number_used" text DEFAULT '' NOT NULL,
	"ordered_at" timestamp,
	"last_synced_at" timestamp,
	"created_by" text DEFAULT 'Admin' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"type" text DEFAULT 'dropshipping' NOT NULL,
	"website" text DEFAULT '' NOT NULL,
	"contact_email" text DEFAULT '' NOT NULL,
	"contact_phone" text DEFAULT '' NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"default_lead_time_days" integer DEFAULT 5 NOT NULL,
	"default_buffer_stock" integer DEFAULT 5 NOT NULL,
	"default_shipping_cost_ht" double precision DEFAULT 4.5 NOT NULL,
	"module_code" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "tax_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"rate" double precision DEFAULT 20 NOT NULL,
	"country_iso" text DEFAULT 'FR' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"display_name" text DEFAULT '',
	"role" text DEFAULT 'admin' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
CREATE TABLE "webhook_idempotency_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"event_key" text NOT NULL,
	"event_type" text DEFAULT 'webhook' NOT NULL,
	"status" text DEFAULT 'processed' NOT NULL,
	"payload_hash" text DEFAULT '' NOT NULL,
	"response_code" integer DEFAULT 200 NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"processed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_idempotency_events_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
ALTER TABLE "accounting_bank_lines" ADD CONSTRAINT "accounting_bank_lines_statement_id_accounting_bank_statements_id_fk" FOREIGN KEY ("statement_id") REFERENCES "public"."accounting_bank_statements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_bank_lines" ADD CONSTRAINT "accounting_bank_lines_matched_entry_id_accounting_entries_id_fk" FOREIGN KEY ("matched_entry_id") REFERENCES "public"."accounting_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_entries" ADD CONSTRAINT "accounting_entries_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_entries" ADD CONSTRAINT "accounting_entries_accounting_doc_id_accounting_documents_id_fk" FOREIGN KEY ("accounting_doc_id") REFERENCES "public"."accounting_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_video_projects" ADD CONSTRAINT "ai_video_projects_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attribute_values" ADD CONSTRAINT "attribute_values_group_id_attribute_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."attribute_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "background_jobs" ADD CONSTRAINT "background_jobs_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_ranges" ADD CONSTRAINT "carrier_ranges_carrier_id_carriers_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_ranges" ADD CONSTRAINT "carrier_ranges_zone_id_shipping_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."shipping_zones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carriers" ADD CONSTRAINT "carriers_tax_rule_id_tax_rules_id_fk" FOREIGN KEY ("tax_rule_id") REFERENCES "public"."tax_rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_documents" ADD CONSTRAINT "company_documents_section_id_company_doc_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."company_doc_sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_downloads" ADD CONSTRAINT "customer_downloads_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_downloads" ADD CONSTRAINT "customer_downloads_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_downloads" ADD CONSTRAINT "customer_downloads_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_downloads" ADD CONSTRAINT "customer_downloads_manual_id_product_manuals_id_fk" FOREIGN KEY ("manual_id") REFERENCES "public"."product_manuals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ean_registry" ADD CONSTRAINT "ean_registry_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ean_registry" ADD CONSTRAINT "ean_registry_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ean_registry" ADD CONSTRAINT "ean_registry_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_drafts" ADD CONSTRAINT "external_scrape_drafts_site_id_external_scrape_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."external_scrape_sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_drafts" ADD CONSTRAINT "external_scrape_drafts_published_product_id_products_id_fk" FOREIGN KEY ("published_product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_drafts" ADD CONSTRAINT "external_scrape_drafts_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_drafts" ADD CONSTRAINT "external_scrape_drafts_sub_category_id_categories_id_fk" FOREIGN KEY ("sub_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_drafts" ADD CONSTRAINT "external_scrape_drafts_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_drafts" ADD CONSTRAINT "external_scrape_drafts_margin_rule_id_margin_rules_id_fk" FOREIGN KEY ("margin_rule_id") REFERENCES "public"."margin_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_logs" ADD CONSTRAINT "external_scrape_logs_site_id_external_scrape_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."external_scrape_sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_logs" ADD CONSTRAINT "external_scrape_logs_draft_id_external_scrape_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."external_scrape_drafts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_logs" ADD CONSTRAINT "external_scrape_logs_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_scrape_sites" ADD CONSTRAINT "external_scrape_sites_default_margin_rule_id_margin_rules_id_fk" FOREIGN KEY ("default_margin_rule_id") REFERENCES "public"."margin_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "margin_rules" ADD CONSTRAINT "margin_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "margin_rules" ADD CONSTRAINT "margin_rules_sub_category_id_categories_id_fk" FOREIGN KEY ("sub_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "margin_rules" ADD CONSTRAINT "margin_rules_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "margin_rules" ADD CONSTRAINT "margin_rules_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_cdn_assets" ADD CONSTRAINT "media_cdn_assets_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "order_history_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "order_history_status_id_order_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."order_statuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_status_id_order_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."order_statuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_carrier_id_carriers_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_manuals" ADD CONSTRAINT "product_manuals_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_manuals" ADD CONSTRAINT "product_manuals_import_draft_id_supplier_import_drafts_id_fk" FOREIGN KEY ("import_draft_id") REFERENCES "public"."supplier_import_drafts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_pack_items" ADD CONSTRAINT "product_pack_items_pack_product_id_products_id_fk" FOREIGN KEY ("pack_product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_pack_items" ADD CONSTRAINT "product_pack_items_component_product_id_products_id_fk" FOREIGN KEY ("component_product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_supplier_links" ADD CONSTRAINT "product_supplier_links_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_supplier_links" ADD CONSTRAINT "product_supplier_links_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_supplier_links" ADD CONSTRAINT "product_supplier_links_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_videos" ADD CONSTRAINT "product_videos_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_sub_category_id_categories_id_fk" FOREIGN KEY ("sub_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_tax_rule_id_tax_rules_id_fk" FOREIGN KEY ("tax_rule_id") REFERENCES "public"."tax_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_margin_rule_id_margin_rules_id_fk" FOREIGN KEY ("margin_rule_id") REFERENCES "public"."margin_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_shipping_rule_id_shipping_rules_id_fk" FOREIGN KEY ("shipping_rule_id") REFERENCES "public"."shipping_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_default_supplier_id_suppliers_id_fk" FOREIGN KEY ("default_supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_warranty_id_product_warranties_id_fk" FOREIGN KEY ("warranty_id") REFERENCES "public"."product_warranties"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_condition_id_product_conditions_id_fk" FOREIGN KEY ("condition_id") REFERENCES "public"."product_conditions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rgpd_requests" ADD CONSTRAINT "rgpd_requests_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_csat_surveys" ADD CONSTRAINT "sav_csat_surveys_ticket_id_sav_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."sav_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_rma_returns" ADD CONSTRAINT "sav_rma_returns_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_rma_returns" ADD CONSTRAINT "sav_rma_returns_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_tickets" ADD CONSTRAINT "sav_tickets_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_tickets" ADD CONSTRAINT "sav_tickets_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_warranties" ADD CONSTRAINT "sav_warranties_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_warranties" ADD CONSTRAINT "sav_warranties_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sav_warranties" ADD CONSTRAINT "sav_warranties_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipping_rules" ADD CONSTRAINT "shipping_rules_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipping_rules" ADD CONSTRAINT "shipping_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_api_health" ADD CONSTRAINT "supplier_api_health_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_delta_snapshots" ADD CONSTRAINT "supplier_delta_snapshots_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_delta_snapshots" ADD CONSTRAINT "supplier_delta_snapshots_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_import_drafts" ADD CONSTRAINT "supplier_import_drafts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_import_drafts" ADD CONSTRAINT "supplier_import_drafts_imported_product_id_products_id_fk" FOREIGN KEY ("imported_product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_acc_accounts_type" ON "accounting_accounts" USING btree ("account_type","account_class");--> statement-breakpoint
CREATE INDEX "idx_acc_bank_lines_stmt" ON "accounting_bank_lines" USING btree ("statement_id","is_pointed");--> statement-breakpoint
CREATE INDEX "idx_acc_docs_status_cat" ON "accounting_documents" USING btree ("status","doc_category");--> statement-breakpoint
CREATE INDEX "idx_acc_docs_date" ON "accounting_documents" USING btree ("document_date");--> statement-breakpoint
CREATE INDEX "idx_acc_entries_journal_date" ON "accounting_entries" USING btree ("journal_code","entry_date");--> statement-breakpoint
CREATE INDEX "idx_acc_entries_account" ON "accounting_entries" USING btree ("account_number");--> statement-breakpoint
CREATE INDEX "idx_acc_entries_pointed" ON "accounting_entries" USING btree ("is_pointed","status");--> statement-breakpoint
CREATE INDEX "idx_acc_entries_order" ON "accounting_entries" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_ai_usage_created" ON "ai_usage_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_ai_usage_feature" ON "ai_usage_logs" USING btree ("feature");--> statement-breakpoint
CREATE INDEX "idx_ai_videos_status" ON "ai_video_projects" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_ai_videos_product" ON "ai_video_projects" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_attr_groups_active_sort" ON "attribute_groups" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE INDEX "idx_attr_values_group" ON "attribute_values" USING btree ("group_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_bg_jobs_status_priority" ON "background_jobs" USING btree ("status","priority","created_at");--> statement-breakpoint
CREATE INDEX "idx_bg_jobs_type" ON "background_jobs" USING btree ("job_type");--> statement-breakpoint
CREATE INDEX "idx_company_docs_section_type" ON "company_documents" USING btree ("section_id","doc_type");--> statement-breakpoint
CREATE INDEX "idx_cookie_consents_visitor" ON "cookie_consents" USING btree ("visitor_id");--> statement-breakpoint
CREATE INDEX "idx_cron_logs_mp_created" ON "cron_execution_logs" USING btree ("marketplace_code","created_at");--> statement-breakpoint
CREATE INDEX "idx_customers_email" ON "customers" USING btree ("email");--> statement-breakpoint
CREATE INDEX "idx_documents_order_id" ON "documents" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_ean_registry_product" ON "ean_registry" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_ean_registry_supplier" ON "ean_registry" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "idx_ext_scrape_drafts_domain" ON "external_scrape_drafts" USING btree ("site_domain");--> statement-breakpoint
CREATE INDEX "idx_ext_scrape_drafts_status" ON "external_scrape_drafts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_ext_scrape_logs_created" ON "external_scrape_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_loyalty_ledger_email" ON "loyalty_ledger" USING btree ("customer_email");--> statement-breakpoint
CREATE INDEX "idx_mp_push_jobs_module" ON "marketplace_push_jobs" USING btree ("module_code","created_at");--> statement-breakpoint
CREATE INDEX "idx_media_cdn_product_status" ON "media_cdn_assets" USING btree ("product_id","status");--> statement-breakpoint
CREATE INDEX "idx_mod_mappings_code_type" ON "module_mappings" USING btree ("module_code","mapping_type");--> statement-breakpoint
CREATE INDEX "idx_mod_mappings_local" ON "module_mappings" USING btree ("local_key");--> statement-breakpoint
CREATE INDEX "idx_order_history_order_id" ON "order_history" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_order_items_order_id" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_orders_customer_id" ON "orders" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_orders_status_created" ON "orders" USING btree ("status_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_page_views_created" ON "page_views" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_page_views_type" ON "page_views" USING btree ("page_type");--> statement-breakpoint
CREATE INDEX "idx_page_views_product" ON "page_views" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_product_images_prod_pos" ON "product_images" USING btree ("product_id","position");--> statement-breakpoint
CREATE INDEX "idx_product_reviews_prod_status" ON "product_reviews" USING btree ("product_id","status");--> statement-breakpoint
CREATE INDEX "idx_product_supplier_links_prod_id" ON "product_supplier_links" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_product_supplier_links_sup_sku" ON "product_supplier_links" USING btree ("supplier_id","supplier_sku");--> statement-breakpoint
CREATE INDEX "idx_product_variants_prod_id" ON "product_variants" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_product_videos_prod_id" ON "product_videos" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_products_active_draft" ON "products" USING btree ("is_active","is_draft");--> statement-breakpoint
CREATE INDEX "idx_products_category_id" ON "products" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "idx_products_sub_category_id" ON "products" USING btree ("sub_category_id");--> statement-breakpoint
CREATE INDEX "idx_products_brand_id" ON "products" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "idx_products_default_supplier_id" ON "products" USING btree ("default_supplier_id");--> statement-breakpoint
CREATE INDEX "idx_products_slug" ON "products" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_seo_audit_created" ON "seo_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_delta_snap_prod_sup" ON "supplier_delta_snapshots" USING btree ("product_id","supplier_id");--> statement-breakpoint
CREATE INDEX "idx_delta_snap_quarantine" ON "supplier_delta_snapshots" USING btree ("quarantined","synced_at");--> statement-breakpoint
CREATE INDEX "idx_supplier_import_drafts_sup_status" ON "supplier_import_drafts" USING btree ("supplier_id","status");--> statement-breakpoint
CREATE INDEX "idx_supplier_po_order" ON "supplier_purchase_orders" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_webhook_idemp_provider_time" ON "webhook_idempotency_events" USING btree ("provider","processed_at");