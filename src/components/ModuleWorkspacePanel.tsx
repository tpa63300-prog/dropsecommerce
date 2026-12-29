import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  RefreshCw,
  Save,
  ExternalLink,
  Power,
  Sliders,
  LayoutGrid,
  History,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Copy,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ErpModule } from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import {
  getPlacementSummary,
  readModulePlacement,
  writePlacementToConfig,
  type AdminMenuId,
  type ModulePlacementConfig,
} from '../lib/modulePlacement.ts';
import { ModulePlacementEditor } from './ModulePlacementEditor.tsx';
import { MarketplaceCronCenterView } from './MarketplaceCronCenterView.tsx';
import { ListColumnsConfigPanel } from './ListColumnsConfigModal.tsx';
import { DropshippingSupplierHubPanel } from './DropshippingSupplierHubPanel.tsx';
import { MarketplaceGoogleHubPanel } from './MarketplaceGoogleHubPanel.tsx';
import { TikTokLiveCenterPanel } from './TikTokLiveCenterPanel.tsx';
import { GoogleAdsCenterView } from './GoogleAdsCenterView.tsx';
import {
  MyPosPaymentPanel,
  SiteSecurityShieldPanel,
} from './modules/CommerceSecurityModulesPanels.tsx';
import { AiAssistantView } from './AiAssistantView.tsx';
import { StorefrontMenusFiltersConfigPanel } from './StorefrontMenusFiltersConfig.tsx';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';

interface ModuleWorkspacePanelProps {
  module: ErpModule;
  data: BootstrapData;
  displayTitle?: string;
  currentMenuId?: AdminMenuId;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  canDelete?: boolean;
  requestDelete?: (req: DeleteRequest) => void;
  onNavigateMenu: (menuId: AdminMenuId) => void;
}

type ModulePanelSubtab = 'settings' | 'placement' | 'logs';

function getModuleActions(mod: ErpModule): Array<{ action: string; label: string; primary?: boolean }> {
  if (mod.category === 'marketplace_connector') {
    return [
      { action: 'test_connection', label: 'Tester la connexion API' },
      { action: 'sync_offers', label: 'Synchroniser offres & stocks', primary: true },
      { action: 'import_orders', label: 'Importer les commandes' },
      { action: 'push_tracking', label: 'Remonter les suivis colis' },
    ];
  }
  if (mod.category === 'supplier_connector') {
    return [
      { action: 'test_connection', label: 'Tester l’API fournisseur' },
      { action: 'sync_catalog', label: 'Synchroniser catalogue & stocks', primary: true },
      { action: 'sync_tracking', label: 'Récupérer les suivis colis' },
    ];
  }
  if (mod.category === 'shipping') {
    return [
      { action: 'test_connection', label: 'Tester la passerelle transporteur' },
      { action: 'sync_test', label: 'Synchroniser tarifs & suivi colis', primary: true },
    ];
  }
  if (mod.category.startsWith('payment_')) {
    return [
      { action: 'test_connection', label: 'Vérifier la passerelle de paiement', primary: true },
      { action: 'sync_test', label: 'Tester le retour IPN / Webhook' },
    ];
  }
  return [
    { action: 'test_connection', label: 'Tester la configuration' },
    { action: 'sync_test', label: 'Exécuter le contrôle / synchronisation', primary: true },
  ];
}

function getCompanionShortcut(mod: ErpModule): { label: string; target: AdminMenuId } | null {
  if (mod.category === 'supplier_connector') {
    return { label: 'Ouvrir Fournisseurs dropship', target: 'dropship_suppliers' };
  }
  if (mod.category === 'marketplace_connector' || mod.code.toLowerCase().includes('google')) {
    return { label: 'Ouvrir Marketplaces & Google', target: 'marketplaces_google' };
  }
  if (mod.category === 'sav_returns') {
    return { label: 'Ouvrir l’espace SAV complet', target: 'sav' };
  }
  if (mod.category === 'reviews') {
    return { label: 'Ouvrir Évaluations', target: 'reviews' };
  }
  if (mod.code === 'ebp_accounting_fr' || mod.category === 'accounting') {
    return { label: 'Ouvrir la Comptabilité EBP', target: 'accounting' };
  }
  if (mod.category === 'seo') {
    return { label: 'Ouvrir Marketplaces & Google', target: 'marketplaces_google' };
  }
  if (mod.category === 'video_ai') {
    return { label: 'Ouvrir le Catalogue', target: 'catalog' };
  }
  if (mod.category === 'marketing') {
    return { label: 'Ouvrir Marketplaces & Google', target: 'marketplaces_google' };
  }
  if (mod.category === 'shipping') {
    return { label: 'Gérer les Transporteurs', target: 'settings' };
  }
  return null;
}

