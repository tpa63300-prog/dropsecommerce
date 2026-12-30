import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  DownloadCloud,
  Calculator,
  ExternalLink,
  Blocks,
  Wrench,
  PackagePlus,
} from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { MarginRulesManagerView } from './MarginRulesManagerView.tsx';
import { ExternalScraperView } from './ExternalScraperView.tsx';
import { NativeDropshipToolsPanel } from './NativeDropshipToolsPanel.tsx';
import { ActiveManualSuppliersTab } from './ActiveManualSuppliersTab.tsx';
import { SupplierPurchasesView } from './SupplierPurchasesView.tsx';
import { AttachedSubTabsHost } from './AttachedSubTabsHost.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import { getAttachedTabModules, type AdminMenuId } from '../lib/modulePlacement.ts';
import {
  applyNativeSubTabConfig,
  buildUnifiedMenuTabs,
  getSubTabButtonPresentation,
  getTabButtonPresentation,
} from '../lib/adminMenus.ts';

type ImportSubTab = 'margin_rules' | 'external_scraping';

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

export const DropshipSuppliersMenuView: React.FC<Props> = ({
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

  // Uniquement les modules activés dont l'emplacement onglet pointe vers "dropship_suppliers"
  const pinnedModules = useMemo(
    () => getAttachedTabModules(data.modules || [], 'dropship_suppliers', uiCfg),
    [data.modules, uiCfg]
  );

  const activeSuppliersCount = useMemo(
    () => getActiveDropshipSuppliers(data.suppliers, data.modules, { includeInternal: false }).length,
    [data.suppliers, data.modules]
  );

  const unifiedTabs = useMemo(
    () =>
      buildUnifiedMenuTabs(
        'dropship_suppliers',
        [
          {
            id: 'all_active_suppliers' as const,
            label: 'Tous les fournisseurs actifs & Manuels',
            icon: <Truck className="w-3.5 h-3.5" />,
            count: activeSuppliersCount,
          },
          {
            id: 'supplier_purchases' as const,
            label: 'Achat chez Fournisseurs',
            icon: <PackagePlus className="w-3.5 h-3.5" />,
          },
          {
            id: 'import_rules_sync' as const,
            label: "Règles et MAJ à l'import",
            icon: <DownloadCloud className="w-3.5 h-3.5" />,
            count: data.marginRules.length + (data.externalScrapeSites || []).length,
          },
          {
            id: 'dropship_tools' as const,
            label: 'Outils & Contrôles Dropshipping',
            icon: <Wrench className="w-3.5 h-3.5" />,
            count: 9,
          },
        ],
        uiCfg,
        pinnedModules
      ),
    [uiCfg, pinnedModules, activeSuppliersCount, data.marginRules.length, data.externalScrapeSites]
  );

  // Sélection par défaut : premier module fournisseur épinglé s'il existe, sinon Tous les fournisseurs actifs
  const [selectedTabId, setSelectedTabId] = useState<string>(() => {
    const firstPinned = pinnedModules[0];
    return firstPinned ? `mod:${firstPinned.module.code}` : 'all_active_suppliers';
  });

  const [importSubTab, setImportSubTab] = useState<ImportSubTab>('margin_rules');
  const [marginRulesSubTab, setMarginRulesSubTab] = useState<'rules' | 'external_scraping' | 'simulator'>(
    'rules'
  );

  useEffect(() => {
    if (externalTabId) {
      setSelectedTabId(externalTabId);
    }
    if (externalSubTabId === 'margin_rules' || externalSubTabId === 'external_scraping') {
      setSelectedTabId('import_rules_sync');
      setImportSubTab(externalSubTabId);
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
          menuId="dropship_suppliers"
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
      ) : activeTabItem?.id === 'all_active_suppliers' ? (
        <ActiveManualSuppliersTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      ) : activeTabItem?.id === 'supplier_purchases' ? (
        <SupplierPurchasesView
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      ) : activeTabItem?.id === 'dropship_tools' ? (
        <NativeDropshipToolsPanel
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      ) : (
        <AttachedSubTabsHost
          menuId="dropship_suppliers"
          parentTabKey="import_rules_sync"
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        >
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <DownloadCloud className="w-4 h-4 text-cyan-700" />
                  Règles et MAJ à l&apos;import
                </h3>
                <p className="text-xs text-slate-500">
                  Centralisez toutes vos règles de calcul à l&apos;import (marges fournisseurs &amp; sites externes)
                  ainsi que les fréquences de synchronisation du scraping externe.
                </p>
              </div>
              {!hideHorizontalTabs && (
                <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {applyNativeSubTabConfig(
                    'dropship_suppliers',
                    'import_rules_sync',
                    [
                      {
                        id: 'margin_rules' as ImportSubTab,
                        label: 'Règles de prix & marges',
                        count: data.marginRules.length,
                        icon: <Calculator className="w-3.5 h-3.5" />,
                      },
                      {
                        id: 'external_scraping' as ImportSubTab,
                        label: 'Scraping sites externes',
                        count: (data.externalScrapeSites || []).length,
                        icon: <ExternalLink className="w-3.5 h-3.5" />,
                      },
                    ],
                    uiCfg
                  ).map((sub) => {
                    const isAct = importSubTab === sub.id;
                    const pres = getSubTabButtonPresentation(isAct, {
                      bgColor: sub.bgColor,
                      textColor: sub.textColor,
                    });
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setImportSubTab(sub.id)}
                        className={pres.className}
                        style={pres.style}
                      >
                        {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                        {sub.icon}
                        <span>{sub.label}</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                            isAct ? 'bg-white/20 text-current' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {sub.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {importSubTab === 'margin_rules' && (
              <MarginRulesManagerView
                data={data}
                initialSubTab={marginRulesSubTab}
                onRefresh={onRefresh}
                onToast={onToast}
                requestDelete={requestDelete}
                canWrite={canWrite}
                canDelete={canDelete}
              />
            )}

            {importSubTab === 'external_scraping' && (
              <ExternalScraperView
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                requestDelete={requestDelete}
                canWrite={canWrite}
                canDelete={canDelete}
                onOpenMarginRulesExternal={() => {
                  setMarginRulesSubTab('external_scraping');
                  setImportSubTab('margin_rules');
                }}
              />
            )}
          </div>
        </AttachedSubTabsHost>
      )}
    </div>
  );
};
