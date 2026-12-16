import React, { useEffect, useState } from 'react';
import { BootstrapData, RioIossConfig } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { Globe, Save, RefreshCw, ShieldCheck } from 'lucide-react';

interface RioAndEuVatPanelProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

const DEFAULT_RIO: RioIossConfig = {
  rioNumber: '',
  eoriNumber: '',
  iossEnabled: true,
  autoIncludeOnChinaOrders: true,
  thresholdEur: 150,
  customsNotes: '',
};

export const RioAndEuVatPanel: React.FC<RioAndEuVatPanelProps> = ({
  data,
  onRefresh,
  onToast,
  canWrite,
}) => {
  const [rio, setRio] = useState<RioIossConfig>(() => ({
    ...DEFAULT_RIO,
    ...(data.company?.rioIossConfig || {}),
  }));
  const [savingRio, setSavingRio] = useState(false);
  const [syncingVat, setSyncingVat] = useState(false);

  useEffect(() => {
    if (data.company?.rioIossConfig) {
      setRio({ ...DEFAULT_RIO, ...data.company.rioIossConfig });
    }
  }, [data.company?.rioIossConfig]);

  const handleSaveRio = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRio(true);
    try {
      await apiFetch('/api/settings/rio-ioss', {
        method: 'PUT',
        body: JSON.stringify(rio),
      });
      onToast('Configuration RIO / IOSS & EORI enregistrée.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de la sauvegarde RIO/IOSS.', 'error');
    } finally {
      setSavingRio(false);
    }
  };

  const handleSyncEuVat = async () => {
    setSyncingVat(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/settings/taxes/sync-eu', {
        method: 'POST',
      });
      onToast(res.message || 'Taux de TVA européens synchronisés.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de la synchronisation TVA UE.', 'error');
    } finally {
      setSyncingVat(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Gestion Numéro RIO / IOSS Import Chine */}
      <form onSubmit={handleSaveRio} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              <span>Numéro RIO / IOSS & EORI — Importations depuis la Chine & Hors-UE</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Renseignez votre numéro RIO / IOSS (Guichet Unique Importation UE, colis ≤ 150 €) et votre numéro EORI. Ils seront automatiquement transmis aux commandes fournisseurs expédiées depuis la Chine (CN) pour éviter la double taxation douanière.
            </p>
          </div>
          {canWrite && (
            <button
              type="submit"
              disabled={savingRio}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingRio ? 'Enregistrement...' : 'Enregistrer RIO / IOSS'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Numéro RIO / IOSS Import Chine</label>
            <input
              type="text"
              value={rio.rioNumber}
              onChange={(e) => setRio({ ...rio, rioNumber: e.target.value })}
              placeholder="ex: IM2500123456"
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono uppercase"
            />
            <p className="text-[11px] text-slate-400 mt-1">Format standard UE : IM + 10 chiffres (déclaration import Chine).</p>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Numéro EORI Douane (optionnel)</label>
            <input
              type="text"
              value={rio.eoriNumber}
              onChange={(e) => setRio({ ...rio, eoriNumber: e.target.value })}
              placeholder="ex: FR12345678900012"
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono uppercase"
            />
            <p className="text-[11px] text-slate-400 mt-1">Pour les colis &gt; 150 € ou importations B2B.</p>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Seuil IOSS (€ HT / colis)</label>
            <input
              type="number"
              min={0}
              max={10000}
              value={rio.thresholdEur}
              onChange={(e) => setRio({ ...rio, thresholdEur: Number(e.target.value) || 150 })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
            <p className="text-[11px] text-slate-400 mt-1">Seuil légal européen IOSS : 150 €.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-1">
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={rio.iossEnabled}
                onChange={(e) => setRio({ ...rio, iossEnabled: e.target.checked })}
              />
              <span>Activer le régime RIO / IOSS pour les importations Chine</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
              <input
                type="checkbox"
                checked={rio.autoIncludeOnChinaOrders}
                onChange={(e) => setRio({ ...rio, autoIncludeOnChinaOrders: e.target.checked })}
              />
              <span>Inclure automatiquement le n° RIO dans les commandes fournisseurs Chine (API & manuelles)</span>
            </label>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Instructions douanières par défaut</label>
            <input
              type="text"
              value={rio.customsNotes}
              onChange={(e) => setRio({ ...rio, customsNotes: e.target.value })}
              placeholder="ex: Mentionner RIO sur étiquette CN22/CN23 — Ne pas joindre de facture fournisseur"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
        </div>
      </form>

      {/* Bandeau Synchronisation TVA Zone Euro & UE (style PrestaShop) */}
      <div className="bg-blue-50/80 border border-blue-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-blue-950">
          <Globe className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">TVA par pays — Zone Euro & Union Européenne (style PrestaShop OSS)</div>
            <div className="text-blue-900/80 mt-0.5">
              Importez ou mettez à jour en 1 clic les 29 taux de TVA officiels en vigueur (France 20% / 10% / 5,5%, Zone Euro complète, UE-27 + Suisse & Royaume-Uni).
            </div>
          </div>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={handleSyncEuVat}
            disabled={syncingVat}
            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingVat ? 'animate-spin' : ''}`} />
            <span>{syncingVat ? 'Synchronisation...' : 'Importer / Synchro TVA Zone Euro & UE (29)'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
