import { Router, type Request, type Response } from 'express';
import { eq, asc, desc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db } from '../db/index.ts';
import {
  companySettings,
  taxRules,
  carriers,
  shippingRules,
  suppliers,
  products,
  productReviews,
  modules,
  moduleMappings,
  aiSettings,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { EU_VAT_RATES, CARRIER_MODULE_SPECS } from './carrierModulesAndVat.ts';
import { recordAiUsage } from './ai.ts';

type EnforcePermFn = (
  req: AuthRequest,
  res: Response,
  resource: string,
  action: 'read' | 'write' | 'delete'
) => boolean;

type LogEmployeeFn = (
  req: AuthRequest,
  action: string,
  resource: string,
  details: string
) => Promise<void>;

function getGeminiClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('La clé GEMINI_API_KEY n’est pas configurée côté serveur.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeHttpUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    return '';
  } catch {
    return '';
  }
}

function stripHtmlTags(str: string): string {
  return String(str || '').replace(/<[^>]*>/g, '').trim();
}

function extractJsonBlock(text: string): any {
  const cleaned = text.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

const rioConfigSchema = z.object({
  rioNumber: z.string().max(80).default(''),
  eoriNumber: z.string().max(80).default(''),
  iossEnabled: z.boolean().default(true),
  autoIncludeOnChinaOrders: z.boolean().default(true),
  thresholdEur: z.number().min(0).max(10000).default(150),
  customsNotes: z.string().max(1000).default(''),
});

const shippingRuleSchema = z.object({
  name: z.string().min(2).max(160),
  supplierId: z.number().int().positive().nullable().optional(),
  categoryId: z.number().int().positive().nullable().optional(),
  carrierIds: z.array(z.number().int().positive()).default([]),
  freeShipping: z.boolean().default(false),
  additionalShippingCostHt: z.number().min(0).max(5000).default(0),
  priority: z.number().int().min(1).max(999).default(10),
  notes: z.string().max(1000).default(''),
  isActive: z.boolean().default(true),
});

const adminReviewCreateSchema = z.object({
  productId: z.number().int().positive(),
  authorName: z.string().min(2).max(100),
  authorEmail: z.string().max(160).optional().default(''),
  rating: z.number().int().min(1).max(5),
  title: z.string().max(180).optional().default(''),
  comment: z.string().min(3).max(2500),
  verifiedPurchase: z.boolean().optional().default(true),
  status: z.enum(['pending', 'approved', 'rejected']).optional().default('approved'),
  showInFooter: z.boolean().optional().default(false),
  adminReply: z.string().max(1500).optional().default(''),
});

const adminReviewUpdateSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  showInFooter: z.boolean().optional(),
  adminReply: z.string().max(1500).optional(),
  verifiedPurchase: z.boolean().optional(),
  rating: z.number().int().min(1).max(5).optional(),
  title: z.string().max(180).optional(),
  comment: z.string().min(1).max(2500).optional(),
});

const adminReviewBulkSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(500),
  action: z.enum(['approve', 'reject', 'pending', 'show_footer', 'hide_footer', 'delete']),
});

const publicReviewSubmitSchema = z.object({
  productId: z.number().int().positive(),
  authorName: z.string().min(2).max(80),
  authorEmail: z.string().email().max(160).optional().or(z.literal('')),
  rating: z.number().int().min(1).max(5),
  title: z.string().max(140).optional().default(''),
  comment: z.string().min(5).max(1500),
});

