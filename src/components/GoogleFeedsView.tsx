import React, { useEffect, useState, useCallback } from 'react';
import { BootstrapData } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import {
  ShoppingBag,
  Megaphone,
  Save,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Clock,
  ShieldAlert,
  Filter,
  Link2,
  GitCompareArrows,
  Play,
  KeyRound,
  AlertTriangle,
  CheckCircle2,
  ListChecks,
} from 'lucide-react';

interface Props {
  code: 'google_shopping' | 'google_ads';
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onOpenMatching?: () => void;
  canWrite: boolean;
}

interface GooglePreviewPayload {
  code: 'google_shopping' | 'google_ads';
  isEnabled: boolean;
  config: Record<string, any>;
  totalPublished: number;
  exportedCount: number;
  excludedReasons: Record<string, number>;
  warnings: string[];
  sampleItems: Array<{
    id: string;
    itemGroupId: string;
    title: string;
    link: string;
    imageLink: string;
    availability: string;
    price: string;
    brand: string;
    gtin: string;
    googleCategory: string;
    shippingPrice: string;
    customLabel0: string;
    sku: string;
  }>;
  feedUrls: Record<string, string>;
}

type SubTab = 'connection' | 'filters' | 'feeds_cron' | 'preview';

export const GoogleFeedsView: React.FC<Props> = ({
  code,
  data,
  onRefresh,
  onToast,
  onOpenMatching,
  canWrite,
}) => {
  const isShopping = code === 'google_shopping';
  const [subTab, setSubTab] = useState<SubTab>('connection');
  const [preview, setPreview] = useState<GooglePreviewPayload | null>(null);
  const [cfg, setCfg] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningCron, setRunningCron] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<GooglePreviewPayload>(`/api/google-feeds/preview/${code}`);
      setPreview(res);
      setCfg({
        filterMode: 'all',
        includedCategoryIds: [],
        includedProductIds: [],
        blacklistedProductIds: [],
        blacklistedCategoryIds: [],
        blacklistedSupplierIds: [],
        blacklistedSkus: '',
        excludeOutOfStock: true,
        excludeNoEan: false,
        excludeNoImage: true,
        minPriceTtc: 0,
        includeVariants: true,
        defaultShippingPrice: 4.9,
        freeShippingThreshold: 69,
        targetCountry: 'FR',
        currency: data.company?.currency || 'EUR',
        defaultGoogleCategory: 'Électronique > Accessoires',
        cronFrequency: 'every_6h',
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'pmax_catalogue',
        consentModeV2: true,
        enhancedConversions: true,
        dynamicRemarketing: true,
        ...(res.config || {}),
      });
    } catch (e: any) {
      onToast(e.message || 'Impossible de charger la configuration Google.', 'error');
    } finally {
      setLoading(false);
    }
  }, [code, data.company?.currency, onToast]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const toggleNumberArray = (key: string, id: number) => {
    const arr: number[] = Array.isArray(cfg[key]) ? cfg[key].map(Number) : [];
    const next = arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
    setCfg({ ...cfg, [key]: next });
  };

  const handleSave = async (regenerateToken = false) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    setSaving(true);
    try {
      await apiFetch(`/api/google-feeds/config/${code}`, {
        method: 'PUT',
        body: JSON.stringify({ config: cfg, regenerateToken }),
      });
      onToast(
        regenerateToken
          ? 'Nouveau token secret généré et liens flux mis à jour.'
          : `Configuration ${isShopping ? 'Google Shopping' : 'Google Ads'} enregistrée.`
      );
      await Promise.all([loadPreview(), onRefresh()]);
    } catch (e: any) {
      onToast(e.message || 'Erreur sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunCron = async () => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    setRunningCron(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/google-feeds/run-cron/${code}`, {
        method: 'POST',
      });
      onToast(res.message);
      await Promise.all([loadPreview(), onRefresh()]);
    } catch (e: any) {
      onToast(e.message || 'Erreur exécution CRON.', 'error');
    } finally {
      setRunningCron(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    onToast('Lien copié dans le presse-papiers.');
    setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 2000);
  };

  const publishedProducts = data.products.filter((p) => !p.isDraft);
  const cronUrl = isShopping ? preview?.feedUrls?.xml || '' : preview?.feedUrls?.csv || '';
  const cronExpr =
    cfg.cronFrequency === 'hourly'
      ? '0 * * * *'
      : cfg.cronFrequency === 'every_6h'
        ? '0 */6 * * *'
        : cfg.cronFrequency === 'every_12h'
          ? '0 */12 * * *'
          : '0 3 * * *';

  return (
    <div className="space-y-5">
      {/* En-tête module Google */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-11 h-11 rounded-lg flex items-center justify-center text-white shrink-0 ${
              isShopping ? 'bg-red-600' : 'bg-blue-600'
            }`}
          >
            {isShopping ? <ShoppingBag className="w-5 h-5" /> : <Megaphone className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isShopping
                ? 'Module Google Shopping — Flux Merchant Center (XML & TSV)'
                : 'Module Google Ads — Flux Catalogue CSV, Conversions & Consent Mode v2'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isShopping
                ? 'Conforme aux spécifications Google Merchant Center : export produits & déclinaisons, filtrage catégories/produits, liste noire, tâches CRON et taxonomie Google.'
                : 'Conforme aux normes Google Ads & Performance Max : flux Business Data CSV avec UTM, balises de conversion, remarketing dynamique, liste noire et CRON.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenMatching && (
            <button
              type="button"
              onClick={onOpenMatching}
              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <GitCompareArrows className="w-3.5 h-3.5" />
              <span>Matching catégories Google</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRunCron}
            disabled={runningCron || !canWrite}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningCron ? 'Exécution CRON...' : 'Exécuter CRON maintenant'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving || !canWrite}
            className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Sauvegarde...' : 'Enregistrer'}</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      {preview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Produits publiés</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{preview.totalPublished}</div>
            <div className="text-xs text-slate-500">Catalogue actif hors brouillons</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Offres exportées vers Google</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{preview.exportedCount}</div>
            <div className="text-xs text-slate-500">Inclut déclinaisons si activé</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Exclusions (Filtres / Liste noire)</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {Object.values(preview.excludedReasons || {}).reduce((s, n) => s + n, 0)}
            </div>
            <div className="text-xs text-slate-500">{Object.keys(preview.excludedReasons || {}).length} règle(s) appliquée(s)</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Avertissements Google</div>
            <div className={`text-2xl font-extrabold mt-1 ${preview.warnings.length > 0 ? 'text-amber-600' : 'text-emerald-700'}`}>
              {preview.warnings.length}
            </div>
            <div className="text-xs text-slate-500">
              {cfg.lastCronRunAt ? `Dernier CRON : ${new Date(cfg.lastCronRunAt).toLocaleTimeString('fr-FR')}` : 'CRON non exécuté'}
            </div>
          </div>
        </div>
      )}

      {/* Sous-onglets */}
      <div className="flex flex-wrap items-center gap-1 bg-slate-200/70 p-1 rounded-lg">
        {([
          ['connection', isShopping ? 'Connexion Merchant Center' : 'Balises & Conversions Ads', isShopping ? ShoppingBag : Megaphone],
          ['filters', 'Filtres & Liste Noire', Filter],
          ['feeds_cron', 'Liens Flux Google & CRON', Link2],
          ['preview', `Aperçu & Validation (${preview?.exportedCount ?? 0})`, ListChecks],
        ] as [SubTab, string, React.FC<{ className?: string }>][]).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer ${
              subTab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* 1. CONNEXION & BALISES */}
      {subTab === 'connection' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          {isShopping ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Identifiant Google Merchant Center</label>
                <input
                  type="text"
                  value={cfg.merchantId || ''}
                  onChange={(e) => setCfg({ ...cfg, merchantId: e.target.value })}
                  placeholder="Ex: 529384710"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Catégorie Google par défaut (Taxonomie)</label>
                <input
                  type="text"
                  value={cfg.defaultGoogleCategory || ''}
                  onChange={(e) => setCfg({ ...cfg, defaultGoogleCategory: e.target.value })}
                  placeholder="Électronique > Accessoires"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pays cible (ISO)</label>
                <select
                  value={cfg.targetCountry || 'FR'}
                  onChange={(e) => setCfg({ ...cfg, targetCountry: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="FR">France (FR)</option>
                  <option value="BE">Belgique (BE)</option>
                  <option value="CH">Suisse (CH)</option>
                  <option value="DE">Allemagne (DE)</option>
                  <option value="ES">Espagne (ES)</option>
                  <option value="IT">Italie (IT)</option>
                  <option value="NL">Pays-Bas (NL)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Devise d’export</label>
                <input
                  type="text"
                  value={cfg.currency || 'EUR'}
                  onChange={(e) => setCfg({ ...cfg, currency: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Frais de port standard (€ TTC)</label>
                <input
                  type="number"
                  step="0.01"
                  value={Number(cfg.defaultShippingPrice ?? 4.9)}
                  onChange={(e) => setCfg({ ...cfg, defaultShippingPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Seuil livraison offerte (€ TTC)</label>
                <input
                  type="number"
                  step="1"
                  value={Number(cfg.freeShippingThreshold ?? 69)}
                  onChange={(e) => setCfg({ ...cfg, freeShippingThreshold: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Google Ads Conversion ID (AW-...)</label>
                  <input
                    type="text"
                    value={cfg.conversionId || ''}
                    onChange={(e) => setCfg({ ...cfg, conversionId: e.target.value })}
                    placeholder="AW-123456789"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Label Conversion Achat</label>
                  <input
                    type="text"
                    value={cfg.purchaseConversionLabel || ''}
                    onChange={(e) => setCfg({ ...cfg, purchaseConversionLabel: e.target.value })}
                    placeholder="AbC-dEfGhIjKlMnOpQ"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">UTM Source</label>
                  <input
                    type="text"
                    value={cfg.utmSource || 'google'}
                    onChange={(e) => setCfg({ ...cfg, utmSource: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">UTM Medium / Campaign</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cfg.utmMedium || 'cpc'}
                      onChange={(e) => setCfg({ ...cfg, utmMedium: e.target.value })}
                      className="px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                      placeholder="cpc"
                    />
                    <input
                      type="text"
                      value={cfg.utmCampaign || 'pmax_catalogue'}
                      onChange={(e) => setCfg({ ...cfg, utmCampaign: e.target.value })}
                      className="px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                      placeholder="pmax_catalogue"
                    />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.consentModeV2)}
                    onChange={(e) => setCfg({ ...cfg, consentModeV2: e.target.checked })}
                  />
                  <span>Google Consent Mode v2 (UE / RGPD)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.enhancedConversions)}
                    onChange={(e) => setCfg({ ...cfg, enhancedConversions: e.target.checked })}
                  />
                  <span>Conversions avancées (Enhanced)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.dynamicRemarketing)}
                    onChange={(e) => setCfg({ ...cfg, dynamicRemarketing: e.target.checked })}
                  />
                  <span>Remarketing dynamique produit</span>
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. FILTRES & LISTE NOIRE */}
      {subTab === 'filters' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">1. Périmètre d’export (Tout / Catégories / Produits)</h3>
            <div className="flex flex-wrap gap-2">
              {([
                ['all', 'Tout le catalogue actif'],
                ['categories', 'Filtrer par catégories choisies'],
                ['products', 'Filtrer par produits choisis'],
              ] as [string, string][]).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setCfg({ ...cfg, filterMode: val })}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                    cfg.filterMode === val
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {cfg.filterMode === 'categories' && (
              <div className="border border-slate-200 rounded-md p-3 max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {data.categories.map((cat) => (
                  <label key={cat.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(cfg.includedCategoryIds || []).includes(cat.id)}
                      onChange={() => toggleNumberArray('includedCategoryIds', cat.id)}
                    />
                    <span className="truncate">{cat.name}</span>
                  </label>
                ))}
              </div>
            )}

            {cfg.filterMode === 'products' && (
              <div className="border border-slate-200 rounded-md p-3 max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
                {publishedProducts.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(cfg.includedProductIds || []).includes(p.id)}
                      onChange={() => toggleNumberArray('includedProductIds', p.id)}
                    />
                    <span className="truncate font-medium">{p.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">({p.sku})</span>
                  </label>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.includeVariants !== false}
                  onChange={(e) => setCfg({ ...cfg, includeVariants: e.target.checked })}
                />
                <span>Exporter déclinaisons</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.excludeOutOfStock !== false}
                  onChange={(e) => setCfg({ ...cfg, excludeOutOfStock: e.target.checked })}
                />
                <span>Exclure ruptures stock</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.excludeNoEan)}
                  onChange={(e) => setCfg({ ...cfg, excludeNoEan: e.target.checked })}
                />
                <span>Exclure sans EAN-13</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.excludeNoImage !== false}
                  onChange={(e) => setCfg({ ...cfg, excludeNoImage: e.target.checked })}
                />
                <span>Exclure sans image</span>
              </label>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">Prix min (€ TTC)</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={Number(cfg.minPriceTtc || 0)}
                  onChange={(e) => setCfg({ ...cfg, minPriceTtc: Number(e.target.value) })}
                  className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded font-mono"
                />
              </div>
            </div>
          </div>

          {/* LISTE NOIRE */}
          <div className="bg-white border border-red-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <h3 className="text-sm font-bold text-slate-900">2. Liste noire (Exclusions strictes Google)</h3>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Catégories en liste noire ({(cfg.blacklistedCategoryIds || []).length})
                </label>
                <div className="border border-slate-200 rounded-md p-2.5 max-h-44 overflow-y-auto space-y-1.5">
                  {data.categories.map((cat) => (
                    <label key={cat.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(cfg.blacklistedCategoryIds || []).includes(cat.id)}
                        onChange={() => toggleNumberArray('blacklistedCategoryIds', cat.id)}
                      />
                      <span className="truncate">{cat.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Fournisseurs en liste noire ({(cfg.blacklistedSupplierIds || []).length})
                </label>
                <div className="border border-slate-200 rounded-md p-2.5 max-h-44 overflow-y-auto space-y-1.5">
                  {getActiveDropshipSuppliers(data.suppliers, data.modules).map((sup) => (
                    <label key={sup.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(cfg.blacklistedSupplierIds || []).includes(sup.id)}
                        onChange={() => toggleNumberArray('blacklistedSupplierIds', sup.id)}
                      />
                      <span className="truncate">{sup.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Produits en liste noire ({(cfg.blacklistedProductIds || []).length})
                </label>
                <div className="border border-slate-200 rounded-md p-2.5 max-h-44 overflow-y-auto space-y-1.5">
                  {publishedProducts.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(cfg.blacklistedProductIds || []).includes(p.id)}
                        onChange={() => toggleNumberArray('blacklistedProductIds', p.id)}
                      />
                      <span className="truncate">{p.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                SKUs / Références en liste noire (un par ligne ou séparés par des virgules)
              </label>
              <textarea
                rows={2}
                value={cfg.blacklistedSkus || ''}
                onChange={(e) => setCfg({ ...cfg, blacklistedSkus: e.target.value })}
                placeholder="SKU-10023, SKU-99812..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>
        </div>
      )}

      {/* 3. LIENS FLUX & TÂCHES CRON */}
      {subTab === 'feeds_cron' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Liens sécurisés à fournir à Google</h3>
                <p className="text-xs text-slate-500">
                  Protégés par jeton cryptographique unique. Copiez l’URL directement dans {isShopping ? 'Google Merchant Center → Flux planifié' : 'Google Ads → Données d’entreprise / Flux catalogue'}.
                </p>
              </div>
              <button
                type="button"
                disabled={saving || !canWrite}
                onClick={() => handleSave(true)}
                className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Régénérer le token secret</span>
              </button>
            </div>

            <div className="space-y-3">
              {Object.entries(preview?.feedUrls || {}).map(([fmt, url]) => (
                <div key={fmt} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold uppercase text-slate-700">
                      Flux {fmt.toUpperCase()} {fmt === 'xml' ? '(RSS 2.0 Google g:* recommandé)' : fmt === 'tsv' ? '(Tabulé Google Merchant)' : '(CSV Google Ads avec UTM)'}
                    </div>
                    <div className="text-xs font-mono text-blue-800 truncate mt-0.5">{url}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyText(fmt, url)}
                      className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold rounded flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === fmt ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>Copier</span>
                    </button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ouvrir</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-700" />
              <h3 className="text-sm font-bold text-slate-900">Automatisation CRON</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fréquence de synchronisation planifiée</label>
                <select
                  value={cfg.cronFrequency || 'every_6h'}
                  onChange={(e) => setCfg({ ...cfg, cronFrequency: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="hourly">Toutes les heures (0 * * * *)</option>
                  <option value="every_6h">Toutes les 6 heures (0 */6 * * *)</option>
                  <option value="every_12h">Toutes les 12 heures (0 */12 * * *)</option>
                  <option value="daily">Une fois par jour à 03h00 (0 3 * * *)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Commande crontab Linux / Serveur</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={`${cronExpr} curl -fsS "${cronUrl}" > /dev/null`}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono bg-slate-50"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('crontab', `${cronExpr} curl -fsS "${cronUrl}" > /dev/null`)}
                    className="px-2.5 py-2 bg-slate-900 text-white rounded text-xs cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. APERÇU & VALIDATION */}
      {subTab === 'preview' && (
        <div className="space-y-4">
          {preview && Object.keys(preview.excludedReasons || {}).length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-bold text-slate-800 mb-2">Détail des exclusions appliquées</div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(preview.excludedReasons).map(([reason, count]) => (
                  <span key={reason} className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs text-slate-700">
                    {reason} : <strong>{count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {preview && preview.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-1">
              <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Avertissements de conformité Google ({preview.warnings.length})</span>
              </div>
              <ul className="text-xs text-amber-900 space-y-0.5 pl-5 list-disc">
                {preview.warnings.slice(0, 8).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Aperçu des offres exportées ({preview?.sampleItems.length ?? 0} sur {preview?.exportedCount ?? 0})
              </span>
              <button
                type="button"
                onClick={loadPreview}
                disabled={loading}
                className="text-xs font-medium text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Actualiser
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                    <th className="py-2 px-3">ID / SKU</th>
                    <th className="py-2 px-3">Titre</th>
                    <th className="py-2 px-3">GTIN (EAN-13)</th>
                    <th className="py-2 px-3">Prix</th>
                    <th className="py-2 px-3">Catégorie Google</th>
                    <th className="py-2 px-3">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(preview?.sampleItems || []).map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono text-slate-700">{item.id}</td>
                      <td className="py-2 px-3 font-medium text-slate-900 max-w-[260px] truncate">{item.title}</td>
                      <td className="py-2 px-3 font-mono text-slate-600">{item.gtin || '—'}</td>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900">{item.price}</td>
                      <td className="py-2 px-3 text-slate-600 max-w-[200px] truncate">{item.googleCategory}</td>
                      <td className="py-2 px-3">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3 h-3" /> {item.availability}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {(preview?.sampleItems || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        Aucune offre exportée avec les filtres actuels.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
