import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import { SupplierFieldPermissionCard } from './SupplierFieldPermissionCard.tsx';
import { apiFetch } from '../lib/api.ts';
import { BootstrapData } from '../types/erp.ts';
import {
  Check,
  Copy,
  Hash,
  RefreshCw,
  Save,
  Sparkles,
  Tag,
  Wand2,
} from 'lucide-react';

interface MpnSettings {
  showInProductForm: boolean;
  showInVariants: boolean;
  exportToMarketplaces: boolean;
  exportToGoogleShopping: boolean;
  fallbackToSkuIfEmpty: boolean;
  uppercaseNormalize: boolean;
  prefix: string;
  suffix: string;
  separator: string;
  pattern: string;
  seqNext: number;
  seqPadding: number;
  stripSpecialChars: boolean;
  maxLength: number;
  autoGenerateOnCreate: boolean;
  autoGenerateOnImport: boolean;
  autoGenerateOnBulk: boolean;
  autoGenerateForVariants: boolean;
  overwriteExisting: boolean;
}

interface MpnStats {
  totalProducts: number;
  missingProdMpn: number;
  filledProdMpn: number;
  totalVariants: number;
  missingVarMpn: number;
  duplicateCount: number;
}

interface MpnPayload {
  isEnabled: boolean;
  settings: MpnSettings;
  stats: MpnStats;
  preview: string;
}

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

const PATTERN_TOKENS = [
  { token: '{PREFIX}', label: 'Préfixe' },
  { token: '{BRAND}', label: 'Marque (4 car.)' },
  { token: '{CAT}', label: 'Catégorie (4 car.)' },
  { token: '{SUPPLIER}', label: 'Fournisseur' },
  { token: '{SKU}', label: 'SKU produit' },
  { token: '{YEAR}', label: 'Année' },
  { token: '{SEQ}', label: 'Compteur' },
  { token: '{SUFFIX}', label: 'Suffixe' },
];

function computeLivePreview(settings: MpnSettings): string {
  const sep = settings.separator ?? '-';
  const seqStr = String(Math.max(1, settings.seqNext || 1)).padStart(settings.seqPadding || 4, '0');
  const norm = (s: string, max: number) => {
    let v = (s || '').trim();
    if (settings.stripSpecialChars) v = v.replace(/[^a-zA-Z0-9]+/g, '');
    if (settings.uppercaseNormalize) v = v.toUpperCase();
    return v.slice(0, max);
  };
  let out = (settings.pattern || '{PREFIX}-{BRAND}-{SEQ}')
    .replace(/\{PREFIX\}/gi, norm(settings.prefix || '', 12))
    .replace(/\{BRAND\}/gi, norm('CHANEL', 4))
    .replace(/\{CAT\}/gi, norm('PARFUM', 4))
    .replace(/\{SUPPLIER\}/gi, norm('NOVA', 4))
    .replace(/\{SKU\}/gi, norm('SKU1234', 12))
    .replace(/\{YEAR\}/gi, String(new Date().getFullYear()))
    .replace(/\{SEQ\}/gi, seqStr)
    .replace(/\{SUFFIX\}/gi, norm(settings.suffix || '', 12));
  if (sep !== '-') out = out.replace(/-/g, sep);
  if (sep) {
    const esc = sep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`${esc}{2,}`, 'g'), sep).replace(new RegExp(`^${esc}+|${esc}+$`, 'g'), '');
  }
  if (settings.uppercaseNormalize) out = out.toUpperCase();
  return out.slice(0, settings.maxLength || 40);
}

