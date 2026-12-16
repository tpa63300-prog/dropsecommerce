import React, { useEffect, useState } from 'react';
import { Blocks, FileText } from 'lucide-react';
import type { AdminCustomTabConfig, BootstrapData, ErpModule } from '../types/erp.ts';
import { getAttachedSubTabModules, isModuleBackgroundOnly, type AdminMenuId } from '../lib/modulePlacement.ts';
import { getSubTabButtonPresentation } from '../lib/adminMenus.ts';
import { ModuleWorkspacePanel } from './ModuleWorkspacePanel.tsx';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

interface CustomTabContentPanelProps {
  menuId: AdminMenuId;
  customTab?: AdminCustomTabConfig | null;
  pinnedModule?: { module: ErpModule; label: string } | null;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  canDelete?: boolean;
  requestDelete?: (req: DeleteRequest) => void;
  onNavigateMenu?: (menuId: AdminMenuId) => void;
}

/**
 * Rend le contenu d'un onglet personnalisé (avec ses sous-onglets + modules épinglés en sous-onglets)
 * ou d'un module épinglé directement sous la barre d'onglets unifiée d'un écran natif.
 */
export const CustomTabContentPanel: React.FC<CustomTabContentPanelProps> = ({
  menuId,
  customTab,
  pinnedModule,
  data,
  onRefresh,
  onToast,
  canWrite,
  canDelete,
  requestDelete,
  onNavigateMenu,
}) => {
  const [selectedSubId, setSelectedSubId] = useState<string>('');
  const uiCfg = data.company?.adminUiConfig;

  useEffect(() => {
    setSelectedSubId('');
  }, [menuId, customTab?.id, pinnedModule?.module.code]);

  if (pinnedModule) {
    return (
      <ModuleWorkspacePanel
        module={pinnedModule.module}
        displayTitle={pinnedModule.label}
        currentMenuId={menuId}
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
        canWrite={canWrite}
        canDelete={canDelete}
        requestDelete={requestDelete}
        onNavigateMenu={(target) => onNavigateMenu?.(target)}
      />
    );
  }

  if (!customTab) return null;

  const customSubs = [...(customTab.subTabs || [])]
    .filter((s) => s.visible !== false)
    .sort((a, b) => a.order - b.order);
  const pinnedSubs = getAttachedSubTabModules(data.modules || [], menuId, customTab.id, uiCfg);

  const hasSubBar = customSubs.length > 0 || pinnedSubs.length > 0;
  const activeCustomSub = selectedSubId.startsWith('sub:')
    ? customSubs.find((s) => `sub:${s.id}` === selectedSubId) || null
    : null;
  const activePinnedSub = selectedSubId.startsWith('mod:')
    ? pinnedSubs.find((s) => `mod:${s.module.code}` === selectedSubId) || null
    : null;

  const renderPanel = (title: string, moduleCode?: string, content?: string) => {
    if (moduleCode) {
      const mod = (data.modules || []).find((m) => m.code === moduleCode && m.isEnabled);
      if (mod && !isModuleBackgroundOnly(mod, uiCfg)) {
        return (
          <ModuleWorkspacePanel
            module={mod}
            displayTitle={title}
            currentMenuId={menuId}
            data={data}
            onRefresh={onRefresh}
            onToast={onToast}
            canWrite={canWrite}
            canDelete={canDelete}
            requestDelete={requestDelete}
            onNavigateMenu={(target) => onNavigateMenu?.(target)}
          />
        );
      }
    }

    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-blue-700" />
          <span>{title}</span>
        </h3>
        <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
          {content?.trim() ||
            'Onglet personnalisé actif. Vous pouvez lui associer un module ou saisir du contenu depuis Paramétrage → Gestion Administration → Réglages visuel Admin.'}
        </p>
      </div>
    );
  };

  const mainSubBtn = getSubTabButtonPresentation(!activeCustomSub && !activePinnedSub, {
    bgColor: customTab.bgColor,
    textColor: customTab.textColor,
  });

  return (
    <div className="space-y-4">
      {hasSubBar && (
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-2 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setSelectedSubId('')}
            className={mainSubBtn.className}
            style={mainSubBtn.style}
          >
            {!activeCustomSub && !activePinnedSub && (
              <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
            )}
            <span>{customTab.label}</span>
          </button>
          {customSubs.map((sub) => {
            const isSel = activeCustomSub?.id === sub.id;
            const pres = getSubTabButtonPresentation(isSel, {
              bgColor: sub.bgColor,
              textColor: sub.textColor,
            });
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => setSelectedSubId(`sub:${sub.id}`)}
                className={pres.className}
                style={pres.style}
              >
                {isSel && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                <span>{sub.label}</span>
              </button>
            );
          })}
          {pinnedSubs.map((ps) => {
            const isSel = activePinnedSub?.module.code === ps.module.code;
            const pres = getSubTabButtonPresentation(isSel);
            return (
              <button
                key={ps.module.code}
                type="button"
                onClick={() => setSelectedSubId(`mod:${ps.module.code}`)}
                className={pres.className}
                style={pres.style}
              >
                {isSel && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                <Blocks className="w-3.5 h-3.5" />
                <span>{ps.tabLabel}</span>
              </button>
            );
          })}
        </div>
      )}

      {activePinnedSub
        ? renderPanel(activePinnedSub.tabLabel, activePinnedSub.module.code)
        : activeCustomSub
          ? renderPanel(activeCustomSub.label, activeCustomSub.moduleCode, activeCustomSub.content)
          : renderPanel(customTab.label, customTab.moduleCode, customTab.content)}
    </div>
  );
};