export const ModuleWorkspacePanel: React.FC<ModuleWorkspacePanelProps> = ({
  module: mod,
  data,
  displayTitle,
  currentMenuId,
  onRefresh,
  onToast,
  canWrite,
  canDelete,
  requestDelete,
  onNavigateMenu,
}) => {
  const [subtab, setSubtab] = useState<ModulePanelSubtab>('settings');
  const [configDraft, setConfigDraft] = useState<Record<string, any>>({});
  const [placementDraft, setPlacementDraft] = useState<ModulePlacementConfig>(() =>
    readModulePlacement(mod, data.company?.adminUiConfig)
  );
  const [saving, setSaving] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{ ok: boolean; message: string; at: string } | null>(null);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const merged: Record<string, any> = {};
    for (const f of mod.configSchema || []) {
      if (f.defaultValue !== undefined) merged[f.key] = f.defaultValue;
    }
    Object.assign(merged, mod.config || {});
    setConfigDraft(merged);
    setPlacementDraft(readModulePlacement(mod, data.company?.adminUiConfig));
    setLastResult(null);
  }, [mod.code, mod.config, data.company?.adminUiConfig]);

  const moduleLogs = useMemo(
    () => (data.moduleLogs || []).filter((l) => l.moduleCode === mod.code),
    [data.moduleLogs, mod.code]
  );

  // Indicateurs réels calculés à partir des données PostgreSQL chargées dans data
  const metrics = useMemo(() => {
    const normalizedCode = mod.code.toLowerCase();
    const normalizedName = mod.name.toLowerCase();

    if (mod.category === 'marketplace_connector') {
      const mpOrders = (data.orders || []).filter((o) => {
        const ch = (o.marketplaceSource || '').toLowerCase();
        return normalizedCode.includes(ch) || ch.includes(normalizedCode.split('_')[0]);
      });
      const mpRevenue = mpOrders.reduce((acc, o) => acc + Number(o.totalTtc || 0), 0);
      const activeProducts = (data.products || []).filter((p) => p.isActive && !p.isDraft).length;
      return [
        { label: 'Commandes importées', value: String(mpOrders.length) },
        { label: 'Chiffre d’affaires TTC', value: formatEur(mpRevenue) },
        { label: 'Produits publiables', value: String(activeProducts) },
        { label: 'Événements enregistrés', value: String(moduleLogs.length) },
      ];
    }

    if (mod.category === 'supplier_connector') {
      const matchedSuppliers = (data.suppliers || []).filter(
        (s) =>
          s.name.toLowerCase().includes(normalizedCode.split('_')[0]) ||
          normalizedName.includes(s.name.toLowerCase())
      );
      const supIds = new Set(matchedSuppliers.map((s) => s.id));
      const linkedProducts = (data.products || []).filter((p) => p.defaultSupplierId && supIds.has(p.defaultSupplierId)).length;
      const draftsCount = (data.importDrafts || []).filter((d) => d.supplierId && supIds.has(d.supplierId)).length;
      return [
        { label: 'Produits rattachés', value: String(linkedProducts) },
        { label: 'Fiches en pré-import', value: String(draftsCount) },
        { label: 'Fournisseurs liés', value: String(matchedSuppliers.length) },
        { label: 'Événements enregistrés', value: String(moduleLogs.length) },
      ];
    }

    if (mod.category === 'shipping') {
      const activeCarriers = (data.carriers || []).filter((c) => c.isActive).length;
      const shippedOrders = (data.orders || []).filter((o) => Boolean(o.trackingNumber)).length;
      return [
        { label: 'Transporteurs actifs', value: String(activeCarriers) },
        { label: 'Colis suivis', value: String(shippedOrders) },
        { label: 'Zones de livraison', value: String((data.shippingZones || []).length) },
        { label: 'Événements enregistrés', value: String(moduleLogs.length) },
      ];
    }

    return [
      { label: 'Produits catalogue', value: String((data.products || []).length) },
      { label: 'Commandes totales', value: String((data.orders || []).length) },
      { label: 'Clients enregistrés', value: String((data.customers || []).length) },
      { label: 'Événements module', value: String(moduleLogs.length) },
    ];
  }, [mod.code, mod.name, mod.category, data, moduleLogs.length]);

  const actions = useMemo(() => getModuleActions(mod), [mod]);
  const companion = useMemo(() => getCompanionShortcut(mod), [mod]);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setSaving(true);
    try {
      const finalConfig = writePlacementToConfig(configDraft, placementDraft);
      await apiFetch(`/api/modules/${mod.code}/config`, {
        method: 'PUT',
        body: JSON.stringify({ config: finalConfig }),
      });
      await onRefresh();
      onToast(`Paramètres et emplacement de « ${mod.name} » enregistrés.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la sauvegarde du module.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunAction = async (action: string) => {
    setRunningAction(action);
    try {
      const res = await apiFetch<{ message?: string }>(`/api/modules/${mod.code}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      const msg = res?.message || 'Action exécutée avec succès.';
      setLastResult({ ok: true, message: msg, at: new Date().toLocaleTimeString('fr-FR') });
      onToast(msg);
      await onRefresh();
    } catch (err: any) {
      const msg = err?.message || 'Erreur lors de l’exécution de l’action.';
      setLastResult({ ok: false, message: msg, at: new Date().toLocaleTimeString('fr-FR') });
      onToast(msg, 'error');
    } finally {
      setRunningAction(null);
    }
  };

  const handleToggleEnabled = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch(`/api/modules/${mod.code}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ isEnabled: !mod.isEnabled }),
      });
      onToast(`Module « ${mod.name} » ${!mod.isEnabled ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Impossible de modifier le statut du module.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const safeWebsiteUrl = mod.websiteUrl && /^https?:\/\//i.test(mod.websiteUrl) ? mod.websiteUrl : null;

  const showCompanion = Boolean(companion && companion.target !== currentMenuId);

  return (
    <div className="space-y-3">
      {/* En-tête unifié ultra-compact : Titre + KPIs inline + Statut + Actions API + Onglets module */}
      <div className="bg-white border-2 border-slate-200 rounded-xl overflow-hidden shadow-xs">
        {/* Ligne 1 : Identité du module + KPIs compacts + Statut/Liens */}
        <div className="px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-sm font-bold text-slate-950 truncate">
              {displayTitle || mod.name}
            </span>
            <span className="font-mono text-[11px] font-semibold text-slate-500 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
              v{mod.version}
            </span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                mod.isEnabled
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-300'
              }`}
            >
              {mod.isEnabled ? 'Actif' : 'En pause'}
            </span>
            <div className="hidden sm:flex flex-wrap items-center gap-1.5 pl-1 border-l border-slate-300">
              {metrics.map((m) => (
                <span
                  key={m.label}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-600"
                >
                  <span>{m.label} :</span>
                  <strong className="font-mono font-bold text-slate-900 tabular-nums">{m.value}</strong>
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {showCompanion && companion && (
              <button
                type="button"
                onClick={() => onNavigateMenu(companion.target)}
                className="px-2.5 py-1 text-[11px] font-semibold border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>{companion.label}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            {safeWebsiteUrl && (
              <a
                href={safeWebsiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Site officiel</span>
              </a>
            )}
            <button
              type="button"
              disabled={saving || !canWrite}
              onClick={handleToggleEnabled}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                mod.isEnabled
                  ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'
                  : 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
              }`}
            >
              <Power className="w-3 h-3" />
              <span>{mod.isEnabled ? 'Désactiver' : 'Activer'}</span>
            </button>
          </div>
        </div>

        {/* KPIs compacts sur mobile uniquement */}
        <div className="sm:hidden px-3.5 py-2 border-b border-slate-200 grid grid-cols-2 gap-1.5 bg-white">
          {metrics.map((m) => (
            <div key={m.label} className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 border border-slate-200 text-[11px]">
              <span className="text-slate-500 truncate">{m.label}</span>
              <strong className="font-mono font-bold text-slate-900 tabular-nums">{m.value}</strong>
            </div>
          ))}
        </div>

        {/* Ligne 2 : Onglets internes du module (à gauche) + Actions API rapides (à droite) */}
        <div className="px-3.5 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubtab('settings')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
                subtab === 'settings'
                  ? 'bg-indigo-700 text-white border-indigo-900 shadow-sm ring-2 ring-indigo-500/25'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Paramétrage &amp; fonctionnalités ({(mod.configSchema || []).length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubtab('placement')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
                subtab === 'placement'
                  ? 'bg-indigo-700 text-white border-indigo-900 shadow-sm ring-2 ring-indigo-500/25'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Emplacement &amp; affichage</span>
            </button>
            <button
              type="button"
              onClick={() => setSubtab('logs')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
                subtab === 'logs'
                  ? 'bg-indigo-700 text-white border-indigo-900 shadow-sm ring-2 ring-indigo-500/25'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Journal ({moduleLogs.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {actions.map((act) => (
              <button
                key={act.action}
                type="button"
                disabled={runningAction !== null || !mod.isEnabled}
                onClick={() => handleRunAction(act.action)}
                className={`px-2.5 py-1.5 text-[11px] font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 transition-colors ${
                  act.primary
                    ? 'bg-blue-700 hover:bg-blue-800 text-white border border-blue-900 shadow-xs'
                    : 'border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800'
                }`}
              >
                {runningAction === act.action ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                <span>{act.label}</span>
              </button>
            ))}
          </div>
        </div>

        {lastResult && (
          <div
            className={`px-3.5 py-2 border-b text-xs flex items-center justify-between gap-3 ${
              lastResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {lastResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              )}
              <span>{lastResult.message}</span>
            </div>
            <span className="font-mono text-[11px] tabular-nums shrink-0">{lastResult.at}</span>
          </div>
        )}

        {subtab === 'logs' ? (
          <div>
            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Journaux du module « {displayTitle || mod.name} » ({moduleLogs.length})
              </span>
              <LogPeriodPurgeBar
                section="module_logs"
                sectionLabel={`Logs module ${displayTitle || mod.name}`}
                moduleCode={mod.code}
                onPurged={onRefresh}
                onToast={onToast}
                canDelete={canDelete ?? true}
                requestDelete={requestDelete}
                compact
              />
            </div>
            <div className="divide-y divide-slate-100 text-xs max-h-[420px] overflow-y-auto">
              {moduleLogs.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  Aucun événement enregistré pour ce module pour le moment. Utilisez les actions ci-dessus pour lancer un test.
                </div>
              ) : (
              moduleLogs.map((log) => (
                <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-semibold ${
                        log.level === 'error'
                          ? 'text-red-700'
                          : log.level === 'warning'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {log.action}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-700">{log.message}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {new Date(log.createdAt).toLocaleString('fr-FR')}
                  </span>
                </div>
              ))
            )}
            </div>
          </div>
        ) : subtab === 'settings' && mod.code === 'marketplace_cron_center' ? (
          <div className="p-5">
            <MarketplaceCronCenterView
              data={data}
              onRefresh={onRefresh}
              onToast={onToast}
              canWrite={canWrite}
            />
          </div>
        ) : subtab === 'settings' && mod.code === 'mypos_payment' ? (
          <div className="p-5">
            <MyPosPaymentPanel canWrite={canWrite} onRefresh={onRefresh} onToast={onToast} />
          </div>
        ) : subtab === 'settings' && mod.code === 'site_security_shield' ? (
          <div className="p-5">
            <SiteSecurityShieldPanel canWrite={canWrite} onRefresh={onRefresh} onToast={onToast} />
          </div>
        ) : subtab === 'settings' && mod.code === 'ai_central_hub' ? (
          <div className="p-5">
            <AiAssistantView data={data} onRefresh={onRefresh} onToast={onToast} />
          </div>
        ) : subtab === 'settings' && mod.code === 'storefront_menus_filters' ? (
          <div className="p-5">
            <StorefrontMenusFiltersConfigPanel
              data={data}
              onRefresh={onRefresh}
              onToast={onToast}
              canWrite={canWrite}
            />
          </div>
        ) : subtab === 'settings' && mod.code === 'admin_list_columns_manager' ? (
          <div className="p-5">
            <ListColumnsConfigPanel
              initialListKey="orders"
              allowSwitchList
              data={data}
              onRefresh={onRefresh}
              onToast={onToast}
            />
          </div>
        ) : subtab === 'settings' && mod.category === 'supplier_connector' ? (
          <div className="p-3.5">
            {mod.isEnabled ? (
              <DropshippingSupplierHubPanel
                initialModule={mod}
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                canWrite={canWrite}
              />
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center space-y-2">
                <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
                <div className="text-sm font-bold text-amber-950">Module fournisseur désactivé</div>
                <p className="text-xs text-amber-800 max-w-lg mx-auto">
                  Activez ce module fournisseur avec le bouton « Activer » en haut à droite pour débloquer son cockpit complet (API, catégories, SKU/blacklists, règles de création, mise à jour quotidienne et commandes).
                </p>
              </div>
            )}
          </div>
        ) : subtab === 'settings' && mod.code === 'google_ads_center' ? (
          <div className="p-3.5">
            {mod.isEnabled ? (
              <GoogleAdsCenterView
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                requestDelete={
                  requestDelete ||
                  ((req) => onToast(`Confirmation requise pour supprimer ${req.itemName}.`, 'error'))
                }
                canWrite={canWrite}
                canDelete={Boolean(canDelete ?? canWrite)}
              />
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center space-y-2">
                <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
                <div className="text-sm font-bold text-amber-950">Module Centre Google ADS désactivé</div>
                <p className="text-xs text-amber-800 max-w-lg mx-auto">
                  Activez ce module avec le bouton « Activer » en haut à droite pour accéder au cockpit complet Centre Google ADS (campagnes, Merchant Center, audit produits, Webmaster).
                </p>
              </div>
            )}
          </div>
        ) : subtab === 'settings' && mod.code === 'tiktok_shop' ? (
          <div className="p-3.5">
            {mod.isEnabled ? (
              <TikTokLiveCenterPanel
                module={mod}
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                canWrite={canWrite}
                onNavigateMenu={onNavigateMenu}
              />
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center space-y-2">
                <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
                <div className="text-sm font-bold text-amber-950">Module TikTok Shop &amp; Enchères Live désactivé</div>
                <p className="text-xs text-amber-800 max-w-lg mx-auto">
                  Activez ce module avec le bouton « Activer » en haut à droite pour ouvrir le Cockpit Live Enchères, le scanner code-barres, le lecteur radio live et la synchro Boutique TikTok.
                </p>
              </div>
            )}
          </div>
        ) : subtab === 'settings' &&
          (mod.category === 'marketplace_connector' ||
            (mod.code.toLowerCase().includes('google') && mod.code !== 'google_ads_center')) ? (
          <div className="p-3.5">
            {mod.isEnabled ? (
              <MarketplaceGoogleHubPanel
                initialModule={mod}
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                canWrite={canWrite}
              />
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center space-y-2">
                <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
                <div className="text-sm font-bold text-amber-950">Module Marketplace / Google désactivé</div>
                <p className="text-xs text-amber-800 max-w-lg mx-auto">
                  Activez ce module avec le bouton « Activer » en haut à droite pour débloquer son cockpit complet (API, matching catégories/taxonomies, SKU/exclusions, règles export, MAJ stocks &amp; prix, commandes).
                </p>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSaveAll}>
            <div className="p-5 space-y-4">
              {subtab === 'settings' ? (
                <>
                  {(mod.configSchema || []).length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Ce module ne nécessite aucun champ de configuration technique supplémentaire : il fonctionne automatiquement dès qu’il est activé.
                    </p>
                  ) : (
                    <>
                      {(() => {
                        const envVal = String(configDraft.environment || 'sandbox');
                        const requiredCredFields = (mod.configSchema || []).filter((f) => {
                          if (f.type !== 'password' && f.type !== 'text' && f.type !== 'textarea') return false;
                          if (f.label.toLowerCase().includes('optionnel')) return false;
                          if (f.key === 'liveApiKey') return envVal === 'production';
                          if (f.key === 'testApiKey') return envVal !== 'production';
                          if (f.key === 'webhookId' && mod.code === 'pay_paypal') return envVal === 'production';
                          if (f.type === 'password') return true;
                          return /(id$|key|secret|token|login|merchant|site|tpe|iban|bic|cipher|account|guid|partner|ref$|username|email|payable|chequeaddress|fulfillmentpolicy)/i.test(
                            f.key
                          );
                        });
                        if (requiredCredFields.length === 0) return null;
                        const missingLabels = requiredCredFields
                          .filter((f) => !String(configDraft[f.key] ?? '').trim())
                          .map((f) => f.label);
                        if (missingLabels.length > 0) {
                          return (
                            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 flex items-start gap-2.5 text-xs">
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <div className="space-y-0.5">
                                <div className="font-bold text-amber-950">
                                  Configuration requise avant mise en production ({missingLabels.length} champ{missingLabels.length > 1 ? 's' : ''} manquant{missingLabels.length > 1 ? 's' : ''})
                                </div>
                                <p className="text-[11px] text-amber-800">
                                  Renseignez vos vrais identifiants professionnels : <span className="font-semibold">{missingLabels.join(' · ')}</span>.
                                </p>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 flex items-center gap-2 text-xs text-emerald-900">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>
                              Tous les identifiants obligatoires de ce module sont renseignés ({requiredCredFields.length}/{requiredCredFields.length}).
                            </span>
                          </div>
                        );
                      })()}

                      {/* Sélecteur universel 1-clic Mode Test (Sandbox fictif) / Production réelle */}
                      {(() => {
                        const isSandbox =
                          configDraft.environment === 'sandbox' ||
                          configDraft.mode === 'sandbox' ||
                          Boolean(configDraft.sandboxMode);
                        const setMode = (sandbox: boolean) => {
                          setConfigDraft((prev) => ({
                            ...prev,
                            environment: sandbox ? 'sandbox' : 'production',
                            sandboxMode: sandbox,
                            ...(prev.mode !== undefined || mod.code === 'mypos_payment'
                              ? { mode: sandbox ? 'sandbox' : 'live' }
                              : {}),
                          }));
                        };
                        return (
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
                                  ? 'Permet de tester ce module sans envoyer de vraies transactions ni modifier la production.'
                                  : 'Le module utilise vos vrais identifiants de production enregistrés ci-dessous.'}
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
                        );
                      })()}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {(mod.configSchema || []).map((field) => {
                          const val = configDraft[field.key] ?? field.defaultValue ?? '';
                          const isWide = field.type === 'textarea' || field.type === 'boolean';
                          const isPwdVisible = Boolean(visiblePasswords[field.key]);
                          return (
                            <div key={field.key} className={isWide ? 'md:col-span-2' : ''}>
                              {field.type === 'boolean' ? (
                                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer py-1">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(val)}
                                    disabled={!canWrite}
                                    onChange={(e) =>
                                      setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.checked }))
                                    }
                                  />
                                  <span>{field.label}</span>
                                </label>
                              ) : field.type === 'select' && field.options ? (
                                <div className="space-y-1">
                                  <label className="block text-xs font-semibold text-slate-700">{field.label}</label>
                                  <select
                                    value={String(val)}
                                    disabled={!canWrite}
                                    onChange={(e) =>
                                      setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                                    }
                                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                                  >
                                    {field.options.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : field.type === 'textarea' ? (
                                <div className="space-y-1">
                                  <label className="block text-xs font-semibold text-slate-700">{field.label}</label>
                                  <textarea
                                    rows={3}
                                    value={String(val)}
                                    disabled={!canWrite}
                                    placeholder={field.placeholder || ''}
                                    onChange={(e) =>
                                      setConfigDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                                    }
                                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                                  />
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <label className="block text-xs font-semibold text-slate-700">{field.label}</label>
                                  <div className="relative">
                                    <input
                                      type={
                                        field.type === 'password'
                                          ? isPwdVisible
                                            ? 'text'
                                            : 'password'
                                          : field.type === 'number'
                                            ? 'number'
                                            : 'text'
                                      }
                                      value={String(val)}
                                      disabled={!canWrite}
                                      placeholder={field.placeholder || ''}
                                      onChange={(e) =>
                                        setConfigDraft((prev) => ({
                                          ...prev,
                                          [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value,
                                        }))
                                      }
                                      className={`w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-mono ${field.type === 'password' ? 'pr-9' : ''}`}
                                    />
                                    {field.type === 'password' && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setVisiblePasswords((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                                        }
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                                        title={isPwdVisible ? 'Masquer' : 'Afficher'}
                                      >
                                        {isPwdVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {mod.webhookUrl && (
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                      <div className="font-mono break-all">
                        <span className="font-sans font-semibold text-slate-700 mr-1.5">URL Webhook / IPN :</span>
                        {`${window.location.origin}${mod.webhookUrl}`}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(`${window.location.origin}${mod.webhookUrl}`);
                          onToast('URL Webhook copiée dans le presse-papiers.', 'success');
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copier</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <ModulePlacementEditor
                  module={mod}
                  placement={placementDraft}
                  adminUiConfig={data.company?.adminUiConfig}
                  onChange={setPlacementDraft}
                  disabled={!canWrite}
                />
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                Les modifications d’emplacement s’appliquent immédiatement dans vos menus et onglets.
              </span>
              <button
                type="submit"
                disabled={saving || !canWrite}
                className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Enregistrement…' : 'Enregistrer'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
