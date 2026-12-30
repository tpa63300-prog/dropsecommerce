import React, { useMemo, useState } from 'react';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import { apiFetch } from '../lib/api.ts';
import { isModuleBackgroundOnly } from '../lib/modulePlacement.ts';
import type {
  BootstrapData,
  AdminUiConfig,
  AdminMenuItemConfig,
  AdminMenuSectionConfig,
  AdminCustomTabConfig,
  AdminCustomSubTabConfig,
} from '../types/erp.ts';
import {
  DEFAULT_ADMIN_MENU_ITEMS,
  DEFAULT_ADMIN_MENU_SECTIONS,
  resolveAdminMenuItems,
  resolveAdminMenuSections,
} from '../lib/adminMenus.ts';
import {
  Palette,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  GripVertical,
  FolderPlus,
  Layers,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  X,
} from 'lucide-react';

export { DEFAULT_ADMIN_MENU_ITEMS, DEFAULT_ADMIN_MENU_SECTIONS };

export const DEFAULT_ADMIN_UI_CONFIG: AdminUiConfig = {
  sidebarBg: '#162032',
  sidebarText: '#CBD5E1',
  sidebarActiveBg: '#1D4ED8',
  headerBg: '#FFFFFF',
  primaryColor: '#1D4ED8',
  fontSize: 'normal',
  compactMode: false,
  navigationMode: 'tabs',
  brandTitle: 'Logiciel e-commerce',
  brandSubtitle: 'Dropshipping OMS',
  menuSections: DEFAULT_ADMIN_MENU_SECTIONS,
  menuItems: DEFAULT_ADMIN_MENU_ITEMS,
  topLinks: [],
};

const ROLE_OPTIONS = [
  { key: 'admin', label: 'Admin' },
  { key: 'manager', label: 'Manager' },
  { key: 'preparateur', label: 'Préparateur' },
  { key: 'sav', label: 'SAV' },
  { key: 'catalogue', label: 'Catalogue' },
  { key: 'comptable', label: 'Comptable' },
  { key: 'lecture_seule', label: 'Lecture seule' },
];

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}

type DragPayload =
  | { kind: 'section'; sectionId: string }
  | { kind: 'menu'; menuId: string }
  | { kind: 'tab'; menuId: string; tabId: string }
  | { kind: 'subtab'; menuId: string; tabId: string; subTabId: string };

type PendingDeleteAction =
  | { kind: 'section'; sectionId: string; label: string; detail: string }
  | { kind: 'menu'; menuId: string; label: string; detail: string }
  | { kind: 'tab'; menuId: string; tabId: string; label: string; detail: string }
  | { kind: 'subtab'; menuId: string; tabId: string; subTabId: string; label: string; detail: string };

