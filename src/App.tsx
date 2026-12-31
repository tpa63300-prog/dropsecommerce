import React, { useState, useEffect, useCallback, useRef, useMemo, startTransition, Suspense, lazy } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth } from './lib/firebase.ts';
import { apiFetch, getSimulatedEmployeeId, setSimulatedEmployeeId, setNativeAdminToken } from './lib/api.ts';
import {
  BootstrapData,
  type AdminShortcutItem,
  type AiTelemetrySummary,
  type ConsumableActiveAlertsResponse,
  type Supplier,
  type SupplierImportDraft,
} from './types/erp.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { InstallWizardView, type InstallStatusPayload } from './components/InstallWizardView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import type { SettingsTab } from './components/SettingsView.tsx';
import { resolveSettingsTabOrGroupDefault } from './lib/settingsHierarchy.ts';
import { DEFAULT_ADMIN_UI_CONFIG } from './components/AdminVisualSettingsTab.tsx';
import { ConfirmDeleteModal, type DeleteRequest } from './components/ConfirmDeleteModal.tsx';
import {
  AdminCalculatorModal,
  AdminEmbeddedPageModal,
  AdminShortcutsManagerModal,
  ShortcutChipIcon,
} from './components/AdminShortcutsTools.tsx';
import {
  SoftwareUpdateInfoModal,
  type SoftwareUpdateNoticePayload,
} from './components/SoftwareUpdateInfoModal.tsx';
import { AdminErrorBoundary } from './components/AdminErrorBoundary.tsx';
import { TikTokLogo } from './components/TikTokLogo.tsx';

// Chargement différé (Code-Splitting) des vues volumineuses pour une ouverture ultra-rapide vitrine + admin
const StorefrontView = lazy(() => import('./components/StorefrontView.tsx').then((m) => ({ default: m.StorefrontView })));
const CatalogView = lazy(() => import('./components/CatalogView.tsx').then((m) => ({ default: m.CatalogView })));
const OrdersView = lazy(() => import('./components/OrdersView.tsx').then((m) => ({ default: m.OrdersView })));
const CustomersView = lazy(() => import('./components/CustomersSuppliersView.tsx').then((m) => ({ default: m.CustomersView })));
const DocumentsView = lazy(() => import('./components/DocumentsView.tsx').then((m) => ({ default: m.DocumentsView })));
const AiAssistantView = lazy(() => import('./components/AiAssistantView.tsx').then((m) => ({ default: m.AiAssistantView })));
const SettingsView = lazy(() => import('./components/SettingsView.tsx').then((m) => ({ default: m.SettingsView })));
const DropshipSuppliersMenuView = lazy(() => import('./components/DropshipSuppliersMenuView.tsx').then((m) => ({ default: m.DropshipSuppliersMenuView })));
const MarketplacesGoogleMenuView = lazy(() => import('./components/MarketplacesGoogleMenuView.tsx').then((m) => ({ default: m.MarketplacesGoogleMenuView })));
const SalesToolsMenuView = lazy(() => import('./components/SalesToolsMenuView.tsx').then((m) => ({ default: m.SalesToolsMenuView })));
const CentralDraftsView = lazy(() => import('./components/CentralDraftsView.tsx').then((m) => ({ default: m.CentralDraftsView })));
const VideoStudioModal = lazy(() => import('./components/VideoStudioModal.tsx').then((m) => ({ default: m.VideoStudioModal })));
const ModulesView = lazy(() => import('./components/ModulesView.tsx').then((m) => ({ default: m.ModulesView })));
const EbpAccountingView = lazy(() => import('./components/EbpAccountingView.tsx').then((m) => ({ default: m.EbpAccountingView })));
const SavCenterView = lazy(() => import('./components/SavCenterView.tsx').then((m) => ({ default: m.SavCenterView })));
const ModuleWorkspacePanel = lazy(() => import('./components/ModuleWorkspacePanel.tsx').then((m) => ({ default: m.ModuleWorkspacePanel })));
const CustomMenuWorkspaceView = lazy(() => import('./components/CustomMenuWorkspaceView.tsx').then((m) => ({ default: m.CustomMenuWorkspaceView })));
const TikTokLiveCenterPanel = lazy(() => import('./components/TikTokLiveCenterPanel.tsx').then((m) => ({ default: m.TikTokLiveCenterPanel })));
import { GlobalAdminSearch } from './components/GlobalAdminSearch.tsx';
import {
  AdminSidebarNav,
  type SidebarLevel2Node,
  type SidebarLevel3Node,
} from './components/AdminSidebarNav.tsx';
import {
  getAttachedSubTabModules,
  getAttachedTabModules,
  getMenuLabelById,
  getStandaloneSidebarModules,
  readModulePlacement,
} from './lib/modulePlacement.ts';
import {
  NATIVE_MENU_IDS,
  TABBED_NATIVE_MENU_IDS,
  getSubTabButtonPresentation,
  getTabButtonPresentation,
  resolveAdminMenuItems,
  resolveAdminMenuSections,
} from './lib/adminMenus.ts';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  PackagePlus,
  Users,
  FileText,
  Sparkles,
  Settings,
  Mail,
  CalendarClock,
  LifeBuoy,
  RefreshCw,
  LogOut,
  Menu,
  X,
  ShieldAlert,
  Store,
  GitCompareArrows,
  Landmark,
  Blocks,
  Lock,
  FileEdit,
  FolderTree,
  Layers,
  Film,
  Truck,
  Globe,
  Percent,
  Newspaper,
  Star,
  Search,
  ArrowLeft,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Plus,
  ExternalLink,
  Boxes,
} from 'lucide-react';

type NativeNavSection =
  | 'dashboard'
  | 'orders'
  | 'catalog'
  | 'customers'
  | 'documents'
  | 'dropship_suppliers'
  | 'marketplaces_google'
  | 'sales_tools'
  | 'sav'
  | 'accounting'
  | 'modules'
  | 'settings';

type NavSection = NativeNavSection | `module:${string}` | `custom_${string}`;

