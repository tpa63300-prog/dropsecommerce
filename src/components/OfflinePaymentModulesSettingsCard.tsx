import React, { useEffect, useMemo, useState } from 'react';
import {
  Landmark,
  FileCheck2,
  CreditCard,
  Wallet,
  CalendarClock,
  Save,
  CheckCircle2,
  Eye,
  EyeOff,
  PlugZap,
} from 'lucide-react';
import type { ErpModule, ModuleConfigField } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';

interface Props {
  modules: ErpModule[];
  canWrite: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const PAYMENT_CATEGORIES = new Set<string>([
  'payment_bank',
  'payment_wallet',
  'payment_bnpl',
  'payment_offline',
]);

const CATEGORY_LABELS: Record<string, { label: string; badgeCls: string }> = {
  payment_bank: {
    label: 'Carte Bancaire / PSP',
    badgeCls: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  payment_wallet: {
    label: 'Portefeuille / Express',
    badgeCls: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  payment_bnpl: {
    label: 'Paiement en plusieurs fois',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  payment_offline: {
    label: 'Paiement hors-ligne',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

const FALLBACK_SCHEMAS: Record<string, ModuleConfigField[]> = {
  pay_virement: [
    {
      key: 'displayLabel',
      label: 'Libellé affiché au client (Vitrine)',
      type: 'text',
      defaultValue: 'Virement Bancaire (SEPA / Virement Instantané)',
    },
    {
      key: 'bankBeneficiary',
      label: 'Titulaire du compte *',
      type: 'text',
      placeholder: 'Nom officiel de votre société',
    },
    {
      key: 'bankName',
      label: 'Nom de la banque *',
      type: 'text',
      placeholder: 'Ex: BNP Paribas, Crédit Mutuel...',
    },
    {
      key: 'bankIban',
      label: 'IBAN *',
      type: 'text',
      placeholder: 'FR76 XXXX XXXX XXXX XXXX XXXX XXX',
    },
    {
      key: 'bankBic',
      label: 'Code BIC / SWIFT *',
      type: 'text',
      placeholder: 'BNPAFRPPXXX',
    },
    { key: 'minAmount', label: 'Montant minimum (€ TTC)', type: 'number', defaultValue: 1 },
    { key: 'maxAmount', label: 'Montant maximum (€ TTC)', type: 'number', defaultValue: 50000 },
    {
      key: 'customerInfoText',
      label: 'Instructions affichées au client après commande',
      type: 'textarea',
      defaultValue:
        'Merci de noter qu’un virement instantané est traité plus rapidement. Pensez à indiquer votre référence de commande dans le libellé du virement afin d’accélérer l’expédition.',
    },
  ],
  pay_cheque: [
    {
      key: 'displayLabel',
      label: 'Libellé affiché au client (Vitrine)',
      type: 'text',
      defaultValue: 'Paiement par Chèque Bancaire',
    },
    {
      key: 'chequePayableTo',
      label: 'À l’ordre de (Bénéficiaire) *',
      type: 'text',
      placeholder: 'Nom officiel de votre société',
    },
    {
      key: 'chequeAddress',
      label: 'Adresse d’envoi du chèque *',
      type: 'textarea',
      placeholder: 'Adresse postale complète de réception des chèques',
    },
    { key: 'minAmount', label: 'Montant minimum (€ TTC)', type: 'number', defaultValue: 1 },
    { key: 'maxAmount', label: 'Montant maximum (€ TTC)', type: 'number', defaultValue: 5000 },
    {
      key: 'customerInfoText',
      label: 'Instructions affichées au client après commande',
      type: 'textarea',
      defaultValue:
        'Merci de noter que les délais de traitement de votre chèque prennent en compte : sa réception par courrier et son encaissement réel à notre banque. Veuillez inscrire le numéro de commande au dos du chèque.',
    },
  ],
};

function getModuleFields(mod: ErpModule): ModuleConfigField[] {
  if (Array.isArray(mod.configSchema) && mod.configSchema.length > 0) {
    return mod.configSchema;
  }
  if (FALLBACK_SCHEMAS[mod.code]) {
    return FALLBACK_SCHEMAS[mod.code];
  }
  const existingKeys = Object.keys(mod.config || {});
  if (existingKeys.length > 0) {
    return existingKeys.map((k) => {
      const val = (mod.config || {})[k];
      return {
        key: k,
        label: k,
        type:
          typeof val === 'boolean'
            ? 'boolean'
            : typeof val === 'number'
              ? 'number'
              : /secret|password|token|key/i.test(k)
                ? 'password'
                : 'text',
      };
    });
  }
  return [
    {
      key: 'displayLabel',
      label: 'Libellé affiché au client (Vitrine)',
      type: 'text',
      defaultValue: mod.name,
    },
  ];
}

function getModuleIcon(mod: ErpModule) {
  if (mod.code === 'pay_virement') {
    return {
      icon: Landmark,
      boxCls: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    };
  }
  if (mod.code === 'pay_cheque') {
    return {
      icon: FileCheck2,
      boxCls: 'bg-blue-50 border-blue-200 text-blue-700',
    };
  }
  if (mod.category === 'payment_wallet') {
    return {
      icon: Wallet,
      boxCls: 'bg-violet-50 border-violet-200 text-violet-700',
    };
  }
  if (mod.category === 'payment_bnpl') {
    return {
      icon: CalendarClock,
      boxCls: 'bg-amber-50 border-amber-200 text-amber-700',
    };
  }
  return {
    icon: CreditCard,
    boxCls: 'bg-indigo-50 border-indigo-200 text-indigo-700',
  };
}

/**
 * Gestion centralisée de TOUS les modules de paiement actifs (Carte bancaire, Stripe, PayPal,
 * Klarna/Alma, Chèque, Virement SEPA, etc.) dans Paramétrage -> Paiements, Taxes & Emails.
 */
export const OfflinePaymentModulesSettingsCard: React.FC<Props> = ({
  modules,
  canWrite,
  onRefresh,
  onToast,
}) => {
  const activePaymentModules = useMemo(() => {
    const orderRank: Record<string, number> = {
      payment_bank: 1,
      payment_wallet: 2,
      payment_bnpl: 3,
      payment_offline: 4,
    };
    return (modules || [])
      .filter((m) => m.isEnabled && PAYMENT_CATEGORIES.has(m.category))
      .sort((a, b) => {
        const ra = orderRank[a.category] ?? 9;
        const rb = orderRank[b.category] ?? 9;
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name, 'fr');
      });
  }, [modules]);

  const [drafts, setDrafts] = useState<Record<string, Record<string, any>>>({});
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [testingCode, setTestingCode] = useState<string | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const next: Record<string, Record<string, any>> = {};
    for (const mod of activePaymentModules) {
      const fields = getModuleFields(mod);
      const base: Record<string, any> = {};
      for (const f of fields) {
        if (f.defaultValue !== undefined) {
          base[f.key] = f.defaultValue;
        }
      }
      next[mod.code] = { ...base, ...(mod.config || {}) };
    }
    setDrafts(next);
  }, [activePaymentModules]);

  if (activePaymentModules.length === 0) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600">
        Aucun module de paiement n’est actuellement activé. Activez vos modules de paiement (Carte bancaire, Stripe, PayPal, Chèque, Virement SEPA, etc.) dans le menu{' '}
        <strong>Modules &amp; Connecteurs → Paiements</strong> pour les paramétrer directement ici.
      </div>
    );
  }

  const updateField = (code: string, key: string, value: any) => {
    setDrafts((prev) => ({
      ...prev,
      [code]: {
        ...(prev[code] || {}),
        [key]: value,
      },
    }));
  };

  const handleSaveModule = async (mod: ErpModule) => {
    setSavingCode(mod.code);
    try {
      const rawDraft = drafts[mod.code] || {};
      const fields = getModuleFields(mod);
      const normalized: Record<string, any> = { ...(mod.config || {}), ...rawDraft };
      for (const f of fields) {
        if (f.type === 'number' && normalized[f.key] !== '' && normalized[f.key] !== undefined) {
          normalized[f.key] = Number(normalized[f.key]);
        }
        if (f.type === 'boolean') {
          normalized[f.key] = Boolean(normalized[f.key]);
        }
      }
      await apiFetch(`/api/modules/${mod.code}/config`, {
        method: 'PUT',
        body: JSON.stringify({ config: normalized }),
      });
      onToast(`Réglages du module « ${mod.name} » enregistrés.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde du module de paiement.', 'error');
    } finally {
      setSavingCode(null);
    }
  };

  const handleTestModule = async (mod: ErpModule) => {
    setTestingCode(mod.code);
    try {
      const res = await apiFetch<{ message?: string }>(`/api/modules/${mod.code}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: 'test_connection' }),
      });
      onToast(res?.message || `Connexion au module « ${mod.name} » vérifiée.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || `Échec du test de connexion pour « ${mod.name} ».`, 'error');
    } finally {
      setTestingCode(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Modules de paiement actifs ({activePaymentModules.length})
          </h3>
          <p className="text-xs text-slate-500">
            Tous vos moyens de paiement activés (Carte bancaire, PSP, Portefeuilles, 3x/4x, Virement, Chèque) sont paramétrables directement ci-dessous.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {activePaymentModules.map((mod) => {
          const cfg = drafts[mod.code] || {};
          const fields = getModuleFields(mod);
          const { icon: Icon, boxCls } = getModuleIcon(mod);
          const catMeta = CATEGORY_LABELS[mod.category] || {
            label: 'Paiement',
            badgeCls: 'bg-slate-100 text-slate-700 border-slate-200',
          };
          const isOnline = mod.category !== 'payment_offline';

          return (
            <div
              key={mod.code}
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5 shadow-xs flex flex-col justify-between"
            >
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${boxCls}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 truncate">{mod.name}</h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3 h-3 shrink-0" /> Module actif
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${catMeta.badgeCls}`}
                        >
                          {catMeta.label}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isOnline && (
                      <button
                        type="button"
                        disabled={!canWrite || testingCode === mod.code}
                        onClick={() => handleTestModule(mod)}
                        className="px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        title="Tester la connexion API du module"
                      >
                        <PlugZap className="w-3.5 h-3.5 text-amber-600" />
                        <span>{testingCode === mod.code ? 'Test...' : 'Tester'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canWrite || savingCode === mod.code}
                      onClick={() => handleSaveModule(mod)}
                      className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingCode === mod.code ? 'Enreg...' : 'Enregistrer'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {fields.map((field) => {
                    const val = cfg[field.key] ?? field.defaultValue ?? '';
                    const isWide =
                      field.type === 'textarea' ||
                      field.type === 'boolean' ||
                      /label|iban|address|url|webhook|key|secret|token|client|merchant|info/i.test(
                        field.key
                      );
                    const secretId = `${mod.code}:${field.key}`;
                    const isRevealed = Boolean(revealedSecrets[secretId]);

                    if (field.type === 'boolean') {
                      return (
                        <label
                          key={field.key}
                          className="sm:col-span-2 flex items-center gap-2 p-2 rounded border border-slate-200 bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(val)}
                            disabled={!canWrite}
                            onChange={(e) => updateField(mod.code, field.key, e.target.checked)}
                          />
                          <span className="font-medium text-slate-800">{field.label}</span>
                        </label>
                      );
                    }

                    return (
                      <div key={field.key} className={isWide ? 'sm:col-span-2' : ''}>
                        <label className="block font-medium text-slate-700 mb-1">
                          {field.label}
                        </label>
                        {field.type === 'textarea' ? (
                          <textarea
                            rows={2}
                            disabled={!canWrite}
                            value={String(val ?? '')}
                            placeholder={field.placeholder}
                            onChange={(e) => updateField(mod.code, field.key, e.target.value)}
                            className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                          />
                        ) : field.type === 'select' ? (
                          <select
                            disabled={!canWrite}
                            value={String(val ?? '')}
                            onChange={(e) => updateField(mod.code, field.key, e.target.value)}
                            className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900"
                          >
                            {(field.options || []).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : field.type === 'password' ? (
                          <div className="relative">
                            <input
                              type={isRevealed ? 'text' : 'password'}
                              disabled={!canWrite}
                              value={String(val ?? '')}
                              placeholder={field.placeholder || '••••••••••••'}
                              onChange={(e) => updateField(mod.code, field.key, e.target.value)}
                              className="w-full px-2.5 py-2 pr-8 border border-slate-300 rounded font-mono bg-white text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedSecrets((prev) => ({
                                  ...prev,
                                  [secretId]: !prev[secretId],
                                }))
                              }
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                              title={isRevealed ? 'Masquer' : 'Afficher'}
                            >
                              {isRevealed ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : field.type === 'number' ? (
                          <input
                            type="number"
                            disabled={!canWrite}
                            value={val === '' ? '' : Number(val)}
                            placeholder={field.placeholder}
                            onChange={(e) =>
                              updateField(
                                mod.code,
                                field.key,
                                e.target.value === '' ? '' : Number(e.target.value)
                              )
                            }
                            className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono bg-white text-slate-900"
                          />
                        ) : (
                          <input
                            type="text"
                            disabled={!canWrite}
                            value={String(val ?? '')}
                            placeholder={field.placeholder}
                            onChange={(e) => updateField(mod.code, field.key, e.target.value)}
                            className={`w-full px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-900 ${
                              /iban|bic|swift|id|key/i.test(field.key) ? 'font-mono' : ''
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
