import React, { useEffect, useMemo, useState } from 'react';
import { Blocks, Layers, Settings, FileText } from 'lucide-react';
import type {
  AdminCustomSubTabConfig,
  AdminCustomTabConfig,
  AdminMenuItemConfig,
  BootstrapData,
} from '../types/erp.ts';
import {
  getAttachedSubTabModules,
  getAttachedTabModules,
  isModuleBackgroundOnly,
  type AdminMenuId,
} from '../lib/modulePlacement.ts';
import { getSubTabButtonPresentation, getTabButtonPresentation } from '../lib/adminMenus.ts';
import { ModuleWorkspacePanel } from './ModuleWorkspacePanel.tsx';

interface CustomMenuWorkspaceViewProps {
  menu: AdminMenuItemConfig;
  data: BootstrapData;
  externalTabId?: string | null;
  externalSubTabId?: string | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  onNavigateMenu: (menuId: AdminMenuId) => void;
  onOpenMenuBuilder: () => void;
}

type UnifiedTab =
  | { kind: 'custom'; id: string; label: string; tab: AdminCustomTabConfig }
  | { kind: 'pinned_module'; id: string; label: string; moduleCode: string };

type UnifiedSubTab =
  | { kind: 'custom_sub'; id: string; label: string; sub: AdminCustomSubTabConfig }
  | { kind: 'pinned_sub_module'; id: string; label: string; moduleCode: string };