const SECTION_TITLES: Record<NativeNavSection, { group: string; title: string }> = {
  dashboard: { group: 'Pilotage', title: 'Tableau de bord' },
  orders: { group: 'Vendre', title: 'Commandes (OMS)' },
  catalog: { group: 'Vendre', title: 'Catalogue Produits' },
  customers: { group: 'Vendre', title: 'Clients & Sources' },
  documents: { group: 'Vendre', title: 'Documents PDF (Bons de commande, Factures, BL, Avoirs)' },
  dropship_suppliers: { group: 'Vendre', title: 'Section Fournisseurs' },
  marketplaces_google: { group: 'Vendre', title: 'Section Marketplaces' },
  sales_tools: { group: 'Vendre', title: 'Outils de ventes' },
  sav: { group: 'Opérations & Relation Client', title: 'SAV, Emails, Marketplaces, Retours RMA & Garanties' },
  accounting: { group: 'Opérations & Relation Client', title: 'Comptabilité EBP & Gestion Société' },
  modules: { group: 'Configurer', title: 'Modules, Paiements & Connecteurs API' },
  settings: { group: 'Configurer', title: 'Paramétrage & Vitrine' },
};

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [nativeAdminUser, setNativeAdminUser] = useState<{
    id: number;
    email: string;
    firstName: string;
    lastName: string;
    roleName: string;
  } | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [platformReady, setPlatformReady] = useState(false);
  const [installStatus, setInstallStatus] = useState<InstallStatusPayload | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isAdminAuthenticated = Boolean(firebaseUser || nativeAdminUser);

  // Paramètres URL (?view=store, ?unsubscribe=..., ?editProduct=<id>) et routage propre /admin/...
  const initialParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialUnsubToken = initialParams?.get('unsubscribe') || undefined;
  const rawEditProductParam = initialParams?.get('editProduct');
  const initialEditProductId =
    rawEditProductParam && /^\d+$/.test(rawEditProductParam) ? Number(rawEditProductParam) : null;
  const initialPath = typeof window !== 'undefined' ? window.location.pathname : '/';

  const parseAdminUrlState = (pathname: string, search: string): {
    section: NavSection | null;
    orderId: number | null;
    settingsTab?: SettingsTab;
    catalogTab?: string | null;
  } => {
    const clean = pathname.replace(/\/+$/, '');
    const m = clean.match(/^\/admin\/([a-z0-9_-]+)(?:\/(\d+))?$/i);
    if (!m) return { section: null, orderId: null };
    const secCandidate = m[1];
    const sp = new URLSearchParams(search);
    if (secCandidate === 'all_drafts' || secCandidate === 'categories' || secCandidate === 'combinations') {
      return { section: 'catalog', orderId: null, catalogTab: secCandidate };
    }
    if (secCandidate === 'supplier_purchases') {
      return { section: 'dropship_suppliers', orderId: null, catalogTab: 'supplier_purchases' };
    }
    if (
      secCandidate === 'promotions' ||
      secCandidate === 'newsletter' ||
      secCandidate === 'reviews' ||
      secCandidate === 'ai' ||
      secCandidate === 'abandoned_carts' ||
      secCandidate === 'stock_alerts' ||
      secCandidate === 'wave_picking' ||
      secCandidate === 'shipping_labels' ||
      secCandidate === 'online_visitors' ||
      secCandidate === 'consumables'
    ) {
      return { section: 'sales_tools', orderId: null, catalogTab: secCandidate };
    }
    const validSections: NativeNavSection[] = [
      'dashboard', 'orders', 'catalog', 'customers', 'documents',
      'dropship_suppliers', 'marketplaces_google', 'sales_tools',
      'sav', 'accounting', 'modules', 'settings',
    ];
    if (!validSections.includes(secCandidate as NativeNavSection)) return { section: null, orderId: null };
    const orderId = secCandidate === 'orders' && m[2] ? Number(m[2]) : null;
    const tabParam = sp.get('tab');
    return {
      section: secCandidate as NavSection,
      orderId: orderId && Number.isFinite(orderId) ? orderId : null,
      settingsTab: secCandidate === 'settings' && tabParam ? (tabParam as SettingsTab) : undefined,
      catalogTab: (secCandidate === 'catalog' || secCandidate === 'dropship_suppliers' || secCandidate === 'sales_tools') && tabParam ? tabParam : null,
    };
  };

  const initialAdminUrl = parseAdminUrlState(
    initialPath,
    typeof window !== 'undefined' ? window.location.search : ''
  );

  const [section, setSection] = useState<NavSection>(
    initialEditProductId ? 'catalog' : initialAdminUrl.section || 'dashboard'
  );
  const [activeAttachedModuleCode, setActiveAttachedModuleCode] = useState<string | null>(null);
  const [activeNativeCustomTabId, setActiveNativeCustomTabId] = useState<string | null>(null);
  const [activeNativeCustomSubTabId, setActiveNativeCustomSubTabId] = useState<string | null>(null);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab | undefined>(
    initialAdminUrl.settingsTab
  );
  const [settingsExtraTabId, setSettingsExtraTabId] = useState<string | null>(null);
  const [pendingModuleConfigCode, setPendingModuleConfigCode] = useState<string | null>(null);
  const [sidebarTabTarget, setSidebarTabTarget] = useState<{
    menuId: string;
    tabId: string | null;
    subTabId: string | null;
    tabLabel?: string;
    subTabLabel?: string;
  } | null>(() => {
    if (!initialAdminUrl.catalogTab) return null;
    const menuTarget =
      initialAdminUrl.section === 'dropship_suppliers'
        ? 'dropship_suppliers'
        : initialAdminUrl.section === 'sales_tools'
        ? 'sales_tools'
        : 'catalog';
    return { menuId: menuTarget, tabId: initialAdminUrl.catalogTab, subTabId: null };
  });
  const [forceExpandMenuId, setForceExpandMenuId] = useState<string | null>(null);
  const [videoModal, setVideoModal] = useState<{
    open: boolean;
    projectId: number | null;
    lockedProductId: number | null;
  }>({ open: false, projectId: null, lockedProductId: null });
  const [pendingWorkbench, setPendingWorkbench] = useState<{
    supplier: Supplier;
    draft: SupplierImportDraft | null;
  } | null>(null);
  const clipHandledRef = useRef(false);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(initialAdminUrl.orderId);
  const [shippingTargetFilter, setShippingTargetFilter] = useState<{
    orderId: number | null;
    waveId: number | null;
  }>({ orderId: null, waveId: null });
  const [editProductIdFromStorefront, setEditProductIdFromStorefront] = useState<number | null>(initialEditProductId);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Employee Session Cookie & Expiration Lock Screen
  const [employeeLocked, setEmployeeLocked] = useState(false);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [lockEmail, setLockEmail] = useState('');
  const [lockPassword, setLockPassword] = useState('');
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockBusy, setLockBusy] = useState(false);

  // Mode Site Vitrine (soit via bouton Back-Office, soit via ?view=store, ?previewProduct=, ?tracking=, ?compare=, ?unsubscribe= ou chemin SEO vitrine)
  const isInitialStorefrontSeoPath = /^\/(produit|categorie|marque|suivi-colis|comparateur|cartes-cadeaux|fidelite|panier|mon-compte|contact|selection|page)(\/|$)/i.test(
    initialPath
  );
  const [storefrontMode, setStorefrontMode] = useState<boolean>(
    Boolean(
      initialParams?.get('view') === 'store' ||
        initialParams?.get('previewProduct') ||
        initialParams?.get('tracking') ||
        initialParams?.get('compare') ||
        initialParams?.get('facet') ||
        initialUnsubToken ||
        isInitialStorefrontSeoPath
    )
  );
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [embeddedPage, setEmbeddedPage] = useState<{ title: string; url: string } | null>(null);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [tiktokLiveModalOpen, setTiktokLiveModalOpen] = useState(false);
  const [tiktokLiveStatus, setTiktokLiveStatus] = useState<{
    activeSession: { id: number; title: string; tiktokLiveId: string; startedAt: string } | null;
    connectedEmployees: Array<{ key: string; id: number | null; name: string; email: string; joinedAt: string; lastSeenAt: string }>;
  }>({ activeSession: null, connectedEmployees: [] });
  const [tiktokClockMs, setTiktokClockMs] = useState(Date.now());
  const [softwareUpdateNotice, setSoftwareUpdateNotice] = useState<{
    notice: SoftwareUpdateNoticePayload;
    isSuperAdmin: boolean;
  } | null>(null);
  const [ackingUpdateNotice, setAckingUpdateNotice] = useState(false);
  const [consumablesAlerts, setConsumablesAlerts] = useState<ConsumableActiveAlertsResponse | null>(null);
  const consumablesLoginToastShownRef = useRef(false);

  // État individuel par employé des notifications de menu déjà vues (synchronisé avec PostgreSQL)
  const [menuSeenMap, setMenuSeenMap] = useState<
    Record<string, { seenAt: string; seenIds: string[] }>
  >({});

  // Suivi des modifications non enregistrées dans l'espace admin + modale d'avertissement avant sortie
  const adminMainRef = useRef<HTMLElement | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [sectionResetKey, setSectionResetKey] = useState(0);
  const [pendingNav, setPendingNav] = useState<{
    target: string;
    subId?: number;
    fromSidebar?: boolean;
    destinationLabel: string;
    onConfirmCustom?: () => void;
  } | null>(null);

  // Modale globale de confirmation Oui/Non avant suppression + vérification RBAC
  const [deleteReq, setDeleteReq] = useState<DeleteRequest | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const scrollToTop = useCallback((behavior: ScrollBehavior = 'auto') => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, []);

  const showToast = useCallback(
    (msg: string, type: 'success' | 'error' = 'success') => {
      setToast({ msg, type });
      if (type === 'success') {
        const isMinorClipboardMsg = /copi[ée]/i.test(msg);
        if (!isMinorClipboardMsg) {
          setHasUnsavedChanges(false);
          scrollToTop('smooth');
        }
      }
      setTimeout(() => {
        setToast((curr) => (curr?.msg === msg ? null : curr));
      }, 4000);
    },
    [scrollToTop]
  );

  const [liveAiTelemetry, setLiveAiTelemetry] = useState<AiTelemetrySummary | null>(null);

  const loadBootstrap = useCallback(async () => {
    setLoadingData(true);
    setLoadError(null);
    try {
      const payload = await apiFetch<BootstrapData>('/api/bootstrap');
      if (!payload || !Array.isArray(payload.modules)) {
        throw new Error('Réponse de chargement incomplète. Veuillez actualiser.');
      }
      setData(payload);
      if (payload.aiTelemetry) setLiveAiTelemetry(payload.aiTelemetry);
      setMenuSeenMap(payload.employeeMenuNotificationsSeen || {});
      setHasUnsavedChanges(false);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Erreur de chargement des données.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !data) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refreshTelemetry = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        apiFetch<AiTelemetrySummary>('/api/ai-hub/telemetry')
          .then((res) => {
            if (res && res.activeModel) setLiveAiTelemetry(res);
          })
          .catch(() => {});
      }, 220);
    };
    window.addEventListener('erp:ai-telemetry-dirty', refreshTelemetry);
    return () => {
      window.removeEventListener('erp:ai-telemetry-dirty', refreshTelemetry);
      if (timer) clearTimeout(timer);
    };
  }, [Boolean(data)]);

  // Remonter automatiquement en haut de page lors de chaque navigation dans le back-office ou bascule vitrine
  useEffect(() => {
    scrollToTop('auto');
    const rafId = window.requestAnimationFrame(() => scrollToTop('auto'));
    return () => window.cancelAnimationFrame(rafId);
  }, [section, sectionResetKey, selectedOrderId, activeAttachedModuleCode, activeNativeCustomTabId, storefrontMode, scrollToTop]);

  // Synchronisation dynamique de l'URL navigateur pour l'Admin (/admin/orders, /admin/orders/42, /admin/catalog, /admin/settings?tab=...)
  useEffect(() => {
    if (typeof window === 'undefined' || storefrontMode || !isAdminAuthenticated || !platformReady) return;
    try {
      let nextPath = `/admin/${section}`;
      if (section === 'orders' && selectedOrderId) {
        nextPath = `/admin/orders/${selectedOrderId}`;
      }
      const nextParams = new URLSearchParams();
      if (section === 'settings' && settingsInitialTab) {
        nextParams.set('tab', settingsInitialTab);
      } else if (sidebarTabTarget?.menuId === section && sidebarTabTarget.tabId) {
        nextParams.set('tab', sidebarTabTarget.tabId);
      }
      if (activeAttachedModuleCode) {
        nextParams.set('module', activeAttachedModuleCode);
      }
      const qs = nextParams.toString();
      const targetUrl = qs ? `${nextPath}?${qs}` : nextPath;
      const currentUrl = window.location.pathname + window.location.search;
      if (currentUrl !== targetUrl) {
        window.history.pushState({ adminSection: section, orderId: selectedOrderId }, '', targetUrl);
      }
    } catch {
      // ignore restricted history environments
    }
  }, [
    storefrontMode,
    isAdminAuthenticated,
    platformReady,
    section,
    selectedOrderId,
    settingsInitialTab,
    sidebarTabTarget,
    activeAttachedModuleCode,
  ]);

  // Gestion des boutons Précédent / Suivant du navigateur dans l'Admin
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (storefrontMode) return;
      const parsed = parseAdminUrlState(window.location.pathname, window.location.search);
      if (parsed.section) {
        setSection(parsed.section);
        setSelectedOrderId(parsed.orderId);
        if (parsed.settingsTab) setSettingsInitialTab(parsed.settingsTab);
        if (parsed.catalogTab) {
          const menuTarget =
            parsed.section === 'dropship_suppliers'
              ? 'dropship_suppliers'
              : parsed.section === 'sales_tools'
              ? 'sales_tools'
              : 'catalog';
          setSidebarTabTarget({ menuId: menuTarget, tabId: parsed.catalogTab, subTabId: null });
        }
        setActiveAttachedModuleCode(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [storefrontMode]);

  // Vérification automatique pour CHAQUE employé connecté de la modale informative de mise à jour (logiciel / modules)
  useEffect(() => {
    if (storefrontMode || employeeLocked || !isAdminAuthenticated || !data?.currentEmployee?.id) return;
    let cancelled = false;
    apiFetch<{
      hasUnreadNotice?: boolean;
      notice?: SoftwareUpdateNoticePayload | null;
      isSuperAdmin?: boolean;
    }>('/api/updater/employee-notice')
      .then((res) => {
        if (cancelled) return;
        if (res?.hasUnreadNotice && res.notice) {
          setSoftwareUpdateNotice({
            notice: res.notice,
            isSuperAdmin: Boolean(res.isSuperAdmin),
          });
        } else {
          setSoftwareUpdateNotice(null);
        }
      })
      .catch(() => {
        // Silencieux en cas d'erreur réseau transitoire
      });
    return () => {
      cancelled = true;
    };
  }, [storefrontMode, employeeLocked, isAdminAuthenticated, data?.currentEmployee?.id]);

  // Suivi global temps réel d'un Live TikTok en cours + employés connectés au mode plein écran
  const refreshTikTokLiveStatus = useCallback(async () => {
    if (!isAdminAuthenticated || storefrontMode || employeeLocked) return;
    try {
      const res = await apiFetch<{
        activeSession: { id: number; title: string; tiktokLiveId: string; startedAt: string } | null;
        connectedEmployees: Array<{ key: string; id: number | null; name: string; email: string; joinedAt: string; lastSeenAt: string }>;
      }>('/api/tiktok/live-status');
      setTiktokLiveStatus({
        activeSession: res?.activeSession || null,
        connectedEmployees: Array.isArray(res?.connectedEmployees) ? res.connectedEmployees : [],
      });
    } catch {
      // ignore transient network errors
    }
  }, [isAdminAuthenticated, storefrontMode, employeeLocked]);

  useEffect(() => {
    if (!isAdminAuthenticated || storefrontMode || employeeLocked) return;
    void refreshTikTokLiveStatus();
    const poll = window.setInterval(() => void refreshTikTokLiveStatus(), 10000);
    const clk = window.setInterval(() => setTiktokClockMs(Date.now()), 30000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(clk);
    };
  }, [isAdminAuthenticated, storefrontMode, employeeLocked, refreshTikTokLiveStatus]);

  // Alertes stock bas Consommables (bandeau haut, badge onglet, widget dashboard, notification connexion)
  const refreshConsumablesAlerts = useCallback(async () => {
    if (!isAdminAuthenticated || storefrontMode || employeeLocked) return;
    try {
      const res = await apiFetch<ConsumableActiveAlertsResponse>('/api/consumables/alerts/active');
      setConsumablesAlerts(res || null);
      if (
        res?.shouldShowToCurrentEmployee &&
        res.displayLocations.includes('login_toast') &&
        res.lowStockItems.length > 0 &&
        !consumablesLoginToastShownRef.current
      ) {
        consumablesLoginToastShownRef.current = true;
        const top = res.lowStockItems
          .slice(0, 2)
          .map((it) => `${it.name} (${it.stockCurrent})`)
          .join(', ');
        showToast(
          `Stock bas consommables : il ne reste que ${top}${
            res.lowStockItems.length > 2 ? ` (+${res.lowStockItems.length - 2})` : ''
          }`,
          'error'
        );
      }
    } catch {
      // Silencieux si module non encore initialisé
    }
  }, [isAdminAuthenticated, storefrontMode, employeeLocked, showToast]);

  useEffect(() => {
    if (!isAdminAuthenticated || storefrontMode || employeeLocked || !data?.currentEmployee?.id) return;
    void refreshConsumablesAlerts();
    const onUpdated = () => {
      void refreshConsumablesAlerts();
    };
    window.addEventListener('erp-consumables-updated', onUpdated);
    return () => window.removeEventListener('erp-consumables-updated', onUpdated);
  }, [isAdminAuthenticated, storefrontMode, employeeLocked, data?.currentEmployee?.id, refreshConsumablesAlerts]);

  // Détection universelle des champs en cours d'édition / paramétrage non enregistrés dans <main>
  useEffect(() => {
    if (storefrontMode) return;
    const container = adminMainRef.current;
    if (!container) return;

    const isFilterOrSearchControl = (el: HTMLElement): boolean => {
      if (el.dataset.ignoreDirty === 'true' || el.closest('[data-ignore-dirty="true"]')) {
        return true;
      }
      if (el instanceof HTMLInputElement) {
        if (el.type === 'search') return true;
        const ph = (el.placeholder || '').toLowerCase();
        if (/recherch|filtr|chercher|trier/.test(ph)) return true;
        if (el.type === 'checkbox') {
          if (el.closest('thead')) return true;
          const aria = (el.getAttribute('aria-label') || el.title || '').toLowerCase();
          if (/sélectionner|selectionner|tout cocher/.test(aria)) return true;
        }
      }
      if (el instanceof HTMLSelectElement) {
        const firstOptText = (el.options[0]?.text || '').toLowerCase();
        if (/^(tous|toutes|filtr|trier|afficher tout|toutes les|tous les)/.test(firstOptText.trim())) {
          return true;
        }
      }
      return false;
    };

    const handleDirtyEvent = (ev: Event) => {
      const target = ev.target;
      if (!(target instanceof HTMLElement)) return;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target.isContentEditable;
      if (!isEditable) return;
      if (isFilterOrSearchControl(target)) return;
      setHasUnsavedChanges(true);
    };

    const handleCustomDirty = (ev: Event) => {
      const detail = (ev as CustomEvent<{ dirty?: boolean }>).detail;
      if (typeof detail?.dirty === 'boolean') {
        setHasUnsavedChanges(detail.dirty);
      }
    };

    container.addEventListener('input', handleDirtyEvent, true);
    container.addEventListener('change', handleDirtyEvent, true);
    window.addEventListener('erp-admin-dirty', handleCustomDirty);
    const handleOpenShippingWave = (ev: Event) => {
      const waveId = Number((ev as CustomEvent<{ waveId?: number }>).detail?.waveId || 0);
      if (waveId > 0) {
        setShippingTargetFilter({ orderId: null, waveId });
        setSidebarTabTarget({ menuId: 'sales_tools', tabId: 'shipping_labels', subTabId: null });
        setSection('sales_tools');
      }
    };
    window.addEventListener('erp-open-shipping-wave', handleOpenShippingWave);
    return () => {
      container.removeEventListener('input', handleDirtyEvent, true);
      container.removeEventListener('change', handleDirtyEvent, true);
      window.removeEventListener('erp-admin-dirty', handleCustomDirty);
      window.removeEventListener('erp-open-shipping-wave', handleOpenShippingWave);
    };
  }, [storefrontMode, section, sectionResetKey, data !== null]);

  useEffect(() => {
    if (!data || clipHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const clipUrl = params.get('clipUrl');
    const clipSupRaw = params.get('clipSupplierId');
    if (!clipUrl) return;
    clipHandledRef.current = true;

    const cleanClipParams = () => {
      const u = new URL(window.location.href);
      for (const k of ['clipSupplierId', 'clipUrl', 'clipMode', 'clipVariant', 'clipTitle', 'clipPrice', 'clipWeight', 'clipImage', 'clipDesc']) {
        u.searchParams.delete(k);
      }
      window.history.replaceState({}, '', u.pathname + u.search + u.hash);
    };

    let isHttp = false;
    try {
      const parsedUrl = new URL(clipUrl);
      isHttp = parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:';
    } catch {
      isHttp = false;
    }
    if (!isHttp) {
      cleanClipParams();
      showToast('URL Clipper invalide (seuls http:// et https:// sont autorisés).', 'error');
      return;
    }

    const suppliersList = data.suppliers || [];
    const supId = clipSupRaw && /^\d+$/.test(clipSupRaw) ? Number(clipSupRaw) : suppliersList[0]?.id;
    const supplier = suppliersList.find((s) => s.id === supId) || suppliersList[0];
    if (!supplier) {
      cleanClipParams();
      showToast('Aucun fournisseur disponible pour le Clipper Web.', 'error');
      return;
    }

    const importMode = params.get('clipMode') === 'single_attribute' ? 'single_attribute' : 'full_product';
    const selectedVariant = params.get('clipVariant') || '';
    const rawPrice = params.get('clipPrice');
    const rawWeight = params.get('clipWeight');
    const manualFallback = {
      title: params.get('clipTitle') || undefined,
      priceHt: rawPrice && Number.isFinite(Number(rawPrice)) ? Number(rawPrice) : undefined,
      weightKg: rawWeight && Number.isFinite(Number(rawWeight)) ? Number(rawWeight) : undefined,
      imageUrl: params.get('clipImage') || undefined,
      description: params.get('clipDesc') || undefined,
    };

    cleanClipParams();
    showToast(`Pré-import Clipper Web depuis ${supplier.name} en cours…`);

    void apiFetch<{ draft: SupplierImportDraft | null; warning?: string | null }>(
      `/api/suppliers/${supplier.id}/clip-product`,
      {
        method: 'POST',
        body: JSON.stringify({
          productUrl: clipUrl,
          importMode,
          selectedVariant,
          saveAsDraft: true,
          manualFallback,
        }),
      }
    )
      .then(async (res) => {
        await loadBootstrap();
        setSection('catalog');
        setSidebarTabTarget({
          menuId: 'catalog',
          tabId: 'all_drafts',
          subTabId: null,
          tabLabel: 'Tous les brouillons',
        });
        if (res.draft) {
          setPendingWorkbench({ supplier, draft: res.draft });
        }
        showToast(
          res.warning
            ? `Brouillon enregistré (${res.warning}).`
            : `Produit pré-importé en brouillon dans Tous les brouillons.`
        );
      })
      .catch((err: any) => {
        showToast(err?.message || 'Erreur lors du pré-import Clipper Web.', 'error');
      });
  }, [data, loadBootstrap, showToast]);

  const refreshInstallStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/install/status', { credentials: 'include' });
      if (res.ok) {
        const json = (await res.json()) as InstallStatusPayload;
        setInstallStatus(json);
      }
    } catch {
      // ignore transient startup error
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [instRes, meRes] = await Promise.all([
          fetch('/api/install/status', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch('/api/auth/admin-me', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!active) return;
        if (instRes) setInstallStatus(instRes as InstallStatusPayload);
        if (meRes?.authenticated && meRes?.token && meRes?.employee) {
          setNativeAdminToken(meRes.token);
          setNativeAdminUser(meRes.employee);
          loadBootstrap();
        }
      } finally {
        if (active) setPlatformReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadBootstrap]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        loadBootstrap();
      }
    });
    return () => unsub();
  }, [loadBootstrap]);

  const handleFullSignOut = useCallback(async () => {
    try {
      await fetch('/api/auth/admin-logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // ignore
    }
    setNativeAdminToken(null);
    setNativeAdminUser(null);
    setData(null);
    setEmployeeLocked(false);
    setSessionExpiresAt(null);
    try {
      await signOut(auth);
    } catch {
      // ignore when not signed into Firebase
    }
  }, []);

  // Synchronise dynamiquement le Favicon navigateur (Back-office & Vitrine)
  useEffect(() => {
    const fav = data?.company?.faviconUrl?.trim();
    if (!fav) return;
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = fav;
  }, [data?.company?.faviconUrl]);

  const executeDelete = async () => {
    if (!deleteReq) return;
    setDeleteBusy(true);
    try {
      await deleteReq.onConfirm();
      setDeleteReq(null);
    } catch (err: any) {
      showToast(err?.message || 'Erreur lors de la suppression.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  // Vérifie le cookie de session employé & son expiration personnalisée (uniquement pour connexion SSO Google)
  useEffect(() => {
    const currEmp = data?.currentEmployee;
    if (!firebaseUser || nativeAdminUser || !currEmp) return;
    if (!currEmp.requireLoginCredentials) {
      setEmployeeLocked(false);
      setSessionExpiresAt(null);
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{
          authenticated: boolean;
          requireLoginCredentials: boolean;
          expiresAt: number | null;
        }>('/api/auth/employee-session');
        if (!active) return;
        if (res.authenticated && res.expiresAt) {
          setSessionExpiresAt(res.expiresAt);
          setEmployeeLocked(false);
        } else {
          setLockEmail(currEmp.email || '');
          setSessionExpiresAt(null);
          setEmployeeLocked(true);
        }
      } catch {
        // ignore transient network check
      }
    })();
    return () => {
      active = false;
    };
  }, [firebaseUser, nativeAdminUser, data?.currentEmployee?.id, data?.currentEmployee?.requireLoginCredentials]);

  // Minuteur d'expiration automatique du cookie de session employé
  useEffect(() => {
    if (!sessionExpiresAt) return;
    const msLeft = sessionExpiresAt - Date.now();
    if (msLeft <= 0) {
      setEmployeeLocked(true);
      setSessionExpiresAt(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setEmployeeLocked(true);
      setSessionExpiresAt(null);
      showToast('Votre session employé a expiré. Veuillez saisir vos identifiants.', 'error');
    }, Math.min(msLeft, 2147483000));
    return () => window.clearTimeout(timer);
  }, [sessionExpiresAt, showToast]);

  const handleUnlockEmployeeSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockBusy(true);
    setLockError(null);
    try {
      const res = await apiFetch<{ ok: boolean; expiresAt: number; timeoutMinutes: number }>(
        '/api/auth/employee-session',
        {
          method: 'POST',
          body: JSON.stringify({ email: lockEmail.trim(), password: lockPassword }),
        }
      );
      setSessionExpiresAt(res.expiresAt);
      setEmployeeLocked(false);
      setLockPassword('');
      showToast(`Session employé déverrouillée (validité : ${res.timeoutMinutes} min).`);
    } catch (err: any) {
      setLockError(err.message || 'Identifiants employé invalides.');
    } finally {
      setLockBusy(false);
    }
  };

  const uiCfg = useMemo(
    () => ({
      ...DEFAULT_ADMIN_UI_CONFIG,
      ...(data?.company?.adminUiConfig || {}),
    }),
    [data?.company?.adminUiConfig]
  );

  const resolvedSections = useMemo(() => resolveAdminMenuSections(uiCfg), [uiCfg]);
  const resolvedAllMenus = useMemo(() => resolveAdminMenuItems(uiCfg), [uiCfg]);

  const sidebarChildrenByMenuId = useMemo<Record<string, SidebarLevel2Node[]>>(() => {
    const map: Record<string, SidebarLevel2Node[]> = {};
    if (uiCfg.navigationMode !== 'sidebar_submenus') return map;
    const mods = data?.modules || [];

    for (const menuCfg of resolvedAllMenus) {
      const menuId = menuCfg.id;
      const isCustomMenu = Boolean(menuCfg.isCustom);
      const isTabbedNative = TABBED_NATIVE_MENU_IDS.has(menuId);
      const configuredTabs = [...(menuCfg.customTabs || [])]
        .filter((t) => t.visible !== false)
        .sort((a, b) => a.order - b.order);
      const pinnedMods = getAttachedTabModules(mods, menuId, uiCfg);
      const nodes: SidebarLevel2Node[] = [];

      if (!isCustomMenu && !isTabbedNative) {
        const extraTabs = configuredTabs.filter((t) => !t.isNative);
        if (extraTabs.length === 0 && pinnedMods.length === 0) {
          map[menuId] = [];
          continue;
        }
        nodes.push({
          id: '__main__',
          label: menuCfg.label,
          kind: 'main',
          children: [],
        });
        for (const ct of extraTabs) {
          const subChildren: SidebarLevel3Node[] = [...(ct.subTabs || [])]
            .filter((s) => s.visible !== false)
            .sort((a, b) => a.order - b.order)
            .map((s) => ({
              id: s.id,
              label: s.label,
              kind: 'custom_sub' as const,
              moduleCode: s.moduleCode || undefined,
              textColor: s.textColor || '',
              bgColor: s.bgColor || '',
            }));
          if (subChildren.length > 0) {
            subChildren.unshift({ id: '__self__', label: `${ct.label} (Principal)`, kind: 'self' });
          }
          nodes.push({
            id: ct.id,
            label: ct.label,
            kind: 'custom',
            moduleCode: ct.moduleCode || undefined,
            textColor: ct.textColor || '',
            bgColor: ct.bgColor || '',
            children: subChildren,
          });
        }
        for (const pm of pinnedMods) {
          nodes.push({
            id: `mod:${pm.module.code}`,
            label: pm.tabLabel,
            kind: 'pinned_module',
            moduleCode: pm.module.code,
            children: [],
          });
        }
        map[menuId] = nodes;
        continue;
      }

      for (const ct of configuredTabs) {
        const subNodes: SidebarLevel3Node[] = [...(ct.subTabs || [])]
          .filter((s) => s.visible !== false)
          .sort((a, b) => a.order - b.order)
          .map((s) => ({
            id: s.id,
            label: s.label,
            kind: s.isNative ? ('native_sub' as const) : ('custom_sub' as const),
            moduleCode: s.moduleCode || undefined,
            textColor: s.textColor || '',
            bgColor: s.bgColor || '',
          }));

        const pinnedSubs = getAttachedSubTabModules(mods, menuId, ct.id, uiCfg);
        for (const ps of pinnedSubs) {
          subNodes.push({
            id: `submod:${ps.module.code}`,
            label: ps.tabLabel,
            kind: 'pinned_sub_module',
            moduleCode: ps.module.code,
          });
        }

        if (isCustomMenu && subNodes.length > 0) {
          subNodes.unshift({ id: '__self__', label: `${ct.label} (Principal)`, kind: 'self' });
        }

        nodes.push({
          id: ct.id,
          label: ct.label,
          kind: ct.isNative ? 'native' : 'custom',
          moduleCode: ct.moduleCode || undefined,
          textColor: ct.textColor || '',
          bgColor: ct.bgColor || '',
          children: subNodes,
        });
      }

      for (const pm of pinnedMods) {
        nodes.push({
          id: `mod:${pm.module.code}`,
          label: pm.tabLabel,
          kind: 'pinned_module',
          moduleCode: pm.module.code,
          children: [],
        });
      }

      map[menuId] = nodes;
    }

    return map;
  }, [resolvedAllMenus, data?.modules, uiCfg]);

  if (platformReady && installStatus?.needsInstall) {
    return (
      <InstallWizardView
        status={installStatus}
        onRefreshStatus={refreshInstallStatus}
        onInstalled={({ token, employee }) => {
          setNativeAdminToken(token);
          setNativeAdminUser(employee);
          setInstallStatus((prev) => (prev ? { ...prev, needsInstall: false, installed: true } : null));
          setStorefrontMode(false);
          loadBootstrap();
        }}
      />
    );
  }

  if (storefrontMode) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-slate-50 text-xs font-medium text-slate-600">
            Chargement de la boutique…
          </div>
        }
      >
        <StorefrontView
          initialUnsubscribeToken={initialUnsubToken}
          isAdminMode={isAdminAuthenticated}
          adminEmployeeName={
            data?.currentEmployee?.name ||
            (nativeAdminUser ? `${nativeAdminUser.firstName} ${nativeAdminUser.lastName}`.trim() : null) ||
            firebaseUser?.displayName ||
            'Administrateur'
          }
          adminRoleName={data?.currentEmployee?.roleName || nativeAdminUser?.roleName || 'Super Administrateur'}
          onBackToAdmin={
            isAdminAuthenticated
              ? () => {
                  if (typeof window !== 'undefined' && window.location.search.includes('view=store')) {
                    window.history.replaceState({}, '', '/');
                  }
                  setStorefrontMode(false);
                }
              : undefined
          }
          onEditProductInAdmin={
            isAdminAuthenticated
              ? (productId: number) => {
                  if (typeof window !== 'undefined' && window.location.search.includes('view=store')) {
                    window.history.replaceState({}, '', '/');
                  }
                  setEditProductIdFromStorefront(productId);
                  setStorefrontMode(false);
                  setSection('catalog');
                }
              : undefined
          }
          onAdminLayoutSaved={isAdminAuthenticated ? loadBootstrap : undefined}
        />
      </Suspense>
    );
  }

  if (!platformReady || !authReady || !isAdminAuthenticated) {
    return (
      <AuthGate
        loading={!platformReady || !authReady}
        onNativeLoginSuccess={({ token, employee }) => {
          setNativeAdminToken(token);
          setNativeAdminUser(employee);
          loadBootstrap();
        }}
      />
    );
  }

  const emp = data?.currentEmployee;
  const canWrite = (mod: string) => {
    if (!emp) return true;
    return emp.isSuperAdmin || Boolean(emp.permissions?.[mod]?.write);
  };
  const canDelete = (mod: string) => {
    if (!emp) return true;
    return emp.isSuperAdmin || Boolean(emp.permissions?.[mod]?.delete);
  };

  const getNotifiableIdsForSection = (id: string): string[] => {
    if (!data) return [];
    switch (id) {
      case 'orders': {
        const statusMap = new Map((data.orderStatuses || []).map((s) => [s.id, s]));
        return (data.orders || [])
          .filter((o) => {
            const st = o.status || (o.statusId ? statusMap.get(o.statusId) : null);
            if (st) return !st.isDelivered && !st.isShipped && st.isValid;
            return true;
          })
          .map((o) => `o:${o.id}`);
      }
      case 'sav': {
        if (Array.isArray(data.savOpenIds)) return data.savOpenIds;
        return (data.contactMessages || [])
          .filter((c) => c.status === 'nouveau')
          .map((c) => `contact:${c.id}`);
      }
      case 'sales_tools': {
        return (data.productReviews || [])
          .filter((r) => r.status === 'pending')
          .map((r) => `rev:${r.id}`);
      }
      case 'customers': {
        const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        return (data.customers || [])
          .filter((c) => {
            const ts = c.createdAt ? new Date(c.createdAt).getTime() : 0;
            return ts >= sevenDaysAgo;
          })
          .map((c) => `cust:${c.id}`);
      }
      case 'modules': {
        const watchAlerts = (data.company?.adminUiConfig?.moduleApiWatchState?.alerts || [])
          .filter((a) => a.updateAlertPending)
          .map((a) => `watch:${a.code}:${a.detectedLatestVersion || a.status}`);
        const modVersionUpdates = (data.modules || [])
          .filter((m) => (m.isInstalled && Boolean((m.config as any)?._updateAvailable)) || m.version !== m.latestVersion)
          .map((m) => `mod:${m.code}:${m.latestVersion || String((m.config as any)?._latestVersion || 'update')}`);
        return Array.from(new Set([...watchAlerts, ...modVersionUpdates]));
      }
      default:
        return [];
    }
  };

  const markMenuNotificationSeen = (menuId: string) => {
    if (!data) return;
    if (
      menuId !== 'orders' &&
      menuId !== 'sav' &&
      menuId !== 'sales_tools' &&
      menuId !== 'customers' &&
      menuId !== 'modules'
    ) {
      return;
    }
    const currentIds = getNotifiableIdsForSection(menuId);
    if (currentIds.length === 0) return;

    const prevIds = menuSeenMap[menuId]?.seenIds || [];
    const prevSet = new Set(prevIds);
    const hasUnseen = currentIds.some((cid) => !prevSet.has(cid));
    if (!hasUnseen) return;

    const mergedIds = Array.from(new Set([...prevIds, ...currentIds])).slice(-2000);
    const seenAt = new Date().toISOString();

    // Mise à jour immédiate (0 ms) pour l'employé courant
    setMenuSeenMap((prev) => ({
      ...prev,
      [menuId]: { seenAt, seenIds: mergedIds },
    }));
    setData((prev) =>
      prev
        ? {
            ...prev,
            employeeMenuNotificationsSeen: {
              ...(prev.employeeMenuNotificationsSeen || {}),
              [menuId]: { seenAt, seenIds: mergedIds },
            },
          }
        : prev
    );

    // Persistance individuelle par employé côté serveur
    void apiFetch<{
      employeeMenuNotificationsSeen?: Record<string, { seenAt: string; seenIds: string[] }>;
    }>('/api/me/menu-notifications/seen', {
      method: 'POST',
      body: JSON.stringify({ menuId, seenIds: currentIds }),
    })
      .then((res) => {
        if (res?.employeeMenuNotificationsSeen) {
          setMenuSeenMap(res.employeeMenuNotificationsSeen);
        }
      })
      .catch((err) => {
        console.error('Échec enregistrement notification vue :', err);
      });
  };

  const performNavigate = (
    target: string,
    subId?: number,
    options?: { fromSidebar?: boolean }
  ) => {
    setMobileMenuOpen(false);
    startTransition(() => {
      setHasUnsavedChanges(false);
      setActiveAttachedModuleCode(null);
      setActiveNativeCustomTabId(null);
      setActiveNativeCustomSubTabId(null);
      setSettingsExtraTabId(null);
      setSidebarTabTarget(null);
      if (options?.fromSidebar) {
        setEditProductIdFromStorefront(null);
        setSelectedOrderId(null);
        setPendingModuleConfigCode(null);
        setSettingsInitialTab(undefined);
        if (target === section) {
          setSectionResetKey((k) => k + 1);
        }
      }
      if (target.includes(':')) {
        const [sec, sub] = target.split(':');
        if (sec && sub) {
          markMenuNotificationSeen(sec);
          setSection(sec as NavSection);
          setSidebarTabTarget({ menuId: sec, tabId: sub, subTabId: null });
          if (sec !== 'settings') setSettingsInitialTab(undefined);
          return;
        }
      }
      if (target === 'product_videos') {
        setSection('catalog');
        return;
      }
      if (target === 'all_drafts' || target === 'categories' || target === 'combinations' || target === 'admin_tools') {
        const resolvedCatalogTab = target === 'admin_tools' ? 'all_drafts' : target;
        const tabLabels: Record<string, string> = {
          all_drafts: 'Tous les brouillons',
          categories: 'Catégorie & Sous-cat.',
          combinations: 'Déclinaisons & Caractéristiques',
        };
        setSection('catalog');
        setSidebarTabTarget({
          menuId: 'catalog',
          tabId: resolvedCatalogTab,
          subTabId: null,
          tabLabel: tabLabels[resolvedCatalogTab],
        });
        return;
      }
      if (target === 'modules') {
        markMenuNotificationSeen('modules');
        setSection('modules');
        setSettingsInitialTab(undefined);
        return;
      }
      if (target === 'storefront_builder') {
        setSettingsInitialTab('storefront_builder');
        setSection('settings');
        return;
      }
      if (target === 'suppliers') {
        setSection('dropship_suppliers');
        return;
      }
      if (target === 'module_matching') {
        setSection('marketplaces_google');
        return;
      }
      if (target === 'email' || target === 'planning') {
        markMenuNotificationSeen('sav');
        setSection('sav');
        return;
      }
      if (target === 'supplier_purchases') {
        setSidebarTabTarget({
          menuId: 'dropship_suppliers',
          tabId: 'supplier_purchases',
          subTabId: null,
          tabLabel: 'Achat chez Fournisseurs',
        });
        setSection('dropship_suppliers');
        return;
      }
      if (target === 'stock_alerts') {
        setSidebarTabTarget({
          menuId: 'sales_tools',
          tabId: 'stock_alerts',
          subTabId: null,
          tabLabel: 'Alertes retour en stock',
        });
        setSection('sales_tools');
        return;
      }
      if (target === 'abandoned_carts') {
        setSidebarTabTarget({
          menuId: 'sales_tools',
          tabId: 'abandoned_carts',
          subTabId: null,
          tabLabel: 'Paniers abandonnés',
        });
        setSection('sales_tools');
        return;
      }
      if (
        target === 'promotions' ||
        target === 'newsletter' ||
        target === 'reviews' ||
        target === 'ai' ||
        target === 'wave_picking' ||
        target === 'shipping_labels' ||
        target === 'online_visitors'
      ) {
        setSidebarTabTarget({
          menuId: 'sales_tools',
          tabId: target,
          subTabId: null,
        });
        markMenuNotificationSeen('sales_tools');
        setSection('sales_tools');
        return;
      }
      if (target === 'seo_pro') {
        setSidebarTabTarget({
          menuId: 'sales_tools',
          tabId: 'ai',
          subTabId: 'seo_bulk',
          tabLabel: 'IA / SEO',
        });
        setSection('sales_tools');
        return;
      }
      markMenuNotificationSeen(target);
      setSection(target as NavSection);
      setSelectedOrderId(target === 'orders' && subId ? subId : null);
      if (target !== 'settings') setSettingsInitialTab(undefined);
    });
  };

  const handleNavigate = (
    target: string,
    subId?: number,
    options?: { fromSidebar?: boolean; force?: boolean; label?: string }
  ) => {
    if (hasUnsavedChanges && !options?.force) {
      setMobileMenuOpen(false);
      const destLabel =
        options?.label ||
        SECTION_TITLES[target as NativeNavSection]?.title ||
        getMenuLabelById(target, { ...DEFAULT_ADMIN_UI_CONFIG, ...(data?.company?.adminUiConfig || {}) }) ||
        'cette page';
      setPendingNav({
        target,
        subId,
        fromSidebar: options?.fromSidebar,
        destinationLabel: destLabel,
      });
      return;
    }
    performNavigate(target, subId, { fromSidebar: options?.fromSidebar });
  };

  const handleOpenWorkspaceSettings = () => {
    setSettingsInitialTab('workspaces');
    setSection('settings');
    setMobileMenuOpen(false);
  };

  const isSidebarSubmenusMode = uiCfg.navigationMode === 'sidebar_submenus';
  const ebpEnabled = Boolean((data?.modules || []).find((m) => m.code === 'ebp_accounting')?.isEnabled);
  const currentRoleKey = (emp?.roleName || 'admin')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const iconForSection = (id: NativeNavSection): React.ReactNode => {
    switch (id) {
      case 'dashboard': return <LayoutDashboard className="w-4 h-4" />;
      case 'orders': return <ShoppingCart className="w-4 h-4" />;
      case 'catalog': return <Package className="w-4 h-4" />;
      case 'customers': return <Users className="w-4 h-4" />;
      case 'documents': return <FileText className="w-4 h-4" />;
      case 'dropship_suppliers': return <Truck className="w-4 h-4" />;
      case 'marketplaces_google': return <Globe className="w-4 h-4" />;
      case 'sales_tools': return <Percent className="w-4 h-4" />;
      case 'sav': return <LifeBuoy className="w-4 h-4" />;
      case 'accounting': return <Landmark className="w-4 h-4" />;
      case 'modules': return <Blocks className="w-4 h-4" />;
      case 'settings': return <Settings className="w-4 h-4" />;
    }
  };

  // Badges circulaires rouges PrestaShop UNIQUEMENT sur Commandes, SAV, Évaluations, Clients et Modules
  // Masqués individuellement pour chaque employé dès qu'il clique sur le menu, puis réaffichés uniquement pour les nouveautés
  const countForSection = (id: NativeNavSection): number | undefined => {
    if (!data) return undefined;
    const allIds = getNotifiableIdsForSection(id);
    if (allIds.length === 0) return undefined;
    const seenSet = new Set(menuSeenMap[id]?.seenIds || []);
    const unseenCount = allIds.filter((itemId) => !seenSet.has(itemId)).length;
    return unseenCount > 0 ? unseenCount : undefined;
  };



  const mergedMenuItems = resolvedAllMenus.filter((item) => {
    if (item.id === 'accounting' && !ebpEnabled) return false;
    if (item.id !== 'settings' && item.visible === false) return false;
    if (emp && !emp.isSuperAdmin && Array.isArray(emp.hiddenMenus) && emp.hiddenMenus.includes(item.id)) {
      return false;
    }
    if (emp && !emp.isSuperAdmin && item.allowedRoles && item.allowedRoles.length > 0) {
      return item.allowedRoles.some((r) => currentRoleKey.includes(r));
    }
    return true;
  });

  const standaloneSidebarModules = getStandaloneSidebarModules(data?.modules || [], uiCfg);
  const activeMenuConfig = !section.startsWith('module:')
    ? resolvedAllMenus.find((m) => m.id === section) || null
    : null;
  const isCustomMenuSection = Boolean(activeMenuConfig?.isCustom);

  const isSelfTabbedNativeMenu = TABBED_NATIVE_MENU_IDS.has(section);

  const attachedTabModules =
    !section.startsWith('module:') && !isCustomMenuSection && !isSelfTabbedNativeMenu
      ? getAttachedTabModules(data?.modules || [], section, uiCfg)
      : [];
  const activeAttachedTab = activeAttachedModuleCode
    ? attachedTabModules.find((t) => t.module.code === activeAttachedModuleCode) || null
    : null;
  const nativeCustomTabs =
    !section.startsWith('module:') && !isCustomMenuSection && !isSelfTabbedNativeMenu
      ? [...(activeMenuConfig?.customTabs || [])]
          .filter((t) => !t.isNative && t.visible !== false)
          .sort((a, b) => a.order - b.order)
      : [];
  const activeNativeCustomTab = activeNativeCustomTabId
    ? nativeCustomTabs.find((t) => t.id === activeNativeCustomTabId) || null
    : null;

  const navGroups = resolvedSections
    .map((sec) => {
      const itemsInSection = mergedMenuItems.filter((m) => m.sectionId === sec.id);
      const customModulesInGroup = standaloneSidebarModules.filter(
        (s) => s.placement.sidebarGroup === sec.label
      );
      const placedCodes = new Set<string>();
      const combined: Array<{
        id: NavSection;
        label: string;
        icon: React.ReactNode;
        count?: number;
        textColor?: string;
        bgColor?: string;
      }> = [];

      for (const m of itemsInSection) {
        const beforeItems = customModulesInGroup.filter(
          (c) => c.placement.sidebarAnchorMenuId === m.id && c.placement.sidebarPosition === 'before'
        );
        for (const c of beforeItems) {
          placedCodes.add(c.module.code);
          combined.push({
            id: `module:${c.module.code}`,
            label: c.placement.sidebarLabel || c.module.name,
            icon: <Blocks className="w-4 h-4" />,
          });
        }

        const isNative = NATIVE_MENU_IDS.has(m.id);
        combined.push({
          id: m.id as NavSection,
          label: m.label,
          icon: isNative ? iconForSection(m.id as NativeNavSection) : <LayoutDashboard className="w-4 h-4" />,
          count: isNative ? countForSection(m.id as NativeNavSection) : undefined,
          textColor: m.textColor || '',
          bgColor: m.bgColor || '',
        });

        const afterItems = customModulesInGroup.filter(
          (c) => c.placement.sidebarAnchorMenuId === m.id && c.placement.sidebarPosition === 'after'
        );
        for (const c of afterItems) {
          placedCodes.add(c.module.code);
          combined.push({
            id: `module:${c.module.code}`,
            label: c.placement.sidebarLabel || c.module.name,
            icon: <Blocks className="w-4 h-4" />,
          });
        }
      }

      for (const c of customModulesInGroup) {
        if (!placedCodes.has(c.module.code)) {
          combined.push({
            id: `module:${c.module.code}`,
            label: c.placement.sidebarLabel || c.module.name,
            icon: <Blocks className="w-4 h-4" />,
          });
        }
      }

      return { id: sec.id, label: sec.label, textColor: sec.textColor || '', items: combined };
    })
    .filter((g) => g.items.length > 0);

  const standaloneActiveModule = section.startsWith('module:')
    ? (data?.modules || []).find((m) => m.code === section.slice(7)) || null
    : null;

  const meta = (() => {
    if (standaloneActiveModule) {
      const pl = readModulePlacement(standaloneActiveModule, uiCfg);
      return {
        group: pl.sidebarGroup,
        title: pl.sidebarLabel || standaloneActiveModule.name,
      };
    }
    if (activeMenuConfig?.isCustom) {
      return {
        group: activeMenuConfig.group,
        title: activeMenuConfig.label,
      };
    }
    const base = SECTION_TITLES[section as NativeNavSection] || SECTION_TITLES.dashboard;
    const liveGroup = activeMenuConfig?.group || base.group;
    const liveTitle = activeMenuConfig?.label || base.title;
    if (activeAttachedTab) {
      return {
        group: liveGroup,
        title: `${liveTitle} · ${activeAttachedTab.tabLabel}`,
      };
    }
    if (activeNativeCustomTab) {
      return {
        group: liveGroup,
        title: `${liveTitle} · ${activeNativeCustomTab.label}`,
      };
    }
    return { group: liveGroup, title: activeMenuConfig?.label && activeMenuConfig.label !== base.title ? activeMenuConfig.label : base.title };
  })();
  const executeSidebarLeafNavigation = (
    menuId: NavSection,
    l2: SidebarLevel2Node,
    l3?: SidebarLevel3Node
  ) => {
    setMobileMenuOpen(false);
    startTransition(() => {
      setHasUnsavedChanges(false);
      setEditProductIdFromStorefront(null);
      setSelectedOrderId(null);
      setPendingModuleConfigCode(null);
      setActiveAttachedModuleCode(null);
      setActiveNativeCustomTabId(null);
      setActiveNativeCustomSubTabId(null);
      setSettingsExtraTabId(null);
      markMenuNotificationSeen(menuId);
      setSection(menuId);

      const menuCfg = resolvedAllMenus.find((m) => m.id === menuId);
      const isCustomMenu = Boolean(menuCfg?.isCustom);
      const isTabbedNative = TABBED_NATIVE_MENU_IDS.has(menuId);

      if (menuId === 'settings') {
        if (l3) {
          if (l3.kind === 'native_sub') {
            setSettingsInitialTab(resolveSettingsTabOrGroupDefault(l3.id));
            setSettingsExtraTabId(null);
          } else {
            setSettingsExtraTabId(l3.id);
          }
          setSidebarTabTarget({
            menuId,
            tabId: l2.id,
            subTabId: l3.id,
            tabLabel: l2.label,
            subTabLabel: l3.label,
          });
        } else {
          if (l2.kind === 'native') {
            setSettingsInitialTab(resolveSettingsTabOrGroupDefault(l2.id));
            setSettingsExtraTabId(null);
          } else {
            setSettingsExtraTabId(l2.id);
          }
          setSidebarTabTarget({
            menuId,
            tabId: l2.id,
            subTabId: null,
            tabLabel: l2.label,
          });
        }
      } else if (isTabbedNative || isCustomMenu) {
        const resolvedSubId = l3 && l3.kind !== 'self' ? l3.id : null;
        setSidebarTabTarget({
          menuId,
          tabId: l2.id,
          subTabId: resolvedSubId,
          tabLabel: l2.label,
          subTabLabel: l3 && l3.kind !== 'self' ? l3.label : undefined,
        });
      } else {
        if (l2.kind === 'main') {
          setSidebarTabTarget({ menuId, tabId: '__main__', subTabId: null, tabLabel: l2.label });
        } else if (l2.kind === 'pinned_module' && l2.moduleCode) {
          setActiveAttachedModuleCode(l2.moduleCode);
          setSidebarTabTarget({ menuId, tabId: l2.id, subTabId: null, tabLabel: l2.label });
        } else if (l2.kind === 'custom') {
          setActiveNativeCustomTabId(l2.id);
          setActiveNativeCustomSubTabId(l3 && l3.kind !== 'self' ? l3.id : null);
          setSidebarTabTarget({
            menuId,
            tabId: l2.id,
            subTabId: l3 && l3.kind !== 'self' ? l3.id : null,
            tabLabel: l2.label,
            subTabLabel: l3 && l3.kind !== 'self' ? l3.label : undefined,
          });
        }
      }
    });
  };

  const handleSidebarLeafClick = (
    menuId: string,
    l2: SidebarLevel2Node,
    l3?: SidebarLevel3Node
  ) => {
    const navId = menuId as NavSection;
    const destLabel = l3 ? `${l2.label} › ${l3.label}` : l2.label;
    if (hasUnsavedChanges) {
      setMobileMenuOpen(false);
      setPendingNav({
        target: navId,
        destinationLabel: destLabel,
        onConfirmCustom: () => executeSidebarLeafNavigation(navId, l2, l3),
      });
      return;
    }
    executeSidebarLeafNavigation(navId, l2, l3);
  };

  const isSimulating = getSimulatedEmployeeId() !== null;
  const fontScaleClass = uiCfg.fontSize === 'small' ? 'text-[13px]' : uiCfg.fontSize === 'large' ? 'text-[15px]' : '';

  return (
    <div className={`min-h-screen flex bg-[#F4F6F9] text-slate-900 ${fontScaleClass}`}>
      {/* Voile sombre cliquable sur mobile quand le tiroir de menu est ouvert */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Sidebar modulaire inspirée PrestaShop 8 (personnalisable via Réglages visuel Admin) */}
      <aside
        style={{ backgroundColor: uiCfg.sidebarBg || '#162032', color: uiCfg.sidebarText || '#CBD5E1' }}
        className={`fixed inset-y-0 left-0 z-40 w-[78vw] max-w-[265px] lg:w-56 h-[100dvh] lg:sticky lg:top-0 lg:h-[100dvh] flex flex-col overflow-hidden transition-transform duration-200 ease-out shadow-2xl lg:shadow-none lg:translate-x-0 lg:shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 shrink-0 px-3.5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {data?.company?.storefrontLogoUrl ? (
              <img
                src={data.company.storefrontLogoUrl}
                alt="Logo"
                className="w-7 h-7 rounded bg-white object-contain p-0.5 shrink-0"
              />
            ) : (
              <div
                style={{ backgroundColor: uiCfg.primaryColor || '#1D4ED8' }}
                className="w-7 h-7 rounded flex items-center justify-center text-xs font-bold text-white shrink-0"
              >
                LD
              </div>
            )}
            <div className="min-w-0">
              <div className="font-semibold text-sm text-white truncate leading-tight">
                {uiCfg.brandTitle || data?.company?.tradeName || 'Logiciel Dropshipping'}
              </div>
              {uiCfg.brandSubtitle && (
                <div className="text-[10px] text-white/60 truncate leading-tight">{uiCfg.brandSubtitle}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <AdminSidebarNav
          navGroups={navGroups}
          childrenByMenuId={sidebarChildrenByMenuId}
          activeSection={section}
          isSidebarSubmenusMode={isSidebarSubmenusMode}
          compactMode={Boolean(uiCfg.compactMode)}
          sidebarActiveBg={uiCfg.sidebarActiveBg || '#1D4ED8'}
          activeTabId={sidebarTabTarget?.menuId === section ? sidebarTabTarget.tabId : null}
          activeSubTabId={sidebarTabTarget?.menuId === section ? sidebarTabTarget.subTabId : null}
          settingsInitialTab={settingsInitialTab}
          settingsExtraTabId={settingsExtraTabId}
          activeAttachedModuleCode={activeAttachedModuleCode}
          activeNativeCustomTabId={activeNativeCustomTabId}
          activeNativeCustomSubTabId={activeNativeCustomSubTabId}
          forceExpandMenuId={forceExpandMenuId}
          onNavigateTopLevel={(menuId, label) => handleNavigate(menuId, undefined, { fromSidebar: true, label })}
          onNavigateLeaf={handleSidebarLeafClick}
        />

        <div className="shrink-0 p-4 border-t border-slate-800 text-xs">
          <div className="font-medium text-white truncate">
            {emp?.name ||
              (nativeAdminUser ? `${nativeAdminUser.firstName} ${nativeAdminUser.lastName}`.trim() : null) ||
              firebaseUser?.displayName ||
              'Administrateur'}
          </div>
          <div className="text-slate-400 truncate text-[11px]">
            {emp?.roleName || nativeAdminUser?.roleName || 'Super Administrateur'}
          </div>
          {emp?.requireLoginCredentials && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await apiFetch('/api/auth/employee-logout', { method: 'POST' });
                } catch {
                  // ignore
                }
                setLockEmail(emp.email || '');
                setSessionExpiresAt(null);
                setEmployeeLocked(true);
              }}
              className="mt-2.5 w-full py-1.5 px-2.5 rounded border border-indigo-700 hover:bg-indigo-900/50 text-indigo-200 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Verrouiller ma session</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleFullSignOut()}
            className="mt-2 w-full py-1.5 px-2.5 rounded border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {/* Zone de contenu principale */}
      <div className="flex-1 flex flex-col min-w-0">
        {isSimulating && emp && (
          <div className="bg-amber-100 border-b border-amber-300 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Mode simulation de droits actif : <strong>{emp.name}</strong> ({emp.roleName})
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                setSimulatedEmployeeId(null);
                await loadBootstrap();
                showToast('Retour en mode Super Administrateur.');
              }}
              className="px-2.5 py-1 bg-amber-900 text-white rounded text-[11px] font-semibold cursor-pointer"
            >
              Revenir en Super Admin
            </button>
          </div>
        )}

        {consumablesAlerts?.shouldShowToCurrentEmployee &&
          consumablesAlerts.displayLocations.includes('header_banner') &&
          consumablesAlerts.lowStockItems.length > 0 && (
            <div className="bg-rose-50 border-b border-rose-200 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-950">
              <div className="flex items-center gap-2 min-w-0">
                <Boxes className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="truncate">
                  <strong>Alerte Consommables ({consumablesAlerts.lowStockItems.length}) :</strong>{' '}
                  {consumablesAlerts.lowStockItems
                    .slice(0, 3)
                    .map((it) => `il ne reste que ${it.stockCurrent} ${it.name}`)
                    .join(' · ')}
                  {consumablesAlerts.lowStockItems.length > 3
                    ? ` (+${consumablesAlerts.lowStockItems.length - 3} autre(s))`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSidebarTabTarget({
                    menuId: 'sales_tools',
                    tabId: 'consumables',
                    subTabId: null,
                    tabLabel: 'Consommables',
                  });
                  handleNavigate('sales_tools');
                }}
                className="px-2.5 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Voir &amp; Commander
              </button>
            </div>
          )}

        {(() => {
          const allVisibleShortcuts: AdminShortcutItem[] = (uiCfg.topLinks || []).filter(
            (l) => l.visible !== false
          );
          const topShortcuts = allVisibleShortcuts.filter((l) => l.position === 'top');
          const leftShortcuts = allVisibleShortcuts.filter((l) => l.position === 'left');
          const rightShortcuts = allVisibleShortcuts.filter(
            (l) => !l.position || l.position === 'right'
          );

          const triggerShortcut = async (lnk: AdminShortcutItem) => {
            const kind = lnk.kind || 'admin_page';
            if (kind === 'calculator') {
              setCalculatorOpen(true);
              return;
            }
            if (kind === 'external_embed') {
              if (lnk.externalUrl) {
                setEmbeddedPage({ title: lnk.label, url: lnk.externalUrl });
              }
              return;
            }
            if (kind === 'software_action') {
              switch (lnk.actionKey) {
                case 'run_cron_all':
                  try {
                    await apiFetch('/api/cron/scheduler/run-cycle', { method: 'POST' });
                    showToast('Cycle CRON exécuté avec succès.');
                    await loadBootstrap();
                  } catch (err: any) {
                    showToast(err?.message || 'Erreur exécution CRON.', 'error');
                  }
                  return;
                case 'open_cron_settings':
                  setSettingsInitialTab('scale_ops');
                  handleNavigate('settings');
                  return;
                case 'backup_now':
                  setSettingsInitialTab('system_backup');
                  handleNavigate('settings');
                  return;
                case 'open_abandoned_carts':
                  setSidebarTabTarget({
                    menuId: 'sales_tools',
                    tabId: 'abandoned_carts',
                    subTabId: null,
                    tabLabel: 'Paniers abandonnés',
                  });
                  handleNavigate('sales_tools');
                  return;
                case 'open_sav':
                  handleNavigate('sav');
                  return;
                case 'open_seo':
                  setSidebarTabTarget({
                    menuId: 'sales_tools',
                    tabId: 'ai',
                    subTabId: 'seo_bulk',
                    tabLabel: 'IA / SEO',
                  });
                  handleNavigate('sales_tools');
                  return;
                case 'open_accounting':
                  handleNavigate('accounting');
                  return;
                case 'open_storefront':
                  setStorefrontMode(true);
                  return;
                case 'open_tiktok_live_fullscreen':
                  setTiktokLiveModalOpen(true);
                  return;
                case 'refresh_data':
                  await loadBootstrap();
                  showToast('Données actualisées.');
                  return;
              }
            }
            // Page admin (lien ou section:onglet)
            const rawTarget = (lnk.adminUrl || lnk.targetSection || lnk.target || 'dashboard').trim();
            if (rawTarget.includes(':')) {
              const [sec, sub] = rawTarget.split(':');
              if (sec === 'settings' && sub) {
                setSettingsInitialTab(sub as SettingsTab);
                handleNavigate('settings');
                return;
              }
              if (
                (sec === 'orders' ||
                  sec === 'catalog' ||
                  sec === 'sav' ||
                  sec === 'ai' ||
                  sec === 'accounting' ||
                  sec === 'sales_tools') &&
                sub
              ) {
                setSidebarTabTarget({ menuId: sec, tabId: sub, subTabId: null, tabLabel: lnk.label });
                handleNavigate(sec);
                return;
              }
            }
            if (rawTarget.startsWith('/?') || rawTarget.startsWith('?')) {
              const sp = new URLSearchParams(rawTarget.replace(/^\/?\?/, ''));
              const adminSec = sp.get('admin') || sp.get('section') || 'dashboard';
              const tabParam = sp.get('tab');
              if (adminSec === 'settings' && tabParam) {
                setSettingsInitialTab(tabParam as SettingsTab);
              }
              handleNavigate(adminSec);
              return;
            }
            handleNavigate(rawTarget);
          };

          const renderShortcutBtn = (lnk: AdminShortcutItem, compact = false) => {
            const commonStyle = lnk.color
              ? { borderColor: `${lnk.color}44`, color: lnk.color }
              : undefined;
            const commonClass = `inline-flex items-center gap-1.5 ${
              compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
            } border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded-md whitespace-nowrap cursor-pointer shrink-0 transition-colors`;

            if (lnk.kind === 'software_action' && lnk.actionKey === 'open_storefront') {
              return (
                <a
                  key={lnk.id}
                  href="/?view=store"
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`${lnk.label} (nouvel onglet)`}
                  style={commonStyle}
                  className={commonClass}
                >
                  <ShortcutChipIcon kind={lnk.kind} actionKey={lnk.actionKey} />
                  <span>{lnk.label}</span>
                  <ExternalLink className="w-3 h-3 opacity-70" />
                </a>
              );
            }

            return (
              <button
                key={lnk.id}
                type="button"
                onClick={() => triggerShortcut(lnk)}
                title={lnk.label}
                style={commonStyle}
                className={commonClass}
              >
                <ShortcutChipIcon kind={lnk.kind} actionKey={lnk.actionKey} />
                <span>{lnk.label}</span>
              </button>
            );
          };

          return (
            <>
              {/* Barre de raccourcis positionnée EN HAUT de la recherche globale */}
              {topShortcuts.length > 0 && (
                <div className="bg-slate-50 border-b border-slate-200 px-2.5 sm:px-4 lg:px-6 py-1.5 flex items-center gap-1.5 overflow-x-auto">
                  {topShortcuts.map((lnk) => renderShortcutBtn(lnk, true))}
                </div>
              )}

              {/* Barre supérieure (Breadcrumb gauche + Raccourcis gauche + Recherche globale + Raccourcis droite + +Raccourci + Crédits IA + Voir le Site Vitrine) */}
              <header
                style={{ backgroundColor: uiCfg.headerBg || '#FFFFFF' }}
                className="h-14 border-b border-slate-200 px-2.5 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-2.5 sticky top-0 z-30 min-w-0"
              >
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(true)}
                    aria-label="Ouvrir le menu de navigation"
                    className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer shrink-0"
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                  <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 truncate max-w-[210px]">
                    <span className="truncate">{meta.group}</span>
                    <span>/</span>
                    <span className="font-semibold text-slate-900 truncate">{meta.title}</span>
                  </div>
                  {leftShortcuts.length > 0 && (
                    <div className="hidden lg:flex items-center gap-1.5">
                      {leftShortcuts.map((lnk) => renderShortcutBtn(lnk, true))}
                    </div>
                  )}
                </div>

                <div className="flex-1 flex items-center justify-center gap-1.5 min-w-0">
                  <GlobalAdminSearch
                    data={data}
                    onNavigate={(target, subId) => handleNavigate(target, subId)}
                    onEditProduct={(prodId) => {
                      setEditProductIdFromStorefront(prodId);
                      handleNavigate('catalog');
                    }}
                    onOpenSettingsTab={(tab) => {
                      setSettingsInitialTab(tab);
                      handleNavigate('settings');
                    }}
                    onOpenModuleConfig={(code) => {
                      setPendingModuleConfigCode(code);
                      handleNavigate('modules');
                    }}
                    onOpenVideoProject={(projId) => {
                      setVideoModal({ open: true, projectId: projId, lockedProductId: null });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShortcutsModalOpen(true)}
                    title="Ajouter / gérer des raccourcis rapides (page admin, calculatrice, CRON, page externe)"
                    className="p-1.5 sm:px-2 sm:py-1.5 border border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50 text-slate-600 hover:text-blue-700 text-[11px] font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xl:inline">Raccourci</span>
                  </button>
                  {rightShortcuts.length > 0 && (
                    <div className="hidden lg:flex items-center gap-1.5 overflow-x-auto max-w-[340px]">
                      {rightShortcuts.map((lnk) => renderShortcutBtn(lnk, true))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {/* Compteur Crédits / Tokens / Modèle IA temps réel — directement à gauche de Voir le Site Vitrine */}
                  {(() => {
                    const aiMod = (data?.modules || []).find((m) => m.code === 'ai_central_hub');
                    const aiCfg = (aiMod?.config || {}) as Record<string, any>;
                    const telem = liveAiTelemetry || data?.aiTelemetry;
                    const activeModel = String(
                      telem?.activeModel || aiCfg.activeModel || data?.aiSettings?.defaultModel || 'gemini-4-hydrogen'
                    );
                    const modelShort = telem?.activeModelMeta?.shortLabel || activeModel;
                    const modelFullLabel = telem?.activeModelMeta?.label || activeModel;
                    const isNewModel = Boolean(telem?.activeModelMeta?.isNew);
                    const billingMode: 'free' | 'paid' =
                      telem?.effectiveBillingMode || (aiCfg.billingMode === 'paid' ? 'paid' : 'free');
                    const callsToday = telem?.callsToday ?? Number(aiCfg.callsToday || 0);
                    const freeTokLimit = telem?.freeDailyTokenLimit ?? 500_000;
                    const freeTokUsed = telem?.freeTokensUsedToday ?? Number(aiCfg.tokensToday || 0);
                    const freeTokRemaining = telem?.freeTokensRemainingToday ?? Math.max(0, freeTokLimit - freeTokUsed);
                    const freeReqLimit = telem?.freeDailyRequestLimit ?? Number(aiCfg.freeDailyQuota || 1500);
                    const paidTokMonth = telem?.paidTokensMonth ?? Number(aiCfg.tokensMonth || 0);
                    const spentMonthEur = telem?.spentMonthEur ?? Number(aiCfg.estimatedSpendEur ?? 0);
                    const monthlyLimitEur = telem?.monthlyBudgetLimitEur ?? Number(aiCfg.monthlyBudgetEur ?? 50);
                    const remainingBudgetEur =
                      telem?.remainingBudgetEur ?? Math.max(0, monthlyLimitEur - spentMonthEur);

                    const fmtTok = (n: number) =>
                      n >= 1_000_000
                        ? `${(n / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`
                        : n >= 10_000
                          ? `${Math.round(n / 1000)}k`
                          : n.toLocaleString('fr-FR');

                    const tooltipText =
                      billingMode === 'paid'
                        ? `Modèle actif : ${modelFullLabel} (Payant${isNewModel ? ' · Nouveau' : ''})\nTokens payants (mois) : ${paidTokMonth.toLocaleString('fr-FR')} tok\nMontant utilisé (mois) : ${spentMonthEur.toFixed(4)} €\nReste avant limite facture Google : ${remainingBudgetEur.toFixed(2)} € / ${monthlyLimitEur.toFixed(2)} €\nAppels aujourd’hui : ${callsToday}`
                        : `Modèle actif : ${modelFullLabel} (Gratuit${isNewModel ? ' · Nouveau' : ''})\nTokens gratuits utilisés (24h) : ${freeTokUsed.toLocaleString('fr-FR')} tok\nTokens gratuits restants : ${freeTokRemaining.toLocaleString('fr-FR')} / ${freeTokLimit.toLocaleString('fr-FR')} tok\nRequêtes aujourd’hui : ${callsToday} / ${freeReqLimit}`;

                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setSidebarTabTarget({ menuId: 'sales_tools', tabId: 'ai', subTabId: 'hub' });
                          setSection('sales_tools');
                        }}
                        title={tooltipText}
                        className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                          billingMode === 'paid'
                            ? 'border-purple-200 bg-purple-50/90 hover:bg-purple-100 text-purple-950'
                            : 'border-indigo-200 bg-indigo-50/90 hover:bg-indigo-100 text-indigo-950'
                        }`}
                      >
                        <Sparkles
                          className={`w-3.5 h-3.5 shrink-0 ${
                            billingMode === 'paid' ? 'text-purple-600' : 'text-indigo-600'
                          }`}
                        />
                        <span className="font-bold">{modelShort}</span>
                        {isNewModel && (
                          <span className="px-1 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-extrabold uppercase leading-none">
                            Nouveau
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase leading-none ${
                            billingMode === 'paid'
                              ? 'bg-purple-600 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {billingMode === 'paid' ? 'Payant' : 'Gratuit'}
                        </span>
                        <span className="text-slate-300">|</span>
                        {billingMode === 'paid' ? (
                          <span className="tabular-nums font-mono text-[11px]">
                            {fmtTok(paidTokMonth)} tok · <span className="text-amber-700">{spentMonthEur.toFixed(3)} €</span> ·{' '}
                            <span className="text-emerald-700 font-bold">Reste {remainingBudgetEur.toFixed(2)} €</span>
                          </span>
                        ) : (
                          <span className="tabular-nums font-mono text-[11px]">
                            <span className="text-indigo-700">{fmtTok(freeTokUsed)} util.</span> ·{' '}
                            <span className="text-emerald-700 font-bold">{fmtTok(freeTokRemaining)} rest. tok</span>
                          </span>
                        )}
                      </button>
                    );
                  })()}
                  {/* Indicateur Live TikTok en cours + Raccourci Plein Écran (Logo TikTok noir) */}
                  {(() => {
                    const hasTikTokMod = Boolean(data?.modules.some((m) => m.code === 'tiktok_shop'));
                    if (!hasTikTokMod) return null;
                    const activeSession = tiktokLiveStatus.activeSession;
                    const connected = tiktokLiveStatus.connectedEmployees;
                    const elapsedLabel = activeSession
                      ? (() => {
                          const diffSec = Math.max(0, Math.floor((tiktokClockMs - new Date(activeSession.startedAt).getTime()) / 1000));
                          const hh = Math.floor(diffSec / 3600);
                          const mm = Math.floor((diffSec % 3600) / 60);
                          return hh > 0 ? `${hh}h${String(mm).padStart(2, '0')}m` : `${mm} min`;
                        })()
                      : '';
                    const namesText = connected.map((e) => e.name).join(', ');
                    if (activeSession) {
                      return (
                        <button
                          type="button"
                          onClick={() => setTiktokLiveModalOpen(true)}
                          title={`Live TikTok en cours (${elapsedLabel})${namesText ? ` — Connectés : ${namesText}` : ''}. Cliquer pour ouvrir le panneau plein écran.`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors max-w-[380px]"
                        >
                          <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse shrink-0" />
                          <TikTokLogo className="w-3.5 h-3.5 text-black shrink-0" />
                          <span className="truncate">
                            Live TikTok en cours · <span className="font-mono tabular-nums">{elapsedLabel}</span>
                            {namesText ? (
                              <span className="hidden md:inline font-semibold text-rose-700"> — {namesText}</span>
                            ) : null}
                          </span>
                        </button>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() => setTiktokLiveModalOpen(true)}
                        title="Ouvrir la régie TikTok Live Enchères en plein écran"
                        className="inline-flex items-center justify-center p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-black cursor-pointer shrink-0 transition-colors"
                      >
                        <TikTokLogo className="w-4 h-4 text-black" />
                      </button>
                    );
                  })()}
                  <a
                    href="/?view=store"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ backgroundColor: uiCfg.primaryColor || '#1D4ED8' }}
                    title="Ouvrir le Site Vitrine dans un nouvel onglet"
                    className="px-2 sm:px-3 py-1.5 hover:opacity-90 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Store className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Voir le Site Vitrine</span>
                    <span className="sm:hidden">Vitrine</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-85 hidden sm:inline" />
                  </a>
                  <button
                    type="button"
                    onClick={loadBootstrap}
                    disabled={loadingData}
                    title="Actualiser"
                    className="p-1.5 sm:px-3 sm:py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingData ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Actualiser</span>
                  </button>
                </div>
              </header>

              {/* Bandeau tactile mobile dédiée aux raccourcis gauche/droite (jamais compressée sur smartphone) */}
              {(leftShortcuts.length > 0 || rightShortcuts.length > 0) && (
                <div className="lg:hidden bg-white border-b border-slate-200 px-2.5 py-1.5 flex items-center gap-1.5 overflow-x-auto">
                  {[...leftShortcuts, ...rightShortcuts].map((lnk) => renderShortcutBtn(lnk, true))}
                </div>
              )}
            </>
          );
        })()}

        {/* Contenu principal */}
        <main ref={adminMainRef} className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {loadError && (
            <div className="mb-5 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={loadBootstrap}
                className="px-3 py-1 bg-red-700 text-white text-xs font-semibold rounded cursor-pointer whitespace-nowrap"
              >
                Réessayer
              </button>
            </div>
          )}

          {!data && loadingData ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
                ))}
              </div>
              <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : data ? (
            <>
              {/* Fil d'Ariane compact en mode Sous-menus latéraux (très pratique sur mobile & PC) */}
              {isSidebarSubmenusMode && (
                <div className="mb-4 px-3 py-2 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 text-slate-600 min-w-0">
                    <span className="text-slate-400 font-medium">{meta.group}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-semibold text-slate-800">{meta.title}</span>
                    {sidebarTabTarget?.menuId === section && sidebarTabTarget.tabLabel && (
                      <>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className={sidebarTabTarget.subTabLabel ? 'font-medium text-slate-700' : 'font-bold text-blue-700'}>
                          {sidebarTabTarget.tabLabel}
                        </span>
                      </>
                    )}
                    {sidebarTabTarget?.menuId === section && sidebarTabTarget.subTabLabel && (
                      <>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-bold text-blue-700">{sidebarTabTarget.subTabLabel}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setForceExpandMenuId(section);
                      setMobileMenuOpen(true);
                    }}
                    className="lg:hidden px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Menu className="w-3.5 h-3.5" />
                    <span>Sous-menus</span>
                  </button>
                </div>
              )}

              {/* Barre d'onglets unifiée (uniquement en mode onglets classiques pour les écrans sans barre d'onglets interne) */}
              {!isSidebarSubmenusMode &&
                !section.startsWith('module:') &&
                !isCustomMenuSection &&
                !isSelfTabbedNativeMenu &&
                (attachedTabModules.length > 0 || nativeCustomTabs.length > 0) && (
                  <div className="mb-5 bg-slate-100/90 border border-slate-200 rounded-lg p-1.5 flex items-center gap-1.5 overflow-x-auto">
                    {(() => {
                      const mainActive = !activeAttachedTab && !activeNativeCustomTab;
                      const pres = getTabButtonPresentation(mainActive);
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveAttachedModuleCode(null);
                            setActiveNativeCustomTabId(null);
                            setActiveNativeCustomSubTabId(null);
                          }}
                          className={pres.className}
                          style={pres.style}
                        >
                          {mainActive && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                          <span>{getMenuLabelById(section, uiCfg)}</span>
                        </button>
                      );
                    })()}
                    {nativeCustomTabs.map((ct) => {
                      const isSel = activeNativeCustomTab?.id === ct.id;
                      const pres = getTabButtonPresentation(isSel, {
                        bgColor: ct.bgColor,
                        textColor: ct.textColor,
                      });
                      return (
                        <button
                          key={ct.id}
                          type="button"
                          onClick={() => {
                            setActiveAttachedModuleCode(null);
                            setActiveNativeCustomTabId(ct.id);
                            setActiveNativeCustomSubTabId(null);
                          }}
                          className={pres.className}
                          style={pres.style}
                        >
                          {isSel && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                          <span>{ct.label}</span>
                        </button>
                      );
                    })}
                    {attachedTabModules.map((att) => {
                      const isSel = activeAttachedTab?.module.code === att.module.code;
                      const pres = getTabButtonPresentation(isSel);
                      return (
                        <button
                          key={att.module.code}
                          type="button"
                          onClick={() => {
                            setActiveNativeCustomTabId(null);
                            setActiveNativeCustomSubTabId(null);
                            setActiveAttachedModuleCode(att.module.code);
                          }}
                          className={pres.className}
                          style={pres.style}
                        >
                          {isSel && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                          <Blocks className="w-3.5 h-3.5" />
                          <span>{att.tabLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

              {/* Espace dédié d'un module ouvert via menu gauche indépendant */}
              <AdminErrorBoundary
                resetKey={`${section}:${sectionResetKey}`}
                onResetToDashboard={() => handleNavigate('dashboard')}
              >
              <Suspense
                fallback={
                  <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
                    Chargement de l’espace de travail…
                  </div>
                }
              >
              {section.startsWith('module:') ? (
                standaloneActiveModule ? (
                  <ModuleWorkspacePanel
                    module={standaloneActiveModule}
                    displayTitle={readModulePlacement(standaloneActiveModule, uiCfg).sidebarLabel || standaloneActiveModule.name}
                    data={data}
                    onRefresh={loadBootstrap}
                    onToast={showToast}
                    canWrite={canWrite('modules')}
                    canDelete={canDelete('modules')}
                    requestDelete={setDeleteReq}
                    onNavigateMenu={(menuId) => handleNavigate(menuId)}
                  />
                ) : (
                  <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-800">Ce module n’est plus actif ou a été déplacé.</p>
                    <button
                      type="button"
                      onClick={() => handleNavigate('modules')}
                      className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-md cursor-pointer"
                    >
                      Retour à la liste des modules
                    </button>
                  </div>
                )
              ) : isCustomMenuSection && activeMenuConfig ? (
                <CustomMenuWorkspaceView
                  menu={activeMenuConfig}
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === activeMenuConfig.id ? sidebarTabTarget.tabId : null}
                  externalSubTabId={sidebarTabTarget?.menuId === activeMenuConfig.id ? sidebarTabTarget.subTabId : null}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  canWrite={canWrite('modules')}
                  onNavigateMenu={(menuId) => handleNavigate(menuId)}
                  onOpenMenuBuilder={() => {
                    setSettingsInitialTab('admin_visual');
                    handleNavigate('settings');
                  }}
                />
              ) : activeNativeCustomTab ? (
                (() => {
                  const subList = [...(activeNativeCustomTab.subTabs || [])]
                    .filter((s) => s.visible !== false)
                    .sort((a, b) => a.order - b.order);
                  const activeSub = activeNativeCustomSubTabId
                    ? subList.find((s) => s.id === activeNativeCustomSubTabId) || null
                    : null;
                  const targetModCode = activeSub ? activeSub.moduleCode : activeNativeCustomTab.moduleCode;
                  const targetMod = targetModCode
                    ? (data.modules || []).find((m) => m.code === targetModCode) || null
                    : null;
                  const targetTitle = activeSub ? activeSub.label : activeNativeCustomTab.label;
                  const targetContent = activeSub ? activeSub.content : activeNativeCustomTab.content;

                  return (
                    <div className="space-y-4">
                      {!isSidebarSubmenusMode && subList.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-2 rounded-lg border border-slate-200">
                          {(() => {
                            const pres = getSubTabButtonPresentation(!activeSub, {
                              bgColor: activeNativeCustomTab.bgColor,
                              textColor: activeNativeCustomTab.textColor,
                            });
                            return (
                              <button
                                type="button"
                                onClick={() => setActiveNativeCustomSubTabId(null)}
                                className={pres.className}
                                style={pres.style}
                              >
                                {!activeSub && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                                <span>{activeNativeCustomTab.label}</span>
                              </button>
                            );
                          })()}
                          {subList.map((s) => {
                            const isSubAct = activeSub?.id === s.id;
                            const pres = getSubTabButtonPresentation(isSubAct, {
                              bgColor: s.bgColor,
                              textColor: s.textColor,
                            });
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => setActiveNativeCustomSubTabId(s.id)}
                                className={pres.className}
                                style={pres.style}
                              >
                                {isSubAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                                <span>{s.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {targetMod ? (
                        <ModuleWorkspacePanel
                          module={targetMod}
                          displayTitle={targetTitle}
                          data={data}
                          onRefresh={loadBootstrap}
                          onToast={showToast}
                          canWrite={canWrite('modules')}
                          canDelete={canDelete('modules')}
                          requestDelete={setDeleteReq}
                          onNavigateMenu={(menuId) => handleNavigate(menuId)}
                        />
                      ) : (
                        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
                          <h3 className="text-sm font-bold text-slate-900">{targetTitle}</h3>
                          <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                            {targetContent ||
                              'Onglet personnalisé actif. Vous pouvez lui associer un module ou saisir du contenu depuis Paramétrage → Gestion Administration → Réglages visuel Admin.'}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : activeAttachedTab ? (
                <ModuleWorkspacePanel
                  module={activeAttachedTab.module}
                  displayTitle={activeAttachedTab.tabLabel}
                  data={data}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  canWrite={canWrite('modules')}
                  canDelete={canDelete('modules')}
                  requestDelete={setDeleteReq}
                  onNavigateMenu={(menuId) => handleNavigate(menuId)}
                />
              ) : (
                <React.Fragment key={`sec-${section}-${sectionResetKey}`}>
              {section === 'dashboard' && (
                <DashboardView
                  data={data}
                  onNavigate={handleNavigate}
                  onConfigureAnalyticsModule={() => {
                    setPendingModuleConfigCode('analytics_pro');
                    handleNavigate('modules');
                  }}
                  onOpenTikTokLive={() => setTiktokLiveModalOpen(true)}
                  consumablesAlerts={consumablesAlerts}
                  onOpenConsumables={() => {
                    setSidebarTabTarget({
                      menuId: 'sales_tools',
                      tabId: 'consumables',
                      subTabId: null,
                      tabLabel: 'Consommables',
                    });
                    handleNavigate('sales_tools');
                  }}
                />
              )}
              {section === 'catalog' && (
                <CatalogView
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === 'catalog' ? sidebarTabTarget.tabId : null}
                  initialEditProductId={editProductIdFromStorefront}
                  onClearInitialEditProduct={() => {
                    setEditProductIdFromStorefront(null);
                    if (typeof window !== 'undefined' && window.location.search.includes('editProduct=')) {
                      const u = new URL(window.location.href);
                      u.searchParams.delete('editProduct');
                      window.history.replaceState({}, '', u.pathname + u.search + u.hash);
                    }
                  }}
                  initialWorkbench={pendingWorkbench}
                  onClearInitialWorkbench={() => setPendingWorkbench(null)}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('catalog')}
                  canDelete={canDelete('catalog')}
                  onOpenVideoStudio={(projId, prodId) => {
                    const enabled = data.modules.some((m) => m.code === 'ai_video_studio' && m.isEnabled);
                    if (!enabled) {
                      showToast('Activez d’abord le module « Création de vidéos IA » dans Modules.', 'error');
                      handleNavigate('modules');
                      return;
                    }
                    setVideoModal({
                      open: true,
                      projectId: projId ?? null,
                      lockedProductId: prodId ?? null,
                    });
                  }}
                  onOpenExternalScraping={() => {
                    handleNavigate('catalog:all_drafts');
                  }}
                />
              )}
              {section === 'orders' && (
                <OrdersView
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === 'orders' ? sidebarTabTarget.tabId : null}
                  initialOrderId={selectedOrderId}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('orders')}
                  canDelete={canDelete('orders')}
                  onNavigateMenu={(menuId) => handleNavigate(menuId)}
                  onOpenShippingHubForOrder={(orderId) => {
                    setShippingTargetFilter({ orderId, waveId: null });
                    setSidebarTabTarget({
                      menuId: 'sales_tools',
                      tabId: 'shipping_labels',
                      subTabId: null,
                      tabLabel: 'Expéditions & Étiquettes',
                    });
                    setSection('sales_tools');
                  }}
                />
              )}
              {section === 'customers' && (
                <CustomersView
                  data={data}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('customers')}
                  canDelete={canDelete('customers')}
                />
              )}
              {section === 'documents' && (
                <DocumentsView
                  data={data}
                  onRefresh={loadBootstrap}
                  notify={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('documents')}
                  canDelete={canDelete('documents')}
                />
              )}
              {section === 'dropship_suppliers' && (
                <DropshipSuppliersMenuView
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === 'dropship_suppliers' ? sidebarTabTarget.tabId : null}
                  externalSubTabId={sidebarTabTarget?.menuId === 'dropship_suppliers' ? sidebarTabTarget.subTabId : null}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('suppliers') || canWrite('catalog')}
                  canDelete={canDelete('suppliers') || canDelete('catalog')}
                  onNavigateMenu={(menuId) => handleNavigate(menuId)}
                />
              )}
              {section === 'marketplaces_google' && (
                <MarketplacesGoogleMenuView
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === 'marketplaces_google' ? sidebarTabTarget.tabId : null}
                  externalSubTabId={sidebarTabTarget?.menuId === 'marketplaces_google' ? sidebarTabTarget.subTabId : null}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('catalog') || canWrite('modules')}
                  canDelete={canDelete('catalog') || canDelete('modules')}
                  onNavigateMenu={(menuId) => handleNavigate(menuId)}
                />
              )}
              {section === 'sales_tools' && (
                <SalesToolsMenuView
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === 'sales_tools' ? sidebarTabTarget.tabId : null}
                  externalSubTabId={sidebarTabTarget?.menuId === 'sales_tools' ? sidebarTabTarget.subTabId : null}
                  initialShippingOrderId={shippingTargetFilter.orderId}
                  initialShippingWaveId={shippingTargetFilter.waveId}
                  onClearShippingFilter={() => setShippingTargetFilter({ orderId: null, waveId: null })}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('catalog')}
                  canDelete={canDelete('catalog')}
                  canWriteOrders={canWrite('orders') || canWrite('catalog')}
                  canDeleteOrders={canDelete('orders') || canDelete('catalog')}
                  consumablesLowStockBadgeCount={
                    consumablesAlerts?.shouldShowToCurrentEmployee &&
                    consumablesAlerts.displayLocations.includes('sales_tools_badge')
                      ? consumablesAlerts.lowStockItems.length
                      : 0
                  }
                  roleName={emp?.roleName || 'Administrateur'}
                  onNavigateMenu={(menuId) => handleNavigate(menuId)}
                />
              )}
              {section === 'sav' && (
                <SavCenterView
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === 'sav' ? sidebarTabTarget.tabId : null}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('orders')}
                  canDelete={canDelete('orders')}
                  onOpenSettingsModules={(code) => {
                    setPendingModuleConfigCode(code || null);
                    handleNavigate('modules');
                  }}
                  onOpenModulesStore={() => handleNavigate('modules')}
                />
              )}
              {section === 'accounting' && (
                <EbpAccountingView
                  data={data}
                  externalTabId={sidebarTabTarget?.menuId === 'accounting' ? sidebarTabTarget.tabId : null}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  canWrite={canWrite('accounting') || canWrite('settings')}
                  canDelete={canDelete('accounting') || canDelete('settings')}
                  onOpenMatching={() => handleNavigate('marketplaces_google')}
                />
              )}
              {section === 'modules' && (
                <ModulesView
                  data={data}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  initialConfigModuleCode={pendingModuleConfigCode}
                  onInitialConfigHandled={() => setPendingModuleConfigCode(null)}
                />
              )}
              {section === 'settings' && (
                <SettingsView
                  data={data}
                  initialTab={settingsInitialTab}
                  externalExtraTabId={settingsExtraTabId}
                  onRefresh={loadBootstrap}
                  onToast={showToast}
                  requestDelete={setDeleteReq}
                  onOpenStorefront={() => setStorefrontMode(true)}
                  onNavigateWorkspace={(target) => handleNavigate(target)}
                  canWrite={canWrite('settings')}
                  canDelete={canDelete('settings')}
                />
              )}
                </React.Fragment>
              )}
              </Suspense>
              </AdminErrorBoundary>
            </>
          ) : null}
        </main>
      </div>

      {/* Modale globale de confirmation de suppression Oui/Non + vérification droits */}
      <ConfirmDeleteModal
        request={deleteReq}
        busy={deleteBusy}
        onClose={() => !deleteBusy && setDeleteReq(null)}
        onExecute={executeDelete}
      />

      {/* Modale d'avertissement : modifications non enregistrées avant de quitter la page */}
      {pendingNav && (
        <div className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border-2 border-amber-400 max-w-md w-full overflow-hidden shadow-2xl">
            <div className="bg-amber-50 border-b border-amber-200 px-5 py-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Modifications non enregistrées
                </h3>
                <p className="text-[11px] text-amber-900/80">
                  Édition ou paramétrage en cours
                </p>
              </div>
            </div>

            <div className="p-5 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p>
                Vous êtes actuellement en cours d’édition ou de paramétrage sur cette page et vous n’avez pas encore enregistré vos changements.
              </p>
              <p className="font-semibold text-red-700">
                Si vous quittez cette page maintenant pour aller vers « {pendingNav.destinationLabel} », toutes vos modifications non enregistrées seront définitivement perdues.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingNav(null)}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md cursor-pointer"
              >
                Rester sur cette page
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = pendingNav;
                  setPendingNav(null);
                  if (next.onConfirmCustom) {
                    next.onConfirmCustom();
                  } else {
                    performNavigate(next.target, next.subId, { fromSidebar: next.fromSidebar });
                  }
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md cursor-pointer"
              >
                Quitter sans enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Écran de verrouillage de session employé (expiration du cookie personnalisée) */}
      {employeeLocked && emp && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleUnlockEmployeeSession}
            className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Session employé verrouillée</h3>
                <p className="text-xs text-slate-500">
                  {emp.name} ({emp.roleName}) — Veuillez vous identifier pour continuer.
                </p>
              </div>
            </div>

            {lockError && (
              <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {lockError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email employé</label>
                <input
                  type="email"
                  required
                  value={lockEmail}
                  onChange={(e) => setLockEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mot de passe employé</label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={lockPassword}
                  onChange={(e) => setLockPassword(e.target.value)}
                  placeholder="Saisissez votre mot de passe..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => void handleFullSignOut()}
                className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
              >
                Se déconnecter complètement
              </button>
              <button
                type="submit"
                disabled={lockBusy}
                className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
              >
                {lockBusy ? 'Vérification...' : 'Déverrouiller'}
              </button>
            </div>
          </form>
        </div>
      )}

      {videoModal.open && data && (
        <Suspense fallback={null}>
          <VideoStudioModal
            open={videoModal.open}
            onClose={() => setVideoModal({ open: false, projectId: null, lockedProductId: null })}
            data={data}
            initialProjectId={videoModal.projectId}
            lockedProductId={videoModal.lockedProductId}
            onRefresh={loadBootstrap}
            onToast={showToast}
            requestDelete={setDeleteReq}
            canWrite={canWrite('catalog')}
            canDelete={canDelete('catalog')}
          />
        </Suspense>
      )}

      {calculatorOpen && <AdminCalculatorModal onClose={() => setCalculatorOpen(false)} />}

      {tiktokLiveModalOpen && data && (() => {
        const tiktokMod = data.modules.find((m) => m.code === 'tiktok_shop');
        if (!tiktokMod) return null;
        return (
          <Suspense fallback={null}>
            <TikTokLiveCenterPanel
              module={tiktokMod}
              data={data}
              onRefresh={loadBootstrap}
              onToast={showToast}
              canWrite={canWrite('catalog')}
              onNavigateMenu={(menuId) => {
                setTiktokLiveModalOpen(false);
                handleNavigate(menuId);
              }}
              initialFullscreen
              onExitGlobalFullscreen={() => {
                setTiktokLiveModalOpen(false);
                void refreshTikTokLiveStatus();
              }}
            />
          </Suspense>
        );
      })()}

      {embeddedPage && (
        <AdminEmbeddedPageModal
          title={embeddedPage.title}
          url={embeddedPage.url}
          onClose={() => setEmbeddedPage(null)}
        />
      )}

      {shortcutsModalOpen && data && (
        <AdminShortcutsManagerModal
          shortcuts={uiCfg.topLinks || []}
          menuItems={resolvedAllMenus}
          currentAdminLocation={
            section === 'settings' && settingsInitialTab
              ? `settings:${settingsInitialTab}`
              : sidebarTabTarget?.tabId
                ? `${section}:${sidebarTabTarget.tabId}`
                : section
          }
          currentAdminLabel={meta.title}
          onClose={() => setShortcutsModalOpen(false)}
          onSave={async (nextShortcuts) => {
            await apiFetch('/api/settings/company', {
              method: 'PUT',
              body: JSON.stringify({
                adminUiConfig: {
                  ...uiCfg,
                  topLinks: nextShortcuts,
                },
              }),
            });
            showToast('Raccourcis rapides enregistrés.');
            await loadBootstrap();
          }}
        />
      )}

      {/* Modale informative automatique de mise à jour (logiciel & modules) pour chaque employé */}
      {softwareUpdateNotice && !storefrontMode && !employeeLocked && (
        <SoftwareUpdateInfoModal
          notice={softwareUpdateNotice.notice}
          isSuperAdmin={softwareUpdateNotice.isSuperAdmin}
          acknowledging={ackingUpdateNotice}
          onAcknowledge={async () => {
            setAckingUpdateNotice(true);
            try {
              await apiFetch('/api/updater/employee-notice/ack', {
                method: 'POST',
                body: JSON.stringify({ noticeId: softwareUpdateNotice.notice.id }),
              });
            } catch {
              // Fermer malgré tout la fenêtre informative
            } finally {
              setAckingUpdateNotice(false);
              setSoftwareUpdateNotice(null);
            }
          }}
          onOpenSuperAdminSettings={
            softwareUpdateNotice.isSuperAdmin
              ? async () => {
                  setAckingUpdateNotice(true);
                  try {
                    await apiFetch('/api/updater/employee-notice/ack', {
                      method: 'POST',
                      body: JSON.stringify({ noticeId: softwareUpdateNotice.notice.id }),
                    });
                  } catch {
                    // ignore
                  } finally {
                    setAckingUpdateNotice(false);
                    setSoftwareUpdateNotice(null);
                    setSettingsInitialTab('software_updates');
                    handleNavigate('settings');
                  }
                }
              : undefined
          }
        />
      )}

      {/* Toast notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-medium shadow-md max-w-md ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
