import React, { useEffect, useMemo, useState } from 'react';
import {
  Blocks,
  Search,
  Save,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  Sliders,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ErpModule } from '../types/erp.ts';
import {
  getPlacementSummary,
  readModulePlacement,
  writePlacementToConfig,
  type ModulePlacementConfig,
} from '../lib/modulePlacement.ts';
import { ModulePlacementEditor } from './ModulePlacementEditor.tsx';
import {
  MyPosPaymentPanel,
  SiteSecurityShieldPanel,
} from './modules/CommerceSecurityModulesPanels.tsx';

interface ActiveModulesSettingsHubProps {
  data: BootstrapData;
  initialModuleCode?: string | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  onNavigateWorkspace?: (
    target:
      | 'sav'
      | 'dropship_suppliers'
      | 'marketplaces_google'
      | 'catalog'
      | 'accounting'
      | 'module_matching'
      | 'modules'
  ) => void;
}

type ModuleGroupSection = {
  id: string;
  label: string;
  categories: string[];
  workspaceTarget:
    | 'sav'
    | 'dropship_suppliers'
    | 'marketplaces_google'
    | 'catalog'
    | 'accounting'
    | 'module_matching'
    | 'modules';
  workspaceLabel: string;
};

/**
 * Architecture pérenne de classement des configurations de TOUS les modules actifs (actuels & futurs)
 * dans Paramétrage → Modules actifs (Configurations).
 */
const MODULE_SETTINGS_SECTIONS: ModuleGroupSection[] = [
  {
    id: 'sav_relation',
    label: 'SAV, Retours RMA & Relation Client',
    categories: ['sav_returns', 'reviews'],
    workspaceTarget: 'sav',
    workspaceLabel: 'Ouvrir le menu SAV',
  },
  {
    id: 'catalog_content',
    label: 'Catalogue, Code Fabricant & Contenus',
    categories: ['catalog_content', 'ean', 'video_ai'],
    workspaceTarget: 'catalog',
    workspaceLabel: 'Ouvrir le Catalogue',
  },
  {
    id: 'shipping_stock',
    label: 'Livraison, Transporteurs & Entrepôts',
    categories: ['shipping', 'warehouse_stock'],
    workspaceTarget: 'module_matching',
    workspaceLabel: 'Ouvrir Matching Transporteurs',
  },
  {
    id: 'suppliers_dropship',
    label: 'Fournisseurs Dropshipping & Prix',
    categories: ['supplier_connector', 'pricing_margin'],
    workspaceTarget: 'dropship_suppliers',
    workspaceLabel: 'Ouvrir Fournisseurs dropship',
  },
  {
    id: 'marketplaces_marketing_seo',
    label: 'Marketplaces, Google Ads, Marketing & SEO',
    categories: ['marketplace_connector', 'marketing', 'seo', 'conversion_ux', 'analytics'],
    workspaceTarget: 'marketplaces_google',
    workspaceLabel: 'Ouvrir Marketplaces & Google',
  },
  {
    id: 'payments_accounting',
    label: 'Paiements, Comptabilité & Finances',
    categories: ['accounting', 'payment_bank', 'payment_wallet', 'payment_bnpl', 'payment_offline'],
    workspaceTarget: 'accounting',
    workspaceLabel: 'Ouvrir Comptabilité EBP',
  },
  {
    id: 'security_automation',
    label: 'Sécurité, B2B & Automatisations',
    categories: ['security_b2b', 'automation'],
    workspaceTarget: 'modules',
    workspaceLabel: 'Gérer dans Modules',
  },
];

function getModuleSection(mod: ErpModule): ModuleGroupSection {
  return (
    MODULE_SETTINGS_SECTIONS.find((s) => s.categories.includes(mod.category)) ||
    MODULE_SETTINGS_SECTIONS[MODULE_SETTINGS_SECTIONS.length - 1]
  );
}