export const MpnSettingsTab: React.FC<Props> = ({ data, onRefresh, onToast, canWrite }) => {
  const [settings, setSettings] = useState<MpnSettings | null>(null);
  const [stats, setStats] = useState<MpnStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bulkMode, setBulkMode] = useState<'missing_only' | 'replace_all'>('missing_only');
  const [bulkIncludeVariants, setBulkIncludeVariants] = useState(true);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [testCode, setTestCode] = useState('');
  const [copied, setCopied] = useState(false);

  const mpnModule = data.modules.find((m) => m.code === 'manufacturer_code_mpn');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<MpnPayload>('/api/mpn/config');
      setSettings(res.settings);
      setStats(res.stats);
    } catch (e: any) {
      onToast(e.message || 'Impossible de charger les règles MPN.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const livePreview = useMemo(() => (settings ? computeLivePreview(settings) : ''), [settings]);

  const handleSave = async () => {
    if (!settings || !canWrite) return;
    if (!settings.pattern.trim()) {
      onToast('Le modèle de génération MPN est obligatoire.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: MpnSettings; stats: MpnStats }>('/api/mpn/config', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      setStats(res.stats);
      onToast('Règles de génération MPN enregistrées et actives.');
      await onRefresh();
    } catch (e: any) {
      onToast(e.message || 'Erreur lors de la sauvegarde MPN.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestGenerate = async () => {
    if (!settings) return;
    try {
      const res = await apiFetch<{ mpn: string }>('/api/mpn/generate', {
        method: 'POST',
        body: JSON.stringify({
          brandName: 'CHANEL',
          categoryName: 'PARFUM',
          supplierCode: 'NOVA',
          sku: 'TEST-100',
          reserve: false,
          settings,
        }),
      });
      setTestCode(res.mpn);
    } catch (e: any) {
      onToast(e.message || 'Erreur de simulation MPN.', 'error');
    }
  };

  const handleBulkAssign = async () => {
    if (!canWrite) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ updatedProducts: number; updatedVariants: number }>('/api/mpn/backfill-missing', {
        method: 'POST',
        body: JSON.stringify({ mode: bulkMode, includeVariants: bulkIncludeVariants }),
      });
      onToast(
        `Assignation MPN terminée : ${res.updatedProducts} produit(s) et ${res.updatedVariants} déclinaison(s) mis à jour.`
      );
      await Promise.all([loadConfig(), onRefresh()]);
    } catch (e: any) {
      onToast(e.message || 'Erreur lors de la génération MPN en masse.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const insertToken = (tok: string) => {
    if (!settings) return;
    const sep = settings.separator ?? '-';
    const next = settings.pattern ? `${settings.pattern}${sep}${tok}` : tok;
    setSettings({ ...settings, pattern: next });
  };

  if (loading || !settings || !stats) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
        Chargement des règles Code Fabricant (MPN)...
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-20">
      {/* En-tête */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg bg-indigo-700 text-white flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Code Fabricant (MPN) & Règles de Génération Automatique
              </h2>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  mpnModule?.isEnabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {mpnModule?.isEnabled ? 'Module actif' : 'Module désactivé'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Ces règles s’appliquent automatiquement à toutes les créations de produits (fiche manuelle, Studio Pré-Import Fournisseur, import CSV en masse et API) ainsi qu’aux exports marketplaces et Google Shopping (<code className="font-mono">&lt;g:mpn&gt;</code>).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadConfig}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Actualiser</span>
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Produits sans MPN</div>
          <div className={`text-2xl font-extrabold mt-1 ${stats.missingProdMpn > 0 ? 'text-amber-600' : 'text-emerald-700'}`}>
            {stats.missingProdMpn} / {stats.totalProducts}
          </div>
          <div className="text-xs text-slate-500">Fiches principales</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Déclinaisons sans MPN</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {stats.missingVarMpn} / {stats.totalVariants}
          </div>
          <div className="text-xs text-slate-500">Combinaisons produit</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Doublons MPN détectés</div>
          <div className={`text-2xl font-extrabold mt-1 ${stats.duplicateCount > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
            {stats.duplicateCount}
          </div>
          <div className="text-xs text-slate-500">Codes identiques</div>
        </div>
        <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-indigo-700">Aperçu en direct</div>
          <div className="text-lg font-extrabold font-mono text-indigo-950 mt-1 truncate" title={livePreview}>
            {livePreview || '—'}
          </div>
          <div className="text-[11px] text-indigo-700">Prochain n° : {settings.seqNext}</div>
        </div>
      </div>

      {/* 1. Modèle de génération */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Hash className="w-4 h-4 text-indigo-700" />
          1. Format & modèle de construction du Code Fabricant (MPN)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Modèle (Pattern)</label>
            <input
              type="text"
              value={settings.pattern}
              onChange={(e) => setSettings({ ...settings, pattern: e.target.value })}
              placeholder="{PREFIX}-{BRAND}-{SEQ}"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {PATTERN_TOKENS.map((t) => (
                <button
                  key={t.token}
                  type="button"
                  onClick={() => insertToken(t.token)}
                  className="px-2 py-1 text-[11px] font-mono bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 border border-slate-200 rounded cursor-pointer"
                >
                  {t.token} <span className="font-sans text-[10px] text-slate-500">({t.label})</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Séparateur</label>
            <select
              value={settings.separator}
              onChange={(e) => setSettings({ ...settings, separator: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white font-mono"
            >
              <option value="-">Tiret ( - )</option>
              <option value="_">Underscore ( _ )</option>
              <option value="/">Slash ( / )</option>
              <option value="">Aucun séparateur</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Préfixe</label>
            <input
              type="text"
              value={settings.prefix}
              onChange={(e) => setSettings({ ...settings, prefix: e.target.value.slice(0, 16) })}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Suffixe</label>
            <input
              type="text"
              value={settings.suffix}
              onChange={(e) => setSettings({ ...settings, suffix: e.target.value.slice(0, 16) })}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Prochain compteur</label>
            <input
              type="number"
              min={1}
              value={settings.seqNext}
              onChange={(e) => setSettings({ ...settings, seqNext: Math.max(1, Number(e.target.value) || 1) })}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Chiffres (padding)</label>
            <input
              type="number"
              min={1}
              max={10}
              value={settings.seqPadding}
              onChange={(e) => setSettings({ ...settings, seqPadding: Math.min(10, Math.max(1, Number(e.target.value) || 4)) })}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Longueur max.</label>
            <input
              type="number"
              min={6}
              max={70}
              value={settings.maxLength}
              onChange={(e) => setSettings({ ...settings, maxLength: Math.min(70, Math.max(6, Number(e.target.value) || 40)) })}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleTestGenerate}
            className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Simuler un code MPN</span>
          </button>
          {testCode && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(testCode);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="px-2.5 py-1 bg-indigo-50 border border-indigo-200 rounded text-xs font-mono font-bold text-indigo-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{testCode}</span>
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-indigo-500" />}
            </button>
          )}
        </div>
      </div>

      {/* 2. Automatisation & Normalisation */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          2. Automatisation globale, normalisation & exports Marketplaces
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            ['autoGenerateOnCreate', 'Générer automatiquement un MPN à la création manuelle d’un produit'],
            ['autoGenerateOnImport', 'Générer automatiquement un MPN via le Studio Pré-Import Fournisseur'],
            ['autoGenerateOnBulk', 'Générer automatiquement un MPN lors des imports CSV / en masse'],
            ['autoGenerateForVariants', 'Générer automatiquement un MPN distinct pour chaque déclinaison'],
            ['overwriteExisting', 'Remplacer même si un MPN est déjà fourni (forcé par nos règles)'],
            ['uppercaseNormalize', 'Normaliser automatiquement tous les codes MPN en MAJUSCULES'],
            ['stripSpecialChars', 'Nettoyer automatiquement les accents et caractères spéciaux'],
            ['fallbackToSkuIfEmpty', 'Si le MPN est vide, envoyer le SKU interne en secours'],
            ['showInProductForm', 'Afficher le champ « Code Fabricant (MPN) » dans la fiche produit'],
            ['showInVariants', 'Afficher le MPN sur chaque déclinaison produit'],
            ['exportToMarketplaces', 'Exporter vers Amazon, Cdiscount, ManoMano, eBay, Fnac/Darty'],
            ['exportToGoogleShopping', 'Inclure la balise <g:mpn> dans le flux Google Shopping'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-start gap-2.5 text-xs font-medium text-slate-700 p-3 rounded border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={Boolean(settings[key as keyof MpnSettings])}
                onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
                className="mt-0.5"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* 3. Assignation en masse */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-700" />
          3. Assignation MPN en masse sur le catalogue existant
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mode de traitement</label>
            <select
              value={bulkMode}
              onChange={(e) => setBulkMode(e.target.value as 'missing_only' | 'replace_all')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="missing_only">Uniquement les produits / déclinaisons sans MPN</option>
              <option value="replace_all">Régénérer tous les MPN du catalogue avec la règle actuelle</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={bulkIncludeVariants}
              onChange={(e) => setBulkIncludeVariants(e.target.checked)}
            />
            <span>Inclure les déclinaisons</span>
          </label>
        </div>
        <button
          type="button"
          onClick={handleBulkAssign}
          disabled={bulkBusy || !canWrite}
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Wand2 className="w-3.5 h-3.5" />
          <span>{bulkBusy ? 'Génération en cours...' : 'Lancer la génération MPN en masse'}</span>
        </button>
      </div>

      <SupplierFieldPermissionCard
        data={data}
        field="supplierMpn"
        sectionTitle="4. Droit de modification du MPN fournisseur (manuels & dropshipping API / scraper / auto)"
        onRefresh={onRefresh}
        onToast={onToast}
      />

      <AdminStickyActionBar
        title="Règles Code Fabricant (MPN)"
        subtitle={`Modèle actif : ${settings.pattern} · Prochain : ${livePreview}`}
        badge={
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
            MPN
          </span>
        }
        groups={[
          {
            key: 'save',
            label: 'Enregistrer les règles MPN',
            content: (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !canWrite}
                className="px-4 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-xs"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer les règles MPN'}</span>
              </button>
            ),
          },
        ]}
      />
    </div>
  );
};
