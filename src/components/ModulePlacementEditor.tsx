import React from 'react';
import { LayoutGrid, PanelLeft, Layers } from 'lucide-react';
import type { AdminUiConfig, ErpModule } from '../types/erp.ts';
import {
  getDynamicMenuGroups,
  getMenuLabelById,
  getMenusForGroup,
  getRecommendedPlacement,
  getTabLabelForMenu,
  getTabsForMenu,
  type AdminMenuGroup,
  type AdminMenuId,
  type ModuleDisplayMode,
  type ModulePlacementConfig,
} from '../lib/modulePlacement.ts';

interface ModulePlacementEditorProps {
  module: ErpModule;
  placement: ModulePlacementConfig;
  adminUiConfig?: AdminUiConfig | null;
  onChange: (next: ModulePlacementConfig) => void;
  disabled?: boolean;
}

export const ModulePlacementEditor: React.FC<ModulePlacementEditorProps> = ({
  module,
  placement,
  adminUiConfig,
  onChange,
  disabled = false,
}) => {
  const rec = getRecommendedPlacement(module);
  const dynamicGroups = getDynamicMenuGroups(adminUiConfig);
  const groupMenus = getMenusForGroup(placement.sidebarGroup, adminUiConfig);
  const availableParentTabs = getTabsForMenu(placement.tabMenuId, adminUiConfig);
  const showTabFields = placement.mode === 'tab' || placement.mode === 'both';
  const showSidebarFields = placement.mode === 'sidebar_menu' || placement.mode === 'both';

  const handleTabMenuChange = (newMenuId: AdminMenuId) => {
    onChange({
      ...placement,
      tabMenuId: newMenuId,
      tabParentKey: '',
    });
  };

  const handleGroupChange = (newGroup: AdminMenuGroup) => {
    const menus = getMenusForGroup(newGroup, adminUiConfig);
    onChange({
      ...placement,
      sidebarGroup: newGroup,
      sidebarAnchorMenuId: menus[0]?.id || 'dashboard',
    });
  };

  const tabMenuName = getMenuLabelById(placement.tabMenuId, adminUiConfig);
  const parentTabName = getTabLabelForMenu(placement.tabMenuId, placement.tabParentKey, adminUiConfig);
  const anchorName = getMenuLabelById(placement.sidebarAnchorMenuId, adminUiConfig);
  const posWord = placement.sidebarPosition === 'before' ? 'au-dessus de' : 'en dessous de';
  const customTabDisplay = placement.tabLabel.trim() || module.name;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <LayoutGrid className="w-3.5 h-3.5 text-blue-700" />
            <span>Affichage &amp; emplacement dans l’administration</span>
          </h4>
          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
            {rec.reason}
          </p>
        </div>
      </div>

      {/* Choix principal : Arrière-plan vs Onglet/Sous-onglet vs Menu à gauche */}
      <div className="space-y-1">
        <label className="block text-xs font-semibold text-slate-800">
          Souhaitez-vous afficher les fonctions de ce module dans un menu, onglet ou sous-onglet dédié ?
        </label>
        <select
          value={placement.mode}
          disabled={disabled}
          onChange={(e) => onChange({ ...placement, mode: e.target.value as ModuleDisplayMode })}
          className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
        >
          <option value="background">
            Non — Fonctionner uniquement en arrière-plan (aucun onglet ni menu dédié)
          </option>
          <option value="tab">
            Oui — Afficher en tant qu’onglet (ou sous-onglet) dans un menu existant
          </option>
          <option value="sidebar_menu">
            Oui — Afficher en tant que menu indépendant dans la barre latérale de gauche
          </option>
          <option value="both">
            Oui — Afficher les deux (onglet/sous-onglet dans un menu + menu dédié à gauche)
          </option>
        </select>
      </div>

      {/* Bloc 1 : Onglet ou Sous-onglet dans un menu existant */}
      {showTabFields && (
        <div className="pt-3 border-t border-slate-200/80 space-y-3">
          <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-blue-700" />
            <span>Affichage en onglet ou sous-onglet d’un onglet existant</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Où voulez-vous afficher la gestion de ce module ?
              </label>
              <select
                value={placement.tabMenuId}
                disabled={disabled}
                onChange={(e) => handleTabMenuChange(e.target.value as AdminMenuId)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {dynamicGroups.map((grp) => {
                  const itemsInGrp = getMenusForGroup(grp, adminUiConfig);
                  if (itemsInGrp.length === 0) return null;
                  return (
                    <optgroup key={grp} label={grp}>
                      {itemsInGrp.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Afficher comme onglet principal ou sous-onglet d’un onglet existant ?
              </label>
              <select
                value={placement.tabParentKey}
                disabled={disabled}
                onChange={(e) => onChange({ ...placement, tabParentKey: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="">Onglet principal directement dans « {tabMenuName} »</option>
                {availableParentTabs.map((t) => (
                  <option key={t.key} value={t.key}>
                    Sous-onglet de « {t.label} »
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 md:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                {parentTabName ? 'Nom personnalisé de ce sous-onglet' : 'Nom personnalisé de cet onglet'}
              </label>
              <input
                type="text"
                value={placement.tabLabel}
                disabled={disabled}
                placeholder={module.name}
                maxLength={60}
                onChange={(e) => onChange({ ...placement, tabLabel: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
              />
            </div>
          </div>
        </div>
      )}

      {/* Bloc 2 : Menu indépendant dans la barre latérale de gauche */}
      {showSidebarFields && (
        <div className="pt-3 border-t border-slate-200/80 space-y-3">
          <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
            <PanelLeft className="w-3.5 h-3.5 text-blue-700" />
            <span>Affichage en menu dédié dans la barre latérale de gauche</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Section du menu de gauche
              </label>
              <select
                value={placement.sidebarGroup}
                disabled={disabled}
                onChange={(e) => handleGroupChange(e.target.value as AdminMenuGroup)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {dynamicGroups.map((grp) => (
                  <option key={grp} value={grp}>
                    {grp}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Nom du menu à gauche
              </label>
              <input
                type="text"
                value={placement.sidebarLabel}
                disabled={disabled}
                placeholder={module.name}
                maxLength={60}
                onChange={(e) => onChange({ ...placement, sidebarLabel: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Position par rapport au menu existant
              </label>
              <select
                value={placement.sidebarPosition}
                disabled={disabled}
                onChange={(e) =>
                  onChange({ ...placement, sidebarPosition: e.target.value === 'before' ? 'before' : 'after' })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="after">En dessous du menu sélectionné</option>
                <option value="before">Au-dessus du menu sélectionné</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Menu existant de référence ({placement.sidebarGroup})
              </label>
              <select
                value={placement.sidebarAnchorMenuId}
                disabled={disabled}
                onChange={(e) => onChange({ ...placement, sidebarAnchorMenuId: e.target.value as AdminMenuId })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {groupMenus.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Résumé clair du placement actif */}
      <div className="pt-2 border-t border-slate-200/80 text-[11px] text-slate-600">
        <span className="font-semibold text-slate-800">Résultat après enregistrement : </span>
        {placement.mode === 'background' ? (
          <span>Ce module fonctionnera silencieusement en arrière-plan sans créer d’onglet ni de menu supplémentaire.</span>
        ) : placement.mode === 'tab' ? (
          parentTabName ? (
            <span>
              Un sous-onglet <strong>« {customTabDisplay} »</strong> apparaîtra dans l’onglet{' '}
              <strong>« {parentTabName} »</strong> du menu <strong>{tabMenuName}</strong>.
            </span>
          ) : (
            <span>
              Un onglet <strong>« {customTabDisplay} »</strong> apparaîtra directement dans le menu{' '}
              <strong>{tabMenuName}</strong> avec toutes les fonctionnalités et réglages du module.
            </span>
          )
        ) : placement.mode === 'sidebar_menu' ? (
          <span>
            Un menu dédié <strong>« {placement.sidebarLabel.trim() || module.name} »</strong> apparaîtra à gauche dans{' '}
            <strong>{placement.sidebarGroup}</strong>, {posWord} <strong>{anchorName}</strong>.
          </span>
        ) : (
          <span>
            {parentTabName ? (
              <>
                Sous-onglet <strong>« {customTabDisplay} »</strong> ({tabMenuName} → {parentTabName})
              </>
            ) : (
              <>
                Onglet <strong>« {customTabDisplay} »</strong> ({tabMenuName})
              </>
            )}{' '}
            + menu gauche <strong>« {placement.sidebarLabel.trim() || module.name} »</strong> dans{' '}
            <strong>{placement.sidebarGroup}</strong> ({posWord} <strong>{anchorName}</strong>).
          </span>
        )}
      </div>
    </div>
  );
};
