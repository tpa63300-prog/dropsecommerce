import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import { SupplierFieldPermissionCard } from './SupplierFieldPermissionCard.tsx';
import { BootstrapData, EanSettings, EanRegistryItem, SupplierEanPolicy } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import {
  Barcode,
  Save,
  RefreshCw,
  ShieldCheck,
  Wand2,
  Search,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Globe,
} from 'lucide-react';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

interface Gs1PrefixOption {
  countryIso: string;
  label: string;
  prefix: string;
  range: string;
}

interface EanPayload {
  settings: EanSettings;
  prefixes: Gs1PrefixOption[];
  stats: {
    totalRegistered: number;
    totalProducts: number;
    missingProdEan: number;
    chineseProdEan: number;
    totalVariants: number;
    missingVarEan: number;
  };
  registry: EanRegistryItem[];
}

export const Ean13SettingsTab: React.FC<Props> = ({ data, onRefresh, onToast, canWrite }) => {
  const [payload, setPayload] = useState<EanPayload | null>(null);
  const [settings, setSettings] = useState<EanSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [supSearch, setSupSearch] = useState('');

  // Génération en masse
  const [bulkMode, setBulkMode] = useState<'missing_only' | 'replace_chinese' | 'replace_supplier' | 'replace_all'>('missing_only');
  const [bulkSupplierId, setBulkSupplierId] = useState<string>('');
  const [bulkIncludeVariants, setBulkIncludeVariants] = useState(true);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Générateur rapide + Vérificateur
  const [genCount, setGenCount] = useState(5);
  const [genPrefix, setGenPrefix] = useState('37');
  const [generatedList, setGeneratedList] = useState<string[]>([]);
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    isValidGs1: boolean;
    origin: string;
    isChinesePrefix: boolean;
    usedInCatalog: boolean;
    message: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const eanModule = data.modules.find((m) => m.code === 'ean13_generator');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<EanPayload>('/api/ean/settings');
      setPayload(res);
      setSettings(res.settings);
      setGenPrefix(res.settings.defaultPrefix || '37');
    } catch (e: any) {
      onToast(e.message || 'Impossible de charger les paramètres EAN-13.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    return getActiveDropshipSuppliers(data.suppliers, data.modules).filter(
      (s) => !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
    );
  }, [data.suppliers, data.modules, supSearch]);

  const getPolicyForSupplier = (supplierId: number): SupplierEanPolicy => {
    const existing = settings?.supplierPolicies?.[String(supplierId)];
    if (existing) return existing;
    return {
      useSupplierEan: false,
      countryIso: settings?.defaultCountryIso || 'FR',
      prefix: settings?.defaultPrefix || '37',
      autoReplaceOnImport: true,
    };
  };

  const updateSupplierPolicy = (supplierId: number, patch: Partial<SupplierEanPolicy>) => {
    if (!settings) return;
    const current = getPolicyForSupplier(supplierId);
    setSettings({
      ...settings,
      supplierPolicies: {
        ...(settings.supplierPolicies || {}),
        [String(supplierId)]: { ...current, ...patch },
      },
    });
  };

  const handleSave = async () => {
    if (!settings || !canWrite) return;
    if (!/^\d{2,6}$/.test(settings.defaultPrefix)) {
      onToast('Le préfixe GS1 par défaut doit contenir entre 2 et 6 chiffres.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/ean/settings', {
        method: 'PUT',
        body: JSON.stringify({
          autoGenerateOnCreate: settings.autoGenerateOnCreate,
          autoGenerateForVariants: settings.autoGenerateForVariants,
          defaultCountryIso: settings.defaultCountryIso,
          defaultPrefix: settings.defaultPrefix,
          avoidChinesePrefixByDefault: settings.avoidChinesePrefixByDefault,
          replaceDuplicateSupplierEans: settings.replaceDuplicateSupplierEans,
          supplierPolicies: settings.supplierPolicies || {},
        }),
      });
      onToast('Règles EAN-13 anti-concurrence enregistrées.');
      await Promise.all([loadData(), onRefresh()]);
    } catch (e: any) {
      onToast(e.message || 'Erreur sauvegarde EAN-13.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAssign = async () => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    if (bulkMode === 'replace_supplier' && !bulkSupplierId) {
      return onToast('Choisissez un fournisseur pour le remplacement ciblé.', 'error');
    }
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ updatedProducts: number; updatedVariants: number }>('/api/ean/bulk-assign', {
        method: 'POST',
        body: JSON.stringify({
          mode: bulkMode,
          supplierId: bulkMode === 'replace_supplier' ? Number(bulkSupplierId) : null,
          includeVariants: bulkIncludeVariants,
        }),
      });
      onToast(
        `Génération en masse terminée : ${res.updatedProducts} produit(s) et ${res.updatedVariants} déclinaison(s) dotés d’un EAN-13 unique.`
      );
      await Promise.all([loadData(), onRefresh()]);
    } catch (e: any) {
      onToast(e.message || 'Erreur assignation en masse.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleQuickGenerate = async () => {
    if (!canWrite) return;
    try {
      const res = await apiFetch<{ codes: string[]; origin: string }>('/api/ean/generate', {
        method: 'POST',
        body: JSON.stringify({
          count: Math.min(50, Math.max(1, genCount)),
          prefix: genPrefix.replace(/\D/g, '').slice(0, 6) || '37',
          saveToRegistry: true,
        }),
      });
      setGeneratedList(res.codes || []);
      onToast(`${res.codes.length} code(s) EAN-13 unique(s) généré(s) (${res.origin}).`);
      await loadData();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const handleVerify = async () => {
    if (!verifyInput.trim()) return;
    try {
      const res = await apiFetch<typeof verifyResult>('/api/ean/verify', {
        method: 'POST',
        body: JSON.stringify({ ean13: verifyInput.trim() }),
      });
      setVerifyResult(res);
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const copyEan = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1500);
  };

  if (loading || !settings || !payload) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
        Chargement du module Codes EAN-13 anti-concurrence...
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-20">
      {/* En-tête */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Barcode className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Codes EAN-13 Anti-Concurrence (GS1 Modulo 10)
              </h2>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  eanModule?.isEnabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {eanModule?.isEnabled ? 'Module actif en création auto' : 'Module désactivé dans Modules'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Générez des codes EAN-13 uniques et valides GS1 (création manuelle, API ou import en lot) pour vos produits et déclinaisons afin d’éviter les fiches partagées et la guerre des prix sur Amazon, Cdiscount, Google Shopping ou Fnac.
            </p>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Produits sans EAN-13 valide</div>
          <div className={`text-2xl font-extrabold mt-1 ${payload.stats.missingProdEan > 0 ? 'text-amber-600' : 'text-emerald-700'}`}>
            {payload.stats.missingProdEan} / {payload.stats.totalProducts}
          </div>
          <div className="text-xs text-slate-500">Fiches principales</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">EAN préfixe Chine (69x)</div>
          <div className={`text-2xl font-extrabold mt-1 ${payload.stats.chineseProdEan > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
            {payload.stats.chineseProdEan}
          </div>
          <div className="text-xs text-slate-500">Remplaçables en 1 clic</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Déclinaisons sans EAN</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {payload.stats.missingVarEan} / {payload.stats.totalVariants}
          </div>
          <div className="text-xs text-slate-500">Combinaisons couleurs/tailles</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">EAN uniques enregistrés</div>
          <div className="text-2xl font-extrabold text-blue-700 mt-1">{payload.stats.totalRegistered}</div>
          <div className="text-xs text-slate-500">Garantis sans doublon interne</div>
        </div>
      </div>

      {/* Paramètres généraux + En-tête pays par défaut */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Globe className="w-4 h-4 text-blue-700" />
          1. Réglages globaux & En-tête pays GS1 par défaut
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">En-tête pays GS1 par défaut</label>
            <select
              value={settings.defaultCountryIso}
              onChange={(e) => {
                const opt = payload.prefixes.find((p) => p.countryIso === e.target.value);
                setSettings({
                  ...settings,
                  defaultCountryIso: e.target.value,
                  defaultPrefix: opt ? opt.prefix : settings.defaultPrefix,
                });
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {payload.prefixes.map((p) => (
                <option key={p.countryIso} value={p.countryIso}>
                  {p.label} — Préfixe {p.prefix} (plage {p.range})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Préfixe numérique personnalisé (2 à 6 chiffres)
            </label>
            <input
              type="text"
              value={settings.defaultPrefix}
              onChange={(e) => setSettings({ ...settings, defaultPrefix: e.target.value.replace(/\D/g, '').slice(0, 6) })}
              placeholder="37"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Recommandé Europe : <code className="font-mono">37</code> / <code className="font-mono">30</code> (France), <code className="font-mono">40</code> (Allemagne), <code className="font-mono">54</code> (Belgique), <code className="font-mono">84</code> (Espagne), <code className="font-mono">205</code> (Marque propre).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoGenerateOnCreate}
              onChange={(e) => setSettings({ ...settings, autoGenerateOnCreate: e.target.checked })}
            />
            <span>Générer automatiquement un EAN-13 unique à chaque création produit (manuel, API, lot)</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoGenerateForVariants}
              onChange={(e) => setSettings({ ...settings, autoGenerateForVariants: e.target.checked })}
            />
            <span>Générer automatiquement un EAN-13 distinct pour chaque déclinaison / combinaison</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.avoidChinesePrefixByDefault}
              onChange={(e) => setSettings({ ...settings, avoidChinesePrefixByDefault: e.target.checked })}
            />
            <span>Éviter automatiquement les codes commençant par 690–699 (Chine) par défaut</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.replaceDuplicateSupplierEans}
              onChange={(e) => setSettings({ ...settings, replaceDuplicateSupplierEans: e.target.checked })}
            />
            <span>Remplacer automatiquement les EAN fournisseur déjà présents / dupliqués dans le catalogue</span>
          </label>
        </div>
      </div>

      {/* Politique par fournisseur : Oui / Non EAN fournisseur + en-tête pays */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              2. Règles par fournisseur Dropshipping (Utiliser EAN fournisseur : Oui / Non + En-tête pays)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Choisissez pour chaque fournisseur s’il faut conserver son EAN-13 d’origine (« Oui ») ou générer un code EAN-13 unique anti-concurrence avec l’en-tête pays de votre choix (« Non »).
            </p>
          </div>
          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={supSearch}
              onChange={(e) => setSupSearch(e.target.value)}
              placeholder="Filtrer un fournisseur..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
              <tr>
                <th className="py-2.5 px-4">Fournisseur</th>
                <th className="py-2.5 px-4">Utiliser EAN du fournisseur ?</th>
                <th className="py-2.5 px-4">En-tête pays GS1 si génération</th>
                <th className="py-2.5 px-4">Préfixe exact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSuppliers.map((sup) => {
                const pol = getPolicyForSupplier(sup.id);
                return (
                  <tr key={sup.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{sup.name}</div>
                      <div className="text-[10px] font-mono text-slate-400">{sup.code}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="inline-flex rounded-md border border-slate-300 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateSupplierPolicy(sup.id, { useSupplierEan: true })}
                          className={`px-3 py-1 text-xs font-semibold cursor-pointer ${
                            pol.useSupplierEan ? 'bg-blue-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          Oui (EAN fournisseur)
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSupplierPolicy(sup.id, { useSupplierEan: false })}
                          className={`px-3 py-1 text-xs font-semibold cursor-pointer ${
                            !pol.useSupplierEan ? 'bg-emerald-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          Non (Générer EAN unique)
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={pol.countryIso}
                        disabled={pol.useSupplierEan}
                        onChange={(e) => {
                          const opt = payload.prefixes.find((p) => p.countryIso === e.target.value);
                          updateSupplierPolicy(sup.id, {
                            countryIso: e.target.value,
                            prefix: opt ? opt.prefix : pol.prefix,
                          });
                        }}
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white disabled:opacity-45"
                      >
                        {payload.prefixes.map((p) => (
                          <option key={p.countryIso} value={p.countryIso}>
                            {p.label} ({p.prefix})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="text"
                        disabled={pol.useSupplierEan}
                        value={pol.prefix}
                        onChange={(e) =>
                          updateSupplierPolicy(sup.id, {
                            prefix: e.target.value.replace(/\D/g, '').slice(0, 6) || '37',
                          })
                        }
                        className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded disabled:opacity-45"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Génération en masse + Outils rapides */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-700" />
            3. Assignation EAN-13 en masse sur le catalogue
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mode de traitement en masse</label>
              <select
                value={bulkMode}
                onChange={(e) => setBulkMode(e.target.value as any)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="missing_only">Uniquement les produits & déclinaisons sans EAN-13 valide</option>
                <option value="replace_chinese">Remplacer uniquement les EAN chinois (préfixes 690–699)</option>
                <option value="replace_supplier">Remplacer pour un fournisseur spécifique</option>
                <option value="replace_all">Régénérer tous les EAN-13 du catalogue (anti-concurrence intégral)</option>
              </select>
            </div>
            {bulkMode === 'replace_supplier' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fournisseur ciblé</label>
                <select
                  value={bulkSupplierId}
                  onChange={(e) => setBulkSupplierId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">-- Choisir un fournisseur --</option>
                  {data.suppliers.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkIncludeVariants}
                onChange={(e) => setBulkIncludeVariants(e.target.checked)}
              />
              <span>Inclure toutes les déclinaisons / combinaisons</span>
            </label>
            <button
              type="button"
              onClick={handleBulkAssign}
              disabled={bulkBusy || !canWrite}
              className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{bulkBusy ? 'Génération en cours...' : 'Lancer la génération EAN-13 en masse'}</span>
            </button>
          </div>
        </div>

        {/* Générateur à la demande & Vérificateur GS1 */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            4. Générateur rapide & Vérificateur GS1
          </h3>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Quantité</label>
              <input
                type="number"
                min={1}
                max={50}
                value={genCount}
                onChange={(e) => setGenCount(Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Préfixe GS1</label>
              <input
                type="text"
                value={genPrefix}
                onChange={(e) => setGenPrefix(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-24 px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
              />
            </div>
            <button
              type="button"
              onClick={handleQuickGenerate}
              disabled={!canWrite}
              className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md cursor-pointer"
            >
              Générer maintenant
            </button>
          </div>

          {generatedList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 p-2.5 bg-slate-50 border border-slate-200 rounded max-h-28 overflow-y-auto">
              {generatedList.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => copyEan(code)}
                  className="px-2 py-1 bg-white border border-slate-300 rounded text-[11px] font-mono text-slate-800 hover:bg-blue-50 flex items-center gap-1 cursor-pointer"
                >
                  <span>{code}</span>
                  {copiedCode === code ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-400" />}
                </button>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Vérifier un code EAN-13 (clé Modulo 10 & doublons)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder="Ex: 3760284910002"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded font-mono"
              />
              <button
                type="button"
                onClick={handleVerify}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded cursor-pointer"
              >
                Vérifier
              </button>
            </div>
            {verifyResult && (
              <div
                className={`p-2.5 rounded text-xs border flex items-start gap-2 ${
                  verifyResult.isValidGs1 && !verifyResult.usedInCatalog
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {verifyResult.isValidGs1 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <span>{verifyResult.message}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Registre récent */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800">Registre des derniers codes EAN-13 générés ({payload.registry.length})</span>
          <button type="button" onClick={loadData} className="text-xs text-blue-700 hover:underline flex items-center gap-1 cursor-pointer">
            <RefreshCw className="w-3 h-3" /> Actualiser
          </button>
        </div>
        <div className="overflow-x-auto max-h-56 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
              <tr>
                <th className="py-2 px-3">Code EAN-13</th>
                <th className="py-2 px-3">Préfixe / Pays</th>
                <th className="py-2 px-3">Note</th>
                <th className="py-2 px-3 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payload.registry.slice(0, 30).map((r) => (
                <tr key={r.id}>
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900">{r.ean13}</td>
                  <td className="py-2 px-3 font-mono text-slate-600">{r.prefix} ({r.countryIso})</td>
                  <td className="py-2 px-3 text-slate-600">{r.notes || r.source}</td>
                  <td className="py-2 px-3 text-right text-slate-400 font-mono">
                    {new Date(r.createdAt).toLocaleString('fr-FR')}
                  </td>
                </tr>
              ))}
              {payload.registry.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    Aucun EAN-13 généré pour le moment.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <SupplierFieldPermissionCard
        data={data}
        field="supplierEan13"
        sectionTitle="5. Droit de modification de l’EAN fournisseur (manuels & dropshipping API / scraper / auto)"
        onRefresh={onRefresh}
        onToast={onToast}
      />

      <AdminStickyActionBar
        title="Codes EAN-13 Anti-Concurrence"
        subtitle="Règles GS1 Modulo 10 & politiques fournisseurs"
        badge={
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            EAN-13
          </span>
        }
        groups={[
          {
            key: 'save',
            label: 'Enregistrer les règles EAN-13',
            content: (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !canWrite}
                className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-xs"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer les règles EAN-13'}</span>
              </button>
            ),
          },
        ]}
      />
    </div>
  );
};
