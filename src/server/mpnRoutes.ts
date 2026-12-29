import express from 'express';
import { z } from 'zod';
import {
  backfillMissingMpns,
  formatMpnFromPattern,
  generateNextMpnCode,
  getMpnCatalogStats,
  getMpnModuleRecord,
  resolveMpnSettings,
  saveMpnSettings,
} from './mpnService.ts';

const mpnSettingsSchema = z.object({
  showInProductForm: z.boolean().optional(),
  showInVariants: z.boolean().optional(),
  exportToMarketplaces: z.boolean().optional(),
  exportToGoogleShopping: z.boolean().optional(),
  fallbackToSkuIfEmpty: z.boolean().optional(),
  uppercaseNormalize: z.boolean().optional(),
  prefix: z.string().max(16).optional(),
  suffix: z.string().max(16).optional(),
  separator: z.string().max(3).optional(),
  pattern: z.string().min(1).max(80).optional(),
  seqNext: z.number().int().min(1).max(99999999).optional(),
  seqPadding: z.number().int().min(1).max(10).optional(),
  stripSpecialChars: z.boolean().optional(),
  maxLength: z.number().int().min(6).max(70).optional(),
  autoGenerateOnCreate: z.boolean().optional(),
  autoGenerateOnImport: z.boolean().optional(),
  autoGenerateOnBulk: z.boolean().optional(),
  autoGenerateForVariants: z.boolean().optional(),
  overwriteExisting: z.boolean().optional(),
});

export function createMpnAdminRouter(
  enforcePermission: (req: any, res: any, section: string, action: 'read' | 'write' | 'delete') => boolean,
  logEmployeeAction: (req: any, action: string, entity: string, details: string) => Promise<void>
) {
  const router = express.Router();

  router.get('/mpn/config', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'read')) return;
    try {
      const mod = await getMpnModuleRecord();
      const stats = await getMpnCatalogStats();
      const preview = formatMpnFromPattern(mod.settings, {
        brandName: 'CHANEL',
        categoryName: 'PARFUM',
        supplierCode: 'NOVA',
        sku: 'SKU-1234',
        seq: mod.settings.seqNext,
      });
      res.json({ isEnabled: mod.isEnabled, settings: mod.settings, stats, preview });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur chargement paramètres MPN.' });
    }
  });

  router.put('/mpn/config', async (req, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const parsed = mpnSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres MPN invalides.', details: parsed.error.flatten() });
    }
    try {
      const updated = await saveMpnSettings(parsed.data);
      const stats = await getMpnCatalogStats();
      await logEmployeeAction(
        req,
        'update',
        'manufacturer_code_mpn',
        `Règles MPN mises à jour (modèle : ${updated.settings.pattern}, compteur : ${updated.settings.seqNext})`
      );
      res.json({ ok: true, ...updated, stats });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur sauvegarde paramètres MPN.' });
    }
  });

  router.post('/mpn/generate', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    try {
      const body = req.body || {};
      const reserve = body.reserve !== false;
      const overrideSettings = body.settings ? resolveMpnSettings(body.settings) : undefined;
      const result = await generateNextMpnCode({
        brandId: body.brandId ? Number(body.brandId) : null,
        categoryId: body.categoryId ? Number(body.categoryId) : null,
        supplierId: body.supplierId ? Number(body.supplierId) : null,
        brandName: typeof body.brandName === 'string' ? body.brandName : undefined,
        categoryName: typeof body.categoryName === 'string' ? body.categoryName : undefined,
        supplierCode: typeof body.supplierCode === 'string' ? body.supplierCode : undefined,
        sku: typeof body.sku === 'string' ? body.sku : undefined,
        reserve,
        overrideSettings,
      });
      res.json({ ok: true, mpn: result.mpn, nextSeq: result.nextSeq });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur génération MPN.' });
    }
  });

  router.post('/mpn/backfill-missing', async (req, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const mode = req.body?.mode === 'replace_all' ? 'replace_all' : 'missing_only';
    const includeVariants = req.body?.includeVariants !== false;
    try {
      const result = await backfillMissingMpns({ mode, includeVariants });
      await logEmployeeAction(
        req,
        'bulk_update',
        'manufacturer_code_mpn',
        `Génération MPN en masse (${mode}) : ${result.updatedProducts} produit(s), ${result.updatedVariants} déclinaison(s).`
      );
      res.json({ ok: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur génération MPN en masse.' });
    }
  });

  return router;
}
