import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { and, desc, eq, ilike, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  allocateUnifiedOrderNumber,
  ensureOrderDocumentFromTemplate,
  sanitizePhoneValue,
  syncCustomerAddressToOrders,
} from './documentHelpers.ts';
import { extractCmpConfig, extractLoyaltyConfig } from './nativeCommerceRoutes.ts';
import {
  companySettings,
  languages,
  countries,
  pdfTemplates,
  taxRules,
  shippingZones,
  carriers,
  carrierRanges,
  deliveryBadges,
  orderStatuses,
  categories,
  brands,
  products,
  productImages,
  productVideos,
  productVariants,
  customers,
  orders,
  orderItems,
  orderHistory,
  documents,
  productManuals,
  customerDownloads,
  promotions,
  productStandards,
  rgpdRequests,
  newsletterSubscribers,
  newsletterCampaigns,
  cmsPages,
  footerLinks,
  contactMessages,
  modules,
  currencies,
  productWarranties,
  productConditions,
  aiVideoProjects,
  savRmaReturns,
  savTickets,
  giftCards,
  loyaltyLedger,
  productFeatures,
  productFeatureValues,
  productFeatureAssignments,
} from '../db/schema.ts';
import { enforcePermission, logEmployeeAction, type AuthRequest } from '../middleware/auth.ts';
import { generateProductManualFromScratch, translateManualFromImageOrText } from './ai.ts';
import { CONNECTOR_REGISTRY } from './connectors.ts';
import {
  extractClientIp,
  lookupIpGeolocation,
  computePaymentRiskScore,
  buildPaymentDetails,
  projectPublicPaymentMethod,
  signPaymentToken,
  verifyPaymentToken,
} from './paymentRisk.ts';
import { hashPassword, verifyPassword } from './passwordUtils.ts';
import {
  buildOrderConfirmationEmail,
  buildVerificationOrResetEmailHtml,
  escapeHtml,
  isExternalEmailConfigured,
  sendTransactionalEmail,
} from './emailService.ts';
import { createStockAlertSubscription } from './stockAlertsService.ts';
import {
  getAbandonedCartByToken,
  markAbandonedCartRecovered,
  upsertAbandonedCart,
} from './abandonedCartsService.ts';
import {
  createRealGatewaySession,
  isRealPaymentGatewayCode,
} from './paymentGateways.ts';

function parseId(val: unknown): number | null {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function safeDate(val: unknown): Date | null {
  if (!val || typeof val !== 'string') return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Generates customer download grants for a given order when it enters a status
 * that has product manuals or custom attachments configured.
 */
export async function syncOrderStatusAttachments(params: {
  orderId: number;
  customerId: number | null;
  statusId: number;
  langIso?: string;
}) {
  const [status] = await db.select().from(orderStatuses).where(eq(orderStatuses.id, params.statusId)).limit(1);
  if (!status) return;
  const lang = params.langIso || 'fr';

  const existing = await db.select().from(customerDownloads).where(eq(customerDownloads.orderId, params.orderId));
  const existingKeys = new Set(existing.map((e) => `${e.sourceType}:${e.manualId || e.fileName}`));

  // 1. Custom attachments directly configured on the Order Status
  const customAtts = Array.isArray(status.customAttachments) ? status.customAttachments : [];
  for (const att of customAtts) {
    const fileName = att.nameByLang?.[lang] || att.nameByLang?.fr || Object.values(att.nameByLang || {})[0] || 'document-commande.pdf';
    const key = `status_attachment:${fileName}`;
    if (existingKeys.has(key)) continue;

    let expiresAt: Date | null = null;
    if (att.expirationDate) {
      expiresAt = safeDate(att.expirationDate);
    } else if (att.expirationDays && att.expirationDays > 0) {
      expiresAt = new Date(Date.now() + att.expirationDays * 24 * 60 * 60 * 1000);
    }

    await db.insert(customerDownloads).values({
      token: crypto.randomBytes(18).toString('hex'),
      orderId: params.orderId,
      customerId: params.customerId,
      fileName,
      langIso: lang,
      sourceType: 'status_attachment',
      filePayload: {
        fileDataUrl: att.fileDataUrl || '',
        sourceImages: att.sourceImages || [],
        title: fileName,
      },
      expiresAt,
    });
    existingKeys.add(key);
  }

  // 2. Finalized Product Manuals attached to products in this order
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, params.orderId));
  const prodIds = items.map((i) => i.productId).filter((id): id is number => Boolean(id));
  if (prodIds.length > 0) {
    const manuals = await db.select().from(productManuals).where(inArray(productManuals.productId, prodIds));
    for (const m of manuals) {
      if (!m.isActive || m.status !== 'finalise') continue;
      const statusMatched =
        status.attachProductManuals ||
        (Array.isArray(m.attachOnOrderStatusIds) && m.attachOnOrderStatusIds.includes(status.id));
      if (!statusMatched) continue;

      const key = `manual:${m.id}`;
      if (existingKeys.has(key)) continue;

      const fileName =
        m.pdfFileNames?.[lang] ||
        m.pdfFileNames?.fr ||
        `${m.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${lang}.pdf`;

      let expiresAt: Date | null = null;
      if (m.expirationDate) {
        expiresAt = new Date(m.expirationDate);
      } else if (m.expirationDays > 0) {
        expiresAt = new Date(Date.now() + m.expirationDays * 24 * 60 * 60 * 1000);
      }

      await db.insert(customerDownloads).values({
        token: crypto.randomBytes(18).toString('hex'),
        orderId: params.orderId,
        customerId: params.customerId,
        productId: m.productId,
        manualId: m.id,
        fileName,
        langIso: lang,
        sourceType: 'manual',
        filePayload: { manualId: m.id },
        expiresAt,
      });
      existingKeys.add(key);
    }
  }
}

