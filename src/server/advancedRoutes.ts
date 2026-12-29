import express from 'express';
import { z } from 'zod';
import { eq, asc, desc, ilike, or, and, gte, lte } from 'drizzle-orm';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db/index.ts';
import { recordAiUsage } from './ai.ts';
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
} from '../db/schema.ts';
import {
  enforcePermission,
  logEmployeeAction,
  type AuthRequest,
} from '../middleware/auth.ts';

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
  // 5. RECHERCHE GLOBALE INDEXÉE (SCALABLE MILLIERS DE RÉFÉRENCES)
  // =========================================================================
  router.get('/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limitRaw = Number(req.query.limit || 12);
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 12, 1), 50);
    if (rawQ.length < 2) {
      return res.json({ products: [], categories: [], suppliers: [], orders: [], customers: [], attributes: [] });
    }
    const pattern = `%${rawQ.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    try {
      const [prodRows, catRows, supRows, ordRows, custRows, attrRows] = await Promise.all([
        db
          .select({ id: products.id, sku: products.sku, ean13: products.ean13, salePriceTtc: products.salePriceTtc, depotLocation: products.depotLocation, translations: products.translations, isActive: products.isActive })
          .from(products)
          .where(or(ilike(products.sku, pattern), ilike(products.ean13, pattern), ilike(products.depotLocation, pattern)))
          .limit(limit),
        db
          .select({ id: categories.id, name: categories.name, slug: categories.slug, isActive: categories.isActive })
          .from(categories)
          .where(or(ilike(categories.name, pattern), ilike(categories.slug, pattern)))
          .limit(limit),
        db
          .select({ id: suppliers.id, name: suppliers.name, code: suppliers.code, currency: suppliers.currency, isActive: suppliers.isActive })
          .from(suppliers)
          .where(or(ilike(suppliers.name, pattern), ilike(suppliers.code, pattern)))
          .limit(limit),
        db
          .select({ id: orders.id, reference: orders.reference, totalTtc: orders.totalTtc, trackingNumber: orders.trackingNumber, createdAt: orders.createdAt })
          .from(orders)
          .where(or(ilike(orders.reference, pattern), ilike(orders.trackingNumber, pattern)))
          .limit(limit),
        db
          .select({ id: customers.id, firstName: customers.firstName, lastName: customers.lastName, email: customers.email, company: customers.company })
          .from(customers)
          .where(or(ilike(customers.email, pattern), ilike(customers.firstName, pattern), ilike(customers.lastName, pattern), ilike(customers.company, pattern)))
          .limit(limit),
        db
          .select({ id: attributeValues.id, groupId: attributeValues.groupId, name: attributeValues.name, colorHex: attributeValues.colorHex })
          .from(attributeValues)
          .where(ilike(attributeValues.name, pattern))
          .limit(limit),
      ]);

      res.json({
        products: prodRows.map((p) => ({
          id: p.id,
          sku: p.sku,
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
  router.get('/accounting/overview', async (_req, res) => {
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
      ] = await Promise.all([
        db.select().from(modules).where(eq(modules.code, 'ebp_accounting')).limit(1),
        db.select().from(accountingAccounts).orderBy(asc(accountingAccounts.accountNumber)),
        db.select().from(accountingJournals).orderBy(asc(accountingJournals.code)),
        db.select().from(accountingDocuments).orderBy(desc(accountingDocuments.createdAt)).limit(300),
        db.select().from(accountingEntries).orderBy(desc(accountingEntries.entryDate), desc(accountingEntries.id)).limit(1000),
        db.select().from(accountingBankStatements).orderBy(desc(accountingBankStatements.createdAt)).limit(100),
        db.select().from(accountingBankLines).orderBy(desc(accountingBankLines.txDate), asc(accountingBankLines.id)).limit(1500),
        db.select().from(accountingExportLogs).orderBy(desc(accountingExportLogs.createdAt)).limit(150),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, 'ebp_accounting')).orderBy(asc(moduleMappings.id)),
      ]);

      // KPIs & French CA3 VAT summary
      let totalSalesHt = 0;
      let totalPurchasesHt = 0;
      let vatCollected = 0;
      let vatDeductible = 0;
      let totalDebit = 0;
      let totalCredit = 0;
      let pointedCount = 0;
      const vatByRate: Record<string, { rate: number; baseHt: number; vatCollected: number; vatDeductible: number }> = {};

      for (const e of entries) {
        totalDebit += Number(e.debit || 0);
        totalCredit += Number(e.credit || 0);
        if (e.isPointed) pointedCount++;
        const acc = e.accountNumber || '';
        const rateKey = String(Number(e.vatRate || 0));
        if (acc.startsWith('70')) {
          const ht = Number(e.credit || 0) - Number(e.debit || 0);
          totalSalesHt += ht;
          if (!vatByRate[rateKey]) vatByRate[rateKey] = { rate: Number(e.vatRate || 0), baseHt: 0, vatCollected: 0, vatDeductible: 0 };
          vatByRate[rateKey].baseHt += ht;
        } else if (acc.startsWith('60') || acc.startsWith('61') || acc.startsWith('62')) {
          totalPurchasesHt += Number(e.debit || 0) - Number(e.credit || 0);
        } else if (acc.startsWith('4457')) {
          const v = Number(e.credit || 0) - Number(e.debit || 0);
          vatCollected += v;
          if (!vatByRate[rateKey]) vatByRate[rateKey] = { rate: Number(e.vatRate || 0), baseHt: 0, vatCollected: 0, vatDeductible: 0 };
          vatByRate[rateKey].vatCollected += v;
        } else if (acc.startsWith('4456')) {
          const v = Number(e.debit || 0) - Number(e.credit || 0);
          vatDeductible += v;
          if (!vatByRate[rateKey]) vatByRate[rateKey] = { rate: Number(e.vatRate || 0), baseHt: 0, vatCollected: 0, vatDeductible: 0 };
          vatByRate[rateKey].vatDeductible += v;
        }
      }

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
        summary: {
          totalSalesHt: Math.round(totalSalesHt * 100) / 100,
          totalPurchasesHt: Math.round(totalPurchasesHt * 100) / 100,
          vatCollected: Math.round(vatCollected * 100) / 100,
          vatDeductible: Math.round(vatDeductible * 100) / 100,
          vatNetDue: Math.round((vatCollected - vatDeductible) * 100) / 100,
          totalDebit: Math.round(totalDebit * 100) / 100,
          totalCredit: Math.round(totalCredit * 100) / 100,
          isBalanced: Math.abs(totalDebit - totalCredit) < 0.02,
          entryCount: entries.length,
          pointedCount,
          unpointedCount: entries.length - pointedCount,
          docsPendingValidation: docs.filter((d) => d.status === 'a_valider').length,
          bankLinesUnpointed: bankLines.filter((l) => !l.isPointed).length,
          vatByRate: Object.values(vatByRate).sort((a, b) => b.rate - a.rate),
        },
      });
    } catch (e) {
      console.error('Accounting overview error:', e);
      res.status(500).json({ error: 'Erreur chargement du module Comptabilité EBP.' });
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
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

  // Entries CRUD & Pointage / Lettrage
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const s = entrySchema.safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Écriture comptable invalide.' });
    try {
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

  router.put('/accounting/entries/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    const s = entrySchema.partial().safeParse(req.body);
    if (!s.success) return res.status(400).json({ error: 'Données invalides.' });
    try {
      const [row] = await db.update(accountingEntries).set(s.data).where(eq(accountingEntries.id, id)).returning();
      if (!row) return res.status(404).json({ error: 'Écriture introuvable.' });
      res.json(row);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur modification écriture.' });
    }
  });

  router.post('/accounting/entries/:id/point', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID invalide.' });
    try {
      await db.delete(accountingEntries).where(eq(accountingEntries.id, id));
      res.json({ deleted: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur suppression écriture.' });
    }
  });

  // Auto-generate balanced VE entries from Orders using EBP mappings
  router.post('/accounting/entries/sync-orders', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
    try {
      const [allOrders, existingEntries, ebpMappings] = await Promise.all([
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(500),
        db.select({ orderId: accountingEntries.orderId }).from(accountingEntries),
        db.select().from(moduleMappings).where(eq(moduleMappings.moduleCode, 'ebp_accounting')),
      ]);
      const alreadySynced = new Set(existingEntries.map((e) => e.orderId).filter(Boolean));
      const mapGet = (key: string, fallback: string) =>
        ebpMappings.find((m) => m.localKey === key && m.isActive)?.remoteKey || fallback;

      const clientAcc = mapGet('client_default', '411000');
      const salesAcc20 = mapGet('sale_vat_20', '707100');
      const shippingAcc = mapGet('shipping_revenue', '708500');
      const vatAcc20 = mapGet('vat_collected_20', '445712');

      let createdOrders = 0;
      let createdLines = 0;
      const actor = getActorName(req);

      for (const ord of allOrders) {
        if (alreadySynced.has(ord.id)) continue;
        const totalTtc = Math.round(Number(ord.totalTtc || 0) * 100) / 100;
        if (totalTtc <= 0) continue;
        const shippingHt = Math.round(Number(ord.shippingHt || 0) * 100) / 100;
        const goodsHt = Math.max(0, Math.round(Number(ord.subtotalHt || totalTtc / 1.2 - shippingHt) * 100) / 100);
        const vatAmount = Math.max(0, Math.round((totalTtc - goodsHt - shippingHt) * 100) / 100);
        const entryDate = (ord.createdAt ? new Date(ord.createdAt) : new Date()).toISOString().slice(0, 10);
        const pieceNum = `VE-${ord.reference}`;

        const lines = [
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
          {
            entryNumber: pieceNum,
            journalCode: 'VE',
            entryDate,
            accountNumber: salesAcc20,
            accountLabel: 'Ventes marchandises 20%',
            auxiliaryAccount: '',
            label: `Produits HT ${ord.reference}`,
            pieceRef: ord.reference,
            debit: 0,
            credit: goodsHt,
            vatRate: 20,
            orderId: ord.id,
            status: 'valide',
            createdBy: actor,
          },
        ];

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

        if (vatAmount > 0) {
          lines.push({
            entryNumber: pieceNum,
            journalCode: 'VE',
            entryDate,
            accountNumber: vatAcc20,
            accountLabel: 'TVA collectée 20%',
            auxiliaryAccount: '',
            label: `TVA 20% ${ord.reference}`,
            pieceRef: ord.reference,
            debit: 0,
            credit: vatAmount,
            vatRate: 20,
            orderId: ord.id,
            status: 'valide',
            createdBy: actor,
          });
        }

        await db.insert(accountingEntries).values(lines);
        createdOrders++;
        createdLines += lines.length;
      }

      await logEmployeeAction(req, 'sync', 'accounting_entries', `Synchronisation commandes -> Compta EBP : ${createdOrders} commande(s), ${createdLines} lignes`);
      res.json({ createdOrders, createdLines });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Erreur synchronisation des commandes en comptabilité.' });
    }
  });

  // Accounting Documents (Scan IA optionnel + manuel)
  router.post('/accounting/documents/scan-ai', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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

      const ai = new GoogleGenAI({ apiKey });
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

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts }],
      });
      await recordAiUsage('accounting_ocr', 'gemini-2.5-flash', response, (req as any)?.employee?.email || 'admin');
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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

  router.delete('/accounting/bank-statements/:id', async (req: AuthRequest, res) => {
    if (!enforcePermission(req, res, 'settings', 'delete')) return;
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
    if (!enforcePermission(req, res, 'settings', 'read')) return;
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
    if (!enforcePermission(req, res, 'settings', 'read')) return;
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
    if (!enforcePermission(req, res, 'settings', 'read')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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
    if (!enforcePermission(req, res, 'settings', 'write')) return;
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

  return router;
}