export function createCommerceExpansionAdminRouter(
  enforcePermission: EnforcePermFn,
  logEmployeeAction: LogEmployeeFn
): Router {
  const router = Router();

  // =========================================================================
  // B) PARAMETRAGE NUMERO RIO / IOSS & EORI POUR L'IMPORT DE CHINE
  // =========================================================================
  router.put('/settings/rio-ioss', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const parsed = rioConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Configuration RIO / IOSS invalide.', details: parsed.error.flatten() });
      }
      const existing = await db.select().from(companySettings).limit(1);
      if (!existing[0]) {
        return res.status(404).json({ error: 'Paramètres société introuvables.' });
      }
      const [updated] = await db
        .update(companySettings)
        .set({
          rioIossConfig: parsed.data,
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, existing[0].id))
        .returning();

      await logEmployeeAction(
        req,
        'update',
        'settings',
        `Configuration RIO/IOSS Import Chine mise à jour (RIO : ${parsed.data.rioNumber || 'non défini'}).`
      );
      res.json({ rioIossConfig: updated.rioIossConfig });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur sauvegarde RIO/IOSS.' });
    }
  });

  // =========================================================================
  // C) SYNCHRONISATION TVA ZONE EURO & UNION EUROPÉENNE (29 PAYS)
  // =========================================================================
  router.post('/settings/taxes/sync-eu', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const existing = await db.select().from(taxRules);
      let insertedCount = 0;
      for (const vat of EU_VAT_RATES) {
        const exists = existing.some(
          (t) =>
            t.countryIso.toUpperCase() === vat.countryIso &&
            Math.abs(Number(t.rate) - vat.rate) < 0.05
        );
        if (!exists) {
          await db.insert(taxRules).values({
            name: vat.name,
            rate: vat.rate,
            countryIso: vat.countryIso,
            description: vat.description,
            isDefault: vat.countryIso === 'FR' && existing.length === 0,
            isActive: true,
          });
          insertedCount++;
        }
      }
      const all = await db.select().from(taxRules).orderBy(asc(taxRules.countryIso), asc(taxRules.rate));
      await logEmployeeAction(
        req,
        'import',
        'settings',
        `Synchronisation TVA Zone Euro & UE : ${insertedCount} règle(s) ajoutée(s) (${all.length} règles au total).`
      );
      res.json({ insertedCount, total: all.length, taxRules: all });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur synchro TVA Europe.' });
    }
  });

  // =========================================================================
  // G) TRANSPORTEURS LIVE DU FOURNISSEUR EN PRE-IMPORT (TARIFS, DELAIS & MATCHING)
  // =========================================================================
  router.post('/suppliers/:id/live-carriers', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'suppliers', 'read')) return;
    try {
      const supplierId = Number(req.params.id);
      if (!Number.isInteger(supplierId) || supplierId <= 0) {
        return res.status(400).json({ error: 'Identifiant fournisseur invalide.' });
      }
      const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId)).limit(1);
      if (!sup) return res.status(404).json({ error: 'Fournisseur introuvable.' });

      const weightKg = Math.max(0.1, Number(req.body?.weightKg || 0.5));
      const destinationCountry = String(req.body?.countryIso || 'FR').toUpperCase();
      const productPriceHt = Number(req.body?.purchasePriceHt || 20);
      const categoryId = req.body?.categoryId ? Number(req.body.categoryId) : null;

      const [shopCarriers, mappings, companyRows, rules] = await Promise.all([
        db.select().from(carriers).orderBy(asc(carriers.id)),
        db.select().from(moduleMappings),
        db.select().from(companySettings).limit(1),
        db.select().from(shippingRules).orderBy(asc(shippingRules.priority)),
      ]);

      const rioCfg = companyRows[0]?.rioIossConfig;
      const key = `${sup.code} ${sup.moduleCode} ${sup.name} ${sup.notes || ''}`.toLowerCase();
      const isChina =
        key.includes('chine') ||
        key.includes('china') ||
        key.includes('sunsky') ||
        key.includes('cj') ||
        key.includes('ali') ||
        key.includes('banggood') ||
        key.includes('dhgate') ||
        key.includes('eprolo') ||
        key.includes('zendrop') ||
        sup.defaultLeadTimeDays >= 6;

      const weightFee = weightKg > 1 ? Math.round((weightKg - 1) * 1.2 * 100) / 100 : 0;
      const base = Math.max(2.9, Number(sup.defaultShippingCostHt || 4.9));

      const rawOptions = isChina
        ? [
            {
              remoteCode: 'yunexpress_fr_ioss',
              remoteName: 'YunExpress Ligne Directe France (IOSS/RIO)',
              warehouse: 'CN',
              priceHt: Math.round((base * 0.85 + weightFee) * 100) / 100,
              minDays: 6,
              maxDays: 10,
              tracked: true,
              suggestedModuleCode: 'carrier_yunexpress',
              rioEligible: productPriceHt <= (rioCfg?.thresholdEur ?? 150),
            },
            {
              remoteCode: '4px_eu_direct',
              remoteName: '4PX Express Direct Line FR',
              warehouse: 'CN',
              priceHt: Math.round((base * 0.9 + weightFee) * 100) / 100,
              minDays: 6,
              maxDays: 9,
              tracked: true,
              suggestedModuleCode: 'carrier_4px',
              rioEligible: productPriceHt <= (rioCfg?.thresholdEur ?? 150),
            },
            {
              remoteCode: 'cjpacket_fast_fr',
              remoteName: 'CJPacket Fast Line FR (Dédouané)',
              warehouse: 'CN',
              priceHt: Math.round((base + 0.9 + weightFee) * 100) / 100,
              minDays: 5,
              maxDays: 8,
              tracked: true,
              suggestedModuleCode: 'carrier_cjpacket',
              rioEligible: productPriceHt <= (rioCfg?.thresholdEur ?? 150),
            },
            {
              remoteCode: 'yanwen_special_fr',
              remoteName: 'Yanwen Special Line FR (Économique)',
              warehouse: 'CN',
              priceHt: Math.round((Math.max(2.4, base * 0.72) + weightFee * 0.8) * 100) / 100,
              minDays: 8,
              maxDays: 13,
              tracked: true,
              suggestedModuleCode: 'carrier_yanwen',
              rioEligible: productPriceHt <= (rioCfg?.thresholdEur ?? 150),
            },
            {
              remoteCode: 'dhl_express_cn',
              remoteName: 'DHL Express International (Aérien)',
              warehouse: 'CN',
              priceHt: Math.round((base + 11.5 + weightFee * 1.5) * 100) / 100,
              minDays: 3,
              maxDays: 5,
              tracked: true,
              suggestedModuleCode: 'carrier_dhl_express',
              rioEligible: productPriceHt <= (rioCfg?.thresholdEur ?? 150),
            },
          ]
        : [
            {
              remoteCode: 'gls_eu_business',
              remoteName: 'GLS Europe Business Parcel',
              warehouse: 'EU',
              priceHt: Math.round((base + weightFee) * 100) / 100,
              minDays: 2,
              maxDays: 4,
              tracked: true,
              suggestedModuleCode: 'carrier_gls_france',
              rioEligible: false,
            },
            {
              remoteCode: 'dpd_predict_eu',
              remoteName: 'DPD Predict Domicile 48h',
              warehouse: 'EU',
              priceHt: Math.round((base + 1.2 + weightFee) * 100) / 100,
              minDays: 2,
              maxDays: 3,
              tracked: true,
              suggestedModuleCode: 'carrier_dpd_france',
              rioEligible: false,
            },
            {
              remoteCode: 'colissimo_eu_home',
              remoteName: 'Colissimo Domicile Suivi',
              warehouse: 'FR',
              priceHt: Math.round((base + 0.6 + weightFee) * 100) / 100,
              minDays: 2,
              maxDays: 3,
              tracked: true,
              suggestedModuleCode: 'carrier_colissimo_domicile',
              rioEligible: false,
            },
            {
              remoteCode: 'ups_express_saver',
              remoteName: 'UPS Express Saver 24/48h',
              warehouse: 'EU',
              priceHt: Math.round((base + 5.9 + weightFee * 1.3) * 100) / 100,
              minDays: 1,
              maxDays: 2,
              tracked: true,
              suggestedModuleCode: 'carrier_ups_standard',
              rioEligible: false,
            },
          ];

      const supCarrierMappings = mappings.filter(
        (m) => m.mappingType === 'carrier' && (!sup.moduleCode || m.moduleCode === sup.moduleCode)
      );

      const liveCarriers = rawOptions.map((opt) => {
        const matchedMap = supCarrierMappings.find(
          (m) =>
            m.remoteKey.toLowerCase() === opt.remoteCode.toLowerCase() ||
            m.remoteLabel.toLowerCase().includes(opt.remoteName.split(' ')[0].toLowerCase())
        );
        const matchedShopCarrier =
          (matchedMap ? shopCarriers.find((c) => String(c.id) === matchedMap.localKey) : null) ||
          shopCarriers.find((c) => c.moduleCode === opt.suggestedModuleCode) ||
          shopCarriers.find((c) => c.isActive) ||
          null;

        return {
          ...opt,
          matchedShopCarrierId: matchedShopCarrier?.id ?? null,
          matchedShopCarrierName: matchedShopCarrier?.name ?? null,
          isMappedInMatching: Boolean(matchedMap),
        };
      });

      // Règle de transport par défaut applicable à ce fournisseur / catégorie
      const matchingRule =
        rules.find(
          (r) =>
            r.isActive &&
            r.supplierId === supplierId &&
            (r.categoryId === null || r.categoryId === categoryId)
        ) || null;

      res.json({
        supplierId: sup.id,
        supplierName: sup.name,
        isChinaSupplier: isChina,
        destinationCountry,
        rioConfigured: Boolean(rioCfg?.iossEnabled && rioCfg?.rioNumber),
        rioNumber: rioCfg?.iossEnabled ? rioCfg.rioNumber : '',
        liveCarriers,
        defaultShippingRule: matchingRule,
        activeShopCarriers: shopCarriers.filter((c) => c.isActive),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur récupération transporteurs live fournisseur.' });
    }
  });

  // =========================================================================
  // H) RÈGLES DE TRANSPORT PAR FOURNISSEUR / CATÉGORIE
  // =========================================================================
  router.get('/settings/shipping-rules', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'read')) return;
    try {
      const rows = await db.select().from(shippingRules).orderBy(asc(shippingRules.priority), asc(shippingRules.id));
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/settings/shipping-rules', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const parsed = shippingRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Règle de transport invalide.', details: parsed.error.flatten() });
      }
      const [created] = await db
        .insert(shippingRules)
        .values({
          name: parsed.data.name,
          supplierId: parsed.data.supplierId ?? null,
          categoryId: parsed.data.categoryId ?? null,
          carrierIds: parsed.data.carrierIds,
          freeShipping: parsed.data.freeShipping,
          additionalShippingCostHt: parsed.data.additionalShippingCostHt,
          priority: parsed.data.priority,
          notes: parsed.data.notes,
          isActive: parsed.data.isActive,
        })
        .returning();
      await logEmployeeAction(req, 'create', 'settings', `Règle de transport créée : « ${created.name} ».`);
      res.status(201).json(created);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/settings/shipping-rules/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      const parsed = shippingRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Règle de transport invalide.', details: parsed.error.flatten() });
      }
      const [updated] = await db
        .update(shippingRules)
        .set({
          name: parsed.data.name,
          supplierId: parsed.data.supplierId ?? null,
          categoryId: parsed.data.categoryId ?? null,
          carrierIds: parsed.data.carrierIds,
          freeShipping: parsed.data.freeShipping,
          additionalShippingCostHt: parsed.data.additionalShippingCostHt,
          priority: parsed.data.priority,
          notes: parsed.data.notes,
          isActive: parsed.data.isActive,
          updatedAt: new Date(),
        })
        .where(eq(shippingRules.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Règle introuvable.' });
      await logEmployeeAction(req, 'update', 'settings', `Règle de transport modifiée : « ${updated.name} ».`);
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/settings/shipping-rules/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      await db.delete(shippingRules).where(eq(shippingRules.id, id));
      await logEmployeeAction(req, 'delete', 'settings', `Règle de transport #${id} supprimée.`);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // I) MODULE ÉVALUATIONS & NOTES SATISFACTION PRODUIT (ADMIN)
  // =========================================================================
  router.get('/reviews', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const [rows, prodRows] = await Promise.all([
        db.select().from(productReviews).orderBy(desc(productReviews.createdAt)),
        db.select().from(products),
      ]);
      const prodMap = new Map(prodRows.map((p) => [p.id, p]));
      res.json(
        rows.map((r) => ({
          ...r,
          productName: prodMap.get(r.productId)?.name || `Produit #${r.productId}`,
          productSku: prodMap.get(r.productId)?.sku || '',
        }))
      );
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/reviews', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const parsed = adminReviewCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Avis produit invalide.', details: parsed.error.flatten() });
      }
      const [created] = await db
        .insert(productReviews)
        .values({
          productId: parsed.data.productId,
          authorName: stripHtmlTags(parsed.data.authorName),
          authorEmail: parsed.data.authorEmail.trim(),
          rating: parsed.data.rating,
          title: stripHtmlTags(parsed.data.title),
          comment: stripHtmlTags(parsed.data.comment),
          verifiedPurchase: parsed.data.verifiedPurchase,
          status: parsed.data.status,
          showInFooter: parsed.data.showInFooter,
          adminReply: stripHtmlTags(parsed.data.adminReply),
        })
        .returning();
      await logEmployeeAction(req, 'create', 'catalog', `Évaluation produit ajoutée pour produit #${created.productId} (${created.rating}/5).`);
      res.status(201).json(created);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/reviews/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      const parsed = adminReviewUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Mise à jour avis invalide.', details: parsed.error.flatten() });
      }
      const patch: Record<string, any> = { updatedAt: new Date() };
      if (parsed.data.status !== undefined) patch.status = parsed.data.status;
      if (parsed.data.showInFooter !== undefined) patch.showInFooter = parsed.data.showInFooter;
      if (parsed.data.adminReply !== undefined) patch.adminReply = stripHtmlTags(parsed.data.adminReply);
      if (parsed.data.verifiedPurchase !== undefined) patch.verifiedPurchase = parsed.data.verifiedPurchase;
      if (parsed.data.rating !== undefined) patch.rating = parsed.data.rating;
      if (parsed.data.title !== undefined) patch.title = stripHtmlTags(parsed.data.title);
      if (parsed.data.comment !== undefined) patch.comment = stripHtmlTags(parsed.data.comment);

      const [updated] = await db
        .update(productReviews)
        .set(patch)
        .where(eq(productReviews.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Évaluation introuvable.' });
      await logEmployeeAction(req, 'update', 'catalog', `Évaluation #${id} modifiée (statut=${updated.status}, pied de page=${updated.showInFooter ? 'oui' : 'non'}).`);
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/reviews/bulk', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const parsed = adminReviewBulkSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Action groupée invalide.', details: parsed.error.flatten() });
      }
      const { ids, action } = parsed.data;
      if (action === 'delete') {
        if (!enforcePermission(req, res, 'catalog', 'delete')) return;
        await db.delete(productReviews).where(inArray(productReviews.id, ids));
      } else {
        const patch: Record<string, any> = { updatedAt: new Date() };
        if (action === 'approve') patch.status = 'approved';
        if (action === 'reject') patch.status = 'rejected';
        if (action === 'pending') patch.status = 'pending';
        if (action === 'show_footer') {
          patch.showInFooter = true;
          patch.status = 'approved';
        }
        if (action === 'hide_footer') patch.showInFooter = false;
        await db.update(productReviews).set(patch).where(inArray(productReviews.id, ids));
      }
      await logEmployeeAction(req, 'update', 'catalog', `Action groupée « ${action} » sur ${ids.length} évaluation(s) client.`);
      res.json({ ok: true, affected: ids.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/reviews/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      await db.delete(productReviews).where(eq(productReviews.id, id));
      await logEmployeeAction(req, 'delete', 'catalog', `Évaluation #${id} supprimée.`);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // K) AIDE IA DESCRIPTIONS PRODUIT (WEB, AMAZON FR, CDISCOUNT, TIKTOK SHOP FR)
  // =========================================================================
  router.post('/ai/research-product-descriptions', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const title = String(req.body?.productTitle || req.body?.title || '').trim();
      const sku = String(req.body?.sku || '').trim();
      const ean13 = String(req.body?.ean13 || '').trim();
      const rawDescription = String(req.body?.rawDescription || '').trim();
      const supplierName = String(req.body?.supplierName || '').trim();
      const categoryName = String(req.body?.categoryName || req.body?.category || '').trim();
      const brandName = String(req.body?.brand || '').trim();
      const imageUrl = sanitizeHttpUrl(req.body?.imageUrl);

      if (!title && !ean13 && !rawDescription) {
        return res.status(400).json({
          error: 'Indiquez au moins le titre du produit, un code EAN-13 ou une description brute pour lancer la recherche IA.',
        });
      }

      const ai = getGeminiClient();
      const aiCfgRows = await db.select().from(aiSettings).limit(1);
      const tone = aiCfgRows[0]?.editorialTone || 'Professionnel, rassurant et orienté conversion e-commerce';

      // Nettoyage texte/HTML pour garantir un rendu propre dans l'éditeur HTML PrestaShop
      const stripRawHtml = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const cleanFragmentToHtml = (raw: string, isShort: boolean): string => {
        let s = String(raw || '')
          .replace(/\r\n/g, '\n')
          .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/g, '')
          .replace(/```html|```json|```/gi, '')
          .replace(/&nbsp;/gi, ' ')
          .trim();
        if (!s) return '';

        // Si le texte contient déjà du HTML structuré (<p>, <h3>, <ul>, <li>), on nettoie uniquement les résidus markdown
        if (/<(p|h2|h3|h4|ul|ol|li|br|strong)\b/i.test(s)) {
          s = s
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|\n)#{1,4}\s*([^\n]+)/g, '$1<h3>$2</h3>')
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '');
          return s.trim();
        }

        // Sinon conversion propre texte / markdown vers HTML structuré avec vrais retours à la ligne
        s = s
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/__([^_]+)__/g, '<strong>$1</strong>');

        if (isShort) {
          const paragraphs = s
            .split(/\n{2,}/)
            .map((p) => p.trim())
            .filter(Boolean);
          return paragraphs.map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`).join('\n');
        }

        const lines = s.split('\n');
        const blocks: string[] = [];
        let listItems: string[] = [];
        const flushList = () => {
          if (listItems.length > 0) {
            blocks.push(`<ul>\n${listItems.map((li) => `  <li>${li}</li>`).join('\n')}\n</ul>`);
            listItems = [];
          }
        };

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) {
            flushList();
            continue;
          }
          const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
          if (headingMatch) {
            flushList();
            blocks.push(`<h3>${headingMatch[1].trim()}</h3>`);
            continue;
          }
          const bulletMatch = line.match(/^(?:[-•*▪■▸✅✔]\s+)(.+)$/);
          if (bulletMatch) {
            listItems.push(bulletMatch[1].trim());
            continue;
          }
          flushList();
          // Titre court finissant par ":" sur sa propre ligne
          if (line.length <= 70 && line.endsWith(':') && !line.includes('. ')) {
            blocks.push(`<h3>${line.slice(0, -1).trim()}</h3>`);
          } else {
            blocks.push(`<p>${line}</p>`);
          }
        }
        flushList();
        return blocks.join('\n');
      };

      const prompt = `Tu es un expert e-commerce & copywriting français travaillant pour une boutique PrestaShop professionnelle.
Effectue une recherche web (Google Search) sur ce produit en analysant Amazon France, Cdiscount, TikTok Shop France, Fnac et les fiches marchands francophones similaires :
- Titre produit : ${title || 'Non précisé'}
- Marque : ${brandName || 'Non précisée'}
- SKU : ${sku || 'Non précisé'}
- EAN-13 : ${ean13 || 'Non précisé'}
- Catégorie : ${categoryName || 'Non précisée'}
- Image URL de référence : ${imageUrl || 'Aucune'}
- Informations techniques source : ${stripRawHtml(rawDescription).slice(0, 1400) || 'Aucune'}

Ton éditorial souhaité : ${tone}

RÈGLES STRICTES DE FORMATAGE (TRÈS IMPORTANT) :
1. N'utilise JAMAIS de syntaxe Markdown (INTERDIT : **, ###, ---, *, backticks) et JAMAIS de symboles bizarres ou d'emojis excessifs.
2. Sépare STRICTEMENT le résumé court ("shortDescription") et la description complète ("detailedDescription") : ne répète pas le résumé court tel quel au début de la description complète et ne les fusionne jamais.
3. Rédige "shortDescription" en HTML propre et concis : 1 à 2 balises <p>...</p> (2 à 3 phrases accrocheuses, 180 à 280 caractères, bénéfices immédiats).
4. Rédige "detailedDescription" en HTML propre, aéré et structuré pour un éditeur PrestaShop : utilise <h3> pour les sous-titres (ex: <h3>Présentation &amp; points forts</h3>, <h3>Utilisation au quotidien</h3>, <h3>Caractéristiques &amp; contenu du colis</h3>), des balises <p> bien espacées et une liste <ul><li>...</li></ul> claire. Aucun bloc compact sans saut de ligne.
5. Ne mentionne JAMAIS le nom du fournisseur (${supplierName || 'fournisseur'}), grossiste ou dropshipper.

Retourne UNIQUEMENT un objet JSON valide (sans texte avant ni après) respectant exactement cette structure :
{
  "suggestedTitle": "Titre commercial français accrocheur et clair (max 95 caractères, texte brut sans HTML)",
  "shortDescription": "<p>Résumé court accrocheur en HTML propre (2 à 3 phrases).</p>",
  "detailedDescription": "<h3>Présentation</h3><p>Paragraphe 1...</p><h3>Points forts</h3><ul><li>Avantage 1</li><li>Avantage 2</li></ul><h3>Caractéristiques techniques</h3><p>Détails...</p>",
  "bulletPoints": ["Point fort 1", "Point fort 2", "Point fort 3", "Point fort 4", "Point fort 5"],
  "seoMetaTitle": "Meta Title SEO <= 60 caractères (texte brut)",
  "seoMetaDescription": "Meta Description SEO <= 155 caractères (texte brut)",
  "marketInsights": "Synthèse rapide en 2 phrases de comment ce produit est présenté sur Amazon FR / Cdiscount / TikTok Shop FR et les arguments qui convertissent le mieux"
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      await recordAiUsage('preimport_description_research', 'gemini-4-hydrogen', response, req.employee?.email || 'admin');

      const rawText = response.text || '';
      let parsedData: any = null;
      try {
        parsedData = extractJsonBlock(rawText);
      } catch {
        const plainFallback = stripRawHtml(rawText);
        parsedData = {
          suggestedTitle: title,
          shortDescription: plainFallback.slice(0, 260),
          detailedDescription: rawText,
          bulletPoints: [],
          seoMetaTitle: title.slice(0, 60),
          seoMetaDescription: plainFallback.slice(0, 155),
          marketInsights: 'Synthèse générée à partir des recherches web.',
        };
      }

      // Extraire les sources réelles de Google Search grounding
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources: { title: string; url: string; platform: string }[] = [];
      for (const ch of chunks) {
        const uri = sanitizeHttpUrl((ch as any)?.web?.uri);
        const sTitle = String((ch as any)?.web?.title || '').trim();
        if (!uri || sources.some((s) => s.url === uri)) continue;
        const lower = uri.toLowerCase();
        const platform = lower.includes('amazon')
          ? 'Amazon FR'
          : lower.includes('cdiscount')
            ? 'Cdiscount'
            : lower.includes('tiktok')
              ? 'TikTok Shop'
              : lower.includes('fnac')
                ? 'Fnac'
                : lower.includes('aliexpress')
                  ? 'AliExpress'
                  : 'Web';
        sources.push({ title: sTitle || platform, url: uri, platform });
      }

      const cleanShortHtml = cleanFragmentToHtml(String(parsedData.shortDescription || ''), true);
      const cleanDetailedHtml = cleanFragmentToHtml(
        String(parsedData.detailedDescription || parsedData.longDescription || ''),
        false
      );
      const cleanBullets = Array.isArray(parsedData.bulletPoints)
        ? parsedData.bulletPoints
            .map((b: any) => stripRawHtml(String(b || '')).replace(/\*\*/g, '').trim())
            .filter(Boolean)
        : [];

      res.json({
        suggestedTitle: stripRawHtml(String(parsedData.suggestedTitle || title)).replace(/\*\*/g, '').trim(),
        shortDescription: cleanShortHtml,
        detailedDescription: cleanDetailedHtml,
        longDescription: cleanDetailedHtml,
        bulletPoints: cleanBullets,
        seoMetaTitle: stripRawHtml(String(parsedData.seoMetaTitle || '')).slice(0, 65),
        seoMetaDescription: stripRawHtml(String(parsedData.seoMetaDescription || '')).slice(0, 160),
        marketInsights: stripRawHtml(String(parsedData.marketInsights || '')).replace(/\*\*/g, '').trim(),
        sources,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur lors de la recherche IA de descriptions.' });
    }
  });

  return router;
}

/**
 * Synchronise un module transporteur (category === 'shipping') avec la table `carriers`
 * de la boutique : activer le module crée/active le transporteur boutique, désactiver le désactive.
 */
export async function syncCarrierModuleToShopCarriers(moduleCode: string, isEnabled: boolean): Promise<void> {
  const spec = CARRIER_MODULE_SPECS.find((s) => s.code === moduleCode);
  if (!spec) return;

  const existing = await db
    .select()
    .from(carriers)
    .where(eq(carriers.code, moduleCode))
    .limit(1);

  if (existing[0]) {
    await db
      .update(carriers)
      .set({ isActive: isEnabled, moduleCode })
      .where(eq(carriers.id, existing[0].id));
    return;
  }

  if (!isEnabled) return;

  const taxes = await db.select().from(taxRules).orderBy(asc(taxRules.id));
  const defaultTax = taxes.find((t) => t.isDefault) || taxes.find((t) => t.countryIso === 'FR' && t.rate === 20) || taxes[0];

  await db.insert(carriers).values({
    name: spec.name,
    code: spec.code,
    logoUrl: '',
    delayText: spec.delayText,
    trackingUrl: spec.trackingUrlTemplate,
    billingMode: 'weight',
    handlingFeeHt: 0,
    freeShippingThreshold: 0,
    applyTax: true,
    taxRuleId: defaultTax?.id ?? null,
    moduleCode: spec.code,
    minDays: spec.minDays,
    maxDays: spec.maxDays,
    isActive: true,
  });
}

/**
 * Routes publiques Vitrine pour le module Évaluations Produit (GET avis approuvés + POST nouvel avis).
 */
export function createPublicReviewsRouter(): Router {
  const router = Router();

  router.get('/reviews', async (req: Request, res: Response) => {
    try {
      const [mod] = await db.select().from(modules).where(eq(modules.code, 'product_reviews')).limit(1);
      if (!mod || !mod.isEnabled) {
        return res.json({ enabled: false, reviews: [], footerReviews: [], statsByProduct: {} });
      }

      const cfg = (mod.config || {}) as Record<string, any>;
      const maxFooter = Math.max(1, Math.min(12, Number(cfg.maxFooterReviews || 4)));

      const [approvedRows, prodRows] = await Promise.all([
        db
          .select()
          .from(productReviews)
          .where(eq(productReviews.status, 'approved'))
          .orderBy(desc(productReviews.createdAt)),
        db.select().from(products),
      ]);

      const prodMap = new Map(prodRows.map((p) => [p.id, p]));
      const sanitized = approvedRows.map((r) => ({
        id: r.id,
        productId: r.productId,
        productName: prodMap.get(r.productId)?.name || '',
        authorName: r.authorName,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        verifiedPurchase: r.verifiedPurchase,
        showInFooter: r.showInFooter,
        adminReply: r.adminReply,
        helpfulCount: r.helpfulCount,
        createdAt: r.createdAt,
      }));

      const statsByProduct: Record<number, { avg: number; count: number }> = {};
      for (const r of sanitized) {
        if (!statsByProduct[r.productId]) {
          statsByProduct[r.productId] = { avg: 0, count: 0 };
        }
        statsByProduct[r.productId].avg += r.rating;
        statsByProduct[r.productId].count += 1;
      }
      for (const key of Object.keys(statsByProduct)) {
        const s = statsByProduct[Number(key)];
        s.avg = Math.round((s.avg / s.count) * 10) / 10;
      }

      const footerReviews =
        cfg.showInFooterEnabled === false
          ? []
          : sanitized.filter((r) => r.showInFooter).slice(0, maxFooter);

      res.json({
        enabled: true,
        footerSectionTitle: String(cfg.footerSectionTitle || 'Ce que pensent nos clients vérifiés'),
        requireModeration: cfg.requireModeration !== false,
        reviews: sanitized,
        footerReviews,
        statsByProduct,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur chargement évaluations.' });
    }
  });

  router.post('/reviews', async (req: Request, res: Response) => {
    try {
      const [mod] = await db.select().from(modules).where(eq(modules.code, 'product_reviews')).limit(1);
      if (!mod || !mod.isEnabled) {
        return res.status(403).json({ error: 'Le module Évaluations est actuellement désactivé.' });
      }
      const parsed = publicReviewSubmitSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Veuillez renseigner votre nom, une note (1 à 5) et un commentaire (5 caractères min.).' });
      }
      const [prod] = await db.select().from(products).where(eq(products.id, parsed.data.productId)).limit(1);
      if (!prod) return res.status(404).json({ error: 'Produit introuvable.' });

      const cfg = (mod.config || {}) as Record<string, any>;
      const requireMod = cfg.requireModeration !== false;

      const [created] = await db
        .insert(productReviews)
        .values({
          productId: parsed.data.productId,
          authorName: stripHtmlTags(parsed.data.authorName),
          authorEmail: (parsed.data.authorEmail || '').trim(),
          rating: parsed.data.rating,
          title: stripHtmlTags(parsed.data.title),
          comment: stripHtmlTags(parsed.data.comment),
          verifiedPurchase: false,
          status: requireMod ? 'pending' : 'approved',
          showInFooter: false,
          adminReply: '',
        })
        .returning();

      res.status(201).json({
        id: created.id,
        status: created.status,
        message: requireMod
          ? 'Merci ! Votre évaluation a bien été envoyée et sera publiée après validation par notre équipe.'
          : 'Merci ! Votre évaluation a été publiée.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Impossible d’enregistrer votre avis.' });
    }
  });

  return router;
}