export function createExtendedAdminRouter(): Router {
  const r = Router();

  // =========================================================================
  // 1. PRODUCT MANUALS & AI MANUAL STUDIO
  // =========================================================================
  const manualSchema = z.object({
    productId: z.number().nullable().optional(),
    importDraftId: z.number().nullable().optional(),
    title: z.string().min(1),
    status: z.enum(['en_preparation', 'finalise']).default('en_preparation'),
    schematized: z.boolean().default(true),
    pdfFileNames: z.record(z.string(), z.string()).default({}),
    sourceImages: z.array(z.string()).default([]),
    translations: z.record(z.string(), z.any()).default({}),
    expirationDays: z.number().int().min(0).max(3650).default(30),
    expirationDate: z.string().nullable().optional(),
    attachOnOrderStatusIds: z.array(z.number()).default([]),
    isActive: z.boolean().default(true),
  });

  r.post('/manuals', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = manualSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données notice invalides.' });
    try {
      const [row] = await db.insert(productManuals).values({
        ...s.data,
        productId: s.data.productId ?? null,
        importDraftId: s.data.importDraftId ?? null,
        expirationDate: safeDate(s.data.expirationDate),
      }).returning();
      await logEmployeeAction(req, 'create', 'product_manual', `Notice créée : ${row.title} (${row.status})`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création notice.' });
    }
  });

  r.put('/manuals/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = manualSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données notice invalides.' });
    try {
      const [row] = await db.update(productManuals).set({
        ...s.data,
        productId: s.data.productId ?? null,
        importDraftId: s.data.importDraftId ?? null,
        expirationDate: safeDate(s.data.expirationDate),
        updatedAt: new Date(),
      }).where(eq(productManuals.id, id)).returning();
      await logEmployeeAction(req, 'update', 'product_manual', `Notice modifiée : ${row.title} (${row.status})`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour notice.' });
    }
  });

  r.delete('/manuals/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(productManuals).where(eq(productManuals.id, id));
      await logEmployeeAction(req, 'delete', 'product_manual', `Notice #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression notice.' });
    }
  });

  r.post('/ai/manual-generate', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = z.object({
      productName: z.string().min(1),
      productDescription: z.string().optional(),
      specsNotes: z.string().optional(),
      schematized: z.boolean().default(true),
      targetLanguages: z.array(z.string()).default(['fr']),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres génération notice invalides.' });
    try {
      const result = await generateProductManualFromScratch(s.data);
      res.json({ translations: result });
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ error: e?.message || 'Erreur IA génération mode d’emploi.' });
    }
  });

  r.post('/ai/manual-translate', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = z.object({
      sourceImageDataUrl: z.string().optional(),
      sourceText: z.string().optional(),
      sourceLang: z.string().default('auto'),
      targetLanguages: z.array(z.string()).default(['fr']),
      schematized: z.boolean().default(true),
      productName: z.string().optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres traduction notice invalides.' });
    try {
      const result = await translateManualFromImageOrText(s.data);
      res.json({ translations: result });
    } catch (e: any) {
      console.error(e);
      res.status(500).json({ error: e?.message || 'Erreur IA traduction mode d’emploi.' });
    }
  });

  // Transfert manuel (ou déclenchement immédiat) d'un mode d'emploi PDF actif vers l'espace Mon Compte du client d'une commande
  r.post('/orders/:id/transfer-manual', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'orders', 'write')) return;
    const orderId = Number(req.params.id);
    const parsed = z.object({ manualId: z.number().int().positive() }).safeParse(req.body);
    if (!Number.isInteger(orderId) || orderId <= 0 || !parsed.success) {
      return res.status(400).json({ error: 'Paramètres de transfert mode d’emploi invalides.' });
    }
    try {
      const [ord] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!ord) return res.status(404).json({ error: 'Commande introuvable.' });

      const [manual] = await db
        .select()
        .from(productManuals)
        .where(eq(productManuals.id, parsed.data.manualId))
        .limit(1);
      if (!manual || !manual.isActive || manual.status !== 'finalise') {
        return res.status(400).json({ error: 'Ce mode d’emploi doit être finalisé et actif pour être transféré.' });
      }

      const existing = await db
        .select()
        .from(customerDownloads)
        .where(eq(customerDownloads.orderId, orderId));
      const already = existing.find((d) => d.sourceType === 'manual' && d.manualId === manual.id);
      if (already) {
        return res.json({ transferred: false, alreadyExists: true, download: already });
      }

      let lang = 'fr';
      if (ord.customerId) {
        const [cust] = await db.select().from(customers).where(eq(customers.id, ord.customerId)).limit(1);
        if (cust?.countryIso && cust.countryIso.toLowerCase() !== 'fr') {
          const guess = cust.countryIso.toLowerCase();
          if (manual.pdfFileNames?.[guess] || manual.translations?.[guess]) lang = guess;
        }
      }
      const fileName =
        manual.pdfFileNames?.[lang] ||
        manual.pdfFileNames?.fr ||
        `${manual.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${lang}.pdf`;

      let expiresAt: Date | null = null;
      if (manual.expirationDate) {
        expiresAt = new Date(manual.expirationDate);
      } else if (manual.expirationDays > 0) {
        expiresAt = new Date(Date.now() + manual.expirationDays * 24 * 60 * 60 * 1000);
      }

      const [created] = await db
        .insert(customerDownloads)
        .values({
          token: crypto.randomBytes(18).toString('hex'),
          orderId,
          customerId: ord.customerId ?? null,
          productId: manual.productId ?? null,
          manualId: manual.id,
          fileName,
          langIso: lang,
          sourceType: 'manual',
          filePayload: { manualId: manual.id },
          expiresAt,
        })
        .returning();

      await logEmployeeAction(
        req,
        'update',
        'order',
        `Mode d’emploi « ${manual.title} » transféré au client pour la commande ${ord.reference}`
      );
      res.status(201).json({ transferred: true, alreadyExists: false, download: created });
    } catch (e) {
      console.error('[POST /orders/:id/transfer-manual]', e);
      res.status(500).json({ error: 'Erreur lors du transfert du mode d’emploi.' });
    }
  });

  // =========================================================================
  // 2. PROMOTIONS & CODES DE RÉDUCTION
  // =========================================================================
  const promoSchema = z.object({
    name: z.string().min(1),
    code: z.string().default(''),
    discountType: z.enum(['percentage', 'fixed']).default('percentage'),
    discountValue: z.number().min(0),
    scopeType: z.enum(['all', 'products', 'categories']).default('all'),
    productIds: z.array(z.number()).default([]),
    categoryIds: z.array(z.number()).default([]),
    startDate: z.string().nullable().optional(),
    endDate: z.string().nullable().optional(),
    minOrderTtc: z.number().min(0).default(0),
    maxUses: z.number().int().min(0).default(0),
    badgeText: z.string().default('Offre spéciale'),
    badgeLogoUrl: z.string().default(''),
    showLogo: z.boolean().default(false),
    badgeBgColor: z.string().default('#DC2626'),
    badgeTextColor: z.string().default('#FFFFFF'),
    displayZones: z.array(z.string()).default(['product_page', 'product_card', 'cart', 'dedicated_promo_page']),
    showEndDate: z.boolean().default(true),
    showBeforeAfterPrice: z.boolean().default(true),
    isActive: z.boolean().default(true),
  });

  r.post('/promotions', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = promoSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données promotion invalides.' });
    try {
      const [row] = await db.insert(promotions).values({
        ...s.data,
        code: s.data.code.trim().toUpperCase(),
        startDate: safeDate(s.data.startDate),
        endDate: safeDate(s.data.endDate),
      }).returning();
      await logEmployeeAction(req, 'create', 'promotion', `Promotion créée : ${row.name} (${row.code || 'Automatique'})`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création promotion.' });
    }
  });

  r.put('/promotions/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = promoSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données promotion invalides.' });
    try {
      const [row] = await db.update(promotions).set({
        ...s.data,
        code: s.data.code.trim().toUpperCase(),
        startDate: safeDate(s.data.startDate),
        endDate: safeDate(s.data.endDate),
      }).where(eq(promotions.id, id)).returning();
      await logEmployeeAction(req, 'update', 'promotion', `Promotion modifiée : ${row.name}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour promotion.' });
    }
  });

  r.delete('/promotions/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(promotions).where(eq(promotions.id, id));
      await logEmployeeAction(req, 'delete', 'promotion', `Promotion #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression promotion.' });
    }
  });

  // =========================================================================
  // 3. NORMES / STANDARDS FR & UE
  // =========================================================================
  const standardSchema = z.object({
    code: z.string().min(1),
    name: z.string().min(1),
    region: z.enum(['FR', 'EU', 'INT']).default('EU'),
    description: z.string().default(''),
    logoUrl: z.string().default(''),
    mandatoryText: z.string().default(''),
    isActive: z.boolean().default(true),
  });

  r.post('/standards', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = standardSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Norme invalide.' });
    try {
      const [row] = await db.insert(productStandards).values({
        ...s.data,
        code: s.data.code.trim().toUpperCase(),
      }).returning();
      await logEmployeeAction(req, 'create', 'product_standard', `Norme ajoutée : ${row.code} — ${row.name}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création norme (code déjà existant ?).' });
    }
  });

  r.put('/standards/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = standardSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Norme invalide.' });
    try {
      const [row] = await db.update(productStandards).set({
        ...s.data,
        code: s.data.code.trim().toUpperCase(),
      }).where(eq(productStandards.id, id)).returning();
      await logEmployeeAction(req, 'update', 'product_standard', `Norme modifiée : ${row.code}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour norme.' });
    }
  });

  r.delete('/standards/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(productStandards).where(eq(productStandards.id, id));
      await logEmployeeAction(req, 'delete', 'product_standard', `Norme #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression norme.' });
    }
  });

  // =========================================================================
  // 4. CMS PAGES, PAGES PERSONNALISÉES & LIENS PIED DE PAGE
  // =========================================================================
  const cmsSchema = z.object({
    title: z.string().min(1),
    slug: z.string().min(1),
    pageType: z.enum(['cms', 'custom_page']).default('cms'),
    editorMode: z.enum(['html', 'text']).default('html'),
    contentHtml: z.string().default(''),
    contentText: z.string().default(''),
    blocksConfig: z.array(z.any()).default([]),
    metaTitle: z.string().default(''),
    metaDescription: z.string().default(''),
    metaKeywords: z.string().default(''),
    robotsIndex: z.boolean().default(true),
    robotsFollow: z.boolean().default(true),
    showInFooter: z.boolean().default(true),
    footerColumn: z.enum(['informations', 'service_client', 'legal', 'boutique']).default('informations'),
    showInHeader: z.boolean().default(false),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
  });

  r.post('/cms-pages', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = cmsSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Page CMS invalide.' });
    try {
      const slug = s.data.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const [row] = await db.insert(cmsPages).values({ ...s.data, slug }).returning();
      await logEmployeeAction(req, 'create', 'cms_page', `Page créée : ${row.title} (/${row.slug})`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création page (slug déjà utilisé ?).' });
    }
  });

  r.put('/cms-pages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = cmsSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Page CMS invalide.' });
    try {
      const slug = s.data.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const [row] = await db.update(cmsPages).set({ ...s.data, slug, updatedAt: new Date() }).where(eq(cmsPages.id, id)).returning();
      await logEmployeeAction(req, 'update', 'cms_page', `Page modifiée : ${row.title}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour page.' });
    }
  });

  r.delete('/cms-pages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(cmsPages).where(eq(cmsPages.id, id));
      await logEmployeeAction(req, 'delete', 'cms_page', `Page CMS #${id} supprimée`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression page.' });
    }
  });

  const footerLinkSchema = z.object({
    columnKey: z.enum(['informations', 'service_client', 'legal', 'boutique']).default('informations'),
    label: z.string().min(1),
    linkType: z.enum(['cms', 'url', 'store_route']).default('cms'),
    targetValue: z.string().min(1),
    openNewTab: z.boolean().default(false),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
  });

  r.post('/footer-links', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = footerLinkSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Lien pied de page invalide.' });
    try {
      const [row] = await db.insert(footerLinks).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'footer_link', `Lien pied de page ajouté : ${row.label}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création lien.' });
    }
  });

  r.put('/footer-links/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = footerLinkSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Lien invalide.' });
    try {
      const [row] = await db.update(footerLinks).set(s.data).where(eq(footerLinks.id, id)).returning();
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour lien.' });
    }
  });

  r.delete('/footer-links/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(footerLinks).where(eq(footerLinks.id, id));
      await logEmployeeAction(req, 'delete', 'footer_link', `Lien pied de page #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression lien.' });
    }
  });

  // =========================================================================
  // 5. NEWSLETTER (ABONNÉS & CAMPAGNES)
  // =========================================================================
  r.post('/newsletter/subscribers', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const s = z.object({
      email: z.string().email(),
      firstName: z.string().default(''),
      lastName: z.string().default(''),
      langIso: z.string().default('fr'),
      status: z.enum(['abonnee', 'desinscrite']).default('abonnee'),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Email abonné invalide.' });
    try {
      const [row] = await db.insert(newsletterSubscribers).values({
        ...s.data,
        email: s.data.email.toLowerCase().trim(),
        source: 'backoffice',
        consentRgpd: true,
        unsubscribeToken: crypto.randomBytes(16).toString('hex'),
      }).returning();
      await logEmployeeAction(req, 'create', 'newsletter_subscriber', `Abonné ajouté : ${row.email}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Cet email est déjà inscrit.' });
    }
  });

  r.put('/newsletter/subscribers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      status: z.enum(['abonnee', 'desinscrite']),
      firstName: z.string().optional(),
      lastName: z.string().optional(),
      langIso: z.string().optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [row] = await db.update(newsletterSubscribers).set({
        ...s.data,
        unsubscribedAt: s.data.status === 'desinscrite' ? new Date() : null,
      }).where(eq(newsletterSubscribers.id, id)).returning();
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour abonné.' });
    }
  });

  r.delete('/newsletter/subscribers/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(newsletterSubscribers).where(eq(newsletterSubscribers.id, id));
      await logEmployeeAction(req, 'delete', 'newsletter_subscriber', `Abonné #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression abonné.' });
    }
  });

  r.post('/newsletter/campaigns', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const s = z.object({
      subject: z.string().min(1),
      htmlContent: z.string().default(''),
      textContent: z.string().default(''),
      targetLang: z.string().default('all'),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Campagne invalide.' });
    try {
      const [row] = await db.insert(newsletterCampaigns).values(s.data).returning();
      await logEmployeeAction(req, 'create', 'newsletter_campaign', `Campagne créée : ${row.subject}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création campagne.' });
    }
  });

  r.post('/newsletter/campaigns/:id/send', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [camp] = await db.select().from(newsletterCampaigns).where(eq(newsletterCampaigns.id, id)).limit(1);
      if (!camp) return res.status(404).json({ error: 'Campagne introuvable.' });
      const subs = await db.select().from(newsletterSubscribers).where(eq(newsletterSubscribers.status, 'abonnee'));
      const matched = camp.targetLang === 'all' ? subs : subs.filter((s) => s.langIso === camp.targetLang);
      const [updated] = await db.update(newsletterCampaigns).set({
        status: 'envoyee',
        sentCount: matched.length,
        sentAt: new Date(),
      }).where(eq(newsletterCampaigns.id, id)).returning();
      await logEmployeeAction(req, 'send', 'newsletter_campaign', `Campagne « ${camp.subject} » envoyée à ${matched.length} abonné(s)`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur envoi campagne.' });
    }
  });

  r.delete('/newsletter/campaigns/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(newsletterCampaigns).where(eq(newsletterCampaigns.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression campagne.' });
    }
  });

  // =========================================================================
  // 6. RGPD REQUESTS & CONTACT MESSAGES ADMIN
  // =========================================================================
  r.put('/rgpd-requests/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      status: z.enum(['en_attente', 'traitee', 'refusee']),
      notes: z.string().default(''),
      anonymizeCustomer: z.boolean().optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données RGPD invalides.' });
    try {
      const [reqRow] = await db.select().from(rgpdRequests).where(eq(rgpdRequests.id, id)).limit(1);
      if (s.data.anonymizeCustomer && reqRow?.customerId) {
        await db.update(customers).set({
          firstName: 'Anonyme',
          lastName: 'RGPD',
          email: `anonyme-${reqRow.customerId}@rgpd.local`,
          phone: '',
          address: '',
          notes: 'Données anonymisées conformément au droit à l’effacement RGPD.',
          isActive: false,
        }).where(eq(customers.id, reqRow.customerId));
      }
      const [updated] = await db.update(rgpdRequests).set({
        status: s.data.status,
        notes: s.data.notes,
        processedAt: s.data.status !== 'en_attente' ? new Date() : null,
      }).where(eq(rgpdRequests.id, id)).returning();
      await logEmployeeAction(req, 'update', 'rgpd_request', `Demande RGPD #${id} -> ${s.data.status}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur traitement demande RGPD.' });
    }
  });

  r.put('/contact-messages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      status: z.enum(['nouveau', 'en_cours', 'resolu']),
      adminReply: z.string().default(''),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données message invalides.' });
    try {
      const [row] = await db.update(contactMessages).set({
        status: s.data.status,
        adminReply: s.data.adminReply,
        updatedAt: new Date(),
      }).where(eq(contactMessages.id, id)).returning();
      await logEmployeeAction(req, 'update', 'contact_message', `Message client #${id} -> ${s.data.status}`);
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour message.' });
    }
  });

  r.delete('/contact-messages/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'customers', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(contactMessages).where(eq(contactMessages.id, id));
      await logEmployeeAction(req, 'delete', 'contact_message', `Message client #${id} supprimé`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression message.' });
    }
  });

  return r;
}

export const DEFAULT_VERIFICATION_EMAIL_SUBJECT = 'Confirmez votre adresse email — {shop_name}';
export const DEFAULT_VERIFICATION_EMAIL_BODY =
  'Bonjour {first_name},\n\nMerci d’avoir créé votre compte client sur {shop_name}.\n\nPour sécuriser votre compte et être certain de bien recevoir vos confirmations de commande, factures et suivis de colis, confirmez votre adresse email en cliquant sur le bouton ci-dessous ou en saisissant le code : {verification_code} (valable {expiry_minutes} minutes).\n\nVous serez automatiquement redirigé vers votre panier / espace client.\n\nÀ très vite,\nL’équipe {shop_name}';
export const DEFAULT_VERIFICATION_EMAIL_BUTTON_LABEL = 'Confirmer mon email et accéder à mon panier';

function resolveCustomerAuthConfig(raw: any) {
  return {
    requirePasswordOnStorefront: raw?.requirePasswordOnStorefront ?? true,
    allowGuestCheckout: raw?.allowGuestCheckout ?? true,
    allowSelfRegistration: raw?.allowSelfRegistration ?? true,
    sendWelcomeEmailWithPassword: raw?.sendWelcomeEmailWithPassword ?? true,
    minPasswordLength: Number(raw?.minPasswordLength) || 8,
    emailVerificationMode: (['non_blocking', 'otp_blocking', 'link_blocking'].includes(raw?.emailVerificationMode)
      ? raw.emailVerificationMode
      : 'non_blocking') as 'non_blocking' | 'otp_blocking' | 'link_blocking',
    requireEmailConfirmationField: raw?.requireEmailConfirmationField ?? true,
    enableEmailTypoSuggestions: raw?.enableEmailTypoSuggestions ?? true,
    showPasswordVisibilityToggle: raw?.showPasswordVisibilityToggle ?? true,
    verificationCodeExpiryMinutes: Math.max(5, Math.min(120, Number(raw?.verificationCodeExpiryMinutes) || 20)),
    verificationRedirectTarget: (raw?.verificationRedirectTarget === 'account' ? 'account' : 'cart') as 'cart' | 'account',
    verificationEmailSubject:
      typeof raw?.verificationEmailSubject === 'string' && raw.verificationEmailSubject.trim()
        ? raw.verificationEmailSubject
        : DEFAULT_VERIFICATION_EMAIL_SUBJECT,
    verificationEmailBody:
      typeof raw?.verificationEmailBody === 'string' && raw.verificationEmailBody.trim()
        ? raw.verificationEmailBody
        : DEFAULT_VERIFICATION_EMAIL_BODY,
    verificationEmailButtonLabel:
      typeof raw?.verificationEmailButtonLabel === 'string' && raw.verificationEmailButtonLabel.trim()
        ? raw.verificationEmailButtonLabel
        : DEFAULT_VERIFICATION_EMAIL_BUTTON_LABEL,
  };
}

const EMAIL_VERIF_SECRET =
  process.env.SESSION_SECRET ||
  process.env.PAYMENT_TOKEN_SECRET ||
  crypto.randomBytes(32).toString('hex');

interface StoredEmailVerificationRecord {
  email: string;
  codeHash: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
  attempts: number;
  verifiedAt?: string;
  redirectTarget: 'cart' | 'account';
  firstName?: string;
  lastName?: string;
}

const emailRequestRateMap = new Map<string, number[]>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function signEmailVerificationProof(email: string, validMinutes = 120): string {
  const emailNorm = email.toLowerCase().trim();
  const exp = Date.now() + validMinutes * 60 * 1000;
  const payload = `${emailNorm}|${exp}`;
  const sig = crypto.createHmac('sha256', EMAIL_VERIF_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
}

function verifyEmailVerificationProof(proof: string | undefined, expectedEmail: string): boolean {
  if (!proof || typeof proof !== 'string') return false;
  try {
    const decoded = Buffer.from(proof, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 3) return false;
    const [email, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Date.now()) return false;
    if (email !== expectedEmail.toLowerCase().trim()) return false;
    const expectedSig = crypto
      .createHmac('sha256', EMAIL_VERIF_SECRET)
      .update(`${email}|${expStr}`)
      .digest('hex');
    return safeEqualHex(sig, expectedSig);
  } catch {
    return false;
  }
}

function checkEmailVerificationRateLimit(emailNorm: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (emailRequestRateMap.get(emailNorm) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 6) return false;
  recent.push(now);
  emailRequestRateMap.set(emailNorm, recent);
  return true;
}

interface StoredPasswordResetRecord {
  email: string;
  customerId: number;
  codeHash: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
  attempts: number;
}

const pwdResetRateMap = new Map<string, number[]>();
const guestLookupRateMap = new Map<string, number[]>();

function checkRateLimitMap(map: Map<string, number[]>, key: string, maxReq: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (map.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxReq) return false;
  recent.push(now);
  map.set(key, recent);
  return true;
}

function signGuestUpgradeToken(customerId: number, email: string, validMinutes = 120): string {
  const emailNorm = email.toLowerCase().trim();
  const exp = Date.now() + validMinutes * 60 * 1000;
  const payload = `${customerId}|${emailNorm}|${exp}`;
  const sig = crypto.createHmac('sha256', EMAIL_VERIF_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
}

function verifyGuestUpgradeToken(token: string | undefined): { customerId: number; email: string } | null {
  if (!token || typeof token !== 'string') return null;
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 4) return null;
    const [cidStr, email, expStr, sig] = parts;
    const customerId = Number(cidStr);
    const exp = Number(expStr);
    if (!Number.isInteger(customerId) || customerId <= 0 || !Number.isFinite(exp) || exp < Date.now()) {
      return null;
    }
    const expectedSig = crypto
      .createHmac('sha256', EMAIL_VERIF_SECRET)
      .update(`${cidStr}|${email}|${expStr}`)
      .digest('hex');
    if (!safeEqualHex(sig, expectedSig)) return null;
    return { customerId, email };
  } catch {
    return null;
  }
}

function computeSafeBaseUrl(req: { protocol?: string; get: (h: string) => string | undefined }): string {
  const fwdProto = (req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const proto = fwdProto === 'https' || fwdProto === 'http' ? fwdProto : req.protocol === 'https' ? 'https' : 'http';
  const rawHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  if (!rawHost || /[^a-zA-Z0-9.:-]/.test(rawHost)) {
    return '';
  }
  return `${proto}://${rawHost}`;
}

function renderTemplateVariables(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([a-z_]+)\}/g, (match, key) => (key in vars ? vars[key] : match));
}

