import express from 'express';
import { z } from 'zod';
import { eq, asc, desc, ilike, or, and, gte, lte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { executeGeminiGenerateContent } from './ai.ts';
import {
  attributeGroups,
  attributeValues,
  productFeatures,
  productFeatureValues,
  moduleMappings,
  companyDocSections,
  companyDocuments,
  pdfTemplates,
  accountingAccounts,
  accountingJournals,
  accountingDocuments,
  accountingEntries,
  accountingBankStatements,
  accountingBankLines,
  accountingExportLogs,
  products,
  categories,
  suppliers,
  orders,
  orderItems,
  customers,
  companySettings,
  modules,
  supplierRestockOrders,
  accountingLedgerItems,
  accountingExpenseReports,
  accountingFixedAssets,
} from '../db/schema.ts';
import { calculateFrenchMileageAllowance } from './totpUtils.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import {
  enforcePermission,
  hasPermission,
  logEmployeeAction,
  type AuthRequest,
} from '../middleware/auth.ts';

function enforceAccountingPermission(
  req: AuthRequest,
  res: express.Response,
  action: 'read' | 'write' | 'delete'
): boolean {
  if (hasPermission(req, 'accounting', action) || hasPermission(req, 'settings', action)) {
    return true;
  }
  const labels = { read: 'la consultation', write: 'la modification', delete: 'la suppression' };
  res.status(403).json({
    error: `Droits comptables insuffisants : votre rôle « ${req.employee?.roleName || 'Employé'} » n’autorise pas ${labels[action]} en comptabilité EBP.`,
  });
  return false;
}

async function getAccountingClosedUntil(): Promise<string> {
  const [comp] = await db.select({ ws: companySettings.workspaceModulesConfig }).from(companySettings).limit(1);
  const closed = (comp?.ws as Record<string, any> | undefined)?._accountingClosedUntil;
  return typeof closed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(closed) ? closed : '';
}

function parseId(raw: string | string[] | undefined): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function isSafeDocDataUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.length > 20_000_000) return false;
  // Strictly allow PDF or raster images only (block SVG, HTML, JS, etc.)
  return (
    /^data:application\/pdf(?:;filename=[^;,]+)?;base64,[A-Za-z0-9+/=]+$/.test(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  );
}

function isSafeRasterUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length <= 3_500_000) {
    return trimmed;
  }
  return '';
}

function sanitizeCsvCell(val: unknown, sep = ';'): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (safe.includes(sep) || safe.includes('"')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function getActorName(req: AuthRequest): string {
  return req.employee?.name || req.dbUser?.email || 'Administrateur';
}

function slugCode(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || `custom_${Date.now()}`
  );
}

