import React, { useEffect, useState } from 'react';
import { Blocks, FileText } from 'lucide-react';
import type { AdminCustomSubTabConfig, BootstrapData } from '../types/erp.ts';
import {
  getAttachedSubTabModules,
  getTabLabelForMenu,
  type AdminMenuId,
} from '../lib/modulePlacement.ts';
import { getSubTabButtonPresentation, resolveMenuSubTabs } from '../lib/adminMenus.ts';
import { ModuleWorkspacePanel } from './ModuleWorkspacePanel.tsx';

interface AttachedSubTabsHostProps {
  menuId: AdminMenuId;
  parentTabKey: string;
  parentTabLabel?: string;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  onNavigateMenu?: (menuId: AdminMenuId) => void;
  children: React.ReactNode;
}

type ExtraSubTabItem =
  | { kind: 'pinned_module'; id: string; label: string; moduleCode: string }
  | { kind: 'custom_sub'; id: string; label: string; sub: AdminCustomSubTabConfig };

/**
 * Enveloppe le contenu d'un onglet existant.
 * Dès qu'un module épinglé ou un sous-onglet personnalisé est configuré, affiche une sous-barre contrastée
 * respectant les couleurs personnalisées et mettant bien en évidence le sous-onglet courant.
 */
export const AttachedSubTabsHost: React.FC<AttachedSubTabsHostProps> = ({
  menuId,
  parentTabKey,
  parentTabLabel,
  data,
  onRefresh,
  onToast,
  canWrite,
  onNavigateMenu,
  children,
}) => {
  const [selectedExtraId, setSelectedExtraId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedExtraId(null);
  }, [menuId, parentTabKey]);

  const uiCfg = data.company?.adminUiConfig;
  const subModules = getAttachedSubTabModules(data.modules || [], menuId, parentTabKey, uiCfg);
  const customSubTabs = parentTabKey
    ? resolveMenuSubTabs(menuId, parentTabKey, uiCfg).filter((s) => !s.isNative && s.visible !== false)
    : [];

  const extras: ExtraSubTabItem[] = [
    ...customSubTabs.map((sub) => ({
      kind: 'custom_sub' as const,
      id: `custom:${sub.id}`,
      label: sub.label,
      sub,
    })),
    ...subModules.map((sub) => ({
      kind: 'pinned_module' as const,
      id: `mod:${sub.module.code}`,
      label: sub.tabLabel,
      moduleCode: sub.module.code,
    })),
  ];

  if (extras.length === 0) {
    return <>{children}</>;
  }

  const activeExtra = selectedExtraId ? extras.find((e) => e.id === selectedExtraId) || null : null;
  const nativeLabel = parentTabLabel || getTabLabelForMenu(menuId, parentTabKey, uiCfg) || 'Vue principale';
  const mainBtn = getSubTabButtonPresentation(!activeExtra);

  const renderExtraPanel = (item: ExtraSubTabItem) => {
    if (item.kind === 'pinned_module') {
      const mod = (data.modules || []).find((m) => m.code === item.moduleCode);
      if (mod) {
        return (
          <ModuleWorkspacePanel
            module={mod}
            displayTitle={item.label}
            data={data}
            onRefresh={onRefresh}
            onToast={onToast}
            canWrite={canWrite}
            onNavigateMenu={(target) => onNavigateMenu?.(target)}
          />
        );
      }
    }

    if (item.kind === 'custom_sub') {
      if (item.sub.moduleCode) {
        const mod = (data.modules || []).find((m) => m.code === item.sub.moduleCode);
        if (mod) {
          return (
            <ModuleWorkspacePanel
              module={mod}
              displayTitle={item.label}
              data={data}
              onRefresh={onRefresh}
              onToast={onToast}
              canWrite={canWrite}
              onNavigateMenu={(target) => onNavigateMenu?.(target)}
            />
          );
        }
      }
      return (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-700" />
            <span>{item.label}</span>
          </h3>
          <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
            {item.sub.content?.trim() ||
              'Sous-onglet personnalisé actif. Vous pouvez lui associer un module ou saisir du contenu depuis Paramétrage → Gestion Administration → Réglages visuel Admin.'}
          </p>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-2 rounded-lg border border-slate-200">
        <button
          type="button"
          onClick={() => setSelectedExtraId(null)}
          className={mainBtn.className}
          style={mainBtn.style}
        >
          {!activeExtra && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
          <span>{nativeLabel}</span>
        </button>
        {extras.map((ext) => {
          const isActive = activeExtra?.id === ext.id;
          const colors =
            ext.kind === 'custom_sub'
              ? { bgColor: ext.sub.bgColor, textColor: ext.sub.textColor }
              : undefined;
          const pres = getSubTabButtonPresentation(isActive, colors);
          return (
            <button
              key={ext.id}
              type="button"
              onClick={() => setSelectedExtraId(ext.id)}
              className={pres.className}
              style={pres.style}
            >
              {isActive && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
              {ext.kind === 'pinned_module' && <Blocks className="w-3.5 h-3.5" />}
              <span>{ext.label}</span>
            </button>
          );
        })}
      </div>

      {activeExtra ? renderExtraPanel(activeExtra) : children}
    </div>
  );
};
