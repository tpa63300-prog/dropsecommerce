import React, { useMemo, useState } from 'react';
import {
  Coins,
  RefreshCw,
  Plus,
  Trash2,
  Star,
  Check,
  ShieldCheck,
  Tag,
  Save,
  Edit3,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  BootstrapData,
  Currency,
  ProductCondition,
  ProductWarranty,
} from '../types/erp.ts';

interface TabProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

// =========================================================================
// PART E : GESTION DES DEVISES & TAUX DE CHANGE
// =========================================================================
export const CurrenciesSettingsPanel: React.FC<TabProps> = ({ data, onRefresh, onToast, canWrite }) => {
  const currencies = useMemo(
    () =>
      [...(data.currencies || [])].sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return a.sortOrder - b.sortOrder;
      }),
    [data.currencies]
  );

  const [refreshingRates, setRefreshingRates] = useState(false);
  const [interval, setIntervalVal] = useState<'manual' | '6h' | '12h' | '24h' | 'weekly'>(
    data.company?.adminUiConfig?.currencyRateRefreshInterval || '24h'
  );
  const [savingInterval, setSavingInterval] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Currency | null>(null);
  const [form, setForm] = useState({
    isoCode: '',
    name: '',
    symbol: '',
    exchangeRate: 1,
    decimals: 2,
    symbolPosition: 'after' as 'before' | 'after',
    isDefault: false,
    isActive: true,
    sortOrder: 25,
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      isoCode: '',
      name: '',
      symbol: '',
      exchangeRate: 1,
      decimals: 2,
      symbolPosition: 'after',
      isDefault: false,
      isActive: true,
      sortOrder: (currencies.length + 1) * 10,
    });
    setShowForm(true);
  };

  const openEdit = (c: Currency) => {
    setEditing(c);
    setForm({
      isoCode: c.isoCode,
      name: c.name,
      symbol: c.symbol,
      exchangeRate: c.exchangeRate,
      decimals: c.decimals,
      symbolPosition: c.symbolPosition,
      isDefault: c.isDefault,
      isActive: c.isActive,
      sortOrder: c.sortOrder,
    });
    setShowForm(true);
  };

  const handleSaveCurrency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    try {
      if (editing) {
        await apiFetch(`/api/currencies/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        onToast(`Devise ${form.isoCode.toUpperCase()} mise à jour.`);
      } else {
        await apiFetch('/api/currencies', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        onToast(`Devise ${form.isoCode.toUpperCase()} ajoutée.`);
      }
      setShowForm(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde de la devise.', 'error');
    }
  };

  const handleToggleActive = async (c: Currency) => {
    if (!canWrite || c.isDefault) return;
    try {
      await apiFetch(`/api/currencies/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !c.isActive }),
      });
      await onRefresh();
      onToast(`Devise ${c.isoCode} ${!c.isActive ? 'activée' : 'désactivée'}.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur modification devise.', 'error');
    }
  };

  const handleSetDefault = async (c: Currency) => {
    if (!canWrite || c.isDefault) return;
    try {
      await apiFetch(`/api/currencies/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isDefault: true, isActive: true }),
      });
      await onRefresh();
      onToast(`${c.name} (${c.isoCode}) définie comme devise par défaut.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur définition devise par défaut.', 'error');
    }
  };

  const handleDelete = async (c: Currency) => {
    if (!canWrite || c.isDefault) return;
    try {
      await apiFetch(`/api/currencies/${c.id}`, { method: 'DELETE' });
      await onRefresh();
      onToast(`Devise ${c.isoCode} supprimée.`);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de supprimer cette devise.', 'error');
    }
  };

  const handleRefreshRates = async () => {
    if (!canWrite) return;
    setRefreshingRates(true);
    try {
      const res = await apiFetch<{ updatedCount: number; source: string }>('/api/currencies/refresh-rates', {
        method: 'POST',
      });
      await onRefresh();
      onToast(`${res.updatedCount} taux de change actualisés (${res.source}).`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’actualisation des taux.', 'error');
    } finally {
      setRefreshingRates(false);
    }
  };

  const handleSaveInterval = async () => {
    if (!canWrite || !data.company) return;
    setSavingInterval(true);
    try {
      await apiFetch('/api/settings/company', {
        method: 'PUT',
        body: JSON.stringify({
          adminUiConfig: {
            ...(data.company.adminUiConfig || {}),
            currencyRateRefreshInterval: interval,
          },
        }),
      });
      await onRefresh();
      onToast('Fréquence d’actualisation des taux enregistrée.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur enregistrement fréquence.', 'error');
    } finally {
      setSavingInterval(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Coins className="w-4 h-4 text-blue-700" />
            <span>Devises &amp; Taux de change (EUR par défaut + 20 devises internationales)</span>
          </h3>
          <p className="text-xs text-slate-500">
            Activez les devises souhaitées pour votre boutique client, vos achats fournisseurs (USD/CNY/GBP…) et l’aperçu de conversion dans l’administration.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs">
            <span className="text-slate-500">Auto-synchro :</span>
            <select
              value={interval}
              disabled={!canWrite}
              onChange={(e) => setIntervalVal(e.target.value as any)}
              className="bg-transparent font-semibold text-slate-800 focus:outline-none"
            >
              <option value="manual">Manuelle</option>
              <option value="6h">Toutes les 6h</option>
              <option value="12h">Toutes les 12h</option>
              <option value="24h">Quotidienne (24h)</option>
              <option value="weekly">Hebdomadaire</option>
            </select>
            <button
              type="button"
              disabled={!canWrite || savingInterval}
              onClick={handleSaveInterval}
              className="text-blue-700 hover:text-blue-900 font-semibold cursor-pointer ml-1"
            >
              OK
            </button>
          </div>
          <button
            type="button"
            disabled={!canWrite || refreshingRates}
            onClick={handleRefreshRates}
            className="px-3 py-1.5 text-xs font-semibold border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
            <span>{refreshingRates ? 'Actualisation…' : 'Actualiser taux BCE maintenant'}</span>
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={openCreate}
            className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter une devise</span>
          </button>
        </div>
      </div>

      {data.company?.adminUiConfig?.currencyLastSyncedAt && (
        <div className="text-[11px] text-slate-500 px-1">
          Dernière synchronisation officielle des taux :{' '}
          <strong className="font-mono">
            {new Date(data.company.adminUiConfig.currencyLastSyncedAt).toLocaleString('fr-FR')}
          </strong>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSaveCurrency} className="bg-blue-50/50 border border-blue-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900">
              {editing ? `Modifier la devise ${editing.isoCode}` : 'Nouvelle devise'}
            </h4>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Code ISO (3 car.)</label>
              <input
                required
                maxLength={3}
                value={form.isoCode}
                onChange={(e) => setForm((f) => ({ ...f, isoCode: e.target.value.toUpperCase() }))}
                placeholder="USD"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono uppercase"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Nom de la devise</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Dollar américain"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Symbole</label>
              <input
                required
                value={form.symbol}
                onChange={(e) => setForm((f) => ({ ...f, symbol: e.target.value }))}
                placeholder="$"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Taux (1 EUR =)</label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                required
                value={form.exchangeRate}
                onChange={(e) => setForm((f) => ({ ...f, exchangeRate: Number(e.target.value) }))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Position symbole</label>
              <select
                value={form.symbolPosition}
                onChange={(e) => setForm((f) => ({ ...f, symbolPosition: e.target.value as any }))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="after">Après (10,00 €)</option>
                <option value="before">Avant ($10.00)</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                />
                <span>Active sur la boutique</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                />
                <span>Devise par défaut</span>
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Enregistrer</span>
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2.5">Code</th>
              <th className="px-4 py-2.5">Devise</th>
              <th className="px-4 py-2.5">Symbole</th>
              <th className="px-4 py-2.5 text-right">Taux (1 € =)</th>
              <th className="px-4 py-2.5 text-right">Aperçu 100 €</th>
              <th className="px-4 py-2.5 text-center">Statut</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {currencies.map((c) => {
              const previewVal = (100 * c.exchangeRate).toFixed(c.decimals);
              const previewFormatted = c.symbolPosition === 'before' ? `${c.symbol}${previewVal}` : `${previewVal} ${c.symbol}`;
              return (
                <tr key={c.id} className={c.isDefault ? 'bg-blue-50/40' : 'hover:bg-slate-50'}>
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">
                    {c.isoCode}
                    {c.isDefault && (
                      <span className="ml-2 text-[10px] font-sans font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">
                        Par défaut
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{c.name}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{c.symbol}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                    {Number(c.exchangeRate).toFixed(4)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                    {previewFormatted}
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    <button
                      type="button"
                      disabled={!canWrite || c.isDefault}
                      onClick={() => handleToggleActive(c)}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer disabled:cursor-default ${
                        c.isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}
                    >
                      {c.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {!c.isDefault && (
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => handleSetDefault(c)}
                          title="Définir par défaut"
                          className="p-1 text-slate-400 hover:text-amber-600 cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => openEdit(c)}
                        title="Modifier"
                        className="p-1 text-slate-400 hover:text-blue-700 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {!c.isDefault && (
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => handleDelete(c)}
                          title="Supprimer"
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// =========================================================================
// PART I : PARAMÉTRAGE DES GARANTIES PRODUITS
// =========================================================================
export const WarrantiesSettingsPanel: React.FC<TabProps> = ({ data, onRefresh, onToast, canWrite }) => {
  const warranties = useMemo(
    () => [...(data.productWarranties || [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [data.productWarranties]
  );

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProductWarranty | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    durationMonths: 24,
    description: '',
    showOnStorefront: true,
    showOnPdf: true,
    isDefault: false,
    sortOrder: 10,
    isActive: true,
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      code: '',
      name: '',
      durationMonths: 24,
      description: '',
      showOnStorefront: true,
      showOnPdf: true,
      isDefault: false,
      sortOrder: (warranties.length + 1) * 10,
      isActive: true,
    });
    setShowForm(true);
  };

  const openEdit = (w: ProductWarranty) => {
    setEditing(w);
    setForm({
      code: w.code,
      name: w.name,
      durationMonths: w.durationMonths,
      description: w.description || '',
      showOnStorefront: w.showOnStorefront,
      showOnPdf: w.showOnPdf,
      isDefault: w.isDefault,
      sortOrder: w.sortOrder,
      isActive: w.isActive,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    try {
      if (editing) {
        await apiFetch(`/api/settings/warranties/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        onToast(`Garantie « ${form.name} » mise à jour.`);
      } else {
        await apiFetch('/api/settings/warranties', { method: 'POST', body: JSON.stringify(form) });
        onToast(`Garantie « ${form.name} » créée.`);
      }
      setShowForm(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde garantie.', 'error');
    }
  };

  const handleDelete = async (w: ProductWarranty) => {
    if (!canWrite) return;
    try {
      await apiFetch(`/api/settings/warranties/${w.id}`, { method: 'DELETE' });
      await onRefresh();
      onToast(`Garantie « ${w.name} » supprimée.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur suppression garantie.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>Garanties Produits (Boutique, Documents PDF &amp; Règles Fournisseurs)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Définissez vos durées de garantie (1 an, 2 ans légale, 3 ans constructeur, sans garantie…) utilisables sur vos fiches produits, factures PDF et règles dropshipping par catégorie.
          </p>
        </div>
        <button
          type="button"
          disabled={!canWrite}
          onClick={openCreate}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nouvelle garantie</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-emerald-50/40 border border-emerald-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900">
              {editing ? `Modifier « ${editing.name} »` : 'Créer une garantie produit'}
            </h4>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Code interne</label>
              <input
                required
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') }))}
                placeholder="warranty_24m"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Libellé affiché</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Garantie légale de conformité 2 ans"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Durée (mois)</label>
              <input
                type="number"
                min={0}
                max={240}
                value={form.durationMonths}
                onChange={(e) => setForm((f) => ({ ...f, durationMonths: Number(e.target.value) }))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block font-semibold text-slate-700 mb-1">Description / conditions SAV</label>
              <input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Couvre les défauts de fabrication pendant 24 mois pièces et main-d’œuvre."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showOnStorefront}
                  onChange={(e) => setForm((f) => ({ ...f, showOnStorefront: e.target.checked }))}
                />
                <span>Afficher sur la boutique</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showOnPdf}
                  onChange={(e) => setForm((f) => ({ ...f, showOnPdf: e.target.checked }))}
                />
                <span>Imprimer sur les PDF</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                />
                <span>Garantie par défaut</span>
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Enregistrer</span>
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {warranties.map((w) => (
          <div key={w.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-900">{w.name}</span>
                <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                  {w.durationMonths} mois
                </span>
                {w.isDefault && (
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                    Par défaut
                  </span>
                )}
              </div>
              {w.description && <p className="text-xs text-slate-500">{w.description}</p>}
              <div className="text-[11px] text-slate-400 flex items-center gap-3">
                <span>Code : {w.code}</span>
                <span>· Boutique : {w.showOnStorefront ? 'Oui' : 'Non'}</span>
                <span>· Documents PDF : {w.showOnPdf ? 'Oui' : 'Non'}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => openEdit(w)}
                className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                Modifier
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => handleDelete(w)}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// =========================================================================
// PART I : PARAMÉTRAGE DES ÉTATS DE PRODUITS
// =========================================================================
export const ProductConditionsSettingsPanel: React.FC<TabProps> = ({ data, onRefresh, onToast, canWrite }) => {
  const conditions = useMemo(
    () => [...(data.productConditions || [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [data.productConditions]
  );

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProductCondition | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    description: '',
    googleCondition: 'new' as 'new' | 'refurbished' | 'used',
    marketplaceCode: 'NEW',
    badgeColor: '#16A34A',
    showOnStorefront: true,
    showOnPdf: true,
    isDefault: false,
    sortOrder: 10,
    isActive: true,
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      code: '',
      name: '',
      description: '',
      googleCondition: 'new',
      marketplaceCode: 'NEW',
      badgeColor: '#16A34A',
      showOnStorefront: true,
      showOnPdf: true,
      isDefault: false,
      sortOrder: (conditions.length + 1) * 10,
      isActive: true,
    });
    setShowForm(true);
  };

  const openEdit = (c: ProductCondition) => {
    setEditing(c);
    setForm({
      code: c.code,
      name: c.name,
      description: c.description || '',
      googleCondition: c.googleCondition,
      marketplaceCode: c.marketplaceCode || 'NEW',
      badgeColor: c.badgeColor || '#16A34A',
      showOnStorefront: c.showOnStorefront,
      showOnPdf: c.showOnPdf,
      isDefault: c.isDefault,
      sortOrder: c.sortOrder,
      isActive: c.isActive,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    try {
      if (editing) {
        await apiFetch(`/api/settings/product-conditions/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        onToast(`État « ${form.name} » mis à jour.`);
      } else {
        await apiFetch('/api/settings/product-conditions', { method: 'POST', body: JSON.stringify(form) });
        onToast(`État « ${form.name} » créé.`);
      }
      setShowForm(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde état produit.', 'error');
    }
  };

  const handleDelete = async (c: ProductCondition) => {
    if (!canWrite) return;
    try {
      await apiFetch(`/api/settings/product-conditions/${c.id}`, { method: 'DELETE' });
      await onRefresh();
      onToast(`État « ${c.name} » supprimé.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur suppression état produit.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Tag className="w-4 h-4 text-blue-700" />
            <span>États du Produit (Neuf, Reconditionné, Occasion, Déstockage…)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Utilisés sur les fiches produits, les documents PDF, le flux Google Shopping, les marketplaces et le matching dropshipping.
          </p>
        </div>
        <button
          type="button"
          disabled={!canWrite}
          onClick={openCreate}
          className="px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nouvel état</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-blue-50/40 border border-blue-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900">
              {editing ? `Modifier « ${editing.name} »` : 'Créer un état de produit'}
            </h4>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Code</label>
              <input
                required
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') }))}
                placeholder="refurbished_a"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Libellé affiché</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Reconditionné — Comme neuf (Grade A)"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Norme Google / MP</label>
              <select
                value={form.googleCondition}
                onChange={(e) => setForm((f) => ({ ...f, googleCondition: e.target.value as any }))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="new">new (Neuf)</option>
                <option value="refurbished">refurbished (Reconditionné)</option>
                <option value="used">used (Occasion)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Couleur repère</label>
              <input
                type="color"
                value={form.badgeColor}
                onChange={(e) => setForm((f) => ({ ...f, badgeColor: e.target.value }))}
                className="w-full h-8 p-0.5 border border-slate-300 rounded bg-white cursor-pointer"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block font-semibold text-slate-700 mb-1">Description détaillée</label>
              <input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Produit neuf sous emballage scellé d’origine."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showOnStorefront}
                  onChange={(e) => setForm((f) => ({ ...f, showOnStorefront: e.target.checked }))}
                />
                <span>Afficher sur la boutique</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showOnPdf}
                  onChange={(e) => setForm((f) => ({ ...f, showOnPdf: e.target.checked }))}
                />
                <span>Imprimer sur les PDF</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                />
                <span>État par défaut</span>
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Enregistrer</span>
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {conditions.map((c) => (
          <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: c.badgeColor || '#16A34A' }}
                />
                <span className="text-xs font-bold text-slate-900">{c.name}</span>
                <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                  Google: {c.googleCondition}
                </span>
                {c.isDefault && (
                  <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                    Par défaut
                  </span>
                )}
              </div>
              {c.description && <p className="text-xs text-slate-500">{c.description}</p>}
              <div className="text-[11px] text-slate-400 flex items-center gap-3">
                <span>Code : {c.code}</span>
                <span>· Boutique : {c.showOnStorefront ? 'Oui' : 'Non'}</span>
                <span>· Documents PDF : {c.showOnPdf ? 'Oui' : 'Non'}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => openEdit(c)}
                className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                Modifier
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => handleDelete(c)}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