export const ActiveModulesSettingsHub: React.FC<ActiveModulesSettingsHubProps> = ({
  data,
  initialModuleCode,
  onRefresh,
  onToast,
  canWrite,
  onNavigateWorkspace,
}) => {
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState<string>(initialModuleCode || '');
  const [configDraft, setConfigDraft] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  const installedOrEnabled = useMemo(
    () => data.modules.filter((m) => m.isEnabled || m.isInstalled),
    [data.modules]
  );

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return installedOrEnabled.filter((m) => {
      const sec = getModuleSection(m);
      if (sectionFilter !== 'all' && sec.id !== sectionFilter) return false;
      if (q && !`${m.name} ${m.code} ${m.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [installedOrEnabled, sectionFilter, search]);

  const activeModule = useMemo(() => {
    if (selectedCode) {
      const found = installedOrEnabled.find((m) => m.code === selectedCode);
      if (found) return found;
    }
    return filteredModules[0] || installedOrEnabled[0] || null;
  }, [selectedCode, installedOrEnabled, filteredModules]);

  useEffect(() => {
    if (initialModuleCode) {
      setSelectedCode(initialModuleCode);
    }
  }, [initialModuleCode]);

  const [placementDraft, setPlacementDraft] = useState<ModulePlacementConfig | null>(null);

  useEffect(() => {
    if (activeModule) {
      setConfigDraft({ ...(activeModule.config || {}) });
      setPlacementDraft(readModulePlacement(activeModule, data.company?.adminUiConfig));
    } else {
      setPlacementDraft(null);
    }
  }, [activeModule?.code, activeModule?.config, data.company?.adminUiConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModule || !canWrite) return;
    setSaving(true);
    try {
      const finalConfig = placementDraft
        ? writePlacementToConfig(configDraft, placementDraft)
        : configDraft;
      await apiFetch(`/api/modules/${activeModule.code}/config`, {
        method: 'PUT',
        body: JSON.stringify({ config: finalConfig }),
      });
      await onRefresh();
      onToast(`Configuration et emplacement de « ${activeModule.name} » enregistrés.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde du module.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeSection = activeModule ? getModuleSection(activeModule) : null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-700" />
              Paramétrage centralisé de tous vos modules actifs ({installedOrEnabled.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tous vos modules installés actuels et futurs sont automatiquement rangés ici par métier, avec accès direct à leur espace d’utilisation quotidienne.
            </p>
          </div>
          {onNavigateWorkspace && (
            <button
              type="button"
              onClick={() => onNavigateWorkspace('modules')}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 text-slate-700 cursor-pointer"
            >
              <Blocks className="w-3.5 h-3.5" />
              Installer / activer des modules
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSectionFilter('all')}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              sectionFilter === 'all' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Toutes sections ({installedOrEnabled.length})
          </button>
          {MODULE_SETTINGS_SECTIONS.map((sec) => {
            const cnt = installedOrEnabled.filter((m) => getModuleSection(m).id === sec.id).length;
            if (cnt === 0) return null;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSectionFilter(sec.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  sectionFilter === sec.id ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {sec.label} ({cnt})
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Liste gauche des modules actifs classés */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-2.5 bg-slate-50 border-b border-slate-200">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un module actif..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
            </div>
          </div>
          <div className="max-h-[580px] overflow-y-auto divide-y divide-slate-100">
            {filteredModules.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">Aucun module trouvé.</div>
            ) : (
              filteredModules.map((mod) => {
                const selected = activeModule?.code === mod.code;
                const sec = getModuleSection(mod);
                return (
                  <button
                    key={mod.code}
                    type="button"
                    onClick={() => setSelectedCode(mod.code)}
                    className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer ${
                      selected ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs truncate ${selected ? 'font-bold' : 'font-medium'}`}>
                        {mod.name}
                      </span>
                      {mod.isEnabled ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <span className="text-[10px] text-slate-400 shrink-0">Pause</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                      {sec.label} · {getPlacementSummary(mod, data.company?.adminUiConfig)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Panneau droit : Formulaire dédié au module sélectionné */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {!activeModule ? (
            <div className="p-10 text-center text-xs text-slate-400">
              Sélectionnez un module dans la liste pour accéder à ses réglages dédiés.
            </div>
          ) : (() => {
            const hasDedicatedPanel = [
              'mypos_payment',
              'site_security_shield',
            ].includes(activeModule.code);
            const isSandbox =
              configDraft.environment === 'sandbox' ||
              configDraft.mode === 'sandbox' ||
              Boolean(configDraft.sandboxMode);
            const setMode = (sandbox: boolean) => {
              setConfigDraft((prev) => ({
                ...prev,
                environment: sandbox ? 'sandbox' : 'production',
                sandboxMode: sandbox,
                ...(prev.mode !== undefined || activeModule.code === 'mypos_payment'
                  ? { mode: sandbox ? 'sandbox' : 'live' }
                  : {}),
              }));
            };
            return (
              <div>
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-sm font-bold text-slate-900 min-w-0 truncate">
                    Module : {activeModule.name}{' '}
                    <span className="font-mono text-xs font-normal text-slate-500">v{activeModule.version}</span>{' '}
                    <span className="text-slate-400">·</span>{' '}
                    <span className={`text-xs font-semibold ${activeModule.isEnabled ? 'text-emerald-700' : 'text-slate-500'}`}>
                      {activeModule.isEnabled ? 'Module actif' : 'Module en pause'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activeSection && onNavigateWorkspace && (
                      <button
                        type="button"
                        onClick={() => onNavigateWorkspace(activeSection.workspaceTarget)}
                        className="px-3 py-1.5 text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>{activeSection.workspaceLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {activeModule.websiteUrl && /^https?:\/\//i.test(activeModule.websiteUrl) && (
                      <a
                        href={activeModule.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Site officiel
                      </a>
                    )}
                  </div>
                </div>

                {hasDedicatedPanel && (
                  <div className="p-5 border-b border-slate-200">
                    {activeModule.code === 'mypos_payment' && (
                      <MyPosPaymentPanel onToast={onToast} onRefresh={onRefresh} canWrite={canWrite} />
                    )}
                    {activeModule.code === 'site_security_shield' && (
                      <SiteSecurityShieldPanel onToast={onToast} onRefresh={onRefresh} canWrite={canWrite} />
                    )}
                  </div>
                )}

                <form onSubmit={handleSave}>
                  <div className="p-5 space-y-5">
                    {placementDraft && (
                      <ModulePlacementEditor
                        module={activeModule}
                        placement={placementDraft}
                        adminUiConfig={data.company?.adminUiConfig}
                        onChange={setPlacementDraft}
                        disabled={!canWrite}
                      />
                    )}

                    {!hasDedicatedPanel && (
                      <>
                        {/* Sélecteur universel 1-clic Mode Test (Sandbox fictif) / Production réelle */}
                        <div
                          className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2.5 text-xs ${
                            isSandbox
                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold">
                              {isSandbox
                                ? 'Mode Test / Sandbox (fictif activé)'
                                : 'Mode Production (Environnement réel)'}
                            </div>
                            <div className="text-[11px] opacity-85">
                              {isSandbox
                                ? 'Permet de tester ce module sans impact réel ni transaction en production.'
                                : 'Le module fonctionne avec vos identifiants réels ci-dessous.'}
                            </div>
                          </div>
                          <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => setMode(true)}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer transition ${
                                isSandbox ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              Mode Test (Sandbox)
                            </button>
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => setMode(false)}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer transition ${
                                !isSandbox ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              Production (Réel)
                            </button>
                          </div>
                        </div>

                        {(activeModule.configSchema || []).length === 0 ? (
                          <p className="text-xs text-slate-500">
                            Ce module fonctionne automatiquement dès activation sans paramètre technique complémentaire requis.
                          </p>
                        ) : (
                          <div className="space-y-4">
                            <h5 className="text-xs font-bold text-slate-900">Identifiants & paramètres techniques du module</h5>
                            {(activeModule.configSchema || []).map((field) => {
                              const val = configDraft[field.key] ?? field.defaultValue ?? '';
                              return (
                                <div key={field.key} className="space-y-1">
                                  {field.type === 'boolean' ? (
                                    <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(val)}
                                        disabled={!canWrite}
                                        onChange={(e) => setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.checked }))}
                                        className="rounded border-slate-300"
                                      />
                                      <span>{field.label}</span>
                                    </label>
                                  ) : (
                                    <>
                                      <label className="block text-xs font-semibold text-slate-700">
                                        {field.label}
                                      </label>
                                      {field.type === 'select' && field.options ? (
                                        <select
                                          value={String(val)}
                                          disabled={!canWrite}
                                          onChange={(e) => setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))}
                                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                                        >
                                          {field.options.map((opt) => (
                                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                                          ))}
                                        </select>
                                      ) : field.type === 'textarea' ? (
                                        <textarea
                                          rows={3}
                                          value={String(val)}
                                          disabled={!canWrite}
                                          placeholder={field.placeholder || ''}
                                          onChange={(e) => setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))}
                                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-mono"
                                        />
                                      ) : (
                                        <input
                                          type={field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'}
                                          value={String(val)}
                                          disabled={!canWrite}
                                          placeholder={field.placeholder || ''}
                                          onChange={(e) =>
                                            setConfigDraft((prev) => ({
                                              ...prev,
                                              [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value,
                                            }))
                                          }
                                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-mono"
                                        />
                                      )}
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={saving || !canWrite}
                      className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Enregistrement…' : hasDedicatedPanel ? 'Enregistrer l’emplacement' : 'Enregistrer les réglages et l’emplacement'}
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
