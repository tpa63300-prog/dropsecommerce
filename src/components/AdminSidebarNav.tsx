import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export interface SidebarLevel3Node {
  id: string;
  label: string;
  kind: 'native_sub' | 'custom_sub' | 'pinned_sub_module' | 'self';
  moduleCode?: string;
  textColor?: string;
  bgColor?: string;
}

export interface SidebarLevel2Node {
  id: string;
  label: string;
  kind: 'native' | 'custom' | 'pinned_module' | 'main';
  moduleCode?: string;
  textColor?: string;
  bgColor?: string;
  children: SidebarLevel3Node[];
}

export interface SidebarNavGroup {
  id: string;
  label: string;
  textColor?: string;
  items: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    count?: number;
    textColor?: string;
    bgColor?: string;
  }>;
}

interface AdminSidebarNavProps {
  navGroups: SidebarNavGroup[];
  childrenByMenuId: Record<string, SidebarLevel2Node[]>;
  activeSection: string;
  isSidebarSubmenusMode: boolean;
  compactMode: boolean;
  sidebarActiveBg: string;
  activeTabId: string | null;
  activeSubTabId: string | null;
  settingsInitialTab?: string;
  settingsExtraTabId: string | null;
  activeAttachedModuleCode: string | null;
  activeNativeCustomTabId: string | null;
  activeNativeCustomSubTabId: string | null;
  forceExpandMenuId?: string | null;
  onNavigateTopLevel: (menuId: string, label: string) => void;
  onNavigateLeaf: (menuId: string, l2: SidebarLevel2Node, l3?: SidebarLevel3Node) => void;
}

