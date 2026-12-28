import { eq, inArray, isNotNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  languages,
  countries,
  employees,
  employeeLogs,
  companySettings,
  pdfTemplates,
  taxRules,
  shippingZones,
  carriers,
  carrierRanges,
  deliveryBadges,
  orderStatuses,
  aiSettings,
  categories,
  brands,
  suppliers,
  marginRules,
  products,
  productImages,
  productVariants,
  productSupplierLinks,
  customers,
  orders,
  orderItems,
  orderHistory,
  documents,
  modules,
  moduleLogs,
  productManuals,
  promotions,
  productStandards,
  newsletterSubscribers,
  cmsPages,
  footerLinks,
  attributeGroups,
  attributeValues,
  productFeatures,
  productFeatureValues,
  moduleMappings,
  companyDocSections,
  accountingAccounts,
  accountingJournals,
  productReviews,
  currencies,
  productWarranties,
  productConditions,
  type OrderLayoutBlock,
} from '../db/schema.ts';
import { CONNECTOR_REGISTRY } from './connectors.ts';
import { EU_VAT_RATES } from './carrierModulesAndVat.ts';
import { calculateProductPricing } from './pricing.ts';
import { FULL_ADMIN_PERMISSIONS } from '../middleware/auth.ts';
import { DEFAULT_STOREFRONT_CONFIG } from '../lib/storefrontThemes.ts';
import { DEFAULT_PDF_BLOCKS } from '../lib/pdfThemes.ts';
import {
  buildDirectSupplierSeedRecords,
  REMOVED_SUPPLIER_DB_CODES,
  REMOVED_SUPPLIER_MODULE_CODES,
} from './supplierCatalogRegistry.ts';
import crypto from 'crypto';

export const DEFAULT_ORDER_LAYOUT: OrderLayoutBlock[] = [
  { key: 'private_note', label: 'Note privée interne', zone: 'top', order: 1, visible: true },
  { key: 'order_items', label: 'Produits commandés (par emplacement de stockage) & Commandes Fournisseurs', zone: 'left', order: 1, visible: true },
  { key: 'order_status_history', label: 'Statut de la commande & Notifications client', zone: 'left', order: 2, visible: true },
  { key: 'customer_info', label: 'Client & Adresse de livraison', zone: 'right', order: 1, visible: true },
  { key: 'payment_info', label: 'Paiement, Géolocalisation IP & Score Risque', zone: 'right', order: 2, visible: true },
  { key: 'shipping_tracking', label: 'Transporteur & Suivi colis', zone: 'right', order: 3, visible: true },
  { key: 'shipping_labels', label: 'Étiquetage colis & Aide transporteur', zone: 'right', order: 4, visible: true },
  { key: 'order_documents', label: 'Documents PDF associés (Factures / BL / Avoirs)', zone: 'bottom', order: 1, visible: true },
];

let seedPromise: Promise<void> | null = null;

export interface ProductionInstallOptions {
  companyName: string;
  tradeName: string;
  email: string;
  phone?: string;
  siret?: string;
  vatNumber?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  countryIso?: string;
  website?: string;
  currency?: string;
  adminFirstName: string;
  adminLastName: string;
  adminEmail: string;
  adminPasswordHash: string;
  includeSampleData?: boolean;
}

export function isCleanProductionHost(): boolean {
  return process.env.SKIP_DEMO_SEED === 'true' || Boolean(process.env.POSTGRESQL_ADDON_URI);
}