export function AdminVisualSettingsTab({ data, onRefresh, onToast, canWrite }: Props) {
  const existing = data.company?.adminUiConfig;

  const [cfg, setCfg] = useState<AdminUiConfig>(() => ({
    ...DEFAULT_ADMIN_UI_CONFIG,
    ...(existing || {}),
    menuSections: resolveAdminMenuSections(existing),
    menuItems: resolveAdminMenuItems(existing),
    topLinks: existing?.topLinks || [],
  }));
  const [saving, setSaving] = useState(false);

  // Inputs d'ajout rapide
  const [newSectionLabel, setNewSectionLabel] = useState('');
  const [expandedMenuId, setExpandedMenuId] = useState<string | null>(null);
  const [selectedTabByMenu, setSelectedTabByMenu] = useState<Record<string, string>>({});
  const [selectedSubTabByTab, setSelectedSubTabByTab] = useState<Record<string, string>>({});

  // État Drag & Drop (sections, menus, onglets gauche↔droite, sous-onglets gauche↔droite)
  const [dragItem, setDragItem] = useState<DragPayload | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction | null>(null);

  const sections: AdminMenuSectionConfig[] = cfg.menuSections || DEFAULT_ADMIN_MENU_SECTIONS;
  const menuItems: AdminMenuItemConfig[] = cfg.menuItems || DEFAULT_ADMIN_MENU_ITEMS;

  const availableModules = useMemo(
    () =>
      [...(data.modules || [])]
        .filter((m) => m.isInstalled && m.isEnabled && !isModuleBackgroundOnly(m, cfg))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [data.modules, cfg]
  );

  // --- Helpers de mise à jour des Sections ---
  const addSection = () => {
    const label = newSectionLabel.trim() || `Nouvelle section ${sections.length + 1}`;
    const newSec: AdminMenuSectionConfig = {
      id: `sec_${Date.now()}`,
      label,
      order: sections.length + 1,
      isCustom: true,
    };
    setCfg({
      ...cfg,
      menuSections: [...sections, newSec],
    });
    setNewSectionLabel('');
  };

  const renameSection = (sectionId: string, newLabel: string) => {
    const nextSections = sections.map((s) => (s.id === sectionId ? { ...s, label: newLabel } : s));
    const nextMenus = menuItems.map((m) =>
      m.sectionId === sectionId ? { ...m, group: newLabel } : m
    );
    setCfg({
      ...cfg,
      menuSections: nextSections,
      menuItems: nextMenus,
    });
  };

  const updateSectionColor = (sectionId: string, textColor: string) => {
    setCfg({
      ...cfg,
      menuSections: sections.map((s) => (s.id === sectionId ? { ...s, textColor } : s)),
    });
  };

  const deleteSection = (sectionId: string) => {
    const target = sections.find((s) => s.id === sectionId);
    if (!target || !target.isCustom) return;
    const remaining = sections.filter((s) => s.id !== sectionId).map((s, i) => ({ ...s, order: i + 1 }));
    const fallback = remaining[0];
    if (!fallback) return;
    const nextMenus = menuItems.map((m) =>
      m.sectionId === sectionId ? { ...m, sectionId: fallback.id, group: fallback.label } : m
    );
    setCfg({
      ...cfg,
      menuSections: remaining,
      menuItems: nextMenus,
    });
  };

  const reorderSections = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const copy = [...sections];
    const fromIdx = copy.findIndex((s) => s.id === fromId);
    const toIdx = copy.findIndex((s) => s.id === toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setCfg({
      ...cfg,
      menuSections: copy.map((s, idx) => ({ ...s, order: idx + 1 })),
    });
  };

  const moveSectionByDelta = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    reorderSections(sections[index].id, sections[target].id);
  };

  // --- Helpers de mise à jour des Menus ---
  const addCustomMenu = (sectionId: string) => {
    const sec = sections.find((s) => s.id === sectionId) || sections[0];
    if (!sec) return;
    const customCount = menuItems.filter((m) => m.isCustom).length + 1;
    const newId = `custom_${Date.now()}`;
    const newMenu: AdminMenuItemConfig = {
      id: newId,
      label: `Nouveau menu ${customCount}`,
      group: sec.label,
      sectionId: sec.id,
      order: menuItems.length + 1,
      visible: true,
      isCustom: true,
      allowedRoles: [],
      customTabs: [
        {
          id: `tab_${Date.now()}`,
          label: 'Onglet principal',
          order: 1,
          moduleCode: '',
          content: '',
          subTabs: [],
        },
      ],
    };
    setCfg({
      ...cfg,
      menuItems: [...menuItems, newMenu],
    });
    setExpandedMenuId(newId);
    setSelectedTabByMenu((prev) => ({ ...prev, [newId]: newMenu.customTabs![0].id }));
  };

  const deleteCustomMenu = (menuId: string) => {
    const target = menuItems.find((m) => m.id === menuId);
    if (!target || !target.isCustom) return;
    setCfg({
      ...cfg,
      menuItems: menuItems.filter((m) => m.id !== menuId).map((m, i) => ({ ...m, order: i + 1 })),
    });
    if (expandedMenuId === menuId) setExpandedMenuId(null);
  };

  const updateMenuField = (menuId: string, patch: Partial<AdminMenuItemConfig>) => {
    setCfg({
      ...cfg,
      menuItems: menuItems.map((m) => (m.id === menuId ? { ...m, ...patch } : m)),
    });
  };

  const changeMenuSection = (menuId: string, targetSectionId: string) => {
    const sec = sections.find((s) => s.id === targetSectionId);
    if (!sec) return;
    updateMenuField(menuId, { sectionId: sec.id, group: sec.label });
  };

  const dropMenuOntoMenu = (draggedMenuId: string, targetMenuId: string) => {
    if (draggedMenuId === targetMenuId) return;
    const targetMenu = menuItems.find((m) => m.id === targetMenuId);
    if (!targetMenu) return;
    const copy = menuItems.map((m) =>
      m.id === draggedMenuId
        ? { ...m, sectionId: targetMenu.sectionId, group: targetMenu.group }
        : m
    );
    const fromIdx = copy.findIndex((m) => m.id === draggedMenuId);
    const toIdx = copy.findIndex((m) => m.id === targetMenuId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setCfg({
      ...cfg,
      menuItems: copy.map((m, idx) => ({ ...m, order: idx + 1 })),
    });
  };

  const dropMenuIntoSection = (draggedMenuId: string, targetSectionId: string) => {
    const sec = sections.find((s) => s.id === targetSectionId);
    if (!sec) return;
    const copy = [...menuItems];
    const fromIdx = copy.findIndex((m) => m.id === draggedMenuId);
    if (fromIdx === -1) return;
    const [moved] = copy.splice(fromIdx, 1);
    const updated = { ...moved, sectionId: sec.id, group: sec.label };
    copy.push(updated);
    setCfg({
      ...cfg,
      menuItems: copy.map((m, idx) => ({ ...m, order: idx + 1 })),
    });
  };

  const moveMenuInSection = (menuId: string, sectionId: string, delta: -1 | 1) => {
    const inSec = menuItems.filter((m) => m.sectionId === sectionId);
    const idxInSec = inSec.findIndex((m) => m.id === menuId);
    const swapIdx = idxInSec + delta;
    if (idxInSec === -1 || swapIdx < 0 || swapIdx >= inSec.length) return;
    dropMenuOntoMenu(menuId, inSec[swapIdx].id);
  };

  const toggleRole = (menuId: string, roleKey: string) => {
    setCfg({
      ...cfg,
      menuItems: menuItems.map((m) => {
        if (m.id !== menuId) return m;
        const curr = m.allowedRoles || [];
        const next = curr.includes(roleKey) ? curr.filter((r) => r !== roleKey) : [...curr, roleKey];
        return { ...m, allowedRoles: next };
      }),
    });
  };

  // --- Helpers de mise à jour des Onglets (Drag & Drop horizontal gauche ↔ droite) ---
  const addTabToMenu = (menuId: string) => {
    const menu = menuItems.find((m) => m.id === menuId);
    if (!menu) return;
    const tabs = [...(menu.customTabs || [])];
    const newTab: AdminCustomTabConfig = {
      id: `tab_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      label: `Onglet ${tabs.length + 1}`,
      order: tabs.length + 1,
      visible: true,
      isNative: false,
      moduleCode: '',
      content: '',
      subTabs: [],
    };
    updateMenuField(menuId, { customTabs: [...tabs, newTab] });
    setSelectedTabByMenu((prev) => ({ ...prev, [menuId]: newTab.id }));
  };

  const updateTab = (menuId: string, tabId: string, patch: Partial<AdminCustomTabConfig>) => {
    const menu = menuItems.find((m) => m.id === menuId);
    if (!menu) return;
    const nextTabs = (menu.customTabs || []).map((t) => (t.id === tabId ? { ...t, ...patch } : t));
    updateMenuField(menuId, { customTabs: nextTabs });
  };

  const deleteTab = (menuId: string, tabId: string) => {
    const menu = menuItems.find((m) => m.id === menuId);
    if (!menu) return;
    const target = (menu.customTabs || []).find((t) => t.id === tabId);
    if (!target || target.isNative) return;
    const nextTabs = (menu.customTabs || [])
      .filter((t) => t.id !== tabId)
      .map((t, i) => ({ ...t, order: i + 1 }));
    updateMenuField(menuId, { customTabs: nextTabs });
    setSelectedTabByMenu((prev) => ({ ...prev, [menuId]: nextTabs[0]?.id || '' }));
  };

  const reorderTabsHorizontal = (menuId: string, fromTabId: string, toTabId: string) => {
    if (fromTabId === toTabId) return;
    const menu = menuItems.find((m) => m.id === menuId);
    if (!menu) return;
    const copy = [...(menu.customTabs || [])].sort((a, b) => a.order - b.order);
    const fromIdx = copy.findIndex((t) => t.id === fromTabId);
    const toIdx = copy.findIndex((t) => t.id === toTabId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    updateMenuField(menuId, { customTabs: copy.map((t, idx) => ({ ...t, order: idx + 1 })) });
  };

  const moveTabByDelta = (menuId: string, tabId: string, delta: -1 | 1) => {
    const menu = menuItems.find((m) => m.id === menuId);
    if (!menu) return;
    const sorted = [...(menu.customTabs || [])].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((t) => t.id === tabId);
    const target = idx + delta;
    if (idx === -1 || target < 0 || target >= sorted.length) return;
    reorderTabsHorizontal(menuId, tabId, sorted[target].id);
  };

  // --- Helpers de mise à jour des Sous-onglets (Drag & Drop horizontal gauche ↔ droite) ---
  const addSubTab = (menuId: string, tabId: string) => {
    const menu = menuItems.find((m) => m.id === menuId);
    const tab = (menu?.customTabs || []).find((t) => t.id === tabId);
    if (!tab) return;
    const subs = [...(tab.subTabs || [])];
    const newSub: AdminCustomSubTabConfig = {
      id: `sub_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      label: `Sous-onglet ${subs.length + 1}`,
      order: subs.length + 1,
      visible: true,
      isNative: false,
      moduleCode: '',
      content: '',
    };
    updateTab(menuId, tabId, { subTabs: [...subs, newSub] });
    setSelectedSubTabByTab((prev) => ({ ...prev, [tabId]: newSub.id }));
  };

  const updateSubTab = (
    menuId: string,
    tabId: string,
    subTabId: string,
    patch: Partial<AdminCustomSubTabConfig>
  ) => {
    const menu = menuItems.find((m) => m.id === menuId);
    const tab = (menu?.customTabs || []).find((t) => t.id === tabId);
    if (!tab) return;
    const nextSubs = (tab.subTabs || []).map((s) => (s.id === subTabId ? { ...s, ...patch } : s));
    updateTab(menuId, tabId, { subTabs: nextSubs });
  };

  const deleteSubTab = (menuId: string, tabId: string, subTabId: string) => {
    const menu = menuItems.find((m) => m.id === menuId);
    const tab = (menu?.customTabs || []).find((t) => t.id === tabId);
    if (!tab) return;
    const target = (tab.subTabs || []).find((s) => s.id === subTabId);
    if (!target || target.isNative) return;
    const nextSubs = (tab.subTabs || [])
      .filter((s) => s.id !== subTabId)
      .map((s, i) => ({ ...s, order: i + 1 }));
    updateTab(menuId, tabId, { subTabs: nextSubs });
    setSelectedSubTabByTab((prev) => ({ ...prev, [tabId]: nextSubs[0]?.id || '' }));
  };

  const reorderSubTabsHorizontal = (menuId: string, tabId: string, fromSubId: string, toSubId: string) => {
    if (fromSubId === toSubId) return;
    const menu = menuItems.find((m) => m.id === menuId);
    const tab = (menu?.customTabs || []).find((t) => t.id === tabId);
    if (!tab) return;
    const copy = [...(tab.subTabs || [])].sort((a, b) => a.order - b.order);
    const fromIdx = copy.findIndex((s) => s.id === fromSubId);
    const toIdx = copy.findIndex((s) => s.id === toSubId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    updateTab(menuId, tabId, { subTabs: copy.map((s, idx) => ({ ...s, order: idx + 1 })) });
  };

  const moveSubTabByDelta = (menuId: string, tabId: string, subTabId: string, delta: -1 | 1) => {
    const menu = menuItems.find((m) => m.id === menuId);
    const tab = (menu?.customTabs || []).find((t) => t.id === tabId);
    if (!tab) return;
    const sorted = [...(tab.subTabs || [])].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((s) => s.id === subTabId);
    const target = idx + delta;
    if (idx === -1 || target < 0 || target >= sorted.length) return;
    reorderSubTabsHorizontal(menuId, tabId, subTabId, sorted[target].id);
  };

  const handleSave = async () => {
    if (!data.company) return;
    setSaving(true);
    try {
      await apiFetch('/api/settings/company', {
        method: 'PUT',
        body: JSON.stringify({
          companyName: data.company.companyName,
          tradeName: data.company.tradeName,
          siret: data.company.siret,
          vatNumber: data.company.vatNumber,
          address: data.company.address,
          postalCode: data.company.postalCode,
          city: data.company.city,
          countryIso: data.company.countryIso,
          email: data.company.email,
          phone: data.company.phone,
          website: data.company.website,
          currency: data.company.currency,
          timezone: data.company.timezone,
          logoUrl: data.company.logoUrl,
          storefrontLogoUrl: data.company.storefrontLogoUrl,
          faviconUrl: data.company.faviconUrl || '',
          prepDelayMin: data.company.prepDelayMin,
          prepDelayMax: data.company.prepDelayMax,
          prepDelayUnit: data.company.prepDelayUnit,
          prepDelayLogoUrl: data.company.prepDelayLogoUrl,
          showPrepLogo: data.company.showPrepLogo,
          showPrepOnProduct: data.company.showPrepOnProduct,
          showPrepOnCart: data.company.showPrepOnCart,
          adminUiConfig: cfg,
        }),
      });
      await onRefresh();
      onToast('Sections, menus, onglets et réglages visuels appliqués en direct.');
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur sauvegarde réglages visuels.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const clearDrag = () => {
    setDragItem(null);
    setDragOverKey(null);
  };

  const requestDeleteSection = (sec: AdminMenuSectionConfig, menusCount: number) => {
    if (!sec.isCustom) return;
    setPendingDelete({
      kind: 'section',
      sectionId: sec.id,
      label: sec.label,
      detail:
        menusCount > 0
          ? `Cette section contient actuellement ${menusCount} menu(s) : ils ne seront pas perdus et seront déplacés dans la première section disponible.`
          : 'Cette section personnalisée sera supprimée de votre barre latérale.',
    });
  };

  const requestDeleteMenu = (menu: AdminMenuItemConfig) => {
    if (!menu.isCustom) return;
    const tabsCount = (menu.customTabs || []).length;
    setPendingDelete({
      kind: 'menu',
      menuId: menu.id,
      label: menu.label,
      detail:
        tabsCount > 0
          ? `Ce menu personnalisé contient ${tabsCount} onglet(s) et leurs sous-onglets associés qui seront supprimés avec lui.`
          : 'Ce menu personnalisé sera retiré de la barre latérale gauche.',
    });
  };

  const requestDeleteTab = (menuId: string, tab: AdminCustomTabConfig) => {
    if (tab.isNative) return;
    const subsCount = (tab.subTabs || []).length;
    setPendingDelete({
      kind: 'tab',
      menuId,
      tabId: tab.id,
      label: tab.label,
      detail:
        subsCount > 0
          ? `Cet onglet personnalisé contient ${subsCount} sous-onglet(s) qui seront également supprimés.`
          : 'Cet onglet personnalisé sera retiré de la barre d’onglets de ce menu.',
    });
  };

  const requestDeleteSubTab = (menuId: string, tabId: string, sub: AdminCustomSubTabConfig) => {
    if (sub.isNative) return;
    setPendingDelete({
      kind: 'subtab',
      menuId,
      tabId,
      subTabId: sub.id,
      label: sub.label,
      detail: 'Ce sous-onglet personnalisé sera supprimé définitivement après enregistrement.',
    });
  };

  const confirmPendingDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'section') {
      deleteSection(pendingDelete.sectionId);
    } else if (pendingDelete.kind === 'menu') {
      deleteCustomMenu(pendingDelete.menuId);
    } else if (pendingDelete.kind === 'tab') {
      deleteTab(pendingDelete.menuId, pendingDelete.tabId);
    } else if (pendingDelete.kind === 'subtab') {
      deleteSubTab(pendingDelete.menuId, pendingDelete.tabId, pendingDelete.subTabId);
    }
    setPendingDelete(null);
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Barre d'actions principale */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#1D4ED8]" />
            Réglages visuel Admin &amp; Gestion complète des menus / sections / onglets
          </h3>
          <p className="text-slate-500 mt-0.5">
            Créez, renommez et réorganisez par glisser-déposer vos sections de menus, vos menus à gauche, ainsi que leurs onglets et sous-onglets.
          </p>
        </div>
      </div>

      {/* Mode de navigation de l'administration (PC & Mobile) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-slate-900 text-xs flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#1D4ED8]" />
              <span>Mode de navigation de l’Administration (PC &amp; Téléphone portable)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Choisissez comment parcourir les onglets et sous-onglets de chaque section. Les deux modes sont 100 % stables sur ordinateur et sur smartphone.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-800">
            Actif : {(cfg.navigationMode || 'tabs') === 'sidebar_submenus' ? 'Menus & sous-menus à gauche' : 'Onglets & sous-onglets en haut'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setCfg({ ...cfg, navigationMode: 'sidebar_submenus' })}
            className={`text-left p-4 rounded-lg border-2 transition-all cursor-pointer space-y-2 ${
              cfg.navigationMode === 'sidebar_submenus'
                ? 'border-[#1D4ED8] bg-blue-50/70 shadow-xs ring-2 ring-blue-500/20'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-xs text-slate-900">
                Cas 1 — Menus, sous-menus et sous-sous-menus à gauche
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  cfg.navigationMode === 'sidebar_submenus'
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {cfg.navigationMode === 'sidebar_submenus' ? 'Sélectionné' : 'Choisir'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Tous les onglets et sous-onglets apparaissent directement dans le <strong>menu latéral gauche</strong> en arborescence accordéon pliable (3 niveaux), avec un <strong>tiroir mobile tactile plein écran</strong> parfaitement lisible sur smartphone. Les barres d’onglets redondantes en haut de page sont masquées.
            </p>
            <div className="text-[10px] font-mono text-slate-500 bg-slate-100/80 rounded px-2.5 py-1.5">
              Paramétrage ▸ Gestion Administration ▸ Réglages visuel Admin
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCfg({ ...cfg, navigationMode: 'tabs' })}
            className={`text-left p-4 rounded-lg border-2 transition-all cursor-pointer space-y-2 ${
              (cfg.navigationMode || 'tabs') === 'tabs'
                ? 'border-[#1D4ED8] bg-blue-50/70 shadow-xs ring-2 ring-blue-500/20'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-xs text-slate-900">
                Cas 2 — Menus à gauche + Onglets &amp; sous-onglets (Classique)
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  (cfg.navigationMode || 'tabs') === 'tabs'
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {(cfg.navigationMode || 'tabs') === 'tabs' ? 'Sélectionné' : 'Choisir'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Conserve le menu principal à gauche et affiche les <strong>onglets et sous-onglets horizontaux</strong> directement en haut de chaque page. Idéal si vous préférez basculer d’un onglet à l’autre sur grand écran.
            </p>
            <div className="text-[10px] font-mono text-slate-500 bg-slate-100/80 rounded px-2.5 py-1.5">
              Menu gauche → Barre d’onglets niveau 1 → Sous-onglets niveau 2
            </div>
          </button>
        </div>
      </div>

      {/* Couleurs, marque & typographie */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="font-bold text-slate-800 text-xs">Couleurs, marque &amp; typographie du back-office</div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {([
            ['sidebarBg', 'Fond menu latéral'],
            ['sidebarText', 'Texte menu latéral'],
            ['sidebarActiveBg', 'Menu actif'],
            ['headerBg', 'Fond barre supérieure'],
            ['primaryColor', 'Couleur boutons'],
          ] as Array<[keyof AdminUiConfig, string]>).map(([field, label]) => (
            <div key={field}>
              <label className="block font-semibold text-slate-700 mb-1">{label}</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={String(cfg[field] || '#1D4ED8')}
                  onChange={(e) => setCfg({ ...cfg, [field]: e.target.value })}
                  className="w-9 h-8 border border-slate-300 rounded cursor-pointer"
                />
                <input
                  type="text"
                  value={String(cfg[field] || '')}
                  onChange={(e) => setCfg({ ...cfg, [field]: e.target.value })}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-[11px]"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end pt-2 border-t border-slate-100">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Titre barre latérale</label>
            <input
              value={cfg.brandTitle}
              onChange={(e) => setCfg({ ...cfg, brandTitle: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Sous-titre barre latérale</label>
            <input
              value={cfg.brandSubtitle}
              onChange={(e) => setCfg({ ...cfg, brandSubtitle: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Taille de police</label>
            <select
              value={cfg.fontSize}
              onChange={(e) => setCfg({ ...cfg, fontSize: e.target.value as AdminUiConfig['fontSize'] })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="small">Compacte (petite)</option>
              <option value="normal">Standard (recommandée)</option>
              <option value="large">Confort (grande)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.compactMode}
              onChange={(e) => setCfg({ ...cfg, compactMode: e.target.checked })}
            />
            <span className="font-medium text-slate-700">Espacement latéral compact</span>
          </label>
        </div>
      </div>

      {/* STUDIO COMPLET : SECTIONS, MENUS, ONGLETS & SOUS-ONGLETS EN DRAG & DROP */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-slate-900 text-xs">
              Réglages menus Admin (sections, menus, onglets, sous-onglets, ordre, visibilité, rôles)
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Glissez-déposez les sections pour changer leur ordre, glissez les menus dans ou entre les sections, puis gérez et glissez les onglets et sous-onglets de gauche à droite.
            </p>
          </div>

          {/* Ajout rapide d'une nouvelle section */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newSectionLabel}
              onChange={(e) => setNewSectionLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSection();
                }
              }}
              placeholder="Nom d’une nouvelle section…"
              className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs w-52"
            />
            <button
              type="button"
              onClick={addSection}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Nouvelle section</span>
            </button>
          </div>
        </div>

        {/* Liste des sections (Glisser-déposer vertical + Drop cible pour menus) */}
        <div className="p-4 space-y-4">
          {sections.map((sec, secIdx) => {
            const menusInSection = menuItems.filter((m) => m.sectionId === sec.id);
            const isSecDropTarget = dragOverKey === `sec:${sec.id}`;

            return (
              <div
                key={sec.id}
                draggable
                onDragStart={(e) => {
                  // Ne pas déclencher le drag section si on drag un élément enfant (menu/onglet)
                  if ((e.target as HTMLElement).closest('[data-drag-child="true"]')) return;
                  setDragItem({ kind: 'section', sectionId: sec.id });
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={clearDrag}
                onDragOver={(e) => {
                  if (dragItem?.kind === 'section' && dragItem.sectionId !== sec.id) {
                    e.preventDefault();
                    setDragOverKey(`sec:${sec.id}`);
                  } else if (dragItem?.kind === 'menu') {
                    e.preventDefault();
                    setDragOverKey(`sec:${sec.id}`);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverKey === `sec:${sec.id}`) setDragOverKey(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragItem?.kind === 'section') {
                    reorderSections(dragItem.sectionId, sec.id);
                  } else if (dragItem?.kind === 'menu') {
                    dropMenuIntoSection(dragItem.menuId, sec.id);
                  }
                  clearDrag();
                }}
                className={`rounded-lg border transition-all ${
                  isSecDropTarget
                    ? 'border-blue-600 ring-2 ring-blue-500/25 bg-blue-50/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {/* En-tête de la section (Renommable + Drag & Drop + Ajouter menu) */}
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 rounded-t-lg">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className="text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing shrink-0"
                      title="Glisser-déposer pour déplacer cette section"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    <div className="inline-flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveSectionByDelta(secIdx, -1)}
                        disabled={secIdx === 0}
                        className="p-1 border border-slate-300 bg-white rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        title="Monter la section"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSectionByDelta(secIdx, 1)}
                        disabled={secIdx === sections.length - 1}
                        className="p-1 border border-slate-300 bg-white rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        title="Descendre la section"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={sec.label}
                      onChange={(e) => renameSection(sec.id, e.target.value)}
                      style={sec.textColor ? { color: sec.textColor } : undefined}
                      className="px-2.5 py-1 border border-slate-300 rounded bg-white font-bold text-slate-900 text-xs w-56 max-w-full"
                      title="Renommer cette section de menu"
                    />
                    <div
                      className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded px-1.5 py-0.5 shrink-0"
                      title="Couleur du texte de cette section dans le menu gauche"
                    >
                      <span className="text-[10px] text-slate-500">Texte</span>
                      <input
                        type="color"
                        value={sec.textColor || '#94A3B8'}
                        onChange={(e) => updateSectionColor(sec.id, e.target.value)}
                        className="w-5 h-5 border-0 p-0 bg-transparent cursor-pointer"
                      />
                      {sec.textColor && (
                        <button
                          type="button"
                          onClick={() => updateSectionColor(sec.id, '')}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          title="Réinitialiser la couleur du titre de section"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                      {menusInSection.length} menu{menusInSection.length > 1 ? 's' : ''}
                      {sec.isCustom ? ' · Personnalisée' : ' · Section système'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => addCustomMenu(sec.id)}
                      className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Ajouter un menu ici</span>
                    </button>
                    {sec.isCustom && (
                      <button
                        type="button"
                        onClick={() => requestDeleteSection(sec, menusInSection.length)}
                        className="p-1.5 text-red-600 hover:bg-red-50 border border-red-200 rounded cursor-pointer"
                        title="Supprimer cette section personnalisée"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Menus appartenant à cette section */}
                <div className="divide-y divide-slate-100">
                  {menusInSection.length === 0 ? (
                    <div className="px-4 py-4 text-center text-[11px] text-slate-400">
                      Aucun menu dans cette section — glissez un menu ici ou cliquez sur « Ajouter un menu ici ».
                    </div>
                  ) : (
                    menusInSection.map((m, idxInSec) => {
                      const isMenuDropTarget = dragOverKey === `menu:${m.id}`;
                      const isExpanded = expandedMenuId === m.id;
                      const sortedTabs = [...(m.customTabs || [])].sort((a, b) => a.order - b.order);
                      const activeTabId = selectedTabByMenu[m.id] || sortedTabs[0]?.id || '';
                      const activeTab = sortedTabs.find((t) => t.id === activeTabId) || sortedTabs[0] || null;
                      const sortedSubs = activeTab
                        ? [...(activeTab.subTabs || [])].sort((a, b) => a.order - b.order)
                        : [];
                      const activeSubId = activeTab ? selectedSubTabByTab[activeTab.id] || sortedSubs[0]?.id || '' : '';
                      const activeSub = sortedSubs.find((s) => s.id === activeSubId) || sortedSubs[0] || null;

                      return (
                        <div
                          key={m.id}
                          data-drag-child="true"
                          draggable
                          onDragStart={(e) => {
                            if ((e.target as HTMLElement).closest('[data-drag-tab="true"]')) return;
                            e.stopPropagation();
                            setDragItem({ kind: 'menu', menuId: m.id });
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={clearDrag}
                          onDragOver={(e) => {
                            if (dragItem?.kind === 'menu' && dragItem.menuId !== m.id) {
                              e.preventDefault();
                              e.stopPropagation();
                              setDragOverKey(`menu:${m.id}`);
                            }
                          }}
                          onDrop={(e) => {
                            if (dragItem?.kind === 'menu') {
                              e.preventDefault();
                              e.stopPropagation();
                              dropMenuOntoMenu(dragItem.menuId, m.id);
                              clearDrag();
                            }
                          }}
                          className={`transition-colors ${
                            isMenuDropTarget
                              ? 'bg-blue-50 ring-1 ring-inset ring-blue-500'
                              : !m.visible
                                ? 'bg-slate-50/80 opacity-70'
                                : 'bg-white'
                          }`}
                        >
                          {/* Ligne principale du menu */}
                          <div className="px-3.5 py-2.5 flex flex-wrap items-center gap-2.5">
                            <span
                              className="text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing shrink-0"
                              title="Glisser-déposer ce menu pour le réordonner ou le changer de section"
                            >
                              <GripVertical className="w-4 h-4" />
                            </span>

                            <div className="inline-flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => moveMenuInSection(m.id, sec.id, -1)}
                                disabled={idxInSec === 0}
                                className="p-1 border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Monter"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveMenuInSection(m.id, sec.id, 1)}
                                disabled={idxInSec === menusInSection.length - 1}
                                className="p-1 border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                                title="Descendre"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>

                            <input
                              value={m.label}
                              onChange={(e) => updateMenuField(m.id, { label: e.target.value })}
                              style={{
                                color: m.textColor || undefined,
                                backgroundColor: m.bgColor || undefined,
                              }}
                              className="px-2.5 py-1 border border-slate-300 rounded font-semibold text-slate-900 w-44 bg-white"
                              title="Nom du menu affiché à gauche"
                            />

                            {/* Couleurs individuelles texte / fond de ce menu gauche */}
                            <div
                              className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 shrink-0"
                              title="Personnaliser la couleur du texte et du fond de ce menu dans la barre gauche"
                            >
                              <label className="inline-flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer">
                                <span>Txt</span>
                                <input
                                  type="color"
                                  value={m.textColor || cfg.sidebarText || '#CBD5E1'}
                                  onChange={(e) => updateMenuField(m.id, { textColor: e.target.value })}
                                  className="w-4 h-4 border-0 p-0 bg-transparent cursor-pointer"
                                />
                              </label>
                              <label className="inline-flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer">
                                <span>Fond</span>
                                <input
                                  type="color"
                                  value={m.bgColor || cfg.sidebarBg || '#162032'}
                                  onChange={(e) => updateMenuField(m.id, { bgColor: e.target.value })}
                                  className="w-4 h-4 border-0 p-0 bg-transparent cursor-pointer"
                                />
                              </label>
                              {(m.textColor || m.bgColor) && (
                                <button
                                  type="button"
                                  onClick={() => updateMenuField(m.id, { textColor: '', bgColor: '' })}
                                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                                  title="Réinitialiser les couleurs de ce menu"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            <select
                              value={m.sectionId || sec.id}
                              onChange={(e) => changeMenuSection(m.id, e.target.value)}
                              className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px] text-slate-700"
                              title="Changer la section de ce menu"
                            >
                              {sections.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              disabled={m.id === 'settings'}
                              onClick={() => updateMenuField(m.id, { visible: !m.visible })}
                              className={`p-1.5 rounded cursor-pointer ${
                                m.visible ? 'text-emerald-600 bg-emerald-50' : 'text-slate-400 bg-slate-100'
                              } disabled:opacity-40`}
                              title={
                                m.id === 'settings'
                                  ? 'Paramétrage reste toujours visible'
                                  : m.visible
                                    ? 'Masquer ce menu'
                                    : 'Afficher ce menu'
                              }
                            >
                              {m.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => setExpandedMenuId(isExpanded ? null : m.id)}
                              className={`px-2.5 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                isExpanded
                                  ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              <Layers className="w-3 h-3" />
                              <span>
                                {(() => {
                                  const totalSubs = sortedTabs.reduce((acc, t) => acc + (t.subTabs?.length || 0), 0);
                                  return totalSubs > 0
                                    ? `Onglets (${sortedTabs.length}) · Sous-onglets (${totalSubs})`
                                    : `Onglets & sous-onglets (${sortedTabs.length})`;
                                })()}
                              </span>
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>

                            {/* Restriction par rôle */}
                            <div className="flex flex-wrap gap-1 ml-auto">
                              {ROLE_OPTIONS.map((r) => {
                                const checked = (m.allowedRoles || []).includes(r.key);
                                return (
                                  <button
                                    key={r.key}
                                    type="button"
                                    onClick={() => toggleRole(m.id, r.key)}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition cursor-pointer ${
                                      checked
                                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                                    }`}
                                  >
                                    {r.label}
                                  </button>
                                );
                              })}
                            </div>

                            {m.isCustom && (
                              <button
                                type="button"
                                onClick={() => requestDeleteMenu(m)}
                                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                title="Supprimer ce menu personnalisé"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* PANNEAU DÉPLIABLE : GESTION DES ONGLETS & SOUS-ONGLETS EXISTANTS + PERSONNALISÉS (DRAG & DROP GAUCHE ↔ DROITE) */}
                          {isExpanded && (
                            <div
                              data-drag-tab="true"
                              className="mx-3.5 mb-3.5 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="text-xs font-bold text-slate-900">
                                    Onglets &amp; sous-onglets de « {m.label} » (existants + personnalisés — glissez gauche ↔ droite)
                                  </div>
                                  <p className="text-[11px] text-slate-500">
                                    Renommez, masquez ou réordonnez de gauche à droite les onglets et sous-onglets déjà existants, et ajoutez vos propres onglets ou sous-onglets.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => addTabToMenu(m.id)}
                                  className="px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Nouvel onglet</span>
                                </button>
                              </div>

                              {sortedTabs.length === 0 ? (
                                <div className="p-4 text-center text-[11px] text-slate-500 bg-white border border-dashed border-slate-300 rounded-md">
                                  Cet écran ne possède pas encore d’onglets. Cliquez sur « Nouvel onglet » pour en créer un.
                                </div>
                              ) : (
                                <>
                                  {/* Barre horizontale Drag & Drop des onglets (gauche ↔ droite) */}
                                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                                    {sortedTabs.map((t, tIdx) => {
                                      const isSelected = activeTab?.id === t.id;
                                      const isDrop = dragOverKey === `tab:${m.id}:${t.id}`;
                                      const isHidden = t.visible === false;
                                      return (
                                        <div
                                          key={t.id}
                                          draggable
                                          onDragStart={(e) => {
                                            e.stopPropagation();
                                            setDragItem({ kind: 'tab', menuId: m.id, tabId: t.id });
                                            e.dataTransfer.effectAllowed = 'move';
                                          }}
                                          onDragEnd={clearDrag}
                                          onDragOver={(e) => {
                                            if (
                                              dragItem?.kind === 'tab' &&
                                              dragItem.menuId === m.id &&
                                              dragItem.tabId !== t.id
                                            ) {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setDragOverKey(`tab:${m.id}:${t.id}`);
                                            }
                                          }}
                                          onDrop={(e) => {
                                            if (dragItem?.kind === 'tab' && dragItem.menuId === m.id) {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              reorderTabsHorizontal(m.id, dragItem.tabId, t.id);
                                              clearDrag();
                                            }
                                          }}
                                          onClick={() => setSelectedTabByMenu((prev) => ({ ...prev, [m.id]: t.id }))}
                                          style={
                                            t.bgColor || t.textColor
                                              ? {
                                                  backgroundColor: t.bgColor || undefined,
                                                  color: t.textColor || undefined,
                                                }
                                              : undefined
                                          }
                                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer whitespace-nowrap shrink-0 transition ${
                                            isDrop
                                              ? 'border-blue-600 ring-2 ring-blue-500/40 bg-blue-50 font-bold'
                                              : isSelected
                                                ? t.bgColor || t.textColor
                                                  ? 'border-2 border-blue-700 ring-2 ring-blue-500/30 shadow-sm font-bold'
                                                  : 'bg-[#1D4ED8] border-[#1D4ED8] text-white shadow-sm ring-2 ring-blue-500/30 font-bold'
                                                : isHidden
                                                  ? 'bg-slate-100 border-slate-200 text-slate-400 line-through font-medium'
                                                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400 font-semibold'
                                          }`}
                                          title="Glisser-déposer à gauche ou à droite pour changer l’ordre"
                                        >
                                          <GripVertical
                                            className={`w-3.5 h-3.5 cursor-grab active:cursor-grabbing ${
                                              isSelected && !t.bgColor && !t.textColor ? 'text-blue-200' : 'text-slate-400'
                                            }`}
                                          />
                                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                                          <span>{t.label}</span>
                                          {(t.subTabs || []).length > 0 && (
                                            <span
                                              className={`text-[10px] font-mono ${
                                                isSelected && !t.bgColor && !t.textColor ? 'text-blue-100' : 'text-slate-400'
                                              }`}
                                            >
                                              ({(t.subTabs || []).length})
                                            </span>
                                          )}
                                          <span className="inline-flex items-center gap-0.5 ml-1">
                                            <button
                                              type="button"
                                              disabled={tIdx === 0}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                moveTabByDelta(m.id, t.id, -1);
                                              }}
                                              className="p-0.5 hover:bg-black/10 rounded disabled:opacity-25 cursor-pointer"
                                              title="Déplacer à gauche"
                                            >
                                              <ChevronLeft className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={tIdx === sortedTabs.length - 1}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                moveTabByDelta(m.id, t.id, 1);
                                              }}
                                              className="p-0.5 hover:bg-black/10 rounded disabled:opacity-25 cursor-pointer"
                                              title="Déplacer à droite"
                                            >
                                              <ChevronRight className="w-3 h-3" />
                                            </button>
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {/* Éditeur détaillé de l'onglet sélectionné + ses sous-onglets */}
                                  {activeTab && (
                                    <div className="bg-white border-2 border-blue-200 rounded-md p-3.5 space-y-4">
                                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                        <div className="flex items-center gap-2">
                                          <span className="w-2 h-2 rounded-full bg-[#1D4ED8]" />
                                          <span className="font-bold text-slate-900 text-xs">
                                            Onglet sélectionné : « {activeTab.label} »
                                          </span>
                                          <span className="text-[10px] font-medium text-slate-500">
                                            {activeTab.isNative ? '· Onglet existant (système)' : '· Onglet personnalisé'}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          {(() => {
                                            const lockVisible =
                                              m.id === 'settings' && activeTab.id === 'back_office_admin';
                                            const isVis = activeTab.visible !== false;
                                            return (
                                              <button
                                                type="button"
                                                disabled={lockVisible}
                                                onClick={() => updateTab(m.id, activeTab.id, { visible: !isVis })}
                                                className={`px-2 py-1 text-[11px] font-semibold border rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                                                  isVis
                                                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                                    : 'text-slate-500 bg-slate-100 border-slate-300'
                                                }`}
                                                title={
                                                  lockVisible
                                                    ? 'Cet onglet reste toujours visible pour accéder aux réglages Admin'
                                                    : isVis
                                                      ? 'Masquer cet onglet'
                                                      : 'Réafficher cet onglet'
                                                }
                                              >
                                                {isVis ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                                <span>{isVis ? 'Visible' : 'Masqué'}</span>
                                              </button>
                                            );
                                          })()}
                                          {!activeTab.isNative && (
                                            <button
                                              type="button"
                                              onClick={() => requestDeleteTab(m.id, activeTab)}
                                              className="px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 border border-red-200 rounded inline-flex items-center gap-1 cursor-pointer"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                              <span>Supprimer</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                        <div>
                                          <label className="block font-semibold text-slate-700 mb-1">
                                            Nom de l’onglet
                                          </label>
                                          <input
                                            type="text"
                                            value={activeTab.label}
                                            onChange={(e) =>
                                              updateTab(m.id, activeTab.id, { label: e.target.value })
                                            }
                                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs"
                                          />
                                        </div>
                                        <div>
                                          <label className="block font-semibold text-slate-700 mb-1">
                                            Couleur du texte de l’onglet
                                          </label>
                                          <div className="flex items-center gap-1.5">
                                            <input
                                              type="color"
                                              value={activeTab.textColor || '#1E293B'}
                                              onChange={(e) =>
                                                updateTab(m.id, activeTab.id, { textColor: e.target.value })
                                              }
                                              className="w-9 h-8 border border-slate-300 rounded cursor-pointer"
                                            />
                                            <input
                                              type="text"
                                              value={activeTab.textColor || ''}
                                              onChange={(e) =>
                                                updateTab(m.id, activeTab.id, { textColor: e.target.value })
                                              }
                                              placeholder="Par défaut"
                                              className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-[11px]"
                                            />
                                            {activeTab.textColor && (
                                              <button
                                                type="button"
                                                onClick={() => updateTab(m.id, activeTab.id, { textColor: '' })}
                                                className="p-1.5 border border-slate-200 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                                                title="Réinitialiser la couleur du texte"
                                              >
                                                <X className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        <div>
                                          <label className="block font-semibold text-slate-700 mb-1">
                                            Couleur de fond de l’onglet
                                          </label>
                                          <div className="flex items-center gap-1.5">
                                            <input
                                              type="color"
                                              value={activeTab.bgColor || '#FFFFFF'}
                                              onChange={(e) =>
                                                updateTab(m.id, activeTab.id, { bgColor: e.target.value })
                                              }
                                              className="w-9 h-8 border border-slate-300 rounded cursor-pointer"
                                            />
                                            <input
                                              type="text"
                                              value={activeTab.bgColor || ''}
                                              onChange={(e) =>
                                                updateTab(m.id, activeTab.id, { bgColor: e.target.value })
                                              }
                                              placeholder="Par défaut"
                                              className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-[11px]"
                                            />
                                            {activeTab.bgColor && (
                                              <button
                                                type="button"
                                                onClick={() => updateTab(m.id, activeTab.id, { bgColor: '' })}
                                                className="p-1.5 border border-slate-200 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                                                title="Réinitialiser la couleur de fond"
                                              >
                                                <X className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        {!activeTab.isNative && (
                                          <>
                                            <div className="md:col-span-3">
                                              <label className="block font-semibold text-slate-700 mb-1">
                                                Module affiché dans cet onglet (optionnel)
                                              </label>
                                              <select
                                                value={activeTab.moduleCode || ''}
                                                onChange={(e) =>
                                                  updateTab(m.id, activeTab.id, { moduleCode: e.target.value })
                                                }
                                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs"
                                              >
                                                <option value="">Espace libre / Notes (aucun module imposé)</option>
                                                {availableModules.map((mod) => (
                                                  <option key={mod.code} value={mod.code}>
                                                    {mod.name} {!mod.isEnabled ? '(en pause)' : ''}
                                                  </option>
                                                ))}
                                              </select>
                                            </div>
                                            {!activeTab.moduleCode && (
                                              <div className="md:col-span-3">
                                                <label className="block font-semibold text-slate-700 mb-1">
                                                  Contenu / Notes internes de cet onglet (optionnel)
                                                </label>
                                                <textarea
                                                  rows={2}
                                                  value={activeTab.content || ''}
                                                  onChange={(e) =>
                                                    updateTab(m.id, activeTab.id, { content: e.target.value })
                                                  }
                                                  placeholder="Procédures internes, consignes équipe, liens utiles…"
                                                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs"
                                                />
                                              </div>
                                            )}
                                          </>
                                        )}
                                      </div>

                                      {/* SOUS-ONGLETS DE CET ONGLET (Existants + Personnalisés — Drag & Drop horizontal gauche ↔ droite) */}
                                      <div className="pt-3 border-t border-slate-200 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="text-[11px] font-bold text-slate-700">
                                            Sous-onglets de « {activeTab.label} » ({sortedSubs.length}) — glissez gauche ↔ droite
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => addSubTab(m.id, activeTab.id)}
                                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                          >
                                            <Plus className="w-3 h-3" />
                                            <span>Nouveau sous-onglet</span>
                                          </button>
                                        </div>

                                        {sortedSubs.length === 0 ? (
                                          <div className="p-3 text-center text-[11px] text-slate-400 bg-slate-50 border border-dashed border-slate-200 rounded-md">
                                            Aucun sous-onglet dans « {activeTab.label} ». Cliquez sur « Nouveau sous-onglet » pour en ajouter un.
                                          </div>
                                        ) : (
                                          <>
                                            <div className="flex items-center gap-2 overflow-x-auto pb-1">
                                              {sortedSubs.map((sub, sIdx) => {
                                                const isSelSub = activeSub?.id === sub.id;
                                                const isSubHidden = sub.visible === false;
                                                const isSubDrop =
                                                  dragOverKey === `subtab:${m.id}:${activeTab.id}:${sub.id}`;
                                                return (
                                                  <div
                                                    key={sub.id}
                                                    draggable
                                                    onDragStart={(e) => {
                                                      e.stopPropagation();
                                                      setDragItem({
                                                        kind: 'subtab',
                                                        menuId: m.id,
                                                        tabId: activeTab.id,
                                                        subTabId: sub.id,
                                                      });
                                                      e.dataTransfer.effectAllowed = 'move';
                                                    }}
                                                    onDragEnd={clearDrag}
                                                    onDragOver={(e) => {
                                                      if (
                                                        dragItem?.kind === 'subtab' &&
                                                        dragItem.menuId === m.id &&
                                                        dragItem.tabId === activeTab.id &&
                                                        dragItem.subTabId !== sub.id
                                                      ) {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        setDragOverKey(`subtab:${m.id}:${activeTab.id}:${sub.id}`);
                                                      }
                                                    }}
                                                    onDrop={(e) => {
                                                      if (
                                                        dragItem?.kind === 'subtab' &&
                                                        dragItem.menuId === m.id &&
                                                        dragItem.tabId === activeTab.id
                                                      ) {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        reorderSubTabsHorizontal(
                                                          m.id,
                                                          activeTab.id,
                                                          dragItem.subTabId,
                                                          sub.id
                                                        );
                                                        clearDrag();
                                                      }
                                                    }}
                                                    onClick={() =>
                                                      setSelectedSubTabByTab((prev) => ({
                                                        ...prev,
                                                        [activeTab.id]: sub.id,
                                                      }))
                                                    }
                                                    style={
                                                      sub.bgColor || sub.textColor
                                                        ? {
                                                            backgroundColor: sub.bgColor || undefined,
                                                            color: sub.textColor || undefined,
                                                          }
                                                        : undefined
                                                    }
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] cursor-pointer whitespace-nowrap shrink-0 transition ${
                                                      isSubDrop
                                                        ? 'border-blue-600 ring-2 ring-blue-500/30 bg-blue-50 font-bold'
                                                        : isSelSub
                                                          ? sub.bgColor || sub.textColor
                                                            ? 'border-2 border-slate-900 ring-2 ring-slate-900/20 shadow-sm font-bold'
                                                            : 'bg-slate-900 border-slate-900 text-white shadow-sm ring-2 ring-slate-900/20 font-bold'
                                                          : isSubHidden
                                                            ? 'bg-slate-100 border-slate-200 text-slate-400 line-through font-medium'
                                                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400 font-semibold'
                                                    }`}
                                                  >
                                                    <GripVertical
                                                      className={`w-3 h-3 cursor-grab active:cursor-grabbing ${
                                                        isSelSub && !sub.bgColor && !sub.textColor ? 'text-slate-300' : 'text-slate-400'
                                                      }`}
                                                    />
                                                    {isSelSub && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                                                    <span>{sub.label}</span>
                                                    <span className="inline-flex items-center gap-0.5 ml-0.5">
                                                      <button
                                                        type="button"
                                                        disabled={sIdx === 0}
                                                        onClick={(e) => {
                                                          e.stopPropagation();
                                                          moveSubTabByDelta(m.id, activeTab.id, sub.id, -1);
                                                        }}
                                                        className="p-0.5 hover:bg-black/10 rounded disabled:opacity-25 cursor-pointer"
                                                        title="Déplacer à gauche"
                                                      >
                                                        <ChevronLeft className="w-3 h-3" />
                                                      </button>
                                                      <button
                                                        type="button"
                                                        disabled={sIdx === sortedSubs.length - 1}
                                                        onClick={(e) => {
                                                          e.stopPropagation();
                                                          moveSubTabByDelta(m.id, activeTab.id, sub.id, 1);
                                                        }}
                                                        className="p-0.5 hover:bg-black/10 rounded disabled:opacity-25 cursor-pointer"
                                                        title="Déplacer à droite"
                                                      >
                                                        <ChevronRight className="w-3 h-3" />
                                                      </button>
                                                    </span>
                                                  </div>
                                                );
                                              })}
                                            </div>

                                            {activeSub && (
                                              <div className="p-3 rounded-md bg-slate-50 border-2 border-slate-300 space-y-2.5">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                  <div className="flex items-center gap-2">
                                                    <span className="w-2 h-2 rounded-full bg-slate-900" />
                                                    <span className="text-[11px] font-bold text-slate-900">
                                                      Sous-onglet sélectionné : « {activeSub.label} »
                                                    </span>
                                                    <span className="text-[10px] text-slate-500">
                                                      {activeSub.isNative ? '· Existant (système)' : '· Personnalisé'}
                                                    </span>
                                                  </div>
                                                  <div className="flex items-center gap-2">
                                                    {(() => {
                                                      const lockSubVisible =
                                                        m.id === 'settings' &&
                                                        activeTab.id === 'back_office_admin' &&
                                                        activeSub.id === 'admin_visual';
                                                      const isSubVis = activeSub.visible !== false;
                                                      return (
                                                        <button
                                                          type="button"
                                                          disabled={lockSubVisible}
                                                          onClick={() =>
                                                            updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                              visible: !isSubVis,
                                                            })
                                                          }
                                                          className={`px-2 py-0.5 text-[11px] font-semibold border rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                                                            isSubVis
                                                              ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                                              : 'text-slate-500 bg-white border-slate-300'
                                                          }`}
                                                          title={
                                                            lockSubVisible
                                                              ? 'Ce sous-onglet reste toujours visible pour gérer vos menus'
                                                              : isSubVis
                                                                ? 'Masquer ce sous-onglet'
                                                                : 'Réafficher ce sous-onglet'
                                                          }
                                                        >
                                                          {isSubVis ? (
                                                            <Eye className="w-3 h-3" />
                                                          ) : (
                                                            <EyeOff className="w-3 h-3" />
                                                          )}
                                                          <span>{isSubVis ? 'Visible' : 'Masqué'}</span>
                                                        </button>
                                                      );
                                                    })()}
                                                    {!activeSub.isNative && (
                                                      <button
                                                        type="button"
                                                        onClick={() => requestDeleteSubTab(m.id, activeTab.id, activeSub)}
                                                        className="text-[11px] text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                                                      >
                                                        <Trash2 className="w-3 h-3" />
                                                        <span>Supprimer</span>
                                                      </button>
                                                    )}
                                                  </div>
                                                </div>
                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                                  <div>
                                                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                                      Nom du sous-onglet
                                                    </label>
                                                    <input
                                                      type="text"
                                                      value={activeSub.label}
                                                      onChange={(e) =>
                                                        updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                          label: e.target.value,
                                                        })
                                                      }
                                                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs"
                                                    />
                                                  </div>
                                                  <div>
                                                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                                      Couleur du texte
                                                    </label>
                                                    <div className="flex items-center gap-1.5">
                                                      <input
                                                        type="color"
                                                        value={activeSub.textColor || '#1E293B'}
                                                        onChange={(e) =>
                                                          updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                            textColor: e.target.value,
                                                          })
                                                        }
                                                        className="w-8 h-7 border border-slate-300 rounded cursor-pointer"
                                                      />
                                                      <input
                                                        type="text"
                                                        value={activeSub.textColor || ''}
                                                        onChange={(e) =>
                                                          updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                            textColor: e.target.value,
                                                          })
                                                        }
                                                        placeholder="Défaut"
                                                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono text-[11px]"
                                                      />
                                                      {activeSub.textColor && (
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                              textColor: '',
                                                            })
                                                          }
                                                          className="p-1 border border-slate-200 rounded hover:bg-white text-slate-500 cursor-pointer"
                                                        >
                                                          <X className="w-3 h-3" />
                                                        </button>
                                                      )}
                                                    </div>
                                                  </div>
                                                  <div>
                                                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                                      Couleur de fond
                                                    </label>
                                                    <div className="flex items-center gap-1.5">
                                                      <input
                                                        type="color"
                                                        value={activeSub.bgColor || '#FFFFFF'}
                                                        onChange={(e) =>
                                                          updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                            bgColor: e.target.value,
                                                          })
                                                        }
                                                        className="w-8 h-7 border border-slate-300 rounded cursor-pointer"
                                                      />
                                                      <input
                                                        type="text"
                                                        value={activeSub.bgColor || ''}
                                                        onChange={(e) =>
                                                          updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                            bgColor: e.target.value,
                                                          })
                                                        }
                                                        placeholder="Défaut"
                                                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono text-[11px]"
                                                      />
                                                      {activeSub.bgColor && (
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                              bgColor: '',
                                                            })
                                                          }
                                                          className="p-1 border border-slate-200 rounded hover:bg-white text-slate-500 cursor-pointer"
                                                        >
                                                          <X className="w-3 h-3" />
                                                        </button>
                                                      )}
                                                    </div>
                                                  </div>
                                                  {!activeSub.isNative && (
                                                    <>
                                                      <div className="md:col-span-3">
                                                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                                          Module lié (optionnel)
                                                        </label>
                                                        <select
                                                          value={activeSub.moduleCode || ''}
                                                          onChange={(e) =>
                                                            updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                              moduleCode: e.target.value,
                                                            })
                                                          }
                                                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs"
                                                        >
                                                          <option value="">Espace libre / Notes</option>
                                                          {availableModules.map((mod) => (
                                                            <option key={mod.code} value={mod.code}>
                                                              {mod.name} {!mod.isEnabled ? '(en pause)' : ''}
                                                            </option>
                                                          ))}
                                                        </select>
                                                      </div>
                                                      {!activeSub.moduleCode && (
                                                        <div className="md:col-span-3">
                                                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                                            Notes / Contenu libre
                                                          </label>
                                                          <textarea
                                                            rows={2}
                                                            value={activeSub.content || ''}
                                                            onChange={(e) =>
                                                              updateSubTab(m.id, activeTab.id, activeSub.id, {
                                                                content: e.target.value,
                                                              })
                                                            }
                                                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white text-xs"
                                                          />
                                                        </div>
                                                      )}
                                                    </>
                                                  )}
                                                </div>
                                              </div>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Raccourcis rapides Admin (En haut, à gauche ou à droite de la recherche globale) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold text-slate-800 text-xs">
              Raccourcis rapides Administration (Pages, Calculatrice, Fonctions CRON & Pages externes intégrées)
            </div>
            <p className="text-[11px] text-slate-500">
              Choisissez la position de chaque bouton (en haut, à gauche ou à droite de la recherche globale) — optimisé PC et téléphone portable.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setCfg({
                ...cfg,
                topLinks: [
                  ...(cfg.topLinks || []),
                  {
                    id: `sc_${Date.now()}`,
                    label: 'Nouveau raccourci',
                    kind: 'admin_page',
                    position: 'right',
                    targetSection: 'orders',
                    adminUrl: 'orders',
                    color: '#1D4ED8',
                    visible: true,
                  },
                ],
              })
            }
            className="px-2.5 py-1.5 bg-slate-900 text-white font-semibold rounded flex items-center gap-1 cursor-pointer text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Ajouter un raccourci
          </button>
        </div>
        {(cfg.topLinks || []).length > 0 && (
          <div className="space-y-2">
            {(cfg.topLinks || []).map((lnk) => {
              const kind = lnk.kind || 'admin_page';
              return (
                <div key={lnk.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="color"
                      value={lnk.color || '#1D4ED8'}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          topLinks: (cfg.topLinks || []).map((x) =>
                            x.id === lnk.id ? { ...x, color: e.target.value } : x
                          ),
                        })
                      }
                      className="w-6 h-6 rounded border cursor-pointer"
                      title="Couleur du bouton"
                    />
                    <input
                      value={lnk.label}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          topLinks: (cfg.topLinks || []).map((x) =>
                            x.id === lnk.id ? { ...x, label: e.target.value } : x
                          ),
                        })
                      }
                      className="px-2 py-1 border rounded bg-white text-xs font-semibold w-40"
                      placeholder="Nom du raccourci"
                    />
                    <select
                      value={kind}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          topLinks: (cfg.topLinks || []).map((x) =>
                            x.id === lnk.id ? { ...x, kind: e.target.value as any } : x
                          ),
                        })
                      }
                      className="px-2 py-1 border rounded bg-white text-xs"
                    >
                      <option value="admin_page">Page admin</option>
                      <option value="calculator">Calculatrice</option>
                      <option value="software_action">Fonction logiciel (CRON…)</option>
                      <option value="external_embed">Page externe intégrée</option>
                    </select>
                    <select
                      value={lnk.position || 'right'}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          topLinks: (cfg.topLinks || []).map((x) =>
                            x.id === lnk.id ? { ...x, position: e.target.value as any } : x
                          ),
                        })
                      }
                      className="px-2 py-1 border rounded bg-white text-xs"
                    >
                      <option value="top">Position : En haut</option>
                      <option value="left">Position : À gauche</option>
                      <option value="right">Position : À droite</option>
                    </select>
                    <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lnk.visible !== false}
                        onChange={(e) =>
                          setCfg({
                            ...cfg,
                            topLinks: (cfg.topLinks || []).map((x) =>
                              x.id === lnk.id ? { ...x, visible: e.target.checked } : x
                            ),
                          })
                        }
                      />
                      Actif
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setCfg({ ...cfg, topLinks: (cfg.topLinks || []).filter((x) => x.id !== lnk.id) })
                      }
                      className="ml-auto p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {kind === 'admin_page' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={lnk.targetSection || lnk.adminUrl || 'orders'}
                        onChange={(e) =>
                          setCfg({
                            ...cfg,
                            topLinks: (cfg.topLinks || []).map((x) =>
                              x.id === lnk.id
                                ? { ...x, targetSection: e.target.value, adminUrl: e.target.value }
                                : x
                            ),
                          })
                        }
                        className="px-2 py-1 border rounded bg-white text-xs"
                      >
                        {menuItems.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} ({m.group})
                          </option>
                        ))}
                        <option value="settings:cron">Paramétrage › Tâches CRON</option>
                        <option value="settings:storefront_menus_filters">
                          Paramétrage › Menus, Filtres SEO & Comparateur
                        </option>
                        <option value="settings:rgpd_cookies">Paramétrage › RGPD & Bandeau Cookies</option>
                        <option value="sales_tools:abandoned_carts">Outils de ventes › Paniers abandonnés</option>
                      </select>
                      <input
                        value={lnk.adminUrl || lnk.targetSection || ''}
                        onChange={(e) =>
                          setCfg({
                            ...cfg,
                            topLinks: (cfg.topLinks || []).map((x) =>
                              x.id === lnk.id
                                ? { ...x, adminUrl: e.target.value, targetSection: e.target.value }
                                : x
                            ),
                          })
                        }
                        placeholder="Lien direct page admin (ex: settings:cron ou orders)"
                        className="flex-1 min-w-[180px] px-2 py-1 border rounded bg-white text-[11px] font-mono"
                      />
                    </div>
                  )}

                  {kind === 'software_action' && (
                    <select
                      value={lnk.actionKey || 'run_cron_all'}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          topLinks: (cfg.topLinks || []).map((x) =>
                            x.id === lnk.id ? { ...x, actionKey: e.target.value as any } : x
                          ),
                        })
                      }
                      className="w-full sm:w-auto px-2 py-1 border rounded bg-white text-xs"
                    >
                      <option value="run_cron_all">Exécuter toutes les tâches CRON maintenant</option>
                      <option value="open_cron_settings">Ouvrir Planification & Tâches CRON</option>
                      <option value="backup_now">Ouvrir Sauvegarde & Export 1-clic</option>
                      <option value="open_abandoned_carts">Paniers abandonnés (relances)</option>
                      <option value="open_sav">Centre SAV & Retours RMA</option>
                      <option value="open_seo">SEO Pro & Sitemap</option>
                      <option value="open_accounting">Comptabilité EBP / Factur-X / FEC</option>
                      <option value="open_storefront">Ouvrir la Boutique Vitrine</option>
                      <option value="refresh_data">Actualiser toutes les données</option>
                    </select>
                  )}

                  {kind === 'external_embed' && (
                    <input
                      type="url"
                      value={lnk.externalUrl || ''}
                      onChange={(e) =>
                        setCfg({
                          ...cfg,
                          topLinks: (cfg.topLinks || []).map((x) =>
                            x.id === lnk.id ? { ...x, externalUrl: e.target.value } : x
                          ),
                        })
                      }
                      placeholder="https://site-externe.com (affiché dans le logiciel)"
                      className="w-full px-2 py-1 border rounded bg-white text-[11px] font-mono"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* Modale de confirmation sécurisée avant suppression d'une section, d'un menu, d'un onglet ou d'un sous-onglet */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900">
                  Confirmer la suppression{' '}
                  {pendingDelete.kind === 'section'
                    ? 'de la section'
                    : pendingDelete.kind === 'menu'
                      ? 'du menu'
                      : pendingDelete.kind === 'tab'
                        ? 'de l’onglet'
                        : 'du sous-onglet'}
                </h4>
                <p className="text-xs text-slate-700">
                  Êtes-vous sûr de vouloir supprimer <strong>« {pendingDelete.label} »</strong> ?
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">{pendingDelete.detail}</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmPendingDelete}
                className="px-4 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Oui, supprimer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminStickyActionBar
        title="Personnalisation Visuelle & Menus Admin"
        subtitle="Navigation, couleurs, rubriques et liens rapides du back-office"
        badge={
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            Apparence Admin
          </span>
        }
        groups={[
          {
            key: 'reset',
            label: 'Réinitialiser',
            content: (
              <button
                type="button"
                onClick={() =>
                  setCfg({
                    ...DEFAULT_ADMIN_UI_CONFIG,
                    menuSections: resolveAdminMenuSections(null),
                    menuItems: resolveAdminMenuItems(null),
                    topLinks: [],
                  })
                }
                className="px-3 py-1.5 border border-slate-300 bg-white rounded-md text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Réinitialiser</span>
              </button>
            ),
          },
          ...(canWrite
            ? [
                {
                  key: 'save',
                  label: 'Enregistrer et appliquer',
                  content: (
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={saving}
                      className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-xs"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>{saving ? 'Enregistrement…' : 'Enregistrer et appliquer'}</span>
                    </button>
                  ),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
