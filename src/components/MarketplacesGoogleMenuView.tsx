import React, { useEffect, useMemo, useState } from 'react';
import {
  Globe,
  UploadCloud,
  ShoppingBag,
  Megaphone,
  Blocks,
} from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { MarketplacePushView } from './MarketplacePushView.tsx';
import { GoogleFeedsView } from './GoogleFeedsView.tsx';
import { AttachedSubTabsHost } from './AttachedSubTabsHost.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { getAttachedTabModules, type AdminMenuId } from '../lib/modulePlacement.ts';
import {
  applyNativeSubTabConfig,
  buildUnifiedMenuTabs,
  getSubTabButtonPresentation,
  getTabButtonPresentation,
} from '../lib/adminMenus.ts';

type ExportSubTab = 'marketplace_push' | 'google_shopping' | 'google_ads';

interface Props {
  data: BootstrapData;
  externalTabId?: string | null;
  externalSubTabId?: string | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onNavigateMenu: (menuId: AdminMenuId) => void;
}

export const MarketplacesGoogleMenuView: React.FC<Props> = ({
  data,
  externalTabId,
  externalSubTabId,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onNavigateMenu,
}) => {
  const uiCfg = data.company?.adminUiConfig;
  const hideHorizontalTabs = uiCfg?.navigationMode === 'sidebar_submenus';

  const activeMarketplaces = useMemo(
    () => (data.modules || []).filter((m) => m.category === 'marketplace_connector' && m.isEnabled),
    [data.modules]
  );
  const googleShoppingEnabled = useMemo(
    () => (data.modules || []).some((m) => m.code === 'google_shopping' && m.isEnabled),
    [data.modules]
  );
  const googleAdsEnabled = useMemo(
    () => (data.modules || []).some((m) => m.code === 'google_ads' && m.isEnabled),
    [data.modules]
  );

  // Uniquement les modules activés dont l'emplacement onglet pointe vers "marketplaces_google"
  const pinnedModules = useMemo(
    () => getAttachedTabModules(data.modules || [], 'marketplaces_google', uiCfg),
    [data.modules, uiCfg]
  );

  const unifiedTabs = useMemo(
    () =>
      buildUnifiedMenuTabs(
        'marketplaces_google',
        [
          {
            id: 'export_rules_sync' as const,
            label: "Règles et MAJ à l'export",
            icon: <UploadCloud className="w-3.5 h-3.5" />,
            count: activeMarketplaces.length + (googleShoppingEnabled ? 1 : 0) + (googleAdsEnabled ? 1 : 0),
          },
        ],
        uiCfg,
        pinnedModules
      ),
    [uiCfg, pinnedModules, activeMarketplaces.length, googleShoppingEnabled, googleAdsEnabled]
  );

  const [selectedTabId, setSelectedTabId] = useState<string>(() => {
    const firstPinned = pinnedModules[0];
    return firstPinned ? `mod:${firstPinned.module.code}` : 'export_rules_sync';
  });

  const [exportSubTab, setExportSubTab] = useState<ExportSubTab>('marketplace_push');

  useEffect(() => {
    if (externalTabId) {
      setSelectedTabId(externalTabId);
    }
    if (
      externalSubTabId === 'marketplace_push' ||
      externalSubTabId === 'google_shopping' ||
      externalSubTabId === 'google_ads'
    ) {
      setSelectedTabId('export_rules_sync');
      setExportSubTab(externalSubTabId);
    }
  }, [externalTabId, externalSubTabId]);

  useEffect(() => {
    const exists = unifiedTabs.some((t) => t.id === selectedTabId);
    if (!exists && unifiedTabs.length > 0) {
      const firstPinned = unifiedTabs.find((t) => t.kind === 'pinned_module');
      setSelectedTabId(firstPinned ? firstPinned.id : unifiedTabs[0].id);
    }
  }, [unifiedTabs, selectedTabId]);

  const activeTabItem = unifiedTabs.find((t) => t.id === selectedTabId) || unifiedTabs[0] || null;

  return (
    <div className="space-y-3">
      {!hideHorizontalTabs && (
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-lg border-2 border-slate-300/80 shadow-xs">
          {unifiedTabs.map((t) => {
            const isAct = activeTabItem?.id === t.id;
            const pres = getTabButtonPresentation(isAct, { bgColor: t.bgColor, textColor: t.textColor });
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTabId(t.id)}
                className={pres.className}
                style={pres.style}
              >
                {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                {t.kind === 'native' && t.icon}
                {t.kind === 'pinned_module' && <Blocks className="w-3.5 h-3.5" />}
                <span>{t.label}</span>
                {t.kind === 'native' && typeof t.count === 'number' && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      isAct ? 'bg-white/20 text-current font-bold' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {activeTabItem && activeTabItem.kind !== 'native' ? (
        <CustomTabContentPanel
          menuId="marketplaces_google"
          customTab={activeTabItem.kind === 'custom' ? activeTabItem.customTab : null}
          pinnedModule={
            activeTabItem.kind === 'pinned_module'
              ? { module: activeTabItem.module, label: activeTabItem.label }
              : null
          }
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
          canDelete={canDelete}
          requestDelete={requestDelete}
          onNavigateMenu={onNavigateMenu}
        />
      ) : (
        <AttachedSubTabsHost
          menuId="marketplaces_google"
          parentTabKey="export_rules_sync"
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        >
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <UploadCloud className="w-4 h-4 text-blue-700" />
                  Règles et MAJ à l&apos;export
                </h3>
                <p className="text-xs text-slate-500">
                  Centralisez la publication et les mises à jour vers vos marketplaces actives ainsi que vos flux et
                  règles d&apos;export Google Shopping &amp; Google Ads.
                </p>
              </div>
              {!hideHorizontalTabs && (
                <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {applyNativeSubTabConfig(
                    'marketplaces_google',
                    'export_rules_sync',
                    [
                      {
                        id: 'marketplace_push' as ExportSubTab,
                        label:
                          activeMarketplaces.length === 1
                            ? `MAJ / Création ${activeMarketplaces[0].name}`
                            : 'MAJ / Création Marketplaces',
                        icon: <UploadCloud className="w-3.5 h-3.5 text-blue-700" />,
                        badge: (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            {activeMarketplaces.length}
                          </span>
                        ),
                      },
                      {
                        id: 'google_shopping' as ExportSubTab,
                        label: 'Google Shopping',
                        icon: <ShoppingBag className="w-3.5 h-3.5 text-red-600" />,
                        badge: (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              googleShoppingEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {googleShoppingEnabled ? 'Actif' : 'Inactif'}
                          </span>
                        ),
                      },
                      {
                        id: 'google_ads' as ExportSubTab,
                        label: 'Google Ads',
                        icon: <Megaphone className="w-3.5 h-3.5 text-blue-600" />,
                        badge: (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              googleAdsEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {googleAdsEnabled ? 'Actif' : 'Inactif'}
                          </span>
                        ),
                      },
                    ],
                    uiCfg
                  ).map((sub) => {
                    const isAct = exportSubTab === sub.id;
                    const pres = getSubTabButtonPresentation(isAct, {
                      bgColor: sub.bgColor,
                      textColor: sub.textColor,
                    });
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setExportSubTab(sub.id)}
                        className={pres.className}
                        style={pres.style}
                      >
                        {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                        {sub.icon}
                        <span>{sub.label}</span>
                        {sub.badge}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {exportSubTab === 'marketplace_push' &&
              (activeMarketplaces.length > 0 ? (
                <MarketplacePushView
                  data={data}
                  onRefresh={onRefresh}
                  onToast={onToast}
                  onOpenMatching={() => onNavigateMenu('module_matching')}
                  canWrite={canWrite}
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
                  <UploadCloud className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">Aucune marketplace activée pour le moment</div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Activez et configurez au moins un module marketplace (Amazon, Cdiscount, eBay, Fnac, ManoMano, Temu,
                    etc.) dans le menu Modules pour exporter et mettre à jour vos produits depuis cet espace.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateMenu('modules')}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Blocks className="w-3.5 h-3.5" />
                    Ouvrir le catalogue des Modules
                  </button>
                </div>
              ))}

            {exportSubTab === 'google_shopping' &&
              (googleShoppingEnabled ? (
                <GoogleFeedsView
                  code="google_shopping"
                  data={data}
                  onRefresh={onRefresh}
                  onToast={onToast}
                  onOpenMatching={() => onNavigateMenu('module_matching')}
                  canWrite={canWrite}
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
                  <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">Module Google Shopping non activé</div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Activez le module Google Shopping dans Modules pour configurer vos flux XML/TSV, filtres catégories,
                    liste noire et tâches CRON.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateMenu('modules')}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Blocks className="w-3.5 h-3.5" />
                    Activer Google Shopping dans Modules
                  </button>
                </div>
              ))}

            {exportSubTab === 'google_ads' &&
              (googleAdsEnabled ? (
                <GoogleFeedsView
                  code="google_ads"
                  data={data}
                  onRefresh={onRefresh}
                  onToast={onToast}
                  onOpenMatching={() => onNavigateMenu('module_matching')}
                  canWrite={canWrite}
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
                  <Megaphone className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">Module Google Ads non activé</div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Activez le module Google Ads dans Modules pour configurer vos flux remarketing/Performance Max,
                    exclusions et balises de suivi.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateMenu('modules')}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Blocks className="w-3.5 h-3.5" />
                    Activer Google Ads dans Modules
                  </button>
                </div>
              ))}
          </div>
        </AttachedSubTabsHost>
      )}
    </div>
  );
};
