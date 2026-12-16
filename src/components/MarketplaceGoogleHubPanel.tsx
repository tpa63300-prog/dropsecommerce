import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  FolderTree,
  Ban,
  Link2,
  Sparkles,
  RefreshCw,
  ShoppingCart,
  Save,
  Plus,
  Trash2,
  Wand2,
  CheckCircle2,
  AlertTriangle,
  Play,
  Globe,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ErpModule } from '../types/erp.ts';

interface Props {
  initialModule: ErpModule;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

type HubTab =
  | 'auth'
  | 'categories'
  | 'sku_blacklist'
  | 'other_matchings'
  | 'export_rules'
  | 'update_rules'
  | 'order_rules';

export interface MarketplaceExportRule {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  categoryId: number | null;
  minPriceTtc: number;
  maxPriceTtc: number;
  commissionPercent: number;
  fixedMarkupEur: number;
  includeShippingEur: number;
  rounding: 'none' | '0.90' | '0.99' | 'integer';
  requireEan: boolean;
  requireMpn: boolean;
  titlePrefix: string;
  titleSuffix: string;
}

export interface MarketplaceUpdateRule {
  id: string;
  name: string;
  enabled: boolean;
  syncStock: boolean;
  syncPrice: boolean;
  syncContent: boolean;
  safetyBufferStock: number;
  minStockToPublish: number;
  autoDeactivateOnOos: boolean;
  minMarginPercentAlert: number;
  frequencyMinutes: number;
}

export interface MarketplaceOrderRules {
  autoImportOrders: boolean;
  defaultStatusCode: string;
  autoPushTracking: boolean;
  autoUploadInvoicePdf: boolean;
  syncCancellationsAndRefunds: boolean;
  importFbaOrFulfilledOrders: boolean;
  orderNumberPrefix: string;
}

export interface MarketplaceHubConfig {
  apiEndpoint?: string;
  merchantId?: string;
  marketplaceId?: string;
  apiKey?: string;
  apiSecret?: string;
  channelCurrency?: string;
  channelCountry?: string;
  sandboxMode?: boolean;
  categoryTaxonomyMappings?: Record<string, string>;
  blacklistedCategoryIds?: number[];
  blacklistedSkus?: string[];
  blacklistedKeywords?: string[];
  blacklistedBrandIds?: number[];
  minStockExclude?: number;
  minPriceExclude?: number;
  brandMappings?: Record<string, string>;
  carrierMappings?: Record<string, string>;
  warrantyMappings?: Record<string, string>;
  conditionMappings?: Record<string, string>;
  orderStatusMappings?: Record<string, string>;
  exportRules?: MarketplaceExportRule[];
  updateRules?: MarketplaceUpdateRule[];
  orderRules?: MarketplaceOrderRules;
}

const DEFAULT_TAXONOMY_HINTS = [
  'Électronique > Accessoires mobiles & Chargeurs (264)',
  'Électronique > Audio > Casques & Écouteurs (505771)',
  'Maison & Jardin > Éclairage > Lampes de bureau (2436)',
  'Électronique > Montres connectées (201)',
  'Informatique > Périphériques & Hubs USB (308)',
  'Maison & Jardin > Maison connectée & Domotique (5181)',
  'Auto & Moto > Accessoires Habitacle (888)',
];

function isMarketplaceOrGoogleModule(mod: ErpModule): boolean {
  if (mod.category === 'marketplace_connector') return true;
  const code = (mod.code || '').toLowerCase();
  return code.includes('google') && code !== 'google_ads_center';
}

function createDefaultExportRule(label: string): MarketplaceExportRule {
  return {
    id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `Règle standard ${label}`,
    enabled: true,
    priority: 10,
    categoryId: null,
    minPriceTtc: 0,
    maxPriceTtc: 99999,
    commissionPercent: 15,
    fixedMarkupEur: 0,
    includeShippingEur: 0,
    rounding: '0.90',
    requireEan: true,
    requireMpn: false,
    titlePrefix: '',
    titleSuffix: '',
  };
}

function createDefaultUpdateRule(): MarketplaceUpdateRule {
  return {
    id: `upd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: 'Synchronisation quotidienne Stocks & Prix',
    enabled: true,
    syncStock: true,
    syncPrice: true,
    syncContent: false,
    safetyBufferStock: 2,
    minStockToPublish: 1,
    autoDeactivateOnOos: true,
    minMarginPercentAlert: 12,
    frequencyMinutes: 30,
  };
}

function createDefaultOrderRules(prefix: string): MarketplaceOrderRules {
  return {
    autoImportOrders: true,
    defaultStatusCode: 'paid',
    autoPushTracking: true,
    autoUploadInvoicePdf: true,
    syncCancellationsAndRefunds: true,
    importFbaOrFulfilledOrders: false,
    orderNumberPrefix: `${prefix}-`,
  };
}

export const MarketplaceGoogleHubPanel: React.FC<Props> = ({
  initialModule,
  data,
  onRefresh,
  onToast,
  canWrite,
}) => {
  const activeChannelModules = useMemo(
    () => (data.modules || []).filter((m) => m.isEnabled && isMarketplaceOrGoogleModule(m)),
    [data.modules]
  );

  const [selectedCode, setSelectedCode] = useState<string>(initialModule.code);
  const [activeTab, setActiveTab] = useState<HubTab>('auth');
  const [saving, setSaving] = useState(false);
  const [runningSync, setRunningSync] = useState(false);

  const [cfg, setCfg] = useState<MarketplaceHubConfig>({});
  const [newSkuInput, setNewSkuInput] = useState('');
  const [newKeywordInput, setNewKeywordInput] = useState('');

  useEffect(() => {
    setSelectedCode(initialModule.code);
  }, [initialModule.code]);

  const currentMod = useMemo(
    () => activeChannelModules.find((m) => m.code === selectedCode) || initialModule,
    [activeChannelModules, selectedCode, initialModule]
  );

  const isGoogleChannel = currentMod.code.toLowerCase().includes('google');

  useEffect(() => {
    const raw = (currentMod.config || {}) as MarketplaceHubConfig;
    const prefix = currentMod.code.slice(0, 3).toUpperCase();
    setCfg({
      apiEndpoint:
        raw.apiEndpoint ||
        (isGoogleChannel
          ? 'https://shoppingcontent.googleapis.com/content/v2.1'
          : `https://api.${currentMod.code.split('_')[0]}.com/v2`),
      merchantId: raw.merchantId || '',
      marketplaceId: raw.marketplaceId || (isGoogleChannel ? 'FR-GOOGLE' : 'A13V1IB3VIYZZH'),
      apiKey: raw.apiKey || '',
      apiSecret: raw.apiSecret || '',
      channelCurrency: raw.channelCurrency || 'EUR',
      channelCountry: raw.channelCountry || 'FR',
      sandboxMode: Boolean(raw.sandboxMode),
      categoryTaxonomyMappings: raw.categoryTaxonomyMappings || {},
      blacklistedCategoryIds: raw.blacklistedCategoryIds || [],
      blacklistedSkus: raw.blacklistedSkus || [],
      blacklistedKeywords: raw.blacklistedKeywords || ['brouillon', 'test', 'interdit'],
      blacklistedBrandIds: raw.blacklistedBrandIds || [],
      minStockExclude: Number(raw.minStockExclude ?? 1),
      minPriceExclude: Number(raw.minPriceExclude ?? 0),
      brandMappings: raw.brandMappings || {},
      carrierMappings: raw.carrierMappings || {},
      warrantyMappings: raw.warrantyMappings || {},
      conditionMappings: raw.conditionMappings || {},
      orderStatusMappings: raw.orderStatusMappings || {},
      exportRules:
        Array.isArray(raw.exportRules) && raw.exportRules.length > 0
          ? raw.exportRules
          : [createDefaultExportRule(currentMod.name)],
      updateRules:
        Array.isArray(raw.updateRules) && raw.updateRules.length > 0
          ? raw.updateRules
          : [createDefaultUpdateRule()],
      orderRules: {
        ...createDefaultOrderRules(prefix),
        ...(raw.orderRules || {}),
      },
    });
  }, [currentMod.code, currentMod.config, currentMod.name, isGoogleChannel]);

  const handleSave = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch(`/api/modules/${currentMod.code}/config`, {
        method: 'PUT',
        body: JSON.stringify({ config: { ...(currentMod.config || {}), ...cfg } }),
      });
      onToast(`Configuration complète enregistrée pour ${currentMod.name}.`, 'success');
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur lors de la sauvegarde du canal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunSyncAction = async (action: string) => {
    setRunningSync(true);
    try {
      const res = await apiFetch<{ message?: string }>(`/api/modules/${currentMod.code}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      onToast(res?.message || `Action ${action} exécutée sur ${currentMod.name}.`, 'success');
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur lors de la synchronisation.', 'error');
    } finally {
      setRunningSync(false);
    }
  };

  const handleAutoMatchAll = () => {
    const nextCats = { ...(cfg.categoryTaxonomyMappings || {}) };
    (data.categories || []).forEach((cat, idx) => {
      if (!nextCats[String(cat.id)]) {
        nextCats[String(cat.id)] = DEFAULT_TAXONOMY_HINTS[idx % DEFAULT_TAXONOMY_HINTS.length];
      }
    });
    const nextConds = { ...(cfg.conditionMappings || {}) };
    (data.productConditions || []).forEach((c) => {
      if (!nextConds[String(c.id)]) {
        nextConds[String(c.id)] = isGoogleChannel ? c.googleCondition || 'new' : c.marketplaceCode || 'NEW';
      }
    });
    const nextCarriers = { ...(cfg.carrierMappings || {}) };
    (data.carriers || []).forEach((cr) => {
      if (!nextCarriers[String(cr.id)]) {
        nextCarriers[String(cr.id)] = cr.name.toUpperCase().replace(/\s+/g, '_');
      }
    });
    setCfg((prev) => ({
      ...prev,
      categoryTaxonomyMappings: nextCats,
      conditionMappings: nextConds,
      carrierMappings: nextCarriers,
    }));
    onToast('Matching automatique proposé pour les catégories, états et transporteurs. Pensez à enregistrer.', 'success');
  };

  const tabs: Array<{ id: HubTab; label: string; icon: React.ReactNode }> = [
    { id: 'auth', label: 'Authentification API & Flux', icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'categories', label: 'Matching Catégories', icon: <FolderTree className="w-3.5 h-3.5" /> },
    { id: 'sku_blacklist', label: 'SKU & Exclusions (Blacklist)', icon: <Ban className="w-3.5 h-3.5" /> },
    { id: 'other_matchings', label: 'Autres Matchings', icon: <Link2 className="w-3.5 h-3.5" /> },
    { id: 'export_rules', label: 'Règles Création & Export', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'update_rules', label: 'Règles MAJ Stocks & Prix', icon: <RefreshCw className="w-3.5 h-3.5" /> },
    { id: 'order_rules', label: 'Règles Commandes & Retours', icon: <ShoppingCart className="w-3.5 h-3.5" /> },
  ];

  const eligibleProductsCount = useMemo(() => {
    const blackCatSet = new Set(cfg.blacklistedCategoryIds || []);
    const blackBrandSet = new Set(cfg.blacklistedBrandIds || []);
    const blackSkuSet = new Set((cfg.blacklistedSkus || []).map((s) => s.trim().toLowerCase()));
    const minStock = Number(cfg.minStockExclude ?? 0);
    const minPrice = Number(cfg.minPriceExclude ?? 0);
    return (data.products || []).filter((p) => {
      if (!p.isActive || p.isDraft) return false;
      if (p.categoryId && blackCatSet.has(p.categoryId)) return false;
      if (p.brandId && blackBrandSet.has(p.brandId)) return false;
      if (blackSkuSet.has(p.sku.toLowerCase())) return false;
      const totalStock = (p.internalStock || 0) + Math.max(0, (p.virtualStock || 0) - (p.bufferStock || 0));
      if (totalStock < minStock) return false;
      if ((p.salePriceTtc || 0) < minPrice) return false;
      return true;
    }).length;
  }, [data.products, cfg]);

  return (
    <div className="space-y-3">
      {/* Bandeau sélecteur de canal Marketplace / Google actif — compact 1 ligne */}
      <div className="bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            <Globe className="w-3.5 h-3.5 text-blue-700" />
            <span>Canal :</span>
          </div>
          <select
            value={currentMod.code}
            onChange={(e) => setSelectedCode(e.target.value)}
            className="px-2.5 py-1 text-xs font-bold border border-slate-300 rounded-md bg-white text-slate-900 min-w-[210px]"
          >
            {activeChannelModules.map((m) => (
              <option key={m.code} value={m.code}>
                {m.name} ({m.category === 'marketplace_connector' ? 'Marketplace' : 'Google'})
              </option>
            ))}
          </select>
          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 inline-flex items-center gap-1">
            <TrendingUp className="w-3 h-3" />
            {eligibleProductsCount} éligible(s)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={runningSync}
            onClick={() => handleRunSyncAction('sync_offers')}
            className="px-2.5 py-1.5 text-xs font-bold border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningSync ? 'Synchro...' : 'Tester & Synchroniser'}</span>
          </button>
          <button
            type="button"
            disabled={saving || !canWrite}
            onClick={handleSave}
            className="px-3.5 py-1.5 text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white border border-blue-900 rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Enregistrement...' : 'Enregistrer'}</span>
          </button>
        </div>
      </div>

      {/* Sous-onglets du cockpit Marketplace / Google avec fort contraste actif */}
      <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-lg border border-slate-300">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                active
                  ? 'bg-slate-900 text-white border-2 border-slate-950 shadow-sm ring-2 ring-slate-900/20'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:border-slate-500 hover:text-slate-950'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. AUTHENTIFICATION API & FLUX */}
      {activeTab === 'auth' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Connexion API &amp; Identifiants — {currentMod.name}
              </h3>
              <p className="text-xs text-slate-500">
                Renseignez vos clés API vendeur, identifiants Merchant / Seller et paramètres de zone.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(cfg.sandboxMode)}
                onChange={(e) => setCfg((prev) => ({ ...prev, sandboxMode: e.target.checked }))}
              />
              <span>Mode Sandbox (Test)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Endpoint API / URL Flux</label>
              <input
                type="text"
                value={cfg.apiEndpoint || ''}
                onChange={(e) => setCfg((prev) => ({ ...prev, apiEndpoint: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {isGoogleChannel ? 'Merchant Center / Ads Account ID' : 'Seller ID / Identifiant Boutique'}
              </label>
              <input
                type="text"
                value={cfg.merchantId || ''}
                onChange={(e) => setCfg((prev) => ({ ...prev, merchantId: e.target.value }))}
                placeholder="ex: 123456789"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Clé API / Client ID</label>
              <input
                type="text"
                value={cfg.apiKey || ''}
                onChange={(e) => setCfg((prev) => ({ ...prev, apiKey: e.target.value }))}
                placeholder="Clé API vendeur..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Secret API / Refresh Token</label>
              <input
                type="password"
                value={cfg.apiSecret || ''}
                onChange={(e) => setCfg((prev) => ({ ...prev, apiSecret: e.target.value }))}
                placeholder="••••••••••••"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Code Marketplace / Pays cible</label>
              <input
                type="text"
                value={cfg.marketplaceId || ''}
                onChange={(e) => setCfg((prev) => ({ ...prev, marketplaceId: e.target.value }))}
                placeholder="ex: FR / A13V1IB3VIYZZH"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Devise</label>
                <select
                  value={cfg.channelCurrency || 'EUR'}
                  onChange={(e) => setCfg((prev) => ({ ...prev, channelCurrency: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="CHF">CHF</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pays</label>
                <select
                  value={cfg.channelCountry || 'FR'}
                  onChange={(e) => setCfg((prev) => ({ ...prev, channelCountry: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="FR">France (FR)</option>
                  <option value="BE">Belgique (BE)</option>
                  <option value="DE">Allemagne (DE)</option>
                  <option value="ES">Espagne (ES)</option>
                  <option value="IT">Italie (IT)</option>
                  <option value="NL">Pays-Bas (NL)</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. MATCHING CATÉGORIES & BLACKLIST CATÉGORIES */}
      {activeTab === 'categories' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Matching des Catégories Boutique → {currentMod.name}
              </h3>
              <p className="text-xs text-slate-500">
                Associez chaque catégorie de votre boutique à la taxonomie cible et excluez les catégories à ne pas exporter.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAutoMatchAll}
              className="px-3 py-1.5 text-xs font-semibold bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Auto-matcher les taxonomies</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Catégorie boutique</th>
                  <th className="py-2.5 px-3">Catégorie / ID Taxonomie {currentMod.name}</th>
                  <th className="py-2.5 px-3 text-center">Exclure de l’export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.categories || []).map((cat) => {
                  const isBlacklisted = (cfg.blacklistedCategoryIds || []).includes(cat.id);
                  return (
                    <tr key={cat.id} className={isBlacklisted ? 'bg-red-50/50' : 'hover:bg-slate-50'}>
                      <td className="py-2 px-3 font-semibold text-slate-900">
                        {cat.parentId ? `↳ ${cat.name}` : cat.name}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          disabled={isBlacklisted}
                          value={cfg.categoryTaxonomyMappings?.[String(cat.id)] || ''}
                          onChange={(e) =>
                            setCfg((prev) => ({
                              ...prev,
                              categoryTaxonomyMappings: {
                                ...(prev.categoryTaxonomyMappings || {}),
                                [String(cat.id)]: e.target.value,
                              },
                            }))
                          }
                          placeholder="ex: Électronique > Accessoires (264)"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs disabled:bg-slate-100"
                        />
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isBlacklisted}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setCfg((prev) => {
                              const list = new Set(prev.blacklistedCategoryIds || []);
                              if (checked) list.add(cat.id);
                              else list.delete(cat.id);
                              return { ...prev, blacklistedCategoryIds: Array.from(list) };
                            });
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. SKU, MARQUES & MOTS-CLÉS BANNIS */}
      {activeTab === 'sku_blacklist' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Exclusions &amp; Listes noires à l’export</h3>
            <p className="text-xs text-slate-500">
              Empêchez l’export de certains SKU, marques protégées, mots-clés ou produits sous un seuil de stock/prix.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Stock minimum requis pour exporter</label>
              <input
                type="number"
                min={0}
                value={cfg.minStockExclude ?? 1}
                onChange={(e) => setCfg((prev) => ({ ...prev, minStockExclude: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Prix TTC minimum pour exporter (€)</label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={cfg.minPriceExclude ?? 0}
                onChange={(e) => setCfg((prev) => ({ ...prev, minPriceExclude: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>

          {/* SKU blacklistés */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-800">SKU bannis de {currentMod.name}</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSkuInput}
                onChange={(e) => setNewSkuInput(e.target.value)}
                placeholder="Ex: SKU-001, SKU-002..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  const items = newSkuInput
                    .split(/[\n,;]+/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (items.length === 0) return;
                  setCfg((prev) => ({
                    ...prev,
                    blacklistedSkus: Array.from(new Set([...(prev.blacklistedSkus || []), ...items])),
                  }));
                  setNewSkuInput('');
                }}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Bannir SKU
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(cfg.blacklistedSkus || []).map((sku) => (
                <span
                  key={sku}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-red-50 border border-red-200 text-red-800 text-xs font-mono"
                >
                  {sku}
                  <button
                    type="button"
                    onClick={() =>
                      setCfg((prev) => ({
                        ...prev,
                        blacklistedSkus: (prev.blacklistedSkus || []).filter((x) => x !== sku),
                      }))
                    }
                    className="text-red-500 hover:text-red-800 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {(cfg.blacklistedSkus || []).length === 0 && (
                <span className="text-xs text-slate-400">Aucun SKU exclu pour le moment.</span>
              )}
            </div>
          </div>

          {/* Mots-clés bannis */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-800">Mots-clés interdits dans le titre / fiche</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newKeywordInput}
                onChange={(e) => setNewKeywordInput(e.target.value)}
                placeholder="Ex: copie, test, interdit..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
              <button
                type="button"
                onClick={() => {
                  const kw = newKeywordInput.trim();
                  if (!kw) return;
                  setCfg((prev) => ({
                    ...prev,
                    blacklistedKeywords: Array.from(new Set([...(prev.blacklistedKeywords || []), kw])),
                  }));
                  setNewKeywordInput('');
                }}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(cfg.blacklistedKeywords || []).map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 border border-slate-300 text-slate-800 text-xs"
                >
                  {kw}
                  <button
                    type="button"
                    onClick={() =>
                      setCfg((prev) => ({
                        ...prev,
                        blacklistedKeywords: (prev.blacklistedKeywords || []).filter((x) => x !== kw),
                      }))
                    }
                    className="text-slate-500 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Marques exclues */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-800">Marques exclues de ce canal</label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {(data.brands || []).map((b) => {
                const blocked = (cfg.blacklistedBrandIds || []).includes(b.id);
                return (
                  <label
                    key={b.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer ${
                      blocked ? 'bg-red-50 border-red-200 text-red-900 font-semibold' : 'bg-white border-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={blocked}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setCfg((prev) => {
                          const s = new Set(prev.blacklistedBrandIds || []);
                          if (checked) s.add(b.id);
                          else s.delete(b.id);
                          return { ...prev, blacklistedBrandIds: Array.from(s) };
                        });
                      }}
                    />
                    <span className="truncate">{b.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. AUTRES MATCHINGS (ÉTATS, GARANTIES, TRANSPORTEURS, MARQUES) */}
      {activeTab === 'other_matchings' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Matching des États du produit (Neuf / Reconditionné / Occasion)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {(data.productConditions || []).map((cond) => (
                <div key={cond.id} className="flex items-center justify-between gap-2 p-2.5 border border-slate-200 rounded-md">
                  <span className="font-semibold text-slate-800 truncate">{cond.name}</span>
                  <input
                    type="text"
                    value={cfg.conditionMappings?.[String(cond.id)] || ''}
                    onChange={(e) =>
                      setCfg((prev) => ({
                        ...prev,
                        conditionMappings: { ...(prev.conditionMappings || {}), [String(cond.id)]: e.target.value },
                      }))
                    }
                    placeholder={isGoogleChannel ? cond.googleCondition || 'new' : cond.marketplaceCode || 'NEW'}
                    className="w-44 px-2 py-1 border border-slate-300 rounded font-mono text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Matching des Garanties commerciales</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {(data.productWarranties || []).map((w) => (
                <div key={w.id} className="flex items-center justify-between gap-2 p-2.5 border border-slate-200 rounded-md">
                  <span className="font-semibold text-slate-800 truncate">{w.name}</span>
                  <input
                    type="text"
                    value={cfg.warrantyMappings?.[String(w.id)] || ''}
                    onChange={(e) =>
                      setCfg((prev) => ({
                        ...prev,
                        warrantyMappings: { ...(prev.warrantyMappings || {}), [String(w.id)]: e.target.value },
                      }))
                    }
                    placeholder={`${w.durationMonths} mois`}
                    className="w-44 px-2 py-1 border border-slate-300 rounded text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Matching des Transporteurs (Remontée suivi colis)</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {(data.carriers || []).map((cr) => (
                <div key={cr.id} className="flex items-center justify-between gap-2 p-2.5 border border-slate-200 rounded-md">
                  <span className="font-semibold text-slate-800 truncate">{cr.name}</span>
                  <input
                    type="text"
                    value={cfg.carrierMappings?.[String(cr.id)] || ''}
                    onChange={(e) =>
                      setCfg((prev) => ({
                        ...prev,
                        carrierMappings: { ...(prev.carrierMappings || {}), [String(cr.id)]: e.target.value },
                      }))
                    }
                    placeholder="Code transporteur canal..."
                    className="w-44 px-2 py-1 border border-slate-300 rounded font-mono text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. RÈGLES CRÉATION & EXPORT PRODUITS */}
      {activeTab === 'export_rules' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Règles de Création &amp; Tarification Export</h3>
              <p className="text-xs text-slate-500">
                Définissez vos commissions marketplace, majorations, arrondis et exigences EAN/MPN lors de l’export.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setCfg((prev) => ({
                  ...prev,
                  exportRules: [...(prev.exportRules || []), createDefaultExportRule(currentMod.name)],
                }))
              }
              className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Ajouter une règle export
            </button>
          </div>

          <div className="space-y-3">
            {(cfg.exportRules || []).map((rule, idx) => (
              <div key={rule.id} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, enabled: e.target.checked };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                    />
                    <input
                      type="text"
                      value={rule.name}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, name: e.target.value };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                      className="px-2.5 py-1 text-xs font-bold border border-slate-300 rounded bg-white"
                    />
                  </div>
                  {(cfg.exportRules || []).length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCfg((prev) => ({
                          ...prev,
                          exportRules: (prev.exportRules || []).filter((r) => r.id !== rule.id),
                        }))
                      }
                      className="text-red-600 hover:text-red-800 text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Supprimer
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Commission / Majoration (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={rule.commissionPercent}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, commissionPercent: Number(e.target.value) || 0 };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Majoration fixe (€)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={rule.fixedMarkupEur}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, fixedMarkupEur: Number(e.target.value) || 0 };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Port inclus (€)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={rule.includeShippingEur}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, includeShippingEur: Number(e.target.value) || 0 };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Arrondi prix</label>
                    <select
                      value={rule.rounding}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, rounding: e.target.value as MarketplaceExportRule['rounding'] };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="none">Aucun</option>
                      <option value="0.90">Finir en .90</option>
                      <option value="0.99">Finir en .99</option>
                      <option value="integer">Entier supérieur</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.requireEan}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, requireEan: e.target.checked };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                    />
                    <span>Exiger un code EAN-13 valide</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.requireMpn}
                      onChange={(e) => {
                        const next = [...(cfg.exportRules || [])];
                        next[idx] = { ...rule, requireMpn: e.target.checked };
                        setCfg((prev) => ({ ...prev, exportRules: next }));
                      }}
                    />
                    <span>Exiger le Code Fabricant (MPN)</span>
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. RÈGLES MAJ STOCKS & PRIX */}
      {activeTab === 'update_rules' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Règles de Mise à jour automatique Stocks &amp; Prix</h3>
          {(cfg.updateRules || []).map((u, idx) => (
            <div key={u.id} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={u.syncStock}
                    onChange={(e) => {
                      const next = [...(cfg.updateRules || [])];
                      next[idx] = { ...u, syncStock: e.target.checked };
                      setCfg((prev) => ({ ...prev, updateRules: next }));
                    }}
                  />
                  <span>Synchroniser les stocks</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={u.syncPrice}
                    onChange={(e) => {
                      const next = [...(cfg.updateRules || [])];
                      next[idx] = { ...u, syncPrice: e.target.checked };
                      setCfg((prev) => ({ ...prev, updateRules: next }));
                    }}
                  />
                  <span>Synchroniser les prix</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={u.autoDeactivateOnOos}
                    onChange={(e) => {
                      const next = [...(cfg.updateRules || [])];
                      next[idx] = { ...u, autoDeactivateOnOos: e.target.checked };
                      setCfg((prev) => ({ ...prev, updateRules: next }));
                    }}
                  />
                  <span>Mettre l’offre hors ligne automatiquement en cas de rupture</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Stock tampon sécurité</label>
                  <input
                    type="number"
                    min={0}
                    value={u.safetyBufferStock}
                    onChange={(e) => {
                      const next = [...(cfg.updateRules || [])];
                      next[idx] = { ...u, safetyBufferStock: Number(e.target.value) || 0 };
                      setCfg((prev) => ({ ...prev, updateRules: next }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Alerte marge minimale (%)</label>
                  <input
                    type="number"
                    min={0}
                    value={u.minMarginPercentAlert}
                    onChange={(e) => {
                      const next = [...(cfg.updateRules || [])];
                      next[idx] = { ...u, minMarginPercentAlert: Number(e.target.value) || 0 };
                      setCfg((prev) => ({ ...prev, updateRules: next }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Fréquence CRON (minutes)</label>
                  <input
                    type="number"
                    min={5}
                    value={u.frequencyMinutes}
                    onChange={(e) => {
                      const next = [...(cfg.updateRules || [])];
                      next[idx] = { ...u, frequencyMinutes: Number(e.target.value) || 30 };
                      setCfg((prev) => ({ ...prev, updateRules: next }));
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 7. RÈGLES COMMANDES & RETOURS */}
      {activeTab === 'order_rules' && cfg.orderRules && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <h3 className="text-sm font-bold text-slate-900">Règles de Gestion des Commandes &amp; Suivis — {currentMod.name}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 p-3 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.orderRules.autoImportOrders}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    orderRules: { ...prev.orderRules!, autoImportOrders: e.target.checked },
                  }))
                }
              />
              <span className="font-semibold text-slate-800">Importer automatiquement les nouvelles commandes</span>
            </label>
            <label className="flex items-center gap-2 p-3 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.orderRules.autoPushTracking}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    orderRules: { ...prev.orderRules!, autoPushTracking: e.target.checked },
                  }))
                }
              />
              <span className="font-semibold text-slate-800">Remonter automatiquement les numéros de suivi colis</span>
            </label>
            <label className="flex items-center gap-2 p-3 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.orderRules.autoUploadInvoicePdf}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    orderRules: { ...prev.orderRules!, autoUploadInvoicePdf: e.target.checked },
                  }))
                }
              />
              <span className="font-semibold text-slate-800">Déposer automatiquement la facture PDF client</span>
            </label>
            <label className="flex items-center gap-2 p-3 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.orderRules.syncCancellationsAndRefunds}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    orderRules: { ...prev.orderRules!, syncCancellationsAndRefunds: e.target.checked },
                  }))
                }
              />
              <span className="font-semibold text-slate-800">Synchroniser les annulations, retours &amp; avoirs</span>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Préfixe numéro de commande</label>
              <input
                type="text"
                value={cfg.orderRules.orderNumberPrefix}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    orderRules: { ...prev.orderRules!, orderNumberPrefix: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Statut ERP à l’import</label>
              <select
                value={cfg.orderRules.defaultStatusCode}
                onChange={(e) =>
                  setCfg((prev) => ({
                    ...prev,
                    orderRules: { ...prev.orderRules!, defaultStatusCode: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                {(data.orderStatuses || []).map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2 text-emerald-900">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>
              Toutes ces règles sont appliquées par le moteur CRON et lors des synchronisations manuelles pour{' '}
              <strong>{currentMod.name}</strong>.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