async function issueCustomerEmailVerification(params: {
  email: string;
  firstName?: string;
  lastName?: string;
  redirectTarget?: 'cart' | 'account';
  baseUrl: string;
}) {
  const emailNorm = params.email.toLowerCase().trim();
  const [comp] = await db.select().from(companySettings).limit(1);
  const authCfg = resolveCustomerAuthConfig(comp?.customerAuthConfig);
  const wsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
  const rawRecords = (wsCfg._customerEmailVerifications || {}) as Record<string, StoredEmailVerificationRecord>;

  // Prune records older than 24h to keep JSONB compact
  const nowMs = Date.now();
  const nextRecords: Record<string, StoredEmailVerificationRecord> = {};
  for (const [k, rec] of Object.entries(rawRecords)) {
    const expMs = new Date(rec.expiresAt).getTime();
    const verMs = rec.verifiedAt ? new Date(rec.verifiedAt).getTime() : 0;
    if (expMs > nowMs || (verMs && nowMs - verMs < 24 * 60 * 60 * 1000)) {
      nextRecords[k] = rec;
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const rawToken = crypto.randomBytes(24).toString('hex');
  const expiryMinutes = authCfg.verificationCodeExpiryMinutes;
  const expiresAt = new Date(nowMs + expiryMinutes * 60 * 1000).toISOString();
  const redirectTarget: 'cart' | 'account' =
    params.redirectTarget || authCfg.verificationRedirectTarget || 'cart';

  nextRecords[emailNorm] = {
    email: emailNorm,
    codeHash: sha256Hex(code),
    tokenHash: sha256Hex(rawToken),
    expiresAt,
    createdAt: new Date(nowMs).toISOString(),
    attempts: 0,
    redirectTarget,
    firstName: (params.firstName || '').trim(),
    lastName: (params.lastName || '').trim(),
  };

  if (comp) {
    await db
      .update(companySettings)
      .set({
        workspaceModulesConfig: {
          ...wsCfg,
          _customerEmailVerifications: nextRecords,
        },
        updatedAt: new Date(),
      })
      .where(eq(companySettings.id, comp.id));
  }

  const shopName = comp?.tradeName || comp?.companyName || 'Notre Boutique';
  const relativeLink = `/?verify_email=${rawToken}&redirect=${redirectTarget}`;
  const fullLink = params.baseUrl ? `${params.baseUrl}${relativeLink}` : relativeLink;
  const vars: Record<string, string> = {
    first_name: (params.firstName || '').trim() || 'Client',
    last_name: (params.lastName || '').trim(),
    email: emailNorm,
    shop_name: shopName,
    verification_code: code,
    verification_link: fullLink,
    expiry_minutes: String(expiryMinutes),
  };

  const renderedSubject = renderTemplateVariables(authCfg.verificationEmailSubject, vars);
  const renderedBody = renderTemplateVariables(authCfg.verificationEmailBody, vars);
  const renderedButtonLabel = renderTemplateVariables(authCfg.verificationEmailButtonLabel, vars);

  const mailHtml = buildVerificationOrResetEmailHtml({
    shopName,
    title: 'Confirmez votre adresse email',
    bodyText: renderedBody,
    code,
    actionUrl: fullLink,
    buttonLabel: renderedButtonLabel,
  });

  const mailRes = await sendTransactionalEmail({
    to: emailNorm,
    subject: renderedSubject,
    text: `${renderedBody}\n\nCode de vérification : ${code}\nLien direct : ${fullLink}`,
    html: mailHtml,
    category: 'email_verification',
  });

  const isPreviewFallback = mailRes.via === 'preview';

  return {
    email: emailNorm,
    mode: authCfg.emailVerificationMode,
    expiresAt,
    expiryMinutes,
    redirectTarget,
    deliveredVia: mailRes.via,
    emailDelivered: mailRes.delivered,
    // En l'absence de serveur SMTP/API configuré, on retourne l'aperçu afin que la boutique reste testable
    previewEmail: isPreviewFallback
      ? {
          to: emailNorm,
          fromName: shopName,
          fromEmail: comp?.email || 'contact@boutique.fr',
          subject: renderedSubject,
          body: renderedBody,
          buttonLabel: renderedButtonLabel,
          code,
          verificationToken: rawToken,
          verificationPath: relativeLink,
          verificationUrl: fullLink,
        }
      : null,
  };
}

async function isEmailVerifiedInStore(emailNorm: string, proof?: string): Promise<boolean> {
  if (verifyEmailVerificationProof(proof, emailNorm)) return true;
  const [comp] = await db.select().from(companySettings).limit(1);
  const wsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
  const rawRecords = (wsCfg._customerEmailVerifications || {}) as Record<string, StoredEmailVerificationRecord>;
  const rec = rawRecords[emailNorm];
  if (!rec || !rec.verifiedAt) return false;
  return Date.now() - new Date(rec.verifiedAt).getTime() < 24 * 60 * 60 * 1000;
}

export function createStorefrontPublicRouter(): Router {
  const s = Router();

  // Safe Storefront catalog & config (no internal costs, margins, or private admin data)
  s.get('/catalog', async (_req, res) => {
    try {
      const [
        compRows,
        langRows,
        catRows,
        brandRows,
        prodRows,
        imgRows,
        vidRows,
        varRows,
        promoRows,
        stdRows,
        carrierRows,
        rangeRows,
        badgeRows,
        cmsRows,
        footerRows,
        manualRows,
        countryRows,
        zoneRows,
        activeModuleRows,
        currencyRows,
        warrantyRows,
        conditionRows,
        finalizedVideoRows,
        featureRows,
        featureValueRows,
        featureAssignRows,
      ] = await Promise.all([
        db.select().from(companySettings).limit(1),
        db.select().from(languages).where(eq(languages.isActive, true)).orderBy(languages.sortOrder),
        db.select().from(categories).where(eq(categories.isActive, true)).orderBy(categories.sortOrder),
        db.select().from(brands).where(eq(brands.isActive, true)),
        db.select().from(products).where(eq(products.isActive, true)).orderBy(desc(products.id)),
        db.select().from(productImages).orderBy(productImages.position),
        db.select().from(productVideos).orderBy(productVideos.position),
        db.select().from(productVariants).where(eq(productVariants.isActive, true)),
        db.select().from(promotions).where(eq(promotions.isActive, true)),
        db.select().from(productStandards).where(eq(productStandards.isActive, true)),
        db.select().from(carriers).where(eq(carriers.isActive, true)),
        db.select().from(carrierRanges),
        db.select().from(deliveryBadges).where(eq(deliveryBadges.isActive, true)),
        db.select().from(cmsPages).where(eq(cmsPages.isActive, true)).orderBy(cmsPages.sortOrder),
        db.select().from(footerLinks).where(eq(footerLinks.isActive, true)).orderBy(footerLinks.sortOrder),
        db.select().from(productManuals).where(eq(productManuals.isActive, true)),
        db.select().from(countries).where(eq(countries.isActive, true)),
        db.select().from(shippingZones).where(eq(shippingZones.isActive, true)),
        db.select().from(modules).where(eq(modules.isEnabled, true)),
        db.select().from(currencies).where(eq(currencies.isActive, true)).orderBy(desc(currencies.isDefault), currencies.sortOrder),
        db.select().from(productWarranties).where(eq(productWarranties.isActive, true)).orderBy(productWarranties.sortOrder),
        db.select().from(productConditions).where(eq(productConditions.isActive, true)).orderBy(productConditions.sortOrder),
        db.select().from(aiVideoProjects).where(eq(aiVideoProjects.status, 'finalized')),
        db.select().from(productFeatures).where(eq(productFeatures.isActive, true)).orderBy(productFeatures.sortOrder).catch(() => []),
        db.select().from(productFeatureValues).where(eq(productFeatureValues.isActive, true)).orderBy(productFeatureValues.sortOrder).catch(() => []),
        db.select().from(productFeatureAssignments).orderBy(productFeatureAssignments.sortOrder).catch(() => []),
      ]);

      const featureById = new Map(featureRows.map((f) => [f.id, f]));
      const featureValById = new Map(featureValueRows.map((v) => [v.id, v]));

      const publicPaymentMethods = activeModuleRows
        .filter((m) => m.category.startsWith('payment_'))
        .map((m) => projectPublicPaymentMethod(m));

      const c = compRows[0];
      const safeProducts = prodRows
        .filter((p) => !p.isDraft)
        .map((p) => {
          const aiVids = finalizedVideoRows.filter((v) => v.productId === p.id);
          const directVids = vidRows.filter((v) => {
            if (v.productId !== p.id) return false;
            if (v.url.startsWith('ai_studio_project:')) {
              const projId = Number(v.url.replace('ai_studio_project:', ''));
              return aiVids.some((a) => a.id === projId);
            }
            return true;
          });
          const mergedVideos: Array<{
            id: number;
            productId: number;
            title: string;
            url: string;
            sourceType: string;
            posterUrl: string;
            position: number;
            aiProjectId?: number;
            hookText?: string;
            ctaText?: string;
            priceLabel?: string;
            brandColor?: string;
            scenes?: unknown[];
          }> = directVids.map((v) => {
            const linkedProj =
              v.url.startsWith('ai_studio_project:')
                ? aiVids.find((a) => a.id === Number(v.url.replace('ai_studio_project:', '')))
                : aiVids.find((a) => v.sourceType === 'ai_studio' && (a.renderedVideoUrl === v.url || a.title === v.title));
            return {
              ...v,
              ...(linkedProj
                ? {
                    aiProjectId: linkedProj.id,
                    hookText: linkedProj.hookText,
                    ctaText: linkedProj.ctaText,
                    priceLabel: linkedProj.priceLabel,
                    brandColor: linkedProj.brandColor,
                    scenes: linkedProj.scenes || [],
                  }
                : {}),
            };
          });
          for (const av of aiVids) {
            const alreadyIn = mergedVideos.some(
              (mv) =>
                mv.aiProjectId === av.id ||
                mv.url === `ai_studio_project:${av.id}` ||
                (av.renderedVideoUrl && mv.url === av.renderedVideoUrl)
            );
            if (!alreadyIn) {
              mergedVideos.push({
                id: 900000 + av.id,
                productId: p.id,
                title: av.title,
                url: av.renderedVideoUrl || `ai_studio_project:${av.id}`,
                sourceType: 'ai_studio',
                posterUrl: av.thumbnailUrl || av.scenes?.[0]?.mediaUrl || '',
                position: mergedVideos.length,
                aiProjectId: av.id,
                hookText: av.hookText,
                ctaText: av.ctaText,
                priceLabel: av.priceLabel,
                brandColor: av.brandColor,
                scenes: av.scenes || [],
              });
            }
          }
          return {
            id: p.id,
            sku: p.sku,
            ean13: p.ean13,
            name: p.name,
            slug: p.slug,
            shortDescription: p.shortDescription,
            description: p.description,
            metaTitle: p.metaTitle,
            metaDescription: p.metaDescription,
            translations: p.translations,
            categoryId: p.categoryId,
            subCategoryId: p.subCategoryId,
            categoryIds: Array.isArray(p.categoryIds) ? p.categoryIds : [],
            defaultCategoryId: p.defaultCategoryId ?? null,
            brandId: p.brandId,
            salePriceHt: p.salePriceHt,
            salePriceTtc: p.salePriceTtc,
            internalStock: p.internalStock,
            virtualStock: Math.max(0, p.virtualStock - p.bufferStock),
            lowStockThreshold: p.lowStockThreshold,
            weightKg: p.weightKg,
            hasVariants: p.hasVariants,
            isPack: p.isPack,
            isFeatured: p.isFeatured,
            isNew: p.isNew,
            isSelected: p.isSelected,
            standardIds: p.standardIds || [],
            customComplianceNote: p.customComplianceNote || '',
            warrantyId: p.warrantyId ?? null,
            conditionId: p.conditionId ?? null,
            images: imgRows.filter((i) => i.productId === p.id),
            videos: mergedVideos,
            variants: varRows
              .filter((v) => v.productId === p.id)
              .map((v) => ({
                id: v.id,
                sku: v.sku,
                ean13: v.ean13,
                label: v.label,
                attributes: v.attributes,
                salePriceHt: v.salePriceHt,
                salePriceTtc: v.salePriceTtc,
                internalStock: v.internalStock,
                virtualStock: Math.max(0, v.virtualStock - v.bufferStock),
                isDefault: v.isDefault,
              })),
            hasManual: manualRows.some((m) => m.productId === p.id && m.status === 'finalise'),
            features: featureAssignRows
              .filter((fa) => fa.productId === p.id)
              .map((fa) => {
                const feat = featureById.get(fa.featureId);
                if (!feat) return null;
                const valRow = fa.featureValueId ? featureValById.get(fa.featureValueId) : null;
                const resolvedVal = (fa.customValue || '').trim() || valRow?.value || '';
                if (!resolvedVal) return null;
                return {
                  featureId: feat.id,
                  name: feat.name,
                  publicName: feat.publicName || feat.name,
                  unit: feat.unit || '',
                  value: resolvedVal,
                  showInProductSheet: feat.showInProductSheet,
                  showInFilters: feat.showInFilters,
                  translations: feat.translations || {},
                  valueTranslations: valRow?.translations || {},
                };
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x)),
          };
        });

      res.json({
        company: c
          ? {
              companyName: c.companyName,
              tradeName: c.tradeName,
              address: c.address,
              postalCode: c.postalCode,
              city: c.city,
              countryIso: c.countryIso,
              email: c.email,
              phone: c.phone,
              currency: c.currency,
              logoUrl: c.logoUrl,
              storefrontLogoUrl: c.storefrontLogoUrl,
              prepDelayMin: c.prepDelayMin,
              prepDelayMax: c.prepDelayMax,
              prepDelayUnit: c.prepDelayUnit,
              prepDelayLogoUrl: c.prepDelayLogoUrl,
              showPrepLogo: c.showPrepLogo,
              showPrepOnProduct: c.showPrepOnProduct,
              showPrepOnCart: c.showPrepOnCart,
              rgpdSettings: c.rgpdSettings || {},
              storefrontConfig: c.storefrontConfig || {},
              contactConfig: c.contactConfig || {},
              brandLogoConfig: c.brandLogoConfig || { widthPx: 96, heightPx: 96, fitMode: 'contain' },
              customerAuthConfig: resolveCustomerAuthConfig(c.customerAuthConfig),
            }
          : null,
        languages: langRows,
        categories: catRows,
        brands: brandRows,
        products: safeProducts,
        promotions: promoRows,
        standards: stdRows,
        carriers: carrierRows.map((cr) => ({
          ...cr,
          ranges: rangeRows.filter((rg) => rg.carrierId === cr.id),
        })),
        deliveryBadges: badgeRows,
        cmsPages: cmsRows,
        footerLinks: footerRows,
        countries: countryRows.filter((co) => co.shippingAllowed),
        shippingZones: zoneRows,
        paymentMethods: publicPaymentMethods,
        menusFiltersEnabled: true,
        loyaltyConfig: extractLoyaltyConfig(c),
        cmpConfig: extractCmpConfig(c),
        currencies: currencyRows,
        productWarranties: warrantyRows,
        productConditions: conditionRows,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement boutique.' });
    }
  });

  // Storefront Guest / Account Checkout
  s.post('/checkout', async (req, res) => {
    const schema = z.object({
      isGuest: z.boolean().default(true),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      company: z.string().default(''),
      email: z.string().email(),
      phone: z.string().default(''),
      address1: z.string().min(2),
      postalCode: z.string().min(2),
      city: z.string().min(1),
      countryIso: z.string().default('FR'),
      hasSeparateBillingAddress: z.boolean().default(false),
      billingAddress: z
        .object({
          firstName: z.string().default(''),
          lastName: z.string().default(''),
          company: z.string().default(''),
          phone: z.string().default(''),
          address: z.string().default(''),
          postalCode: z.string().default(''),
          city: z.string().default(''),
          countryIso: z.string().default('FR'),
        })
        .nullable()
        .optional(),
      createAccountPassword: z.string().optional(),
      emailVerificationProof: z.string().optional(),
      carrierId: z.number().nullable().optional(),
      promoCode: z.string().default(''),
      giftCardCode: z.string().default(''),
      redeemLoyaltyPoints: z.number().int().min(0).default(0),
      referralCode: z.string().default(''),
      customerNote: z.string().default(''),
      langIso: z.string().default('fr'),
      newsletterOptIn: z.boolean().default(false),
      cgvAccepted: z.boolean().refine((v) => v === true, {
        message: 'Vous devez accepter les Conditions Générales de Vente (CGV) pour valider votre commande.',
      }),
      paymentMethodCode: z.string().min(1),
      installments: z.number().int().min(1).max(36).default(1),
      items: z
        .array(
          z.object({
            productId: z.number(),
            variantId: z.number().nullable().optional(),
            quantity: z.number().int().min(1).max(100),
          })
        )
        .min(1),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      return res.status(400).json({
        error: firstIssue && firstIssue.includes('CGV')
          ? firstIssue
          : 'Informations de commande, acceptation des CGV ou moyen de paiement incomplets.',
      });
    }

    try {
      const input = parsed.data;
      const [payMod] = await db
        .select()
        .from(modules)
        .where(eq(modules.code, input.paymentMethodCode))
        .limit(1);
      if (!payMod || !payMod.isEnabled || !payMod.category.startsWith('payment_')) {
        return res.status(400).json({ error: 'Le moyen de paiement sélectionné n’est pas activé.' });
      }
      const pubPay = projectPublicPaymentMethod(payMod);
      const emailNorm = input.email.toLowerCase().trim();

      const [compRow] = await db.select().from(companySettings).limit(1);
      const authCfg = resolveCustomerAuthConfig(compRow?.customerAuthConfig);

      // Upsert or create customer
      let [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      let newlyCreatedAccount = false;

      const pickCleanName = (raw: string, fallback?: string | null) => {
        const t = String(raw || '').trim();
        if (t && !t.includes('@')) return t;
        const fb = String(fallback || '').trim();
        return fb && !fb.includes('@') ? fb : '';
      };
      const cleanFirstName = pickCleanName(input.firstName, cust?.firstName);
      const cleanLastName = pickCleanName(input.lastName, cust?.lastName);
      if (!cleanFirstName || !cleanLastName) {
        return res.status(400).json({
          error: 'Le prénom et le nom ne peuvent pas contenir une adresse email. Veuillez vérifier vos coordonnées.',
        });
      }
      const cleanPhone = sanitizePhoneValue(input.phone) || sanitizePhoneValue(cust?.phone);

      const useSeparateBilling = Boolean(
        input.hasSeparateBillingAddress && input.billingAddress && input.billingAddress.address.trim()
      );
      const normalizedBilling = useSeparateBilling && input.billingAddress
        ? {
            firstName: pickCleanName(input.billingAddress.firstName, cleanFirstName) || cleanFirstName,
            lastName: pickCleanName(input.billingAddress.lastName, cleanLastName) || cleanLastName,
            company: input.billingAddress.company.trim() || '',
            phone: sanitizePhoneValue(input.billingAddress.phone) || cleanPhone,
            address: input.billingAddress.address.trim(),
            postalCode: input.billingAddress.postalCode.trim() || input.postalCode,
            city: input.billingAddress.city.trim() || input.city,
            countryIso: input.billingAddress.countryIso || input.countryIso,
          }
        : null;

      if (!input.isGuest && !cust && (authCfg.emailVerificationMode === 'otp_blocking' || authCfg.emailVerificationMode === 'link_blocking')) {
        const verified = await isEmailVerifiedInStore(emailNorm, input.emailVerificationProof);
        if (!verified) {
          return res.status(403).json({
            error:
              authCfg.emailVerificationMode === 'otp_blocking'
                ? 'Veuillez saisir le code à 6 chiffres envoyé à votre adresse email pour confirmer votre compte avant de payer.'
                : 'Veuillez cliquer sur le lien de confirmation envoyé à votre adresse email avant de finaliser la commande.',
            requiresEmailVerification: true,
            emailVerificationMode: authCfg.emailVerificationMode,
          });
        }
      }

      if (!cust) {
        const pwdPatch =
          !input.isGuest && input.createAccountPassword && input.createAccountPassword.trim().length >= 6
            ? { passwordHash: hashPassword(input.createAccountPassword.trim()), passwordUpdatedAt: new Date() }
            : {};
        newlyCreatedAccount = !input.isGuest;
        [cust] = await db.insert(customers).values({
          firstName: cleanFirstName,
          lastName: cleanLastName,
          company: input.company,
          email: emailNorm,
          phone: cleanPhone,
          marketplaceSource: 'boutique_directe',
          address: input.address1,
          postalCode: input.postalCode,
          city: input.city,
          countryIso: input.countryIso,
          hasSeparateBillingAddress: useSeparateBilling,
          billingAddress: normalizedBilling,
          ...pwdPatch,
          notes: input.isGuest ? 'Commande en mode invité' : 'Compte client créé depuis la boutique vitrine',
        }).returning();
      } else if (useSeparateBilling && normalizedBilling) {
        [cust] = await db.update(customers).set({
          hasSeparateBillingAddress: true,
          billingAddress: normalizedBilling,
        }).where(eq(customers.id, cust.id)).returning();
      }

      if (input.newsletterOptIn) {
        await db.insert(newsletterSubscribers).values({
          email: emailNorm,
          firstName: cleanFirstName,
          lastName: cleanLastName,
          langIso: input.langIso,
          source: 'checkout',
          status: 'abonnee',
          consentRgpd: true,
          unsubscribeToken: crypto.randomBytes(16).toString('hex'),
        }).onConflictDoNothing();
      }

      const prodIds = input.items.map((i) => i.productId);
      const dbProds = await db.select().from(products).where(inArray(products.id, prodIds));
      const dbVars = await db.select().from(productVariants).where(inArray(productVariants.productId, prodIds));
      const activePromos = await db.select().from(promotions).where(eq(promotions.isActive, true));
      const now = new Date();

      let subtotalHt = 0;
      let subtotalTtc = 0;
      let costTotalHt = 0;
      const orderLines: any[] = [];

      for (const line of input.items) {
        const prod = dbProds.find((p) => p.id === line.productId);
        if (!prod) continue;
        const variant = line.variantId ? dbVars.find((v) => v.id === line.variantId) : null;
        let unitTtc = variant ? variant.salePriceTtc : prod.salePriceTtc;
        let unitHt = variant ? variant.salePriceHt : prod.salePriceHt;
        const unitCostHt = variant ? variant.purchasePriceHt : prod.purchasePriceHt;

        // Apply automatic product/category promotions (no code required)
        const autoPromo = activePromos.find((pr) => {
          if (pr.code) return false;
          if (pr.startDate && new Date(pr.startDate) > now) return false;
          if (pr.endDate && new Date(pr.endDate) < now) return false;
          if (pr.scopeType === 'all') return true;
          if (pr.scopeType === 'products') return pr.productIds.includes(prod.id);
          if (pr.scopeType === 'categories') return Boolean(prod.categoryId && pr.categoryIds.includes(prod.categoryId));
          return false;
        });

        if (autoPromo) {
          const factor = unitHt > 0 ? unitTtc / unitHt : 1.2;
          if (autoPromo.discountType === 'percentage') {
            unitTtc = Number((unitTtc * (1 - autoPromo.discountValue / 100)).toFixed(2));
          } else {
            unitTtc = Math.max(0, Number((unitTtc - autoPromo.discountValue).toFixed(2)));
          }
          unitHt = Number((unitTtc / factor).toFixed(2));
        }

        subtotalHt += unitHt * line.quantity;
        subtotalTtc += unitTtc * line.quantity;
        costTotalHt += unitCostHt * line.quantity;

        orderLines.push({
          productId: prod.id,
          variantId: variant?.id ?? null,
          supplierId: prod.defaultSupplierId,
          sku: variant ? variant.sku : prod.sku,
          productName: prod.name,
          variantLabel: variant ? variant.label : '',
          quantity: line.quantity,
          unitPriceHt: unitHt,
          unitPriceTtc: unitTtc,
          unitCostHt,
          taxRate: 20,
          stockSource: (variant ? variant.internalStock : prod.internalStock) >= line.quantity ? 'internal' : 'supplier_virtual',
        });
      }

      // Apply coupon promo code if provided
      let discountTtc = 0;
      let appliedCode = '';
      if (input.promoCode.trim()) {
        const codeUpper = input.promoCode.trim().toUpperCase();
        const coupon = activePromos.find(
          (pr) =>
            pr.code.toUpperCase() === codeUpper &&
            (!pr.startDate || new Date(pr.startDate) <= now) &&
            (!pr.endDate || new Date(pr.endDate) >= now) &&
            subtotalTtc >= pr.minOrderTtc &&
            (pr.maxUses === 0 || pr.usedCount < pr.maxUses)
        );
        if (coupon) {
          appliedCode = coupon.code;
          discountTtc =
            coupon.discountType === 'percentage'
              ? Number((subtotalTtc * (coupon.discountValue / 100)).toFixed(2))
              : Math.min(subtotalTtc, coupon.discountValue);
          await db.update(promotions).set({ usedCount: coupon.usedCount + 1 }).where(eq(promotions.id, coupon.id));
        }
      }

      // Native Loyalty, Referral & e-Gift Cards application
      const [compForLoyalty] = await db.select().from(companySettings).limit(1);
      const loyaltyCfg = extractLoyaltyConfig(compForLoyalty);
      let appliedGiftCard: { id: number; code: string; usedEur: number; newBalance: number } | null = null;
      let redeemedPointsCount = 0;
      let redeemedPointsEur = 0;
      let appliedReferral: { referrerId: number; code: string; discountEur: number } | null = null;

      // 1. Referral discount (if eligible)
      if (loyaltyCfg.referralEnabled && input.referralCode.trim() && !cust.referredByCode) {
        const refUpper = input.referralCode.trim().toUpperCase();
        const [referrer] = await db
          .select()
          .from(customers)
          .where(ilike(customers.referralCode, refUpper))
          .limit(1);
        if (referrer && referrer.id !== cust.id && referrer.email.toLowerCase() !== emailNorm) {
          const refDiscount = Math.min(Math.max(0, subtotalTtc - discountTtc), loyaltyCfg.refereeDiscountEur);
          if (refDiscount > 0) {
            discountTtc = Number((discountTtc + refDiscount).toFixed(2));
            appliedReferral = { referrerId: referrer.id, code: referrer.referralCode, discountEur: refDiscount };
            appliedCode = appliedCode ? `${appliedCode}+PARR:${referrer.referralCode}` : `PARR:${referrer.referralCode}`;
          }
        }
      }

      // 2. Redeem Loyalty Points
      if (loyaltyCfg.enabled && input.redeemLoyaltyPoints >= loyaltyCfg.minRedeemPoints && (cust.loyaltyPoints || 0) >= input.redeemLoyaltyPoints) {
        const usablePts = Math.min(input.redeemLoyaltyPoints, cust.loyaltyPoints || 0);
        const maxDiscountByRule = Number(((subtotalTtc * (loyaltyCfg.maxRedeemPercentOfCart || 50)) / 100).toFixed(2));
        const rawPtsEur = Number((usablePts * loyaltyCfg.pointValueEur).toFixed(2));
        const remainingToPay = Math.max(0, subtotalTtc - discountTtc);
        redeemedPointsEur = Math.min(rawPtsEur, maxDiscountByRule, remainingToPay);
        if (redeemedPointsEur > 0) {
          redeemedPointsCount = Math.min(usablePts, Math.ceil(redeemedPointsEur / Math.max(0.0001, loyaltyCfg.pointValueEur)));
          discountTtc = Number((discountTtc + redeemedPointsEur).toFixed(2));
          appliedCode = appliedCode ? `${appliedCode}+PTS:${redeemedPointsCount}` : `PTS:${redeemedPointsCount}`;
        }
      }

      // 3. Apply e-Gift Card
      if (loyaltyCfg.giftCardsEnabled && input.giftCardCode.trim()) {
        const gcCode = input.giftCardCode.trim().toUpperCase();
        const [card] = await db.select().from(giftCards).where(eq(giftCards.code, gcCode)).limit(1);
        if (
          card &&
          card.status === 'active' &&
          (!card.expiresAt || new Date(card.expiresAt).getTime() >= Date.now()) &&
          card.remainingBalanceEur > 0
        ) {
          const remainingCart = Math.max(0, subtotalTtc - discountTtc);
          const usedEur = Number(Math.min(card.remainingBalanceEur, remainingCart).toFixed(2));
          if (usedEur > 0) {
            const newBalance = Number(Math.max(0, card.remainingBalanceEur - usedEur).toFixed(2));
            discountTtc = Number((discountTtc + usedEur).toFixed(2));
            appliedGiftCard = { id: card.id, code: card.code, usedEur, newBalance };
            appliedCode = appliedCode ? `${appliedCode}+GC:${card.code}` : `GC:${card.code}`;
          }
        }
      }

      // Carrier shipping cost
      let shippingHt = 0;
      if (input.carrierId) {
        const [cr] = await db.select().from(carriers).where(eq(carriers.id, input.carrierId)).limit(1);
        if (cr) {
          if (cr.freeShippingThreshold > 0 && subtotalTtc >= cr.freeShippingThreshold) {
            shippingHt = 0;
          } else {
            const ranges = await db.select().from(carrierRanges).where(eq(carrierRanges.carrierId, cr.id));
            shippingHt = Number(((ranges[0]?.priceHt ?? 5.9) + cr.handlingFeeHt).toFixed(2));
          }
        }
      }

      const discountHt = Number((discountTtc / 1.2).toFixed(2));
      const finalTotalTtc = Number((Math.max(0, subtotalTtc - discountTtc) + shippingHt * 1.2).toFixed(2));
      const finalSubtotalHt = Number(Math.max(0, subtotalHt - discountHt).toFixed(2));
      const taxTotal = Number((finalTotalTtc - finalSubtotalHt - shippingHt).toFixed(2));

      const statuses = await db.select().from(orderStatuses).orderBy(orderStatuses.sortOrder);
      const awaitingStatus = statuses.find((st) => st.code === 'awaiting_payment') || statuses[0];
      const ref = await allocateUnifiedOrderNumber();
      const txId = `TX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      // Persist gift card deduction, points redemption, referral rewards & earned points
      if (appliedGiftCard) {
        await db
          .update(giftCards)
          .set({
            remainingBalanceEur: appliedGiftCard.newBalance,
            status: appliedGiftCard.newBalance <= 0.01 ? 'used' : 'active',
            orderReference: ref,
            updatedAt: new Date(),
          })
          .where(eq(giftCards.id, appliedGiftCard.id));
      }

      let updatedCustomerPoints = Number(cust.loyaltyPoints || 0);
      if (redeemedPointsCount > 0) {
        updatedCustomerPoints = Math.max(0, updatedCustomerPoints - redeemedPointsCount);
        await db.insert(loyaltyLedger).values({
          customerId: cust.id,
          customerEmail: emailNorm,
          type: 'redeem_order',
          pointsDelta: -redeemedPointsCount,
          euroValue: -redeemedPointsEur,
          orderReference: ref,
          note: `Utilisation de ${redeemedPointsCount} points sur la commande ${ref}`,
        });
      }

      const earnedPoints = loyaltyCfg.enabled
        ? Math.floor(Math.max(0, subtotalTtc - discountTtc) * (loyaltyCfg.pointsPerEuro || 10))
        : 0;
      if (earnedPoints > 0) {
        updatedCustomerPoints += earnedPoints;
        await db.insert(loyaltyLedger).values({
          customerId: cust.id,
          customerEmail: emailNorm,
          type: 'earn_order',
          pointsDelta: earnedPoints,
          euroValue: Number((earnedPoints * loyaltyCfg.pointValueEur).toFixed(2)),
          orderReference: ref,
          note: `Points fidélité gagnés sur la commande ${ref}`,
        });
      }

      if (appliedReferral) {
        const [referrerRow] = await db.select().from(customers).where(eq(customers.id, appliedReferral.referrerId)).limit(1);
        if (referrerRow) {
          const bonusPts = loyaltyCfg.referrerBonusPoints || 500;
          await db
            .update(customers)
            .set({ loyaltyPoints: Number(referrerRow.loyaltyPoints || 0) + bonusPts })
            .where(eq(customers.id, referrerRow.id));
          await db.insert(loyaltyLedger).values({
            customerId: referrerRow.id,
            customerEmail: referrerRow.email.toLowerCase(),
            type: 'referral_bonus_referrer',
            pointsDelta: bonusPts,
            euroValue: Number((bonusPts * loyaltyCfg.pointValueEur).toFixed(2)),
            orderReference: ref,
            referralCode: appliedReferral.code,
            note: `Bonus parrainage suite à la commande ${ref} de ${emailNorm}`,
          });
        }
        await db.insert(loyaltyLedger).values({
          customerId: cust.id,
          customerEmail: emailNorm,
          type: 'referral_bonus_referee',
          pointsDelta: 0,
          euroValue: appliedReferral.discountEur,
          orderReference: ref,
          referralCode: appliedReferral.code,
          note: `Remise filleul -${appliedReferral.discountEur.toFixed(2)} € avec le code ${appliedReferral.code}`,
        });
      }

      if (redeemedPointsCount > 0 || earnedPoints > 0 || appliedReferral) {
        await db
          .update(customers)
          .set({
            loyaltyPoints: updatedCustomerPoints,
            ...(appliedReferral ? { referredByCode: appliedReferral.code } : {}),
          })
          .where(eq(customers.id, cust.id));
      }

      const isOffline = payMod.category === 'payment_offline';
      const initialPaymentStatus = isOffline
        ? payMod.code === 'pay_cheque'
          ? 'en_attente_cheque'
          : 'en_attente_virement'
        : 'en_attente_partenaire';

      const priorOrders = await db.select().from(orders).where(eq(orders.customerId, cust.id));
      const clientIp = extractClientIp(req);
      const geo = await lookupIpGeolocation(clientIp);
      const risk = computePaymentRiskScore({
        geo,
        shippingCountryIso: input.countryIso,
        totalTtc: finalTotalTtc,
        isGuest: input.isGuest,
        email: emailNorm,
        paymentCategory: payMod.category,
        priorOrdersCount: priorOrders.length,
      });

      const methodLabel =
        input.installments > 1
          ? `${pubPay.displayLabel} (${input.installments}×)`
          : pubPay.displayLabel;

      const isRealGateway = isRealPaymentGatewayCode(payMod.code);
      if (isRealGateway) {
        const modCfg = (payMod.config || {}) as Record<string, any>;
        if (payMod.code === 'pay_stripe' && !String(modCfg.secretKey || '').trim().startsWith('sk_')) {
          return res.status(400).json({
            error:
              'La passerelle Stripe est activée mais sa clé secrète API (sk_test_... / sk_live_...) n’est pas encore renseignée dans Administration → Modules.',
          });
        }
        if (
          payMod.code === 'pay_paypal' &&
          (!String(modCfg.clientId || '').trim() || !String(modCfg.clientSecret || '').trim())
        ) {
          return res.status(400).json({
            error:
              'La passerelle PayPal est activée mais ses identifiants REST API (Client ID / Client Secret) ne sont pas encore renseignés dans Administration → Modules.',
          });
        }
        if (
          payMod.code === 'pay_mollie' &&
          !String(modCfg.apiKey || '').trim().startsWith('test_') &&
          !String(modCfg.apiKey || '').trim().startsWith('live_')
        ) {
          return res.status(400).json({
            error:
              'La passerelle Mollie est activée mais sa clé API (test_... / live_...) n’est pas encore renseignée dans Administration → Modules.',
          });
        }
      }

      const partnerUrlBase = CONNECTOR_REGISTRY[payMod.code]?.partnerCheckoutUrl || '';
      let partnerRedirectUrl =
        !isRealGateway && partnerUrlBase
          ? `${partnerUrlBase}${partnerUrlBase.includes('?') ? '&' : '?'}tx=${encodeURIComponent(txId)}&ref=${encodeURIComponent(ref)}&amount=${finalTotalTtc.toFixed(2)}`
          : '';
      let activeTxId = txId;
      let gatewayMode: 'live_api' | 'partner_standard' | 'offline' = isOffline
        ? 'offline'
        : isRealGateway
          ? 'live_api'
          : 'partner_standard';

      const paymentDetails = buildPaymentDetails({
        methodCode: payMod.code,
        methodName: methodLabel,
        category: payMod.category,
        providerUrl: partnerRedirectUrl || undefined,
        transactionId: txId,
        installments: input.installments,
        customerInfoText: pubPay.customerInfoText || undefined,
        geo,
        risk,
      });

      const [created] = await db.insert(orders).values({
        reference: ref,
        customerId: cust.id,
        marketplaceSource: 'boutique_directe',
        statusId: awaitingStatus?.id ?? null,
        carrierId: input.carrierId ?? null,
        subtotalHt: finalSubtotalHt,
        shippingHt,
        taxTotal,
        totalTtc: finalTotalTtc,
        costTotalHt: Number(costTotalHt.toFixed(2)),
        estimatedMarginHt: Number((finalSubtotalHt - costTotalHt).toFixed(2)),
        promoCode: appliedCode,
        discountHt,
        discountTtc,
        isGuest: input.isGuest,
        paymentMethodCode: payMod.code,
        paymentMethodName: methodLabel,
        paymentStatus: initialPaymentStatus,
        paymentTransactionId: txId,
        paymentRiskScore: risk.riskScore,
        paymentDetails,
        shippingAddress: {
          firstName: cleanFirstName,
          lastName: cleanLastName,
          company: input.company || undefined,
          address1: input.address1,
          postalCode: input.postalCode,
          city: input.city,
          countryIso: input.countryIso,
          phone: cleanPhone,
        },
        billingAddress: normalizedBilling
          ? {
              firstName: normalizedBilling.firstName,
              lastName: normalizedBilling.lastName,
              company: normalizedBilling.company || undefined,
              phone: normalizedBilling.phone || undefined,
              address1: normalizedBilling.address,
              postalCode: normalizedBilling.postalCode,
              city: normalizedBilling.city,
              countryIso: normalizedBilling.countryIso,
            }
          : {
              firstName: cleanFirstName,
              lastName: cleanLastName,
              company: input.company || undefined,
              phone: cleanPhone || undefined,
              address1: input.address1,
              postalCode: input.postalCode,
              city: input.city,
              countryIso: input.countryIso,
            },
        customerNote: input.customerNote,
        internalNote: (() => {
          const now = new Date();
          const pad = (n: number) => String(n).padStart(2, '0');
          const ts = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}h${pad(now.getMinutes())}`;
          return `- ${ts} : Commande vitrine enregistrée (${methodLabel} — CGV acceptées — IP ${geo.ipAddress}, ${geo.countryName}, score risque ${risk.riskScore}/100).`;
        })(),
      }).returning();

      for (const line of orderLines) {
        await db.insert(orderItems).values({ ...line, orderId: created.id });
      }

      // Créer la vraie session API sur Stripe / PayPal / Mollie si applicable
      if (isRealGateway) {
        try {
          const gwSession = await createRealGatewaySession({
            moduleRow: payMod,
            orderId: created.id,
            reference: created.reference,
            totalTtc: created.totalTtc,
            itemsCount: orderLines.reduce((sum, l) => sum + l.quantity, 0),
            customerEmail: emailNorm,
            customerName: `${input.firstName} ${input.lastName}`.trim(),
            baseUrl: computeSafeBaseUrl(req),
          });
          partnerRedirectUrl = gwSession.checkoutUrl;
          activeTxId = gwSession.providerSessionId;
          await db
            .update(orders)
            .set({
              paymentTransactionId: activeTxId,
              paymentDetails: {
                ...paymentDetails,
                transactionId: activeTxId,
                providerUrl: partnerRedirectUrl,
              } as any,
              updatedAt: new Date(),
            })
            .where(eq(orders.id, created.id));
        } catch (gwErr: unknown) {
          await db
            .update(orders)
            .set({ paymentStatus: 'annule', updatedAt: new Date() })
            .where(eq(orders.id, created.id));
          return res.status(502).json({
            error:
              gwErr instanceof Error
                ? gwErr.message
                : 'Impossible d’initialiser la session de paiement auprès de la passerelle bancaire.',
          });
        }
      }

      // Générer automatiquement le Bon de commande avec exactement le même numéro unifié que la commande
      await ensureOrderDocumentFromTemplate({
        orderId: created.id,
        customerId: cust.id,
        type: 'purchase_order',
        totalHt: finalSubtotalHt + shippingHt,
        taxTotal,
        totalTtc: finalTotalTtc,
        status: 'emise',
        notes: '',
        overrideDocNumber: ref,
      });

      // [P2-4] Marquer tout éventuel panier abandonné de ce client comme récupéré
      void markAbandonedCartRecovered(emailNorm, ref).catch((err) => {
        console.error('[AbandonedCarts] markRecovered error:', err);
      });

      // Envoyer l'email de confirmation de commande en réel pour les paiements hors ligne (chèque / virement)
      let orderEmailSent = false;
      if (isOffline && emailNorm) {
        try {
          const [comp] = await db.select().from(companySettings).limit(1);
          const shopName = comp?.tradeName || comp?.companyName || 'Boutique';
          const offlineNoteLines =
            payMod.code === 'pay_cheque'
              ? [
                  pubPay.chequePayableTo ? `Ordre : ${pubPay.chequePayableTo}` : '',
                  pubPay.chequeAddress ? `Adresse d’envoi : ${pubPay.chequeAddress}` : '',
                ]
              : [
                  pubPay.bankBeneficiary ? `Bénéficiaire : ${pubPay.bankBeneficiary}` : '',
                  pubPay.bankName ? `Banque : ${pubPay.bankName}` : '',
                  pubPay.bankIban ? `IBAN : ${pubPay.bankIban}` : '',
                  pubPay.bankBic ? `BIC : ${pubPay.bankBic}` : '',
                  `Référence à indiquer : ${ref}`,
                ];
          const tpl = buildOrderConfirmationEmail({
            shopName,
            customerName: `${input.firstName} ${input.lastName}`.trim(),
            reference: ref,
            totalTtc: finalTotalTtc,
            paymentMethodName: methodLabel,
            paymentStatusLabel: 'En attente de règlement',
            items: orderLines.map((l) => ({
              productName: l.productName,
              quantity: l.quantity,
              lineTotalTtc: Number(((l.unitPriceTtc || 0) * (l.quantity || 1)).toFixed(2)),
            })),
            offlineNote: offlineNoteLines.filter(Boolean).join('\n') || undefined,
          });
          const mailRes = await sendTransactionalEmail({
            to: emailNorm,
            subject: tpl.subject,
            text: tpl.text,
            html: tpl.html,
            category: 'order_confirmation',
          });
          orderEmailSent = mailRes.delivered;
        } catch (mailErr) {
          console.error('[Storefront checkout] Erreur envoi email commande hors ligne:', mailErr);
        }
      }

      if (awaitingStatus) {
        await db.insert(orderHistory).values({
          orderId: created.id,
          statusId: awaitingStatus.id,
          statusName: awaitingStatus.name,
          comment: isOffline
            ? `Commande enregistrée (${methodLabel}). En attente de réception du règlement — IP ${geo.ipAddress} (${geo.countryName}, score risque ${risk.riskScore}/100).`
            : `Session paiement ${methodLabel} initialisée (${activeTxId}) — IP ${geo.ipAddress} (${geo.countryName}, score risque ${risk.riskScore}/100).`,
          emailSent: orderEmailSent,
          pdfAttached: awaitingStatus.pdfTemplateType,
          createdBy: 'Boutique Vitrine',
        });

        await syncOrderStatusAttachments({
          orderId: created.id,
          customerId: cust.id,
          statusId: awaitingStatus.id,
          langIso: input.langIso,
        });
      }

      const paymentToken = signPaymentToken(created.id, activeTxId);
      let accountVerification = null;
      if (newlyCreatedAccount && authCfg.emailVerificationMode === 'non_blocking') {
        accountVerification = await issueCustomerEmailVerification({
          email: emailNorm,
          firstName: input.firstName,
          lastName: input.lastName,
          redirectTarget: authCfg.verificationRedirectTarget,
          baseUrl: computeSafeBaseUrl(req),
        });
      }

      const guestUpgradeToken =
        input.isGuest && !cust.passwordHash ? signGuestUpgradeToken(cust.id, cust.email) : null;

      res.status(201).json({
        orderId: created.id,
        reference: created.reference,
        totalTtc: created.totalTtc,
        discountTtc,
        promoCode: appliedCode,
        isGuest: input.isGuest,
        guestUpgradeToken,
        requiresPartnerRedirect: !isOffline,
        gatewayMode,
        partnerRedirectUrl,
        paymentMethodCode: payMod.code,
        paymentMethodName: methodLabel,
        paymentCategory: payMod.category,
        transactionId: activeTxId,
        paymentToken,
        installments: input.installments,
        customerInfoText: pubPay.customerInfoText,
        accountVerification,
        offlineInstructions: isOffline
          ? {
              chequePayableTo: pubPay.chequePayableTo,
              chequeAddress: pubPay.chequeAddress,
              bankBeneficiary: pubPay.bankBeneficiary,
              bankName: pubPay.bankName,
              bankIban: pubPay.bankIban,
              bankBic: pubPay.bankBic,
            }
          : null,
      });
    } catch (e) {
      console.error('Storefront checkout error:', e);
      res.status(500).json({ error: 'Erreur lors de la validation de la commande.' });
    }
  });

  // Partner Payment Gateway Return / Confirmation (captures real payment IP + geo + risk score)
  s.post('/payments/confirm', async (req, res) => {
    const parsed = z.object({
      orderId: z.number().int().positive(),
      transactionId: z.string().min(3),
      paymentToken: z.string().min(16),
      outcome: z.enum(['paid', 'cancelled']).default('paid'),
      langIso: z.string().default('fr'),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres de confirmation de paiement invalides.' });

    try {
      const { orderId, transactionId, paymentToken, outcome, langIso } = parsed.data;
      if (!verifyPaymentToken(orderId, transactionId, paymentToken)) {
        return res.status(403).json({ error: 'Jeton de validation paiement invalide.' });
      }

      const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order || order.paymentTransactionId !== transactionId) {
        return res.status(404).json({ error: 'Commande ou transaction introuvable.' });
      }

      const statuses = await db.select().from(orderStatuses).orderBy(orderStatuses.sortOrder);
      const clientIp = extractClientIp(req);
      const geo = await lookupIpGeolocation(clientIp);
      const [cust] = order.customerId
        ? await db.select().from(customers).where(eq(customers.id, order.customerId)).limit(1)
        : [];
      const priorOrders = order.customerId
        ? (await db.select().from(orders).where(eq(orders.customerId, order.customerId))).filter((o) => o.id !== order.id)
        : [];

      const risk = computePaymentRiskScore({
        geo,
        shippingCountryIso: order.shippingAddress?.countryIso || 'FR',
        totalTtc: order.totalTtc,
        isGuest: order.isGuest,
        email: cust?.email || '',
        paymentCategory: order.paymentDetails?.category || 'payment_bank',
        priorOrdersCount: priorOrders.length,
      });

      const updatedDetails = buildPaymentDetails({
        methodCode: order.paymentMethodCode,
        methodName: order.paymentMethodName,
        category: order.paymentDetails?.category || 'payment_bank',
        providerUrl: order.paymentDetails?.providerUrl,
        transactionId,
        paidAt: outcome === 'paid' ? new Date().toISOString() : undefined,
        installments: order.paymentDetails?.installments,
        customerInfoText: order.paymentDetails?.customerInfoText,
        geo,
        risk,
      });

      if (outcome === 'paid') {
        if (isRealPaymentGatewayCode(order.paymentMethodCode)) {
          return res.status(400).json({
            error:
              'Pour Stripe, PayPal et Mollie, la confirmation de paiement s’effectue exclusivement côté serveur après vérification API ou webhook bancaire signé.',
          });
        }
        const paidStatus = statuses.find((st) => st.code === 'payment_accepted') || statuses[0];
        await db.update(orders).set({
          statusId: paidStatus?.id ?? order.statusId,
          paymentStatus: 'paye',
          paymentRiskScore: risk.riskScore,
          paymentDetails: updatedDetails,
          updatedAt: new Date(),
        }).where(eq(orders.id, order.id));

        let paidEmailDelivered = false;
        if (cust?.email) {
          try {
            const [comp] = await db.select().from(companySettings).limit(1);
            const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
            const shopName = comp?.tradeName || comp?.companyName || 'Boutique';
            const tpl = buildOrderConfirmationEmail({
              shopName,
              customerName: `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || cust.email,
              reference: order.reference,
              totalTtc: order.totalTtc,
              paymentMethodName: order.paymentMethodName,
              paymentStatusLabel: 'Payé',
              items: items.map((i) => ({
                productName: i.productName,
                quantity: i.quantity,
                lineTotalTtc: Number((i.unitPriceTtc * i.quantity).toFixed(2)),
              })),
            });
            const mailRes = await sendTransactionalEmail({
              to: cust.email,
              subject: tpl.subject,
              text: tpl.text,
              html: tpl.html,
              category: 'order_confirmation',
            });
            paidEmailDelivered = mailRes.delivered;
          } catch (mailErr) {
            console.error('[payments/confirm] Erreur envoi email confirmation:', mailErr);
          }
        }

        if (paidStatus) {
          await db.insert(orderHistory).values({
            orderId: order.id,
            statusId: paidStatus.id,
            statusName: paidStatus.name,
            comment: `Paiement confirmé par le partenaire (${order.paymentMethodName}, TX ${transactionId}). IP paiement : ${geo.ipAddress} (${geo.city}, ${geo.countryName}) — Score risque : ${risk.riskScore}/100.`,
            emailSent: paidEmailDelivered,
            pdfAttached: paidStatus.pdfTemplateType,
            createdBy: 'Passerelle Paiement',
          });

          await ensureOrderDocumentFromTemplate({
            orderId: order.id,
            customerId: order.customerId,
            type: 'invoice',
            totalHt: order.subtotalHt + order.shippingHt,
            taxTotal: order.taxTotal,
            totalTtc: order.totalTtc,
            status: 'payee',
            notes: '',
          });

          await syncOrderStatusAttachments({
            orderId: order.id,
            customerId: order.customerId,
            statusId: paidStatus.id,
            langIso,
          });
        }

        return res.json({
          confirmed: true,
          paymentStatus: 'paye',
          orderId: order.id,
          reference: order.reference,
          transactionId,
          paymentMethodName: order.paymentMethodName,
        });
      }

      // Cancelled on partner gateway
      const cancelStatus = statuses.find((st) => st.code === 'cancelled');
      await db.update(orders).set({
        statusId: cancelStatus?.id ?? order.statusId,
        paymentStatus: 'annule',
        paymentRiskScore: risk.riskScore,
        paymentDetails: updatedDetails,
        updatedAt: new Date(),
      }).where(eq(orders.id, order.id));

      if (cancelStatus) {
        await db.insert(orderHistory).values({
          orderId: order.id,
          statusId: cancelStatus.id,
          statusName: cancelStatus.name,
          comment: `Paiement annulé sur le site partenaire (${order.paymentMethodName}, TX ${transactionId}).`,
          emailSent: false,
          pdfAttached: 'none',
          createdBy: 'Passerelle Paiement',
        });
      }

      return res.json({
        confirmed: false,
        paymentStatus: 'annule',
        orderId: order.id,
        reference: order.reference,
      });
    } catch (e) {
      console.error('Payment confirmation error:', e);
      res.status(500).json({ error: 'Erreur lors de la confirmation du paiement.' });
    }
  });

  // Customer Account Portal (supports password-protected OR passwordless mode according to Admin settings)
  s.post('/customer-portal', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      password: z.string().optional(),
      mergeWishlistIds: z.array(z.number().int().positive()).max(200).optional(),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Adresse email invalide.' });
    try {
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      if (!cust) return res.status(404).json({ error: 'Aucun compte client trouvé pour cet email.' });
      if (!cust.isActive) return res.status(403).json({ error: 'Ce compte client est désactivé.' });

      const [comp] = await db.select().from(companySettings).limit(1);
      const authCfg = comp?.customerAuthConfig || {
        requirePasswordOnStorefront: true,
        allowGuestCheckout: true,
        allowSelfRegistration: true,
        sendWelcomeEmailWithPassword: true,
        minPasswordLength: 8,
      };

      if (authCfg.requirePasswordOnStorefront && cust.passwordHash) {
        if (!parsed.data.password || !verifyPassword(parsed.data.password, cust.passwordHash)) {
          return res.status(401).json({
            error: parsed.data.password
              ? 'Mot de passe incorrect.'
              : 'Un mot de passe est requis pour accéder à ce compte client.',
            passwordRequired: true,
          });
        }
      }

      const custOrders = await db.select().from(orders).where(eq(orders.customerId, cust.id)).orderBy(desc(orders.createdAt));
      const ordIds = custOrders.map((o) => o.id);
      const [items, docs, dls, rmaRows, statuses, allCarriers, subRows] = await Promise.all([
        ordIds.length > 0 ? db.select().from(orderItems).where(inArray(orderItems.orderId, ordIds)) : Promise.resolve([]),
        ordIds.length > 0 ? db.select().from(documents).where(inArray(documents.orderId, ordIds)) : Promise.resolve([]),
        ordIds.length > 0 ? db.select().from(customerDownloads).where(inArray(customerDownloads.orderId, ordIds)) : Promise.resolve([]),
        ordIds.length > 0 ? db.select().from(savRmaReturns).where(inArray(savRmaReturns.orderId, ordIds)).orderBy(desc(savRmaReturns.createdAt)) : Promise.resolve([]),
        db.select().from(orderStatuses),
        db.select().from(carriers),
        db.select().from(newsletterSubscribers).where(eq(newsletterSubscribers.email, emailNorm)).limit(1),
      ]);
      const sub = subRows[0];

      // Fusion / récupération des favoris (Wishlist) du compte client
      const wsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
      const allWishlists = (wsCfg._customerWishlists || {}) as Record<string, number[]>;
      const existingWish = Array.isArray(allWishlists[String(cust.id)])
        ? allWishlists[String(cust.id)].filter((x) => Number.isInteger(x) && x > 0)
        : [];
      const mergedSet = new Set<number>(existingWish);
      let wishChanged = false;
      if (Array.isArray(parsed.data.mergeWishlistIds)) {
        for (const pid of parsed.data.mergeWishlistIds) {
          if (Number.isInteger(pid) && pid > 0 && !mergedSet.has(pid)) {
            mergedSet.add(pid);
            wishChanged = true;
          }
        }
      }
      const wishlistProductIds = Array.from(mergedSet).slice(0, 200);
      if (wishChanged && comp) {
        await db
          .update(companySettings)
          .set({
            workspaceModulesConfig: {
              ...wsCfg,
              _customerWishlists: {
                ...allWishlists,
                [String(cust.id)]: wishlistProductIds,
              },
            },
            updatedAt: new Date(),
          })
          .where(eq(companySettings.id, comp.id));
      }

      const safeOrders = custOrders.map((o) => {
        const st = statuses.find((x) => x.id === o.statusId);
        const carrier = allCarriers.find((c) => c.id === o.carrierId);
        return {
          id: o.id,
          reference: o.reference,
          createdAt: o.createdAt,
          subtotalHt: o.subtotalHt,
          shippingHt: o.shippingHt,
          taxTotal: o.taxTotal,
          totalTtc: o.totalTtc,
          discountTtc: o.discountTtc,
          promoCode: o.promoCode,
          paymentMethodName: o.paymentMethodName,
          paymentStatus: o.paymentStatus,
          carrierName: carrier?.name || '',
          trackingNumber: o.trackingNumber,
          trackingUrl: o.trackingUrl,
          shippingAddress: o.shippingAddress,
          billingAddress: o.billingAddress,
          statusName: st?.name || 'En cours',
          statusColor: st?.color || '#DBEAFE',
          statusTextColor: st?.textColor || '#1E3A8A',
          items: items
            .filter((i) => i.orderId === o.id)
            .map((i) => ({
              id: i.id,
              sku: i.sku,
              productName: i.productName,
              variantLabel: i.variantLabel,
              quantity: i.quantity,
              unitPriceHt: i.unitPriceHt,
              unitPriceTtc: i.unitPriceTtc,
              taxRate: i.taxRate,
            })),
          documents: docs
            .filter((d) => d.orderId === o.id && d.isActive)
            .map((d) => ({
              id: d.id,
              type: d.type,
              number: d.number,
              status: d.status,
              totalHt: d.totalHt,
              taxTotal: d.taxTotal,
              totalTtc: d.totalTtc,
              issueDate: d.issueDate,
              notes: d.notes,
            })),
          downloads: dls
            .filter((d) => d.orderId === o.id)
            .map((d) => ({
              token: d.token,
              fileName: d.fileName,
              langIso: d.langIso,
              sourceType: d.sourceType,
              expiresAt: d.expiresAt,
              isExpired: d.expiresAt ? new Date(d.expiresAt).getTime() < Date.now() : false,
              downloadCount: d.downloadCount,
            })),
          rmaRequests: rmaRows
            .filter((r) => r.orderId === o.id)
            .map((r) => ({
              id: r.id,
              rmaNumber: r.rmaNumber,
              status: r.status,
              reason: r.reason,
              resolutionType: r.resolutionType,
              productSummary: r.productSummary,
              quantity: r.quantity,
              returnCarrier: r.returnCarrier,
              returnTrackingNumber: r.returnTrackingNumber,
              refundAmountEur: r.refundAmountEur,
              customerNotes: r.customerNotes,
              createdAt: r.createdAt,
            })),
        };
      });

      res.json({
        customer: {
          id: cust.id,
          firstName: cust.firstName,
          lastName: cust.lastName,
          company: cust.company,
          email: cust.email,
          phone: cust.phone,
          address: cust.address,
          postalCode: cust.postalCode,
          city: cust.city,
          countryIso: cust.countryIso,
          hasSeparateBillingAddress: cust.hasSeparateBillingAddress,
          billingAddress: cust.billingAddress,
          hasPassword: Boolean(cust.passwordHash),
          bankRibs: (cust.bankRibs || []).map((r) => ({
            id: r.id,
            label: r.label,
            bankName: r.bankName,
            ibanMasked: r.iban.length > 8 ? `${r.iban.slice(0, 4)} •••• ${r.iban.slice(-4)}` : r.iban,
          })),
        },
        companyLegal: comp
          ? {
              companyName: comp.companyName,
              tradeName: comp.tradeName,
              address: comp.address,
              postalCode: comp.postalCode,
              city: comp.city,
              country: comp.countryIso || 'France',
              siret: comp.siret,
              vatNumber: comp.vatNumber,
              email: comp.email,
              phone: comp.phone,
              website: comp.website,
            }
          : null,
        newsletterSubscribed: sub?.status === 'abonnee',
        unsubscribeToken: sub?.unsubscribeToken || '',
        wishlistProductIds,
        orders: safeOrders,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement compte client.' });
    }
  });

  // Synchroniser les produits Favoris (Wishlist) sur le compte client connecté
  s.post('/wishlist/sync', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      password: z.string().optional(),
      productIds: z.array(z.number().int().positive()).max(200),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Liste de favoris invalide.' });
    try {
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      if (!cust || !cust.isActive) return res.status(404).json({ error: 'Compte client introuvable.' });

      const parsedProof = typeof (req.body as any)?.verificationProof === 'string' ? String((req.body as any).verificationProof) : '';
      if (cust.passwordHash) {
        if (!parsed.data.password || !verifyPassword(parsed.data.password, cust.passwordHash)) {
          return res.status(401).json({ error: 'Authentification requise pour enregistrer vos favoris.' });
        }
      } else if (!(parsedProof && verifyEmailVerificationProof(emailNorm, parsedProof)) && !(await isEmailVerifiedInStore(emailNorm))) {
        return res.status(401).json({ error: 'Vérification du compte requise pour enregistrer vos favoris.' });
      }

      const uniqueIds = Array.from(new Set(parsed.data.productIds)).slice(0, 200);
      const [comp] = await db.select().from(companySettings).limit(1);
      if (comp) {
        const wsCfg = ((comp.workspaceModulesConfig || {}) as Record<string, any>);
        const allWishlists = (wsCfg._customerWishlists || {}) as Record<string, number[]>;
        await db
          .update(companySettings)
          .set({
            workspaceModulesConfig: {
              ...wsCfg,
              _customerWishlists: {
                ...allWishlists,
                [String(cust.id)]: uniqueIds,
              },
            },
            updatedAt: new Date(),
          })
          .where(eq(companySettings.id, comp.id));
      }

      res.json({ saved: true, wishlistProductIds: uniqueIds });
    } catch (e) {
      console.error('Wishlist sync error:', e);
      res.status(500).json({ error: 'Erreur sauvegarde favoris.' });
    }
  });

  // Request email verification code / link (for Checkout or Self-Registration)
  s.post('/auth/request-email-verification', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      firstName: z.string().max(120).optional().default(''),
      lastName: z.string().max(120).optional().default(''),
      redirectTarget: z.enum(['cart', 'account']).optional(),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Adresse email invalide.' });

    const emailNorm = parsed.data.email.toLowerCase().trim();
    if (!checkEmailVerificationRateLimit(emailNorm)) {
      return res.status(429).json({
        error: 'Trop de demandes d’envoi d’email. Veuillez patienter quelques minutes avant de réessayer.',
      });
    }

    try {
      const issued = await issueCustomerEmailVerification({
        email: emailNorm,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        redirectTarget: parsed.data.redirectTarget,
        baseUrl: computeSafeBaseUrl(req),
      });
      res.json({
        sent: true,
        ...issued,
      });
    } catch (e) {
      console.error('Request email verification error:', e);
      res.status(500).json({ error: 'Erreur lors de l’envoi de l’email de vérification.' });
    }
  });

  // Verify 6-digit OTP code on the checkout / registration page
  s.post('/auth/verify-email-code', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      code: z.string().trim().regex(/^\d{6}$/, 'Le code doit contenir 6 chiffres.'),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Code à 6 chiffres invalide.' });

    try {
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const [comp] = await db.select().from(companySettings).limit(1);
      const wsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
      const records = { ...((wsCfg._customerEmailVerifications || {}) as Record<string, StoredEmailVerificationRecord>) };
      const rec = records[emailNorm];
      if (!rec) {
        return res.status(404).json({ error: 'Aucun code actif pour cet email. Veuillez demander un nouveau code.' });
      }
      if (new Date(rec.expiresAt).getTime() < Date.now()) {
        return res.status(410).json({ error: 'Ce code a expiré. Veuillez en demander un nouveau.' });
      }
      if ((rec.attempts || 0) >= 5) {
        return res.status(429).json({ error: 'Nombre maximal d’essais atteint. Veuillez demander un nouveau code.' });
      }

      const inputHash = sha256Hex(parsed.data.code);
      if (!safeEqualHex(inputHash, rec.codeHash)) {
        records[emailNorm] = { ...rec, attempts: (rec.attempts || 0) + 1 };
        if (comp) {
          await db
            .update(companySettings)
            .set({ workspaceModulesConfig: { ...wsCfg, _customerEmailVerifications: records }, updatedAt: new Date() })
            .where(eq(companySettings.id, comp.id));
        }
        return res.status(400).json({
          error: `Code incorrect (${Math.max(0, 5 - ((rec.attempts || 0) + 1))} essai(s) restant(s)).`,
        });
      }

      records[emailNorm] = { ...rec, verifiedAt: new Date().toISOString() };
      if (comp) {
        await db
          .update(companySettings)
          .set({ workspaceModulesConfig: { ...wsCfg, _customerEmailVerifications: records }, updatedAt: new Date() })
          .where(eq(companySettings.id, comp.id));
      }

      const proof = signEmailVerificationProof(emailNorm);
      res.json({
        verified: true,
        email: emailNorm,
        verificationProof: proof,
        redirectTarget: rec.redirectTarget || 'cart',
      });
    } catch (e) {
      console.error('Verify email code error:', e);
      res.status(500).json({ error: 'Erreur lors de la vérification du code.' });
    }
  });

  // Verify clickable confirmation link from email & return redirect target (cart or account)
  s.get('/auth/verify-email-link', async (req, res) => {
    const token = String(req.query.token || '').trim();
    if (!token || !/^[a-f0-9]{24,96}$/i.test(token)) {
      return res.status(400).json({ error: 'Lien de confirmation invalide.' });
    }
    try {
      const tokenHash = sha256Hex(token);
      const [comp] = await db.select().from(companySettings).limit(1);
      const wsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
      const records = { ...((wsCfg._customerEmailVerifications || {}) as Record<string, StoredEmailVerificationRecord>) };

      const matchedEntry = Object.entries(records).find(([, rec]) => safeEqualHex(rec.tokenHash, tokenHash));
      if (!matchedEntry) {
        return res.status(404).json({ error: 'Ce lien de confirmation est invalide ou a déjà expiré.' });
      }
      const [emailKey, rec] = matchedEntry;
      if (new Date(rec.expiresAt).getTime() < Date.now() && !rec.verifiedAt) {
        return res.status(410).json({ error: 'Ce lien de confirmation a expiré. Veuillez demander un nouvel email.' });
      }

      records[emailKey] = { ...rec, verifiedAt: rec.verifiedAt || new Date().toISOString() };
      if (comp) {
        await db
          .update(companySettings)
          .set({ workspaceModulesConfig: { ...wsCfg, _customerEmailVerifications: records }, updatedAt: new Date() })
          .where(eq(companySettings.id, comp.id));
      }

      const proof = signEmailVerificationProof(rec.email);
      res.json({
        verified: true,
        email: rec.email,
        firstName: rec.firstName || '',
        lastName: rec.lastName || '',
        verificationProof: proof,
        redirectTarget: rec.redirectTarget || 'cart',
      });
    } catch (e) {
      console.error('Verify email link error:', e);
      res.status(500).json({ error: 'Erreur lors de la confirmation de votre email.' });
    }
  });

  // Check if an email was already verified via email link (for link_blocking mode)
  s.post('/auth/check-email-status', async (req, res) => {
    const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Email invalide.' });
    try {
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const verified = await isEmailVerifiedInStore(emailNorm);
      res.json({
        verified,
        email: emailNorm,
        verificationProof: verified ? signEmailVerificationProof(emailNorm) : undefined,
      });
    } catch (e) {
      console.error('Check email status error:', e);
      res.status(500).json({ error: 'Erreur vérification statut email.' });
    }
  });

  // Forgot Password — generate 6-digit code & reset link (rate-limited, SHA-256 stored)
  s.post('/auth/forgot-password', async (req, res) => {
    const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Adresse email invalide.' });

    const emailNorm = parsed.data.email.toLowerCase().trim();
    if (!checkRateLimitMap(pwdResetRateMap, emailNorm, 5, 15 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Trop de demandes de réinitialisation. Veuillez patienter quelques minutes.',
      });
    }

    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const wsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
      const externalMailReady = await isExternalEmailConfigured();

      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      if (!cust || !cust.isActive) {
        // Generic response to avoid exposing whether an email exists
        return res.json({
          sent: true,
          message:
            'Si un compte client correspond à cette adresse email, un code et un lien de réinitialisation viennent de vous être envoyés.',
          deliveredVia: externalMailReady ? 'smtp' : 'preview',
          previewEmail: null,
        });
      }

      const authCfg = resolveCustomerAuthConfig(comp?.customerAuthConfig);
      const expiryMinutes = authCfg.verificationCodeExpiryMinutes || 20;
      const nowMs = Date.now();
      const rawRecords = (wsCfg._customerPasswordResets || {}) as Record<string, StoredPasswordResetRecord>;
      const nextRecords: Record<string, StoredPasswordResetRecord> = {};
      for (const [k, rec] of Object.entries(rawRecords)) {
        if (new Date(rec.expiresAt).getTime() > nowMs) nextRecords[k] = rec;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const rawToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(nowMs + expiryMinutes * 60 * 1000).toISOString();

      nextRecords[emailNorm] = {
        email: emailNorm,
        customerId: cust.id,
        codeHash: sha256Hex(code),
        tokenHash: sha256Hex(rawToken),
        expiresAt,
        createdAt: new Date(nowMs).toISOString(),
        attempts: 0,
      };

      if (comp) {
        await db
          .update(companySettings)
          .set({
            workspaceModulesConfig: {
              ...wsCfg,
              _customerPasswordResets: nextRecords,
            },
            updatedAt: new Date(),
          })
          .where(eq(companySettings.id, comp.id));
      }

      const shopName = comp?.tradeName || comp?.companyName || 'Notre Boutique';
      const baseUrl = computeSafeBaseUrl(req);
      const resetPath = `/?reset_password=${rawToken}`;
      const resetUrl = baseUrl ? `${baseUrl}${resetPath}` : resetPath;
      const resetSubject = `Réinitialisation de votre mot de passe — ${shopName}`;
      const resetBody = `Bonjour ${cust.firstName || 'Client'},\n\nVous avez demandé à réinitialiser le mot de passe de votre compte client sur ${shopName}.\n\nSaisissez le code à 6 chiffres ${code} sur la boutique ou cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe (valable ${expiryMinutes} minutes).\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez simplement cet email.`;
      const resetHtml = buildVerificationOrResetEmailHtml({
        shopName,
        title: 'Réinitialisation de votre mot de passe',
        bodyText: resetBody,
        code,
        actionUrl: resetUrl,
        buttonLabel: 'Choisir un nouveau mot de passe',
      });

      const mailRes = await sendTransactionalEmail({
        to: emailNorm,
        subject: resetSubject,
        text: `${resetBody}\n\nLien direct : ${resetUrl}`,
        html: resetHtml,
        category: 'password_reset',
      });

      const isPreviewFallback = mailRes.via === 'preview';

      res.json({
        sent: true,
        message:
          'Si un compte client correspond à cette adresse email, un code et un lien de réinitialisation viennent de vous être envoyés.',
        deliveredVia: mailRes.via,
        emailDelivered: mailRes.delivered,
        previewEmail: isPreviewFallback
          ? {
              to: emailNorm,
              fromName: shopName,
              fromEmail: comp?.email || 'contact@boutique.fr',
              subject: resetSubject,
              body: resetBody,
              buttonLabel: 'Choisir un nouveau mot de passe',
              code,
              resetToken: rawToken,
              resetUrl,
            }
          : null,
      });
    } catch (e) {
      console.error('Forgot password error:', e);
      res.status(500).json({ error: 'Erreur lors de la demande de réinitialisation.' });
    }
  });

  // Reset Password using either (email + 6-digit code) OR clickable link token (single-use)
  s.post('/auth/reset-password', async (req, res) => {
    const parsed = z.object({
      email: z.string().email().optional(),
      code: z.string().trim().optional(),
      token: z.string().trim().optional(),
      newPassword: z.string().min(6),
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Données de réinitialisation incomplètes.' });
    }

    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const authCfg = resolveCustomerAuthConfig(comp?.customerAuthConfig);
      const minLen = authCfg.minPasswordLength || 8;
      const newPwd = parsed.data.newPassword.trim();
      if (newPwd.length < minLen) {
        return res.status(400).json({
          error: `Le nouveau mot de passe doit contenir au moins ${minLen} caractères.`,
        });
      }

      const wsCfg = ((comp?.workspaceModulesConfig || {}) as Record<string, any>);
      const records = { ...((wsCfg._customerPasswordResets || {}) as Record<string, StoredPasswordResetRecord>) };

      let matchedKey = '';
      let matchedRec: StoredPasswordResetRecord | null = null;

      if (parsed.data.token && /^[a-f0-9]{24,96}$/i.test(parsed.data.token)) {
        const tokenHash = sha256Hex(parsed.data.token);
        const entry = Object.entries(records).find(([, r]) => safeEqualHex(r.tokenHash, tokenHash));
        if (entry) {
          matchedKey = entry[0];
          matchedRec = entry[1];
        }
      } else if (parsed.data.email && parsed.data.code && /^\d{6}$/.test(parsed.data.code)) {
        const emailNorm = parsed.data.email.toLowerCase().trim();
        const rec = records[emailNorm];
        if (!rec) {
          return res.status(404).json({ error: 'Aucun code de réinitialisation actif pour cet email.' });
        }
        if (new Date(rec.expiresAt).getTime() < Date.now()) {
          delete records[emailNorm];
          if (comp) {
            await db.update(companySettings).set({ workspaceModulesConfig: { ...wsCfg, _customerPasswordResets: records }, updatedAt: new Date() }).where(eq(companySettings.id, comp.id));
          }
          return res.status(410).json({ error: 'Ce code de réinitialisation a expiré. Demandez-en un nouveau.' });
        }
        if ((rec.attempts || 0) >= 5) {
          return res.status(429).json({ error: 'Trop de tentatives incorrectes. Veuillez demander un nouveau code.' });
        }
        if (!safeEqualHex(sha256Hex(parsed.data.code), rec.codeHash)) {
          records[emailNorm] = { ...rec, attempts: (rec.attempts || 0) + 1 };
          if (comp) {
            await db.update(companySettings).set({ workspaceModulesConfig: { ...wsCfg, _customerPasswordResets: records }, updatedAt: new Date() }).where(eq(companySettings.id, comp.id));
          }
          return res.status(400).json({
            error: `Code incorrect (${Math.max(0, 5 - ((rec.attempts || 0) + 1))} essai(s) restant(s)).`,
          });
        }
        matchedKey = emailNorm;
        matchedRec = rec;
      } else {
        return res.status(400).json({ error: 'Veuillez fournir votre code à 6 chiffres ou le lien reçu par email.' });
      }

      if (!matchedRec) {
        return res.status(404).json({ error: 'Lien ou code de réinitialisation invalide ou expiré.' });
      }
      if (new Date(matchedRec.expiresAt).getTime() < Date.now()) {
        delete records[matchedKey];
        if (comp) {
          await db.update(companySettings).set({ workspaceModulesConfig: { ...wsCfg, _customerPasswordResets: records }, updatedAt: new Date() }).where(eq(companySettings.id, comp.id));
        }
        return res.status(410).json({ error: 'Ce lien de réinitialisation a expiré. Demandez-en un nouveau.' });
      }

      await db
        .update(customers)
        .set({ passwordHash: hashPassword(newPwd), passwordUpdatedAt: new Date() })
        .where(eq(customers.id, matchedRec.customerId));

      // Single-use: invalidate immediately
      delete records[matchedKey];
      if (comp) {
        await db
          .update(companySettings)
          .set({ workspaceModulesConfig: { ...wsCfg, _customerPasswordResets: records }, updatedAt: new Date() })
          .where(eq(companySettings.id, comp.id));
      }

      res.json({
        reset: true,
        email: matchedRec.email,
      });
    } catch (e) {
      console.error('Reset password error:', e);
      res.status(500).json({ error: 'Erreur lors de la réinitialisation du mot de passe.' });
    }
  });

  // Guest Order Tracking Lookup (requires BOTH order reference AND customer email)
  s.post('/guest-order-lookup', async (req, res) => {
    const parsed = z.object({
      reference: z.string().trim().min(3).max(80),
      email: z.string().email(),
    }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Veuillez saisir un numéro de commande et une adresse email valides.' });
    }

    const emailNorm = parsed.data.email.toLowerCase().trim();
    const refNorm = parsed.data.reference.trim().toUpperCase();
    const clientIp = extractClientIp(req);
    if (!checkRateLimitMap(guestLookupRateMap, `${clientIp}|${emailNorm}`, 12, 10 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de recherches en peu de temps. Veuillez patienter quelques minutes.' });
    }

    try {
      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      if (!cust) {
        return res.status(404).json({ error: 'Aucune commande trouvée avec cette référence et cette adresse email.' });
      }
      const custOrders = await db.select().from(orders).where(eq(orders.customerId, cust.id));
      const matched = custOrders.find((o) => o.reference.trim().toUpperCase() === refNorm);
      if (!matched) {
        return res.status(404).json({ error: 'Aucune commande trouvée avec cette référence et cette adresse email.' });
      }

      const [items, docs, dls, rmaRows, statuses, carrierRows, compRows] = await Promise.all([
        db.select().from(orderItems).where(eq(orderItems.orderId, matched.id)),
        db.select().from(documents).where(eq(documents.orderId, matched.id)),
        db.select().from(customerDownloads).where(eq(customerDownloads.orderId, matched.id)),
        db.select().from(savRmaReturns).where(eq(savRmaReturns.orderId, matched.id)).orderBy(desc(savRmaReturns.createdAt)),
        db.select().from(orderStatuses),
        matched.carrierId ? db.select().from(carriers).where(eq(carriers.id, matched.carrierId)).limit(1) : Promise.resolve([]),
        db.select().from(companySettings).limit(1),
      ]);

      const st = statuses.find((x) => x.id === matched.statusId);
      const carrier = carrierRows[0] || null;
      const comp = compRows[0] || null;
      const guestUpgradeToken = !cust.passwordHash ? signGuestUpgradeToken(cust.id, cust.email) : null;

      res.json({
        order: {
          id: matched.id,
          reference: matched.reference,
          createdAt: matched.createdAt,
          subtotalHt: matched.subtotalHt,
          shippingHt: matched.shippingHt,
          taxTotal: matched.taxTotal,
          totalTtc: matched.totalTtc,
          discountTtc: matched.discountTtc,
          promoCode: matched.promoCode,
          isGuest: matched.isGuest,
          paymentMethodName: matched.paymentMethodName,
          paymentStatus: matched.paymentStatus,
          carrierName: carrier?.name || '',
          trackingNumber: matched.trackingNumber,
          trackingUrl: matched.trackingUrl,
          shippingAddress: matched.shippingAddress,
          billingAddress: matched.billingAddress,
          statusName: st?.name || 'En cours',
          statusColor: st?.color || '#DBEAFE',
          statusTextColor: st?.textColor || '#1E3A8A',
          items: items.map((i) => ({
            id: i.id,
            sku: i.sku,
            productName: i.productName,
            variantLabel: i.variantLabel,
            quantity: i.quantity,
            unitPriceHt: i.unitPriceHt,
            unitPriceTtc: i.unitPriceTtc,
            taxRate: i.taxRate,
          })),
          documents: docs
            .filter((d) => d.isActive)
            .map((d) => ({
              id: d.id,
              type: d.type,
              number: d.number,
              status: d.status,
              totalHt: d.totalHt,
              taxTotal: d.taxTotal,
              totalTtc: d.totalTtc,
              issueDate: d.issueDate,
              notes: d.notes,
            })),
          downloads: dls.map((d) => ({
            token: d.token,
            fileName: d.fileName,
            langIso: d.langIso,
            sourceType: d.sourceType,
            expiresAt: d.expiresAt,
            isExpired: d.expiresAt ? new Date(d.expiresAt).getTime() < Date.now() : false,
            downloadCount: d.downloadCount,
          })),
          rmaRequests: rmaRows.map((r) => ({
            id: r.id,
            rmaNumber: r.rmaNumber,
            status: r.status,
            reason: r.reason,
            resolutionType: r.resolutionType,
            productSummary: r.productSummary,
            quantity: r.quantity,
            returnCarrier: r.returnCarrier,
            returnTrackingNumber: r.returnTrackingNumber,
            refundAmountEur: r.refundAmountEur,
            customerNotes: r.customerNotes,
            createdAt: r.createdAt,
          })),
        },
        companyLegal: comp
          ? {
              companyName: comp.companyName,
              tradeName: comp.tradeName,
              address: comp.address,
              postalCode: comp.postalCode,
              city: comp.city,
              country: comp.countryIso || 'France',
              siret: comp.siret,
              vatNumber: comp.vatNumber,
              email: comp.email,
              phone: comp.phone,
              website: comp.website,
            }
          : null,
        customerSummary: {
          firstName: cust.firstName,
          lastName: cust.lastName,
          email: cust.email,
          hasPassword: Boolean(cust.passwordHash),
        },
        guestUpgradeToken,
      });
    } catch (e) {
      console.error('Guest order lookup error:', e);
      res.status(500).json({ error: 'Erreur lors de la recherche de votre commande.' });
    }
  });

  // Convert a Guest Customer into a permanent password-protected Account (requires server-signed guestUpgradeToken)
  s.post('/auth/guest-upgrade-account', async (req, res) => {
    const parsed = z.object({
      guestUpgradeToken: z.string().min(20),
      password: z.string().min(6),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides.' });

    const verified = verifyGuestUpgradeToken(parsed.data.guestUpgradeToken);
    if (!verified) {
      return res.status(401).json({ error: 'Session de conversion expirée. Recherchez à nouveau votre commande.' });
    }

    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const authCfg = resolveCustomerAuthConfig(comp?.customerAuthConfig);
      const minLen = authCfg.minPasswordLength || 8;
      const pwd = parsed.data.password.trim();
      if (pwd.length < minLen) {
        return res.status(400).json({ error: `Le mot de passe doit contenir au moins ${minLen} caractères.` });
      }

      const [cust] = await db.select().from(customers).where(eq(customers.id, verified.customerId)).limit(1);
      if (!cust || cust.email.toLowerCase().trim() !== verified.email) {
        return res.status(404).json({ error: 'Compte invité introuvable.' });
      }
      if (cust.passwordHash) {
        return res.status(409).json({
          error: 'Ce compte possède déjà un mot de passe. Utilisez « Connexion » ou « Mot de passe oublié ».',
        });
      }

      await db
        .update(customers)
        .set({
          passwordHash: hashPassword(pwd),
          passwordUpdatedAt: new Date(),
          notes: cust.notes
            ? `${cust.notes} · Converti en compte client depuis le suivi commande`
            : 'Compte invité converti en compte client',
        })
        .where(eq(customers.id, cust.id));

      res.json({
        upgraded: true,
        email: cust.email,
      });
    } catch (e) {
      console.error('Guest upgrade error:', e);
      res.status(500).json({ error: 'Erreur lors de la création de votre mot de passe.' });
    }
  });

  // Storefront Customer Self-Registration
  s.post('/auth/register', async (req, res) => {
    const parsed = z.object({
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      company: z.string().default(''),
      email: z.string().email(),
      phone: z.string().default(''),
      address: z.string().default(''),
      postalCode: z.string().default(''),
      city: z.string().default(''),
      countryIso: z.string().default('FR'),
      hasSeparateBillingAddress: z.boolean().default(false),
      billingAddress: z.object({
        firstName: z.string().default(''),
        lastName: z.string().default(''),
        company: z.string().default(''),
        phone: z.string().default(''),
        address: z.string().default(''),
        postalCode: z.string().default(''),
        city: z.string().default(''),
        countryIso: z.string().default('FR'),
      }).nullable().optional(),
      password: z.string().optional(),
      emailVerificationProof: z.string().optional(),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Informations d’inscription incomplètes.' });

    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const authCfg = resolveCustomerAuthConfig(comp?.customerAuthConfig);
      if (!authCfg.allowSelfRegistration) {
        return res.status(403).json({ error: 'La création de compte client depuis la vitrine est désactivée.' });
      }
      const pwd = (parsed.data.password || '').trim();
      if (authCfg.requirePasswordOnStorefront && pwd.length < (authCfg.minPasswordLength || 6)) {
        return res.status(400).json({ error: `Un mot de passe d’au moins ${authCfg.minPasswordLength || 6} caractères est obligatoire.` });
      }
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const [existing] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      if (existing) {
        return res.status(409).json({ error: 'Un compte client existe déjà avec cette adresse email.' });
      }

      if (authCfg.emailVerificationMode === 'otp_blocking' || authCfg.emailVerificationMode === 'link_blocking') {
        const verified = await isEmailVerifiedInStore(emailNorm, parsed.data.emailVerificationProof);
        if (!verified) {
          return res.status(403).json({
            error:
              authCfg.emailVerificationMode === 'otp_blocking'
                ? 'Veuillez saisir le code à 6 chiffres reçu par email avant de créer votre compte.'
                : 'Veuillez cliquer sur le lien de confirmation reçu par email avant de créer votre compte.',
            requiresEmailVerification: true,
            emailVerificationMode: authCfg.emailVerificationMode,
          });
        }
      }

      const regFirstName = parsed.data.firstName.trim();
      const regLastName = parsed.data.lastName.trim();
      if (regFirstName.includes('@') || regLastName.includes('@')) {
        return res.status(400).json({
          error: 'Le prénom et le nom ne peuvent pas contenir une adresse email.',
        });
      }
      const regPhone = sanitizePhoneValue(parsed.data.phone);
      const regBilling =
        parsed.data.hasSeparateBillingAddress && parsed.data.billingAddress
          ? {
              ...parsed.data.billingAddress,
              firstName: parsed.data.billingAddress.firstName.includes('@')
                ? regFirstName
                : parsed.data.billingAddress.firstName.trim(),
              lastName: parsed.data.billingAddress.lastName.includes('@')
                ? regLastName
                : parsed.data.billingAddress.lastName.trim(),
              phone: sanitizePhoneValue(parsed.data.billingAddress.phone),
            }
          : null;

      const [created] = await db.insert(customers).values({
        firstName: regFirstName,
        lastName: regLastName,
        company: parsed.data.company.trim(),
        email: emailNorm,
        phone: regPhone,
        marketplaceSource: 'boutique_directe',
        address: parsed.data.address.trim(),
        postalCode: parsed.data.postalCode.trim(),
        city: parsed.data.city.trim(),
        countryIso: parsed.data.countryIso,
        hasSeparateBillingAddress: parsed.data.hasSeparateBillingAddress,
        billingAddress: regBilling,
        ...(pwd.length >= 6 ? { passwordHash: hashPassword(pwd), passwordUpdatedAt: new Date() } : {}),
        notes: 'Compte créé par le client sur la boutique vitrine',
        isActive: true,
      }).returning();

      let accountVerification = null;
      if (authCfg.emailVerificationMode === 'non_blocking') {
        accountVerification = await issueCustomerEmailVerification({
          email: emailNorm,
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          redirectTarget: authCfg.verificationRedirectTarget,
          baseUrl: computeSafeBaseUrl(req),
        });
      }

      res.status(201).json({
        registered: true,
        customerId: created.id,
        email: created.email,
        accountVerification,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de la création du compte client.' });
    }
  });

  // Storefront Customer Profile / Billing Address / Password Update
  s.put('/customer-profile', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      currentPassword: z.string().optional(),
      newPassword: z.string().optional(),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      company: z.string().default(''),
      phone: z.string().default(''),
      address: z.string().default(''),
      postalCode: z.string().default(''),
      city: z.string().default(''),
      countryIso: z.string().default('FR'),
      hasSeparateBillingAddress: z.boolean().default(false),
      billingAddress: z.object({
        firstName: z.string().default(''),
        lastName: z.string().default(''),
        company: z.string().default(''),
        phone: z.string().default(''),
        address: z.string().default(''),
        postalCode: z.string().default(''),
        city: z.string().default(''),
        countryIso: z.string().default('FR'),
      }).nullable().optional(),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données profil invalides.' });

    try {
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      if (!cust) return res.status(404).json({ error: 'Compte client introuvable.' });

      const verificationProof = typeof (req.body as any)?.verificationProof === 'string' ? String((req.body as any).verificationProof) : '';
      const orderRefProof = typeof (req.body as any)?.orderReference === 'string' ? String((req.body as any).orderReference).trim() : '';
      if (cust.passwordHash) {
        if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, cust.passwordHash)) {
          return res.status(401).json({ error: 'Mot de passe actuel requis pour modifier votre profil.' });
        }
      } else {
        const verifiedEmailOk =
          (verificationProof && verifyEmailVerificationProof(emailNorm, verificationProof)) ||
          (await isEmailVerifiedInStore(emailNorm));
        let ownsOrderRef = false;
        if (!verifiedEmailOk && orderRefProof) {
          const [matchedOrd] = await db
            .select({ id: orders.id })
            .from(orders)
            .where(and(eq(orders.customerId, cust.id), eq(orders.reference, orderRefProof)))
            .limit(1);
          ownsOrderRef = Boolean(matchedOrd);
        }
        if (!verifiedEmailOk && !ownsOrderRef) {
          return res.status(401).json({
            error: 'Vérification requise (mot de passe, lien de confirmation email ou référence de commande) pour modifier ce profil.',
          });
        }
      }

      const nextFirstName = parsed.data.firstName.trim();
      const nextLastName = parsed.data.lastName.trim();
      if (nextFirstName.includes('@') || nextLastName.includes('@')) {
        return res.status(400).json({
          error: 'Le prénom et le nom ne peuvent pas contenir une adresse email.',
        });
      }
      const nextPhone = sanitizePhoneValue(parsed.data.phone);
      const nextBilling =
        parsed.data.hasSeparateBillingAddress && parsed.data.billingAddress
          ? {
              ...parsed.data.billingAddress,
              firstName: parsed.data.billingAddress.firstName.includes('@')
                ? nextFirstName
                : parsed.data.billingAddress.firstName.trim(),
              lastName: parsed.data.billingAddress.lastName.includes('@')
                ? nextLastName
                : parsed.data.billingAddress.lastName.trim(),
              phone: sanitizePhoneValue(parsed.data.billingAddress.phone),
            }
          : null;

      const patch: Record<string, any> = {
        firstName: nextFirstName,
        lastName: nextLastName,
        company: parsed.data.company.trim(),
        phone: nextPhone,
        address: parsed.data.address.trim(),
        postalCode: parsed.data.postalCode.trim(),
        city: parsed.data.city.trim(),
        countryIso: parsed.data.countryIso,
        hasSeparateBillingAddress: parsed.data.hasSeparateBillingAddress,
        billingAddress: nextBilling,
      };
      if (parsed.data.newPassword && parsed.data.newPassword.trim().length >= 6) {
        patch.passwordHash = hashPassword(parsed.data.newPassword.trim());
        patch.passwordUpdatedAt = new Date();
      }
      const [updatedCust] = await db.update(customers).set(patch).where(eq(customers.id, cust.id)).returning();
      if (updatedCust) {
        await syncCustomerAddressToOrders(cust.id, cust, updatedCust).catch(() => {});
      }
      res.json({ updated: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour profil client.' });
    }
  });

  // Expiring Customer PDF Download verification endpoint
  s.get('/download/:token', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token) return res.status(400).json({ error: 'Jeton manquant.' });
    try {
      const [dl] = await db.select().from(customerDownloads).where(eq(customerDownloads.token, token)).limit(1);
      if (!dl) return res.status(404).json({ error: 'Document introuvable.' });
      if (dl.expiresAt && new Date(dl.expiresAt).getTime() < Date.now()) {
        return res.status(410).json({ error: 'Ce lien de téléchargement PDF a expiré.' });
      }
      await db.update(customerDownloads).set({ downloadCount: dl.downloadCount + 1 }).where(eq(customerDownloads.id, dl.id));

      let manualData = null;
      if (dl.sourceType === 'manual' && dl.manualId) {
        const [m] = await db.select().from(productManuals).where(eq(productManuals.id, dl.manualId)).limit(1);
        manualData = m || null;
      }

      res.json({
        fileName: dl.fileName,
        langIso: dl.langIso,
        sourceType: dl.sourceType,
        expiresAt: dl.expiresAt,
        manual: manualData,
        filePayload: dl.filePayload,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors du téléchargement.' });
    }
  });

  // Public Newsletter Subscribe & Unsubscribe
  s.post('/newsletter/subscribe', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      firstName: z.string().default(''),
      lastName: z.string().default(''),
      langIso: z.string().default('fr'),
      consentRgpd: z.boolean().default(true),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Email invalide.' });
    try {
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const [existing] = await db.select().from(newsletterSubscribers).where(eq(newsletterSubscribers.email, emailNorm)).limit(1);
      if (existing) {
        const [updated] = await db.update(newsletterSubscribers).set({
          status: 'abonnee',
          firstName: parsed.data.firstName || existing.firstName,
          lastName: parsed.data.lastName || existing.lastName,
          langIso: parsed.data.langIso,
          unsubscribedAt: null,
        }).where(eq(newsletterSubscribers.id, existing.id)).returning();
        return res.json({ subscribed: true, unsubscribeToken: updated.unsubscribeToken });
      }
      const [row] = await db.insert(newsletterSubscribers).values({
        email: emailNorm,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        langIso: parsed.data.langIso,
        source: 'vitrine',
        status: 'abonnee',
        consentRgpd: parsed.data.consentRgpd,
        unsubscribeToken: crypto.randomBytes(16).toString('hex'),
      }).returning();
      res.status(201).json({ subscribed: true, unsubscribeToken: row.unsubscribeToken });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur inscription newsletter.' });
    }
  });

  s.post('/newsletter/unsubscribe', async (req, res) => {
    const parsed = z.object({
      email: z.string().email().optional(),
      token: z.string().optional(),
    }).safeParse(req.body);
    if (!parsed.success || (!parsed.data.email && !parsed.data.token)) {
      return res.status(400).json({ error: 'Veuillez renseigner votre email ou votre lien de désinscription.' });
    }
    try {
      const whereClause = parsed.data.token
        ? eq(newsletterSubscribers.unsubscribeToken, parsed.data.token)
        : eq(newsletterSubscribers.email, parsed.data.email!.toLowerCase().trim());
      const updated = await db.update(newsletterSubscribers).set({
        status: 'desinscrite',
        unsubscribedAt: new Date(),
      }).where(whereClause).returning();
      if (updated.length === 0) {
        return res.status(404).json({ error: 'Aucun abonnement trouvé pour cette adresse.' });
      }
      res.json({ unsubscribed: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de la désinscription.' });
    }
  });

  // Public Customer RGPD request (Export / Erasure)
  s.post('/rgpd-request', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      requestType: z.enum(['export', 'erasure', 'rectification', 'consent_withdraw']),
      notes: z.string().default(''),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Demande RGPD invalide.' });
    try {
      const emailNorm = parsed.data.email.toLowerCase().trim();
      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      const [row] = await db.insert(rgpdRequests).values({
        customerId: cust?.id ?? null,
        customerEmail: emailNorm,
        requestType: parsed.data.requestType,
        status: parsed.data.requestType === 'export' ? 'traitee' : 'en_attente',
        notes: parsed.data.notes,
        processedAt: parsed.data.requestType === 'export' ? new Date() : null,
      }).returning();

      let exportPayload = null;
      if (parsed.data.requestType === 'export' && cust) {
        const custOrders = await db.select().from(orders).where(eq(orders.customerId, cust.id));
        exportPayload = {
          exportedAt: new Date().toISOString(),
          customer: {
            firstName: cust.firstName,
            lastName: cust.lastName,
            email: cust.email,
            phone: cust.phone,
            address: cust.address,
            postalCode: cust.postalCode,
            city: cust.city,
            countryIso: cust.countryIso,
          },
          orders: custOrders.map((o) => ({
            reference: o.reference,
            totalTtc: o.totalTtc,
            createdAt: o.createdAt,
          })),
        };
      }
      res.status(201).json({ request: row, exportPayload });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur enregistrement demande RGPD.' });
    }
  });

  // Dedicated Customer Contact Form (with Order + Product Selection + Message Templates)
  s.post('/contact', async (req, res) => {
    const parsed = z.object({
      customerName: z.string().min(1),
      customerEmail: z.string().email(),
      orderId: z.number().nullable().optional(),
      orderReference: z.string().default(''),
      selectedProductSkus: z.array(z.string()).default([]),
      templateKey: z.string().default(''),
      subject: z.string().min(1),
      message: z.string().min(3),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Veuillez compléter tous les champs du message.' });
    try {
      const emailNorm = parsed.data.customerEmail.toLowerCase().trim();
      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      const [row] = await db.insert(contactMessages).values({
        customerId: cust?.id ?? null,
        customerName: parsed.data.customerName,
        customerEmail: emailNorm,
        orderId: parsed.data.orderId ?? null,
        orderReference: parsed.data.orderReference,
        selectedProductSkus: parsed.data.selectedProductSkus,
        templateKey: parsed.data.templateKey,
        subject: parsed.data.subject,
        message: parsed.data.message,
        status: 'nouveau',
      }).returning();
      res.status(201).json({ sent: true, id: row.id });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors de l’envoi du message.' });
    }
  });

  // [P2-1] Self-Service Customer / Guest Return & SAV Request (RMA + linked SAV Ticket + real email)
  s.post('/rma-request', async (req, res) => {
    const parsed = z.object({
      orderReference: z.string().trim().min(3).max(80),
      email: z.string().email(),
      items: z
        .array(
          z.object({
            sku: z.string().trim().min(1).max(120),
            productName: z.string().trim().min(1).max(300),
            quantity: z.number().int().min(1).max(999),
          })
        )
        .min(1)
        .max(50),
      reason: z.enum(['retractation', 'defectueux', 'erreur_reference', 'colis_endommage', 'non_conforme']),
      resolutionType: z.enum(['refund', 'exchange', 'credit_slip', 'repair']),
      customerNotes: z.string().trim().min(5, 'Veuillez décrire brièvement votre demande (min. 5 caractères).').max(2000),
      proofPhotoUrl: z.string().max(3_000_000).optional(),
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Veuillez compléter correctement votre demande de retour / SAV.',
      });
    }

    const emailNorm = parsed.data.email.toLowerCase().trim();
    const refNorm = parsed.data.orderReference.trim().toUpperCase();
    const clientIp = extractClientIp(req);
    if (!checkRateLimitMap(guestLookupRateMap, `rma|${clientIp}|${emailNorm}`, 10, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de demandes envoyées en peu de temps. Veuillez patienter.' });
    }

    let safeProofPhoto = '';
    if (parsed.data.proofPhotoUrl && parsed.data.proofPhotoUrl.trim()) {
      const rawPhoto = parsed.data.proofPhotoUrl.trim();
      if (
        /^data:image\/(jpeg|jpg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(rawPhoto) &&
        rawPhoto.length <= 2_900_000
      ) {
        safeProofPhoto = rawPhoto;
      } else {
        return res.status(400).json({ error: 'Format de photo invalide (JPG, PNG ou WebP, max 2 Mo).' });
      }
    }

    try {
      const [cust] = await db.select().from(customers).where(eq(customers.email, emailNorm)).limit(1);
      if (!cust) {
        return res.status(404).json({ error: 'Commande introuvable pour cette adresse email.' });
      }
      const custOrders = await db.select().from(orders).where(eq(orders.customerId, cust.id));
      const order = custOrders.find((o) => o.reference.trim().toUpperCase() === refNorm);
      if (!order) {
        return res.status(404).json({ error: 'Aucune commande correspondante trouvée pour cet email.' });
      }

      const dbOrderItems = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
      let totalQty = 0;
      let estimatedRefund = 0;
      const summaryParts: string[] = [];

      for (const reqItem of parsed.data.items) {
        const matchedLine = dbOrderItems.find(
          (oi) => oi.sku.toLowerCase() === reqItem.sku.toLowerCase() || oi.productName === reqItem.productName
        );
        const clampedQty = matchedLine ? Math.min(reqItem.quantity, matchedLine.quantity) : reqItem.quantity;
        totalQty += clampedQty;
        if (matchedLine) {
          estimatedRefund += Number(matchedLine.unitPriceTtc || 0) * clampedQty;
        }
        summaryParts.push(`${clampedQty}× ${reqItem.productName} (${reqItem.sku})`);
      }
      estimatedRefund = Math.min(Number(order.totalTtc || 0), Math.round(estimatedRefund * 100) / 100);

      const year = new Date().getFullYear();
      const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
      const rmaNumber = `RMA-${year}-${suffix}`;
      const ticketNumber = `SAV-${year}-${suffix}`;
      const customerFullName = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || cust.email;

      const reasonLabels: Record<string, string> = {
        retractation: 'Droit de rétractation (14 jours)',
        defectueux: 'Produit défectueux / en panne',
        erreur_reference: 'Erreur de référence reçue',
        colis_endommage: 'Colis ou produit endommagé à la livraison',
        non_conforme: 'Produit non conforme à la description',
      };
      const resolutionLabels: Record<string, string> = {
        refund: 'Remboursement',
        exchange: 'Échange standard',
        credit_slip: 'Avoir boutique',
        repair: 'Réparation / Prise en charge garantie',
      };

      const [rmaRow] = await db
        .insert(savRmaReturns)
        .values({
          rmaNumber,
          orderId: order.id,
          orderReference: order.reference,
          customerId: cust.id,
          customerName: customerFullName,
          customerEmail: cust.email,
          reason: parsed.data.reason,
          resolutionType: parsed.data.resolutionType,
          status: 'requested',
          productSummary: summaryParts.join(' ; ').slice(0, 500),
          quantity: Math.max(1, totalQty),
          returnCarrier: '',
          returnTrackingNumber: '',
          refundAmountEur: estimatedRefund,
          proofPhotoUrl: safeProofPhoto,
          customerNotes: parsed.data.customerNotes,
          internalNotes: `Créé en libre-service depuis la vitrine (${ticketNumber}).`,
        })
        .returning();

      const ticketBody = [
        `Demande de retour / SAV enregistrée en libre-service (${rmaNumber}).`,
        `Commande : ${order.reference}`,
        `Motif : ${reasonLabels[parsed.data.reason] || parsed.data.reason}`,
        `Solution souhaitée : ${resolutionLabels[parsed.data.resolutionType] || parsed.data.resolutionType}`,
        `Article(s) concerné(s) : ${summaryParts.join(', ')}`,
        safeProofPhoto ? `Pièce jointe : Photo justificative fournie par le client (visible sur la fiche RMA ${rmaNumber}).` : '',
        '',
        `Message du client :\n${parsed.data.customerNotes}`,
      ]
        .filter(Boolean)
        .join('\n');

      const [ticketRow] = await db
        .insert(savTickets)
        .values({
          ticketNumber,
          orderId: order.id,
          orderReference: order.reference,
          customerId: cust.id,
          customerName: customerFullName,
          customerEmail: cust.email,
          channel: 'boutique_directe',
          subject: `[${rmaNumber}] Demande de retour / SAV — Commande ${order.reference}`,
          category: parsed.data.reason === 'defectueux' ? 'produit_defectueux' : 'retour',
          status: 'open',
          priority: parsed.data.reason === 'colis_endommage' || parsed.data.reason === 'defectueux' ? 'high' : 'normal',
          assignedTo: '',
          slaHours: 24,
          messages: [
            {
              id: `msg_${Date.now()}`,
              senderType: 'customer',
              senderName: customerFullName,
              body: ticketBody,
              createdAt: new Date().toISOString(),
            },
          ],
          internalNotes: `Lié au dossier RMA ${rmaNumber} (montant estimé : ${estimatedRefund.toFixed(2)} € TTC).`,
        })
        .returning();

      // Envoi d'un email transactionnel de confirmation réel au client
      const [comp] = await db.select().from(companySettings).limit(1);
      const shopName = comp?.tradeName || comp?.companyName || 'Boutique';
      const emailRes = await sendTransactionalEmail({
        to: cust.email,
        subject: `[${shopName}] Confirmation de votre demande de retour ${rmaNumber}`,
        text: `Bonjour ${customerFullName},\n\nVotre demande de retour / SAV a bien été enregistrée sous la référence ${rmaNumber} (Ticket ${ticketNumber}) pour la commande ${order.reference}.\n\n• Motif : ${reasonLabels[parsed.data.reason]}\n• Solution souhaitée : ${resolutionLabels[parsed.data.resolutionType]}\n• Article(s) : ${summaryParts.join(', ')}\n\nNotre équipe SAV étudie votre dossier et reviendra vers vous sous 24h ouvrées avec les instructions de retour.\n\nCordialement,\nLe Service Client ${shopName}`,
        html: `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;"><div style="background:#0f172a;color:#fff;padding:18px 24px;"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#93c5fd;font-weight:700;">Service Après-Vente · RMA</div><h1 style="margin:6px 0 0;font-size:19px;">Demande ${escapeHtml(rmaNumber)} enregistrée</h1></div><div style="padding:24px;font-size:14px;line-height:1.6;"><p style="margin-top:0;">Bonjour ${escapeHtml(customerFullName)},</p><p>Votre demande de retour / SAV pour la commande <strong>${escapeHtml(order.reference)}</strong> a bien été prise en compte.</p><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin:16px 0;font-size:13px;"><div><strong>N° RMA :</strong> ${escapeHtml(rmaNumber)}</div><div><strong>Ticket SAV :</strong> ${escapeHtml(ticketNumber)}</div><div><strong>Motif :</strong> ${escapeHtml(reasonLabels[parsed.data.reason] || parsed.data.reason)}</div><div><strong>Solution souhaitée :</strong> ${escapeHtml(resolutionLabels[parsed.data.resolutionType] || parsed.data.resolutionType)}</div><div><strong>Article(s) :</strong> ${escapeHtml(summaryParts.join(', '))}</div></div><p>Notre équipe reviendra vers vous très rapidement avec la validation et les instructions de retour.</p><p style="font-size:12px;color:#64748b;margin-bottom:0;">Service Client ${escapeHtml(shopName)}</p></div></div></body></html>`,
        category: 'rma_confirmation',
      });

      res.status(201).json({
        ok: true,
        rma: {
          id: rmaRow.id,
          rmaNumber: rmaRow.rmaNumber,
          status: rmaRow.status,
          reason: rmaRow.reason,
          resolutionType: rmaRow.resolutionType,
          productSummary: rmaRow.productSummary,
          quantity: rmaRow.quantity,
          returnCarrier: rmaRow.returnCarrier,
          returnTrackingNumber: rmaRow.returnTrackingNumber,
          refundAmountEur: rmaRow.refundAmountEur,
          customerNotes: rmaRow.customerNotes,
          createdAt: rmaRow.createdAt,
        },
        ticketNumber: ticketRow.ticketNumber,
        emailDelivered: emailRes.delivered,
      });
    } catch (e) {
      console.error('[RMA Request]', e);
      res.status(500).json({ error: 'Erreur lors de la création de la demande de retour / SAV.' });
    }
  });

  // [P2-2] Public Back-in-Stock Alert Subscription ("Prévenez-moi dès le retour en stock")
  s.post('/stock-alerts', async (req, res) => {
    const parsed = z.object({
      productId: z.number().int().positive(),
      variantId: z.number().int().positive().nullable().optional(),
      email: z.string().email('Adresse email invalide.'),
      customerName: z.string().max(120).optional(),
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Adresse email invalide.' });
    }

    const clientIp = extractClientIp(req);
    const emailNorm = parsed.data.email.toLowerCase().trim();
    if (!checkRateLimitMap(guestLookupRateMap, `stockalert|${clientIp}|${emailNorm}`, 20, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Trop de demandes d’alertes en peu de temps. Veuillez patienter.' });
    }

    try {
      const result = await createStockAlertSubscription({
        productId: parsed.data.productId,
        variantId: parsed.data.variantId ?? null,
        email: emailNorm,
        customerName: parsed.data.customerName,
      });
      res.status(201).json({
        ok: true,
        alreadySubscribed: result.alreadySubscribed,
        alert: {
          id: result.alert.id,
          productId: result.alert.productId,
          status: result.alert.status,
          createdAt: result.alert.createdAt,
        },
      });
    } catch (e: any) {
      res.status(400).json({ error: e?.message || 'Impossible d’enregistrer l’alerte retour en stock.' });
    }
  });

  // [P2-4] Capture temps réel d'un panier abandonné côté boutique
  s.post('/abandoned-cart/capture', async (req, res) => {
    const parsed = z.object({
      email: z.string().email(),
      customerName: z.string().max(120).optional(),
      currencyIso: z.string().max(6).optional(),
      totalTtc: z.number().min(0).max(1_000_000),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive(),
            variantId: z.number().int().positive().nullable().optional(),
            name: z.string().max(200),
            variantLabel: z.string().max(120).optional(),
            sku: z.string().max(80).optional(),
            quantity: z.number().int().min(1).max(999),
            unitPriceTtc: z.number().min(0).max(1_000_000),
            imageUrl: z.string().max(500).optional(),
          })
        )
        .max(50),
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Données de panier invalides.' });
    }

    const clientIp = extractClientIp(req);
    const emailNorm = parsed.data.email.toLowerCase().trim();
    if (!checkRateLimitMap(guestLookupRateMap, `abcart|${clientIp}|${emailNorm}`, 40, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Limite atteinte.' });
    }

    try {
      const { cart } = await upsertAbandonedCart({
        email: emailNorm,
        customerName: parsed.data.customerName,
        currencyIso: parsed.data.currencyIso,
        totalTtc: parsed.data.totalTtc,
        items: parsed.data.items,
      });
      res.json({ ok: true, cartId: cart?.id || null });
    } catch (e) {
      console.error('[AbandonedCarts] capture error:', e);
      res.status(500).json({ error: 'Impossible d’enregistrer le panier.' });
    }
  });

  // [P2-4] Restauration d'un panier abandonné via le lien email (?recoverCart=<token>)
  s.get('/abandoned-cart/recover/:token', async (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 12) {
      return res.status(400).json({ error: 'Lien de récupération invalide.' });
    }
    try {
      const found = await getAbandonedCartByToken(token);
      if (!found) {
        return res.status(404).json({ error: 'Ce panier n’est plus disponible ou a déjà été commandé.' });
      }
      res.json({
        ok: true,
        email: found.cart.email,
        customerName: found.cart.customerName,
        promoCode: found.promoCode,
        items: found.items,
      });
    } catch (e) {
      console.error('[AbandonedCarts] recover error:', e);
      res.status(500).json({ error: 'Erreur lors de la restauration du panier.' });
    }
  });

  return s;
}