export const AdminSidebarNav: React.FC<AdminSidebarNavProps> = React.memo(
  ({
    navGroups,
    childrenByMenuId,
    activeSection,
    isSidebarSubmenusMode,
    compactMode,
    sidebarActiveBg,
    activeTabId,
    activeSubTabId,
    settingsInitialTab,
    settingsExtraTabId,
    activeAttachedModuleCode,
    activeNativeCustomTabId,
    activeNativeCustomSubTabId,
    forceExpandMenuId,
    onNavigateTopLevel,
    onNavigateLeaf,
  }) => {
    // Accordéon strict 100 % isolé : un seul menu (et un seul sous-menu) reste ouvert à la fois.
    const [openMenuId, setOpenMenuId] = useState<string | null>(() =>
      (childrenByMenuId[activeSection] || []).length > 0 ? activeSection : null
    );
    const [openSubMenuKey, setOpenSubMenuKey] = useState<string | null>(null);

    useEffect(() => {
      if (forceExpandMenuId) {
        setOpenMenuId(forceExpandMenuId);
      }
    }, [forceExpandMenuId]);

    useEffect(() => {
      const hasKids = (childrenByMenuId[activeSection] || []).length > 0;
      setOpenMenuId(hasKids ? activeSection : null);
      setOpenSubMenuKey(null);
    }, [activeSection]);

    const isLevel2Active = (menuId: string, l2: SidebarLevel2Node): boolean => {
      if (activeSection !== menuId) return false;
      if (menuId === 'settings') {
        if (l2.children.length > 0) {
          return l2.children.some(
            (c) =>
              (c.kind === 'native_sub' && !settingsExtraTabId && settingsInitialTab === c.id) ||
              settingsExtraTabId === c.id ||
              activeSubTabId === c.id
          );
        }
        return (
          (l2.kind === 'native' && !settingsExtraTabId && (settingsInitialTab || 'company') === l2.id) ||
          settingsExtraTabId === l2.id
        );
      }
      if (activeTabId) {
        return activeTabId === l2.id;
      }
      if (l2.kind === 'pinned_module' && l2.moduleCode) {
        return activeAttachedModuleCode === l2.moduleCode;
      }
      if (l2.kind === 'custom') {
        return activeNativeCustomTabId === l2.id;
      }
      if (l2.kind === 'main') {
        return !activeAttachedModuleCode && !activeNativeCustomTabId;
      }
      return false;
    };

    const isLevel3Active = (
      menuId: string,
      l2: SidebarLevel2Node,
      l3: SidebarLevel3Node
    ): boolean => {
      if (activeSection !== menuId) return false;
      if (menuId === 'settings') {
        if (l3.kind === 'native_sub') {
          return !settingsExtraTabId && settingsInitialTab === l3.id;
        }
        return settingsExtraTabId === l3.id;
      }
      if (activeTabId === l2.id) {
        if (l3.kind === 'self') return !activeSubTabId;
        return activeSubTabId === l3.id;
      }
      if (l2.kind === 'custom' && activeNativeCustomTabId === l2.id) {
        if (l3.kind === 'self') return !activeNativeCustomSubTabId;
        return activeNativeCustomSubTabId === l3.id;
      }
      return false;
    };

    return (
      <nav
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-2 ${
          compactMode ? 'py-2 space-y-2.5' : 'py-3 space-y-4'
        }`}
      >
        {navGroups.map((group) => (
          <div key={group.id}>
            <div
              style={group.textColor ? { color: group.textColor } : undefined}
              className={`px-2.5 mb-1 text-[10.5px] font-semibold tracking-wide ${
                group.textColor ? '' : 'opacity-65'
              }`}
            >
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = activeSection === item.id;
                const level2Children = isSidebarSubmenusMode ? childrenByMenuId[item.id] || [] : [];
                const hasChildren = isSidebarSubmenusMode && level2Children.length > 0;
                const isExpanded = hasChildren && openMenuId === item.id;

                const itemStyle: React.CSSProperties = active
                  ? {
                      backgroundColor: item.bgColor || sidebarActiveBg || '#1D4ED8',
                      color: item.textColor || '#FFFFFF',
                    }
                  : {
                      backgroundColor: item.bgColor || undefined,
                      color: item.textColor || undefined,
                    };

                return (
                  <div key={item.id} className="space-y-0.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (hasChildren) {
                          setOpenMenuId((prev) => (prev === item.id ? null : item.id));
                          setOpenSubMenuKey(null);
                        } else {
                          setOpenMenuId(null);
                          setOpenSubMenuKey(null);
                          onNavigateTopLevel(item.id, item.label);
                        }
                      }}
                      style={itemStyle}
                      aria-expanded={hasChildren ? isExpanded : undefined}
                      className={`w-full flex items-center justify-between gap-1.5 px-2.5 min-h-[38px] lg:min-h-0 ${
                        compactMode ? 'py-1.5' : 'py-2'
                      } rounded-md text-xs transition-colors cursor-pointer text-left ${
                        active
                          ? 'font-bold text-white ring-1 ring-white/30 shadow-xs'
                          : 'font-medium hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        {item.count !== undefined && item.count > 0 && (
                          <span
                            title={`${item.count} notification(s)`}
                            className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white font-bold text-[10px] tabular-nums inline-flex items-center justify-center shadow-xs shrink-0"
                          >
                            {item.count > 99 ? '99+' : item.count}
                          </span>
                        )}
                        {hasChildren && (
                          <span className="opacity-75">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </span>
                        )}
                      </span>
                    </button>

                    {/* Niveau 2 : Sous-menus avec retour à la ligne automatique pour garder une sidebar compacte */}
                    {hasChildren && isExpanded && (
                      <div className="ml-2 pl-2 border-l border-white/15 space-y-0.5 py-0.5 min-w-0">
                        {level2Children.map((l2) => {
                          const l2HasChildren = l2.children.length > 0;
                          const l2Active = isLevel2Active(item.id, l2);
                          const l2Key = `${item.id}::${l2.id}`;
                          const l2Expanded =
                            l2HasChildren &&
                            (openSubMenuKey !== null ? openSubMenuKey === l2Key : l2Active);

                          return (
                            <div key={l2.id} className="space-y-0.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (l2HasChildren) {
                                    setOpenSubMenuKey((prev) =>
                                      (prev !== null ? prev === l2Key : l2Active) ? '__none__' : l2Key
                                    );
                                  } else {
                                    setOpenMenuId(item.id);
                                    setOpenSubMenuKey(null);
                                    onNavigateLeaf(item.id, l2);
                                  }
                                }}
                                aria-expanded={l2HasChildren ? l2Expanded : undefined}
                                className={`w-full flex items-start justify-between gap-1.5 px-2 min-h-[34px] lg:min-h-0 py-1.5 rounded-md text-[11px] leading-tight transition-colors cursor-pointer text-left ${
                                  l2Active && !l2HasChildren
                                    ? 'bg-white/20 text-white font-bold ring-1 ring-white/25'
                                    : l2Active
                                      ? 'bg-white/10 text-white font-semibold'
                                      : 'text-white/80 hover:bg-white/10 hover:text-white font-medium'
                                }`}
                              >
                                <span className="flex items-start gap-1.5 min-w-0 flex-1">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1 ${
                                      l2Active ? 'bg-sky-300' : 'bg-white/35'
                                    }`}
                                  />
                                  <span className="whitespace-normal break-words">{l2.label}</span>
                                </span>
                                {l2HasChildren && (
                                  <span className="opacity-75 shrink-0 mt-0.5">
                                    {l2Expanded ? (
                                      <ChevronDown className="w-3 h-3" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3" />
                                    )}
                                  </span>
                                )}
                              </button>

                              {/* Niveau 3 : Sous-sous-menus avec retour à la ligne automatique */}
                              {l2HasChildren && l2Expanded && (
                                <div className="ml-2 pl-2 border-l border-white/15 space-y-0.5 py-0.5 min-w-0">
                                  {l2.children.map((l3) => {
                                    const l3Active = isLevel3Active(item.id, l2, l3);
                                    return (
                                      <button
                                        key={l3.id}
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(item.id);
                                          setOpenSubMenuKey(l2Key);
                                          onNavigateLeaf(item.id, l2, l3);
                                        }}
                                        className={`w-full flex items-start gap-1.5 px-2 min-h-[32px] lg:min-h-0 py-1.5 rounded-md text-[10.5px] leading-tight transition-colors cursor-pointer text-left ${
                                          l3Active
                                            ? 'bg-white/25 text-white font-bold ring-1 ring-white/30'
                                            : 'text-white/75 hover:bg-white/10 hover:text-white font-normal'
                                        }`}
                                      >
                                        <span
                                          className={`w-1 h-1 rounded-full shrink-0 mt-1.5 ${
                                            l3Active ? 'bg-white' : 'bg-white/35'
                                          }`}
                                        />
                                        <span className="whitespace-normal break-words flex-1">{l3.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    );
  }
);