export async function isProductionInstallerPending(): Promise<boolean> {
  if (!isCleanProductionHost()) {
    return false;
  }
  try {
    // Si l'installation a déjà été explicitement finalisée et verrouillée, ne jamais rouvrir l'assistant
    const compRows = await db
      .select({ ws: companySettings.workspaceModulesConfig })
      .from(companySettings)
      .limit(1);
    if ((compRows[0]?.ws as any)?._installation?.completed === true) {
      return false;
    }

    const existingLangs = await db.select({ id: languages.id }).from(languages).limit(1);
    if (existingLangs.length === 0) {
      return true;
    }

    // Vérifie qu'au moins un Super Administrateur actif dispose d'un mot de passe haché pour la connexion autonome
    const empRows = await db
      .select({
        id: employees.id,
        isSuperAdmin: employees.isSuperAdmin,
        isActive: employees.isActive,
        passwordHash: employees.passwordHash,
      })
      .from(employees);
    const hasConfiguredSuperAdmin = empRows.some(
      (e) => e.isSuperAdmin && e.isActive && Boolean(e.passwordHash && e.passwordHash.length > 0)
    );
    return !hasConfiguredSuperAdmin;
  } catch {
    // En mode production (Clever Cloud), si la table languages n'existe pas encore, l'installation est bien requise
    return true;
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const existingLangs = await db.select().from(languages).limit(1);
  if (existingLangs.length === 0) {
    // En production fraîche (Clever Cloud / SKIP_DEMO_SEED=true), on attend l'assistant d'installation /install
    if (isCleanProductionHost()) {
      console.log('Base PostgreSQL vierge détectée en mode production : en attente de l’assistant d’installation.');
      return;
    }
    await seedInitialCore();
  }
  // Always ensure newly added v2 tables & fields are populated idempotently
  await backfillUpgrades();
}

export async function runProductionInstallation(opts: ProductionInstallOptions): Promise<void> {
  const existingLangs = await db.select({ id: languages.id }).from(languages).limit(1);
  if (existingLangs.length === 0) {
    await seedInitialCore(opts);
  }
  // Crée le compte Super Administrateur réel AVANT backfillUpgrades (évite l'insertion d'employés fictifs)
  const existingAdmin = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.email, opts.adminEmail.trim().toLowerCase()))
    .limit(1);
  if (existingAdmin.length === 0) {
    await db.insert(employees).values({
      firstName: opts.adminFirstName.trim(),
      lastName: opts.adminLastName.trim(),
      email: opts.adminEmail.trim().toLowerCase(),
      passwordHash: opts.adminPasswordHash,
      requireLoginCredentials: false,
      sessionTimeoutMinutes: 480,
      roleName: 'Super Administrateur',
      isSuperAdmin: true,
      isActive: true,
      permissions: FULL_ADMIN_PERMISSIONS,
    });
  }
  await backfillUpgrades();
  // Enregistre la preuve d'installation verrouillée
  const compRows = await db.select().from(companySettings).limit(1);
  if (compRows.length > 0) {
    const curWs = (compRows[0].workspaceModulesConfig || {}) as Record<string, any>;
    await db
      .update(companySettings)
      .set({
        workspaceModulesConfig: {
          ...curWs,
          _installation: {
            completed: true,
            installedAt: new Date().toISOString(),
            installedBy: opts.adminEmail.trim().toLowerCase(),
            includeSampleData: Boolean(opts.includeSampleData),
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(companySettings.id, compRows[0].id));
  }
  seedPromise = Promise.resolve();
}

async function seedInitialCore(installOpts?: ProductionInstallOptions): Promise<void> {
  const isCleanProd = Boolean(installOpts);
  const year = new Date().getFullYear();
  const companyName = installOpts?.companyName?.trim() || 'NovaCommerce Distribution SAS';
  const tradeName = installOpts?.tradeName?.trim() || 'Logiciel e-commerce dropshipping';
  const vatNumber = installOpts?.vatNumber?.trim() || (isCleanProd ? '' : 'FR52894210547');

  // 1. Langues (10 langues configurables)
  await db.insert(languages).values([
    { isoCode: 'fr', name: 'Français', nativeName: 'Français', isDefault: true, isActive: true, sortOrder: 1 },
    { isoCode: 'en', name: 'Anglais', nativeName: 'English', isDefault: false, isActive: true, sortOrder: 2 },
    { isoCode: 'de', name: 'Allemand', nativeName: 'Deutsch', isDefault: false, isActive: true, sortOrder: 3 },
    { isoCode: 'es', name: 'Espagnol', nativeName: 'Español', isDefault: false, isActive: true, sortOrder: 4 },
    { isoCode: 'it', name: 'Italien', nativeName: 'Italiano', isDefault: false, isActive: true, sortOrder: 5 },
    { isoCode: 'tr', name: 'Turc', nativeName: 'Türkçe', isDefault: false, isActive: true, sortOrder: 6 },
    { isoCode: 'pt', name: 'Portugais', nativeName: 'Português', isDefault: false, isActive: false, sortOrder: 7 },
    { isoCode: 'nl', name: 'Néerlandais', nativeName: 'Nederlands', isDefault: false, isActive: false, sortOrder: 8 },
    { isoCode: 'pl', name: 'Polonais', nativeName: 'Polski', isDefault: false, isActive: false, sortOrder: 9 },
    { isoCode: 'ar', name: 'Arabe', nativeName: 'العربية', isDefault: false, isActive: false, sortOrder: 10 },
  ]);

  // 2. Société
  await db.insert(companySettings).values({
    companyName,
    tradeName,
    siret: installOpts?.siret?.trim() || (isCleanProd ? '' : '894 210 547 00024'),
    vatNumber,
    address: installOpts?.address?.trim() || (isCleanProd ? '' : '42 Avenue de la République'),
    postalCode: installOpts?.postalCode?.trim() || (isCleanProd ? '' : '75011'),
    city: installOpts?.city?.trim() || (isCleanProd ? '' : 'Paris'),
    countryIso: installOpts?.countryIso?.trim().toUpperCase() || 'FR',
    email: installOpts?.email?.trim() || 'contact@novacommerce-pro.fr',
    phone: installOpts?.phone?.trim() || (isCleanProd ? '' : '+33 1 84 60 12 90'),
    website: installOpts?.website?.trim() || (isCleanProd ? '' : 'https://novacommerce-pro.fr'),
    currency: installOpts?.currency?.trim().toUpperCase() || 'EUR',
    timezone: 'Europe/Paris',
    prepDelayMin: 1,
    prepDelayMax: 2,
    prepDelayUnit: 'jours ouvrés',
    showPrepOnProduct: true,
    showPrepOnCart: true,
    orderLayoutConfig: DEFAULT_ORDER_LAYOUT,
    logRetentionDays: 90,
    autoPurgeLogs: false,
  });

  // 3. Modèles PDF
  await db.insert(pdfTemplates).values([
    {
      type: 'purchase_order',
      name: 'Bon de commande',
      prefix: `CDE-${year}-`,
      nextNumber: isCleanProd ? 1 : 1001,
      accentColor: '#4338CA',
      headerText: 'Bon de commande client — Document émis à la réception de commande',
      legalMentions: 'Bon de commande valant confirmation d’enregistrement et récapitulatif des articles commandés.',
      footerText: companyName,
      showLogo: true,
      showVatBreakdown: true,
      isSystem: true,
      isActive: true,
    },
    {
      type: 'invoice',
      name: 'Facture client',
      prefix: `FA-${year}-`,
      nextNumber: isCleanProd ? 1 : 1042,
      accentColor: '#1D4ED8',
      headerText: 'Facture acquittée — Document officiel comptable',
      legalMentions: `${vatNumber ? `TVA intracommunautaire ${vatNumber}. ` : ''}En cas de retard de paiement, indemnité forfaitaire de 40 € pour frais de recouvrement.`,
      footerText: companyName,
      showLogo: true,
      showVatBreakdown: true,
      isSystem: true,
      isActive: true,
    },
    {
      type: 'delivery_slip',
      name: 'Bon de livraison',
      prefix: `BL-${year}-`,
      nextNumber: isCleanProd ? 1 : 2085,
      accentColor: '#0F766E',
      headerText: 'Bordereau de colisage et d’expédition',
      legalMentions: 'Veuillez vérifier l’état du colis en présence du transporteur avant signature.',
      footerText: `${tradeName} — Service client`,
      showLogo: true,
      showVatBreakdown: false,
      isActive: true,
    },
    {
      type: 'credit_slip',
      name: 'Avoir / Remboursement',
      prefix: `AV-${year}-`,
      nextNumber: isCleanProd ? 1 : 312,
      accentColor: '#B45309',
      headerText: 'Note de crédit client',
      legalMentions: 'Remboursement effectué sur le moyen de paiement d’origine sous 3 à 5 jours ouvrés.',
      footerText: `${companyName} — Service Comptabilité`,
      showLogo: true,
      showVatBreakdown: true,
      isActive: true,
    },
  ]);

  // 4. Taxes & TVA
  const insertedTaxes = await db
    .insert(taxRules)
    .values([
      { name: 'TVA Standard France (20%)', rate: 20, countryIso: 'FR', description: 'Taux normal applicable en France métropolitaine', isDefault: true, isActive: true },
      { name: 'TVA Réduite France (5,5%)', rate: 5.5, countryIso: 'FR', description: 'Produits de première nécessité et livres', isDefault: false, isActive: true },
      { name: 'TVA Allemagne (19%)', rate: 19, countryIso: 'DE', description: 'Mehrwertsteuer standard Allemagne (OSS UE)', isDefault: false, isActive: true },
      { name: 'TVA Espagne (21%)', rate: 21, countryIso: 'ES', description: 'IVA standard Espagne (OSS UE)', isDefault: false, isActive: true },
      { name: 'Exonération Export Hors UE (0%)', rate: 0, countryIso: 'INT', description: 'Ventes export hors Union Européenne', isDefault: false, isActive: true },
    ])
    .returning();

  const defaultTax = insertedTaxes[0];

  // 5. Zones d'expédition
  const insertedZones = await db
    .insert(shippingZones)
    .values([
      { name: 'France métropolitaine', countries: ['FR', 'MC'], isActive: true },
      { name: 'Union Européenne (Zone 1)', countries: ['BE', 'LU', 'DE', 'NL', 'ES', 'IT', 'PT'], isActive: true },
      { name: 'Europe hors UE', countries: ['CH', 'GB', 'NO'], isActive: true },
      { name: 'International', countries: ['US', 'CA', 'TR', 'AU'], isActive: true },
    ])
    .returning();

  // 6. Transporteurs & tranches
  const insertedCarriers = await db
    .insert(carriers)
    .values([
      {
        name: 'Colissimo Domicile Suivi',
        code: 'colissimo_home',
        delayText: 'Livraison suivie en 48h à 72h ouvrées',
        trackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
        billingMode: 'weight',
        handlingFeeHt: 0.8,
        freeShippingThreshold: 79,
        taxRuleId: defaultTax.id,
        minDays: 2,
        maxDays: 3,
        isActive: true,
      },
      {
        name: 'Lettre Suivie La Poste',
        code: 'lettre_suivie',
        delayText: 'Livraison boîte aux lettres sous 48h ouvrées (petits objets ≤ 3cm)',
        trackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
        billingMode: 'weight',
        handlingFeeHt: 0.2,
        freeShippingThreshold: 39,
        taxRuleId: defaultTax.id,
        minDays: 2,
        maxDays: 3,
        isActive: true,
      },
      {
        name: 'Chronopost Express 24h',
        code: 'chronopost_24h',
        delayText: 'Livraison express le lendemain avant 13h',
        trackingUrl: 'https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=@',
        billingMode: 'weight',
        handlingFeeHt: 1.5,
        freeShippingThreshold: 150,
        taxRuleId: defaultTax.id,
        minDays: 1,
        maxDays: 1,
        isActive: true,
      },
      {
        name: 'Mondial Relay Point Relais',
        code: 'mondial_relay',
        delayText: 'Livraison en point relais sous 3 à 5 jours',
        trackingUrl: 'https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=@',
        billingMode: 'price',
        handlingFeeHt: 0,
        freeShippingThreshold: 59,
        taxRuleId: defaultTax.id,
        minDays: 3,
        maxDays: 5,
        isActive: true,
      },
    ])
    .returning();

  await db.insert(carrierRanges).values([
    { carrierId: insertedCarriers[0].id, zoneId: insertedZones[0].id, minVal: 0, maxVal: 1, priceHt: 4.95 },
    { carrierId: insertedCarriers[0].id, zoneId: insertedZones[0].id, minVal: 1, maxVal: 5, priceHt: 7.5 },
    { carrierId: insertedCarriers[1].id, zoneId: insertedZones[0].id, minVal: 0, maxVal: 0.5, priceHt: 2.9 },
    { carrierId: insertedCarriers[2].id, zoneId: insertedZones[0].id, minVal: 0, maxVal: 2, priceHt: 10.9 },
    { carrierId: insertedCarriers[3].id, zoneId: insertedZones[0].id, minVal: 0, maxVal: 59, priceHt: 3.9 },
  ]);

  // 7. Badges délais
  await db.insert(deliveryBadges).values([
    {
      stockState: 'in_stock_internal',
      label: 'En stock — Expédition sous 24h',
      subLabel: 'Expédié depuis notre entrepôt de Paris',
      iconName: 'check_circle',
      color: '#16A34A',
      minDays: 1,
      maxDays: 2,
      isActive: true,
    },
    {
      stockState: 'low_stock',
      label: 'Dernières pièces en stock interne',
      subLabel: 'Expédition prioritaire sous 24h à 48h',
      iconName: 'clock',
      color: '#D97706',
      minDays: 1,
      maxDays: 3,
      isActive: true,
    },
    {
      stockState: 'supplier_virtual',
      label: 'Expédition directe fournisseur (5 à 8 jours)',
      subLabel: 'Stock partenaire vérifié en temps réel',
      iconName: 'truck',
      color: '#2563EB',
      minDays: 5,
      maxDays: 8,
      isActive: true,
    },
    {
      stockState: 'out_of_stock',
      label: 'En cours de réapprovisionnement',
      subLabel: 'Indisponible temporairement',
      iconName: 'alert_circle',
      color: '#DC2626',
      minDays: 12,
      maxDays: 18,
      isActive: true,
    },
  ]);

  // 8. Statuts de commandes avec couleur de fond + couleur de texte
  const insertedStatuses = await db
    .insert(orderStatuses)
    .values([
      {
        code: 'awaiting_payment',
        name: 'En attente de paiement',
        color: '#F1F5F9',
        textColor: '#334155',
        isValid: false,
        isPaid: false,
        allowInvoicePdf: false,
        pdfTemplateType: 'none',
        sendEmail: true,
        emailSubject: 'Votre commande {order_ref} est en attente de règlement',
        sortOrder: 1,
      },
      {
        code: 'payment_accepted',
        name: 'Paiement accepté',
        color: '#DCFCE7',
        textColor: '#166534',
        isValid: true,
        isPaid: true,
        allowInvoicePdf: true,
        pdfTemplateType: 'purchase_order',
        sendEmail: true,
        emailSubject: 'Confirmation et bon de commande {order_ref}',
        sortOrder: 2,
      },
      {
        code: 'in_preparation',
        name: 'En cours de préparation',
        color: '#DBEAFE',
        textColor: '#1E40AF',
        isValid: true,
        isPaid: true,
        allowInvoicePdf: true,
        allowDeliveryPdf: true,
        pdfTemplateType: 'delivery_slip',
        sendEmail: false,
        sortOrder: 3,
      },
      {
        code: 'supplier_dispatched',
        name: 'Transmise au fournisseur dropshipping',
        color: '#EDE9FE',
        textColor: '#5B21B6',
        isValid: true,
        isPaid: true,
        allowInvoicePdf: true,
        pdfTemplateType: 'none',
        sendEmail: false,
        sortOrder: 4,
      },
      {
        code: 'shipped',
        name: 'Expédiée — Colis en transit',
        color: '#E0F2FE',
        textColor: '#075985',
        isValid: true,
        isPaid: true,
        isShipped: true,
        allowInvoicePdf: true,
        allowDeliveryPdf: true,
        pdfTemplateType: 'delivery_slip',
        sendEmail: true,
        emailSubject: 'Votre colis pour la commande {order_ref} a été expédié',
        sortOrder: 5,
      },
      {
        code: 'delivered',
        name: 'Livrée',
        color: '#BBF7D0',
        textColor: '#14532D',
        isValid: true,
        isPaid: true,
        isShipped: true,
        isDelivered: true,
        allowInvoicePdf: true,
        allowDeliveryPdf: true,
        pdfTemplateType: 'none',
        sendEmail: true,
        emailSubject: 'Votre commande {order_ref} a bien été livrée',
        sortOrder: 6,
      },
      {
        code: 'cancelled',
        name: 'Annulée / Remboursée',
        color: '#FEE2E2',
        textColor: '#991B1B',
        isValid: false,
        isPaid: false,
        pdfTemplateType: 'credit_slip',
        sendEmail: true,
        emailSubject: 'Annulation de votre commande {order_ref}',
        sortOrder: 7,
      },
    ])
    .returning();

  // 9. Paramétrage IA
  await db.insert(aiSettings).values({
    defaultModel: 'gemini-4-hydrogen',
    thinkingLevel: 'LOW',
    editorialTone: 'Professionnel, clair, précis et orienté conversion e-commerce',
    autoTranslateLangs: ['en', 'de', 'es', 'it', 'tr'],
    autoSeoOnImport: true,
  });

  if (!isCleanProd || installOpts?.includeSampleData) {
    // 10. Catégories
    const insertedCats = await db
      .insert(categories)
      .values([
        { name: 'Objets Connectés', slug: 'objets-connectes', description: 'Montres connectées et accessoires intelligents.', sortOrder: 1 },
        { name: 'Audio & Hi-Fi', slug: 'audio-hifi', description: 'Écouteurs sans fil ANC, casques et enceintes.', sortOrder: 2 },
        { name: 'Charge & Énergie', slug: 'charge-energie', description: 'Chargeurs rapides GaN et câbles USB-C.', sortOrder: 3 },
        { name: 'Éclairage & Bureau', slug: 'eclairage-bureau', description: 'Lampes LED architecturales et accessoires.', sortOrder: 4 },
      ])
      .returning();

    // 11. Marques
    const insertedBrands = await db
      .insert(brands)
      .values([
        { name: 'ChronoTech', slug: 'chronotech', description: 'Horlogerie connectée haute précision', website: 'https://chronotech.example' },
        { name: 'Auralis Audio', slug: 'auralis-audio', description: 'Acoustique nomade et réduction de bruit active', website: 'https://auralis.example' },
        { name: 'VoltGaN', slug: 'voltgan', description: 'Alimentation rapide nitrure de gallium', website: 'https://voltgan.example' },
        { name: 'LumiArc', slug: 'lumiarc', description: 'Luminaires architecturaux LED basse consommation', website: 'https://lumiarc.example' },
      ])
      .returning();

    // 12. Fournisseurs
    const insertedSuppliers = await db
      .insert(suppliers)
      .values([
        { name: 'Dépôt Interne', code: 'depot_interne', type: 'internal', currency: 'EUR', defaultLeadTimeDays: 1, defaultBufferStock: 0, defaultShippingCostHt: 0 },
        { name: 'Sunsky Online', code: 'sunsky_online', type: 'dropshipping', website: 'https://www.sunsky-online.com', currency: 'USD', defaultLeadTimeDays: 4, defaultBufferStock: 5, defaultShippingCostHt: 5.5, moduleCode: 'sunsky_online' },
        { name: 'BigBuy Europe', code: 'bigbuy_eu', type: 'dropshipping', website: 'https://www.bigbuy.eu/fr/', currency: 'EUR', defaultLeadTimeDays: 3, defaultBufferStock: 4, defaultShippingCostHt: 6.2, moduleCode: 'bigbuy_dropshipping' },
      ])
      .returning();

    // 13. Règles de marge
    const insertedRules = await db
      .insert(marginRules)
      .values([
        { name: 'Marge Standard Catalogue (+55% arrondi .90)', priority: 10, calcType: 'percentage', value: 55, includeSupplierShipping: true, roundingRule: '0.90' },
        { name: 'High-Tech Sunsky — Port inclus livraison offerte (+42%)', priority: 5, calcType: 'percentage', value: 42, supplierId: insertedSuppliers[1].id, includeSupplierShipping: true, freeShippingByAddingCost: true, roundingRule: '0.99' },
      ])
      .returning();

    const p1Price = calculateProductPricing({
      purchasePriceHt: 68.5, supplierShippingCostHt: 5.5, taxRate: 20, calcType: 'percentage', ruleValue: 42, includeSupplierShipping: true, freeShippingByAddingCost: true, roundingRule: '0.99',
    });
    const p2Price = calculateProductPricing({
      purchasePriceHt: 34.0, supplierShippingCostHt: 4.5, taxRate: 20, calcType: 'percentage', ruleValue: 55, includeSupplierShipping: true, freeShippingByAddingCost: false, roundingRule: '0.90',
    });
    const p3Price = calculateProductPricing({
      purchasePriceHt: 21.5, supplierShippingCostHt: 3.9, taxRate: 20, calcType: 'percentage', ruleValue: 55, includeSupplierShipping: true, freeShippingByAddingCost: true, roundingRule: '0.90',
    });
    const p4Price = calculateProductPricing({
      purchasePriceHt: 29.0, supplierShippingCostHt: 6.2, taxRate: 20, calcType: 'coefficient', ruleValue: 2.1, includeSupplierShipping: false, freeShippingByAddingCost: false, roundingRule: '0.90',
    });

    const insertedProducts = await db
      .insert(products)
      .values([
        {
          sku: 'CT-WATCH-PRO-44', ean13: '3760284910012', name: 'Montre Connectée Titane ChronoTech Pro 44mm', slug: 'montre-connectee-titane-chronotech-pro-44mm',
          shortDescription: 'Écran AMOLED 1.96", GPS double bande, boîtier titane brossé, autonomie 12 jours.',
          description: 'La ChronoTech Pro 44mm associe un boîtier en alliage de titane ultra-léger à un capteur cardiaque optique de dernière génération.',
          metaTitle: 'Montre Connectée Titane ChronoTech Pro 44mm', metaDescription: 'Montre connectée titane GPS & AMOLED.',
          categoryId: insertedCats[0].id, brandId: insertedBrands[0].id, taxRuleId: defaultTax.id, marginRuleId: insertedRules[1].id, defaultSupplierId: insertedSuppliers[1].id,
          purchasePriceHt: 68.5, supplierShippingCostHt: 5.5, includeShippingInPrice: true, ...p1Price,
          internalStock: 4, virtualStock: 145, bufferStock: 5, depotLocation: 'Allée A · Rayon 2 · Casier 14',
          supplierWarehouseStocks: [
            { countryCode: 'FR', label: 'Entrepôt France', stock: 18, leadTimeDays: 2 },
            { countryCode: 'DE', label: 'Entrepôt Allemagne', stock: 35, leadTimeDays: 3 },
            { countryCode: 'CN', label: 'Entrepôt Chine', stock: 92, leadTimeDays: 7 },
          ],
          hasVariants: true, sourceModule: 'sunsky_online', externalProductId: 'S-SW-4409',
        },
        {
          sku: 'AUR-ANC-PRO-02', ean13: '3760284910029', name: 'Écouteurs Sans Fil Auralis ANC Pro — 45 dB', slug: 'ecouteurs-sans-fil-auralis-anc-pro',
          shortDescription: 'Réduction active du bruit hybride 45 dB, Bluetooth 5.4 multipoint.',
          description: 'Immersion sonore haute définition avec 6 microphones antibruit et boîtier charge sans fil 36h.',
          metaTitle: 'Écouteurs Sans Fil Auralis ANC Pro 45 dB', metaDescription: 'Écouteurs Bluetooth ANC 45 dB.',
          categoryId: insertedCats[1].id, brandId: insertedBrands[1].id, taxRuleId: defaultTax.id, marginRuleId: insertedRules[0].id, defaultSupplierId: insertedSuppliers[1].id,
          purchasePriceHt: 34.0, supplierShippingCostHt: 4.5, ...p2Price,
          internalStock: 0, virtualStock: 210, bufferStock: 8, depotLocation: 'Non stocké (Dropshipping direct)',
          supplierWarehouseStocks: [
            { countryCode: 'DE', label: 'Entrepôt Allemagne', stock: 40, leadTimeDays: 4 },
            { countryCode: 'CN', label: 'Entrepôt Chine', stock: 170, leadTimeDays: 7 },
          ],
          hasVariants: true, sourceModule: 'sunsky_online', externalProductId: 'S-BT-8821',
        },
        {
          sku: 'VG-GAN-100W-4P', ean13: '3760284910036', name: 'Chargeur Rapide GaN 100W 4 Ports USB-C + Câble 2m', slug: 'chargeur-rapide-gan-100w-4-ports-usb-c',
          shortDescription: 'Technologie GaN III compacte, 3x USB-C + 1x USB-A, câble tressé 100W inclus.',
          description: 'Un seul chargeur ultra-compact pour PC portable, tablette et smartphone.',
          metaTitle: 'Chargeur Rapide GaN 100W 4 Ports USB-C', metaDescription: 'Chargeur GaN 100W PD 3.0.',
          categoryId: insertedCats[2].id, brandId: insertedBrands[2].id, taxRuleId: defaultTax.id, marginRuleId: insertedRules[0].id, defaultSupplierId: insertedSuppliers[0].id,
          purchasePriceHt: 21.5, supplierShippingCostHt: 3.9, includeShippingInPrice: true, ...p3Price,
          internalStock: 38, virtualStock: 320, bufferStock: 10, depotLocation: 'Allée B · Rayon 1 · Bac 03',
          hasVariants: false,
        },
        {
          sku: 'LA-DESK-ALU-01', ean13: '3760284910043', name: 'Lampe de Bureau LED Architecturale LumiArc', slug: 'lampe-bureau-led-architecturale-lumiarc',
          shortDescription: 'Indice IRC > 95, variateur tactile 5 températures, aluminium anodisé.',
          description: 'Éclairage sans scintillement haute fidélité chromatique pour bureau et studio.',
          metaTitle: 'Lampe de Bureau LED Architecturale LumiArc', metaDescription: 'Lampe LED aluminium anodisé IRC 95.',
          categoryId: insertedCats[3].id, brandId: insertedBrands[3].id, taxRuleId: defaultTax.id, marginRuleId: insertedRules[0].id, defaultSupplierId: insertedSuppliers[2].id,
          purchasePriceHt: 29.0, supplierShippingCostHt: 6.2, ...p4Price,
          internalStock: 12, virtualStock: 64, bufferStock: 4, depotLocation: 'Allée C · Zone Éclairage · Étagère 4',
          hasVariants: false,
        },
      ])
      .returning();

    await db.insert(productImages).values([
      { productId: insertedProducts[0].id, url: '/src/assets/images/product_smartwatch_pro_1796414360048.jpg', metaTitle: 'Montre connectée titane ChronoTech Pro 44mm', altText: 'Montre connectée titane', isCover: true, position: 1 },
      { productId: insertedProducts[1].id, url: '/src/assets/images/product_earbuds_anc_1796414359949.jpg', metaTitle: 'Écouteurs sans fil Auralis ANC Pro', altText: 'Écouteurs Bluetooth ANC', isCover: true, position: 1 },
      { productId: insertedProducts[2].id, url: '/src/assets/images/product_gan_charger_1796414361139.jpg', metaTitle: 'Chargeur rapide GaN 100W 4 ports USB-C', altText: 'Chargeur GaN 100W', isCover: true, position: 1 },
      { productId: insertedProducts[3].id, url: '/src/assets/images/product_desk_lamp_1796414362668.jpg', metaTitle: 'Lampe de bureau LED LumiArc aluminium', altText: 'Lampe LED bureau', isCover: true, position: 1 },
    ]);

    const insertedVariants = await db
      .insert(productVariants)
      .values([
        { productId: insertedProducts[0].id, sku: 'CT-WATCH-PRO-44-BLK', ean13: '3760284910111', label: 'Noir Titane — 44mm', attributes: { Couleur: 'Noir Titane', Boîtier: '44mm' }, purchasePriceHt: 68.5, supplierShippingCostHt: 5.5, salePriceHt: p1Price.salePriceHt, salePriceTtc: p1Price.salePriceTtc, internalStock: 4, virtualStock: 92, bufferStock: 5, stockActivationMode: 'internal_or_virtual', isDefault: true },
        { productId: insertedProducts[0].id, sku: 'CT-WATCH-PRO-46-SLV', ean13: '3760284910128', label: 'Argent Titane — 46mm', attributes: { Couleur: 'Argent Titane', Boîtier: '46mm' }, purchasePriceHt: 73.0, supplierShippingCostHt: 5.5, salePriceHt: 112.49, salePriceTtc: 134.99, internalStock: 0, virtualStock: 53, bufferStock: 5, stockActivationMode: 'virtual_only', isDefault: false },
      ])
      .returning();

    await db.insert(productSupplierLinks).values([
      { productId: insertedProducts[0].id, variantId: insertedVariants[0].id, supplierId: insertedSuppliers[1].id, supplierSku: 'S-SW-4409-BLK', supplierProductUrl: 'https://www.sunsky-online.com/p/S-SW-4409', purchasePriceHt: 68.5, shippingCostHt: 5.5, virtualStock: 92, bufferStock: 5, leadTimeDays: 6, isPrimary: true },
    ]);

    if (!isCleanProd) {
      const insertedCustomers = await db
        .insert(customers)
        .values([
          { firstName: 'Claire', lastName: 'Moreau', email: 'claire.moreau@exemple.fr', phone: '+33 6 12 45 78 90', marketplaceSource: 'boutique_directe', address: '18 Rue des Lilas', postalCode: '69003', city: 'Lyon', countryIso: 'FR' },
          { firstName: 'Julien', lastName: 'Lefèvre', email: 'j.lefevre-amz@marketplace.amazon.fr', phone: '+33 6 44 21 09 33', marketplaceSource: 'amazon', marketplaceCustomerId: 'AMZ-FR-994812', address: '7 Boulevard Victor Hugo', postalCode: '31000', city: 'Toulouse', countryIso: 'FR' },
        ])
        .returning();

      const insertedOrders = await db
        .insert(orders)
        .values([
          {
            reference: 'CDE-2026-0001', customerId: insertedCustomers[0].id, marketplaceSource: 'boutique_directe', statusId: insertedStatuses[1].id, carrierId: insertedCarriers[0].id,
            subtotalHt: p1Price.salePriceHt + p3Price.salePriceHt, shippingHt: 0, taxTotal: Number(((p1Price.salePriceHt + p3Price.salePriceHt) * 0.2).toFixed(2)),
            totalTtc: Number((p1Price.salePriceTtc + p3Price.salePriceTtc).toFixed(2)), costTotalHt: 95.5, estimatedMarginHt: 59.4,
            shippingAddress: { firstName: 'Claire', lastName: 'Moreau', address1: '18 Rue des Lilas', postalCode: '69003', city: 'Lyon', countryIso: 'FR', phone: '+33 6 12 45 78 90' },
            billingAddress: { firstName: 'Claire', lastName: 'Moreau', address1: '18 Rue des Lilas', postalCode: '69003', city: 'Lyon', countryIso: 'FR' },
            internalNote: 'Commande prioritaire : vérifier la gravure du boîtier avant expédition.',
          },
        ])
        .returning();

      await db.insert(orderItems).values([
        { orderId: insertedOrders[0].id, productId: insertedProducts[2].id, supplierId: insertedSuppliers[0].id, sku: 'VG-GAN-100W-4P', productName: insertedProducts[2].name, quantity: 1, unitPriceHt: p3Price.salePriceHt, unitPriceTtc: p3Price.salePriceTtc, unitCostHt: 21.5, taxRate: 20, stockSource: 'internal', supplierOrderRef: 'DEPOT-PAR-0841', supplierOrderStatus: 'stock_interne_pret' },
      ]);

      await db.insert(orderHistory).values([
        { orderId: insertedOrders[0].id, statusId: insertedStatuses[1].id, statusName: insertedStatuses[1].name, comment: 'Paiement validé.', emailSent: true, pdfAttached: 'invoice', createdBy: 'Système' },
      ]);
    }
  } else {
    // Installation production vierge : 1 dépôt interne + 1 règle de marge par défaut uniquement
    await db.insert(suppliers).values([
      { name: 'Dépôt Interne', code: 'depot_interne', type: 'internal', currency: 'EUR', defaultLeadTimeDays: 1, defaultBufferStock: 0, defaultShippingCostHt: 0 },
    ]);
    await db.insert(marginRules).values([
      { name: 'Marge Standard Catalogue (+50% arrondi .90)', priority: 10, calcType: 'percentage', value: 50, includeSupplierShipping: true, roundingRule: '0.90' },
    ]);
  }

  const moduleRows = Object.values(CONNECTOR_REGISTRY).map((def) => {
    const isPayment = def.category.startsWith('payment_');
    return {
      code: def.code,
      name: def.name,
      category: def.category,
      version: def.version,
      latestVersion: def.latestVersion,
      author: def.author,
      description: def.description,
      capabilities: def.capabilities,
      isInstalled: isPayment ? true : ['sunsky_online', 'amazon_sp_api'].includes(def.code),
      isEnabled: isPayment ? false : !isCleanProd && def.code === 'sunsky_online',
      config: def.defaultConfig || {},
      webhookUrl: `/api/webhooks/modules/${def.code}`,
      lastSyncStatus: 'jamais',
    };
  });
  await db.insert(modules).values(moduleRows);
  await db.insert(moduleLogs).values([{ moduleCode: 'sunsky_online', level: 'info', action: 'init', message: 'Module Sunsky Online initialisé.' }]);
}

async function backfillUpgrades(): Promise<void> {
  // 1. Backfill orderLayoutConfig & default workspace modules config on companySettings
  const compRows = await db.select().from(companySettings).limit(1);
  if (compRows.length > 0 && (!compRows[0].orderLayoutConfig || compRows[0].orderLayoutConfig.length === 0)) {
    await db
      .update(companySettings)
      .set({
        orderLayoutConfig: DEFAULT_ORDER_LAYOUT,
        workspaceModulesConfig: {
          email: { senderName: 'Service Client NovaCommerce', signature: 'L’équipe NovaCommerce Distribution', autoArchiveDays: 60 },
          planning: { defaultView: 'semaine', workingHours: '09:00-18:00', remindersEnabled: true },
          sav: { slaResponseHours: 24, autoReplyEnabled: true, categories: ['Colis en retard', 'Produit endommagé', 'Retour / Remboursement', 'Facturation'] },
        },
      })
      .where(eq(companySettings.id, compRows[0].id));
  }

  // 2. Backfill countries
  const existingCountries = await db.select().from(countries).limit(1);
  if (existingCountries.length === 0) {
    const zones = await db.select().from(shippingZones);
    const frZone = zones.find((z) => z.name.includes('France'))?.id ?? zones[0]?.id ?? null;
    const euZone = zones.find((z) => z.name.includes('Union Européenne'))?.id ?? zones[0]?.id ?? null;
    const extEuZone = zones.find((z) => z.name.includes('hors UE'))?.id ?? zones[0]?.id ?? null;
    const intlZone = zones.find((z) => z.name.includes('International'))?.id ?? zones[0]?.id ?? null;

    await db.insert(countries).values([
      { isoCode: 'FR', name: 'France', zoneId: frZone, shippingAllowed: true, isActive: true },
      { isoCode: 'BE', name: 'Belgique', zoneId: euZone, shippingAllowed: true, isActive: true },
      { isoCode: 'LU', name: 'Luxembourg', zoneId: euZone, shippingAllowed: true, isActive: true },
      { isoCode: 'DE', name: 'Allemagne', zoneId: euZone, shippingAllowed: true, isActive: true },
      { isoCode: 'ES', name: 'Espagne', zoneId: euZone, shippingAllowed: true, isActive: true },
      { isoCode: 'IT', name: 'Italie', zoneId: euZone, shippingAllowed: true, isActive: true },
      { isoCode: 'PT', name: 'Portugal', zoneId: euZone, shippingAllowed: true, isActive: true },
      { isoCode: 'NL', name: 'Pays-Bas', zoneId: euZone, shippingAllowed: true, isActive: true },
      { isoCode: 'CH', name: 'Suisse', zoneId: extEuZone, shippingAllowed: true, isActive: true },
      { isoCode: 'GB', name: 'Royaume-Uni', zoneId: extEuZone, shippingAllowed: true, isActive: true },
      { isoCode: 'TR', name: 'Turquie', zoneId: intlZone, shippingAllowed: false, isActive: true },
      { isoCode: 'US', name: 'États-Unis', zoneId: intlZone, shippingAllowed: false, isActive: false },
    ]);
  }

  // 3. Backfill subcategories if none exist yet
  const existingSubCats = await db.select().from(categories).where(isNotNull(categories.parentId)).limit(1);
  if (existingSubCats.length === 0) {
    const allCats = await db.select().from(categories);
    const catWear = allCats.find((c) => c.slug === 'objets-connectes');
    const catAudio = allCats.find((c) => c.slug === 'audio-hifi');
    const catCharge = allCats.find((c) => c.slug === 'charge-energie');
    const subRows: any[] = [];
    if (catWear) {
      subRows.push({ parentId: catWear.id, name: 'Montres GPS & Sport', slug: 'montres-gps-sport', description: 'Montres connectées GPS multisports.', sortOrder: 10 });
      subRows.push({ parentId: catWear.id, name: 'Bracelets & Accessoires', slug: 'bracelets-accessoires-montres', description: 'Bracelets titane, silicone et chargeurs.', sortOrder: 11 });
    }
    if (catAudio) {
      subRows.push({ parentId: catAudio.id, name: 'Écouteurs ANC Bluetooth', slug: 'ecouteurs-anc-bluetooth', description: 'Écouteurs sans fil à réduction de bruit active.', sortOrder: 12 });
    }
    if (catCharge) {
      subRows.push({ parentId: catCharge.id, name: 'Chargeurs GaN Haute Puissance', slug: 'chargeurs-gan-haute-puissance', description: 'Chargeurs secteur 65W à 140W.', sortOrder: 13 });
    }
    if (subRows.length > 0) {
      await db.insert(categories).values(subRows);
    }
  }

  // 4. Backfill employees & initial audit logs
  const existingEmps = await db.select().from(employees).limit(1);
  if (existingEmps.length === 0) {
    await db.insert(employees).values([
      {
        firstName: 'Administrateur',
        lastName: 'Principal',
        email: 'promocaz@gmail.com',
        roleName: 'Super Administrateur',
        isSuperAdmin: true,
        isActive: true,
        permissions: FULL_ADMIN_PERMISSIONS,
      },
      {
        firstName: 'Sophie',
        lastName: 'Marchand',
        email: 'sophie.logistique@novacommerce-pro.fr',
        roleName: 'Responsable Commandes & Logistique',
        isSuperAdmin: false,
        isActive: true,
        permissions: {
          catalog: { read: true, write: false, delete: false },
          orders: { read: true, write: true, delete: false },
          customers: { read: true, write: true, delete: false },
          documents: { read: true, write: true, delete: false },
          suppliers: { read: true, write: false, delete: false },
          modules: { read: true, write: false, delete: false },
          settings: { read: false, write: false, delete: false },
        },
      },
      {
        firstName: 'Lucas',
        lastName: 'Bernard',
        email: 'lucas.catalogue@novacommerce-pro.fr',
        roleName: 'Gestionnaire Catalogue & Import',
        isSuperAdmin: false,
        isActive: true,
        permissions: {
          catalog: { read: true, write: true, delete: false },
          orders: { read: true, write: false, delete: false },
          customers: { read: false, write: false, delete: false },
          documents: { read: false, write: false, delete: false },
          suppliers: { read: true, write: true, delete: false },
          modules: { read: true, write: false, delete: false },
          settings: { read: false, write: false, delete: false },
        },
      },
    ]);

    await db.insert(employeeLogs).values([
      {
        employeeEmail: 'promocaz@gmail.com',
        employeeName: 'Administrateur Principal',
        roleName: 'Super Administrateur',
        action: 'create',
        resource: 'Système RBAC',
        details: 'Initialisation des rôles employés, droits Lecture/Écriture/Suppression et journal d’audit.',
      },
    ]);
  }

  // 5. Backfill documents from existing orders
  const existingDocs = await db.select().from(documents).limit(1);
  if (existingDocs.length === 0) {
    const allOrders = await db.select().from(orders);
    const docsToInsert: any[] = [];
    let invIdx = 1042;
    let blIdx = 2085;
    for (const o of allOrders) {
      docsToInsert.push({
        type: 'invoice',
        number: `FA-2026-${invIdx++}`,
        orderId: o.id,
        customerId: o.customerId,
        status: 'payee',
        totalHt: o.subtotalHt + o.shippingHt,
        taxTotal: o.taxTotal,
        totalTtc: o.totalTtc,
        notes: `Facture générée automatiquement pour la commande ${o.reference}`,
      });
      if (o.trackingNumber) {
        docsToInsert.push({
          type: 'delivery_slip',
          number: `BL-2026-${blIdx++}`,
          orderId: o.id,
          customerId: o.customerId,
          status: 'emise',
          totalHt: o.subtotalHt,
          taxTotal: o.taxTotal,
          totalTtc: o.totalTtc,
          notes: `Bon de livraison associé au suivi ${o.trackingNumber}`,
        });
      }
    }
    if (docsToInsert.length > 0) {
      await db.insert(documents).values(docsToInsert);
    }
  }

  // 6. Ensure order status bg/text colors have clean contrast if legacy dark colors exist
  const allStatuses = await db.select().from(orderStatuses);
  const paletteMap: Record<string, { bg: string; fg: string }> = {
    awaiting_payment: { bg: '#F1F5F9', fg: '#334155' },
    payment_accepted: { bg: '#DCFCE7', fg: '#166534' },
    in_preparation: { bg: '#DBEAFE', fg: '#1E40AF' },
    supplier_dispatched: { bg: '#EDE9FE', fg: '#5B21B6' },
    shipped: { bg: '#E0F2FE', fg: '#075985' },
    delivered: { bg: '#BBF7D0', fg: '#14532D' },
    cancelled: { bg: '#FEE2E2', fg: '#991B1B' },
  };
  for (const st of allStatuses) {
    if (st.textColor === '#1E3A8A' && paletteMap[st.code] && st.color !== paletteMap[st.code].bg) {
      await db
        .update(orderStatuses)
        .set({ color: paletteMap[st.code].bg, textColor: paletteMap[st.code].fg })
        .where(eq(orderStatuses.id, st.id));
    }
  }

  // 7. Ensure Lettre Suivie carrier exists for parcel labeling helper
  const existingLettre = await db.select().from(carriers).where(eq(carriers.code, 'lettre_suivie')).limit(1);
  if (existingLettre.length === 0) {
    await db.insert(carriers).values({
      name: 'Lettre Suivie La Poste',
      code: 'lettre_suivie',
      delayText: 'Livraison boîte aux lettres sous 48h (épaisseur max 3 cm)',
      trackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=@',
      billingMode: 'weight',
      handlingFeeHt: 0.2,
      freeShippingThreshold: 39,
      minDays: 2,
      maxDays: 3,
      isActive: true,
    });
  }

  // 8. Backfill v3: RGPD, Storefront Config, Contact Presets on companySettings
  const freshComp = await db.select().from(companySettings).limit(1);
  if (freshComp.length > 0) {
    const c = freshComp[0];
    const patch: Record<string, any> = {};
    if (!c.rgpdSettings || Object.keys(c.rgpdSettings).length === 0) {
      patch.rgpdSettings = {
        enabled: true,
        dpoName: 'Délégué à la Protection des Données — NovaCommerce',
        dpoEmail: 'dpo@novacommerce-pro.fr',
        dpoAddress: '42 Avenue de la République, 75011 Paris, France',
        cookieBannerEnabled: true,
        cookieBannerTitle: 'Gestion de vos préférences de confidentialité (RGPD)',
        cookieBannerText: 'Nous utilisons des cookies essentiels au fonctionnement du panier et, avec votre accord, des cookies de mesure d’audience et de personnalisation.',
        acceptAllLabel: 'Tout accepter',
        refuseAllLabel: 'Tout refuser',
        customizeLabel: 'Personnaliser',
        retentionOrdersYears: 10,
        retentionInactiveMonths: 36,
        retentionNewsletterMonths: 36,
        checkoutConsentText: 'J’accepte la politique de confidentialité et le traitement de mes données pour l’exécution de ma commande (RGPD UE 2016/679).',
        allowSelfExport: true,
        allowSelfErasureRequest: true,
        privacyPolicySlug: 'politique-confidentialite-rgpd',
      };
    }
    if (!c.storefrontConfig || Object.keys(c.storefrontConfig).length === 0) {
      patch.storefrontConfig = DEFAULT_STOREFRONT_CONFIG;
    }
    if (!c.contactConfig || Object.keys(c.contactConfig).length === 0) {
      patch.contactConfig = {
        enabled: true,
        recipientEmail: c.email || 'contact@novacommerce-pro.fr',
        introText: 'Besoin d’aide concernant une commande ou un produit ? Sélectionnez votre commande, les articles concernés et un modèle de message pour une réponse rapide.',
        allowOrderSelection: true,
        allowProductSelection: true,
        templates: [
          {
            key: 'order_tracking',
            label: 'Suivi de ma commande / Délai de livraison',
            subject: 'Question sur la livraison de ma commande {order_ref}',
            body: 'Bonjour,\n\nJe souhaite connaître l’état d’avancement et la date estimée de livraison pour ma commande {order_ref}.\n\nMerci d’avance.',
            isActive: true,
          },
          {
            key: 'damaged_product',
            label: 'Produit reçu endommagé ou non conforme',
            subject: 'Signalement produit endommagé — Commande {order_ref}',
            body: 'Bonjour,\n\nL’un des articles de ma commande {order_ref} ({products}) est arrivé endommagé ou non conforme. Pouvez-vous m’indiquer la procédure d’échange ou de remboursement ?\n\nCordialement.',
            isActive: true,
          },
          {
            key: 'return_refund',
            label: 'Demande de retour / Droit de rétractation (14 jours)',
            subject: 'Demande de retour — Commande {order_ref}',
            body: 'Bonjour,\n\nJe souhaite exercer mon droit de rétractation pour les articles sélectionnés de la commande {order_ref} ({products}). Merci de me transmettre l’étiquette et l’adresse de retour.\n\nCordialement.',
            isActive: true,
          },
          {
            key: 'manual_help',
            label: 'Notice d’utilisation / Aide technique produit',
            subject: 'Aide technique & notice — {products}',
            body: 'Bonjour,\n\nJ’ai besoin d’une assistance technique ou du mode d’emploi en français pour l’article suivant : {products}.\n\nMerci.',
            isActive: true,
          },
          {
            key: 'invoice_request',
            label: 'Demande de facture ou modification coordonnées',
            subject: 'Facture PDF — Commande {order_ref}',
            body: 'Bonjour,\n\nPourriez-vous me renvoyer la facture PDF pour la commande {order_ref} ?\n\nMerci.',
            isActive: true,
          },
        ],
      };
    }
    if (Object.keys(patch).length > 0) {
      await db.update(companySettings).set(patch).where(eq(companySettings.id, c.id));
    }
  }

  // 9. Backfill PDF template default blocks
  const allPdfs = await db.select().from(pdfTemplates);
  for (const tpl of allPdfs) {
    if (!tpl.blocksConfig || tpl.blocksConfig.length === 0) {
      await db.update(pdfTemplates).set({ blocksConfig: DEFAULT_PDF_BLOCKS }).where(eq(pdfTemplates.id, tpl.id));
    }
  }

  // 10. Backfill FR/EU Product Standards
  const existingStandards = await db.select().from(productStandards).limit(1);
  let seededStandards = existingStandards;
  if (existingStandards.length === 0) {
    seededStandards = await db
      .insert(productStandards)
      .values([
        { code: 'CE', name: 'Marquage CE Européen', region: 'EU', description: 'Conformité aux exigences essentielles de sécurité, santé et environnement de l’Union Européenne.', mandatoryText: 'Produit certifié conforme aux directives européennes CE applicables.', isActive: true },
        { code: 'ROHS', name: 'Directive RoHS 2011/65/UE', region: 'EU', description: 'Limitation de l’utilisation de substances dangereuses dans les équipements électriques et électroniques.', mandatoryText: 'Garanti sans plomb, mercure ni cadmium selon RoHS UE.', isActive: true },
        { code: 'DEEE', name: 'Recyclage DEEE (Éco-participation)', region: 'FR', description: 'Collecte sélective obligatoire des Déchets d’Équipements Électriques et Électroniques en France et UE.', mandatoryText: 'Ne pas jeter avec les ordures ménagères — point de collecte DEEE.', isActive: true },
        { code: 'TRIMAN', name: 'Info-Tri Triman France', region: 'FR', description: 'Signalétique française obligatoire indiquant les consignes de tri des emballages et produits recyclables (Loi AGEC).', mandatoryText: 'Emballage recyclable — Pensez au tri (Triman FR).', isActive: true },
        { code: 'NF', name: 'Certification NF (Norme Française)', region: 'FR', description: 'Certification volontaire française garantissant qualité, sécurité et fiabilité contrôlées.', mandatoryText: 'Conforme aux exigences de la norme française NF.', isActive: true },
        { code: 'REACH', name: 'Règlement REACH (CE n°1907/2006)', region: 'EU', description: 'Enregistrement, évaluation et autorisation des substances chimiques dans l’UE.', mandatoryText: 'Conforme au règlement européen REACH.', isActive: true },
      ])
      .returning();
  }

  // 11. Mark initial products as featured/new/selected & link CE/RoHS/DEEE standards
  const allProds = await db.select().from(products);
  if (allProds.length > 0 && !allProds.some((p) => p.isFeatured)) {
    const stdRows = await db.select().from(productStandards);
    const defaultStdIds = stdRows.filter((s) => ['CE', 'ROHS', 'DEEE', 'TRIMAN'].includes(s.code)).map((s) => s.id);
    for (let i = 0; i < allProds.length; i++) {
      await db
        .update(products)
        .set({
          isFeatured: i < 3,
          isNew: i === 0 || i === 3,
          isSelected: i === 0 || i === 1 || i === 2,
          standardIds: defaultStdIds,
          customComplianceNote: 'Garantie légale de conformité 2 ans (FR / UE) · Indice de réparabilité communiqué.',
        })
        .where(eq(products.id, allProds[i].id));
    }
  }

  // 12. Backfill Promotions
  const existingPromos = await db.select().from(promotions).limit(1);
  if (existingPromos.length === 0) {
    const in30Days = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const firstProdId = allProds[0]?.id;
    await db.insert(promotions).values([
      {
        name: 'Offre Découverte -15% Boutique',
        code: 'BIENVENUE15',
        discountType: 'percentage',
        discountValue: 15,
        scopeType: 'all',
        productIds: [],
        categoryIds: [],
        startDate: new Date(),
        endDate: in30Days,
        minOrderTtc: 40,
        maxUses: 500,
        badgeText: '-15% avec le code BIENVENUE15',
        badgeBgColor: '#1D4ED8',
        badgeTextColor: '#FFFFFF',
        displayZones: ['homepage_banner', 'cart', 'dedicated_promo_page'],
        showEndDate: true,
        showBeforeAfterPrice: true,
        isActive: true,
      },
      {
        name: 'Vente Flash Montre Titane (-20 €)',
        code: '',
        discountType: 'fixed',
        discountValue: 20,
        scopeType: firstProdId ? 'products' : 'all',
        productIds: firstProdId ? [firstProdId] : [],
        categoryIds: [],
        startDate: new Date(),
        endDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        minOrderTtc: 0,
        maxUses: 0,
        badgeText: 'Offre limitée -20 €',
        badgeBgColor: '#DC2626',
        badgeTextColor: '#FFFFFF',
        displayZones: ['product_page', 'product_card', 'dedicated_promo_page'],
        showEndDate: true,
        showBeforeAfterPrice: true,
        isActive: true,
      },
    ]);
  }

  // 13. Backfill CMS pages & Footer links
  const existingCms = await db.select().from(cmsPages).limit(1);
  if (existingCms.length === 0) {
    await db.insert(cmsPages).values([
      {
        title: 'Mentions légales',
        slug: 'mentions-legales',
        pageType: 'cms',
        editorMode: 'html',
        contentHtml: '<h2>Éditeur du site</h2><p><strong>NovaCommerce Distribution SAS</strong> — 42 Avenue de la République, 75011 Paris, France.</p><p>SIRET : 894 210 547 00024 · TVA Intracommunautaire : FR52894210547.</p><h3>Contact</h3><p>Email : contact@novacommerce-pro.fr · Téléphone : +33 1 84 60 12 90.</p>',
        contentText: 'NovaCommerce Distribution SAS — 42 Avenue de la République, 75011 Paris.',
        metaTitle: 'Mentions légales — NovaCommerce',
        metaDescription: 'Informations légales et identification de la société NovaCommerce Distribution SAS.',
        robotsIndex: true,
        robotsFollow: true,
        showInFooter: true,
        footerColumn: 'legal',
        sortOrder: 1,
      },
      {
        title: 'Politique de confidentialité & RGPD',
        slug: 'politique-confidentialite-rgpd',
        pageType: 'cms',
        editorMode: 'html',
        contentHtml: '<h2>Protection de vos données personnelles (RGPD UE 2016/679)</h2><p>Vos données sont collectées uniquement pour le traitement de vos commandes, le suivi livraison et la gestion de la relation client.</p><h3>Vos droits</h3><ul><li>Droit d’accès et de portabilité (export JSON/CSV depuis votre espace Mon Compte)</li><li>Droit de rectification et d’effacement (droit à l’oubli)</li><li>Désinscription en 1 clic à la newsletter</li></ul>',
        contentText: 'Politique de confidentialité conforme au RGPD européen.',
        metaTitle: 'Politique de confidentialité & RGPD',
        metaDescription: 'Découvrez comment nous protégeons vos données personnelles conformément au RGPD.',
        robotsIndex: true,
        robotsFollow: true,
        showInFooter: true,
        footerColumn: 'legal',
        sortOrder: 2,
      },
      {
        title: 'Conditions Générales de Vente (CGV)',
        slug: 'cgv',
        pageType: 'cms',
        editorMode: 'html',
        contentHtml: '<h2>Conditions Générales de Vente</h2><p>Tous nos prix sont affichés en Euros TTC. Vous disposez d’un délai légal de rétractation de 14 jours calendaires après réception de votre commande et d’une garantie légale de conformité de 2 ans.</p>',
        contentText: 'Conditions Générales de Vente applicables sur la boutique.',
        metaTitle: 'CGV — Conditions Générales de Vente',
        metaDescription: 'Conditions de commande, paiement, livraison, rétractation et garanties.',
        robotsIndex: true,
        robotsFollow: true,
        showInFooter: true,
        footerColumn: 'legal',
        sortOrder: 3,
      },
      {
        title: 'Livraison, Délais & Retours',
        slug: 'livraison-retours',
        pageType: 'cms',
        editorMode: 'html',
        contentHtml: '<h2>Modes de livraison & Suivi colis</h2><p>Nos commandes sont préparées sous 1 à 2 jours ouvrés et expédiées via Colissimo, Chronopost, Lettre Suivie ou Mondial Relay avec numéro de suivi en temps réel.</p>',
        contentText: 'Livraison suivie rapide en France et en Europe.',
        metaTitle: 'Livraison & Retours',
        metaDescription: 'Tarifs transporteurs, délais de préparation et procédure de retour simplifiée.',
        robotsIndex: true,
        robotsFollow: true,
        showInFooter: true,
        footerColumn: 'service_client',
        sortOrder: 4,
      },
      {
        title: 'À propos de notre boutique',
        slug: 'a-propos',
        pageType: 'cms',
        editorMode: 'html',
        contentHtml: '<h2>Notre exigence qualité</h2><p>Nous sélectionnons des équipements durables, conformes aux normes françaises et européennes (CE, RoHS, DEEE), expédiés avec un accompagnement SAV basé en France.</p>',
        contentText: 'Découvrez notre engagement qualité et notre service client français.',
        metaTitle: 'À propos — NovaCommerce',
        metaDescription: 'Présentation de notre boutique, nos engagements qualité et notre service client.',
        robotsIndex: true,
        robotsFollow: true,
        showInFooter: true,
        footerColumn: 'informations',
        showInHeader: true,
        sortOrder: 5,
      },
    ]);

    await db.insert(footerLinks).values([
      { columnKey: 'boutique', label: 'Offres & Promotions', linkType: 'store_route', targetValue: 'promotions', sortOrder: 1 },
      { columnKey: 'service_client', label: 'Nous contacter / SAV', linkType: 'store_route', targetValue: 'contact', sortOrder: 1 },
      { columnKey: 'service_client', label: 'Mon compte & Téléchargements', linkType: 'store_route', targetValue: 'account', sortOrder: 2 },
      { columnKey: 'legal', label: 'Se désinscrire de la newsletter', linkType: 'store_route', targetValue: 'unsubscribe', sortOrder: 10 },
    ]);
  }

  // 13b. Garantir la présence idempotente des 4 pages légales obligatoires FR/UE (sans jamais écraser les modifications marchand)
  {
    const allCmsRows = await db.select().from(cmsPages);
    const existingSlugs = new Set(allCmsRows.map((p) => p.slug));
    const [compRow] = await db.select().from(companySettings).limit(1);
    const shopLegalName = compRow?.companyName || 'Votre Société SAS';
    const shopTradeName = compRow?.tradeName || shopLegalName;
    const shopAddress = [compRow?.address, compRow?.postalCode, compRow?.city, compRow?.countryIso].filter(Boolean).join(', ') || 'Adresse à compléter dans Paramètres → Société';
    const shopSiret = compRow?.siret || 'SIRET à compléter';
    const shopVat = compRow?.vatNumber || 'N° TVA à compléter';
    const shopEmail = compRow?.email || 'contact@votre-boutique.fr';
    const shopPhone = compRow?.phone || '+33 1 00 00 00 00';

    const mandatoryLegalPages = [
      {
        title: 'Mentions légales',
        slug: 'mentions-legales',
        contentHtml: `<h2>1. Éditeur du site</h2><p>Le présent site est édité par <strong>${shopLegalName}</strong> (nom commercial : <strong>${shopTradeName}</strong>), domiciliée au ${shopAddress}.</p><p><strong>SIRET :</strong> ${shopSiret}<br/><strong>TVA Intracommunautaire :</strong> ${shopVat}<br/><strong>Email :</strong> ${shopEmail}<br/><strong>Téléphone :</strong> ${shopPhone}</p><h2>2. Hébergement</h2><p>Le site et sa base de données sont hébergés sur une infrastructure cloud sécurisée conforme aux exigences européennes RGPD.</p><h2>3. Propriété intellectuelle</h2><p>Tous les contenus (textes, visuels, logos, fiches produits) présents sur la boutique sont protégés par le droit d’auteur. Toute reproduction non autorisée est interdite.</p>`,
        contentText: `Mentions légales de ${shopLegalName} (${shopAddress}, SIRET ${shopSiret}).`,
        metaTitle: `Mentions légales — ${shopTradeName}`,
        metaDescription: `Mentions légales et identification de ${shopLegalName}.`,
        sortOrder: 1,
      },
      {
        title: 'Conditions Générales de Vente (CGV)',
        slug: 'cgv',
        contentHtml: `<h2>Article 1 — Objet et champ d’application</h2><p>Les présentes Conditions Générales de Vente (CGV) régissent l’ensemble des ventes conclues entre <strong>${shopLegalName}</strong> (${shopTradeName}) et tout acheteur particulier ou professionnel sur la boutique en ligne. Toute commande implique l’acceptation sans réserve des présentes CGV.</p><h2>Article 2 — Prix et TVA</h2><p>Les prix sont indiqués en Euros toutes taxes comprises (TTC), hors frais de livraison précisés avant validation finale de la commande.</p><h2>Article 3 — Commande et Paiement sécurisé</h2><p>La commande est définitive après acceptation des CGV et confirmation du règlement via nos passerelles bancaires sécurisées (3D-Secure v2) ou réception du virement/chèque.</p><h2>Article 4 — Livraison</h2><p>Les produits sont livrés à l’adresse indiquée par le client selon le transporteur choisi. Un numéro de suivi colis est communiqué dès l’expédition.</p><h2>Article 5 — Droit de rétractation (14 jours)</h2><p>Conformément aux articles L221-18 et suivants du Code de la consommation, le client consommateur dispose d’un délai légal de <strong>14 jours calendaires</strong> à compter de la réception de sa commande pour exercer son droit de rétractation sans motif.</p><h2>Article 6 — Garanties légales (2 ans)</h2><p>Tous les produits bénéficient de la <strong>garantie légale de conformité de 2 ans</strong> (articles L217-3 et suivants du Code de la consommation) ainsi que de la garantie contre les vices cachés (articles 1641 et suivants du Code civil).</p><h2>Article 7 — Service Client & Médiation</h2><p>Pour toute réclamation, contactez notre Service Client à <strong>${shopEmail}</strong>. En cas de litige non résolu, le consommateur peut recourir gratuitement à un médiateur de la consommation conformément à l’article L612-1 du Code de la consommation.</p>`,
        contentText: `Conditions Générales de Vente (CGV) de ${shopTradeName} : prix TTC, livraison, droit de rétractation 14 jours, garantie légale 2 ans.`,
        metaTitle: `Conditions Générales de Vente (CGV) — ${shopTradeName}`,
        metaDescription: `CGV applicables aux commandes sur ${shopTradeName}.`,
        sortOrder: 2,
      },
      {
        title: 'Droit de rétractation (14 jours) & Retours',
        slug: 'droit-de-retractation',
        contentHtml: `<h2>Délai légal de rétractation de 14 jours (Art. L221-18)</h2><p>Vous disposez d’un délai de <strong>14 jours calendaires</strong> à compter du jour de réception de votre commande pour nous notifier votre décision de rétractation, sans avoir à justifier de motif.</p><h2>Procédure de retour & remboursement</h2><ol><li>Contactez notre Service Client via la page <strong>Contact / SAV</strong> ou par email à <strong>${shopEmail}</strong> en indiquant votre numéro de commande.</li><li>Retournez le produit en bon état dans son emballage d’origine dans un délai de 14 jours suivant votre notification.</li><li>Le remboursement intégral (y compris frais de livraison standard initiaux) est effectué sous 14 jours maximum via le même moyen de paiement.</li></ol><h2>Formulaire type de rétractation</h2><p><em>À l’attention de ${shopLegalName} (${shopAddress} — ${shopEmail}) : Je vous notifie par la présente ma rétractation du contrat portant sur la vente du bien ci-dessous : Commandé le / Reçu le [Date] — N° de commande : [Référence] — Nom du consommateur — Adresse — Date.</em></p>`,
        contentText: 'Droit de rétractation légal de 14 jours calendaires, procédure de retour et remboursement.',
        metaTitle: `Droit de rétractation (14 jours) & Retours — ${shopTradeName}`,
        metaDescription: 'Modalités du droit de rétractation de 14 jours et politique de retours et remboursements.',
        sortOrder: 3,
      },
      {
        title: 'Politique de confidentialité & RGPD',
        slug: 'politique-confidentialite-rgpd',
        contentHtml: `<h2>Responsable de traitement (RGPD UE 2016/679)</h2><p><strong>${shopLegalName}</strong> (${shopAddress}) collecte vos données personnelles exclusivement pour le traitement de vos commandes, la facturation légale, la livraison, le SAV et, si vous y consentez, l’envoi de notre newsletter.</p><h2>Durée de conservation</h2><p>Les données liées aux commandes et factures sont conservées conformément aux obligations légales comptables (10 ans). Les données marketing sont conservées 3 ans après le dernier contact actif.</p><h2>Vos droits</h2><ul><li>Droit d’accès et de portabilité (export direct depuis votre espace <strong>Mon Compte</strong>)</li><li>Droit de rectification et d’effacement (droit à l’oubli)</li><li>Droit d’opposition et de réclamation auprès de la CNIL (www.cnil.fr)</li></ul><p>Contact DPO / Confidentialité : <strong>${shopEmail}</strong>.</p>`,
        contentText: 'Politique de confidentialité et protection des données personnelles conforme au RGPD.',
        metaTitle: `Politique de confidentialité & RGPD — ${shopTradeName}`,
        metaDescription: 'Protection de vos données personnelles et exercice de vos droits RGPD.',
        sortOrder: 4,
      },
    ];

    for (const lp of mandatoryLegalPages) {
      if (!existingSlugs.has(lp.slug)) {
        await db.insert(cmsPages).values({
          title: lp.title,
          slug: lp.slug,
          pageType: 'cms',
          editorMode: 'html',
          contentHtml: lp.contentHtml,
          contentText: lp.contentText,
          metaTitle: lp.metaTitle,
          metaDescription: lp.metaDescription,
          robotsIndex: true,
          robotsFollow: true,
          showInFooter: true,
          footerColumn: 'legal',
          sortOrder: lp.sortOrder,
          isActive: true,
        });
      }
    }
  }

  // 14. Backfill sample Newsletter Subscriber
  const existingSub = await db.select().from(newsletterSubscribers).limit(1);
  if (existingSub.length === 0) {
    await db.insert(newsletterSubscribers).values([
      {
        email: 'claire.moreau@exemple.fr',
        firstName: 'Claire',
        lastName: 'Moreau',
        langIso: 'fr',
        source: 'vitrine',
        status: 'abonnee',
        consentRgpd: true,
        unsubscribeToken: crypto.randomBytes(16).toString('hex'),
      },
    ]);
  }

  // 15. Backfill sample Product Manual (finalized, multilingual FR/EN, 30 days expiry)
  const existingManuals = await db.select().from(productManuals).limit(1);
  if (existingManuals.length === 0 && allProds.length > 0) {
    const statuses = await db.select().from(orderStatuses);
    const paidStatus = statuses.find((s) => s.code === 'payment_accepted');
    await db.insert(productManuals).values({
      productId: allProds[0].id,
      title: 'Mode d’emploi — Montre Connectée Titane ChronoTech Pro',
      status: 'finalise',
      schematized: true,
      pdfFileNames: {
        fr: 'notice-montre-chronotech-pro-fr.pdf',
        en: 'manual-chronotech-pro-watch-en.pdf',
      },
      sourceImages: [],
      translations: {
        fr: {
          title: 'Mode d’emploi — Montre Connectée ChronoTech Pro 44mm',
          summary: 'Guide de démarrage rapide, recharge magnétique, appairage Bluetooth et consignes de sécurité CE.',
          sections: [
            {
              heading: 'Mise en route & Recharge initiale',
              body: 'Retirez le film protecteur de l’écran AMOLED et placez la montre sur son socle magnétique USB-C pendant 90 minutes avant la première utilisation.',
              schematicSteps: ['Déballer le boîtier', 'Connecter le socle USB-C', 'Charger 90 min (100%)', 'Maintenir bouton 3 sec'],
            },
            {
              heading: 'Appairage smartphone & GPS',
              body: 'Activez le Bluetooth sur votre smartphone iOS ou Android, scannez le QR code affiché à l’écran de la montre et autorisez les notifications.',
              schematicSteps: ['Activer Bluetooth', 'Ouvrir l’application', 'Scanner QR code', 'Valider appairage'],
            },
            {
              heading: 'Entretien, étanchéité & recyclage DEEE',
              body: 'Rincez à l’eau claire après une séance sportive. Ne pas exposer à des solvants. En fin de vie, déposez le produit en point de collecte DEEE.',
              schematicSteps: ['Essuyer chiffon doux', 'Éviter produits abrasifs', 'Tri DEEE fin de vie'],
            },
          ],
        },
        en: {
          title: 'User Manual — ChronoTech Pro 44mm Titanium Smartwatch',
          summary: 'Quick start guide, magnetic charging, Bluetooth pairing, and CE safety instructions.',
          sections: [
            {
              heading: 'Getting Started & First Charge',
              body: 'Remove the protective film from the AMOLED display and place the watch on its USB-C magnetic dock for 90 minutes before first use.',
              schematicSteps: ['Unbox device', 'Plug USB-C dock', 'Charge 90 min', 'Hold side button 3s'],
            },
          ],
        },
      },
      expirationDays: 30,
      attachOnOrderStatusIds: paidStatus ? [paidStatus.id] : [],
      isActive: true,
    });
    if (paidStatus) {
      await db.update(orderStatuses).set({ attachProductManuals: true }).where(eq(orderStatuses.id, paidStatus.id));
    }
  }

  // 16. Backfill all newly registered Payment, Supplier, Carrier, Reviews, Suite 135 & Centre Google ADS Modules
  const existingMods = await db.select().from(modules);
  const existingModCodes = new Set(existingMods.map((m) => m.code));
  const missingMods = Object.values(CONNECTOR_REGISTRY)
    .filter((def) => !existingModCodes.has(def.code))
    .map((def) => {
      const isSuiteProAddon = def.author === 'NovaCommerce Pro Suite';
      const autoInstall =
        def.code === 'google_ads_center' ||
        def.code === 'manufacturer_code_mpn' ||
        def.code === 'product_reviews' ||
        (!isSuiteProAddon &&
          (def.category.startsWith('payment_') ||
            def.code === 'sunsky_online' ||
            def.code === 'bigbuy_dropshipping' ||
            def.category === 'marketplace_connector' ||
            def.category === 'accounting' ||
            def.category === 'shipping'));
      const autoEnable =
        def.code === 'google_ads_center' ||
        def.code === 'manufacturer_code_mpn' ||
        def.code === 'product_reviews' ||
        def.code === 'carrier_colissimo_domicile' ||
        def.code === 'carrier_chronopost_13' ||
        def.code === 'carrier_mondial_relay' ||
        def.code === 'carrier_dpd_france';
      return {
        code: def.code,
        name: def.name,
        category: def.category,
        version: def.version,
        latestVersion: def.latestVersion,
        author: def.author,
        description: def.description,
        capabilities: def.capabilities,
        isInstalled: autoInstall,
        isEnabled: autoEnable,
        config: def.defaultConfig || {},
        webhookUrl: `/api/webhooks/modules/${def.code}`,
        lastSyncStatus: 'jamais',
      };
    });
  if (missingMods.length > 0) {
    await db.insert(modules).values(missingMods);
  }

  // 16a-bis. Backfill TVA Zone Euro & UE (29 pays, sans dupliquer les règles existantes)
  const existingTaxes = await db.select().from(taxRules);
  const existingTaxCountries = new Set(
    existingTaxes.filter((t) => t.rate >= 8).map((t) => `${t.countryIso.toUpperCase()}_${t.rate}`)
  );
  const missingEuTaxes = EU_VAT_RATES.filter(
    (vat) =>
      !existingTaxCountries.has(`${vat.countryIso}_${vat.rate}`) &&
      !existingTaxes.some((t) => t.countryIso.toUpperCase() === vat.countryIso && Math.abs(t.rate - vat.rate) < 0.05)
  ).map((vat) => ({
    name: vat.name,
    rate: vat.rate,
    countryIso: vat.countryIso,
    description: vat.description,
    isDefault: vat.countryIso === 'FR' && existingTaxes.length === 0,
    isActive: true,
  }));
  if (missingEuTaxes.length > 0) {
    await db.insert(taxRules).values(missingEuTaxes);
  }

  // 16a-ter. Seed 3 évaluations produits initiales si aucune n'existe
  const existingReviews = await db.select().from(productReviews).limit(1);
  if (existingReviews.length === 0) {
    const sampleProds = await db.select().from(products).limit(3);
    if (sampleProds.length > 0) {
      await db.insert(productReviews).values([
        {
          productId: sampleProds[0].id,
          authorName: 'Camille Laurent',
          authorEmail: 'camille.laurent@exemple.fr',
          rating: 5,
          title: 'Excellent rapport qualité/prix, livraison rapide',
          comment: 'Produit conforme à la description, emballage soigné et reçu en 48h. Je recommande sans hésiter cette boutique.',
          verifiedPurchase: true,
          status: 'approved',
          showInFooter: true,
          adminReply: 'Merci beaucoup Camille pour votre retour ! Ravi que la livraison vous ait satisfait.',
          helpfulCount: 4,
        },
        {
          productId: sampleProds[Math.min(1, sampleProds.length - 1)].id,
          authorName: 'Julien Mercier',
          authorEmail: 'julien.m@exemple.fr',
          rating: 5,
          title: 'Très satisfait du suivi et de la qualité',
          comment: 'Service client réactif et produit impeccable dès la sortie de boîte. Suivi colis reçu rapidement.',
          verifiedPurchase: true,
          status: 'approved',
          showInFooter: true,
          adminReply: '',
          helpfulCount: 2,
        },
        {
          productId: sampleProds[0].id,
          authorName: 'Sophie Moreau',
          authorEmail: 'sophie.moreau@exemple.fr',
          rating: 4,
          title: 'Bon produit, en attente de validation',
          comment: 'Très pratique au quotidien, notice claire. Petite attente sur le transporteur mais tout est arrivé en parfait état.',
          verifiedPurchase: true,
          status: 'pending',
          showInFooter: false,
          adminReply: '',
          helpfulCount: 0,
        },
      ]);
    }
  }

  // 16b. Backfill 145 fournisseurs directs vérifiés (59 Europe + 36 Chine avec entrepôts Europe + 50 Parfumerie Authentique UE)
  const SERIOUS_DROPSHIPPING_SUPPLIERS = buildDirectSupplierSeedRecords();

  const existingSuppliers = await db.select().from(suppliers);
  const existingSupByCode = new Map(existingSuppliers.map((s) => [s.code.toLowerCase(), s]));
  const existingSupByModule = new Map(
    existingSuppliers.filter((s) => s.moduleCode).map((s) => [String(s.moduleCode).toLowerCase(), s])
  );
  const existingSupByName = new Map(existingSuppliers.map((s) => [s.name.toLowerCase(), s]));

  for (const supDef of SERIOUS_DROPSHIPPING_SUPPLIERS) {
    const existing =
      existingSupByCode.get(supDef.code.toLowerCase()) ||
      existingSupByModule.get(supDef.moduleCode.toLowerCase()) ||
      existingSupByName.get(supDef.name.toLowerCase());
    if (!existing) {
      await db.insert(suppliers).values({
        name: supDef.name,
        code: supDef.code,
        type: 'dropshipping',
        website: supDef.website,
        currency: supDef.currency,
        defaultLeadTimeDays: supDef.defaultLeadTimeDays,
        defaultBufferStock: supDef.defaultBufferStock,
        defaultShippingCostHt: supDef.defaultShippingCostHt,
        moduleCode: supDef.moduleCode,
        notes: supDef.notes,
        isActive: true,
      });
    } else if (
      existing.website !== supDef.website ||
      existing.notes !== supDef.notes ||
      !existing.moduleCode
    ) {
      await db
        .update(suppliers)
        .set({
          website: supDef.website,
          notes: supDef.notes,
          moduleCode: existing.moduleCode || supDef.moduleCode,
        })
        .where(eq(suppliers.id, existing.id));
    }
  }

  // 17. Ensure payment_info block exists in saved company orderLayoutConfig
  const compCheck = await db.select().from(companySettings).limit(1);
  if (compCheck.length > 0 && Array.isArray(compCheck[0].orderLayoutConfig)) {
    const hasPaymentBlock = compCheck[0].orderLayoutConfig.some((b) => b.key === 'payment_info');
    if (!hasPaymentBlock) {
      const updatedBlocks = [
        ...compCheck[0].orderLayoutConfig,
        { key: 'payment_info', label: 'Paiement, Géolocalisation IP & Score Risque', zone: 'right' as const, order: 2, visible: true },
      ];
      await db.update(companySettings).set({ orderLayoutConfig: updatedBlocks }).where(eq(companySettings.id, compCheck[0].id));
    }
  }

  // 18. Backfill payment details on initial demo order if missing
  const existingOrders = await db.select().from(orders);
  for (const ord of existingOrders) {
    if (!ord.paymentMethodCode) {
      await db
        .update(orders)
        .set({
          paymentMethodCode: 'pay_systempay_bpce',
          paymentMethodName: 'Carte Bancaire (Systempay — Banque Populaire / Caisse d’Épargne)',
          paymentStatus: 'paye',
          paymentTransactionId: `TX-${ord.reference.replace(/[^A-Z0-9]/g, '')}`,
          paymentRiskScore: 14,
          paymentDetails: {
            methodCode: 'pay_systempay_bpce',
            methodName: 'Carte Bancaire (Systempay — Banque Populaire / Caisse d’Épargne)',
            category: 'payment_bank',
            providerUrl: 'https://paiement.systempay.fr/vads-payment/',
            transactionId: `TX-${ord.reference.replace(/[^A-Z0-9]/g, '')}`,
            paidAt: ord.createdAt ? new Date(ord.createdAt).toISOString() : new Date().toISOString(),
            ipAddress: '86.245.118.42',
            countryCode: 'FR',
            countryName: 'France',
            region: 'Auvergne-Rhône-Alpes',
            city: 'Lyon',
            postalCode: '69003',
            isp: 'Orange S.A.',
            isProxyOrVpn: false,
            riskScore: 14,
            riskLevel: 'faible',
            riskFactors: ['Pays IP (FR) cohérent avec l’adresse de livraison (FR)', 'Authentification 3D-Secure v2 validée'],
          },
        })
        .where(eq(orders.id, ord.id));
    }
  }

  // 19. Mark built-in PDF templates as system & backfill Bon de commande (CDE-2026-)
  const existingPdfs = await db.select().from(pdfTemplates);
  if (!existingPdfs.some((pt) => pt.type === 'purchase_order')) {
    await db.insert(pdfTemplates).values({
      type: 'purchase_order',
      name: 'Bon de commande',
      prefix: 'CDE-2026-',
      nextNumber: 1001,
      accentColor: '#4338CA',
      headerText: 'Bon de commande client — Document émis à la réception de commande',
      legalMentions: 'Bon de commande valant confirmation d’enregistrement et récapitulatif des articles commandés.',
      footerText: 'NovaCommerce Distribution SAS — Capital 50 000 € — RCS Paris',
      showLogo: true,
      showVatBreakdown: true,
      blocksConfig: DEFAULT_PDF_BLOCKS,
      isSystem: true,
      isActive: true,
    });
  }
  for (const pt of existingPdfs) {
    if (['purchase_order', 'invoice', 'delivery_slip', 'credit_slip'].includes(pt.type) && !pt.isSystem) {
      await db.update(pdfTemplates).set({ isSystem: true }).where(eq(pdfTemplates.id, pt.id));
    }
  }
  // Relier par défaut le statut "Paiement accepté" au document "Bon de commande"
  const [paidSt] = await db
    .select()
    .from(orderStatuses)
    .where(eq(orderStatuses.code, 'payment_accepted'))
    .limit(1);
  if (paidSt && (paidSt.pdfTemplateType === 'invoice' || paidSt.pdfTemplateType === 'none' || !paidSt.pdfTemplateType)) {
    await db
      .update(orderStatuses)
      .set({ pdfTemplateType: 'purchase_order' })
      .where(eq(orderStatuses.id, paidSt.id));
  }

  // 20. Seed PrestaShop-style Attribute Groups & Values (Combinaisons)
  const existingAttrGroups = await db.select().from(attributeGroups);
  if (existingAttrGroups.length === 0) {
    const [gColor] = await db.insert(attributeGroups).values({
      name: 'Couleur',
      publicName: 'Couleur',
      groupType: 'color',
      isColorGroup: true,
      sortOrder: 1,
      isActive: true,
    }).returning();
    const [gSize] = await db.insert(attributeGroups).values({
      name: 'Taille',
      publicName: 'Taille',
      groupType: 'select',
      isColorGroup: false,
      sortOrder: 2,
      isActive: true,
    }).returning();
    const [gModel] = await db.insert(attributeGroups).values({
      name: 'Modèle / Boîtier',
      publicName: 'Modèle',
      groupType: 'radio',
      isColorGroup: false,
      sortOrder: 3,
      isActive: true,
    }).returning();
    const [gCapacity] = await db.insert(attributeGroups).values({
      name: 'Capacité / Stockage',
      publicName: 'Capacité',
      groupType: 'select',
      isColorGroup: false,
      sortOrder: 4,
      isActive: true,
    }).returning();
    const [gPlug] = await db.insert(attributeGroups).values({
      name: 'Prise / Connectique',
      publicName: 'Connectique',
      groupType: 'select',
      isColorGroup: false,
      sortOrder: 5,
      isActive: true,
    }).returning();

    await db.insert(attributeValues).values([
      { groupId: gColor.id, name: 'Noir Titane', colorHex: '#18181B', sortOrder: 1 },
      { groupId: gColor.id, name: 'Blanc Perle', colorHex: '#F8FAFC', sortOrder: 2 },
      { groupId: gColor.id, name: 'Argent', colorHex: '#CBD5E1', sortOrder: 3 },
      { groupId: gColor.id, name: 'Bleu Nuit', colorHex: '#1E3A8A', sortOrder: 4 },
      { groupId: gColor.id, name: 'Rouge Carmin', colorHex: '#B91C1C', sortOrder: 5 },
      { groupId: gColor.id, name: 'Vert Forêt', colorHex: '#166534', sortOrder: 6 },
      { groupId: gColor.id, name: 'Or Champagne', colorHex: '#D4AF37', sortOrder: 7 },
      { groupId: gSize.id, name: 'XS', sortOrder: 1 },
      { groupId: gSize.id, name: 'S', sortOrder: 2 },
      { groupId: gSize.id, name: 'M', sortOrder: 3 },
      { groupId: gSize.id, name: 'L', sortOrder: 4 },
      { groupId: gSize.id, name: 'XL', sortOrder: 5 },
      { groupId: gSize.id, name: 'XXL', sortOrder: 6 },
      { groupId: gModel.id, name: '40mm Standard', sortOrder: 1 },
      { groupId: gModel.id, name: '44mm Pro', sortOrder: 2 },
      { groupId: gModel.id, name: '49mm Ultra', sortOrder: 3 },
      { groupId: gModel.id, name: 'Édition Classic', sortOrder: 4 },
      { groupId: gCapacity.id, name: '64 Go', sortOrder: 1 },
      { groupId: gCapacity.id, name: '128 Go', sortOrder: 2 },
      { groupId: gCapacity.id, name: '256 Go', sortOrder: 3 },
      { groupId: gCapacity.id, name: '512 Go', sortOrder: 4 },
      { groupId: gCapacity.id, name: '1 To', sortOrder: 5 },
      { groupId: gPlug.id, name: 'Prise EU (Type C/E)', sortOrder: 1 },
      { groupId: gPlug.id, name: 'USB-C Power Delivery', sortOrder: 2 },
      { groupId: gPlug.id, name: 'Prise UK (Type G)', sortOrder: 3 },
    ]);
  }

  // 20b. Seed PrestaShop-style Product Features & Values (Caractéristiques techniques)
  const existingFeatures = await db.select().from(productFeatures);
  if (existingFeatures.length === 0) {
    const [fMaterial] = await db.insert(productFeatures).values({
      name: 'Matière',
      publicName: 'Matière',
      unit: '',
      showInProductSheet: true,
      showInFilters: true,
      sortOrder: 1,
      isActive: true,
    }).returning();
    const [fOrigin] = await db.insert(productFeatures).values({
      name: 'Origine / Fabrication',
      publicName: 'Origine',
      unit: '',
      showInProductSheet: true,
      showInFilters: true,
      sortOrder: 2,
      isActive: true,
    }).returning();
    const [fConnectivity] = await db.insert(productFeatures).values({
      name: 'Connectivité',
      publicName: 'Connectivité',
      unit: '',
      showInProductSheet: true,
      showInFilters: true,
      sortOrder: 3,
      isActive: true,
    }).returning();
    const [fPower] = await db.insert(productFeatures).values({
      name: 'Alimentation / Puissance',
      publicName: 'Alimentation',
      unit: '',
      showInProductSheet: true,
      showInFilters: true,
      sortOrder: 4,
      isActive: true,
    }).returning();
    const [fProtection] = await db.insert(productFeatures).values({
      name: 'Indice de protection / Norme',
      publicName: 'Protection',
      unit: '',
      showInProductSheet: true,
      showInFilters: true,
      sortOrder: 5,
      isActive: true,
    }).returning();

    await db.insert(productFeatureValues).values([
      { featureId: fMaterial.id, value: 'Aluminium anodisé', sortOrder: 1 },
      { featureId: fMaterial.id, value: 'Acier inoxydable 304', sortOrder: 2 },
      { featureId: fMaterial.id, value: 'ABS haute résistance', sortOrder: 3 },
      { featureId: fMaterial.id, value: 'Silicone alimentaire', sortOrder: 4 },
      { featureId: fMaterial.id, value: 'Coton Bio 100%', sortOrder: 5 },
      { featureId: fMaterial.id, value: 'Cuir véritable', sortOrder: 6 },
      { featureId: fOrigin.id, value: 'France', sortOrder: 1 },
      { featureId: fOrigin.id, value: 'Union Européenne', sortOrder: 2 },
      { featureId: fOrigin.id, value: 'Allemagne', sortOrder: 3 },
      { featureId: fOrigin.id, value: 'Italie', sortOrder: 4 },
      { featureId: fOrigin.id, value: 'Import International', sortOrder: 5 },
      { featureId: fConnectivity.id, value: 'USB-C', sortOrder: 1 },
      { featureId: fConnectivity.id, value: 'Bluetooth 5.3', sortOrder: 2 },
      { featureId: fConnectivity.id, value: 'Wi-Fi 6', sortOrder: 3 },
      { featureId: fConnectivity.id, value: 'Filaire', sortOrder: 4 },
      { featureId: fConnectivity.id, value: 'Sans fil', sortOrder: 5 },
      { featureId: fPower.id, value: 'Batterie rechargeable', sortOrder: 1 },
      { featureId: fPower.id, value: 'Secteur 230V', sortOrder: 2 },
      { featureId: fPower.id, value: 'USB 5V', sortOrder: 3 },
      { featureId: fPower.id, value: 'Solaire', sortOrder: 4 },
      { featureId: fProtection.id, value: 'IP54 (Éclaboussures)', sortOrder: 1 },
      { featureId: fProtection.id, value: 'IP65 (Étanche poussière/eau)', sortOrder: 2 },
      { featureId: fProtection.id, value: 'IP67 (Immersion temporaire)', sortOrder: 3 },
      { featureId: fProtection.id, value: 'IP68 (Étanche total)', sortOrder: 4 },
    ]);
  }

  // 21. Seed default Company Internal Document Vault Sections (Kbis, Assurances, Contrats, Fiscal)
  const existingDocSections = await db.select().from(companyDocSections);
  if (existingDocSections.length === 0) {
    await db.insert(companyDocSections).values([
      {
        name: 'Juridique & Immatriculation',
        description: 'Documents officiels d’existence légale de la société.',
        docTypes: ['Extrait Kbis', 'Statuts signés', 'Avis SIRENE / INSEE', 'PV Assemblée Générale', 'Pièce d’identité dirigeant'],
        sortOrder: 1,
      },
      {
        name: 'Assurances & Garanties',
        description: 'Polices et attestations d’assurances professionnelles.',
        docTypes: ['Assurance RC Pro', 'Assurance locaux / entrepôt', 'Assurance transport / marchandises', 'Mutuelle & Prévoyance'],
        sortOrder: 2,
      },
      {
        name: 'Contrats & Partenaires',
        description: 'Contrats fournisseurs dropshipping, marketplaces, bail et salariés.',
        docTypes: ['Contrat fournisseur', 'Contrat marketplace', 'Bail commercial', 'Contrat transporteur', 'Contrat de travail'],
        sortOrder: 3,
      },
      {
        name: 'Banque, Fiscal & Social',
        description: 'RIB, attestations de régularité fiscale et sociale.',
        docTypes: ['RIB / IBAN officiel', 'Attestation vigilance URSSAF', 'Attestation régularité fiscale', 'Attestation TVA intracommunautaire'],
        sortOrder: 4,
      },
    ]);
  }

  // 22. Seed standard French PCG Accounting Accounts, Journals & default EBP Mappings
  const existingAccJournals = await db.select().from(accountingJournals);
  if (existingAccJournals.length === 0) {
    await db.insert(accountingJournals).values([
      { code: 'VE', name: 'Journal des Ventes', journalType: 'ventes', defaultCounterpartAccount: '411000' },
      { code: 'AC', name: 'Journal des Achats & Fournisseurs', journalType: 'achats', defaultCounterpartAccount: '401000' },
      { code: 'BQ', name: 'Journal de Banque principale', journalType: 'tresorerie', defaultCounterpartAccount: '512000' },
      { code: 'PP', name: 'Journal PSP / PayPal / Stripe', journalType: 'tresorerie', defaultCounterpartAccount: '512200' },
      { code: 'OD', name: 'Opérations Diverses (TVA, Paie, Stocks)', journalType: 'od', defaultCounterpartAccount: '' },
      { code: 'AN', name: 'À-Nouveaux (Ouverture exercice)', journalType: 'anouveaux', defaultCounterpartAccount: '' },
    ]);
  }

  const existingAccAccounts = await db.select().from(accountingAccounts);
  if (existingAccAccounts.length === 0) {
    await db.insert(accountingAccounts).values([
      { accountNumber: '401000', label: 'Fournisseurs — Compte collectif', accountClass: 4, accountType: 'fournisseur', ebpCode: '401000' },
      { accountNumber: '411000', label: 'Clients — Boutique directe', accountClass: 4, accountType: 'client', ebpCode: '411000' },
      { accountNumber: '411100', label: 'Clients — Marketplaces (Amazon/Cdiscount/EU)', accountClass: 4, accountType: 'client', ebpCode: '411100' },
      { accountNumber: '445510', label: 'TVA à décaisser (CA3)', accountClass: 4, accountType: 'tva', ebpCode: '445510' },
      { accountNumber: '445660', label: 'TVA déductible sur autres biens & services (20%)', accountClass: 4, accountType: 'tva', vatRate: 20, ebpCode: '445660' },
      { accountNumber: '445661', label: 'TVA déductible taux réduit (10%)', accountClass: 4, accountType: 'tva', vatRate: 10, ebpCode: '445661' },
      { accountNumber: '445662', label: 'TVA déductible taux réduit (5,5%)', accountClass: 4, accountType: 'tva', vatRate: 5.5, ebpCode: '445662' },
      { accountNumber: '445670', label: 'Crédit de TVA à reporter', accountClass: 4, accountType: 'tva', ebpCode: '445670' },
      { accountNumber: '445710', label: 'TVA collectée — Taux normal 20%', accountClass: 4, accountType: 'tva', vatRate: 20, ebpCode: '445710' },
      { accountNumber: '445711', label: 'TVA collectée — Taux intermédiaire 10%', accountClass: 4, accountType: 'tva', vatRate: 10, ebpCode: '445711' },
      { accountNumber: '445712', label: 'TVA collectée — Taux réduit 5,5%', accountClass: 4, accountType: 'tva', vatRate: 5.5, ebpCode: '445712' },
      { accountNumber: '445713', label: 'TVA collectée — OSS Union Européenne', accountClass: 4, accountType: 'tva', vatRate: 20, ebpCode: '445713' },
      { accountNumber: '512000', label: 'Banque principale (Compte courant)', accountClass: 5, accountType: 'banque', ebpCode: '512000' },
      { accountNumber: '512200', label: 'Compte PayPal / Stripe / PSP', accountClass: 5, accountType: 'banque', ebpCode: '512200' },
      { accountNumber: '607000', label: 'Achats de marchandises (France / Stock)', accountClass: 6, accountType: 'charge', vatRate: 20, ebpCode: '607000' },
      { accountNumber: '607100', label: 'Achats dropshipping Union Européenne', accountClass: 6, accountType: 'charge', vatRate: 0, ebpCode: '607100' },
      { accountNumber: '607200', label: 'Achats dropshipping Import Hors-UE (Chine)', accountClass: 6, accountType: 'charge', vatRate: 0, ebpCode: '607200' },
      { accountNumber: '622200', label: 'Commissions marketplaces (Amazon, Cdiscount, Fnac...)', accountClass: 6, accountType: 'charge', vatRate: 20, ebpCode: '622200' },
      { accountNumber: '623100', label: 'Publicité, annonces & marketing (Ads)', accountClass: 6, accountType: 'charge', vatRate: 20, ebpCode: '623100' },
      { accountNumber: '624100', label: 'Transports sur achats / Import', accountClass: 6, accountType: 'charge', vatRate: 20, ebpCode: '624100' },
      { accountNumber: '624200', label: 'Transports sur ventes (Colissimo, Chronopost, MR)', accountClass: 6, accountType: 'charge', vatRate: 20, ebpCode: '624200' },
      { accountNumber: '627000', label: 'Frais bancaires & commissions CB / PSP', accountClass: 6, accountType: 'charge', vatRate: 0, ebpCode: '627000' },
      { accountNumber: '707000', label: 'Ventes de marchandises — France (20%)', accountClass: 7, accountType: 'produit', vatRate: 20, ebpCode: '707000' },
      { accountNumber: '707100', label: 'Ventes de marchandises — Union Européenne (OSS)', accountClass: 7, accountType: 'produit', vatRate: 20, ebpCode: '707100' },
      { accountNumber: '707200', label: 'Ventes de marchandises — Export Hors-UE (0%)', accountClass: 7, accountType: 'produit', vatRate: 0, ebpCode: '707200' },
      { accountNumber: '708500', label: 'Ports et frais accessoires facturés aux clients', accountClass: 7, accountType: 'produit', vatRate: 20, ebpCode: '708500' },
      { accountNumber: '709700', label: 'Rabais, remises et ristournes accordés (Codes promo)', accountClass: 7, accountType: 'produit', vatRate: 20, ebpCode: '709700' },
    ]);
  }

  const existingEbpMaps = await db
    .select()
    .from(moduleMappings)
    .where(eq(moduleMappings.moduleCode, 'ebp_accounting'));
  if (existingEbpMaps.length === 0) {
    await db.insert(moduleMappings).values([
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'sale_fr_20', localLabel: 'Ventes marchandises France 20%', remoteKey: '707000', remoteLabel: 'VE — 707000 Ventes FR' },
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'shipping_20', localLabel: 'Frais de port facturés 20%', remoteKey: '708500', remoteLabel: 'VE — 708500 Ports facturés' },
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'discount_promo', localLabel: 'Réductions & codes promo', remoteKey: '709700', remoteLabel: 'VE — 709700 RRR accordés' },
      { moduleCode: 'ebp_accounting', mappingType: 'tax', localKey: 'vat_20_collected', localLabel: 'TVA collectée 20% (France)', remoteKey: '445710', remoteLabel: '445710 TVA collectée 20%' },
      { moduleCode: 'ebp_accounting', mappingType: 'tax', localKey: 'vat_10_collected', localLabel: 'TVA collectée 10% (France)', remoteKey: '445711', remoteLabel: '445711 TVA collectée 10%' },
      { moduleCode: 'ebp_accounting', mappingType: 'tax', localKey: 'vat_5_5_collected', localLabel: 'TVA collectée 5,5% (France)', remoteKey: '445712', remoteLabel: '445712 TVA collectée 5,5%' },
      { moduleCode: 'ebp_accounting', mappingType: 'tax', localKey: 'vat_20_deductible', localLabel: 'TVA déductible 20% (Achats)', remoteKey: '445660', remoteLabel: '445660 TVA déductible 20%' },
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'purchase_dropship_eu', localLabel: 'Achats fournisseurs UE', remoteKey: '607100', remoteLabel: 'AC — 607100 Achats UE' },
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'purchase_dropship_cn', localLabel: 'Achats fournisseurs Chine', remoteKey: '607200', remoteLabel: 'AC — 607200 Achats Import' },
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'marketplace_fees', localLabel: 'Commissions marketplaces', remoteKey: '622200', remoteLabel: 'AC — 622200 Commissions MP' },
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'bank_main', localLabel: 'Règlements CB / Virement / Chèque', remoteKey: '512000', remoteLabel: 'BQ — 512000 Banque principale' },
      { moduleCode: 'ebp_accounting', mappingType: 'accounting_account', localKey: 'bank_psp', localLabel: 'Règlements PayPal / Stripe / BNPL', remoteKey: '512200', remoteLabel: 'PP — 512200 Compte PSP' },
    ]);
  }

  // 23. Seed 21 Devises (EUR par défaut en premier + 20 devises courantes)
  const existingCurrencies = await db.select().from(currencies);
  if (existingCurrencies.length === 0) {
    await db.insert(currencies).values([
      { isoCode: 'EUR', name: 'Euro', symbol: '€', exchangeRate: 1.0, decimals: 2, symbolPosition: 'after', isDefault: true, isActive: true, sortOrder: 1 },
      { isoCode: 'USD', name: 'Dollar américain', symbol: '$', exchangeRate: 1.085, decimals: 2, symbolPosition: 'before', isDefault: false, isActive: true, sortOrder: 2 },
      { isoCode: 'GBP', name: 'Livre sterling', symbol: '£', exchangeRate: 0.855, decimals: 2, symbolPosition: 'before', isDefault: false, isActive: true, sortOrder: 3 },
      { isoCode: 'CHF', name: 'Franc suisse', symbol: 'CHF', exchangeRate: 0.96, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: true, sortOrder: 4 },
      { isoCode: 'CAD', name: 'Dollar canadien', symbol: 'CA$', exchangeRate: 1.49, decimals: 2, symbolPosition: 'before', isDefault: false, isActive: true, sortOrder: 5 },
      { isoCode: 'CNY', name: 'Yuan chinois (Renminbi)', symbol: '¥', exchangeRate: 7.82, decimals: 2, symbolPosition: 'before', isDefault: false, isActive: true, sortOrder: 6 },
      { isoCode: 'JPY', name: 'Yen japonais', symbol: '¥', exchangeRate: 164.5, decimals: 0, symbolPosition: 'before', isDefault: false, isActive: false, sortOrder: 7 },
      { isoCode: 'AUD', name: 'Dollar australien', symbol: 'A$', exchangeRate: 1.65, decimals: 2, symbolPosition: 'before', isDefault: false, isActive: false, sortOrder: 8 },
      { isoCode: 'PLN', name: 'Zloty polonais', symbol: 'zł', exchangeRate: 4.31, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 9 },
      { isoCode: 'SEK', name: 'Couronne suédoise', symbol: 'kr', exchangeRate: 11.45, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 10 },
      { isoCode: 'NOK', name: 'Couronne norvégienne', symbol: 'kr', exchangeRate: 11.72, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 11 },
      { isoCode: 'DKK', name: 'Couronne danoise', symbol: 'kr', exchangeRate: 7.46, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 12 },
      { isoCode: 'CZK', name: 'Couronne tchèque', symbol: 'Kč', exchangeRate: 25.25, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 13 },
      { isoCode: 'HUF', name: 'Forint hongrois', symbol: 'Ft', exchangeRate: 398.0, decimals: 0, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 14 },
      { isoCode: 'RON', name: 'Leu roumain', symbol: 'lei', exchangeRate: 4.97, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 15 },
      { isoCode: 'TRY', name: 'Livre turque', symbol: '₺', exchangeRate: 36.8, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 16 },
      { isoCode: 'MAD', name: 'Dirham marocain', symbol: 'MAD', exchangeRate: 10.75, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 17 },
      { isoCode: 'TND', name: 'Dinar tunisien', symbol: 'DT', exchangeRate: 3.36, decimals: 3, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 18 },
      { isoCode: 'AED', name: 'Dirham des Émirats', symbol: 'AED', exchangeRate: 3.98, decimals: 2, symbolPosition: 'after', isDefault: false, isActive: false, sortOrder: 19 },
      { isoCode: 'BRL', name: 'Réal brésilien', symbol: 'R$', exchangeRate: 6.15, decimals: 2, symbolPosition: 'before', isDefault: false, isActive: false, sortOrder: 20 },
      { isoCode: 'MXN', name: 'Peso mexicain', symbol: 'MX$', exchangeRate: 21.4, decimals: 2, symbolPosition: 'before', isDefault: false, isActive: false, sortOrder: 21 },
    ]);
  }

  // 24. Seed Garanties produits par défaut
  const existingWarranties = await db.select().from(productWarranties);
  if (existingWarranties.length === 0) {
    await db.insert(productWarranties).values([
      {
        code: 'warranty_24m',
        name: 'Garantie légale 2 ans (UE)',
        durationMonths: 24,
        description: 'Garantie légale de conformité de 24 mois incluse sur tous nos produits neufs.',
        translations: {
          en: { name: '2-Year EU Legal Warranty', description: '24-month statutory conformity warranty included.' },
          de: { name: '2 Jahre EU-Gewährleistung', description: '24 Monate gesetzliche Gewährleistung inklusive.' },
          es: { name: 'Garantía legal de 2 años (UE)', description: 'Garantía legal de conformidad de 24 meses.' },
          it: { name: 'Garanzia legale 2 anni (UE)', description: 'Garanzia legale di conformità di 24 mesi.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: true,
        sortOrder: 1,
        isActive: true,
      },
      {
        code: 'warranty_12m',
        name: 'Garantie commerciale 1 an',
        durationMonths: 12,
        description: 'Garantie commerciale pièces et échange standard pendant 12 mois.',
        translations: {
          en: { name: '1-Year Commercial Warranty', description: '12-month standard replacement warranty.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: false,
        sortOrder: 2,
        isActive: true,
      },
      {
        code: 'warranty_36m',
        name: 'Garantie constructeur 3 ans',
        durationMonths: 36,
        description: 'Couverture constructeur étendue 36 mois.',
        translations: {
          en: { name: '3-Year Manufacturer Warranty', description: '36-month extended manufacturer coverage.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: false,
        sortOrder: 3,
        isActive: true,
      },
      {
        code: 'warranty_6m',
        name: 'Garantie 6 mois (Reconditionné / Accessoires)',
        durationMonths: 6,
        description: 'Garantie 6 mois adaptée aux accessoires ou articles reconditionnés.',
        translations: {
          en: { name: '6-Month Warranty', description: '6-month warranty for accessories or refurbished items.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: false,
        sortOrder: 4,
        isActive: true,
      },
      {
        code: 'warranty_none',
        name: 'Sans garantie commerciale supplémentaire',
        durationMonths: 0,
        description: 'Consommables ou pièces d’usure hors garantie commerciale.',
        translations: {
          en: { name: 'No Additional Commercial Warranty', description: 'Consumable or wear-and-tear items.' },
        },
        showOnStorefront: false,
        showOnPdf: false,
        isDefault: false,
        sortOrder: 5,
        isActive: true,
      },
    ]);
  }

  // 25. Seed États produits par défaut
  const existingConditions = await db.select().from(productConditions);
  if (existingConditions.length === 0) {
    await db.insert(productConditions).values([
      {
        code: 'new',
        name: 'Neuf (Emballage d’origine scellé)',
        description: 'Produit 100% neuf, jamais utilisé, livré dans son emballage d’origine.',
        googleCondition: 'new',
        marketplaceCode: 'NEW',
        badgeColor: '#16A34A',
        translations: {
          en: { name: 'Brand New', description: '100% new item in original sealed packaging.' },
          de: { name: 'Neu', description: '100% Neuware in Originalverpackung.' },
          es: { name: 'Nuevo', description: 'Producto 100% nuevo en embalaje original.' },
          it: { name: 'Nuovo', description: 'Prodotto 100% nuovo nella confezione originale.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: true,
        sortOrder: 1,
        isActive: true,
      },
      {
        code: 'refurbished_grade_a',
        name: 'Reconditionné — Parfait état (Grade A)',
        description: 'Testé, nettoyé et certifié 100% fonctionnel avec traces d’usage invisibles.',
        googleCondition: 'refurbished',
        marketplaceCode: 'REFURBISHED_A',
        badgeColor: '#2563EB',
        translations: {
          en: { name: 'Refurbished — Grade A', description: 'Tested, cleaned and 100% functional.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: false,
        sortOrder: 2,
        isActive: true,
      },
      {
        code: 'refurbished_grade_b',
        name: 'Reconditionné — Très bon état (Grade B)',
        description: '100% fonctionnel, légères micro-rayures esthétiques possibles.',
        googleCondition: 'refurbished',
        marketplaceCode: 'REFURBISHED_B',
        badgeColor: '#0284C7',
        translations: {
          en: { name: 'Refurbished — Grade B', description: 'Fully functional with light cosmetic marks.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: false,
        sortOrder: 3,
        isActive: true,
      },
      {
        code: 'used_good',
        name: 'Occasion — Bon état',
        description: 'Produit d’occasion vérifié par notre atelier technique.',
        googleCondition: 'used',
        marketplaceCode: 'USED_GOOD',
        badgeColor: '#D97706',
        translations: {
          en: { name: 'Used — Good Condition', description: 'Pre-owned item checked by our workshop.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: false,
        sortOrder: 4,
        isActive: true,
      },
      {
        code: 'clearance_open_box',
        name: 'Déstockage / Boîte ouverte',
        description: 'Produit neuf issu de retour client non utilisé, emballage ouvert.',
        googleCondition: 'new',
        marketplaceCode: 'OPEN_BOX',
        badgeColor: '#7C3AED',
        translations: {
          en: { name: 'Open Box / Clearance', description: 'Unused item with opened packaging.' },
        },
        showOnStorefront: true,
        showOnPdf: true,
        isDefault: false,
        sortOrder: 5,
        isActive: true,
      },
    ]);
  }

  // 26. Backfill allowCreditSlipPdf sur statut Annulée / Remboursée + activer nos 2 nouveaux modules core
  const [cancelledSt] = await db.select().from(orderStatuses).where(eq(orderStatuses.code, 'cancelled')).limit(1);
  if (cancelledSt && !cancelledSt.allowCreditSlipPdf) {
    await db.update(orderStatuses).set({ allowCreditSlipPdf: true }).where(eq(orderStatuses.id, cancelledSt.id));
  }

  for (const autoCode of [
    'marketplace_cron_center',
    'admin_list_columns_manager',
    'ai_central_hub',
    'site_security_shield',
    'mypos_payment',
  ]) {
    const [mRow] = await db.select().from(modules).where(eq(modules.code, autoCode)).limit(1);
    if (mRow && !mRow.isInstalled) {
      const initCfg =
        autoCode === 'marketplace_cron_center'
          ? {
              internalSchedulerEnabled: false,
              internalSchedulerIntervalMinutes: 15,
              includeExtendedInMaster: true,
              ...(mRow.config || {}),
              secretToken: (mRow.config as any)?.secretToken || crypto.randomBytes(24).toString('hex'),
            }
          : (mRow.config || {});
      await db
        .update(modules)
        .set({ isInstalled: true, isEnabled: true, config: initCfg })
        .where(eq(modules.id, mRow.id));
    } else if (mRow && autoCode === 'marketplace_cron_center' && mRow.version !== '2.1.0') {
      const curCfg = (mRow.config || {}) as Record<string, any>;
      await db
        .update(modules)
        .set({
          name: 'Centre Tâches CRON & Synchronisations (Marketplaces, Dropshipping & Boutique)',
          version: '2.1.0',
          latestVersion: '2.1.0',
          config: {
            internalSchedulerEnabled: false,
            internalSchedulerIntervalMinutes: 15,
            includeExtendedInMaster: true,
            ...curCfg,
            secretToken: curCfg.secretToken || crypto.randomBytes(24).toString('hex'),
          },
          updatedAt: new Date(),
        })
        .where(eq(modules.id, mRow.id));
    }
  }

  // 27. Migration réorganisation menus (Part A/B/C/D) :
  // - Déplacer Sunsky Online dans le nouveau menu « Fournisseurs dropship » (dropship_suppliers)
  // - Remapper tout ancien placement pointant vers l'ex-menu « admin_tools »
  // - Nettoyer admin_tools et les onglets déplacés dans company_settings.admin_ui_config
  const allModsForReorg = await db.select().from(modules);
  for (const mRow of allModsForReorg) {
    const cfgObj = ((mRow.config && typeof mRow.config === 'object') ? { ...(mRow.config as Record<string, any>) } : {}) as Record<string, any>;
    let changed = false;

    if (mRow.code === 'sunsky_online' && !cfgObj._migratedToDropshipMenuV1) {
      cfgObj._placement = {
        mode: 'tab',
        tabMenuId: 'dropship_suppliers',
        tabParentKey: '',
        tabLabel: 'Sunsky Online — Connecteur Dropshipping',
        sidebarGroup: 'Vendre',
        sidebarPosition: 'after',
        sidebarAnchorMenuId: 'dropship_suppliers',
        sidebarLabel: 'Sunsky Online',
      };
      cfgObj._migratedToDropshipMenuV1 = true;
      changed = true;
    } else if (cfgObj._placement && typeof cfgObj._placement === 'object' && cfgObj._placement.tabMenuId === 'admin_tools') {
      if (mRow.category === 'supplier_connector') {
        cfgObj._placement = { ...cfgObj._placement, tabMenuId: 'dropship_suppliers', tabParentKey: '' };
      } else if (mRow.code === 'google_ads_center') {
        // Ne pas forcer Centre Google ADS : il s'affichera uniquement quand l'utilisateur le placera dans Marketplaces & Google
        cfgObj._placement = { ...cfgObj._placement, mode: 'background', tabMenuId: 'marketplaces_google', tabParentKey: '' };
      } else if (mRow.category === 'marketplace_connector' || mRow.code.toLowerCase().includes('google')) {
        cfgObj._placement = { ...cfgObj._placement, tabMenuId: 'marketplaces_google', tabParentKey: '' };
      } else {
        cfgObj._placement = { ...cfgObj._placement, tabMenuId: 'catalog', tabParentKey: '' };
      }
      changed = true;
    }

    if (changed) {
      await db.update(modules).set({ config: cfgObj }).where(eq(modules.id, mRow.id));
    }
  }

  const [compRow] = await db.select().from(companySettings).limit(1);
  if (compRow && compRow.adminUiConfig && typeof compRow.adminUiConfig === 'object') {
    const uiObj = { ...(compRow.adminUiConfig as Record<string, any>) };
    if (!uiObj._menuReorgV2Applied && Array.isArray(uiObj.menuItems)) {
      const cleanedMenus = uiObj.menuItems
        .filter((it: any) => it && it.id !== 'admin_tools')
        .map((it: any) => {
          if (it.id === 'catalog' && Array.isArray(it.customTabs)) {
            return {
              ...it,
              customTabs: it.customTabs.filter(
                (t: any) => t && !['categories', 'combinations', 'product_videos'].includes(t.id)
              ),
            };
          }
          return it;
        });
      // Supprimer l'ordre figé des anciens menus natifs afin que la nouvelle hiérarchie (Catalogue -> Brouillons/Catégories/Combinaisons/Vidéos, Documents PDF -> Fournisseurs dropship -> Marketplaces & Google) s'applique proprement
      const customOnly = cleanedMenus.filter((it: any) => Boolean(it.isCustom));
      uiObj.menuItems = customOnly;
      uiObj._menuReorgV2Applied = true;
      await db.update(companySettings).set({ adminUiConfig: uiObj }).where(eq(companySettings.id, compRow.id));
    }
  }

  // 28. Synchronisation versions & nettoyage des identifiants de démo factices (Audit Production)
  // IMPORTANT (Fix bug ré-invitation MAJ) : Ne JAMAIS rétrograder une version déjà mise à jour par l'utilisateur !
  const compareSemver = (a?: string | null, b?: string | null): number => {
    const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  };

  const allModsSync = await db.select().from(modules);
  for (const mRow of allModsSync) {
    const def = CONNECTOR_REGISTRY[mRow.code];
    if (!def) continue;
    const curCfg = ((mRow.config && typeof mRow.config === 'object') ? { ...(mRow.config as Record<string, any>) } : {}) as Record<string, any>;
    let cfgDirty = false;

    if (mRow.code === 'mypos_payment') {
      if (curCfg.sid === '000000000000010') { curCfg.sid = ''; cfgDirty = true; }
      if (curCfg.walletNumber === '61938166610') { curCfg.walletNumber = ''; cfgDirty = true; }
    } else if (mRow.code === 'pay_virement') {
      if (curCfg.bankIban === 'FR76 1020 7000 0100 0123 4567 890') {
        curCfg.bankIban = '';
        curCfg.bankBic = '';
        curCfg.bankName = '';
        cfgDirty = true;
      }
    } else if (mRow.code === 'site_security_shield') {
      if (curCfg.alertEmail === 'securite@maboutique.fr') {
        curCfg.alertEmail = '';
        cfgDirty = true;
      }
    }

    // Préserver la version la plus récente entre la base (déjà mise à jour) et le registre de code
    const upgradedRecorded = typeof curCfg._upgradedToVersion === 'string' ? curCfg._upgradedToVersion : '';
    let effectiveVersion = compareSemver(mRow.version, def.version) >= 0 ? mRow.version : def.version;
    if (upgradedRecorded && compareSemver(upgradedRecorded, effectiveVersion) > 0) {
      effectiveVersion = upgradedRecorded;
    }
    let effectiveLatest = compareSemver(mRow.latestVersion, def.latestVersion) >= 0 ? mRow.latestVersion : def.latestVersion;
    if (compareSemver(effectiveVersion, effectiveLatest) > 0) {
      effectiveLatest = effectiveVersion;
    }

    const metaChanged =
      mRow.version !== effectiveVersion ||
      mRow.latestVersion !== effectiveLatest ||
      mRow.name !== def.name ||
      mRow.description !== def.description;
    if (metaChanged || cfgDirty) {
      await db
        .update(modules)
        .set({
          name: def.name,
          description: def.description,
          version: effectiveVersion,
          latestVersion: effectiveLatest,
          capabilities: def.capabilities,
          ...(cfgDirty ? { config: curCfg } : {}),
          updatedAt: new Date(),
        })
        .where(eq(modules.id, mRow.id));
    }
  }

  // 29. Suppression définitive du module storefront_menus_filters (désormais 100 % natif avec Comparateur & Facettes SEO)
  await db.delete(modules).where(eq(modules.code, 'storefront_menus_filters'));

  // 30. Désactivation du module externe fidélité (désormais 100 % natif avec parrainage & cartes cadeaux)
  await db
    .update(modules)
    .set({ isEnabled: false, updatedAt: new Date() })
    .where(eq(modules.code, 'loyalty_points_cashback'));

  // 31. Passage en 100 % natif de : Mises à jour GitHub, Sauvegarde & Restauration, Gestionnaire FTP, Infos Serveur & Runtime
  // Migration douce des configurations vers company_settings.admin_ui_config puis suppression des anciens modules
  const nativeMigrations: Array<{ moduleCode: string; uiKey: string; transform?: (cfg: Record<string, any>) => Record<string, any> }> = [
    {
      moduleCode: 'github_auto_updater',
      uiKey: 'softwareUpdater',
      transform: (legacyCfg) => {
        if (legacyCfg.repoUrl === 'https://github.com/votre-org/logiciel-ecommerce-dropshipping') {
          legacyCfg.repoUrl = '';
        }
        delete legacyCfg._placement;
        return {
          environment: legacyCfg.environment === 'sandbox' ? 'sandbox' : 'production',
          repoUrl: legacyCfg.repoUrl || '',
          branch: legacyCfg.branch || 'main',
          githubToken: legacyCfg.githubToken || '',
          currentVersion: legacyCfg.currentVersion || '2.8.0',
          autoBackupBeforeUpdate: legacyCfg.autoBackupBeforeUpdate !== false,
          autoApplyDetectedUpdates: true,
          showUpdateModalToEmployees: true,
          notifyOnModulesUpdates: true,
          updateLogs: Array.isArray(legacyCfg.updateLogs) ? legacyCfg.updateLogs : [],
          dismissedByEmployees: {},
        };
      },
    },
    {
      moduleCode: 'system_backup_restore',
      uiKey: 'systemBackup',
      transform: (legacyCfg) => {
        delete legacyCfg._placement;
        return {
          scheduleFrequency: legacyCfg.scheduleFrequency || 'daily',
          storageTarget: legacyCfg.storageTarget || 'local_download',
          retentionCount: Number(legacyCfg.retentionCount ?? 15),
          retentionDaily: 7,
          retentionWeekly: 4,
          retentionMonthly: 6,
          includeMediaManifest: legacyCfg.includeMediaManifest !== false,
          encryptionEnabled: Boolean(legacyCfg.encryptionEnabled ?? true),
          encryptionAlgo: 'aes-256-gcm',
          remoteHost: legacyCfg.remoteHost || '',
          remotePort: Number(legacyCfg.remotePort ?? 22),
          remoteUser: legacyCfg.remoteUser || '',
          remotePath: legacyCfg.remotePath || '/backups',
          s3Bucket: legacyCfg.s3Bucket || legacyCfg.remoteBucket || '',
          s3Region: legacyCfg.s3Region || 'eu-west-3',
          remoteSecret: legacyCfg.remoteSecret || '',
          backupHistory: Array.isArray(legacyCfg.backupHistory) ? legacyCfg.backupHistory : [],
        };
      },
    },
    {
      moduleCode: 'ftp_file_manager',
      uiKey: 'ftpManager',
      transform: (legacyCfg) => {
        delete legacyCfg._placement;
        return {
          environment: legacyCfg.environment === 'sandbox' ? 'sandbox' : 'production',
          ftpProtocol: ['sftp', 'ftps', 'ftp'].includes(legacyCfg.ftpProtocol) ? legacyCfg.ftpProtocol : 'sftp',
          ftpHost: legacyCfg.ftpHost || '',
          ftpPort: Number(legacyCfg.ftpPort ?? 22),
          ftpUsername: legacyCfg.ftpUsername || '',
          ftpPassword: legacyCfg.ftpPassword || '',
          rootPath: legacyCfg.rootPath || '/',
        };
      },
    },
    {
      moduleCode: 'server_php_info',
      uiKey: 'serverRuntime',
      transform: (legacyCfg) => {
        delete legacyCfg._placement;
        return {
          memory_limit: legacyCfg.memory_limit || '512M',
          upload_max_filesize: legacyCfg.upload_max_filesize || '64M',
          post_max_size: legacyCfg.post_max_size || '64M',
          max_execution_time: Number(legacyCfg.max_execution_time ?? 300),
          max_input_vars: Number(legacyCfg.max_input_vars ?? 10000),
          opcache_enable: legacyCfg.opcache_enable !== false,
          display_errors: Boolean(legacyCfg.display_errors),
          gzip_compression: legacyCfg.gzip_compression !== false,
          httpRequestTimeoutMs: 15000,
          jsonBodyLimitMb: 25,
          dbPoolMax: 15,
          dbStatementTimeoutMs: 20000,
          apiRateLimitPerMin: 240,
          cacheTtlSeconds: 120,
          cronConcurrencyLimit: 2,
          logLevel: 'warn',
          maintenanceMode: false,
          maintenanceAllowedIps: '',
        };
      },
    },
    {
      moduleCode: 'google_sitemap',
      uiKey: 'nativeSitemapConfig',
      transform: (legacyCfg) => {
        delete legacyCfg._placement;
        return {
          includeProducts: legacyCfg.includeProducts !== false,
          includeCategories: legacyCfg.includeCategories !== false,
          includeBrands: legacyCfg.includeBrands !== false,
          includeCms: legacyCfg.includeCms !== false,
          includeFacetPages: legacyCfg.includeFacetPages !== false,
          includeImages: legacyCfg.includeImages !== false,
          includeHreflang: legacyCfg.includeHreflang !== false,
          excludeOutOfStock: Boolean(legacyCfg.excludeOutOfStock),
          changefreq: ['hourly', 'daily', 'weekly', 'monthly'].includes(legacyCfg.changefreq)
            ? legacyCfg.changefreq
            : 'daily',
          excludedSlugs: String(legacyCfg.excludedSlugs || ''),
          customPublicBaseUrl: '',
          gscPropertyUrl: '',
          gscVerificationToken: '',
          gscSubmittedAt: '',
          gscNotes: '',
          lastGeneratedAt: new Date().toISOString(),
        };
      },
    },
  ];

  const LEGACY_DROPSHIP_UTILITY_MODULE_CODES = [
    'ean_duplicate_merger',
    'supplier_reliability_scoring',
    'supplier_silent_change_watch',
    'supplier_holiday_calendar',
    'brand_vero_blacklist_shield',
    'supplier_cost_history_charts',
    'supplier_auto_order_rules',
    'product_samples_tracker',
    'universal_ftp_xml_csv_bridge',
  ];

  const [compForNative] = await db.select().from(companySettings).limit(1);
  if (compForNative) {
    const uiObj = ((compForNative.adminUiConfig && typeof compForNative.adminUiConfig === 'object')
      ? { ...(compForNative.adminUiConfig as Record<string, any>) }
      : {}) as Record<string, any>;
    let uiDirty = false;
    for (const mig of nativeMigrations) {
      const [legacyMod] = await db.select().from(modules).where(eq(modules.code, mig.moduleCode)).limit(1);
      if (legacyMod) {
        if (!uiObj[mig.uiKey] && legacyMod.config && typeof legacyMod.config === 'object') {
          const rawCopy = { ...(legacyMod.config as Record<string, any>) };
          uiObj[mig.uiKey] = mig.transform ? mig.transform(rawCopy) : rawCopy;
          uiDirty = true;
        }
        await db.delete(modules).where(eq(modules.code, mig.moduleCode));
      }
    }
    // Supprimer les 9 ex-modules utilitaires dropshipping désormais 100% natifs
    // (les 95 vrais fournisseurs directs ne sont JAMAIS touchés)
    await db.delete(modules).where(inArray(modules.code, LEGACY_DROPSHIP_UTILITY_MODULE_CODES));
    if (uiDirty) {
      await db
        .update(companySettings)
        .set({ adminUiConfig: uiObj as any, updatedAt: new Date() })
        .where(eq(companySettings.id, compForNative.id));
    }
  }

  // 32. Les index PostgreSQL haute performance sont déclarés directement dans src/db/schema.ts (gérés via Drizzle Admin, jamais en DDL au runtime)

  // 33. Nettoyage définitif des anciens modules fournisseurs non conformes
  // (agents dropshipping, annuaires/listes, POD, adulte +18, sites fermés, Chine sans stock UE)
  if (REMOVED_SUPPLIER_MODULE_CODES.length > 0) {
    await db.delete(modules).where(inArray(modules.code, REMOVED_SUPPLIER_MODULE_CODES));
    try {
      const candidateSups = await db
        .select()
        .from(suppliers)
        .where(inArray(suppliers.code, REMOVED_SUPPLIER_DB_CODES));
      for (const sup of candidateSups) {
        const [linkedProd] = await db
          .select({ id: products.id })
          .from(products)
          .where(eq(products.defaultSupplierId, sup.id))
          .limit(1);
        const [linkedMap] = await db
          .select({ id: productSupplierLinks.id })
          .from(productSupplierLinks)
          .where(eq(productSupplierLinks.supplierId, sup.id))
          .limit(1);
        const [linkedOrder] = await db
          .select({ id: orderItems.id })
          .from(orderItems)
          .where(eq(orderItems.supplierId, sup.id))
          .limit(1);
        if (!linkedProd && !linkedMap && !linkedOrder) {
          await db.delete(suppliers).where(eq(suppliers.id, sup.id));
        }
      }
    } catch (cleanErr) {
      console.warn('Non-blocking removed supplier cleanup warning:', cleanErr);
    }
  }

  // 34. Migration idempotente vers les 8 pôles unifiés de Paramétrage (suppression de active_modules_config)
  try {
    const LEGACY_SETTINGS_PARENT_REMAP: Record<string, string> = {
      company: 'general_group',
      customer_order_group: 'orders_customers_group',
      email_payments: 'payments_taxes_group',
      warranties_settings: 'catalog_products_group',
      conditions_settings: 'catalog_products_group',
      active_modules_config: '',
    };

    const allModsForSettingsClean = await db.select().from(modules);
    for (const mRow of allModsForSettingsClean) {
      const cfgObj =
        mRow.config && typeof mRow.config === 'object'
          ? { ...(mRow.config as Record<string, any>) }
          : null;
      if (
        cfgObj &&
        cfgObj._placement &&
        typeof cfgObj._placement === 'object' &&
        cfgObj._placement.tabMenuId === 'settings' &&
        typeof cfgObj._placement.tabParentKey === 'string' &&
        cfgObj._placement.tabParentKey in LEGACY_SETTINGS_PARENT_REMAP
      ) {
        cfgObj._placement = {
          ...cfgObj._placement,
          tabParentKey: LEGACY_SETTINGS_PARENT_REMAP[cfgObj._placement.tabParentKey],
        };
        await db.update(modules).set({ config: cfgObj }).where(eq(modules.id, mRow.id));
      }
    }

    const [compSettingsRow] = await db.select().from(companySettings).limit(1);
    if (compSettingsRow && compSettingsRow.adminUiConfig && typeof compSettingsRow.adminUiConfig === 'object') {
      const uiObj = { ...(compSettingsRow.adminUiConfig as Record<string, any>) };
      if (!uiObj._settingsHierarchyV3Applied) {
        if (Array.isArray(uiObj.menuItems)) {
          uiObj.menuItems = uiObj.menuItems.map((it: any) => {
            if (!it || it.id !== 'settings') return it;
            const customTabsOnly = Array.isArray(it.customTabs)
              ? it.customTabs.filter(
                  (t: any) => t && t.isNative !== true && t.id !== 'active_modules_config'
                )
              : [];
            return {
              ...it,
              customTabs: customTabsOnly,
            };
          });
        }
        uiObj._settingsHierarchyV3Applied = true;
        await db
          .update(companySettings)
          .set({ adminUiConfig: uiObj })
          .where(eq(companySettings.id, compSettingsRow.id));
      }
    }
  } catch (settingsMigrErr) {
    console.warn('Non-blocking settings hierarchy v3 migration warning:', settingsMigrErr);
  }

  // 35. Migration idempotente fusion IA + SEO -> menu unique « IA / SEO » (id: 'ai', section Vendre)
  try {
    const allModsForAiSeo = await db.select().from(modules);
    for (const mRow of allModsForAiSeo) {
      const cfgObj =
        mRow.config && typeof mRow.config === 'object'
          ? { ...(mRow.config as Record<string, any>) }
          : null;
      if (
        cfgObj &&
        cfgObj._placement &&
        typeof cfgObj._placement === 'object' &&
        (cfgObj._placement.tabMenuId === 'seo_pro' || cfgObj._placement.sidebarAnchorMenuId === 'seo_pro')
      ) {
        cfgObj._placement = {
          ...cfgObj._placement,
          tabMenuId: cfgObj._placement.tabMenuId === 'seo_pro' ? 'ai' : cfgObj._placement.tabMenuId,
          tabParentKey: cfgObj._placement.tabMenuId === 'seo_pro' ? '' : cfgObj._placement.tabParentKey,
          sidebarAnchorMenuId:
            cfgObj._placement.sidebarAnchorMenuId === 'seo_pro' ? 'ai' : cfgObj._placement.sidebarAnchorMenuId,
        };
        await db.update(modules).set({ config: cfgObj }).where(eq(modules.id, mRow.id));
      }
    }

    const [compAiSeoRow] = await db.select().from(companySettings).limit(1);
    if (compAiSeoRow && compAiSeoRow.adminUiConfig && typeof compAiSeoRow.adminUiConfig === 'object') {
      const uiObj = { ...(compAiSeoRow.adminUiConfig as Record<string, any>) };
      if (!uiObj._aiSeoUnifiedV1Applied) {
        if (Array.isArray(uiObj.menuItems)) {
          uiObj.menuItems = uiObj.menuItems
            .filter((it: any) => it && it.id !== 'seo_pro')
            .map((it: any) => {
              if (!it || it.id !== 'ai') return it;
              const customTabsOnly = Array.isArray(it.customTabs)
                ? it.customTabs.filter((t: any) => t && t.isNative !== true)
                : [];
              return {
                ...it,
                label: 'IA / SEO',
                group: 'Vendre',
                sectionId: 'sec_vendre',
                customTabs: customTabsOnly,
              };
            });
        }
        uiObj._aiSeoUnifiedV1Applied = true;
        await db
          .update(companySettings)
          .set({ adminUiConfig: uiObj })
          .where(eq(companySettings.id, compAiSeoRow.id));
      }
    }
  } catch (aiSeoMigrErr) {
    console.warn('Non-blocking IA/SEO unified menu migration warning:', aiSeoMigrErr);
  }
}