function formatDateEbp(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatDateFec(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate.replace(/\D/g, '').slice(0, 8);
  return `${m[1]}${m[2]}${m[3]}`;
}

function formatAmountFr(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(2).replace('.', ',');
}

export function createAdvancedAdminRouter() {
  const router = express.Router();

  // =========================================================================
  // 1. COMBINAISONS & ATTRIBUTS (STYLE PRESTASHOP)
  // =========================================================================
  router.get('/attributes/groups', async (_req, res) => {
    try {
      const [groups, vals] = await Promise.all([
        db.select().from(attributeGroups).orderBy(asc(attributeGroups.sortOrder), asc(attributeGroups.id)),
        db.select().from(attributeValues).orderBy(asc(attributeValues.sortOrder), asc(attributeValues.id)),
      ]);
      res.json(groups.map((g) => ({ ...g, values: vals.filter((v) => v.groupId === g.id) })));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement des groupes d’attributs.' });
    }
  });

  const groupSchema = z.object({
    name: z.string().min(1).max(120),
    publicName: z.string().min(1).max(120),
    groupType: z.enum(['select', 'color', 'radio']).default('select'),
    isColorGroup: z.boolean().optional(),
    translations: z.record(z.string(), z.object({ name: z.string(), publicName: z.string() })).default({}),
    sortOrder: z.number().int().min(0).default(10),
    isActive: z.boolean().default(true),
  });

  router.post('/attributes/groups', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = groupSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Groupe d’attributs invalide.' });
    try {
      const [created] = await db.insert(attributeGroups).values({
        name: s.data.name.trim(),
        publicName: s.data.publicName.trim(),
        groupType: s.data.groupType,
        isColorGroup: s.data.isColorGroup ?? s.data.groupType === 'color',
        translations: s.data.translations,
        sortOrder: s.data.sortOrder,
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'attribute_group', `Groupe d’attributs créé : ${created.name}`);
      res.status(201).json({ ...created, values: [] });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création du groupe d’attributs.' });
    }
  });

  router.put('/attributes/groups/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = groupSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const patch: Record<string, unknown> = {};
      if (s.data.name !== undefined) patch.name = s.data.name.trim();
      if (s.data.publicName !== undefined) patch.publicName = s.data.publicName.trim();
      if (s.data.groupType !== undefined) {
        patch.groupType = s.data.groupType;
        patch.isColorGroup = s.data.isColorGroup ?? s.data.groupType === 'color';
      } else if (s.data.isColorGroup !== undefined) {
        patch.isColorGroup = s.data.isColorGroup;
      }
      if (s.data.translations !== undefined) patch.translations = s.data.translations;
      if (s.data.sortOrder !== undefined) patch.sortOrder = s.data.sortOrder;
      if (s.data.isActive !== undefined) patch.isActive = s.data.isActive;
      const [updated] = await db.update(attributeGroups).set(patch).where(eq(attributeGroups.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Groupe introuvable.' });
      await logEmployeeAction(req, 'update', 'attribute_group', `Groupe d’attributs modifié : ${updated.name}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification du groupe.' });
    }
  });

  router.delete('/attributes/groups/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(attributeGroups).where(eq(attributeGroups.id, id)).returning();
      if (!deleted) return res.status(404).json({ error: 'Groupe introuvable.' });
      await logEmployeeAction(req, 'delete', 'attribute_group', `Groupe d’attributs supprimé : ${deleted.name}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression du groupe.' });
    }
  });

  const valueSchema = z.object({
    groupId: z.number().int().positive(),
    name: z.string().min(1).max(120),
    colorHex: z.string().max(16).default(''),
    textureUrl: z.string().default(''),
    translations: z.record(z.string(), z.string()).default({}),
    sortOrder: z.number().int().min(0).default(10),
    isActive: z.boolean().default(true),
  });

  router.post('/attributes/values', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = valueSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Valeur d’attribut invalide.' });
    try {
      const colorHex = /^#[0-9A-Fa-f]{6}$/.test(s.data.colorHex.trim()) ? s.data.colorHex.trim().toUpperCase() : '';
      const [created] = await db.insert(attributeValues).values({
        groupId: s.data.groupId,
        name: s.data.name.trim(),
        colorHex,
        textureUrl: isSafeRasterUrl(s.data.textureUrl),
        translations: s.data.translations,
        sortOrder: s.data.sortOrder,
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'attribute_value', `Valeur d’attribut ajoutée : ${created.name}`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création valeur d’attribut.' });
    }
  });

  router.put('/attributes/values/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = valueSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const patch: Record<string, unknown> = {};
      if (s.data.groupId !== undefined) patch.groupId = s.data.groupId;
      if (s.data.name !== undefined) patch.name = s.data.name.trim();
      if (s.data.colorHex !== undefined) {
        patch.colorHex = /^#[0-9A-Fa-f]{6}$/.test(s.data.colorHex.trim()) ? s.data.colorHex.trim().toUpperCase() : '';
      }
      if (s.data.textureUrl !== undefined) patch.textureUrl = isSafeRasterUrl(s.data.textureUrl);
      if (s.data.translations !== undefined) patch.translations = s.data.translations;
      if (s.data.sortOrder !== undefined) patch.sortOrder = s.data.sortOrder;
      if (s.data.isActive !== undefined) patch.isActive = s.data.isActive;
      const [updated] = await db.update(attributeValues).set(patch).where(eq(attributeValues.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Valeur introuvable.' });
      await logEmployeeAction(req, 'update', 'attribute_value', `Valeur d’attribut modifiée : ${updated.name}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification valeur d’attribut.' });
    }
  });

  router.delete('/attributes/values/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(attributeValues).where(eq(attributeValues.id, id)).returning();
      if (!deleted) return res.status(404).json({ error: 'Valeur introuvable.' });
      await logEmployeeAction(req, 'delete', 'attribute_value', `Valeur d’attribut supprimée : ${deleted.name}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression valeur d’attribut.' });
    }
  });

  // =========================================================================
  // 1b. CARACTÉRISTIQUES PRODUITS (STYLE PRESTASHOP 8.1)
  // =========================================================================
  router.get('/features', async (_req, res) => {
    try {
      const [feats, vals] = await Promise.all([
        db.select().from(productFeatures).orderBy(asc(productFeatures.sortOrder), asc(productFeatures.id)),
        db.select().from(productFeatureValues).orderBy(asc(productFeatureValues.sortOrder), asc(productFeatureValues.id)),
      ]);
      res.json(feats.map((f) => ({ ...f, values: vals.filter((v) => v.featureId === f.id) })));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement des caractéristiques.' });
    }
  });

  const featureSchema = z.object({
    name: z.string().min(1).max(120),
    publicName: z.string().min(1).max(120),
    unit: z.string().max(32).default(''),
    showInProductSheet: z.boolean().default(true),
    showInFilters: z.boolean().default(true),
    translations: z.record(z.string(), z.object({ name: z.string(), publicName: z.string() })).default({}),
    sortOrder: z.number().int().min(0).default(10),
    isActive: z.boolean().default(true),
  });

  router.post('/features', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = featureSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Caractéristique invalide.' });
    try {
      const [created] = await db.insert(productFeatures).values({
        name: s.data.name.trim(),
        publicName: s.data.publicName.trim(),
        unit: s.data.unit.trim(),
        showInProductSheet: s.data.showInProductSheet,
        showInFilters: s.data.showInFilters,
        translations: s.data.translations,
        sortOrder: s.data.sortOrder,
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'product_feature', `Caractéristique créée : ${created.name}`);
      res.status(201).json({ ...created, values: [] });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création de la caractéristique.' });
    }
  });

  router.put('/features/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = featureSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const patch: Record<string, unknown> = {};
      if (s.data.name !== undefined) patch.name = s.data.name.trim();
      if (s.data.publicName !== undefined) patch.publicName = s.data.publicName.trim();
      if (s.data.unit !== undefined) patch.unit = s.data.unit.trim();
      if (s.data.showInProductSheet !== undefined) patch.showInProductSheet = s.data.showInProductSheet;
      if (s.data.showInFilters !== undefined) patch.showInFilters = s.data.showInFilters;
      if (s.data.translations !== undefined) patch.translations = s.data.translations;
      if (s.data.sortOrder !== undefined) patch.sortOrder = s.data.sortOrder;
      if (s.data.isActive !== undefined) patch.isActive = s.data.isActive;
      const [updated] = await db.update(productFeatures).set(patch).where(eq(productFeatures.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Caractéristique introuvable.' });
      await logEmployeeAction(req, 'update', 'product_feature', `Caractéristique modifiée : ${updated.name}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification de la caractéristique.' });
    }
  });

  router.delete('/features/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(productFeatures).where(eq(productFeatures.id, id)).returning();
      if (!deleted) return res.status(404).json({ error: 'Caractéristique introuvable.' });
      await logEmployeeAction(req, 'delete', 'product_feature', `Caractéristique supprimée : ${deleted.name}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression de la caractéristique.' });
    }
  });

  const featureValueSchema = z.object({
    featureId: z.number().int().positive(),
    value: z.string().min(1).max(200),
    translations: z.record(z.string(), z.string()).default({}),
    sortOrder: z.number().int().min(0).default(10),
    isActive: z.boolean().default(true),
  });

  router.post('/features/values', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const s = featureValueSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Valeur de caractéristique invalide.' });
    try {
      const [created] = await db.insert(productFeatureValues).values({
        featureId: s.data.featureId,
        value: s.data.value.trim(),
        translations: s.data.translations,
        sortOrder: s.data.sortOrder,
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'product_feature_value', `Valeur de caractéristique ajoutée : ${created.value}`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création valeur de caractéristique.' });
    }
  });

  router.put('/features/values/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = featureValueSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const patch: Record<string, unknown> = {};
      if (s.data.featureId !== undefined) patch.featureId = s.data.featureId;
      if (s.data.value !== undefined) patch.value = s.data.value.trim();
      if (s.data.translations !== undefined) patch.translations = s.data.translations;
      if (s.data.sortOrder !== undefined) patch.sortOrder = s.data.sortOrder;
      if (s.data.isActive !== undefined) patch.isActive = s.data.isActive;
      const [updated] = await db.update(productFeatureValues).set(patch).where(eq(productFeatureValues.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Valeur introuvable.' });
      await logEmployeeAction(req, 'update', 'product_feature_value', `Valeur de caractéristique modifiée : ${updated.value}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification valeur de caractéristique.' });
    }
  });

  router.delete('/features/values/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'catalog', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(productFeatureValues).where(eq(productFeatureValues.id, id)).returning();
      if (!deleted) return res.status(404).json({ error: 'Valeur introuvable.' });
      await logEmployeeAction(req, 'delete', 'product_feature_value', `Valeur de caractéristique supprimée : ${deleted.value}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression valeur de caractéristique.' });
    }
  });

  // =========================================================================
  // 2. MATCHING CENTRALISÉ DES MODULES
  // =========================================================================
  const mappingTypeEnum = z.enum([
    'category',
    'attribute',
    'brand',
    'carrier',
    'order_status',
    'tax',
    'warehouse',
    'price_rule',
    'accounting_account',
  ]);

  const mappingSchema = z.object({
    moduleCode: z.string().min(1).max(80),
    mappingType: mappingTypeEnum,
    localKey: z.string().min(1).max(120),
    localLabel: z.string().max(200).default(''),
    remoteKey: z.string().min(1).max(180),
    remoteLabel: z.string().max(200).default(''),
    extraConfig: z.record(z.string(), z.any()).default({}),
    isActive: z.boolean().default(true),
  });

  router.get('/module-mappings', async (req, res) => {
    try {
      const moduleCode = typeof req.query.moduleCode === 'string' ? req.query.moduleCode.trim() : '';
      const mappingType = typeof req.query.mappingType === 'string' ? req.query.mappingType.trim() : '';
      const conds = [];
      if (moduleCode) conds.push(eq(moduleMappings.moduleCode, moduleCode));
      if (mappingType) conds.push(eq(moduleMappings.mappingType, mappingType));
      const rows = conds.length
        ? await db.select().from(moduleMappings).where(and(...conds)).orderBy(asc(moduleMappings.id))
        : await db.select().from(moduleMappings).orderBy(asc(moduleMappings.moduleCode), asc(moduleMappings.id));
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement du matching des modules.' });
    }
  });

  router.post('/module-mappings', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const s = mappingSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Règle de matching invalide.' });
    try {
      const [created] = await db.insert(moduleMappings).values({
        moduleCode: s.data.moduleCode.trim(),
        mappingType: s.data.mappingType,
        localKey: s.data.localKey.trim(),
        localLabel: s.data.localLabel.trim() || s.data.localKey.trim(),
        remoteKey: s.data.remoteKey.trim(),
        remoteLabel: s.data.remoteLabel.trim() || s.data.remoteKey.trim(),
        extraConfig: s.data.extraConfig,
        isActive: s.data.isActive,
        updatedAt: new Date(),
      }).returning();
      await logEmployeeAction(req, 'create', 'module_mapping', `Matching ${created.moduleCode} (${created.mappingType}) : ${created.localLabel} -> ${created.remoteKey}`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création du matching.' });
    }
  });

  router.put('/module-mappings/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = mappingSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [updated] = await db.update(moduleMappings).set({
        ...s.data,
        updatedAt: new Date(),
      }).where(eq(moduleMappings.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Correspondance introuvable.' });
      await logEmployeeAction(req, 'update', 'module_mapping', `Matching #${id} modifié (${updated.moduleCode})`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour du matching.' });
    }
  });

  router.delete('/module-mappings/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'modules', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(moduleMappings).where(eq(moduleMappings.id, id)).returning();
      if (!deleted) return res.status(404).json({ error: 'Correspondance introuvable.' });
      await logEmployeeAction(req, 'delete', 'module_mapping', `Matching supprimé (${deleted.moduleCode} : ${deleted.localLabel})`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression du matching.' });
    }
  });

  // =========================================================================
  // 3. COFFRE-FORT DOCUMENTS INTERNES SOCIÉTÉ (KBIS, ASSURANCES, CONTRATS)
  // =========================================================================
  const docSectionSchema = z.object({
    name: z.string().min(1).max(120),
    description: z.string().max(300).default(''),
    docTypes: z.array(z.string().min(1).max(80)).default([]),
    sortOrder: z.number().int().min(0).default(10),
    isActive: z.boolean().default(true),
  });

  router.get('/company-docs/sections', async (_req, res) => {
    try {
      const rows = await db.select().from(companyDocSections).orderBy(asc(companyDocSections.sortOrder), asc(companyDocSections.id));
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement sections documentaires.' });
    }
  });

  router.post('/company-docs/sections', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = docSectionSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Section documentaire invalide.' });
    try {
      const [created] = await db.insert(companyDocSections).values({
        name: s.data.name.trim(),
        description: s.data.description.trim(),
        docTypes: s.data.docTypes.map((d) => d.trim()).filter(Boolean),
        sortOrder: s.data.sortOrder,
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'company_doc_section', `Section coffre-fort créée : ${created.name}`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création section.' });
    }
  });

  router.put('/company-docs/sections/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = docSectionSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [updated] = await db.update(companyDocSections).set(s.data).where(eq(companyDocSections.id, id)).returning();
      if (!updated) return res.status(404).json({ error: 'Section introuvable.' });
      await logEmployeeAction(req, 'update', 'company_doc_section', `Section coffre-fort modifiée : ${updated.name}`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification section.' });
    }
  });

  router.delete('/company-docs/sections/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(companyDocSections).where(eq(companyDocSections.id, id)).returning();
      if (!deleted) return res.status(404).json({ error: 'Section introuvable.' });
      await logEmployeeAction(req, 'delete', 'company_doc_section', `Section coffre-fort supprimée : ${deleted.name}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression section.' });
    }
  });

  router.post('/company-docs', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = z.object({
      sectionId: z.number().int().positive(),
      docType: z.string().min(1).max(100),
      title: z.string().min(1).max(180),
      fileName: z.string().min(1).max(180),
      mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']).default('application/pdf'),
      fileDataUrl: z.string().min(20),
      pageCount: z.number().int().min(1).max(200).default(1),
      fileSizeBytes: z.number().int().min(0).default(0),
      issueDate: z.string().max(20).default(''),
      expiryDate: z.string().max(20).default(''),
      notes: z.string().max(1000).default(''),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Document société invalide.' });
    if (!isSafeDocDataUrl(s.data.fileDataUrl)) {
      return res.status(400).json({ error: 'Format de fichier non autorisé (PDF, PNG, JPEG ou WebP uniquement, max 15 Mo).' });
    }
    try {
      const [created] = await db.insert(companyDocuments).values({
        ...s.data,
        title: s.data.title.trim(),
        docType: s.data.docType.trim(),
        fileName: s.data.fileName.trim().replace(/[\\/]/g, '_'),
        uploadedBy: getActorName(req),
      }).returning();
      await logEmployeeAction(req, 'create', 'company_document', `Document archivé : ${created.title} (${created.docType})`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur archivage du document.' });
    }
  });

  router.delete('/company-docs/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [deleted] = await db.delete(companyDocuments).where(eq(companyDocuments.id, id)).returning();
      if (!deleted) return res.status(404).json({ error: 'Document introuvable.' });
      await logEmployeeAction(req, 'delete', 'company_document', `Document supprimé : ${deleted.title}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression du document.' });
    }
  });

  // =========================================================================
  // 4. TYPES DE DOCUMENTS PDF PERSONNALISÉS (CRÉATION & SUPPRESSION)
  // =========================================================================
  router.post('/settings/pdf-templates', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = z.object({
      name: z.string().min(1).max(120),
      docType: z.string().max(60).optional(),
      prefix: z.string().min(1).max(20).default('DOC-'),
      nextNumber: z.number().int().min(1).default(1001),
      accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#1D4ED8'),
      headerText: z.string().default(''),
      legalMentions: z.string().default(''),
      footerText: z.string().default(''),
      emailSubject: z.string().default('Votre document {{doc_number}} — Commande {{order_ref}}'),
      emailBody: z.string().default('Bonjour {{customer_name}},\n\nVeuillez trouver ci-joint votre document {{doc_name}} ({{doc_number}}).\n\nCordialement,'),
      showLogo: z.boolean().default(true),
      showVatBreakdown: z.boolean().default(true),
      themeId: z.string().default('classic_blue'),
      isActive: z.boolean().default(true),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Modèle PDF invalide.' });
    try {
      const code = slugCode(s.data.docType || s.data.name);
      const [created] = await db.insert(pdfTemplates).values({
        type: code,
        name: s.data.name.trim(),
        prefix: s.data.prefix.trim().toUpperCase(),
        nextNumber: s.data.nextNumber,
        accentColor: s.data.accentColor,
        headerText: s.data.headerText,
        legalMentions: s.data.legalMentions,
        footerText: s.data.footerText,
        emailSubject: s.data.emailSubject,
        emailBody: s.data.emailBody,
        showLogo: s.data.showLogo,
        showVatBreakdown: s.data.showVatBreakdown,
        themeId: s.data.themeId,
        isSystem: false,
        isActive: s.data.isActive,
      }).returning();
      await logEmployeeAction(req, 'create', 'pdf_template', `Type de document PDF créé : ${created.name} (${created.type})`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Impossible de créer ce type de document (code déjà existant ?).' });
    }
  });

  router.delete('/settings/pdf-templates/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [existing] = await db.select().from(pdfTemplates).where(eq(pdfTemplates.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Modèle PDF introuvable.' });
      if (existing.isSystem) {
        return res.status(400).json({ error: 'Les documents PDF système (Facture, Bon de livraison, Avoir) ne peuvent pas être supprimés.' });
      }
      await db.delete(pdfTemplates).where(eq(pdfTemplates.id, id));
      await logEmployeeAction(req, 'delete', 'pdf_template', `Type de document PDF supprimé : ${existing.name}`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression modèle PDF.' });
    }
  });

  // =========================================================================
  // 5. RECHERCHE GLOBALE INDEXÉE & FILTRÉE PAR PERMISSIONS EMPLOYÉ
  // =========================================================================
  router.get('/search', async (req: AuthRequest, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limitRaw = Number(req.query.limit || 12);
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 12, 1), 50);
    if (rawQ.length < 2) {
      return res.json({ products: [], categories: [], suppliers: [], orders: [], customers: [], attributes: [] });
    }
    const pattern = `%${rawQ.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    const canCatalog = hasPermission(req, 'catalog', 'read');
    const canSuppliers = hasPermission(req, 'suppliers', 'read') || canCatalog;
    const canOrders = hasPermission(req, 'orders', 'read');
    const canCustomers = hasPermission(req, 'customers', 'read');

    try {
      const [prodRows, catRows, supRows, ordRows, custRows, attrRows] = await Promise.all([
        canCatalog
          ? db
              .select({
                id: products.id,
                sku: products.sku,
                supplierSku: products.supplierSku,
                ean13: products.ean13,
                salePriceTtc: products.salePriceTtc,
                depotLocation: products.depotLocation,
                translations: products.translations,
                isActive: products.isActive,
              })
              .from(products)
              .where(
                or(
                  ilike(products.sku, pattern),
                  ilike(products.supplierSku, pattern),
                  ilike(products.ean13, pattern),
                  ilike(products.supplierEan13, pattern),
                  ilike(products.manufacturerCode, pattern),
                  ilike(products.supplierMpn, pattern),
                  ilike(products.depotLocation, pattern),
                  sql`coalesce(${products.translations}->'fr'->>'name', '') ILIKE ${pattern}`
                )
              )
              .limit(limit)
          : Promise.resolve([]),
        canCatalog
          ? db
              .select({ id: categories.id, name: categories.name, slug: categories.slug, isActive: categories.isActive })
              .from(categories)
              .where(or(ilike(categories.name, pattern), ilike(categories.slug, pattern)))
              .limit(limit)
          : Promise.resolve([]),
        canSuppliers
          ? db
              .select({ id: suppliers.id, name: suppliers.name, code: suppliers.code, currency: suppliers.currency, isActive: suppliers.isActive })
              .from(suppliers)
              .where(or(ilike(suppliers.name, pattern), ilike(suppliers.code, pattern)))
              .limit(limit)
          : Promise.resolve([]),
        canOrders
          ? db
              .select({ id: orders.id, reference: orders.reference, totalTtc: orders.totalTtc, trackingNumber: orders.trackingNumber, createdAt: orders.createdAt })
              .from(orders)
              .where(or(ilike(orders.reference, pattern), ilike(orders.trackingNumber, pattern)))
              .limit(limit)
          : Promise.resolve([]),
        canCustomers
          ? db
              .select({ id: customers.id, firstName: customers.firstName, lastName: customers.lastName, email: customers.email, company: customers.company })
              .from(customers)
              .where(or(ilike(customers.email, pattern), ilike(customers.firstName, pattern), ilike(customers.lastName, pattern), ilike(customers.company, pattern)))
              .limit(limit)
          : Promise.resolve([]),
        canCatalog
          ? db
              .select({ id: attributeValues.id, groupId: attributeValues.groupId, name: attributeValues.name, colorHex: attributeValues.colorHex })
              .from(attributeValues)
              .where(ilike(attributeValues.name, pattern))
              .limit(limit)
          : Promise.resolve([]),
      ]);

      res.json({
        products: prodRows.map((p) => ({
          id: p.id,
          sku: p.sku,
          supplierSku: p.supplierSku,
          ean13: p.ean13,
          name: (p.translations as Record<string, { name?: string }>)?.fr?.name || p.sku,
          salePriceTtc: p.salePriceTtc,
          depotLocation: p.depotLocation,
          isActive: p.isActive,
        })),
        categories: catRows,
        suppliers: supRows,
        orders: ordRows,
        customers: custRows,
        attributes: attrRows,
      });
    } catch (e) {
      console.error('Search error:', e);
      res.status(500).json({ error: 'Erreur lors de la recherche.' });
    }
  });

  // =========================================================================
  // 6. MODULE COMPTABILITÉ EBP (/api/accounting/*)
  // =========================================================================
  router.get('/accounting/overview', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'read')) return;
    const rawPeriod = typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period.trim())
      ? req.query.period.trim()
      : '';
    const periodCondition = rawPeriod
      ? and(gte(accountingEntries.entryDate, `${rawPeriod}-01`), lte(accountingEntries.entryDate, `${rawPeriod}-31`))
      : undefined;

    try {
      const [
        ebpMod,
        accounts,
        journals,
        docs,
        entries,
        statements,
        bankLines,
        exportLogs,
        ebpMappings,
        closedUntil,
        aggRows,
        balanceAggRows,
        vatAggRows,
        unsyncedOrdersRows,
        unsyncedRestockRows,
      ] = await Promise.all([
        db.select().from(modules).where(eq(modules.code, 'ebp_accounting')).limit(1),
        db.select().from(accountingAccounts).orderBy(asc(accountingAccounts.accountNumber)),
        db.select().from(accountingJournals).orderBy(asc(accountingJournals.code)),
        db.select().from(accountingDocuments).orderBy(desc(accountingDocuments.createdAt)).limit(300),
        periodCondition
          ? db.select().from(accountingEntries).where(periodCondition).orderBy(desc(accountingEntries.entryDate), desc(accountingEntries.id)).limit(1000)
          : db.select().from(accountingEntries).orderBy(desc(accountingEntries.entryDate), desc(accountingEntries.id)).limit(1000),
        db.select().from(accountingBankStatements).orderBy(desc(accountingBankStatements.createdAt)).limit(100),
        db.select().from(accountingBankLines).orderBy(desc(accountingBankLines.txDate), asc(accountingBankLines.id)).limit(1500),
        db.select().from(accountingExportLogs).orderBy(desc(accountingExportLogs.createdAt)).limit(150),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, 'ebp_accounting')).orderBy(asc(moduleMappings.id)),
        getAccountingClosedUntil(),
        // Agrégats SQL complets (sans limite à 1000 écritures)
        db
          .select({
            entryCount: sql<number>`count(*)::int`,
            pointedCount: sql<number>`coalesce(sum(case when ${accountingEntries.isPointed} then 1 else 0 end), 0)::int`,
            totalDebit: sql<number>`coalesce(sum(${accountingEntries.debit}), 0)::double precision`,
            totalCredit: sql<number>`coalesce(sum(${accountingEntries.credit}), 0)::double precision`,
            totalSalesHt: sql<number>`coalesce(sum(case when ${accountingEntries.accountNumber} like '70%' then (${accountingEntries.credit} - ${accountingEntries.debit}) else 0 end), 0)::double precision`,
            totalPurchasesHt: sql<number>`coalesce(sum(case when (${accountingEntries.accountNumber} like '60%' or ${accountingEntries.accountNumber} like '61%' or ${accountingEntries.accountNumber} like '62%') then (${accountingEntries.debit} - ${accountingEntries.credit}) else 0 end), 0)::double precision`,
            vatCollected: sql<number>`coalesce(sum(case when ${accountingEntries.accountNumber} like '4457%' then (${accountingEntries.credit} - ${accountingEntries.debit}) else 0 end), 0)::double precision`,
            vatDeductible: sql<number>`coalesce(sum(case when ${accountingEntries.accountNumber} like '4456%' then (${accountingEntries.debit} - ${accountingEntries.credit}) else 0 end), 0)::double precision`,
          })
          .from(accountingEntries)
          .where(periodCondition),
        db
          .select({
            accountNumber: accountingEntries.accountNumber,
            accountLabel: sql<string>`max(${accountingEntries.accountLabel})`,
            debit: sql<number>`coalesce(sum(${accountingEntries.debit}), 0)::double precision`,
            credit: sql<number>`coalesce(sum(${accountingEntries.credit}), 0)::double precision`,
          })
          .from(accountingEntries)
          .where(periodCondition)
          .groupBy(accountingEntries.accountNumber)
          .orderBy(asc(accountingEntries.accountNumber)),
        db
          .select({
            rate: sql<number>`round(coalesce(${accountingEntries.vatRate}, 0)::numeric, 2)::double precision`,
            baseHt: sql<number>`coalesce(sum(case when ${accountingEntries.accountNumber} like '70%' then (${accountingEntries.credit} - ${accountingEntries.debit}) else 0 end), 0)::double precision`,
            vatCollected: sql<number>`coalesce(sum(case when ${accountingEntries.accountNumber} like '4457%' then (${accountingEntries.credit} - ${accountingEntries.debit}) else 0 end), 0)::double precision`,
            vatDeductible: sql<number>`coalesce(sum(case when ${accountingEntries.accountNumber} like '4456%' then (${accountingEntries.debit} - ${accountingEntries.credit}) else 0 end), 0)::double precision`,
          })
          .from(accountingEntries)
          .where(
            and(
              periodCondition,
              or(
                sql`${accountingEntries.accountNumber} like '70%'`,
                sql`${accountingEntries.accountNumber} like '4457%'`,
                sql`${accountingEntries.accountNumber} like '4456%'`
              )
            )
          )
          .groupBy(sql`round(coalesce(${accountingEntries.vatRate}, 0)::numeric, 2)`),
        db
          .select({ cnt: sql<number>`count(*)::int` })
          .from(orders)
          .where(sql`${orders.totalTtc} > 0 and ${orders.id} not in (select distinct ${accountingEntries.orderId} from ${accountingEntries} where ${accountingEntries.orderId} is not null)`)
          .catch(() => [{ cnt: 0 }]),
        db
          .select({ cnt: sql<number>`count(*)::int` })
          .from(supplierRestockOrders)
          .where(sql`${supplierRestockOrders.status} not in ('brouillon', 'annulee') and ${supplierRestockOrders.totalTtc} > 0 and ('REST-' || ${supplierRestockOrders.orderNumber}) not in (select distinct ${accountingEntries.pieceRef} from ${accountingEntries} where ${accountingEntries.journalCode} = 'AC')`)
          .catch(() => [{ cnt: 0 }]),
      ]);

      const agg = aggRows[0] || {
        entryCount: 0,
        pointedCount: 0,
        totalDebit: 0,
        totalCredit: 0,
        totalSalesHt: 0,
        totalPurchasesHt: 0,
        vatCollected: 0,
        vatDeductible: 0,
      };
      const totalDebit = Math.round(Number(agg.totalDebit || 0) * 100) / 100;
      const totalCredit = Math.round(Number(agg.totalCredit || 0) * 100) / 100;
      const totalSalesHt = Math.round(Number(agg.totalSalesHt || 0) * 100) / 100;
      const totalPurchasesHt = Math.round(Number(agg.totalPurchasesHt || 0) * 100) / 100;
      const vatCollected = Math.round(Number(agg.vatCollected || 0) * 100) / 100;
      const vatDeductible = Math.round(Number(agg.vatDeductible || 0) * 100) / 100;

      const enrichedStatements = statements.map((st) => ({
        ...st,
        lines: bankLines.filter((l) => l.statementId === st.id),
      }));

      res.json({
        moduleEnabled: Boolean(ebpMod[0]?.isEnabled),
        accounts,
        journals,
        documents: docs,
        entries,
        bankStatements: enrichedStatements,
        exportLogs,
        mappings: ebpMappings,
        closedUntil,
        balanceRows: balanceAggRows.map((b) => {
          const d = Math.round(Number(b.debit || 0) * 100) / 100;
          const c = Math.round(Number(b.credit || 0) * 100) / 100;
          return {
            accountNumber: b.accountNumber,
            accountLabel: b.accountLabel || b.accountNumber,
            debit: d,
            credit: c,
            solde: Math.round((d - c) * 100) / 100,
          };
        }),
        summary: {
          totalSalesHt,
          totalPurchasesHt,
          vatCollected,
          vatDeductible,
          vatNetDue: Math.round((vatCollected - vatDeductible) * 100) / 100,
          totalDebit,
          totalCredit,
          isBalanced: Math.abs(totalDebit - totalCredit) < 0.02,
          entryCount: Number(agg.entryCount || 0),
          pointedCount: Number(agg.pointedCount || 0),
          unpointedCount: Math.max(0, Number(agg.entryCount || 0) - Number(agg.pointedCount || 0)),
          docsPendingValidation: docs.filter((d) => d.status === 'a_valider').length,
          bankLinesUnpointed: bankLines.filter((l) => !l.isPointed).length,
          unsyncedOrdersCount: Number(unsyncedOrdersRows[0]?.cnt || 0),
          unsyncedRestockCount: Number(unsyncedRestockRows[0]?.cnt || 0),
          vatByRate: vatAggRows
            .map((r) => ({
              rate: Number(r.rate || 0),
              baseHt: Math.round(Number(r.baseHt || 0) * 100) / 100,
              vatCollected: Math.round(Number(r.vatCollected || 0) * 100) / 100,
              vatDeductible: Math.round(Number(r.vatDeductible || 0) * 100) / 100,
            }))
            .filter((r) => r.baseHt !== 0 || r.vatCollected !== 0 || r.vatDeductible !== 0)
            .sort((a, b) => b.rate - a.rate),
        },
      });
    } catch (e) {
      console.error('Accounting overview error:', e);
      res.status(500).json({ error: 'Erreur chargement du module Comptabilité EBP.' });
    }
  });

  // Verrouillage / clôture mensuelle ou annuelle des périodes comptables
  router.put('/accounting/period-lock', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z.object({
      closedUntil: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Date de clôture invalide (format AAAA-MM-JJ requis).' });
    try {
      const currentClosed = await getAccountingClosedUntil();
      if (currentClosed && (!s.data.closedUntil || s.data.closedUntil < currentClosed) && !req.employee?.isSuperAdmin) {
        return res.status(403).json({
          error: 'Seul un Super Administrateur peut déverrouiller ou reculer une période déjà clôturée.',
        });
      }
      const [comp] = await db.select().from(companySettings).limit(1);
      if (!comp) return res.status(404).json({ error: 'Paramètres société introuvables.' });
      const wsCfg = ((comp.workspaceModulesConfig || {}) as Record<string, any>);
      await db
        .update(companySettings)
        .set({
          workspaceModulesConfig: {
            ...wsCfg,
            _accountingClosedUntil: s.data.closedUntil,
          },
          updatedAt: new Date(),
        })
        .where(eq(companySettings.id, comp.id));

      await logEmployeeAction(
        req,
        'period_lock',
        'accounting',
        s.data.closedUntil
          ? `Période comptable verrouillée jusqu'au ${formatDateFr(s.data.closedUntil)}`
          : 'Verrouillage de période comptable retiré par Super Admin'
      );
      res.json({ closedUntil: s.data.closedUntil });
    } catch (e) {
      console.error('Period lock error:', e);
      res.status(500).json({ error: 'Erreur mise à jour de la clôture comptable.' });
    }
  });

  // Accounts CRUD
  const accountSchema = z.object({
    accountNumber: z.string().min(3).max(20),
    label: z.string().min(1).max(160),
    accountClass: z.number().int().min(1).max(8).default(7),
    accountType: z.enum(['general', 'client', 'fournisseur', 'tva', 'banque', 'produit', 'charge']).default('general'),
    vatRate: z.number().min(0).max(100).nullable().optional(),
    ebpCode: z.string().max(30).default(''),
    isActive: z.boolean().default(true),
  });

  router.post('/accounting/accounts', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = accountSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Compte comptable invalide.' });
    try {
      const [row] = await db.insert(accountingAccounts).values({
        ...s.data,
        accountNumber: s.data.accountNumber.trim(),
        label: s.data.label.trim(),
        vatRate: s.data.vatRate ?? null,
        ebpCode: s.data.ebpCode.trim() || s.data.accountNumber.trim(),
      }).returning();
      await logEmployeeAction(req, 'create', 'accounting_account', `Compte PCG créé : ${row.accountNumber} ${row.label}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création compte (numéro déjà existant ?).' });
    }
  });

  router.put('/accounting/accounts/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = accountSchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [row] = await db.update(accountingAccounts).set(s.data).where(eq(accountingAccounts.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Compte introuvable.' });
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur mise à jour compte.' });
    }
  });

  router.delete('/accounting/accounts/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingAccounts).where(eq(accountingAccounts.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression compte.' });
    }
  });

  // Journals CRUD
  const journalSchema = z.object({
    code: z.string().min(1).max(10),
    name: z.string().min(1).max(120),
    journalType: z.enum(['ventes', 'achats', 'tresorerie', 'od', 'anouveaux']).default('ventes'),
    defaultCounterpartAccount: z.string().max(20).default(''),
    isActive: z.boolean().default(true),
  });

  router.post('/accounting/journals', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = journalSchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Journal invalide.' });
    try {
      const [row] = await db.insert(accountingJournals).values({
        ...s.data,
        code: s.data.code.trim().toUpperCase(),
        name: s.data.name.trim(),
      }).returning();
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création journal (code déjà existant ?).' });
    }
  });

  router.delete('/accounting/journals/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingJournals).where(eq(accountingJournals.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression journal.' });
    }
  });

  // Entries CRUD, Saisie de Pièce Multi-lignes Équilibrée & Pointage / Lettrage
  const entrySchema = z.object({
    entryNumber: z.string().max(40).default(''),
    journalCode: z.string().min(1).max(10).default('VE'),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    accountNumber: z.string().min(3).max(20),
    accountLabel: z.string().max(160).default(''),
    auxiliaryAccount: z.string().max(40).default(''),
    label: z.string().min(1).max(220),
    pieceRef: z.string().max(80).default(''),
    debit: z.number().min(0).default(0),
    credit: z.number().min(0).default(0),
    vatRate: z.number().min(0).max(100).default(0),
    currency: z.string().max(6).default('EUR'),
    status: z.enum(['brouillard', 'valide', 'exporte']).default('brouillard'),
    lettrageCode: z.string().max(12).default(''),
  });

  router.post('/accounting/entries', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = entrySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Écriture comptable invalide.' });
    try {
      const closedUntil = await getAccountingClosedUntil();
      if (closedUntil && s.data.entryDate <= closedUntil) {
        return res.status(409).json({
          error: `Impossible de saisir une écriture au ${formatDateFr(s.data.entryDate)} : la période est clôturée jusqu'au ${formatDateFr(closedUntil)}.`,
        });
      }
      const [row] = await db.insert(accountingEntries).values({
        ...s.data,
        entryNumber: s.data.entryNumber || `EC-${Date.now().toString().slice(-6)}`,
        journalCode: s.data.journalCode.toUpperCase(),
        createdBy: getActorName(req),
      }).returning();
      await logEmployeeAction(req, 'create', 'accounting_entry', `Écriture ${row.journalCode} ${row.accountNumber} : ${row.label}`);
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création écriture.' });
    }
  });

  // Saisie d'une pièce complète multi-lignes avec contrôle strict Débit == Crédit
  router.post('/accounting/entries/piece', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z.object({
      journalCode: z.string().min(1).max(10).default('OD'),
      entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      pieceRef: z.string().max(80).default(''),
      lines: z.array(
        z.object({
          accountNumber: z.string().min(3).max(20),
          accountLabel: z.string().max(160).default(''),
          auxiliaryAccount: z.string().max(40).default(''),
          label: z.string().min(1).max(220),
          debit: z.number().min(0).default(0),
          credit: z.number().min(0).default(0),
          vatRate: z.number().min(0).max(100).default(0),
        })
      ).min(2).max(50),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Pièce comptable invalide (minimum 2 lignes).' });

    const totalDebit = Math.round(s.data.lines.reduce((acc, l) => acc + Number(l.debit || 0), 0) * 100) / 100;
    const totalCredit = Math.round(s.data.lines.reduce((acc, l) => acc + Number(l.credit || 0), 0) * 100) / 100;
    if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) >= 0.01) {
      return res.status(400).json({
        error: `Pièce déséquilibrée : Débit (${totalDebit.toFixed(2)} €) ≠ Crédit (${totalCredit.toFixed(2)} €).`,
      });
    }

    try {
      const closedUntil = await getAccountingClosedUntil();
      if (closedUntil && s.data.entryDate <= closedUntil) {
        return res.status(409).json({
          error: `Période clôturée jusqu'au ${formatDateFr(closedUntil)} — saisie impossible à cette date.`,
        });
      }
      const journalCode = s.data.journalCode.trim().toUpperCase();
      const entryNumber = `${journalCode}-${Date.now().toString().slice(-6)}`;
      const pieceRef = s.data.pieceRef.trim() || entryNumber;
      const actor = getActorName(req);

      const inserted = await db
        .insert(accountingEntries)
        .values(
          s.data.lines.map((l) => ({
            entryNumber,
            journalCode,
            entryDate: s.data.entryDate,
            accountNumber: l.accountNumber.trim(),
            accountLabel: l.accountLabel.trim(),
            auxiliaryAccount: l.auxiliaryAccount.trim(),
            label: l.label.trim(),
            pieceRef,
            debit: Math.round(Number(l.debit || 0) * 100) / 100,
            credit: Math.round(Number(l.credit || 0) * 100) / 100,
            vatRate: Number(l.vatRate || 0),
            currency: 'EUR',
            status: 'valide' as const,
            createdBy: actor,
          }))
        )
        .returning();

      await logEmployeeAction(
        req,
        'create_piece',
        'accounting_entry',
        `Pièce équilibrée ${entryNumber} (${inserted.length} lignes, ${totalDebit.toFixed(2)} €)`
      );
      res.status(201).json({ entryNumber, totalDebit, totalCredit, lines: inserted });
    } catch (e) {
      console.error('Create piece error:', e);
      res.status(500).json({ error: 'Erreur lors de la création de la pièce comptable.' });
    }
  });

  router.put('/accounting/entries/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = entrySchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [existing] = await db.select().from(accountingEntries).where(eq(accountingEntries.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Écriture introuvable.' });
      const closedUntil = await getAccountingClosedUntil();
      if (existing.status === 'exporte' || (closedUntil && existing.entryDate <= closedUntil)) {
        return res.status(409).json({
          error: 'Écriture verrouillée (déjà exportée en FEC/EBP ou période clôturée). Créez une écriture de contrepassation.',
        });
      }
      const [row] = await db.update(accountingEntries).set(s.data).where(eq(accountingEntries.id, id)).returning();
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification écriture.' });
    }
  });

  router.post('/accounting/entries/:id/point', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      isPointed: z.boolean(),
      lettrageCode: z.string().max(12).optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètre de pointage invalide.' });
    try {
      const [row] = await db.update(accountingEntries).set({
        isPointed: s.data.isPointed,
        pointedBy: s.data.isPointed ? getActorName(req) : '',
        pointedAt: s.data.isPointed ? new Date() : null,
        ...(s.data.lettrageCode !== undefined ? { lettrageCode: s.data.lettrageCode.trim().toUpperCase() } : {}),
      }).where(eq(accountingEntries.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Écriture introuvable.' });
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur pointage écriture.' });
    }
  });

  router.delete('/accounting/entries/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [existing] = await db.select().from(accountingEntries).where(eq(accountingEntries.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Écriture introuvable.' });
      const closedUntil = await getAccountingClosedUntil();
      if (existing.status === 'exporte' || (closedUntil && existing.entryDate <= closedUntil)) {
        return res.status(409).json({
          error: 'Suppression bloquée : cette écriture est déjà exportée ou appartient à une période clôturée.',
        });
      }
      await db.delete(accountingEntries).where(eq(accountingEntries.id, id));
      await logEmployeeAction(req, 'delete', 'accounting_entry', `Écriture supprimée : ${existing.journalCode} ${existing.accountNumber} (${existing.entryDate})`);
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression écriture.' });
    }
  });

  // Auto-generate balanced VE entries from Orders using real multi-rate orderItems VAT & EBP mappings
  router.post('/accounting/entries/sync-orders', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    try {
      const [allOrders, allOrderItems, existingEntries, ebpMappings, closedUntil] = await Promise.all([
        db.select().from(orders).orderBy(asc(orders.createdAt)),
        db.select().from(orderItems),
        db.select({ orderId: accountingEntries.orderId }).from(accountingEntries),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, 'ebp_accounting')),
        getAccountingClosedUntil(),
      ]);
      const alreadySynced = new Set(existingEntries.map((e) => e.orderId).filter(Boolean));
      const mapGet = (key: string, fallback: string) =>
        ebpMappings.find((m) => m.localKey === key && m.isActive)?.remoteKey || fallback;

      const itemsByOrderId = new Map<number, Array<typeof orderItems.$inferSelect>>();
      for (const it of allOrderItems) {
        const list = itemsByOrderId.get(it.orderId) || [];
        list.push(it);
        itemsByOrderId.set(it.orderId, list);
      }

      const clientAcc = mapGet('client_default', '411000');
      const shippingAcc = mapGet('shipping_revenue', '708500');

      const salesAccForRate = (rate: number) => {
        if (Math.abs(rate - 20) < 0.05) return mapGet('sale_vat_20', '707100');
        if (Math.abs(rate - 10) < 0.05) return mapGet('sale_vat_10', '707200');
        if (Math.abs(rate - 5.5) < 0.05) return mapGet('sale_vat_55', '707300');
        if (rate === 0) return mapGet('sale_vat_0', '707900');
        return mapGet('sale_vat_20', '707100');
      };
      const vatAccForRate = (rate: number) => {
        if (Math.abs(rate - 20) < 0.05) return mapGet('vat_collected_20', '445712');
        if (Math.abs(rate - 10) < 0.05) return mapGet('vat_collected_10', '445711');
        if (Math.abs(rate - 5.5) < 0.05) return mapGet('vat_collected_55', '445713');
        return '445710';
      };

      let createdOrders = 0;
      let createdLines = 0;
      let skippedClosed = 0;
      const actor = getActorName(req);

      for (const ord of allOrders) {
        if (alreadySynced.has(ord.id)) continue;
        const totalTtc = Math.round(Number(ord.totalTtc || 0) * 100) / 100;
        if (totalTtc <= 0) continue;
        const entryDate = (ord.createdAt ? new Date(ord.createdAt) : new Date()).toISOString().slice(0, 10);
        if (closedUntil && entryDate <= closedUntil) {
          skippedClosed += 1;
          continue;
        }
        const pieceNum = `VE-${ord.reference}`;
        const shippingHt = Math.round(Number(ord.shippingHt || 0) * 100) / 100;
        const ordItems = itemsByOrderId.get(ord.id) || [];

        const lines: Array<typeof accountingEntries.$inferInsert> = [
          {
            entryNumber: pieceNum,
            journalCode: 'VE',
            entryDate,
            accountNumber: clientAcc,
            accountLabel: 'Clients e-commerce',
            auxiliaryAccount: ord.customerId ? `CLI${String(ord.customerId).padStart(4, '0')}` : 'CLIDIV',
            label: `Vente commande ${ord.reference}`,
            pieceRef: ord.reference,
            debit: totalTtc,
            credit: 0,
            vatRate: 0,
            orderId: ord.id,
            status: 'valide',
            createdBy: actor,
          },
        ];

        const htByRate = new Map<number, number>();
        const vatByRateMap = new Map<number, number>();
        let itemsHtSum = 0;

        for (const it of ordItems) {
          const r = Number(it.taxRate ?? 20);
          const lineHt = Math.round(Number(it.unitPriceHt || 0) * Number(it.quantity || 1) * 100) / 100;
          const lineTtc = Math.round(Number(it.unitPriceTtc || 0) * Number(it.quantity || 1) * 100) / 100;
          const lineVat = Math.max(0, Math.round((lineTtc - lineHt) * 100) / 100);
          itemsHtSum += lineHt;
          htByRate.set(r, (htByRate.get(r) || 0) + lineHt);
          vatByRateMap.set(r, (vatByRateMap.get(r) || 0) + lineVat);
        }

        if (ordItems.length === 0 || itemsHtSum <= 0) {
          const goodsHt = Math.max(0, Math.round(Number(ord.subtotalHt || totalTtc / 1.2 - shippingHt) * 100) / 100);
          const vatAmt = Math.max(0, Math.round((totalTtc - goodsHt - shippingHt) * 100) / 100);
          const rate = goodsHt + shippingHt > 0 ? Math.round((vatAmt / (goodsHt + shippingHt)) * 1000) / 10 : 20;
          const normRate = Math.abs(rate - 20) < 1 ? 20 : Math.abs(rate - 10) < 1 ? 10 : Math.abs(rate - 5.5) < 0.8 ? 5.5 : rate === 0 ? 0 : 20;
          htByRate.set(normRate, goodsHt);
          vatByRateMap.set(normRate, vatAmt);
        } else {
          // Ajoute la TVA port et ajuste l'arrondi centime sur la tranche TVA principale pour équilibre strict D == C
          const sumGoodsHt = Math.round(Array.from(htByRate.values()).reduce((a, b) => a + b, 0) * 100) / 100;
          const sumItemsVat = Math.round(Array.from(vatByRateMap.values()).reduce((a, b) => a + b, 0) * 100) / 100;
          const remainingDelta = Math.round((totalTtc - sumGoodsHt - shippingHt - sumItemsVat) * 100) / 100;
          if (Math.abs(remainingDelta) >= 0.01) {
            const topRate = Array.from(htByRate.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 20;
            if (remainingDelta < -0.02) {
              // Remise / code promo appliqué sur la commande : ajustement proportionnel HT/TVA
              const ratio = sumGoodsHt + shippingHt > 0 ? (ord.subtotalHt || sumGoodsHt) / sumGoodsHt : 1;
              for (const [r, val] of htByRate.entries()) {
                htByRate.set(r, Math.round(val * ratio * 100) / 100);
              }
              const adjGoods = Math.round(Array.from(htByRate.values()).reduce((a, b) => a + b, 0) * 100) / 100;
              const expectedVat = Math.max(0, Math.round((totalTtc - adjGoods - shippingHt) * 100) / 100);
              vatByRateMap.clear();
              vatByRateMap.set(topRate, expectedVat);
            } else {
              vatByRateMap.set(topRate, Math.max(0, Math.round(((vatByRateMap.get(topRate) || 0) + remainingDelta) * 100) / 100));
            }
          }
        }

        for (const [rate, ht] of htByRate.entries()) {
          const roundedHt = Math.round(ht * 100) / 100;
          if (roundedHt <= 0) continue;
          lines.push({
            entryNumber: pieceNum,
            journalCode: 'VE',
            entryDate,
            accountNumber: salesAccForRate(rate),
            accountLabel: `Ventes marchandises ${rate}%`,
            auxiliaryAccount: '',
            label: `Produits HT (${rate}%) ${ord.reference}`,
            pieceRef: ord.reference,
            debit: 0,
            credit: roundedHt,
            vatRate: rate,
            orderId: ord.id,
            status: 'valide',
            createdBy: actor,
          });
        }

        if (shippingHt > 0) {
          lines.push({
            entryNumber: pieceNum,
            journalCode: 'VE',
            entryDate,
            accountNumber: shippingAcc,
            accountLabel: 'Ports et frais accessoires facturés',
            auxiliaryAccount: '',
            label: `Port HT ${ord.reference}`,
            pieceRef: ord.reference,
            debit: 0,
            credit: shippingHt,
            vatRate: 20,
            orderId: ord.id,
            status: 'valide',
            createdBy: actor,
          });
        }

        for (const [rate, vAmt] of vatByRateMap.entries()) {
          const roundedVat = Math.round(vAmt * 100) / 100;
          if (roundedVat <= 0) continue;
          lines.push({
            entryNumber: pieceNum,
            journalCode: 'VE',
            entryDate,
            accountNumber: vatAccForRate(rate),
            accountLabel: `TVA collectée ${rate}%`,
            auxiliaryAccount: '',
            label: `TVA ${rate}% ${ord.reference}`,
            pieceRef: ord.reference,
            debit: 0,
            credit: roundedVat,
            vatRate: rate,
            orderId: ord.id,
            status: 'valide',
            createdBy: actor,
          });
        }

        // Garantit un équilibre parfait au centime près sur la pièce VE
        const sumCred = Math.round(lines.reduce((s, l) => s + Number(l.credit || 0), 0) * 100) / 100;
        const diff = Math.round((totalTtc - sumCred) * 100) / 100;
        if (Math.abs(diff) >= 0.01 && lines.length > 1) {
          lines[1].credit = Math.max(0, Math.round((Number(lines[1].credit || 0) + diff) * 100) / 100);
        }

        await db.insert(accountingEntries).values(lines);
        createdOrders++;
        createdLines += lines.length;
      }

      await logEmployeeAction(
        req,
        'sync',
        'accounting_entries',
        `Synchronisation commandes (VE) : ${createdOrders} commande(s), ${createdLines} lignes${skippedClosed > 0 ? ` (${skippedClosed} ignorée(s) car période clôturée)` : ''}`
      );
      res.json({ createdOrders, createdLines, skippedClosed });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur synchronisation des commandes en comptabilité.' });
    }
  });

  // Auto-generate balanced AC entries from Supplier Restock Orders
  router.post('/accounting/entries/sync-purchases', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    try {
      const [restocks, existingAc, ebpMappings, closedUntil] = await Promise.all([
        db.select().from(supplierRestockOrders).orderBy(asc(supplierRestockOrders.createdAt)),
        db.select({ pieceRef: accountingEntries.pieceRef }).from(accountingEntries).where(eq(accountingEntries.journalCode, 'AC')),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, 'ebp_accounting')),
        getAccountingClosedUntil(),
      ]);

      const syncedRefs = new Set(existingAc.map((e) => e.pieceRef).filter(Boolean));
      const mapGet = (key: string, fallback: string) =>
        ebpMappings.find((m) => m.localKey === key && m.isActive)?.remoteKey || fallback;

      const supplierAcc = mapGet('supplier_default', '401000');
      const purchaseAcc = mapGet('purchase_goods', '607000');
      const freightAcc = mapGet('purchase_freight', '624100');
      const vatDedAcc = mapGet('vat_deductible', '445660');

      let createdRestocks = 0;
      let createdLines = 0;
      let skippedClosed = 0;
      const actor = getActorName(req);

      for (const ro of restocks) {
        if (ro.status === 'brouillon' || ro.status === 'annulee') continue;
        const pieceRef = `REST-${ro.orderNumber}`;
        if (syncedRefs.has(pieceRef)) continue;
        const totalTtc = Math.round(Number(ro.totalTtc || 0) * 100) / 100;
        if (totalTtc <= 0) continue;

        const baseDate = ro.orderedAt || ro.receivedAt || ro.createdAt || new Date();
        const entryDate = new Date(baseDate).toISOString().slice(0, 10);
        if (closedUntil && entryDate <= closedUntil) {
          skippedClosed += 1;
          continue;
        }

        const goodsHt = Math.round(Number(ro.itemsTotalHt || 0) * 100) / 100;
        const freightHt = Math.round((Number(ro.shippingCostHt || 0) + Number(ro.otherFeesHt || 0)) * 100) / 100;
        const taxTotal = Math.max(0, Math.round(Number(ro.taxTotal || (totalTtc - goodsHt - freightHt)) * 100) / 100);
        const auxCode = ro.supplierCode
          ? `FOU-${ro.supplierCode.slice(0, 12).toUpperCase()}`
          : ro.supplierId
            ? `FOU${String(ro.supplierId).padStart(4, '0')}`
            : 'FOUDIV';
        const pieceNum = `AC-${ro.orderNumber}`;

        const lines: Array<typeof accountingEntries.$inferInsert> = [];
        if (goodsHt > 0) {
          lines.push({
            entryNumber: pieceNum,
            journalCode: 'AC',
            entryDate,
            accountNumber: purchaseAcc,
            accountLabel: 'Achats de marchandises',
            auxiliaryAccount: '',
            label: `Achat ${ro.supplierName} (${ro.orderNumber})`,
            pieceRef,
            debit: goodsHt,
            credit: 0,
            vatRate: Number(ro.vatRate || 20),
            status: 'valide',
            createdBy: actor,
          });
        }
        if (freightHt > 0) {
          lines.push({
            entryNumber: pieceNum,
            journalCode: 'AC',
            entryDate,
            accountNumber: freightAcc,
            accountLabel: 'Transports sur achats',
            auxiliaryAccount: '',
            label: `Frais port/approche ${ro.orderNumber}`,
            pieceRef,
            debit: freightHt,
            credit: 0,
            vatRate: Number(ro.shippingVatRate || 20),
            status: 'valide',
            createdBy: actor,
          });
        }
        if (taxTotal > 0) {
          lines.push({
            entryNumber: pieceNum,
            journalCode: 'AC',
            entryDate,
            accountNumber: vatDedAcc,
            accountLabel: 'TVA déductible sur biens et services',
            auxiliaryAccount: '',
            label: `TVA déductible ${ro.orderNumber}`,
            pieceRef,
            debit: taxTotal,
            credit: 0,
            vatRate: Number(ro.vatRate || 20),
            status: 'valide',
            createdBy: actor,
          });
        }

        const debSum = Math.round(lines.reduce((s, l) => s + Number(l.debit || 0), 0) * 100) / 100;
        const delta = Math.round((totalTtc - debSum) * 100) / 100;
        if (Math.abs(delta) >= 0.01) {
          if (lines.length > 0) {
            lines[0].debit = Math.max(0, Math.round((Number(lines[0].debit || 0) + delta) * 100) / 100);
          } else {
            lines.push({
              entryNumber: pieceNum,
              journalCode: 'AC',
              entryDate,
              accountNumber: purchaseAcc,
              accountLabel: 'Achats de marchandises',
              auxiliaryAccount: '',
              label: `Achat ${ro.supplierName} (${ro.orderNumber})`,
              pieceRef,
              debit: totalTtc,
              credit: 0,
              vatRate: 0,
              status: 'valide',
              createdBy: actor,
            });
          }
        }

        lines.push({
          entryNumber: pieceNum,
          journalCode: 'AC',
          entryDate,
          accountNumber: supplierAcc,
          accountLabel: 'Fournisseurs',
          auxiliaryAccount: auxCode,
          label: `Fournisseur ${ro.supplierName} (${ro.orderNumber})`,
          pieceRef,
          debit: 0,
          credit: totalTtc,
          vatRate: 0,
          status: 'valide',
          createdBy: actor,
        });

        await db.insert(accountingEntries).values(lines);
        createdRestocks += 1;
        createdLines += lines.length;
      }

      await logEmployeeAction(
        req,
        'sync_purchases',
        'accounting_entries',
        `Synchronisation achats fournisseurs (AC) : ${createdRestocks} commande(s), ${createdLines} lignes`
      );
      res.json({ createdRestocks, createdLines, skippedClosed });
    } catch (e) {
      console.error('Sync purchases error:', e);
      res.status(500).json({ error: 'Erreur synchronisation des achats fournisseurs en comptabilité.' });
    }
  });

  // Accounting Documents (Scan IA optionnel + manuel)
  router.post('/accounting/documents/scan-ai', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z.object({
      fileName: z.string().default('piece.pdf'),
      fileDataUrl: z.string().default(''),
      rawTextHint: z.string().max(4000).default(''),
      docCategory: z.string().default('facture_achat'),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données de scan invalides.' });

    const today = new Date().toISOString().slice(0, 10);
    const fallback = {
      supplierOrParty: s.data.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60),
      documentRef: `FAC-${Date.now().toString().slice(-5)}`,
      documentDate: today,
      amountHt: 0,
      vatRate: 20,
      amountVat: 0,
      amountTtc: 0,
      suggestedAccount: s.data.docCategory === 'facture_vente' ? '707100' : '607000',
      suggestedJournal: s.data.docCategory === 'facture_vente' ? 'VE' : 'AC',
      confidence: 40,
      extractedNotes: 'Extraction rapide prête — vérifiez et ajustez les montants avant validation.',
    };

    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.json(fallback);
      }

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        {
          text: `Tu es un assistant comptable français expert EBP / Plan Comptable Général (PCG).
Analyse cette pièce comptable (catégorie : ${s.data.docCategory}, fichier : ${s.data.fileName}).
${s.data.rawTextHint ? `Texte complémentaire : ${s.data.rawTextHint}` : ''}
Réponds STRICTEMENT en JSON valide (sans markdown) avec ces clés exactes :
{
  "supplierOrParty": "nom fournisseur ou client",
  "documentRef": "numéro facture ou pièce",
  "documentDate": "YYYY-MM-DD",
  "amountHt": 0.00,
  "vatRate": 20,
  "amountVat": 0.00,
  "amountTtc": 0.00,
  "suggestedAccount": "607000",
  "suggestedJournal": "AC",
  "confidence": 85,
  "extractedNotes": "résumé court en français"
}`,
        },
      ];

      if (s.data.fileDataUrl && isSafeDocDataUrl(s.data.fileDataUrl)) {
        const match = s.data.fileDataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match && match[2].length < 8_000_000) {
          parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
        }
      }

      const { response } = await executeGeminiGenerateContent({
        feature: 'accounting_ocr',
        contents: [{ role: 'user', parts }],
        employeeEmail: (req as any)?.employee?.email || 'admin',
      });
      const text = (response.text || '').trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      const parsed = JSON.parse(text);
      return res.json({
        supplierOrParty: String(parsed.supplierOrParty || fallback.supplierOrParty).slice(0, 120),
        documentRef: String(parsed.documentRef || fallback.documentRef).slice(0, 80),
        documentDate: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.documentDate || '')) ? parsed.documentDate : today,
        amountHt: Math.max(0, Number(parsed.amountHt || 0)),
        vatRate: Math.max(0, Math.min(100, Number(parsed.vatRate ?? 20))),
        amountVat: Math.max(0, Number(parsed.amountVat || 0)),
        amountTtc: Math.max(0, Number(parsed.amountTtc || 0)),
        suggestedAccount: String(parsed.suggestedAccount || fallback.suggestedAccount).slice(0, 20),
        suggestedJournal: String(parsed.suggestedJournal || fallback.suggestedJournal).toUpperCase().slice(0, 10),
        confidence: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence || 75)))),
        extractedNotes: String(parsed.extractedNotes || 'Analysé par IA.').slice(0, 400),
      });
    } catch (e) {
      console.error('AI accounting scan fallback:', e);
      return res.json(fallback);
    }
  });

  router.post('/accounting/documents', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z.object({
      docCategory: z.enum([
        'facture_achat',
        'bon_commande_fournisseur',
        'bon_livraison',
        'facture_vente',
        'releve_bancaire',
        'note_frais',
        'avoir',
        'declaration_tva',
        'kbis_statut',
        'autre',
      ]).default('facture_achat'),
      title: z.string().min(1).max(180),
      fileName: z.string().min(1).max(180),
      mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']).default('application/pdf'),
      fileDataUrl: z.string().min(20),
      supplierOrParty: z.string().max(140).default(''),
      documentRef: z.string().max(80).default(''),
      documentDate: z.string().max(20).default(''),
      amountHt: z.number().min(0).default(0),
      vatRate: z.number().min(0).max(100).default(20),
      amountVat: z.number().min(0).default(0),
      amountTtc: z.number().min(0).default(0),
      suggestedAccount: z.string().max(20).default('607000'),
      suggestedJournal: z.string().max(10).default('AC'),
      aiScanned: z.boolean().default(false),
      aiConfidence: z.number().int().min(0).max(100).default(0),
      extractedNotes: z.string().max(1000).default(''),
      autoGenerateEntries: z.boolean().default(false),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Pièce comptable invalide.' });
    if (!isSafeDocDataUrl(s.data.fileDataUrl)) {
      return res.status(400).json({ error: 'Format de fichier non autorisé (PDF, PNG, JPEG ou WebP uniquement).' });
    }
    try {
      const { autoGenerateEntries, ...docData } = s.data;
      const [created] = await db.insert(accountingDocuments).values({
        ...docData,
        fileName: docData.fileName.replace(/[\\/]/g, '_'),
        status: autoGenerateEntries && docData.amountTtc > 0 ? 'comptabilise' : 'a_valider',
      }).returning();

      if (autoGenerateEntries && created.amountTtc > 0) {
        const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(created.documentDate) ? created.documentDate : new Date().toISOString().slice(0, 10);
        const isSale = created.docCategory === 'facture_vente';
        const pieceNum = `${created.suggestedJournal}-${created.documentRef || created.id}`;
        const actor = getActorName(req);
        const ht = created.amountHt > 0 ? created.amountHt : Math.round((created.amountTtc / (1 + created.vatRate / 100)) * 100) / 100;
        const vat = Math.round((created.amountTtc - ht) * 100) / 100;

        const lines = isSale
          ? [
              { entryNumber: pieceNum, journalCode: 'VE', entryDate, accountNumber: '411000', accountLabel: 'Clients', label: `${created.supplierOrParty || created.title}`, pieceRef: created.documentRef, debit: created.amountTtc, credit: 0, vatRate: 0, accountingDocId: created.id, status: 'valide', createdBy: actor },
              { entryNumber: pieceNum, journalCode: 'VE', entryDate, accountNumber: created.suggestedAccount || '707100', accountLabel: 'Ventes HT', label: created.title, pieceRef: created.documentRef, debit: 0, credit: ht, vatRate: created.vatRate, accountingDocId: created.id, status: 'valide', createdBy: actor },
              ...(vat > 0 ? [{ entryNumber: pieceNum, journalCode: 'VE', entryDate, accountNumber: '445712', accountLabel: 'TVA collectée', label: `TVA ${created.vatRate}%`, pieceRef: created.documentRef, debit: 0, credit: vat, vatRate: created.vatRate, accountingDocId: created.id, status: 'valide', createdBy: actor }] : []),
            ]
          : [
              { entryNumber: pieceNum, journalCode: created.suggestedJournal || 'AC', entryDate, accountNumber: created.suggestedAccount || '607000', accountLabel: 'Achats / Charges HT', label: `${created.supplierOrParty || created.title}`, pieceRef: created.documentRef, debit: ht, credit: 0, vatRate: created.vatRate, accountingDocId: created.id, status: 'valide', createdBy: actor },
              ...(vat > 0 ? [{ entryNumber: pieceNum, journalCode: created.suggestedJournal || 'AC', entryDate, accountNumber: '445660', accountLabel: 'TVA déductible', label: `TVA ${created.vatRate}%`, pieceRef: created.documentRef, debit: vat, credit: 0, vatRate: created.vatRate, accountingDocId: created.id, status: 'valide', createdBy: actor }] : []),
              { entryNumber: pieceNum, journalCode: created.suggestedJournal || 'AC', entryDate, accountNumber: '401000', accountLabel: 'Fournisseurs', label: `${created.supplierOrParty || created.title}`, pieceRef: created.documentRef, debit: 0, credit: created.amountTtc, vatRate: 0, accountingDocId: created.id, status: 'valide', createdBy: actor },
            ];
        await db.insert(accountingEntries).values(lines);
      }

      if (created.aiScanned) {
        await db.insert(accountingExportLogs).values({
          direction: 'import',
          format: 'scan_ia',
          fileName: created.fileName,
          rowCount: 1,
          totalDebit: created.amountTtc,
          totalCredit: created.amountTtc,
          createdBy: getActorName(req),
          notes: `Scan IA ${created.docCategory} (confiance ${created.aiConfidence}%)`,
        });
      }

      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur enregistrement pièce comptable.' });
    }
  });

  router.post('/accounting/documents/:id/validate', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [docRow] = await db.select().from(accountingDocuments).where(eq(accountingDocuments.id, id)).limit(1);
      if (!docRow) return res.status(404).json({ error: 'Pièce introuvable.' });
      if (docRow.status !== 'comptabilise' && docRow.amountTtc > 0) {
        const entryDate = /^\d{4}-\d{2}-\d{2}$/.test(docRow.documentDate) ? docRow.documentDate : new Date().toISOString().slice(0, 10);
        const ht = docRow.amountHt > 0 ? docRow.amountHt : Math.round((docRow.amountTtc / (1 + docRow.vatRate / 100)) * 100) / 100;
        const vat = Math.round((docRow.amountTtc - ht) * 100) / 100;
        const pieceNum = `${docRow.suggestedJournal || 'AC'}-${docRow.documentRef || docRow.id}`;
        const actor = getActorName(req);
        const isSale = docRow.docCategory === 'facture_vente';
        const lines = isSale
          ? [
              { entryNumber: pieceNum, journalCode: 'VE', entryDate, accountNumber: '411000', accountLabel: 'Clients', label: docRow.supplierOrParty || docRow.title, pieceRef: docRow.documentRef, debit: docRow.amountTtc, credit: 0, vatRate: 0, accountingDocId: docRow.id, status: 'valide', createdBy: actor },
              { entryNumber: pieceNum, journalCode: 'VE', entryDate, accountNumber: docRow.suggestedAccount || '707100', accountLabel: 'Ventes HT', label: docRow.title, pieceRef: docRow.documentRef, debit: 0, credit: ht, vatRate: docRow.vatRate, accountingDocId: docRow.id, status: 'valide', createdBy: actor },
              ...(vat > 0 ? [{ entryNumber: pieceNum, journalCode: 'VE', entryDate, accountNumber: '445712', accountLabel: 'TVA collectée', label: `TVA ${docRow.vatRate}%`, pieceRef: docRow.documentRef, debit: 0, credit: vat, vatRate: docRow.vatRate, accountingDocId: docRow.id, status: 'valide', createdBy: actor }] : []),
            ]
          : [
              { entryNumber: pieceNum, journalCode: docRow.suggestedJournal || 'AC', entryDate, accountNumber: docRow.suggestedAccount || '607000', accountLabel: 'Achats / Charges HT', label: docRow.supplierOrParty || docRow.title, pieceRef: docRow.documentRef, debit: ht, credit: 0, vatRate: docRow.vatRate, accountingDocId: docRow.id, status: 'valide', createdBy: actor },
              ...(vat > 0 ? [{ entryNumber: pieceNum, journalCode: docRow.suggestedJournal || 'AC', entryDate, accountNumber: '445660', accountLabel: 'TVA déductible', label: `TVA ${docRow.vatRate}%`, pieceRef: docRow.documentRef, debit: vat, credit: 0, vatRate: docRow.vatRate, accountingDocId: docRow.id, status: 'valide', createdBy: actor }] : []),
              { entryNumber: pieceNum, journalCode: docRow.suggestedJournal || 'AC', entryDate, accountNumber: '401000', accountLabel: 'Fournisseurs', label: docRow.supplierOrParty || docRow.title, pieceRef: docRow.documentRef, debit: 0, credit: docRow.amountTtc, vatRate: 0, accountingDocId: docRow.id, status: 'valide', createdBy: actor },
            ];
        await db.insert(accountingEntries).values(lines);
      }
      const [updated] = await db.update(accountingDocuments).set({
        status: 'comptabilise',
        isPointed: true,
        pointedBy: getActorName(req),
        pointedAt: new Date(),
      }).where(eq(accountingDocuments.id, id)).returning();
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur comptabilisation de la pièce.' });
    }
  });

  router.post('/accounting/documents/:id/point', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const isPointed = Boolean(req.body?.isPointed);
    try {
      const [updated] = await db.update(accountingDocuments).set({
        isPointed,
        pointedBy: isPointed ? getActorName(req) : '',
        pointedAt: isPointed ? new Date() : null,
      }).where(eq(accountingDocuments.id, id)).returning();
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur pointage pièce.' });
    }
  });

  router.delete('/accounting/documents/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingDocuments).where(eq(accountingDocuments.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression pièce.' });
    }
  });

  // Bank Statements & Reconciliation
  router.post('/accounting/bank-statements', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z.object({
      bankName: z.string().min(1).max(120),
      iban: z.string().max(48).default(''),
      periodLabel: z.string().min(1).max(40),
      fileName: z.string().max(180).default(''),
      fileDataUrl: z.string().default(''),
      openingBalance: z.number().default(0),
      closingBalance: z.number().default(0),
      lines: z.array(z.object({
        txDate: z.string().min(4).max(20),
        label: z.string().min(1).max(240),
        reference: z.string().max(80).default(''),
        amount: z.number(),
      })).default([]),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Relevé bancaire invalide.' });
    if (s.data.fileDataUrl && !isSafeDocDataUrl(s.data.fileDataUrl)) {
      return res.status(400).json({ error: 'Fichier PDF/image non autorisé.' });
    }
    try {
      const actor = getActorName(req);
      const [stmt] = await db.insert(accountingBankStatements).values({
        bankName: s.data.bankName.trim(),
        iban: s.data.iban.trim(),
        periodLabel: s.data.periodLabel.trim(),
        fileName: s.data.fileName.replace(/[\\/]/g, '_'),
        fileDataUrl: s.data.fileDataUrl,
        openingBalance: s.data.openingBalance,
        closingBalance: s.data.closingBalance,
        importedBy: actor,
      }).returning();

      if (s.data.lines.length > 0) {
        await db.insert(accountingBankLines).values(
          s.data.lines.map((l) => ({
            statementId: stmt.id,
            txDate: l.txDate.trim(),
            label: l.label.trim(),
            reference: l.reference.trim(),
            amount: l.amount,
          }))
        );
      }

      await db.insert(accountingExportLogs).values({
        direction: 'import',
        format: 'releve_csv',
        fileName: s.data.fileName || `releve-${s.data.periodLabel}.csv`,
        rowCount: s.data.lines.length,
        totalDebit: Math.round(s.data.lines.filter((l) => l.amount < 0).reduce((acc, l) => acc + Math.abs(l.amount), 0) * 100) / 100,
        totalCredit: Math.round(s.data.lines.filter((l) => l.amount > 0).reduce((acc, l) => acc + l.amount, 0) * 100) / 100,
        createdBy: actor,
        notes: `${s.data.bankName} — ${s.data.periodLabel}`,
      });

      res.status(201).json(stmt);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur import relevé bancaire.' });
    }
  });

  router.post('/accounting/bank-lines/:id/point', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({
      isPointed: z.boolean(),
      matchedEntryId: z.number().int().positive().nullable().optional(),
      notes: z.string().max(240).optional(),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres invalides.' });
    try {
      const [line] = await db.update(accountingBankLines).set({
        isPointed: s.data.isPointed,
        matchedEntryId: s.data.matchedEntryId !== undefined ? s.data.matchedEntryId : undefined,
        notes: s.data.notes !== undefined ? s.data.notes : undefined,
        pointedBy: s.data.isPointed ? getActorName(req) : '',
        pointedAt: s.data.isPointed ? new Date() : null,
      }).where(eq(accountingBankLines.id, id)).returning();
      if (!line) return res.status(404).json({ error: 'Ligne bancaire introuvable.' });
      res.json(line);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur pointage ligne bancaire.' });
    }
  });

  // Rapprochement bancaire automatique intelligent (montant ±0,02 €, date ±14j, référence/libellé)
  router.post('/accounting/bank-statements/:id/auto-match', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID relevé invalide.' });
    const applyMatches = Boolean(req.body?.apply);
    try {
      const [lines, entries] = await Promise.all([
        db.select().from(accountingBankLines).where(and(eq(accountingBankLines.statementId, id), eq(accountingBankLines.isPointed, false))),
        db.select().from(accountingEntries).where(eq(accountingEntries.isPointed, false)),
      ]);

      const usedEntryIds = new Set<number>();
      const suggestions: Array<{
        bankLineId: number;
        bankDate: string;
        bankLabel: string;
        amount: number;
        entryId: number;
        entryDate: string;
        entryLabel: string;
        pieceRef: string;
        score: number;
      }> = [];

      const toTime = (d: string) => {
        const iso = /^\d{2}\/\d{2}\/\d{4}$/.test(d) ? `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}` : d;
        const t = new Date(iso).getTime();
        return Number.isFinite(t) ? t : 0;
      };

      for (const bl of lines) {
        const absAmt = Math.abs(Number(bl.amount || 0));
        if (absAmt <= 0) continue;
        const isInflow = Number(bl.amount) > 0;
        const blTime = toTime(bl.txDate);
        const blWords = `${bl.label} ${bl.reference}`.toLowerCase().split(/\W+/).filter((w) => w.length >= 3);

        let best: { entry: typeof accountingEntries.$inferSelect; score: number } | null = null;
        for (const ent of entries) {
          if (usedEntryIds.has(ent.id)) continue;
          const entAmt = isInflow ? Number(ent.debit || 0) : Number(ent.credit || 0);
          if (Math.abs(entAmt - absAmt) > 0.02) continue;

          const entTime = toTime(ent.entryDate);
          const dayDiff = blTime && entTime ? Math.abs(blTime - entTime) / 86400_000 : 7;
          if (dayDiff > 14) continue;

          let score = 60 + Math.max(0, 20 - Math.round(dayDiff));
          const entHaystack = `${ent.label} ${ent.pieceRef} ${ent.entryNumber}`.toLowerCase();
          if (bl.reference && entHaystack.includes(bl.reference.toLowerCase())) score += 20;
          else if (blWords.some((w) => entHaystack.includes(w))) score += 10;

          if (!best || score > best.score) {
            best = { entry: ent, score };
          }
        }

        if (best) {
          usedEntryIds.add(best.entry.id);
          suggestions.push({
            bankLineId: bl.id,
            bankDate: bl.txDate,
            bankLabel: bl.label,
            amount: bl.amount,
            entryId: best.entry.id,
            entryDate: best.entry.entryDate,
            entryLabel: best.entry.label,
            pieceRef: best.entry.pieceRef || best.entry.entryNumber,
            score: Math.min(100, best.score),
          });
        }
      }

      let matchedCount = 0;
      if (applyMatches && suggestions.length > 0) {
        const actor = getActorName(req);
        const now = new Date();
        for (const m of suggestions) {
          await Promise.all([
            db
              .update(accountingBankLines)
              .set({
                isPointed: true,
                matchedEntryId: m.entryId,
                pointedBy: actor,
                pointedAt: now,
                notes: `Rapproché auto (${m.score}%)`,
              })
              .where(eq(accountingBankLines.id, m.bankLineId)),
            db
              .update(accountingEntries)
              .set({
                isPointed: true,
                pointedBy: actor,
                pointedAt: now,
              })
              .where(eq(accountingEntries.id, m.entryId)),
          ]);
          matchedCount += 1;
        }
        await logEmployeeAction(
          req,
          'auto_match',
          'accounting_bank',
          `Rapprochement bancaire auto relevé #${id} : ${matchedCount} ligne(s) rapprochée(s)`
        );
      }

      res.json({ matchedCount, suggestions });
    } catch (e) {
      console.error('Bank auto-match error:', e);
      res.status(500).json({ error: 'Erreur lors du rapprochement bancaire automatique.' });
    }
  });

  router.delete('/accounting/bank-statements/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingBankStatements).where(eq(accountingBankStatements.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression relevé bancaire.' });
    }
  });

  // Exports EBP OpenLine CSV, EBP TXT, FEC DGFiP
  router.get('/accounting/export', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'read')) return;
    const format = typeof req.query.format === 'string' ? req.query.format : 'ebp_csv';
    const start = typeof req.query.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.start) ? req.query.start : '';
    const end = typeof req.query.end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.end) ? req.query.end : '';
    if (!['ebp_csv', 'ebp_txt', 'fec_dgfip'].includes(format)) {
      return res.status(400).json({ error: 'Format d’export non supporté.' });
    }
    try {
      const conds = [];
      if (start) conds.push(gte(accountingEntries.entryDate, start));
      if (end) conds.push(lte(accountingEntries.entryDate, end));
      const rows = conds.length
        ? await db.select().from(accountingEntries).where(and(...conds)).orderBy(asc(accountingEntries.entryDate), asc(accountingEntries.id))
        : await db.select().from(accountingEntries).orderBy(asc(accountingEntries.entryDate), asc(accountingEntries.id));

      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      let fileName = `export-ebp-openline-${stamp}.csv`;
      let content = '';

      if (format === 'ebp_csv') {
        const headers = ['NumLigne', 'DateEcriture', 'CodeJournal', 'NumeroCompte', 'CompteAuxiliaire', 'Libelle', 'NumeroPiece', 'MontantDebit', 'MontantCredit', 'Devise', 'Lettrage', 'Pointe'];
        const lines = [headers.join(';')];
        rows.forEach((r, idx) => {
          lines.push([
            idx + 1,
            formatDateEbp(r.entryDate),
            sanitizeCsvCell(r.journalCode),
            sanitizeCsvCell(r.accountNumber),
            sanitizeCsvCell(r.auxiliaryAccount),
            sanitizeCsvCell(r.label),
            sanitizeCsvCell(r.pieceRef || r.entryNumber),
            formatAmountFr(r.debit),
            formatAmountFr(r.credit),
            sanitizeCsvCell(r.currency || 'EUR'),
            sanitizeCsvCell(r.lettrageCode),
            r.isPointed ? 'O' : 'N',
          ].join(';'));
        });
        content = '\uFEFF' + lines.join('\r\n');
      } else if (format === 'ebp_txt') {
        fileName = `export-ebp-${stamp}.txt`;
        const lines = rows.map((r, idx) =>
          [
            idx + 1,
            formatDateEbp(r.entryDate),
            sanitizeCsvCell(r.journalCode, ','),
            sanitizeCsvCell(r.accountNumber, ','),
            sanitizeCsvCell(r.label.slice(0, 40), ','),
            sanitizeCsvCell(r.pieceRef || r.entryNumber, ','),
            r.debit > 0 ? r.debit.toFixed(2) : r.credit.toFixed(2),
            r.debit > 0 ? 'D' : 'C',
            'EUR',
          ].join(',')
        );
        content = lines.join('\r\n');
      } else {
        // FEC DGFiP (norme Article A.47 A-1 du LPF, séparateur tabulation, nommage officiel {SIREN}FEC{YYYYMMDD}.txt)
        const [compRow] = await db.select().from(companySettings).limit(1);
        const [ebpRow] = await db.select().from(modules).where(eq(modules.code, 'ebp_accounting')).limit(1);
        const rawSiren = String((ebpRow?.config as any)?.siren || compRow?.siret || '').replace(/\D/g, '').slice(0, 9);
        const sirenPrefix = rawSiren.length === 9 ? rawSiren : '000000000';
        fileName = `${sirenPrefix}FEC${stamp}.txt`;
        const headers = [
          'JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate',
          'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib',
          'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit',
          'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise',
        ];
        const lines = [headers.join('\t')];
        rows.forEach((r) => {
          const dFec = formatDateFec(r.entryDate);
          lines.push([
            sanitizeCsvCell(r.journalCode, '\t'),
            sanitizeCsvCell(r.journalCode === 'VE' ? 'Ventes' : r.journalCode === 'AC' ? 'Achats' : r.journalCode === 'BQ' ? 'Banque' : 'OD', '\t'),
            sanitizeCsvCell(r.entryNumber || `EC${r.id}`, '\t'),
            dFec,
            sanitizeCsvCell(r.accountNumber, '\t'),
            sanitizeCsvCell(r.accountLabel || r.accountNumber, '\t'),
            sanitizeCsvCell(r.auxiliaryAccount, '\t'),
            sanitizeCsvCell(r.auxiliaryAccount, '\t'),
            sanitizeCsvCell(r.pieceRef || r.entryNumber || `P${r.id}`, '\t'),
            dFec,
            sanitizeCsvCell(r.label, '\t'),
            formatAmountFr(r.debit),
            formatAmountFr(r.credit),
            sanitizeCsvCell(r.lettrageCode, '\t'),
            r.pointedAt ? formatDateFec(new Date(r.pointedAt).toISOString().slice(0, 10)) : '',
            dFec,
            '',
            sanitizeCsvCell(r.currency || 'EUR', '\t'),
          ].join('\t'));
        });
        content = lines.join('\r\n');
      }

      const totalDebit = Math.round(rows.reduce((s, r) => s + Number(r.debit || 0), 0) * 100) / 100;
      const totalCredit = Math.round(rows.reduce((s, r) => s + Number(r.credit || 0), 0) * 100) / 100;

      await db.insert(accountingExportLogs).values({
        direction: 'export',
        format,
        fileName,
        periodStart: start,
        periodEnd: end,
        rowCount: rows.length,
        totalDebit,
        totalCredit,
        createdBy: getActorName(req),
        notes: `Export ${format.toUpperCase()} (${rows.length} écritures)`,
      });

      res.json({ fileName, format, rowCount: rows.length, totalDebit, totalCredit, content });
    } catch (e) {
      console.error('Export accounting error:', e);
      res.status(500).json({ error: 'Erreur lors de la génération de l’export comptable.' });
    }
  });

  // Audit de conformité FEC DGFiP (art. A.47 A-1 LPF)
  router.get('/accounting/fec/validate', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'read')) return;
    try {
      const [compRow] = await db.select().from(companySettings).limit(1);
      const [ebpRow] = await db.select().from(modules).where(eq(modules.code, 'ebp_accounting')).limit(1);
      const rows = await db.select().from(accountingEntries).orderBy(asc(accountingEntries.entryDate), asc(accountingEntries.id));
      const rawSiren = String((ebpRow?.config as any)?.siren || compRow?.siret || '').replace(/\D/g, '').slice(0, 9);
      const totalDebit = Math.round(rows.reduce((s, r) => s + Number(r.debit || 0), 0) * 100) / 100;
      const totalCredit = Math.round(rows.reduce((s, r) => s + Number(r.credit || 0), 0) * 100) / 100;
      const diff = Math.round(Math.abs(totalDebit - totalCredit) * 100) / 100;
      const missingAccountCount = rows.filter((r) => !String(r.accountNumber || '').trim()).length;
      const invalidDateCount = rows.filter((r) => !/^\d{4}-\d{2}-\d{2}$/.test(String(r.entryDate || ''))).length;
      const missingPieceCount = rows.filter((r) => !String(r.pieceRef || r.entryNumber || '').trim()).length;

      const checks = [
        {
          key: 'siren',
          label: 'Numéro SIREN société (9 chiffres)',
          ok: rawSiren.length === 9,
          detail: rawSiren.length === 9 ? `SIREN ${rawSiren} détecté` : 'Renseignez le SIRET/SIREN dans Société ou Config EBP',
        },
        {
          key: 'balance',
          label: 'Équilibre global Débit = Crédit',
          ok: diff < 0.02,
          detail: diff < 0.02 ? `Équilibré (${totalDebit.toFixed(2)} €)` : `Écart de ${diff.toFixed(2)} € détecté`,
        },
        {
          key: 'accounts',
          label: 'Numéros de comptes PCG renseignés',
          ok: missingAccountCount === 0,
          detail: missingAccountCount === 0 ? `${rows.length} écritures conformes` : `${missingAccountCount} écriture(s) sans compte`,
        },
        {
          key: 'dates',
          label: 'Format dates comptables YYYYMMDD',
          ok: invalidDateCount === 0,
          detail: invalidDateCount === 0 ? 'Toutes les dates sont valides' : `${invalidDateCount} date(s) invalide(s)`,
        },
        {
          key: 'pieces',
          label: 'Références pièces justificatives (PieceRef)',
          ok: missingPieceCount === 0,
          detail: missingPieceCount === 0 ? 'Toutes les pièces sont référencées' : `${missingPieceCount} pièce(s) sans référence`,
        },
      ];
      const passed = checks.filter((c) => c.ok).length;
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      res.json({
        scorePct: Math.round((passed / checks.length) * 100),
        expectedFileName: `${rawSiren.length === 9 ? rawSiren : '000000000'}FEC${stamp}.txt`,
        rowCount: rows.length,
        totalDebit,
        totalCredit,
        checks,
      });
    } catch (e) {
      console.error('FEC validate error:', e);
      res.status(500).json({ error: 'Erreur lors de la validation FEC.' });
    }
  });

  // Factur-X & e-Invoicing B2B — Liste des factures / commandes éligibles
  router.get('/accounting/facturx/orders', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'read')) return;
    try {
      const [compRow] = await db.select().from(companySettings).limit(1);
      const [ebpRow] = await db.select().from(modules).where(eq(modules.code, 'ebp_accounting')).limit(1);
      const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(120);
      const allCustomers = await db.select().from(customers);
      const custById = new Map(allCustomers.map((c) => [c.id, c]));

      const sellerSiret = String(compRow?.siret || '').replace(/\s+/g, '');
      const sellerSiren = String((ebpRow?.config as any)?.siren || sellerSiret).replace(/\D/g, '').slice(0, 9);
      const sellerVat = String(compRow?.vatNumber || '').trim();

      res.json({
        seller: {
          companyName: compRow?.companyName || 'Ma Société',
          siret: sellerSiret,
          siren: sellerSiren,
          vatNumber: sellerVat,
          address: compRow?.address || '',
          postalCode: compRow?.postalCode || '',
          city: compRow?.city || '',
          countryIso: compRow?.countryIso || 'FR',
          facturxProfile: String((ebpRow?.config as any)?.facturxProfile || 'EN16931'),
          pdpProvider: String((ebpRow?.config as any)?.pdpProvider || 'chorus_pro'),
          readyForEinvoicing: sellerSiren.length === 9 && Boolean(sellerVat),
        },
        orders: allOrders.map((o) => {
          const c = o.customerId ? custById.get(o.customerId) : null;
          const addr = (o.billingAddress || o.shippingAddress || {}) as Record<string, any>;
          const derivedName = c
            ? `${c.firstName} ${c.lastName}`.trim()
            : `${addr.firstName || ''} ${addr.lastName || ''}`.trim() || addr.company || 'Client';
          const computedHt = Number((Number(o.subtotalHt || 0) + Number(o.shippingHt || 0)).toFixed(2));
          return {
            id: o.id,
            reference: o.reference,
            createdAt: o.createdAt,
            customerName: derivedName,
            customerEmail: c?.email || '',
            customerCompany: c?.company || addr.company || '',
            customerVat: '',
            totalHt: computedHt,
            totalTax: Number(o.taxTotal || 0),
            totalTtc: Number(o.totalTtc || 0),
            shippingCostHt: Number(o.shippingHt || 0),
            currency: o.currency || 'EUR',
            paymentMethod: o.paymentMethodName || o.paymentMethodCode || 'CB',
          };
        }),
      });
    } catch (e) {
      console.error('Factur-X list error:', e);
      res.status(500).json({ error: 'Erreur chargement Factur-X.' });
    }
  });

  // Factur-X & e-Invoicing B2B — Génération XML CII EN 16931 / Basic WL / Extended
  router.post('/accounting/facturx/generate', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z.object({
      orderId: z.number().int().positive(),
      profile: z.enum(['EN16931', 'BASIC_WL', 'EXTENDED']).default('EN16931'),
      buyerCompany: z.string().max(180).optional(),
      buyerSiret: z.string().max(30).optional(),
      buyerVatNumber: z.string().max(40).optional(),
      operationCategory: z.enum(['BIENS', 'SERVICES', 'MIXTE']).default('BIENS'),
      vatOnDebits: z.boolean().default(false),
      paymentDueDays: z.number().int().min(0).max(120).default(30),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres Factur-X invalides.' });

    const xmlEsc = (val: unknown) =>
      String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    try {
      const [ord] = await db.select().from(orders).where(eq(orders.id, s.data.orderId)).limit(1);
      if (!ord) return res.status(404).json({ error: 'Commande introuvable.' });
      const items = await db.select().from(orderItems).where(eq(orderItems.orderId, ord.id));
      const [comp] = await db.select().from(companySettings).limit(1);
      const [cust] = ord.customerId
        ? await db.select().from(customers).where(eq(customers.id, ord.customerId)).limit(1)
        : [null];

      const issueDateObj = ord.createdAt ? new Date(ord.createdAt) : new Date();
      const dueDateObj = new Date(issueDateObj.getTime() + s.data.paymentDueDays * 86400_000);
      const fmtYmd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

      const profileUrn =
        s.data.profile === 'EXTENDED'
          ? 'urn:factur-x.eu:1p0:extended'
          : s.data.profile === 'BASIC_WL'
            ? 'urn:factur-x.eu:1p0:basicwl'
            : 'urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended';

      const sellerName = comp?.companyName || 'Ma Société';
      const sellerSiret = String(comp?.siret || '').replace(/\s+/g, '');
      const sellerSiren = sellerSiret.replace(/\D/g, '').slice(0, 9) || '000000000';
      const sellerVat = comp?.vatNumber || 'FR00000000000';

      const addr = (ord.billingAddress || ord.shippingAddress || {}) as Record<string, any>;
      const fallbackBuyer = cust
        ? `${cust.firstName} ${cust.lastName}`.trim()
        : `${addr.firstName || ''} ${addr.lastName || ''}`.trim() || 'Client B2B';
      const buyerName = (s.data.buyerCompany || cust?.company || addr.company || fallbackBuyer).trim();
      const buyerSiret = String(s.data.buyerSiret || '').replace(/\s+/g, '');
      const buyerSiren = buyerSiret.replace(/\D/g, '').slice(0, 9);
      const buyerVat = (s.data.buyerVatNumber || '').trim();

      const totalHt = Number((Number(ord.subtotalHt || 0) + Number(ord.shippingHt || 0)).toFixed(2));
      const totalTax = Number(ord.taxTotal || 0);
      const totalTtc = Number(ord.totalTtc || 0);
      const effectiveVatRate = totalHt > 0 ? Math.round((totalTax / totalHt) * 10000) / 100 : 20;

      const lineItemsXml =
        s.data.profile === 'BASIC_WL'
          ? ''
          : items
              .map((it, idx) => {
                const qty = Number(it.quantity || 1);
                const unitHt = Number(it.unitPriceHt || 0);
                const lineTotalHt = Math.round(qty * unitHt * 100) / 100;
                const vatRate = Number(it.taxRate || effectiveVatRate || 20);
                return `    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>${idx + 1}</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:SellerAssignedID>${xmlEsc(it.sku || `SKU-${it.id}`)}</ram:SellerAssignedID>
        <ram:Name>${xmlEsc(it.productName || 'Article')}</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${unitHt.toFixed(2)}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="C62">${qty}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${vatRate > 0 ? 'S' : 'Z'}</ram:CategoryCode>
          <ram:RateApplicablePercent>${vatRate.toFixed(2)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${lineTotalHt.toFixed(2)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`;
              })
              .join('\n');

      const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
  xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
  xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>${xmlEsc(profileUrn)}</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${xmlEsc(`FA-${ord.reference}`)}</ram:ID>
    <ram:TypeCode>380</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">${fmtYmd(issueDateObj)}</udt:DateTimeString>
    </ram:IssueDateTime>
    <ram:IncludedNote>
      <ram:Content>Catégorie opération B2B : ${xmlEsc(s.data.operationCategory)}${s.data.vatOnDebits ? ' — Option pour le paiement de la taxe d’après les débits.' : ''}</ram:Content>
      <ram:SubjectCode>REG</ram:SubjectCode>
    </ram:IncludedNote>
    <ram:IncludedNote>
      <ram:Content>Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 EUR (Art. L441-10 Code de commerce).</ram:Content>
      <ram:SubjectCode>PMD</ram:SubjectCode>
    </ram:IncludedNote>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
${lineItemsXml}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>${xmlEsc(ord.reference)}</ram:BuyerReference>
      <ram:SellerTradeParty>
        <ram:Name>${xmlEsc(sellerName)}</ram:Name>
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">${xmlEsc(sellerSiren)}</ram:ID>
        </ram:SpecifiedLegalOrganization>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${xmlEsc(comp?.postalCode || '')}</ram:PostcodeCode>
          <ram:LineOne>${xmlEsc(comp?.address || '')}</ram:LineOne>
          <ram:CityName>${xmlEsc(comp?.city || '')}</ram:CityName>
          <ram:CountryID>${xmlEsc(comp?.countryIso || 'FR')}</ram:CountryID>
        </ram:PostalTradeAddress>
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">${xmlEsc(sellerVat)}</ram:ID>
        </ram:SpecifiedTaxRegistration>
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${xmlEsc(buyerName)}</ram:Name>${
          buyerSiren
            ? `\n        <ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${xmlEsc(buyerSiren)}</ram:ID></ram:SpecifiedLegalOrganization>`
            : ''
        }
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${xmlEsc(addr.postalCode || '')}</ram:PostcodeCode>
          <ram:LineOne>${xmlEsc(addr.address || addr.street || '')}</ram:LineOne>
          <ram:CityName>${xmlEsc(addr.city || '')}</ram:CityName>
          <ram:CountryID>${xmlEsc(addr.countryIso || 'FR')}</ram:CountryID>
        </ram:PostalTradeAddress>${
          buyerVat
            ? `\n        <ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${xmlEsc(buyerVat)}</ram:ID></ram:SpecifiedTaxRegistration>`
            : ''
        }
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery />
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>${xmlEsc(ord.currency || 'EUR')}</ram:InvoiceCurrencyCode>
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${totalTax.toFixed(2)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:BasisAmount>${totalHt.toFixed(2)}</ram:BasisAmount>
        <ram:CategoryCode>${effectiveVatRate > 0 ? 'S' : 'Z'}</ram:CategoryCode>
        <ram:RateApplicablePercent>${effectiveVatRate.toFixed(2)}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      <ram:SpecifiedTradePaymentTerms>
        <ram:DueDateDateTime>
          <udt:DateTimeString format="102">${fmtYmd(dueDateObj)}</udt:DateTimeString>
        </ram:DueDateDateTime>
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${totalHt.toFixed(2)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${totalHt.toFixed(2)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="${xmlEsc(ord.currency || 'EUR')}">${totalTax.toFixed(2)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${totalTtc.toFixed(2)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${totalTtc.toFixed(2)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;

      const fileName = `factur-x-${ord.reference}-${s.data.profile.toLowerCase()}.xml`;
      await db.insert(accountingExportLogs).values({
        direction: 'export',
        format: `facturx_${s.data.profile.toLowerCase()}`,
        fileName,
        rowCount: items.length,
        totalDebit: totalTtc,
        totalCredit: totalTtc,
        createdBy: getActorName(req),
        notes: `Factur-X ${s.data.profile} — Commande ${ord.reference} (${buyerName})`,
      });

      res.json({
        fileName,
        profile: s.data.profile,
        invoiceNumber: `FA-${ord.reference}`,
        xmlContent,
        eReportingPayload: {
          schema: 'DGFiP-eReporting-FR-2026',
          sellerSiren,
          sellerVat,
          buyerSiren: buyerSiren || null,
          buyerVat: buyerVat || null,
          invoiceNumber: `FA-${ord.reference}`,
          issueDate: issueDateObj.toISOString().slice(0, 10),
          operationCategory: s.data.operationCategory,
          vatOnDebits: s.data.vatOnDebits,
          totalHt,
          totalTax,
          totalTtc,
          currency: ord.currency || 'EUR',
        },
      });
    } catch (e) {
      console.error('Factur-X generate error:', e);
      res.status(500).json({ error: 'Erreur génération Factur-X XML.' });
    }
  });

  // Log client-side generated PDF exports (TVA CA3, Inventaire valorisé)
  router.post('/accounting/export-logs', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z.object({
      format: z.string().min(1).max(40),
      fileName: z.string().min(1).max(180),
      periodStart: z.string().max(20).default(''),
      periodEnd: z.string().max(20).default(''),
      rowCount: z.number().int().min(0).default(0),
      totalDebit: z.number().default(0),
      totalCredit: z.number().default(0),
      notes: z.string().max(300).default(''),
    }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Log invalide.' });
    try {
      const [row] = await db.insert(accountingExportLogs).values({
        direction: 'export',
        ...s.data,
        createdBy: getActorName(req),
      }).returning();
      res.status(201).json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur journalisation export.' });
    }
  });

  // ============================================================================
  // ÉCHÉANCIER 411/401, LETTRAGE, RELANCES B2B & VIREMENTS SEPA XML (pain.001)
  // ============================================================================
  function computeLedgerStatus(total: number, paid: number, dueDate: string): 'a_ech' | 'en_retard' | 'partiel' | 'solde' {
    if (total > 0 && paid >= total - 0.01) return 'solde';
    if (paid > 0.01) return 'partiel';
    const today = new Date().toISOString().slice(0, 10);
    return dueDate && dueDate < today ? 'en_retard' : 'a_ech';
  }

  function isValidIbanBasic(ibanRaw: string): boolean {
    const clean = ibanRaw.replace(/\s+/g, '').toUpperCase();
    return /^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(clean);
  }

  async function nextEntryNumber(journalCode: string): Promise<string> {
    const code = (journalCode || 'OD').trim().toUpperCase();
    const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `${code}-${stamp}-${suffix}`;
  }

  router.get('/accounting/ledger-items', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'read')) return;
    try {
      const [items, comp] = await Promise.all([
        db.select().from(accountingLedgerItems).orderBy(asc(accountingLedgerItems.dueDate), desc(accountingLedgerItems.id)),
        db.select({ ws: companySettings.workspaceModulesConfig, name: companySettings.companyName }).from(companySettings).limit(1),
      ]);
      const sepaConfig = ((comp[0]?.ws as Record<string, any> | undefined)?._sepaBankConfig || {}) as {
        iban?: string;
        bic?: string;
        accountHolder?: string;
        bankName?: string;
        defaultDueDays?: number;
      };
      const today = new Date().toISOString().slice(0, 10);
      const todayMs = new Date(today).getTime();

      let totalReceivable411 = 0;
      let totalPayable401 = 0;
      let overdueReceivable = 0;
      let overduePayable = 0;
      const aging = { notDue: 0, d1_30: 0, d31_60: 0, d60plus: 0 };

      const refreshed = items.map((it) => {
        const remaining = Math.max(0, Math.round((Number(it.amountTotal || 0) - Number(it.amountPaid || 0)) * 100) / 100);
        const effStatus = computeLedgerStatus(Number(it.amountTotal || 0), Number(it.amountPaid || 0), it.dueDate);
        if (remaining > 0) {
          if (it.partyType === 'client_411') {
            totalReceivable411 += remaining;
            if (it.dueDate < today) overdueReceivable += remaining;
          } else {
            totalPayable401 += remaining;
            if (it.dueDate < today) overduePayable += remaining;
          }
          const dueMs = new Date(it.dueDate).getTime();
          const lateDays = Number.isFinite(dueMs) ? Math.floor((todayMs - dueMs) / 86400_000) : 0;
          if (lateDays <= 0) aging.notDue += remaining;
          else if (lateDays <= 30) aging.d1_30 += remaining;
          else if (lateDays <= 60) aging.d31_60 += remaining;
          else aging.d60plus += remaining;
        }
        return { ...it, status: effStatus, remainingAmount: remaining };
      });

      res.json({
        items: refreshed,
        sepaConfig: {
          iban: sepaConfig.iban || '',
          bic: sepaConfig.bic || '',
          accountHolder: sepaConfig.accountHolder || comp[0]?.name || 'Ma Société',
          bankName: sepaConfig.bankName || '',
          defaultDueDays: Number(sepaConfig.defaultDueDays || 30),
        },
        summary: {
          totalReceivable411: Math.round(totalReceivable411 * 100) / 100,
          totalPayable401: Math.round(totalPayable401 * 100) / 100,
          overdueReceivable: Math.round(overdueReceivable * 100) / 100,
          overduePayable: Math.round(overduePayable * 100) / 100,
          aging: {
            notDue: Math.round(aging.notDue * 100) / 100,
            d1_30: Math.round(aging.d1_30 * 100) / 100,
            d31_60: Math.round(aging.d31_60 * 100) / 100,
            d60plus: Math.round(aging.d60plus * 100) / 100,
          },
        },
      });
    } catch (e) {
      console.error('Ledger items list error:', e);
      res.status(500).json({ error: 'Erreur chargement de l’échéancier 411/401.' });
    }
  });

  router.put('/accounting/sepa/company-bank', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z
      .object({
        iban: z.string().trim().min(14).max(40),
        bic: z.string().trim().min(8).max(14),
        accountHolder: z.string().trim().min(2).max(120),
        bankName: z.string().trim().max(100).default(''),
        defaultDueDays: z.number().int().min(0).max(120).default(30),
      })
      .safeParse(req.body);
    if (!s.success || !isValidIbanBasic(s.data.iban)) {
      return res.status(400).json({ error: 'IBAN ou BIC émetteur invalide.' });
    }
    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      if (!comp) return res.status(404).json({ error: 'Société introuvable.' });
      const cleanCfg = {
        ...s.data,
        iban: s.data.iban.replace(/\s+/g, '').toUpperCase(),
        bic: s.data.bic.replace(/\s+/g, '').toUpperCase(),
      };
      const ws = { ...(comp.workspaceModulesConfig || {}), _sepaBankConfig: cleanCfg };
      await db.update(companySettings).set({ workspaceModulesConfig: ws, updatedAt: new Date() }).where(eq(companySettings.id, comp.id));
      await logEmployeeAction(req, 'update', 'sepa_company_bank', `Coordonnées bancaires SEPA société enregistrées (${cleanCfg.iban.slice(0, 8)}…)`);
      res.json({ ok: true, sepaConfig: cleanCfg });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur sauvegarde IBAN société.' });
    }
  });

  router.post('/accounting/ledger-items', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z
      .object({
        partyType: z.enum(['client_411', 'fournisseur_401']),
        partyName: z.string().trim().min(1).max(140),
        auxiliaryAccount: z.string().trim().max(40).default(''),
        iban: z.string().trim().max(42).default(''),
        bic: z.string().trim().max(16).default(''),
        pieceRef: z.string().trim().min(1).max(80),
        issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        amountTotal: z.number().positive(),
        amountPaid: z.number().min(0).default(0),
        notes: z.string().max(400).default(''),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données échéance invalides.' });
    const cleanIban = s.data.iban.replace(/\s+/g, '').toUpperCase();
    if (cleanIban && !isValidIbanBasic(cleanIban)) {
      return res.status(400).json({ error: 'Format IBAN créancier/tiers invalide.' });
    }
    try {
      const status = computeLedgerStatus(s.data.amountTotal, s.data.amountPaid, s.data.dueDate);
      const [created] = await db
        .insert(accountingLedgerItems)
        .values({
          ...s.data,
          iban: cleanIban,
          bic: s.data.bic.replace(/\s+/g, '').toUpperCase(),
          status,
          createdBy: getActorName(req),
        })
        .returning();
      await logEmployeeAction(req, 'create', 'accounting_ledger', `Échéance ajoutée : ${created.pieceRef} (${created.partyName})`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création échéance.' });
    }
  });

  // Synchroniser automatiquement les commandes clients (411) & réassorts fournisseurs (401)
  router.post('/accounting/ledger-items/sync', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    try {
      const [existing, allOrders, allCustomers, allRestocks] = await Promise.all([
        db.select().from(accountingLedgerItems),
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(200),
        db.select().from(customers),
        db.select().from(supplierRestockOrders).orderBy(desc(supplierRestockOrders.createdAt)).limit(200),
      ]);
      const custById = new Map(allCustomers.map((c) => [c.id, c]));
      const syncedOrderIds = new Set(existing.filter((x) => x.orderId).map((x) => x.orderId));
      const syncedRestockIds = new Set(existing.filter((x) => x.restockOrderId).map((x) => x.restockOrderId));

      let created411 = 0;
      let created401 = 0;
      const actor = getActorName(req);

      for (const ord of allOrders) {
        if (syncedOrderIds.has(ord.id)) continue;
        if (Number(ord.totalTtc || 0) <= 0) continue;
        const cust = ord.customerId ? custById.get(ord.customerId) : null;
        const addr = (ord.billingAddress || ord.shippingAddress || {}) as Record<string, any>;
        const partyName = cust
          ? (cust.company || `${cust.firstName} ${cust.lastName}`).trim()
          : (addr.company || `${addr.firstName || ''} ${addr.lastName || ''}`).trim() || 'Client';
        const isPaid = /paye|payee|paid|regle/i.test(ord.paymentStatus || '');
        const issueDate = (ord.createdAt ? new Date(ord.createdAt) : new Date()).toISOString().slice(0, 10);
        const dueObj = new Date(issueDate);
        dueObj.setDate(dueObj.getDate() + 30);
        const dueDate = dueObj.toISOString().slice(0, 10);
        const total = Number(ord.totalTtc || 0);
        const paid = isPaid ? total : 0;

        await db.insert(accountingLedgerItems).values({
          partyType: 'client_411',
          partyName,
          auxiliaryAccount: `CLI-${ord.customerId || ord.id}`,
          pieceRef: `FA-${ord.reference}`,
          issueDate,
          dueDate,
          amountTotal: total,
          amountPaid: paid,
          status: computeLedgerStatus(total, paid, dueDate),
          orderId: ord.id,
          createdBy: actor,
        });
        created411 += 1;
      }

      for (const ro of allRestocks) {
        if (syncedRestockIds.has(ro.id)) continue;
        if (ro.status === 'annulee' || Number(ro.totalTtc || 0) <= 0) continue;
        const issueDate = (ro.orderedAt || ro.createdAt ? new Date(ro.orderedAt || ro.createdAt) : new Date()).toISOString().slice(0, 10);
        const dueObj = new Date(issueDate);
        dueObj.setDate(dueObj.getDate() + 30);
        const dueDate = dueObj.toISOString().slice(0, 10);
        const total = Number(ro.totalTtc || 0);

        await db.insert(accountingLedgerItems).values({
          partyType: 'fournisseur_401',
          partyName: ro.supplierName || 'Fournisseur',
          auxiliaryAccount: `FRN-${ro.supplierCode || ro.supplierId || ro.id}`,
          pieceRef: ro.supplierOrderRef || ro.orderNumber,
          issueDate,
          dueDate,
          amountTotal: total,
          amountPaid: 0,
          status: computeLedgerStatus(total, 0, dueDate),
          restockOrderId: ro.id,
          createdBy: actor,
        });
        created401 += 1;
      }

      await logEmployeeAction(req, 'sync', 'accounting_ledger', `Synchronisation échéancier : +${created411} client(s) 411, +${created401} fournisseur(s) 401`);
      res.json({ created411, created401 });
    } catch (e) {
      console.error('Ledger sync error:', e);
      res.status(500).json({ error: 'Erreur synchronisation échéancier.' });
    }
  });

  // Lettrage / règlement d'une ou plusieurs échéances
  router.post('/accounting/ledger-items/lettrage', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z
      .object({
        itemIds: z.array(z.number().int().positive()).min(1).max(100),
        lettrageCode: z.string().trim().max(16).optional(),
        markAsSolde: z.boolean().default(true),
        partialPaymentAmount: z.number().positive().optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Paramètres de lettrage invalides.' });
    try {
      const rows = await db.select().from(accountingLedgerItems).where(inArray(accountingLedgerItems.id, s.data.itemIds));
      if (rows.length === 0) return res.status(404).json({ error: 'Échéances introuvables.' });
      const code = (s.data.lettrageCode || `L${Date.now().toString(36).slice(-4)}`).toUpperCase();

      for (const row of rows) {
        const nextPaid = s.data.markAsSolde
          ? row.amountTotal
          : rows.length === 1 && s.data.partialPaymentAmount
            ? Math.min(row.amountTotal, Number(row.amountPaid || 0) + s.data.partialPaymentAmount)
            : row.amountPaid;
        const nextStatus = computeLedgerStatus(row.amountTotal, nextPaid, row.dueDate);
        await db
          .update(accountingLedgerItems)
          .set({
            amountPaid: nextPaid,
            status: nextStatus,
            lettrageCode: code,
            updatedAt: new Date(),
          })
          .where(eq(accountingLedgerItems.id, row.id));
      }
      await logEmployeeAction(req, 'update', 'accounting_lettrage', `Lettrage ${code} appliqué sur ${rows.length} échéance(s)`);
      res.json({ ok: true, lettrageCode: code, count: rows.length });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur lors du lettrage.' });
    }
  });

  // Relance B2B échéance client (411)
  router.post('/accounting/ledger-items/:id/remind', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [item] = await db.select().from(accountingLedgerItems).where(eq(accountingLedgerItems.id, id)).limit(1);
      if (!item) return res.status(404).json({ error: 'Échéance introuvable.' });
      const [comp] = await db.select().from(companySettings).limit(1);
      const remaining = Math.max(0, Math.round((item.amountTotal - item.amountPaid) * 100) / 100);
      const nextCount = Number(item.reminderCount || 0) + 1;
      await db
        .update(accountingLedgerItems)
        .set({ reminderCount: nextCount, lastReminderAt: new Date(), updatedAt: new Date() })
        .where(eq(accountingLedgerItems.id, id));
      const senderName = comp?.companyName || 'Notre Société';
      const subject = `[Relance n°${nextCount}] Facture échue ${item.pieceRef} — ${remaining.toFixed(2)} €`;
      const body = `Bonjour ${item.partyName},\n\nSauf erreur ou omission de notre part, la facture ${item.pieceRef} émise le ${formatDateFr(item.issueDate)} et arrivée à échéance le ${formatDateFr(item.dueDate)} reste impayée à hauteur de ${remaining.toFixed(2)} € TTC.\n\nNous vous remercions de bien vouloir procéder à son règlement dans les meilleurs délais par virement bancaire.\n\nRappel légal (Art. L441-10 Code de commerce) : tout retard de paiement entraîne de plein droit l'application d'une indemnité forfaitaire pour frais de recouvrement de 40 €.\n\nCordialement,\nService Comptabilité — ${senderName}`;
      await logEmployeeAction(req, 'remind', 'accounting_ledger', `Relance n°${nextCount} générée pour ${item.pieceRef} (${item.partyName})`);
      res.json({ ok: true, reminderCount: nextCount, subject, body });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur génération relance.' });
    }
  });

  // Génération fichier virement SEPA XML ISO 20022 (pain.001.001.03) pour lot de factures fournisseurs
  router.post('/accounting/sepa/generate-pain001', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z
      .object({
        itemIds: z.array(z.number().int().positive()).min(1).max(200),
        executionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        markAsPaidAndBookBq: z.boolean().default(true),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Sélection SEPA invalide.' });

    const xmlEsc = (val: unknown) =>
      String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    try {
      const [comp] = await db.select().from(companySettings).limit(1);
      const sepaCfg = ((comp?.workspaceModulesConfig as Record<string, any> | undefined)?._sepaBankConfig || {}) as {
        iban?: string;
        bic?: string;
        accountHolder?: string;
      };
      const debtorIban = String(sepaCfg.iban || '').replace(/\s+/g, '').toUpperCase();
      const debtorBic = String(sepaCfg.bic || '').replace(/\s+/g, '').toUpperCase();
      const debtorName = String(sepaCfg.accountHolder || comp?.companyName || 'ENTREPRISE').trim().slice(0, 70);

      if (!isValidIbanBasic(debtorIban) || debtorBic.length < 8) {
        return res.status(400).json({
          error: 'Configurez d’abord l’IBAN et le BIC de votre entreprise (émetteur SEPA) avant de générer un virement.',
        });
      }

      const items = await db
        .select()
        .from(accountingLedgerItems)
        .where(inArray(accountingLedgerItems.id, s.data.itemIds));
      const payables = items.filter((it) => it.amountTotal - it.amountPaid > 0.01);
      if (payables.length === 0) {
        return res.status(400).json({ error: 'Aucune facture non soldée dans votre sélection.' });
      }
      const missingBank = payables.find((it) => !isValidIbanBasic(it.iban || '') || (it.bic || '').trim().length < 8);
      if (missingBank) {
        return res.status(400).json({
          error: `IBAN/BIC manquant ou invalide pour le fournisseur « ${missingBank.partyName} » (${missingBank.pieceRef}).`,
        });
      }

      const nowIso = new Date().toISOString().slice(0, 19);
      const batchId = `SEPA-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      const ctrlSum = payables.reduce((sum, it) => sum + Math.max(0, it.amountTotal - it.amountPaid), 0);

      const txsXml = payables
        .map((it, idx) => {
          const amt = Math.max(0, Math.round((it.amountTotal - it.amountPaid) * 100) / 100);
          const cleanIban = it.iban.replace(/\s+/g, '').toUpperCase();
          const cleanBic = it.bic.replace(/\s+/g, '').toUpperCase();
          const endToEndId = `${batchId}-${idx + 1}`.slice(0, 35);
          return `      <CdtTrfTxInf>
        <PmtId>
          <EndToEndId>${xmlEsc(endToEndId)}</EndToEndId>
        </PmtId>
        <Amt>
          <InstdAmt Ccy="EUR">${amt.toFixed(2)}</InstdAmt>
        </Amt>
        <CdtrAgt>
          <FinInstnId>
            <BIC>${xmlEsc(cleanBic)}</BIC>
          </FinInstnId>
        </CdtrAgt>
        <Cdtr>
          <Nm>${xmlEsc(it.partyName.slice(0, 70))}</Nm>
        </Cdtr>
        <CdtrAcct>
          <Id>
            <IBAN>${xmlEsc(cleanIban)}</IBAN>
          </Id>
        </CdtrAcct>
        <RmtInf>
          <Ustrd>${xmlEsc(`Reglement ${it.pieceRef}`)}</Ustrd>
        </RmtInf>
      </CdtTrfTxInf>`;
        })
        .join('\n');

      const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${xmlEsc(batchId)}</MsgId>
      <CreDtTm>${nowIso}</CreDtTm>
      <NbOfTxs>${payables.length}</NbOfTxs>
      <CtrlSum>${ctrlSum.toFixed(2)}</CtrlSum>
      <InitgPty>
        <Nm>${xmlEsc(debtorName)}</Nm>
      </InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${xmlEsc(`${batchId}-LOT1`)}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${payables.length}</NbOfTxs>
      <CtrlSum>${ctrlSum.toFixed(2)}</CtrlSum>
      <PmtTpInf>
        <SvcLvl>
          <Cd>SEPA</Cd>
        </SvcLvl>
      </PmtTpInf>
      <ReqdExctnDt>${xmlEsc(s.data.executionDate)}</ReqdExctnDt>
      <Dbtr>
        <Nm>${xmlEsc(debtorName)}</Nm>
      </Dbtr>
      <DbtrAcct>
        <Id>
          <IBAN>${xmlEsc(debtorIban)}</IBAN>
        </Id>
      </DbtrAcct>
      <DbtrAgt>
        <FinInstnId>
          <BIC>${xmlEsc(debtorBic)}</BIC>
        </FinInstnId>
      </DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>
${txsXml}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>`;

      const actor = getActorName(req);
      for (const it of payables) {
        const amt = Math.max(0, Math.round((it.amountTotal - it.amountPaid) * 100) / 100);
        await db
          .update(accountingLedgerItems)
          .set({
            sepaBatchId: batchId,
            ...(s.data.markAsPaidAndBookBq ? { amountPaid: it.amountTotal, status: 'solde', lettrageCode: batchId.slice(-6) } : {}),
            updatedAt: new Date(),
          })
          .where(eq(accountingLedgerItems.id, it.id));

        if (s.data.markAsPaidAndBookBq && amt > 0) {
          const entryNo = await nextEntryNumber('BQ');
          await db.insert(accountingEntries).values([
            {
              entryNumber: entryNo,
              journalCode: 'BQ',
              entryDate: s.data.executionDate,
              accountNumber: '401000',
              accountLabel: 'Fournisseurs',
              auxiliaryAccount: it.auxiliaryAccount || it.partyName.slice(0, 20),
              label: `Virement SEPA ${it.partyName} (${it.pieceRef})`,
              pieceRef: batchId,
              debit: amt,
              credit: 0,
              vatRate: 0,
              createdBy: actor,
            },
            {
              entryNumber: entryNo,
              journalCode: 'BQ',
              entryDate: s.data.executionDate,
              accountNumber: '512000',
              accountLabel: 'Banque',
              auxiliaryAccount: '',
              label: `Virement SEPA ${it.partyName} (${it.pieceRef})`,
              pieceRef: batchId,
              debit: 0,
              credit: amt,
              vatRate: 0,
              createdBy: actor,
            },
          ]);
        }
      }

      const fileName = `virement-${batchId.toLowerCase()}-pain001.xml`;
      await db.insert(accountingExportLogs).values({
        direction: 'export',
        format: 'sepa_pain001',
        fileName,
        rowCount: payables.length,
        totalDebit: Math.round(ctrlSum * 100) / 100,
        totalCredit: Math.round(ctrlSum * 100) / 100,
        createdBy: actor,
        notes: `Remise SEPA pain.001.001.03 (${payables.length} virements, total ${ctrlSum.toFixed(2)} €)`,
      });

      res.json({
        batchId,
        fileName,
        txCount: payables.length,
        totalAmount: Math.round(ctrlSum * 100) / 100,
        xmlContent,
      });
    } catch (e) {
      console.error('SEPA generate error:', e);
      res.status(500).json({ error: 'Erreur génération fichier SEPA XML.' });
    }
  });

  router.delete('/accounting/ledger-items/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingLedgerItems).where(eq(accountingLedgerItems.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression échéance.' });
    }
  });

  // ============================================================================
  // NOTES DE FRAIS ÉQUIPE & BARÈME KILOMÉTRIQUE FISCAL (DGFiP)
  // ============================================================================
  const EXPENSE_ACCOUNT_BY_CAT: Record<string, string> = {
    repas: '625600',
    hotel: '625600',
    carburant: '606140',
    peage_parking: '625100',
    materiel: '606400',
    kilometrique: '625100',
    autre: '625700',
  };

  router.get('/accounting/expenses', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'read')) return;
    try {
      const rows = await db
        .select()
        .from(accountingExpenseReports)
        .orderBy(desc(accountingExpenseReports.expenseDate), desc(accountingExpenseReports.id));
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement des notes de frais.' });
    }
  });

  router.post('/accounting/expenses', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z
      .object({
        employeeId: z.number().int().positive().nullable().optional(),
        employeeName: z.string().trim().min(1).max(120),
        expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        category: z.enum(['repas', 'hotel', 'carburant', 'peage_parking', 'materiel', 'kilometrique', 'autre']),
        merchant: z.string().trim().max(120).default(''),
        description: z.string().trim().min(2).max(260),
        kmDistance: z.number().min(0).max(50000).default(0),
        vehicleFiscalHp: z.number().int().min(3).max(7).default(5),
        amountHt: z.number().min(0).default(0),
        vatRate: z.number().min(0).max(30).default(20),
        receiptFileName: z.string().max(180).default(''),
        receiptDataUrl: z.string().default(''),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Note de frais invalide.' });
    if (s.data.receiptDataUrl && !isSafeDocDataUrl(s.data.receiptDataUrl)) {
      return res.status(400).json({ error: 'Format justificatif refusé (PDF, PNG, JPG ou WebP uniquement).' });
    }

    try {
      let amountHt = s.data.amountHt;
      let vatRate = s.data.vatRate;
      let amountVat = Math.round(amountHt * (vatRate / 100) * 100) / 100;
      let amountTtc = Math.round((amountHt + amountVat) * 100) / 100;
      let kmRateApplied = 0;

      if (s.data.category === 'kilometrique') {
        const calc = calculateFrenchMileageAllowance(s.data.kmDistance, s.data.vehicleFiscalHp);
        kmRateApplied = calc.rateApplied;
        amountHt = calc.amountEur;
        vatRate = 0;
        amountVat = 0;
        amountTtc = calc.amountEur;
      }

      const reportNumber = `NDF-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      const accountNumber = EXPENSE_ACCOUNT_BY_CAT[s.data.category] || '625600';
      const [created] = await db
        .insert(accountingExpenseReports)
        .values({
          reportNumber,
          employeeId: s.data.employeeId ?? null,
          employeeName: s.data.employeeName,
          expenseDate: s.data.expenseDate,
          category: s.data.category,
          merchant: s.data.merchant,
          description: s.data.description,
          kmDistance: s.data.kmDistance,
          vehicleFiscalHp: s.data.vehicleFiscalHp,
          kmRateApplied,
          amountHt,
          vatRate,
          amountVat,
          amountTtc,
          receiptFileName: s.data.receiptFileName,
          receiptDataUrl: s.data.receiptDataUrl,
          accountNumber,
          status: 'soumise',
        })
        .returning();

      await logEmployeeAction(req, 'create', 'accounting_expense', `Note de frais ${reportNumber} (${created.employeeName} — ${amountTtc.toFixed(2)} €)`);
      res.status(201).json(created);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création note de frais.' });
    }
  });

  router.post('/accounting/expenses/:id/status', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = z.object({ status: z.enum(['validee', 'rejetee']) }).safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Statut invalide.' });
    try {
      const [updated] = await db
        .update(accountingExpenseReports)
        .set({ status: s.data.status, reviewedBy: getActorName(req), updatedAt: new Date() })
        .where(eq(accountingExpenseReports.id, id))
        .returning();
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur validation note de frais.' });
    }
  });

  router.post('/accounting/expenses/:id/book', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      const [exp] = await db.select().from(accountingExpenseReports).where(eq(accountingExpenseReports.id, id)).limit(1);
      if (!exp) return res.status(404).json({ error: 'Note de frais introuvable.' });
      if (exp.status === 'comptabilisee') {
        return res.status(409).json({ error: 'Cette note de frais est déjà comptabilisée.' });
      }
      const actor = getActorName(req);
      const entryNo = await nextEntryNumber('OD');
      const lines: Array<typeof accountingEntries.$inferInsert> = [
        {
          entryNumber: entryNo,
          journalCode: 'OD',
          entryDate: exp.expenseDate,
          accountNumber: exp.accountNumber || '625600',
          accountLabel: exp.category === 'kilometrique' ? 'Indemnités kilométriques' : 'Frais de déplacement / missions',
          auxiliaryAccount: '',
          label: `${exp.reportNumber} — ${exp.employeeName} (${exp.description})`,
          pieceRef: exp.reportNumber,
          debit: exp.amountHt,
          credit: 0,
          vatRate: exp.vatRate,
          createdBy: actor,
        },
      ];
      if (exp.amountVat > 0.005) {
        lines.push({
          entryNumber: entryNo,
          journalCode: 'OD',
          entryDate: exp.expenseDate,
          accountNumber: '445660',
          accountLabel: 'TVA déductible sur notes de frais',
          auxiliaryAccount: '',
          label: `TVA ${exp.reportNumber} — ${exp.employeeName}`,
          pieceRef: exp.reportNumber,
          debit: exp.amountVat,
          credit: 0,
          vatRate: exp.vatRate,
          createdBy: actor,
        });
      }
      lines.push({
        entryNumber: entryNo,
        journalCode: 'OD',
        entryDate: exp.expenseDate,
        accountNumber: '421000',
        accountLabel: 'Personnel — Rémunérations & frais dus',
        auxiliaryAccount: exp.employeeName.slice(0, 20),
        label: `Remboursement ${exp.reportNumber} (${exp.employeeName})`,
        pieceRef: exp.reportNumber,
        debit: 0,
        credit: exp.amountTtc,
        vatRate: 0,
        createdBy: actor,
      });

      await db.insert(accountingEntries).values(lines);
      const [updated] = await db
        .update(accountingExpenseReports)
        .set({
          status: 'comptabilisee',
          reviewedBy: actor,
          accountingPieceRef: entryNo,
          updatedAt: new Date(),
        })
        .where(eq(accountingExpenseReports.id, id))
        .returning();

      await logEmployeeAction(req, 'book', 'accounting_expense', `Note de frais ${exp.reportNumber} comptabilisée en OD (${entryNo})`);
      res.json(updated);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur comptabilisation note de frais.' });
    }
  });

  router.delete('/accounting/expenses/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingExpenseReports).where(eq(accountingExpenseReports.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression note de frais.' });
    }
  });

  // ============================================================================
  // IMMOBILISATIONS CLASSE 2 & TABLEAU D'AMORTISSEMENT (DOTATIONS 681)
  // ============================================================================
  const ASSET_ACCOUNT_MAP: Record<string, { asset: string; amort: string; dotation: string }> = {
    '205_logiciels': { asset: '205000', amort: '280500', dotation: '681110' },
    '215_outillage': { asset: '215400', amort: '281540', dotation: '681120' },
    '2181_installations': { asset: '218100', amort: '281810', dotation: '681120' },
    '2182_vehicules': { asset: '218200', amort: '281820', dotation: '681120' },
    '2183_materiel_info': { asset: '218300', amort: '281830', dotation: '681120' },
    '2184_mobilier': { asset: '218400', amort: '281840', dotation: '681120' },
  };

  function computeAssetSchedule(asset: typeof accountingFixedAssets.$inferSelect) {
    const cost = Math.max(0, Number(asset.acquisitionCostHt || 0) - Number(asset.residualValueHt || 0));
    const years = Math.max(1, Math.min(30, Number(asset.durationYears || 3)));
    const startDate = new Date(asset.commissioningDate || asset.acquisitionDate || new Date().toISOString().slice(0, 10));
    const startYear = Number.isFinite(startDate.getFullYear()) ? startDate.getFullYear() : new Date().getFullYear();
    const yearStartMs = new Date(startYear, 0, 1).getTime();
    const daysRemainingFirstYear = Math.max(1, Math.min(365, Math.ceil((new Date(startYear, 11, 31).getTime() - startDate.getTime()) / 86400_000) + 1));
    const firstYearRatio = yearStartMs ? Math.min(1, daysRemainingFirstYear / 365) : 1;

    const linearRate = 1 / years;
    const degressiveCoeff = years <= 4 ? 1.25 : years <= 6 ? 1.75 : 2.25;
    const degressiveRate = linearRate * degressiveCoeff;

    const rows: Array<{ year: number; base: number; annuity: number; cumulative: number; vnc: number }> = [];
    let cumulative = 0;
    let remaining = cost;

    if (asset.depreciationMode === 'degressif') {
      const monthsFirstYear = Math.max(1, 12 - startDate.getMonth());
      const ratioDeg = monthsFirstYear / 12;
      for (let idx = 0; idx < years && remaining > 0.005; idx++) {
        const y = startYear + idx;
        const yearsLeft = years - idx;
        const switchLinear = remaining / yearsLeft;
        const degAnnuity = remaining * degressiveRate * (idx === 0 ? ratioDeg : 1);
        let annuity = idx > 0 && switchLinear >= degAnnuity ? switchLinear : degAnnuity;
        annuity = Math.min(remaining, Math.round(annuity * 100) / 100);
        cumulative = Math.round((cumulative + annuity) * 100) / 100;
        remaining = Math.max(0, Math.round((cost - cumulative) * 100) / 100);
        rows.push({ year: y, base: cost, annuity, cumulative, vnc: Math.round((remaining + Number(asset.residualValueHt || 0)) * 100) / 100 });
      }
      if (remaining > 0.01 && rows.length > 0) {
        const last = rows[rows.length - 1];
        last.annuity = Math.round((last.annuity + remaining) * 100) / 100;
        last.cumulative = cost;
        last.vnc = Number(asset.residualValueHt || 0);
      }
    } else {
      const totalPeriods = firstYearRatio < 0.999 ? years + 1 : years;
      for (let idx = 0; idx < totalPeriods && remaining > 0.005; idx++) {
        const y = startYear + idx;
        let annuity = cost * linearRate;
        if (idx === 0) annuity *= firstYearRatio;
        annuity = Math.min(remaining, Math.round(annuity * 100) / 100);
        if (idx === totalPeriods - 1 && remaining - annuity < 1) {
          annuity = remaining;
        }
        cumulative = Math.round((cumulative + annuity) * 100) / 100;
        remaining = Math.max(0, Math.round((cost - cumulative) * 100) / 100);
        rows.push({ year: y, base: cost, annuity, cumulative, vnc: Math.round((remaining + Number(asset.residualValueHt || 0)) * 100) / 100 });
      }
    }
    return rows;
  }

  router.get('/accounting/fixed-assets', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'read')) return;
    try {
      const rows = await db
        .select()
        .from(accountingFixedAssets)
        .orderBy(desc(accountingFixedAssets.commissioningDate), desc(accountingFixedAssets.id));
      res.json(rows.map((a) => ({ ...a, schedule: computeAssetSchedule(a) })));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur chargement immobilisations.' });
    }
  });

  router.post('/accounting/fixed-assets', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z
      .object({
        name: z.string().trim().min(2).max(160),
        category: z.enum(['205_logiciels', '2181_installations', '2182_vehicules', '2183_materiel_info', '2184_mobilier', '215_outillage']),
        acquisitionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        commissioningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        supplierName: z.string().trim().max(120).default(''),
        acquisitionCostHt: z.number().positive(),
        residualValueHt: z.number().min(0).default(0),
        durationYears: z.number().int().min(1).max(30).default(3),
        depreciationMode: z.enum(['lineaire', 'degressif']).default('lineaire'),
        notes: z.string().max(400).default(''),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données immobilisation invalides.' });
    if (s.data.residualValueHt >= s.data.acquisitionCostHt) {
      return res.status(400).json({ error: 'La valeur résiduelle doit être inférieure au coût d’acquisition HT.' });
    }

    try {
      const mapped = ASSET_ACCOUNT_MAP[s.data.category] || ASSET_ACCOUNT_MAP['2183_materiel_info'];
      const assetCode = `IMM-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const [created] = await db
        .insert(accountingFixedAssets)
        .values({
          assetCode,
          ...s.data,
          accountAsset: mapped.asset,
          accountAmort: mapped.amort,
          accountDotation: mapped.dotation,
          status: 'en_service',
        })
        .returning();
      await logEmployeeAction(req, 'create', 'accounting_fixed_asset', `Immobilisation créée : ${created.assetCode} — ${created.name} (${created.acquisitionCostHt.toFixed(2)} € HT)`);
      res.status(201).json({ ...created, schedule: computeAssetSchedule(created) });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur création immobilisation.' });
    }
  });

  router.post('/accounting/fixed-assets/book-depreciation', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'write')) return;
    const s = z
      .object({
        year: z.number().int().min(2000).max(2100),
        assetIds: z.array(z.number().int().positive()).optional(),
      })
      .safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Exercice comptable invalide.' });

    try {
      const allAssets = await db.select().from(accountingFixedAssets);
      const targets = allAssets.filter(
        (a) =>
          a.status === 'en_service' &&
          a.lastBookedYear < s.data.year &&
          (!s.data.assetIds || s.data.assetIds.length === 0 || s.data.assetIds.includes(a.id))
      );

      let bookedCount = 0;
      let totalDotation = 0;
      const actor = getActorName(req);
      const bookingDate = `${s.data.year}-12-31`;

      for (const a of targets) {
        const sched = computeAssetSchedule(a);
        const yearRow = sched.find((r) => r.year === s.data.year);
        if (!yearRow || yearRow.annuity <= 0.005) continue;

        const entryNo = await nextEntryNumber('OD');
        await db.insert(accountingEntries).values([
          {
            entryNumber: entryNo,
            journalCode: 'OD',
            entryDate: bookingDate,
            accountNumber: a.accountDotation,
            accountLabel: 'Dotations aux amortissements des immobilisations',
            auxiliaryAccount: '',
            label: `Dotation amortissement ${s.data.year} — ${a.name} (${a.assetCode})`,
            pieceRef: `DOT-${s.data.year}-${a.assetCode}`,
            debit: yearRow.annuity,
            credit: 0,
            vatRate: 0,
            createdBy: actor,
          },
          {
            entryNumber: entryNo,
            journalCode: 'OD',
            entryDate: bookingDate,
            accountNumber: a.accountAmort,
            accountLabel: `Amortissement ${a.name}`,
            auxiliaryAccount: '',
            label: `Amortissement ${s.data.year} — ${a.name} (${a.assetCode})`,
            pieceRef: `DOT-${s.data.year}-${a.assetCode}`,
            debit: 0,
            credit: yearRow.annuity,
            vatRate: 0,
            createdBy: actor,
          },
        ]);
        const nextStatus = yearRow.vnc <= a.residualValueHt + 0.01 ? 'amorti' : 'en_service';
        await db
          .update(accountingFixedAssets)
          .set({ lastBookedYear: s.data.year, status: nextStatus, updatedAt: new Date() })
          .where(eq(accountingFixedAssets.id, a.id));
        bookedCount += 1;
        totalDotation += yearRow.annuity;
      }

      await logEmployeeAction(req, 'book', 'accounting_depreciation', `Dotations aux amortissements ${s.data.year} : ${bookedCount} actif(s), ${totalDotation.toFixed(2)} €`);
      res.json({ ok: true, bookedCount, totalDotation: Math.round(totalDotation * 100) / 100 });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur comptabilisation dotations aux amortissements.' });
    }
  });

  router.delete('/accounting/fixed-assets/:id', async (req: AuthRequest, res) => {
    if (!enforceAccountingPermission(req, res, 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingFixedAssets).where(eq(accountingFixedAssets.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression immobilisation.' });
    }
  });

  return router;
}
