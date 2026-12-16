import { Router, type Response } from 'express';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../db/index.ts';
import {
  categories,
  cmsPages,
  companySettings,
  googleAdsCampaigns,
  googleAdsPayments,
  googleCenterState,
  productImages,
  products,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { recordAiUsage } from './ai.ts';
import { buildNativeSitemapBundle } from './nativeSitemapEngine.ts';

type EnforcePermFn = (
  req: AuthRequest,
  res: Response,
  section: string,
  action: 'read' | 'write' | 'delete'
) => boolean;

type LogActionFn = (
  req: AuthRequest,
  actionType: string,
  entity: string,
  description: string
) => Promise<void>;

// Mots-clés sensibles / interdits selon les règles Google Ads & Google Merchant Center
const GOOGLE_FORBIDDEN_KEYWORDS = [
  'arme',
  'pistolet',
  'couteau tactique',
  'poing americain',
  'taser',
  'contrefacon',
  'replique',
  'replica',
  'cbd',
  'thc',
  'cannabis',
  'vape',
  'e-cigarette',
  'tabac',
  'nicotine',
  'medicament',
  'steroid',
  'amaigrissant miracle',
  'pilule minceur',
  'explosif',
  'feu d artifice',
  'piratage',
  'iptv',
  'crack logiciel',
  'crypto mining',
];

const GOOGLE_RESTRICTED_KEYWORDS = [
  'alcool',
  'vin',
  'spiritueux',
  'sante',
  'medical',
  'therapeutique',
  'complement alimentaire',
  'cosmetique anti-age',
  'batterie lithium',
  'laser',
  'drone',
  'adulte',
];

function normalizeText(str: string): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSafeUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function createGeminiServerClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Clé GEMINI_API_KEY non configurée côté serveur.');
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

const stateUpdateSchema = z.object({
  googleAdsCustomerId: z.string().max(40).optional(),
  merchantCenterId: z.string().max(40).optional(),
  searchConsoleProperty: z.string().max(240).optional(),
  googleTagId: z.string().max(40).optional(),
  searchConsoleVerificationToken: z.string().max(180).optional(),
  consentModeV2Enabled: z.boolean().optional(),
  monthlyBudgetCapEur: z.number().min(0).max(500000).optional(),
  completedSteps: z.array(z.string().max(60)).max(30).optional(),
  excludedShoppingProductIds: z.array(z.number().int().positive()).max(5000).optional(),
  noviceGoalSettings: z.record(z.string(), z.any()).optional(),
});

const campaignSchema = z.object({
  name: z.string().min(2).max(160),
  campaignType: z.enum(['search', 'shopping', 'pmax', 'display_remarketing']).default('search'),
  status: z.enum(['draft', 'active', 'paused', 'ended']).default('draft'),
  objective: z.enum(['sales', 'traffic', 'roas']).default('sales'),
  dailyBudgetEur: z.number().min(1).max(100000).default(20),
  targetOrdersPerMonth: z.number().int().min(1).max(100000).default(30),
  targetAvgBasketEur: z.number().min(1).max(100000).default(65),
  targetRoas: z.number().min(0.5).max(50).default(3.5),
  productIds: z.array(z.number().int().positive()).default([]),
  keywords: z.array(z.string().max(120)).max(200).default([]),
  negativeKeywords: z.array(z.string().max(120)).max(200).default([]),
  impressions: z.number().int().min(0).default(0),
  clicks: z.number().int().min(0).default(0),
  costEur: z.number().min(0).default(0),
  conversions: z.number().int().min(0).default(0),
  revenueEur: z.number().min(0).default(0),
  googleCampaignId: z.string().max(80).default(''),
  aiRecommendation: z.string().max(2000).default(''),
  notes: z.string().max(2000).default(''),
});

const paymentSchema = z.object({
  label: z.string().min(2).max(160),
  amountEur: z.number().min(0).max(500000),
  dueDate: z.string().max(30).default(''),
  paidAt: z.string().max(30).default(''),
  status: z.enum(['pending', 'paid', 'scheduled', 'overdue']).default('pending'),
  paymentMethod: z.string().max(80).default('CB Entreprise'),
  googleInvoiceRef: z.string().max(80).default(''),
  billingThresholdEur: z.number().min(0).max(100000).default(500),
  notes: z.string().max(1000).default(''),
});

const coachSchema = z.object({
  targetOrdersPerMonth: z.number().min(1).max(100000),
  avgBasketEur: z.number().min(5).max(50000),
  dailyBudgetEur: z.number().min(1).max(50000),
  avgMarginPct: z.number().min(5).max(95).default(38),
  campaignType: z.enum(['search', 'shopping', 'pmax', 'mixte']).default('mixte'),
  country: z.string().max(40).default('France'),
  sectorNotes: z.string().max(800).default(''),
  objective: z
    .enum(['ventes_volume', 'rentabilite_roas', 'notoriete_trafic', 'lancement_produits', 'remarketing_paniers'])
    .default('rentabilite_roas'),
  experienceLevel: z.enum(['debutant', 'intermediaire', 'avance']).default('debutant'),
  shippingCostEur: z.number().min(0).max(200).default(4.9),
  paymentFeePct: z.number().min(0).max(15).default(1.8),
  returnRatePct: z.number().min(0).max(40).default(4),
  vatRatePct: z.number().min(0).max(30).default(20),
  conversionRatePct: z.number().min(0.3).max(15).default(1.8),
  customCpcEur: z.number().min(0.05).max(15).default(0.48),
  repeatRate: z.number().min(1).max(5).default(1.25),
  competitionLevel: z.enum(['faible', 'moyenne', 'forte']).default('moyenne'),
  categoryId: z.number().int().positive().nullable().optional(),
  deviceFocus: z.enum(['tous', 'mobile_first', 'desktop_first']).default('tous'),
});

const coachAskSchema = z.object({
  question: z.string().min(3).max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(2000),
      })
    )
    .max(12)
    .optional(),
  goalContext: z.record(z.string(), z.any()).optional(),
});