export const CustomMenuWorkspaceView: React.FC<CustomMenuWorkspaceViewProps> = ({
  menu,
  data,
  externalTabId,
  externalSubTabId,
  onRefresh,
  onToast,
  canWrite,
  onNavigateMenu,
  onOpenMenuBuilder,
}) => {
  const uiCfg = data.company?.adminUiConfig;
  const hideHorizontalTabs = uiCfg?.navigationMode === 'sidebar_submenus';

  const unifiedTabs: UnifiedTab[] = useMemo(() => {
    const customList: UnifiedTab[] = [...(menu.customTabs || [])]
      .filter((t) => t.visible !== false)
      .sort((a, b) => a.order - b.order)
      .map((t) => ({ kind: 'custom', id: t.id, label: t.label, tab: t }));

    const attached = getAttachedTabModules(data.modules || [], menu.id, uiCfg).map((att) => ({
      kind: 'pinned_module' as const,
      id: `mod_${att.module.code}`,
      label: att.tabLabel,
      moduleCode: att.module.code,
    }));

    return [...customList, ...attached];
  }, [menu.id, menu.customTabs, data.modules, uiCfg]);

  const [selectedTabId, setSelectedTabId] = useState<string>(unifiedTabs[0]?.id || '');
  const [selectedSubTabId, setSelectedSubTabId] = useState<string>('');

  useEffect(() => {
    if (!unifiedTabs.some((t) => t.id === selectedTabId)) {
      setSelectedTabId(unifiedTabs[0]?.id || '');
    }
  }, [menu.id, unifiedTabs, selectedTabId]);

  const activeTab = unifiedTabs.find((t) => t.id === selectedTabId) || unifiedTabs[0] || null;

  const unifiedSubTabs: UnifiedSubTab[] = useMemo(() => {
    if (!activeTab || activeTab.kind !== 'custom') return [];
    const customSubs: UnifiedSubTab[] = [...(activeTab.tab.subTabs || [])]
      .filter((s) => s.visible !== false)
      .sort((a, b) => a.order - b.order)
      .map((s) => ({ kind: 'custom_sub', id: s.id, label: s.label, sub: s }));

    const pinnedSubs = getAttachedSubTabModules(data.modules || [], menu.id, activeTab.tab.id, uiCfg).map(
      (att) => ({
        kind: 'pinned_sub_module' as const,
        id: `submod_${att.module.code}`,
        label: att.tabLabel,
        moduleCode: att.module.code,
      })
    );

    return [...customSubs, ...pinnedSubs];
  }, [activeTab, data.modules, menu.id, uiCfg]);

  useEffect(() => {
    if (!externalTabId) return;
    const normalized = externalTabId.startsWith('mod:')
      ? `mod_${externalTabId.slice(4)}`
      : externalTabId;
    if (unifiedTabs.some((t) => t.id === normalized)) {
      setSelectedTabId(normalized);
    }
  }, [externalTabId, unifiedTabs]);

  useEffect(() => {
    if (externalSubTabId) {
      const normalizedSub = externalSubTabId.startsWith('submod:')
        ? `submod_${externalSubTabId.slice(7)}`
        : externalSubTabId;
      setSelectedSubTabId(normalizedSub);
    } else {
      setSelectedSubTabId('');
    }
  }, [activeTab?.id, externalSubTabId]);

  const activeSub = selectedSubTabId
    ? unifiedSubTabs.find((s) => s.id === selectedSubTabId) || null
    : null;

  const renderCustomContentPanel = (
    title: string,
    moduleCode?: string,
    content?: string
  ) => {
    if (moduleCode) {
      const mod = (data.modules || []).find((m) => m.code === moduleCode && m.isEnabled);
      if (mod && !isModuleBackgroundOnly(mod, uiCfg)) {
        return (
          <ModuleWorkspacePanel
            module={mod}
            displayTitle={title}
            data={data}
            onRefresh={onRefresh}
            onToast={onToast}
            canWrite={canWrite}
            onNavigateMenu={onNavigateMenu}
          />
        );
      }
    }

    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-700" />
            <span>{title}</span>
          </h3>
          <button
            type="button"
            onClick={onOpenMenuBuilder}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Gérer les onglets &amp; modules liés</span>
          </button>
        </div>
        {content && content.trim() ? (
          <div className="text-xs text-slate-700 whitespace-pre-line leading-relaxed pt-2 border-t border-slate-100">
            {content}
          </div>
        ) : (
          <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
            Cet espace personnalisé est prêt. Vous pouvez y associer directement un module actif (depuis{' '}
            <strong>Réglages menus Admin</strong> ou depuis le bouton <strong>Configurer</strong> de n’importe quel module)
            ou y rédiger vos notes et procédures internes.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{menu.label}</h2>
          <p className="text-xs text-slate-500">
            Section {menu.group} · Menu personnalisé ({unifiedTabs.length} onglet{unifiedTabs.length > 1 ? 's' : ''})
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenMenuBuilder}
          className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Personnaliser ce menu</span>
        </button>
      </div>

      {unifiedTabs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <Layers className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-800">
            Aucun onglet configuré dans « {menu.label} » pour le moment
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Ajoutez vos onglets et sous-onglets depuis <strong>Réglages menus Admin</strong> ou épinglez un module dans
            ce menu via le bouton <strong>Configurer</strong> d’un module.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenMenuBuilder}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md cursor-pointer"
            >
              Créer des onglets dans ce menu
            </button>
            <button
              type="button"
              onClick={() => onNavigateMenu('modules')}
              className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md cursor-pointer"
            >
              Épingler un module
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Barre horizontale des onglets (masquée en mode sous-menus dans la barre latérale) */}
          {!hideHorizontalTabs && (
            <div className="bg-slate-100/90 border border-slate-200 rounded-lg p-1.5 flex items-center gap-1.5 overflow-x-auto">
              {unifiedTabs.map((t) => {
                const isSelected = activeTab?.id === t.id;
                const colors =
                  t.kind === 'custom'
                    ? { bgColor: t.tab.bgColor, textColor: t.tab.textColor }
                    : undefined;
                const pres = getTabButtonPresentation(isSelected, colors);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTabId(t.id)}
                    className={pres.className}
                    style={pres.style}
                  >
                    {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                    {t.kind === 'pinned_module' && <Blocks className="w-3.5 h-3.5" />}
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Sous-onglets éventuels de l'onglet actif */}
          {!hideHorizontalTabs && activeTab && activeTab.kind === 'custom' && unifiedSubTabs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-2 rounded-lg border border-slate-200">
              {(() => {
                const mainSub = getSubTabButtonPresentation(!activeSub, {
                  bgColor: activeTab.tab.bgColor,
                  textColor: activeTab.tab.textColor,
                });
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedSubTabId('')}
                    className={mainSub.className}
                    style={mainSub.style}
                  >
                    {!activeSub && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                    <span>{activeTab.label}</span>
                  </button>
                );
              })()}
              {unifiedSubTabs.map((sub) => {
                const isSel = activeSub?.id === sub.id;
                const colors =
                  sub.kind === 'custom_sub'
                    ? { bgColor: sub.sub.bgColor, textColor: sub.sub.textColor }
                    : undefined;
                const pres = getSubTabButtonPresentation(isSel, colors);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedSubTabId(sub.id)}
                    className={pres.className}
                    style={pres.style}
                  >
                    {isSel && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                    {sub.kind === 'pinned_sub_module' && <Blocks className="w-3.5 h-3.5" />}
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Contenu de l'onglet ou du sous-onglet sélectionné */}
          {activeTab && activeTab.kind === 'pinned_module' ? (
            renderCustomContentPanel(activeTab.label, activeTab.moduleCode)
          ) : activeSub ? (
            activeSub.kind === 'pinned_sub_module' ? (
              renderCustomContentPanel(activeSub.label, activeSub.moduleCode)
            ) : (
              renderCustomContentPanel(activeSub.label, activeSub.sub.moduleCode, activeSub.sub.content)
            )
          ) : activeTab && activeTab.kind === 'custom' ? (
            renderCustomContentPanel(activeTab.label, activeTab.tab.moduleCode, activeTab.tab.content)
          ) : null}
        </>
      )}
    </div>
  );
};
