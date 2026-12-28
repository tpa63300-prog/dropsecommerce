import React, { useEffect, useMemo, useState } from 'react';
import { Landmark, FileCheck2, Save, CheckCircle2 } from 'lucide-react';
import type { ErpModule } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';

interface Props {
  modules: ErpModule[];
  canWrite: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

/**
 * Réglages directs des modules Chèque Bancaire & Virement Bancaire (SEPA)
 * affichés dans Paramétrage -> Paiements, Taxes & Emails dès qu'ils sont actifs.
 */
export const OfflinePaymentModulesSettingsCard: React.FC<Props> = ({
  modules,
  canWrite,
  onRefresh,
  onToast,
}) => {
  const chequeMod = useMemo(
    () => modules.find((m) => m.code === 'pay_cheque' && m.isEnabled),
    [modules]
  );
  const virementMod = useMemo(
    () => modules.find((m) => m.code === 'pay_virement' && m.isEnabled),
    [modules]
  );

  const [chequeCfg, setChequeCfg] = useState<Record<string, any>>({});
  const [virementCfg, setVirementCfg] = useState<Record<string, any>>({});
  const [savingCode, setSavingCode] = useState<string | null>(null);

  useEffect(() => {
    if (chequeMod) {
      setChequeCfg({
        displayLabel: 'Paiement par Chèque Bancaire',
        chequePayableTo: '',
        chequeAddress: '',
        minAmount: 1,
        maxAmount: 5000,
        customerInfoText:
          'Merci de noter que les délais de traitement de votre chèque prennent en compte : sa réception par courrier et son encaissement réel à notre banque. Veuillez inscrire le numéro de commande au dos du chèque.',
        ...(chequeMod.config || {}),
      });
    }
  }, [chequeMod]);

  useEffect(() => {
    if (virementMod) {
      setVirementCfg({
        displayLabel: 'Virement Bancaire (SEPA / Virement Instantané)',
        bankBeneficiary: '',
        bankName: '',
        bankIban: '',
        bankBic: '',
        minAmount: 1,
        maxAmount: 50000,
        customerInfoText:
          'Merci de noter qu’un virement instantané est traité plus rapidement. Pensez à indiquer votre référence de commande dans le libellé du virement afin d’accélérer l’expédition.',
        ...(virementMod.config || {}),
      });
    }
  }, [virementMod]);

  if (!chequeMod && !virementMod) {
    return null;
  }

  const handleSaveModule = async (mod: ErpModule, nextConfig: Record<string, any>) => {
    setSavingCode(mod.code);
    try {
      await apiFetch(`/api/modules/${mod.code}/config`, {
        method: 'PUT',
        body: JSON.stringify({
          config: {
            ...(mod.config || {}),
            ...nextConfig,
            minAmount: Number(nextConfig.minAmount ?? 1),
            maxAmount: Number(nextConfig.maxAmount ?? 50000),
          },
        }),
      });
      onToast(`Réglages « ${mod.name} » enregistrés.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde du module de paiement.', 'error');
    } finally {
      setSavingCode(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Réglages des moyens de paiement actifs (Chèque &amp; Virement bancaire)
          </h3>
          <p className="text-xs text-slate-500">
            Ces modules sont actifs sur votre boutique : modifiez ici directement vos coordonnées bancaires, ordre du chèque, montants et textes clients.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {virementMod && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                  <Landmark className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Virement Bancaire (SEPA)</h4>
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Module actif
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={!canWrite || savingCode === 'pay_virement'}
                onClick={() => handleSaveModule(virementMod, virementCfg)}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingCode === 'pay_virement' ? 'Enreg...' : 'Enregistrer'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Libellé affiché au client (Vitrine)</label>
                <input
                  type="text"
                  value={virementCfg.displayLabel || ''}
                  onChange={(e) => setVirementCfg({ ...virementCfg, displayLabel: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Titulaire du compte *</label>
                <input
                  type="text"
                  value={virementCfg.bankBeneficiary || ''}
                  onChange={(e) => setVirementCfg({ ...virementCfg, bankBeneficiary: e.target.value })}
                  placeholder="Nom officiel de votre société"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nom de la banque *</label>
                <input
                  type="text"
                  value={virementCfg.bankName || ''}
                  onChange={(e) => setVirementCfg({ ...virementCfg, bankName: e.target.value })}
                  placeholder="Ex: BNP Paribas, Crédit Mutuel..."
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">IBAN *</label>
                <input
                  type="text"
                  value={virementCfg.bankIban || ''}
                  onChange={(e) => setVirementCfg({ ...virementCfg, bankIban: e.target.value })}
                  placeholder="FR76 XXXX XXXX XXXX XXXX XXXX XXX"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Code BIC / SWIFT *</label>
                <input
                  type="text"
                  value={virementCfg.bankBic || ''}
                  onChange={(e) => setVirementCfg({ ...virementCfg, bankBic: e.target.value })}
                  placeholder="BNPAFRPPXXX"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Min (€)</label>
                  <input
                    type="number"
                    value={virementCfg.minAmount ?? 1}
                    onChange={(e) => setVirementCfg({ ...virementCfg, minAmount: Number(e.target.value) })}
                    className="w-full px-2 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Max (€)</label>
                  <input
                    type="number"
                    value={virementCfg.maxAmount ?? 50000}
                    onChange={(e) => setVirementCfg({ ...virementCfg, maxAmount: Number(e.target.value) })}
                    className="w-full px-2 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Instructions affichées au client après commande
                </label>
                <textarea
                  rows={3}
                  value={virementCfg.customerInfoText || ''}
                  onChange={(e) => setVirementCfg({ ...virementCfg, customerInfoText: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
            </div>
          </div>
        )}

        {chequeMod && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
                  <FileCheck2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Paiement par Chèque Bancaire</h4>
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Module actif
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={!canWrite || savingCode === 'pay_cheque'}
                onClick={() => handleSaveModule(chequeMod, chequeCfg)}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingCode === 'pay_cheque' ? 'Enreg...' : 'Enregistrer'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Libellé affiché au client (Vitrine)</label>
                <input
                  type="text"
                  value={chequeCfg.displayLabel || ''}
                  onChange={(e) => setChequeCfg({ ...chequeCfg, displayLabel: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">À l’ordre de (Bénéficiaire) *</label>
                <input
                  type="text"
                  value={chequeCfg.chequePayableTo || ''}
                  onChange={(e) => setChequeCfg({ ...chequeCfg, chequePayableTo: e.target.value })}
                  placeholder="Nom officiel de votre société"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Adresse d’envoi du chèque *</label>
                <textarea
                  rows={2}
                  value={chequeCfg.chequeAddress || ''}
                  onChange={(e) => setChequeCfg({ ...chequeCfg, chequeAddress: e.target.value })}
                  placeholder="Adresse postale complète de réception des chèques"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Montant minimum (€ TTC)</label>
                <input
                  type="number"
                  value={chequeCfg.minAmount ?? 1}
                  onChange={(e) => setChequeCfg({ ...chequeCfg, minAmount: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Montant maximum (€ TTC)</label>
                <input
                  type="number"
                  value={chequeCfg.maxAmount ?? 5000}
                  onChange={(e) => setChequeCfg({ ...chequeCfg, maxAmount: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Instructions affichées au client après commande
                </label>
                <textarea
                  rows={3}
                  value={chequeCfg.customerInfoText || ''}
                  onChange={(e) => setChequeCfg({ ...chequeCfg, customerInfoText: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