async function ensureCenterStateRow() {
  const existing = await db.select().from(googleCenterState).limit(1);
  if (existing.length > 0) return existing[0];
  const [company] = await db.select().from(companySettings).limit(1);
  const [created] = await db
    .insert(googleCenterState)
    .values({
      googleAdsCustomerId: '',
      merchantCenterId: '',
      searchConsoleProperty: company?.website || 'https://votre-boutique.fr',
      googleTagId: '',
      searchConsoleVerificationToken: '',
      consentModeV2Enabled: true,
      monthlyBudgetCapEur: 900,
      completedSteps: [],
      excludedShoppingProductIds: [],
      lastNewsDigest: {},
      noviceGoalSettings: {
        targetOrdersPerMonth: 45,
        avgBasketEur: 69,
        dailyBudgetEur: 25,
        avgMarginPct: 40,
        campaignType: 'mixte',
        country: 'France',
      },
    })
    .returning();
  return created;
}

export function createGoogleCenterAdminRouter(
  enforcePermission: EnforcePermFn,
  logEmployeeAction: LogActionFn
) {
  const router = Router();

  // =========================================================================
  // 1. ÉTAT GLOBAL + AUDIT PRODUITS SHOPPING + SITEMAP + MÉTRIQUES
  // =========================================================================
  router.get('/google-center/state', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const state = await ensureCenterStateRow();
      const [campaigns, payments, prodRows, imgRows, catRows, cmsRows, compRows] = await Promise.all([
        db.select().from(googleAdsCampaigns).orderBy(desc(googleAdsCampaigns.createdAt)),
        db.select().from(googleAdsPayments).orderBy(desc(googleAdsPayments.createdAt)),
        db.select().from(products),
        db.select().from(productImages),
        db.select().from(categories),
        db.select().from(cmsPages),
        db.select().from(companySettings).limit(1),
      ]);

      const excludedSet = new Set(state.excludedShoppingProductIds || []);
      const imgByProduct = new Map<number, string>();
      for (const img of imgRows) {
        if (!imgByProduct.has(img.productId) || img.isCover) {
          imgByProduct.set(img.productId, img.url);
        }
      }
      const catMap = new Map(catRows.map((c) => [c.id, c.name]));

      // Audit complet de chaque produit selon les standards Google Ads & Google Merchant Center
      const productAudit = prodRows.map((p) => {
        const textCheck = normalizeText(`${p.name} ${p.shortDescription || ''} ${p.description || ''}`);
        const forbiddenHit = GOOGLE_FORBIDDEN_KEYWORDS.find((kw) => textCheck.includes(kw));
        const restrictedHit = GOOGLE_RESTRICTED_KEYWORDS.find((kw) => textCheck.includes(kw));

        const issues: string[] = [];
        const warnings: string[] = [];
        const coverUrl = imgByProduct.get(p.id) || '';
        const stockTotal = (p.internalStock || 0) + (p.virtualStock || 0);
        const marginEur = Number(p.marginAmount || 0);
        const marginPct = Number(p.marginPercent || 0);

        if (forbiddenHit) {
          issues.push(`Risque d’interdiction Google Ads / Shopping (terme sensible : « ${forbiddenHit} »).`);
        }
        if (restrictedHit) {
          warnings.push(`Catégorie soumise à restriction Google (« ${restrictedHit} ») : vérifier les règles avant diffusion.`);
        }
        if (!p.isActive || p.isDraft) {
          issues.push('Produit inactif ou en brouillon (non publiable sur Google).');
        }
        if (stockTotal <= 0) {
          issues.push('Stock à 0 : ne jamais dépenser de budget Google Ads sur un article épuisé.');
        }
        if (!coverUrl) {
          issues.push('Aucune image produit : refus automatique Google Merchant Center.');
        }
        if (!p.ean13 || p.ean13.trim().length < 8) {
          warnings.push('Code EAN-13 / GTIN manquant (fortement recommandé par Google Shopping).');
        }
        if (p.name.trim().length < 25) {
          warnings.push('Titre trop court (< 25 car.) : enrichissez-le (Marque + Modèle + Attribut) pour mieux ressortir.');
        }
        if (p.name.trim().length > 150) {
          warnings.push('Titre > 150 caractères : Google Shopping tronquera la fin.');
        }
        if (marginEur < 12 || marginPct < 22) {
          warnings.push(
            `Marge unitaire serrée (${marginEur.toFixed(2)} € HT / ${marginPct.toFixed(1)}%) : risque de non-rentabilité si le CPC dépasse 0,45 €.`
          );
        }

        // Break-even CPA (en € HT) & Max CPC conseillé pour 2% de conversion
        const breakEvenCpaEur = Math.max(0, Math.round(marginEur * 100) / 100);
        const recommendedMaxCpcEur = Math.max(0.05, Math.round(breakEvenCpaEur * 0.02 * 0.65 * 100) / 100);

        let verdict: 'recommended' | 'optimize' | 'low_margin' | 'forbidden_risk' = 'recommended';
        if (forbiddenHit) {
          verdict = 'forbidden_risk';
        } else if (issues.length > 0) {
          verdict = 'optimize';
        } else if (marginEur < 12 || marginPct < 22) {
          verdict = 'low_margin';
        } else if (warnings.length >= 2) {
          verdict = 'optimize';
        }

        const score = Math.max(
          0,
          Math.min(
            100,
            100 -
              (forbiddenHit ? 75 : 0) -
              issues.length * 22 -
              warnings.length * 10
          )
        );

        return {
          id: p.id,
          sku: p.sku,
          ean13: p.ean13 || '',
          name: p.name,
          categoryName: p.categoryId ? catMap.get(p.categoryId) || 'Sans catégorie' : 'Sans catégorie',
          salePriceTtc: p.salePriceTtc,
          marginAmount: marginEur,
          marginPercent: marginPct,
          stockTotal,
          coverUrl,
          isActive: p.isActive && !p.isDraft,
          excludedFromShopping: excludedSet.has(p.id),
          verdict,
          score,
          breakEvenCpaEur,
          recommendedMaxCpcEur,
          issues,
          warnings,
        };
      });

      // Sitemap XML temps réel & Robots.txt
      // Sitemap XML & robots.txt unifiés sur le moteur natif (0 fournisseur exposé à Google)
      const nativeSitemap = await buildNativeSitemapBundle(req, {
        overrideBaseUrl: state.searchConsoleProperty || undefined,
      });

      // Synthèse globale KPI campagnes & paiements
      const totalSpendEur = campaigns.reduce((s, c) => s + Number(c.costEur || 0), 0);
      const totalRevenueEur = campaigns.reduce((s, c) => s + Number(c.revenueEur || 0), 0);
      const totalClicks = campaigns.reduce((s, c) => s + Number(c.clicks || 0), 0);
      const totalImpressions = campaigns.reduce((s, c) => s + Number(c.impressions || 0), 0);
      const totalConversions = campaigns.reduce((s, c) => s + Number(c.conversions || 0), 0);
      const activeDailyBudgetEur = campaigns
        .filter((c) => c.status === 'active')
        .reduce((s, c) => s + Number(c.dailyBudgetEur || 0), 0);
      const totalPaidEur = payments
        .filter((p) => p.status === 'paid')
        .reduce((s, p) => s + Number(p.amountEur || 0), 0);
      const totalDueEur = payments
        .filter((p) => p.status === 'pending' || p.status === 'overdue' || p.status === 'scheduled')
        .reduce((s, p) => s + Number(p.amountEur || 0), 0);

      res.json({
        state,
        campaigns,
        payments,
        productAudit,
        sitemapPreview: {
          baseDomain: nativeSitemap.baseUrl,
          sitemapUrl: nativeSitemap.sitemapUrl,
          robotsUrl: nativeSitemap.robotsUrl,
          totalUrls: nativeSitemap.counts.totalUrls,
          productsCount: nativeSitemap.counts.products,
          categoriesCount: nativeSitemap.counts.categories,
          brandsCount: nativeSitemap.counts.brands,
          facetPagesCount: nativeSitemap.counts.facetPages,
          cmsCount: nativeSitemap.counts.cms,
          imagesCount: nativeSitemap.counts.images,
          suppliersProtectedCount: nativeSitemap.privacy.suppliersProtectedCount,
          xml: nativeSitemap.xml,
          robotsTxt: nativeSitemap.robotsTxt,
        },
        metricsSummary: {
          totalSpendEur: Math.round(totalSpendEur * 100) / 100,
          totalRevenueEur: Math.round(totalRevenueEur * 100) / 100,
          totalClicks,
          totalImpressions,
          totalConversions,
          globalRoas: totalSpendEur > 0 ? Math.round((totalRevenueEur / totalSpendEur) * 100) / 100 : 0,
          avgCpcEur: totalClicks > 0 ? Math.round((totalSpendEur / totalClicks) * 100) / 100 : 0,
          avgCpaEur: totalConversions > 0 ? Math.round((totalSpendEur / totalConversions) * 100) / 100 : 0,
          activeDailyBudgetEur: Math.round(activeDailyBudgetEur * 100) / 100,
          estimatedMonthlyBudgetEur: Math.round(activeDailyBudgetEur * 30.4 * 100) / 100,
          totalPaidEur: Math.round(totalPaidEur * 100) / 100,
          totalDueEur: Math.round(totalDueEur * 100) / 100,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur chargement Centre Google ADS.' });
    }
  });

  // =========================================================================
  // 2. MISE À JOUR PARAMÈTRES / PROGRESSION GUIDE / EXCLUSIONS SHOPPING
  // =========================================================================
  router.put('/google-center/state', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const parsed = stateUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Paramètres Centre Google invalides.', details: parsed.error.flatten() });
      }
      const existing = await ensureCenterStateRow();
      const patch: Record<string, any> = { updatedAt: new Date() };
      for (const [k, v] of Object.entries(parsed.data)) {
        if (v !== undefined) patch[k] = v;
      }
      const [updated] = await db
        .update(googleCenterState)
        .set(patch)
        .where(eq(googleCenterState.id, existing.id))
        .returning();
      await logEmployeeAction(req, 'update', 'google_center', 'Configuration Centre Google ADS mise à jour.');
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Erreur sauvegarde Centre Google ADS.' });
    }
  });

  // =========================================================================
  // 3. CRUD CAMPAGNES GOOGLE ADS & SHOPPING
  // =========================================================================
  router.post('/google-center/campaigns', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const parsed = campaignSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Campagne Google Ads invalide.', details: parsed.error.flatten() });
      }
      const [created] = await db.insert(googleAdsCampaigns).values(parsed.data).returning();
      await logEmployeeAction(req, 'create', 'google_center', `Campagne Google Ads créée : « ${created.name} ».`);
      res.status(201).json(created);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/google-center/campaigns/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      const parsed = campaignSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Données campagne invalides.', details: parsed.error.flatten() });
      }
      const [updated] = await db
        .update(googleAdsCampaigns)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(googleAdsCampaigns.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Campagne introuvable.' });
      await logEmployeeAction(req, 'update', 'google_center', `Campagne Google Ads modifiée : « ${updated.name} ».`);
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/google-center/campaigns/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      await db.delete(googleAdsCampaigns).where(eq(googleAdsCampaigns.id, id));
      await logEmployeeAction(req, 'delete', 'google_center', `Campagne Google Ads #${id} supprimée.`);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 4. CRUD PAIEMENTS & FACTURATION GOOGLE ADS
  // =========================================================================
  router.post('/google-center/payments', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const parsed = paymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Échéance paiement Google Ads invalide.', details: parsed.error.flatten() });
      }
      const [created] = await db.insert(googleAdsPayments).values(parsed.data).returning();
      await logEmployeeAction(req, 'create', 'google_center', `Paiement Google Ads enregistré : ${created.label} (${created.amountEur} €).`);
      res.status(201).json(created);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/google-center/payments/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      const parsed = paymentSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Mise à jour paiement invalide.', details: parsed.error.flatten() });
      }
      const [updated] = await db
        .update(googleAdsPayments)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(googleAdsPayments.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Paiement introuvable.' });
      await logEmployeeAction(req, 'update', 'google_center', `Paiement Google Ads #${id} mis à jour (${updated.status}).`);
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/google-center/payments/:id', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID invalide.' });
      await db.delete(googleAdsPayments).where(eq(googleAdsPayments.id, id));
      await logEmployeeAction(req, 'delete', 'google_center', `Paiement Google Ads #${id} supprimé.`);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 5. COACH IA COMPLET GOOGLE ADS & SIMULATEUR 3 SCÉNARIOS (GEMINI SERVEUR)
  // =========================================================================
  router.post('/google-center/ai/coach', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const parsed = coachSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Paramètres de simulation invalides.', details: parsed.error.flatten() });
      }
      const g = parsed.data;

      // Calcul économique complet tenant compte de TVA, frais bancaires, port, retours et LTV
      const monthlyBudgetEur = Math.round(g.dailyBudgetEur * 30.4 * 100) / 100;
      const vatDiv = 1 + g.vatRatePct / 100;
      const avgBasketHt = g.avgBasketEur / vatDiv;
      const grossMarginBeforeFeesEur = avgBasketHt * (g.avgMarginPct / 100);
      const paymentFeeEur = g.avgBasketEur * (g.paymentFeePct / 100);
      const effectiveNetMarginPerOrderEur =
        Math.round(
          (grossMarginBeforeFeesEur - g.shippingCostEur - paymentFeeEur) * (1 - g.returnRatePct / 100) * 100
        ) / 100;
      const ltvMarginPerCustomerEur = Math.round(effectiveNetMarginPerOrderEur * g.repeatRate * 100) / 100;

      const compMult = g.competitionLevel === 'forte' ? 1.2 : g.competitionLevel === 'faible' ? 0.82 : 1.0;
      const estimatedCpcEur = Math.round(g.customCpcEur * compMult * 100) / 100;
      const cvrReal = g.conversionRatePct / 100;

      const buildScenario = (label: string, cpcFactor: number, cvrFactor: number) => {
        const cpc = Math.max(0.05, Math.round(estimatedCpcEur * cpcFactor * 100) / 100);
        const cvr = Math.max(0.002, Math.round(cvrReal * cvrFactor * 10000) / 10000);
        const clicks = Math.round(monthlyBudgetEur / cpc);
        const ordersCount = Math.max(0, Math.round(clicks * cvr));
        const revenueTtc = Math.round(ordersCount * g.avgBasketEur);
        const cpa = ordersCount > 0 ? Math.round((monthlyBudgetEur / ordersCount) * 100) / 100 : 0;
        const roas = monthlyBudgetEur > 0 ? Math.round((revenueTtc / monthlyBudgetEur) * 100) / 100 : 0;
        const netProfitMonth1 = Math.round(ordersCount * effectiveNetMarginPerOrderEur - monthlyBudgetEur);
        const netProfitLtv = Math.round(ordersCount * ltvMarginPerCustomerEur - monthlyBudgetEur);
        return {
          label,
          cpcEur: cpc,
          cvrPct: Math.round(cvr * 1000) / 10,
          clicks,
          orders: ordersCount,
          revenueTtcEur: revenueTtc,
          cpaEur: cpa,
          roas,
          netProfitMonth1Eur: netProfitMonth1,
          netProfitLtvEur: netProfitLtv,
        };
      };

      const scenarios = {
        pessimiste: buildScenario('Pessimiste (prudent)', 1.25, 0.7),
        realiste: buildScenario('Réaliste (médian)', 1.0, 1.0),
        optimiste: buildScenario('Optimiste (optimisé)', 0.85, 1.35),
      };

      const realisticOrdersPerMonth = scenarios.realiste.orders;
      const estimatedClicksPerMonth = scenarios.realiste.clicks;
      const targetRevenueEur = Math.round(g.targetOrdersPerMonth * g.avgBasketEur);
      const realisticRevenueEur = scenarios.realiste.revenueTtcEur;
      const maxProfitableCpaEur = Math.max(0, effectiveNetMarginPerOrderEur);
      const requiredCpaForGoalEur = Math.round((monthlyBudgetEur / g.targetOrdersPerMonth) * 100) / 100;
      const realisticCpaEur = scenarios.realiste.cpaEur;
      const estimatedNetProfitEur = scenarios.realiste.netProfitMonth1Eur;
      const recommendedDailyBudgetForGoalEur = Math.ceil(
        ((g.targetOrdersPerMonth / cvrReal) * estimatedCpcEur) / 30.4
      );
      const breakEvenRoas =
        effectiveNetMarginPerOrderEur > 0
          ? Math.round((g.avgBasketEur / effectiveNetMarginPerOrderEur) * 100) / 100
          : 9.99;

      const mathSummary = {
        monthlyBudgetEur,
        estimatedCpcEur,
        estimatedClicksPerMonth,
        realisticConversionRatePct: g.conversionRatePct,
        realisticOrdersPerMonth,
        targetRevenueEur,
        realisticRevenueEur,
        grossMarginPerOrderEur: effectiveNetMarginPerOrderEur,
        ltvMarginPerCustomerEur,
        maxProfitableCpaEur,
        requiredCpaForGoalEur,
        realisticCpaEur,
        estimatedNetProfitEur,
        estimatedNetProfitLtvEur: scenarios.realiste.netProfitLtvEur,
        recommendedDailyBudgetForGoalEur,
        breakEvenRoas,
        scenarios,
      };

      // Sauvegarder les derniers réglages dans la base
      const stateRow = await ensureCenterStateRow();
      await db
        .update(googleCenterState)
        .set({ noviceGoalSettings: g, updatedAt: new Date() })
        .where(eq(googleCenterState.id, stateRow.id));

      // Récupérer les produits réels (filtrés par catégorie si choisie)
      const allProds = await db.select().from(products);
      const scopedProds = g.categoryId
        ? allProds.filter((p) => p.categoryId === g.categoryId)
        : allProds;
      const prodRows = (scopedProds.length > 0 ? scopedProds : allProds).slice(0, 30);

      let catLabel = 'Tout le catalogue';
      if (g.categoryId) {
        const [catRow] = await db.select().from(categories).where(eq(categories.id, g.categoryId)).limit(1);
        if (catRow) catLabel = catRow.name;
      }

      const catalogBrief = prodRows.map((p) => ({
        id: p.id,
        name: p.name,
        priceTtc: p.salePriceTtc,
        marginEur: p.marginAmount,
        marginPct: p.marginPercent,
        stock: (p.internalStock || 0) + (p.virtualStock || 0),
        hasEan: Boolean(p.ean13),
        active: p.isActive && !p.isDraft,
      }));

      const ai = createGeminiServerClient();
      const prompt = `Tu es un consultant senior Google Ads, Google Shopping (Merchant Center Next) & CRO E-commerce francophone. Tu accompagnes un e-commerçant avec une précision chirurgicale, des chiffres réels et zéro promesse mensongère. Adapte ton niveau de pédagogie au profil indiqué (${g.experienceLevel}).

OBJECTIFS & PARAMÈTRES COMPLETS :
- Objectif stratégique principal : ${g.objective}
- Niveau d'expérience : ${g.experienceLevel}
- Commandes souhaitées / mois : ${g.targetOrdersPerMonth} (CA visé : ${targetRevenueEur} €)
- Panier moyen TTC : ${g.avgBasketEur} € | TVA : ${g.vatRatePct}% | Marge brute : ${g.avgMarginPct}%
- Coûts réels déduits : Port moyen ${g.shippingCostEur} € | Frais paiement ${g.paymentFeePct}% | Retours/SAV ${g.returnRatePct}%
- Marge nette réelle par commande (CPA Max absolu) : ${effectiveNetMarginPerOrderEur} € | Avec réachat LTV (x${g.repeatRate}) : ${ltvMarginPerCustomerEur} €
- Budget alloué : ${g.dailyBudgetEur} €/jour (${monthlyBudgetEur} €/mois)
- Type de campagne : ${g.campaignType} | Zone : ${g.country} | Appareils : ${g.deviceFocus} | Concurrence : ${g.competitionLevel}
- Périmètre catalogue : ${catLabel}
- Précisions secteur/niche : ${g.sectorNotes || 'E-commerce France / Europe'}

MATRICE MATHÉMATIQUE 3 SCÉNARIOS :
${JSON.stringify(mathSummary, null, 2)}

CATALOGUE RÉEL DE LA BOUTIQUE (extrait) :
${JSON.stringify(catalogBrief, null, 2)}

CONSIGNES STRICTES :
1. Calcule un scoreFaisabilite réaliste (0 à 100) et un verdict clair ("jouable" | "ambitieux" | "non_rentable").
2. Propose une répartition budgétaire précise par canal (budgetSplit) dont la somme fait 100% et correspond exactement à ${g.dailyBudgetEur} €/jour.
3. Construis un plan90Jours structuré en 4 phases (J1-J14 Apprentissage, J15-J30 Tri & Négatifs, Mois 2 Rentabilisation, Mois 3 Scaling) avec des actions concrètes et un KPI cible.
4. Définis la stratégie d'enchères (biddingStrategy : au lancement vs après 30 conversions/mois).
5. Définis 4 règles coupe-circuit (stopLossRules) chiffrées pour éviter de brûler du budget (ex: quand couper un produit ou mot-clé).
6. Propose le ciblage audiences (audienceTargeting : audiences chaudes remarketing, audiences froides intentionnistes, exclusions).
7. Rédige des annonces prêtes à copier (6 titres <= 30 car., 4 descriptions <= 90 car.) + des extensions d'annonces prêtes à copier (adExtensions : liens annexes, accroches, extraits structurés).
8. Donne 12 mots-clés d'achat précis + 12 mots-clés négatifs indispensables.
9. Donne une checklist CRO de la fiche produit avant d'envoyer le trafic (landingPageChecklist) et 4 angles différenciants face aux concurrents (competitorAngles).
10. Liste les meilleurs produits du catalogue à pousser en priorité (productsToPromote) et ceux à écarter (productsToAvoid), puis 5 prochaines actions avec URLs Google valides (nextActions).
Réponds strictement en JSON valide conforme au schéma.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scoreFaisabilite: { type: Type.NUMBER },
              verdict: { type: Type.STRING, description: 'jouable | ambitieux | non_rentable' },
              verdictTitle: { type: Type.STRING },
              honestAnalysis: { type: Type.STRING },
              budgetAdvice: { type: Type.STRING },
              recommendedCampaignStructure: { type: Type.STRING },
              budgetSplit: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    canal: { type: Type.STRING },
                    pourcentage: { type: Type.NUMBER },
                    budgetJourEur: { type: Type.NUMBER },
                    objectif: { type: Type.STRING },
                  },
                },
              },
              plan90Jours: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    phase: { type: Type.STRING },
                    periode: { type: Type.STRING },
                    objectif: { type: Type.STRING },
                    kpiCible: { type: Type.STRING },
                    actions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                },
              },
              biddingStrategy: {
                type: Type.OBJECT,
                properties: {
                  depart: { type: Type.STRING },
                  apres30Conversions: { type: Type.STRING },
                  conseilEnchere: { type: Type.STRING },
                },
              },
              stopLossRules: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    declencheur: { type: Type.STRING },
                    actionImmediate: { type: Type.STRING },
                    pourquoi: { type: Type.STRING },
                  },
                },
              },
              audienceTargeting: {
                type: Type.OBJECT,
                properties: {
                  audiencesChaudes: { type: Type.ARRAY, items: { type: Type.STRING } },
                  audiencesFroides: { type: Type.ARRAY, items: { type: Type.STRING } },
                  exclusions: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
              adExtensions: {
                type: Type.OBJECT,
                properties: {
                  liensAnnexes: { type: Type.ARRAY, items: { type: Type.STRING } },
                  accroches: { type: Type.ARRAY, items: { type: Type.STRING } },
                  extraitsStructures: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
              },
              landingPageChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
              competitorAngles: { type: Type.ARRAY, items: { type: Type.STRING } },
              keywordsPositive: { type: Type.ARRAY, items: { type: Type.STRING } },
              keywordsNegative: { type: Type.ARRAY, items: { type: Type.STRING } },
              adHeadlines: { type: Type.ARRAY, items: { type: Type.STRING } },
              adDescriptions: { type: Type.ARRAY, items: { type: Type.STRING } },
              productsToPromote: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                },
              },
              productsToAvoid: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                },
              },
              nextActions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    step: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    googleUrl: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      await recordAiUsage('google_ads_novice_coach', 'gemini-4-hydrogen', response, req.employee?.email || 'admin');

      const parsedAi = JSON.parse((response.text || '{}').trim());
      if (Array.isArray(parsedAi.nextActions)) {
        parsedAi.nextActions = parsedAi.nextActions.map((a: any) => ({
          step: String(a.step || ''),
          detail: String(a.detail || ''),
          googleUrl: sanitizeSafeUrl(a.googleUrl) || 'https://ads.google.com/',
        }));
      }

      await logEmployeeAction(
        req,
        'read',
        'google_center',
        `Plan complet Coach IA Google Ads (${g.targetOrdersPerMonth} cmd/mois, ${g.dailyBudgetEur} €/j → score ${parsedAi.scoreFaisabilite ?? '—'}/100).`
      );

      res.json({
        math: mathSummary,
        coaching: parsedAi,
      });
    } catch (err: any) {
      res.status(502).json({ error: err.message || 'Erreur lors de l’analyse Coach IA Google Ads.' });
    }
  });

  // =========================================================================
  // 5B. CHAT INTERACTIF QUESTIONS-RÉPONSES COACH IA GOOGLE ADS
  // =========================================================================
  router.post('/google-center/ai/ask', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const parsed = coachAskSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Question invalide (3 à 1200 caractères).' });
      }
      const { question, history, goalContext } = parsed.data;
      const [state, campaigns, prodRows] = await Promise.all([
        ensureCenterStateRow(),
        db.select().from(googleAdsCampaigns).orderBy(desc(googleAdsCampaigns.createdAt)).limit(10),
        db.select().from(products).limit(20),
      ]);

      const contextBlock = {
        googleAdsConfigured: Boolean(state.googleAdsCustomerId),
        merchantCenterConfigured: Boolean(state.merchantCenterId),
        consentModeV2: state.consentModeV2Enabled !== false,
        monthlyBudgetCapEur: state.monthlyBudgetCapEur,
        campaignsCount: campaigns.length,
        activeCampaigns: campaigns.map((c) => ({
          name: c.name,
          type: c.campaignType,
          status: c.status,
          dailyBudgetEur: c.dailyBudgetEur,
          clicks: c.clicks,
          costEur: c.costEur,
          conversions: c.conversions,
          revenueEur: c.revenueEur,
        })),
        catalogCountSample: prodRows.length,
        avgSalePriceTtc:
          prodRows.length > 0
            ? Math.round((prodRows.reduce((s, p) => s + Number(p.salePriceTtc || 0), 0) / prodRows.length) * 100) / 100
            : 0,
        goalContext: goalContext || state.noviceGoalSettings || {},
      };

      const historyText = (history || [])
        .map((m) => `${m.role === 'user' ? 'Commerçant' : 'Coach Google Ads'}: ${m.text}`)
        .join('\n');

      const ai = createGeminiServerClient();
      const prompt = `Tu es un coach expert Google Ads, Google Shopping (Merchant Center Next) & Google Search Console francophone, concret, pédagogique et orienté rentabilité e-commerce.

