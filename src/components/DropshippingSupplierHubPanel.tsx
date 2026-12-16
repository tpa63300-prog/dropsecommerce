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
  Wallet,
  Play,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ErpModule } from '../types/erp.ts';
import { isNonEuOrChinaSupplier, sanitizeAddressForSupplierApi } from '../lib/asciiSanitizer.ts';
import {
  createDefaultCreationRule,
  createDefaultOrderRules,
  createDefaultUpdateRule,
  type SupplierCreationRule,
  type SupplierHubConfig,
  type SupplierRuleAction,
  type SupplierRuleCondition,
} from '../lib/supplierRules.ts';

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
  | 'creation_rules'
  | 'update_rules'
  | 'order_rules';

const SUPPLIER_SAMPLE_CATS = [
  'Chargeurs & Alimentation USB-C',
  'Audio Sans Fil & Écouteurs',
  'Éclairage LED & Bureau',
  'Montres Connectées & Wearables',
  'Accessoires Informatique & Hubs',
  'Maison Connectée & Domotique',
  'Accessoires Auto & Moto',
  'Câbles & Adaptateurs',
];

export const DropshippingSupplierHubPanel: React.FC<Props> = ({
  initialModule,
  data,
  onRefresh,
  onToast,
  canWrite,
}) => {
  // Liste uniquement des modules fournisseurs dropshipping ACTIVÉS
  const activeSupplierModules = useMemo(
    () => (data.modules || []).filter((m) => m.category === 'supplier_connector' && m.isEnabled),
    [data.modules]
  );

  const [selectedCode, setSelectedCode] = useState<string>(initialModule.code);
  const [activeTab, setActiveTab] = useState<HubTab>('auth');
  const [saving, setSaving] = useState(false);
  const [runningSync, setRunningSync] = useState(false);

  const currentMod = useMemo(
    () => activeSupplierModules.find((m) => m.code === selectedCode) || initialModule,
    [activeSupplierModules, selectedCode, initialModule]
  );

  const linkedSupplier = useMemo(() => {
    const byMod = (data.suppliers || []).find((s) => s.moduleCode === currentMod.code);
    if (byMod) return byMod;
    const prefix = currentMod.code.split('_')[0].toLowerCase();
    return (data.suppliers || []).find(
      (s) => s.code.toLowerCase().includes(prefix) || s.name.toLowerCase().includes(prefix)
    );
  }, [data.suppliers, currentMod]);

  const isChina = useMemo(
    () => isNonEuOrChinaSupplier(linkedSupplier || { code: currentMod.code, name: currentMod.name }),
    [linkedSupplier, currentMod]
  );

  const [cfg, setCfg] = useState<SupplierHubConfig>({});
  const [newSkuInput, setNewSkuInput] = useState('');
  const [newKeywordInput, setNewKeywordInput] = useState('');
  const [newBlackBrand, setNewBlackBrand] = useState('');
  const [newCatNameInline, setNewCatNameInline] = useState('');
  const [creatingCatFor, setCreatingCatFor] = useState<string | null>(null);

  useEffect(() => {
    const raw = (currentMod.config || {}) as SupplierHubConfig;
    const prefix = (linkedSupplier?.code || currentMod.code || 'SUP').slice(0, 4).toUpperCase();
    setCfg({
      apiEndpoint: raw.apiEndpoint || linkedSupplier?.website || 'https://api.sunsky-online.com/openapi',
      apiKey: raw.apiKey || '',
      apiSecret: raw.apiSecret || '',
      accountId: raw.accountId || '',
      supplierCurrency: raw.supplierCurrency || linkedSupplier?.currency || 'USD',
      sandboxMode: Boolean(raw.sandboxMode),
      categoryMappings: raw.categoryMappings || {},
      blacklistedCategories: raw.blacklistedCategories || [],
      blacklistedSkus: raw.blacklistedSkus || [],
      blacklistedKeywords: raw.blacklistedKeywords || ['replica', 'fake', 'copy', 'contrefacon'],
      brandMappings: raw.brandMappings || {},
      blacklistedBrands: raw.blacklistedBrands || [],
      autoCreateMissingBrands: raw.autoCreateMissingBrands !== false,
      defaultBrandId: raw.defaultBrandId ?? null,
      warrantyMappings: raw.warrantyMappings || {},
      defaultWarrantyId: raw.defaultWarrantyId ?? (data.productWarranties?.find((w) => w.isDefault)?.id ?? null),
      conditionMappings: raw.conditionMappings || {},
      defaultConditionId: raw.defaultConditionId ?? (data.productConditions?.find((c) => c.isDefault)?.id ?? null),
      carrierMappings: raw.carrierMappings || {},
      freeShippingCategoryIds: raw.freeShippingCategoryIds || [],
      creationRules:
        Array.isArray(raw.creationRules) && raw.creationRules.length > 0
          ? raw.creationRules
          : [createDefaultCreationRule(prefix)],
      updateRules:
        Array.isArray(raw.updateRules) && raw.updateRules.length > 0
          ? raw.updateRules
          : [createDefaultUpdateRule()],
      orderRules: {
        ...createDefaultOrderRules(isChina),
        ...(raw.orderRules || {}),
      },
    });
  }, [currentMod.code, currentMod.config, linkedSupplier?.id, isChina]);

  const handleSave = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch(`/api/modules/${currentMod.code}/config`, {
        method: 'PUT',
        body: JSON.stringify({ config: { ...(currentMod.config || {}), ...cfg } }),
      });
      onToast(`Paramètres complets enregistrés pour ${currentMod.name}.`, 'success');
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur sauvegarde fournisseur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoMatchAll = async () => {
    if (!linkedSupplier) {
      onToast('Aucun fournisseur rattaché trouvé pour l’auto-matching.', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ config: SupplierHubConfig }>(`/api/suppliers/${linkedSupplier.id}/auto-match`, {
        method: 'POST',
      });
      setCfg((prev) => ({ ...prev, ...(res.config || {}) }));
      onToast('Auto-matching 1-clic appliqué (Catégories, Marques, Garanties, États, Transporteurs).', 'success');
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur auto-matching.', 'error');
    }
  };

  const handleCreateInlineCategory = async (supplierCat: string) => {
    const name = newCatNameInline.trim() || supplierCat;
    try {
      const created = await apiFetch<{ id: number; name: string }>('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name, description: `Créée depuis matching ${currentMod.name}`, isActive: true }),
      });
      setCfg((prev) => ({
        ...prev,
        categoryMappings: { ...(prev.categoryMappings || {}), [supplierCat]: created.id },
      }));
      setCreatingCatFor(null);
      setNewCatNameInline('');
      onToast(`Catégorie « ${created.name} » créée et associée automatiquement.`, 'success');
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur création catégorie.', 'error');
    }
  };

  const handleRunUpdateRules = async () => {
    if (!linkedSupplier) return;
    setRunningSync(true);
    try {
      const res = await apiFetch<{ updatedCount: number }>(`/api/suppliers/${linkedSupplier.id}/sync-rules-run`, {
        method: 'POST',
      });
      onToast(`Mise à jour règles exécutée sur ${res.updatedCount} produit(s) lié(s) à ${linkedSupplier.name}.`, 'success');
      await onRefresh();
    } catch (e: any) {
      onToast(e?.message || 'Erreur exécution MAJ.', 'error');
    } finally {
      setRunningSync(false);
    }
  };

  const sampleAsciiPreview = useMemo(
    () =>
      sanitizeAddressForSupplierApi(
        {
          firstName: 'Jérôme',
          lastName: 'Lefèvre-Cœur',
          address1: '12 Résidence Château d’Été, N°4',
          city: 'Saint-Étienne-du-Rouvray',
        },
        Boolean(cfg.orderRules?.sanitizeAsciiForNonEu)
      ),
    [cfg.orderRules?.sanitizeAsciiForNonEu]
  );

  const updateCreationRule = (ruleId: string, patch: Partial<SupplierCreationRule>) => {
    setCfg((prev) => ({
      ...prev,
      creationRules: (prev.creationRules || []).map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
    }));
  };

  if (!currentMod.isEnabled) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center space-y-2">
        <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
        <div className="text-sm font-bold text-amber-900">Module fournisseur inactif</div>
        <p className="text-xs text-amber-800">
          Activez ce module fournisseur dropshipping dans le gestionnaire de Modules pour accéder à ses 7 onglets de paramétrage complet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Supplier Selector + Save sur UNE SEULE LIGNE compacte */}
      <div className="bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 whitespace-nowrap">
            Fournisseur :
          </span>
          <select
            value={selectedCode}
            onChange={(e) => setSelectedCode(e.target.value)}
            className="border border-slate-300 rounded-md px-2.5 py-1 text-xs font-bold text-slate-900 bg-white min-w-[220px]"
          >
            {activeSupplierModules.map((m) => (
              <option key={m.code} value={m.code}>
                {m.name} ({m.code})
              </option>
            ))}
          </select>
          {linkedSupplier && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                Devise : <strong className="text-slate-900">{cfg.supplierCurrency || linkedSupplier.currency}</strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                Délai : <strong className="text-slate-900">{linkedSupplier.defaultLeadTimeDays}j</strong>
              </span>
              {isChina && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-red-50 text-red-700 border border-red-200">
                  Import Chine · ASCII &amp; IOSS
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleAutoMatchAll}
            disabled={!canWrite}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-md bg-violet-50 text-violet-800 border border-violet-300 hover:bg-violet-100 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" /> Auto-Match 1-clic
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canWrite || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-md bg-blue-700 text-white border border-blue-900 hover:bg-blue-800 disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {/* 7 Sub-Tabs avec barre encadrée et fort contraste actif */}
      <div className="flex items-center gap-1.5 overflow-x-auto p-1.5 bg-slate-100 border border-slate-300 rounded-lg">
        {[
          { id: 'auth', label: '1. Auth API', icon: KeyRound },
          { id: 'categories', label: '2. Matching Catégories', icon: FolderTree },
          { id: 'sku_blacklist', label: '3. Blacklist SKU', icon: Ban },
          { id: 'other_matchings', label: '4. Autres Matchings', icon: Link2 },
          { id: 'creation_rules', label: '5. Règles de Création', icon: Sparkles },
          { id: 'update_rules', label: '6. Règles de MAJ', icon: RefreshCw },
          { id: 'order_rules', label: '7. Règles de Commande API', icon: ShoppingCart },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as HubTab)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                active
                  ? 'bg-slate-900 text-white border-2 border-slate-950 shadow-sm ring-2 ring-slate-900/20'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:border-slate-500 hover:text-slate-950'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: AUTH API */}
      {activeTab === 'auth' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Endpoint API fournisseur</label>
            <input
              type="text"
              value={cfg.apiEndpoint || ''}
              onChange={(e) => setCfg((p) => ({ ...p, apiEndpoint: e.target.value }))}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Devise fournisseur</label>
            <select
              value={cfg.supplierCurrency || 'USD'}
              onChange={(e) => setCfg((p) => ({ ...p, supplierCurrency: e.target.value }))}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white"
            >
              {(data.currencies || [{ isoCode: 'EUR', name: 'Euro' }, { isoCode: 'USD', name: 'Dollar américain' }]).map((c) => (
                <option key={c.isoCode} value={c.isoCode}>
                  {c.isoCode} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Clé API (API Key / App Key)</label>
            <input
              type="password"
              value={cfg.apiKey || ''}
              onChange={(e) => setCfg((p) => ({ ...p, apiKey: e.target.value }))}
              placeholder="Saisissez votre API Key fournisseur"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Clé Secrète (API Secret / Signature)</label>
            <input
              type="password"
              value={cfg.apiSecret || ''}
              onChange={(e) => setCfg((p) => ({ ...p, apiSecret: e.target.value }))}
              placeholder="Saisissez votre API Secret"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Identifiant Compte / Partner ID</label>
            <input
              type="text"
              value={cfg.accountId || ''}
              onChange={(e) => setCfg((p) => ({ ...p, accountId: e.target.value }))}
              placeholder="ex: SUNSKY-PRO-9921"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <label className="flex items-center gap-2.5 pt-5 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.sandboxMode)}
              onChange={(e) => setCfg((p) => ({ ...p, sandboxMode: e.target.checked }))}
            />
            Mode Sandbox / Pré-production (ne débite pas le compte fournisseur)
          </label>
        </div>
      )}

      {/* TAB 2: CATEGORY MATCHING & BLACKLIST */}
      {activeTab === 'categories' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Matching Catégories & Blacklist catégories</h3>
              <p className="text-xs text-slate-500">
                Associez chaque catégorie fournisseur à une catégorie de votre boutique, créez les catégories manquantes sur place, ou blacklistez celles à ignorer.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAutoMatchAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-violet-600 text-white hover:bg-violet-700 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" /> Auto-matcher les catégories
            </button>
          </div>

          <div className="space-y-2">
            {SUPPLIER_SAMPLE_CATS.map((supCat) => {
              const mappedId = cfg.categoryMappings?.[supCat] ?? '';
              const isBlacklisted = (cfg.blacklistedCategories || []).includes(supCat);
              return (
                <div
                  key={supCat}
                  className={`border rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 ${
                    isBlacklisted ? 'bg-red-50/50 border-red-200' : 'bg-slate-50/50 border-slate-200'
                  }`}
                >
                  <div className="min-w-[220px] flex-1">
                    <div className="text-xs font-bold text-slate-800">{supCat}</div>
                    {isBlacklisted && (
                      <span className="text-[10px] font-semibold text-red-700">Blacklistée — ignorée à l’import</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={mappedId}
                      disabled={isBlacklisted}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setCfg((prev) => {
                          const next = { ...(prev.categoryMappings || {}) };
                          if (val > 0) next[supCat] = val;
                          else delete next[supCat];
                          return { ...prev, categoryMappings: next };
                        });
                      }}
                      className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white min-w-[210px]"
                    >
                      <option value="">— Non associée —</option>
                      {(data.categories || []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.parentId ? '↳ ' : ''}{c.name}
                        </option>
                      ))}
                    </select>
                    {creatingCatFor === supCat ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={newCatNameInline}
                          onChange={(e) => setNewCatNameInline(e.target.value)}
                          placeholder="Nom nouvelle catégorie"
                          className="border border-blue-300 rounded px-2 py-1 text-xs w-40"
                        />
                        <button
                          type="button"
                          onClick={() => handleCreateInlineCategory(supCat)}
                          className="px-2 py-1 text-xs font-semibold rounded bg-blue-700 text-white cursor-pointer"
                        >
                          Créer
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingCatFor(supCat);
                          setNewCatNameInline(supCat);
                        }}
                        className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                      >
                        + Créer catégorie
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setCfg((prev) => {
                          const list = prev.blacklistedCategories || [];
                          const next = list.includes(supCat) ? list.filter((x) => x !== supCat) : [...list, supCat];
                          return { ...prev, blacklistedCategories: next };
                        })
                      }
                      className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                        isBlacklisted
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-red-50 hover:text-red-700'
                      }`}
                    >
                      {isBlacklisted ? 'Retirer blacklist' : 'Blacklister'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: SKU & KEYWORD BLACKLIST */}
      {activeTab === 'sku_blacklist' && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">SKU / Références exactes blacklistées</h3>
            <p className="text-xs text-slate-500">Ces SKU ou variantes fournisseur ne seront jamais importés (ni en unitaire ni en masse).</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSkuInput}
                onChange={(e) => setNewSkuInput(e.target.value)}
                placeholder="ex: SUNS-COPY-001 (ou plusieurs séparés par virgule)"
                className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const items = newSkuInput.split(/[,\n;\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
                  if (!items.length) return;
                  setCfg((p) => ({
                    ...p,
                    blacklistedSkus: Array.from(new Set([...(p.blacklistedSkus || []), ...items])),
                  }));
                  setNewSkuInput('');
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer"
              >
                Ajouter
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(cfg.blacklistedSkus || []).length === 0 && (
                <span className="text-xs text-slate-400">Aucun SKU blacklisté.</span>
              )}
              {(cfg.blacklistedSkus || []).map((sku) => (
                <span key={sku} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono rounded bg-red-50 text-red-700 border border-red-200">
                  {sku}
                  <button
                    type="button"
                    onClick={() => setCfg((p) => ({ ...p, blacklistedSkus: (p.blacklistedSkus || []).filter((x) => x !== sku) }))}
                    className="hover:text-red-900 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Mots-clés interdits (Copies / Contrefaçons)</h3>
            <p className="text-xs text-slate-500">Bloque automatiquement tout produit dont le titre contient l’un de ces mots.</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={newKeywordInput}
                onChange={(e) => setNewKeywordInput(e.target.value)}
                placeholder="ex: replica, clone, rolex, iphone copy…"
                className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const kw = newKeywordInput.trim().toLowerCase();
                  if (!kw) return;
                  setCfg((p) => ({
                    ...p,
                    blacklistedKeywords: Array.from(new Set([...(p.blacklistedKeywords || []), kw])),
                  }));
                  setNewKeywordInput('');
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                Ajouter
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(cfg.blacklistedKeywords || []).map((kw) => (
                <span key={kw} className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-amber-50 text-amber-800 border border-amber-200">
                  {kw}
                  <button
                    type="button"
                    onClick={() => setCfg((p) => ({ ...p, blacklistedKeywords: (p.blacklistedKeywords || []).filter((x) => x !== kw) }))}
                    className="hover:text-amber-950 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: OTHER MATCHINGS (BRANDS + BLACKLIST, WARRANTIES, CONDITIONS, CARRIERS) */}
      {activeTab === 'other_matchings' && (
        <div className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            {/* Brands */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Marques, Marque par défaut & Blacklist Marques</h3>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.autoCreateMissingBrands !== false}
                  onChange={(e) => setCfg((p) => ({ ...p, autoCreateMissingBrands: e.target.checked }))}
                />
                Créer automatiquement les marques fournisseur absentes de notre boutique
              </label>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Marque par défaut si le fournisseur n’indique aucune marque
                </label>
                <select
                  value={cfg.defaultBrandId || ''}
                  onChange={(e) => setCfg((p) => ({ ...p, defaultBrandId: e.target.value ? Number(e.target.value) : null }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                >
                  <option value="">— Aucune marque par défaut —</option>
                  {(data.brands || []).map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Marques blacklistées (ignorées à l’import)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newBlackBrand}
                    onChange={(e) => setNewBlackBrand(e.target.value)}
                    placeholder="ex: Nike, Apple, Sony…"
                    className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const b = newBlackBrand.trim();
                      if (!b) return;
                      setCfg((p) => ({
                        ...p,
                        blacklistedBrands: Array.from(new Set([...(p.blacklistedBrands || []), b])),
                      }));
                      setNewBlackBrand('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white cursor-pointer"
                  >
                    Bloquer
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {(cfg.blacklistedBrands || []).map((b) => (
                    <span key={b} className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded bg-red-50 text-red-700 border border-red-200">
                      {b}
                      <button
                        type="button"
                        onClick={() => setCfg((p) => ({ ...p, blacklistedBrands: (p.blacklistedBrands || []).filter((x) => x !== b) }))}
                        className="cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Warranties & Conditions */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Matching Garanties & États des produits</h3>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Garantie affectée par défaut à ce fournisseur</label>
                <select
                  value={cfg.defaultWarrantyId || ''}
                  onChange={(e) => setCfg((p) => ({ ...p, defaultWarrantyId: e.target.value ? Number(e.target.value) : null }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                >
                  <option value="">— Sélectionner une garantie —</option>
                  {(data.productWarranties || []).map((w) => (
                    <option key={w.id} value={w.id}>{w.name} ({w.durationMonths} mois)</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">État produit par défaut (Neuf, Reconditionné…)</label>
                <select
                  value={cfg.defaultConditionId || ''}
                  onChange={(e) => setCfg((p) => ({ ...p, defaultConditionId: e.target.value ? Number(e.target.value) : null }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                >
                  <option value="">— Sélectionner un état —</option>
                  {(data.productConditions || []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.marketplaceCode})</option>
                  ))}
                </select>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Catégories en Livraison Gratuite (coût port intégré automatiquement au prix d’achat)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(data.categories || []).map((cat) => {
                    const checked = (cfg.freeShippingCategoryIds || []).includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() =>
                          setCfg((p) => {
                            const cur = p.freeShippingCategoryIds || [];
                            return {
                              ...p,
                              freeShippingCategoryIds: checked ? cur.filter((x) => x !== cat.id) : [...cur, cat.id],
                            };
                          })
                        }
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                          checked
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {checked ? '✓ ' : ''}{cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Carriers Matching */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Matching Transporteurs (Compromis Rapide + Sans douane / DDP)</h3>
            <div className="grid md:grid-cols-3 gap-3">
              {['YunExpress France DDP', 'CJPacket / 4PX Express', 'GLS Europe'].map((supCar) => (
                <div key={supCar} className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                  <div className="text-xs font-bold text-slate-800 mb-1.5">{supCar}</div>
                  <select
                    value={cfg.carrierMappings?.[supCar] || ''}
                    onChange={(e) =>
                      setCfg((p) => ({
                        ...p,
                        carrierMappings: { ...(p.carrierMappings || {}), [supCar]: Number(e.target.value) || 0 },
                      }))
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs bg-white"
                  >
                    <option value="">— Associer un transporteur boutique —</option>
                    {(data.carriers || []).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: CREATION RULES (UNLIMITED SI / ALORS, SKU/MPN, EAN-13, BINARY STOCK, MULTILINGUAL TEXT REPLACEMENTS) */}
      {activeTab === 'creation_rules' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Règles de Création (Import unitaire & Import en masse)</h3>
              <p className="text-xs text-slate-500">
                Définissez autant de règles que souhaité avec conditions SI illimitées et actions ALORS illimitées, formatage SKU/MPN, EAN-13, stock virtuel binaire et nettoyages texte multilingues.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setCfg((p) => ({
                  ...p,
                  creationRules: [
                    ...(p.creationRules || []),
                    createDefaultCreationRule((linkedSupplier?.code || 'SUP').slice(0, 4).toUpperCase()),
                  ],
                }))
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Nouvelle règle de création
            </button>
          </div>

          {(cfg.creationRules || []).map((rule) => (
            <div key={rule.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 flex-1 min-w-[260px]">
                  <input
                    type="checkbox"
                    checked={rule.isActive}
                    onChange={(e) => updateCreationRule(rule.id, { isActive: e.target.checked })}
                  />
                  <input
                    type="text"
                    value={rule.name}
                    onChange={(e) => updateCreationRule(rule.id, { name: e.target.value })}
                    className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold"
                  />
                  <input
                    type="number"
                    value={rule.priority}
                    onChange={(e) => updateCreationRule(rule.id, { priority: Number(e.target.value) || 10 })}
                    className="w-20 border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                    title="Priorité (plus petit = prioritaire)"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCfg((p) => ({
                      ...p,
                      creationRules: (p.creationRules || []).filter((r) => r.id !== rule.id),
                    }))
                  }
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                  title="Supprimer cette règle"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* SI Conditions */}
              <div className="space-y-2 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-[10px] font-extrabold rounded bg-blue-700 text-white">SI</span>
                    <select
                      value={rule.matchMode}
                      onChange={(e) => updateCreationRule(rule.id, { matchMode: e.target.value as 'all' | 'any' })}
                      className="border border-slate-300 rounded px-2 py-1 text-[11px] bg-white font-semibold"
                    >
                      <option value="all">TOUTES les conditions (ET)</option>
                      <option value="any">AU MOINS UNE condition (OU)</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateCreationRule(rule.id, {
                        conditions: [
                          ...rule.conditions,
                          { id: `c_${Date.now()}`, field: 'purchase_price_ht', operator: 'gte', value: '0' },
                        ],
                      })
                    }
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    + Ajouter une condition SI
                  </button>
                </div>
                {rule.conditions.map((cond, cIdx) => (
                  <div key={cond.id} className="flex flex-wrap items-center gap-2">
                    <select
                      value={cond.field}
                      onChange={(e) => {
                        const next = [...rule.conditions];
                        next[cIdx] = { ...cond, field: e.target.value as SupplierRuleCondition['field'] };
                        updateCreationRule(rule.id, { conditions: next });
                      }}
                      className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                    >
                      <option value="purchase_price_ht">Prix d’achat HT (€)</option>
                      <option value="shipping_cost_ht">Frais de port HT (€)</option>
                      <option value="weight_kg">Poids (kg)</option>
                      <option value="supplier_category">Catégorie fournisseur</option>
                      <option value="brand_name">Marque</option>
                      <option value="warehouse_country">Pays entrepôt</option>
                      <option value="title_contains">Titre contient</option>
                      <option value="has_variants">Possède des combinaisons</option>
                      <option value="in_stock">En stock</option>
                    </select>
                    <select
                      value={cond.operator}
                      onChange={(e) => {
                        const next = [...rule.conditions];
                        next[cIdx] = { ...cond, operator: e.target.value as SupplierRuleCondition['operator'] };
                        updateCreationRule(rule.id, { conditions: next });
                      }}
                      className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                    >
                      <option value="gte">≥</option>
                      <option value="gt">&gt;</option>
                      <option value="lte">≤</option>
                      <option value="lt">&lt;</option>
                      <option value="eq">=</option>
                      <option value="neq">≠</option>
                      <option value="contains">contient</option>
                      <option value="not_contains">ne contient pas</option>
                      <option value="is_true">est vrai</option>
                      <option value="is_false">est faux</option>
                    </select>
                    <input
                      type="text"
                      value={cond.value}
                      onChange={(e) => {
                        const next = [...rule.conditions];
                        next[cIdx] = { ...cond, value: e.target.value };
                        updateCreationRule(rule.id, { conditions: next });
                      }}
                      className="border border-slate-300 rounded px-2 py-1 text-xs w-36 bg-white"
                      placeholder="Valeur"
                    />
                    <button
                      type="button"
                      onClick={() => updateCreationRule(rule.id, { conditions: rule.conditions.filter((x) => x.id !== cond.id) })}
                      className="text-red-500 hover:text-red-700 text-xs px-1 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              {/* ALORS Actions */}
              <div className="space-y-2 bg-emerald-50/50 p-3.5 rounded-lg border border-emerald-200">
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 text-[10px] font-extrabold rounded bg-emerald-700 text-white">ALORS (Actions cumulables)</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateCreationRule(rule.id, {
                        actions: [
                          ...rule.actions,
                          { id: `a_${Date.now()}`, actionType: 'margin_percent_gross', value: '45' },
                        ],
                      })
                    }
                    className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    + Ajouter une action ALORS
                  </button>
                </div>
                {rule.actions.map((act, aIdx) => (
                  <div key={act.id} className="flex flex-wrap items-center gap-2">
                    <select
                      value={act.actionType}
                      onChange={(e) => {
                        const next = [...rule.actions];
                        next[aIdx] = { ...act, actionType: e.target.value as SupplierRuleAction['actionType'] };
                        updateCreationRule(rule.id, { actions: next });
                      }}
                      className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                    >
                      <option value="margin_percent_gross">Appliquer marge brute (%)</option>
                      <option value="margin_percent_net">Appliquer marge nette cible (%)</option>
                      <option value="coefficient">Appliquer coefficient multiplicateur</option>
                      <option value="fixed_markup_ht">Ajouter montant fixe HT (€)</option>
                      <option value="include_supplier_shipping">Inclure frais port fournisseur (true/false)</option>
                      <option value="free_shipping_add_cost">Port offert client (ajouter port à l’achat)</option>
                      <option value="set_rounding">Arrondi TTC (0.90 / 0.95 / 0.99 / integer)</option>
                      <option value="set_min_margin_ht">Marge minimum garantie HT (€)</option>
                      <option value="set_virtual_stock_qty">Fixer stock virtuel si en stock</option>
                      <option value="set_draft_mode">Créer en brouillon (true/false)</option>
                    </select>
                    <input
                      type="text"
                      value={act.value}
                      onChange={(e) => {
                        const next = [...rule.actions];
                        next[aIdx] = { ...act, value: e.target.value };
                        updateCreationRule(rule.id, { actions: next });
                      }}
                      className="border border-slate-300 rounded px-2 py-1 text-xs w-36 bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => updateCreationRule(rule.id, { actions: rule.actions.filter((x) => x.id !== act.id) })}
                      className="text-red-500 hover:text-red-700 text-xs px-1 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              {/* SKU / MPN / EAN-13 / Virtual Binary Stock / Docs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Préfixe SKU</label>
                  <input
                    type="text"
                    value={rule.skuPrefix}
                    onChange={(e) => updateCreationRule(rule.id, { skuPrefix: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Suffixe SKU</label>
                  <input
                    type="text"
                    value={rule.skuSuffix}
                    onChange={(e) => updateCreationRule(rule.id, { skuSuffix: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Source génération MPN</label>
                  <select
                    value={rule.mpnSource}
                    onChange={(e) => updateCreationRule(rule.id, { mpnSource: e.target.value as any })}
                    className="w-full border border-slate-300 rounded px-2 py-1.5 text-xs bg-white"
                  >
                    <option value="supplier_sku">Référence fournisseur</option>
                    <option value="sku">Notre SKU boutique</option>
                    <option value="ean13">Code EAN-13 généré</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Préfixe MPN</label>
                  <input
                    type="text"
                    value={rule.mpnPrefix}
                    onChange={(e) => updateCreationRule(rule.id, { mpnPrefix: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Stock virtuel si "En stock" binaire</label>
                  <input
                    type="number"
                    min={0}
                    value={rule.binaryStockDefaultQty}
                    onChange={(e) => updateCreationRule(rule.id, { binaryStockDefaultQty: Number(e.target.value) || 0 })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.autoGenerateEan13}
                    onChange={(e) => updateCreationRule(rule.id, { autoGenerateEan13: e.target.checked })}
                  />
                  Générer nos EAN-13 en masse
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.createAsDraft}
                    onChange={(e) => updateCreationRule(rule.id, { createAsDraft: e.target.checked })}
                  />
                  Créer en brouillon par défaut
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.downloadDocsDisabledByDefault}
                    onChange={(e) => updateCreationRule(rule.id, { downloadDocsDisabledByDefault: e.target.checked })}
                  />
                  RoHS & Notices hors ligne par défaut
                </label>
              </div>

              {/* Multilingual Text Replacement Rules */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-800">Règles de remplacement / suppression de texte par langue</div>
                  <button
                    type="button"
                    onClick={() =>
                      updateCreationRule(rule.id, {
                        textReplacements: [
                          ...(rule.textReplacements || []),
                          { id: `tr_${Date.now()}`, langIso: 'all', findText: '', replaceWith: '' },
                        ],
                      })
                    }
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    + Ajouter remplacement texte
                  </button>
                </div>
                {(rule.textReplacements || []).map((tr, tIdx) => (
                  <div key={tr.id} className="flex flex-wrap items-center gap-2">
                    <select
                      value={tr.langIso}
                      onChange={(e) => {
                        const next = [...rule.textReplacements];
                        next[tIdx] = { ...tr, langIso: e.target.value };
                        updateCreationRule(rule.id, { textReplacements: next });
                      }}
                      className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                    >
                      <option value="all">Toutes langues</option>
                      {(data.languages || []).map((l) => (
                        <option key={l.isoCode} value={l.isoCode}>{l.isoCode.toUpperCase()} — {l.name}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={tr.findText}
                      onChange={(e) => {
                        const next = [...rule.textReplacements];
                        next[tIdx] = { ...tr, findText: e.target.value };
                        updateCreationRule(rule.id, { textReplacements: next });
                      }}
                      placeholder="Texte à trouver (ex: Sunsky)"
                      className="border border-slate-300 rounded px-2 py-1 text-xs flex-1 min-w-[140px]"
                    />
                    <span className="text-xs text-slate-400">→</span>
                    <input
                      type="text"
                      value={tr.replaceWith}
                      onChange={(e) => {
                        const next = [...rule.textReplacements];
                        next[tIdx] = { ...tr, replaceWith: e.target.value };
                        updateCreationRule(rule.id, { textReplacements: next });
                      }}
                      placeholder="Remplacer par (vide = supprimer)"
                      className="border border-slate-300 rounded px-2 py-1 text-xs flex-1 min-w-[140px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateCreationRule(rule.id, {
                          textReplacements: rule.textReplacements.filter((x) => x.id !== tr.id),
                        })
                      }
                      className="text-red-500 text-xs px-1 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 6: UPDATE RULES */}
      {activeTab === 'update_rules' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Règles de Mises à jour quotidiennes (Stocks, Variantes, Prix & Transporteurs)</h3>
              <p className="text-xs text-slate-500">
                Synchronise automatiquement les quantités (passe à 0 si rupture), les prix d’achat et recalcule vos prix de vente selon vos règles.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunUpdateRules}
              disabled={!canWrite || runningSync}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {runningSync ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Exécuter la MAJ maintenant
            </button>
          </div>
          {(cfg.updateRules || []).map((uRule, idx) => (
            <div key={uRule.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={uRule.name}
                  onChange={(e) => {
                    const next = [...(cfg.updateRules || [])];
                    next[idx] = { ...uRule, name: e.target.value };
                    setCfg((p) => ({ ...p, updateRules: next }));
                  }}
                  className="flex-1 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold bg-white"
                />
                <select
                  value={uRule.frequency}
                  onChange={(e) => {
                    const next = [...(cfg.updateRules || [])];
                    next[idx] = { ...uRule, frequency: e.target.value as any };
                    setCfg((p) => ({ ...p, updateRules: next }));
                  }}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="1h">Toutes les heures</option>
                  <option value="6h">Toutes les 6 heures</option>
                  <option value="12h">2 fois par jour</option>
                  <option value="24h">1 fois par jour (Quotidien)</option>
                  <option value="weekly">Hebdomadaire</option>
                </select>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 text-xs text-slate-700">
                {[
                  { key: 'updateStock', label: 'Mettre à jour le stock produit' },
                  { key: 'updateVariantsStock', label: 'Mettre à jour les stocks des combinaisons' },
                  { key: 'updatePurchasePrice', label: 'Mettre à jour le prix d’achat HT' },
                  { key: 'updateShippingRates', label: 'Mettre à jour les tarifs transporteurs' },
                  { key: 'recalculateSalePrice', label: 'Recalculer automatiquement les prix de vente' },
                  { key: 'setQtyZeroWhenOos', label: 'Passer la quantité à 0 dès rupture fournisseur' },
                ].map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean((uRule as any)[opt.key])}
                      onChange={(e) => {
                        const next = [...(cfg.updateRules || [])];
                        next[idx] = { ...uRule, [opt.key]: e.target.checked };
                        setCfg((p) => ({ ...p, updateRules: next }));
                      }}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 7: ORDER API RULES + ASCII SANITIZER + AUTOMATED PAYMENT GUIDE */}
      {activeTab === 'order_rules' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Règles d’envoi des Commandes API & Translittération ASCII</h3>
            <div className="grid md:grid-cols-2 gap-3 text-xs text-slate-700">
              <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.orderRules?.sanitizeAsciiForNonEu)}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, orderRules: { ...p.orderRules!, sanitizeAsciiForNonEu: e.target.checked } }))
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Convertir automatiquement les accents & caractères spéciaux (Chine / Hors-UE)</div>
                  <div className="text-[11px] text-slate-500">Transforme é→e, ç→c, œ→oe, ’→' avant envoi API pour éviter tout rejet ou étiquette illisible.</div>
                </div>
              </label>
              <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.orderRules?.preferDdpIossLines)}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, orderRules: { ...p.orderRules!, preferDdpIossLines: e.target.checked } }))
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Privilégier les lignes rapides sans douane (DDP / IOSS / RIO)</div>
                  <div className="text-[11px] text-slate-500">Sélectionne automatiquement le meilleur compromis rapidité + dédouanement inclus.</div>
                </div>
              </label>
              <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.orderRules?.autoSyncTracking)}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, orderRules: { ...p.orderRules!, autoSyncTracking: e.target.checked } }))
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Synchronisation automatique des suivis & statuts commande</div>
                  <div className="text-[11px] text-slate-500">Remonte le numéro de suivi fournisseur vers la commande client et les marketplaces.</div>
                </div>
              </label>
              <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.orderRules?.blindDropshipping)}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, orderRules: { ...p.orderRules!, blindDropshipping: e.target.checked } }))
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Dropshipping neutre (Blind Shipping sans facture fournisseur)</div>
                  <div className="text-[11px] text-slate-500">Interdit l’insertion de prix ou flyers fournisseur dans le colis client.</div>
                </div>
              </label>
            </div>

            {/* Live Before/After ASCII Preview */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
              <div className="font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Aperçu en direct de la translittération envoyée à l’API fournisseur :
              </div>
              <div className="grid md:grid-cols-2 gap-3 font-mono text-[11px]">
                <div className="bg-white p-2.5 rounded border border-slate-200">
                  <div className="text-[10px] font-sans font-semibold text-slate-500 mb-1">Avant (Adresse client FR)</div>
                  <div>Jérôme Lefèvre-Cœur</div>
                  <div>12 Résidence Château d’Été, N°4 — Saint-Étienne-du-Rouvray</div>
                </div>
                <div className="bg-emerald-50/60 p-2.5 rounded border border-emerald-200">
                  <div className="text-[10px] font-sans font-semibold text-emerald-700 mb-1">Après (Payload API envoyé)</div>
                  <div>{sampleAsciiPreview.sanitized.firstName} {sampleAsciiPreview.sanitized.lastName}</div>
                  <div>{sampleAsciiPreview.sanitized.address1} — {sampleAsciiPreview.sanitized.city}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Automated Payment Explanation Box (Part G helper) */}
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2 text-xs text-blue-950">
            <div className="font-bold flex items-center gap-1.5 text-blue-900">
              <Wallet className="w-4 h-4 text-blue-700" />
              Comment automatiser le paiement chez les fournisseurs (Sunsky Online, CJ, BigBuy, AliExpress) sans payer commande par commande ?
            </div>
            <ul className="list-disc pl-5 space-y-1 text-[11px] text-blue-900/90">
              <li><strong>Portefeuille prépayé (Balance / Wallet — recommandé pour Sunsky, CJ, BigBuy)</strong> : vous alimentez une fois par semaine/mois votre solde fournisseur par virement ou CB ; à chaque commande API envoyée, le fournisseur débite automatiquement votre solde sans aucune action manuelle.</li>
              <li><strong>Carte bancaire virtuelle entreprise dédiée (Qonto, Shine, Revolut Business)</strong> : plafond contrôlé et débit automatique pour les fournisseurs acceptant le paiement API par carte enregistrée (tokenisée).</li>
              <li><strong>Facturation mensuelle consolidée (Compte Pro B2B)</strong> : disponible après historique de volume sur BigBuy / grossistes UE (une seule facture globale en fin de mois).</li>
              <li><strong>Cas particulier AliExpress</strong> : l’API AliExpress Dropshipping Center permet de créer les commandes en lot et de les régler en 1 seul clic groupé (Batch Pay via Alipay/CB) ou via un agent/connecteur à solde prépayé.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