CONTEXTE RÉEL DE LA BOUTIQUE :
${JSON.stringify(contextBlock, null, 2)}

${historyText ? `HISTORIQUE RÉCENT :\n${historyText}\n` : ''}
QUESTION DU COMMERÇANT :
${question}

Réponds en français clair, structuré par étapes concrètes (avec chiffres, réglages exacts dans l'interface Google Ads / Merchant Center et pièges à éviter). Reste concis et directement applicable.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
      });

      await recordAiUsage('google_ads_coach_qa', 'gemini-4-hydrogen', response, req.employee?.email || 'admin');
      res.json({ answer: (response.text || '').trim() });
    } catch (err: any) {
      res.status(502).json({ error: err.message || 'Impossible de contacter le Coach IA Google Ads.' });
    }
  });

  // =========================================================================
  // 6. VEILLE LIVE MISES À JOUR & NOUVEAUTÉS GOOGLE (SEARCH GROUNDING)
  // =========================================================================
  router.post('/google-center/ai/updates', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const ai = createGeminiServerClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          'Donne un bulletin opérationnel en français des dernières mises à jour, règles officielles et nouveautés importantes de Google Ads, Google Shopping / Merchant Center Next, Consent Mode v2 en Europe, et Google Search Console pour un e-commerçant en France. Structure en 4 sections claires avec conseils d’actions concrètes (et alertes sur les produits ou pratiques qui font suspendre un compte Merchant Center).',
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      await recordAiUsage('google_ads_updates_watch', 'gemini-4-hydrogen', response, req.employee?.email || 'admin');

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = chunks
        .map((c: any) => ({
          title: String(c?.web?.title || 'Source officielle Google'),
          url: sanitizeSafeUrl(c?.web?.uri),
        }))
        .filter((s: { url: string }) => Boolean(s.url))
        .slice(0, 8);

      const digest = {
        checkedAt: new Date().toISOString(),
        summaryMarkdown: response.text || 'Aucune mise à jour récupérée.',
        sources,
      };

      const stateRow = await ensureCenterStateRow();
      await db
        .update(googleCenterState)
        .set({ lastNewsDigest: digest, updatedAt: new Date() })
        .where(eq(googleCenterState.id, stateRow.id));

      await logEmployeeAction(req, 'read', 'google_center', 'Veille live mises à jour Google Ads / Shopping / Search Console actualisée.');
      res.json(digest);
    } catch (err: any) {
      res.status(502).json({ error: err.message || 'Impossible de récupérer la veille Google.' });
    }
  });

  // =========================================================================
  // 7. EXPORT FLUX XML GOOGLE SHOPPING PROPRE (FILTRÉ ÉLIGIBLES)
  // =========================================================================
  router.get('/google-center/shopping-feed.xml', async (req: AuthRequest, res: Response) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const state = await ensureCenterStateRow();
      const excluded = new Set(state.excludedShoppingProductIds || []);
      const [prodRows, imgRows, compRows] = await Promise.all([
        db.select().from(products),
        db.select().from(productImages),
        db.select().from(companySettings).limit(1),
      ]);

      const baseDomain = (
        state.searchConsoleProperty ||
        compRows[0]?.website ||
        'https://votre-boutique.fr'
      ).replace(/\/+$/, '');
      const shopName = compRows[0]?.tradeName || compRows[0]?.companyName || 'Ma Boutique';

      const imgByProduct = new Map<number, string>();
      for (const img of imgRows) {
        if (!imgByProduct.has(img.productId) || img.isCover) imgByProduct.set(img.productId, img.url);
      }

      const eligible = prodRows.filter((p) => {
        if (!p.isActive || p.isDraft || excluded.has(p.id)) return false;
        const stockTotal = (p.internalStock || 0) + (p.virtualStock || 0);
        if (stockTotal <= 0) return false;
        const textCheck = normalizeText(`${p.name} ${p.shortDescription || ''}`);
        if (GOOGLE_FORBIDDEN_KEYWORDS.some((kw) => textCheck.includes(kw))) return false;
        return Boolean(imgByProduct.get(p.id));
      });

      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
        '  <channel>',
        `    <title>${escapeXml(shopName)} — Flux Google Shopping</title>`,
        `    <link>${escapeXml(baseDomain)}</link>`,
        `    <description>Flux produits certifié conforme Google Merchant Center</description>`,
        ...eligible.map((p) => {
          const imgUrl = imgByProduct.get(p.id) || '';
          const fullImg = imgUrl.startsWith('http') ? imgUrl : `${baseDomain}${imgUrl.startsWith('/') ? '' : '/'}${imgUrl}`;
          return [
            '    <item>',
            `      <g:id>${escapeXml(p.sku || String(p.id))}</g:id>`,
            `      <g:title>${escapeXml(p.name.slice(0, 150))}</g:title>`,
            `      <g:description>${escapeXml((p.shortDescription || p.description || p.name).slice(0, 4900))}</g:description>`,
            `      <g:link>${escapeXml(`${baseDomain}/produit/${encodeURIComponent(p.slug || String(p.id))}`)}</g:link>`,
            `      <g:image_link>${escapeXml(fullImg)}</g:image_link>`,
            '      <g:availability>in_stock</g:availability>',
            '      <g:condition>new</g:condition>',
            `      <g:price>${Number(p.salePriceTtc || 0).toFixed(2)} EUR</g:price>`,
            p.ean13 ? `      <g:gtin>${escapeXml(p.ean13)}</g:gtin>` : '      <g:identifier_exists>no</g:identifier_exists>',
            `      <g:mpn>${escapeXml(p.manufacturerCode || p.sku || String(p.id))}</g:mpn>`,
            '    </item>',
          ].join('\n');
        }),
        '  </channel>',
        '</rss>',
      ].join('\n');

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="google-shopping-feed.xml"');
      res.send(xml);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
