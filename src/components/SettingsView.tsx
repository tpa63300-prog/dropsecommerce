import React, { useEffect, useState } from 'react';
import {
  BootstrapData,
  Carrier,
  Country,
  Employee,
  EmployeeAllowedHours,
  EmployeePermissions,
  EmployeeTwoFactorMode,
  GeminiModelOption,
  MarketplaceStockConfig,
  OrderLayoutBlock,
  OrderStatus,
  PdfTemplate,
  RefundMode,
  ShippingZone,
  TaxRule,
  DOCUMENT_TYPE_LABELS,
} from '../types/erp.ts';
import { SecurityPolicyAndSessionsPanel } from './SecurityPolicyAndSessionsPanel.tsx';
import { apiFetch, getSimulatedEmployeeId, setSimulatedEmployeeId } from '../lib/api.ts';
import { getMarketplaceVisualMeta, REFUND_MODE_LABELS } from '../lib/marketplaceMeta.ts';
import { DeleteRequest } from './ConfirmDeleteModal.tsx';
import {
  PdfThemesAndBlocksEditor,
  OrderStatusAttachmentsSection,
  StandardsSettingsTab,
  RgpdSettingsTab,
  ContactClientSettingsTab,
} from './SettingsExtendedTabs.tsx';
import { StorefrontCmsBuilderView } from './StorefrontCmsBuilderView.tsx';
import { CatalogView } from './CatalogView.tsx';
import { AdminVisualSettingsTab, DEFAULT_ADMIN_MENU_ITEMS } from './AdminVisualSettingsTab.tsx';
import { CompanyDocVaultSection } from './CompanyDocVaultSection.tsx';
import { SkuSettingsTab } from './SkuSettingsTab.tsx';
import { Ean13SettingsTab } from './Ean13SettingsTab.tsx';
import { MpnSettingsTab } from './MpnSettingsTab.tsx';
import { ShippingRulesTab } from './ShippingRulesTab.tsx';
import { RioAndEuVatPanel } from './RioAndEuVatPanel.tsx';
import { BulkTaxUpdateSection } from './BulkTaxUpdateSection.tsx';
import { AttachedSubTabsHost } from './AttachedSubTabsHost.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { RichHtmlEditor } from './RichHtmlEditor.tsx';
import { EmailSmtpSettingsPanel } from './EmailSmtpSettingsPanel.tsx';
import { OfflinePaymentModulesSettingsCard } from './OfflinePaymentModulesSettingsCard.tsx';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';
import {
  CurrenciesSettingsPanel,
  ProductConditionsSettingsPanel,
  WarrantiesSettingsPanel,
} from './CurrenciesWarrantiesConditionsTabs.tsx';
import { ProductRequiredFieldsSettingsTab } from './ProductRequiredFieldsSettingsTab.tsx';
import {
  applyNativeSubTabConfig,
  buildUnifiedMenuTabs,
  getSubTabButtonPresentation,
  getTabButtonPresentation,
} from '../lib/adminMenus.ts';
import { getAttachedTabModules, readModulePlacement } from '../lib/modulePlacement.ts';
import {
  SETTINGS_PILLARS,
  SETTINGS_SUBTAB_META,
  getPillarForSettingsTab,
  resolveSettingsTabOrGroupDefault,
  type SettingsPillarId,
} from '../lib/settingsHierarchy.ts';
import { OrderLayoutGridBuilder } from './OrderLayoutGridBuilder.tsx';
import { ShopUrlsSettingsTab, DEFAULT_SHOP_URLS_CONFIG } from './ShopUrlsSettingsTab.tsx';
import { StorefrontMenusFiltersConfigPanel } from './StorefrontMenusFiltersConfig.tsx';
import { NativeCmpAdminSection } from './NativeLoyaltyAdminPanel.tsx';
import {
  GithubUpdaterPanel,
  SystemBackupModulePanel,
  FtpFileManagerPanel,
  ServerPhpInfoPanel,
} from './modules/InfraModulesPanels.tsx';
import { EnterpriseScaleCenterView } from './EnterpriseScaleCenterView.tsx';
import { LogPeriodPurgeBar } from './LogPeriodPurgeBar.tsx';
import { LogsManagementSettingsTab } from './LogsManagementSettingsTab.tsx';
import {
  Save,
  Plus,
  Trash2,
  Truck,
  Check,
  Edit3,
  Upload,
  RotateCcw,
  Shield,
  History,
  Globe,
  LayoutGrid,
  Mail,
  CalendarClock,
  LifeBuoy,
  X,
  UserCheck,
  Users,
  KeyRound,
  Clock,
  Eye,
  EyeOff,
  Store,
  ArrowLeftRight,
  ArrowRight,
  Server,
  Sliders,
  Smartphone,
  RefreshCw,
} from 'lucide-react';

export type SettingsTab =
  | 'company'
  | 'customers_settings'
  | 'storefront_builder'
  | 'languages'
  | 'currencies'
  | 'countries'
  | 'pdf'
  | 'taxes'
  | 'shipping'
  | 'shipping_rules'
  | 'prep_delays'
  | 'delivery_badges'
  | 'order_statuses'
  | 'order_layout'
  | 'shop_urls'
  | 'storefront_menus_filters'
  | 'standards'
  | 'rgpd'
  | 'contact_client'
  | 'admin_visual'
  | 'employees'
  | 'logs'
  | 'logs_management'
  | 'workspaces'
  | 'email_payments'
  | 'ai'
  | 'marketplace_stock'
  | 'sku_settings'
  | 'ean13'
  | 'mpn'
  | 'software_updates'
  | 'scale_ops'
  | 'system_backup'
  | 'ftp_manager'
  | 'server_runtime'
  | 'warranties_settings'
  | 'conditions_settings'
  | 'required_product_fields';

interface SettingsViewProps {
  data: BootstrapData;
  initialTab?: SettingsTab;
  externalExtraTabId?: string | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  onOpenStorefront: () => void;
  onNavigateWorkspace?: (
    target:
      | 'sav'
      | 'dropship_suppliers'
      | 'marketplaces_google'
      | 'catalog'
      | 'accounting'
      | 'module_matching'
      | 'modules'
  ) => void;
  canWrite: boolean;
  canDelete: boolean;
}

const DEFAULT_ORDER_LAYOUT_BLOCKS: OrderLayoutBlock[] = [
  { key: 'private_note', label: 'Note privée interne (Prioritaire)', zone: 'top', order: 1, visible: true },
  { key: 'order_items', label: 'Produits commandés (par emplacement de stockage) & Commandes Fournisseurs', zone: 'left', order: 1, visible: true },
  { key: 'order_status_history', label: 'Statut de la commande & Notifications client', zone: 'left', order: 2, visible: true },
  { key: 'customer_info', label: 'Client & Adresse de livraison', zone: 'right', order: 1, visible: true },
  { key: 'payment_info', label: 'Paiement, Géolocalisation IP & Score Risque', zone: 'right', order: 2, visible: true },
  { key: 'shipping_tracking', label: 'Transporteur & Suivi colis', zone: 'right', order: 3, visible: true },
  { key: 'shipping_labels', label: 'Étiquetage colis & Aide transporteur', zone: 'right', order: 4, visible: true },
  { key: 'order_documents', label: 'Documents PDF associés (Factures / BL / Avoirs)', zone: 'bottom', order: 1, visible: true },
];

function mergeOrderLayoutBlocks(raw?: OrderLayoutBlock[] | null): OrderLayoutBlock[] {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_ORDER_LAYOUT_BLOCKS;
  const blocks = raw.filter((b) => b.key !== 'supplier_orders');
  for (const def of DEFAULT_ORDER_LAYOUT_BLOCKS) {
    if (!blocks.some((b) => b.key === def.key)) {
      blocks.push({ ...def });
    }
  }
  return blocks;
}

const RBAC_SECTIONS: { key: string; label: string }[] = [
  { key: 'catalog', label: 'Catalogue (Produits, Catégories, Marques, Marges)' },
  { key: 'orders', label: 'Commandes (OMS, Statuts, Colisage)' },
  { key: 'customers', label: 'Clients' },
  { key: 'documents', label: 'Documents (Factures, BL, Avoirs)' },
  { key: 'suppliers', label: 'Fournisseurs & Studio Pré-Import' },
  { key: 'accounting', label: 'Comptabilité EBP (Journaux, Écritures, Banque, TVA, FEC)' },
  { key: 'modules', label: 'Modules & Connecteurs API' },
  { key: 'settings', label: 'Paramétrage général, Pays, TVA, Employés' },
];

function buildDefaultPermissions(): EmployeePermissions {
  const perms: EmployeePermissions = {};
  for (const s of RBAC_SECTIONS) {
    perms[s.key] = { read: true, write: false, delete: false };
  }
  return perms;
}

function readImageFile(file: File, onDone: (dataUrl: string) => void, onError: (msg: string) => void) {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon'];
  if (!allowed.includes(file.type) && !file.name.toLowerCase().endsWith('.ico')) {
    onError('Format non autorisé. Utilisez uniquement PNG, JPG, WebP ou ICO (SVG bloqué).');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    onError('Image trop volumineuse (maximum 2 Mo).');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') onDone(reader.result);
  };
  reader.readAsDataURL(file);
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  initialTab,
  externalExtraTabId,
  onRefresh,
  onToast,
  requestDelete,
  onOpenStorefront,
  onNavigateWorkspace,
  canWrite,
  canDelete,
}) => {
  const [tab, setTab] = useState<SettingsTab>(() => resolveSettingsTabOrGroupDefault(initialTab));
  const [inlineExtraTabId, setInlineExtraTabId] = useState<string | null>(externalExtraTabId || null);
  const [saving, setSaving] = useState(false);
  const [newPdfModal, setNewPdfModal] = useState<{ name: string; prefix: string; nextNumber: number; accentColor: string } | null>(null);

  useEffect(() => {
    if (externalExtraTabId) {
      setInlineExtraTabId(externalExtraTabId);
      return;
    }
    if (initialTab) {
      setTab(resolveSettingsTabOrGroupDefault(initialTab));
      setInlineExtraTabId(null);
    }
  }, [initialTab, externalExtraTabId]);

  // Company, Prep Delays, Order Layout, Log Retention & Workspace Modules state
  const [company, setCompany] = useState(() => ({
    ...data.company,
    orderLayoutConfig: mergeOrderLayoutBlocks(data.company.orderLayoutConfig),
    workspaceModulesConfig: data.company.workspaceModulesConfig || {},
  }));

  useEffect(() => {
    setCompany({
      ...data.company,
      orderLayoutConfig: mergeOrderLayoutBlocks(data.company.orderLayoutConfig),
      workspaceModulesConfig: data.company.workspaceModulesConfig || {},
    });
  }, [data.company]);

  // Languages modal state
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [editingLang, setEditingLang] = useState<BootstrapData['languages'][number] | null>(null);
  const [langForm, setLangForm] = useState({
    isoCode: '',
    name: '',
    nativeName: '',
    sortOrder: 11,
    isActive: true,
    isDefault: false,
  });

  // Countries modal state
  const [countryModalOpen, setCountryModalOpen] = useState(false);
  const [editingCountry, setEditingCountry] = useState<Country | null>(null);
  const [countryForm, setCountryForm] = useState<{
    isoCode: string;
    name: string;
    zoneId: number | null;
    shippingAllowed: boolean;
    isActive: boolean;
  }>({ isoCode: '', name: '', zoneId: data.shippingZones[0]?.id ?? null, shippingAllowed: true, isActive: true });

  // PDF templates state
  const [selectedPdfId, setSelectedPdfId] = useState<number>(data.pdfTemplates[0]?.id || 0);
  const [pdfDrafts, setPdfDrafts] = useState<Record<number, PdfTemplate>>(() => {
    const map: Record<number, PdfTemplate> = {};
    for (const p of data.pdfTemplates) map[p.id] = { ...p };
    return map;
  });

  // Tax modal state
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<TaxRule | null>(null);
  const [taxForm, setTaxForm] = useState({
    name: '',
    rate: 20,
    countryIso: 'FR',
    description: '',
    isDefault: false,
    isActive: true,
  });

  // Shipping Zones modal & Carriers state
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<ShippingZone | null>(null);
  const [zoneForm, setZoneForm] = useState({ name: '', countries: 'FR, BE, LU', isActive: true });
  const [selectedCarrierId, setSelectedCarrierId] = useState<number | null>(data.carriers[0]?.id ?? null);
  const [carrierDraft, setCarrierDraft] = useState<Carrier | null>(
    data.carriers[0] ? JSON.parse(JSON.stringify(data.carriers[0])) : null
  );

  // Order status state
  const [selectedStatusId, setSelectedStatusId] = useState<number>(data.orderStatuses[0]?.id || 0);
  const [statusDraft, setStatusDraft] = useState<OrderStatus | null>(
    data.orderStatuses[0] ? { ...data.orderStatuses[0] } : null
  );

  // Employees modal state
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [totpSetupEmp, setTotpSetupEmp] = useState<Employee | null>(null);
  const [empModuleSearch, setEmpModuleSearch] = useState('');
  const [showEmpPwd, setShowEmpPwd] = useState(false);
  const [empForm, setEmpForm] = useState<{
    firstName: string;
    lastName: string;
    email: string;
    roleName: string;
    isSuperAdmin: boolean;
    isActive: boolean;
    requireLoginCredentials: boolean;
    sessionTimeoutMinutes: number;
    newPassword: string;
    twoFactorMode: EmployeeTwoFactorMode;
    allowedIps: string;
    allowedHours: EmployeeAllowedHours;
    hiddenMenus: string[];
    allowAllModules: boolean;
    allowedModuleCodes: string[];
    permissions: EmployeePermissions;
  }>({
    firstName: '',
    lastName: '',
    email: '',
    roleName: 'Préparateur / Logistique',
    isSuperAdmin: false,
    isActive: true,
    requireLoginCredentials: false,
    sessionTimeoutMinutes: 480,
    newPassword: '',
    twoFactorMode: 'inherit',
    allowedIps: '',
    allowedHours: { enabled: false, start: '07:00', end: '21:00', weekdaysOnly: false },
    hiddenMenus: [],
    allowAllModules: true,
    allowedModuleCodes: [],
    permissions: buildDefaultPermissions(),
  });
  const [simulatedEmpId, setSimulatedEmpId] = useState<number | null>(getSimulatedEmployeeId());

  // Logs filter
  const [logSearch, setLogSearch] = useState('');

  // AI settings state
  const [aiCfg, setAiCfg] = useState({ ...data.aiSettings });
  const [aiModelsCatalog, setAiModelsCatalog] = useState<GeminiModelOption[]>([]);
  const [syncingAiCatalog, setSyncingAiCatalog] = useState(false);

  useEffect(() => {
    setAiCfg({ ...data.aiSettings });
  }, [data.aiSettings]);

  useEffect(() => {
    if (tab !== 'ai') return;
    apiFetch<any>('/api/ai-hub/overview')
      .then((res) => {
        if (Array.isArray(res?.availableModels) && res.availableModels.length > 0) {
          setAiModelsCatalog(res.availableModels);
        }
      })
      .catch(() => {});
  }, [tab]);

  const handleSaveCompany = async (e?: React.FormEvent, override?: typeof company) => {
    if (e) e.preventDefault();
    if (!canWrite) {
      onToast('Droits insuffisants pour modifier les paramètres.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/settings/company', {
        method: 'PUT',
        body: JSON.stringify(override || company),
      });
      onToast('Paramètres enregistrés avec succès.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLang = async (id: number, patch: { isActive?: boolean; isDefault?: boolean }) => {
    if (!canWrite) {
      onToast('Droits insuffisants.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/settings/languages/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      onToast('Configuration des langues mise à jour.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const openLangCreate = () => {
    setEditingLang(null);
    setLangForm({
      isoCode: '',
      name: '',
      nativeName: '',
      sortOrder: data.languages.length + 1,
      isActive: true,
      isDefault: false,
    });
    setLangModalOpen(true);
  };

  const openLangEdit = (lang: BootstrapData['languages'][number]) => {
    setEditingLang(lang);
    setLangForm({
      isoCode: lang.isoCode,
      name: lang.name,
      nativeName: lang.nativeName,
      sortOrder: lang.sortOrder,
      isActive: lang.isActive,
      isDefault: lang.isDefault,
    });
    setLangModalOpen(true);
  };

  const handleSaveLang = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      onToast('Droits insuffisants.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingLang) {
        await apiFetch(`/api/settings/languages/${editingLang.id}`, {
          method: 'PUT',
          body: JSON.stringify(langForm),
        });
        onToast(`Langue « ${langForm.name} » modifiée.`);
      } else {
        await apiFetch('/api/settings/languages', {
          method: 'POST',
          body: JSON.stringify(langForm),
        });
        onToast(`Langue « ${langForm.name} » ajoutée.`);
      }
      setLangModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // COUNTRIES CRUD
  const openCountryCreate = () => {
    setEditingCountry(null);
    setCountryForm({
      isoCode: '',
      name: '',
      zoneId: data.shippingZones[0]?.id ?? null,
      shippingAllowed: true,
      isActive: true,
    });
    setCountryModalOpen(true);
  };

  const openCountryEdit = (c: Country) => {
    setEditingCountry(c);
    setCountryForm({
      isoCode: c.isoCode,
      name: c.name,
      zoneId: c.zoneId,
      shippingAllowed: c.shippingAllowed,
      isActive: c.isActive,
    });
    setCountryModalOpen(true);
  };

  const handleSaveCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingCountry) {
        await apiFetch(`/api/settings/countries/${editingCountry.id}`, {
          method: 'PUT',
          body: JSON.stringify(countryForm),
        });
        onToast(`Pays « ${countryForm.name} » mis à jour.`);
      } else {
        await apiFetch('/api/settings/countries', {
          method: 'POST',
          body: JSON.stringify(countryForm),
        });
        onToast(`Pays « ${countryForm.name} » ajouté.`);
      }
      setCountryModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickUpdateCountry = async (c: Country, patch: Partial<Country>) => {
    if (!canWrite) {
      onToast('Droits insuffisants.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/settings/countries/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          isoCode: c.isoCode,
          name: c.name,
          zoneId: c.zoneId,
          shippingAllowed: patch.shippingAllowed ?? c.shippingAllowed,
          isActive: patch.isActive ?? c.isActive,
        }),
      });
      onToast(`Pays « ${c.name} » mis à jour.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  // PDF TEMPLATES
  const handleSavePdf = async () => {
    const draft = pdfDrafts[selectedPdfId];
    if (!draft) return;
    setSaving(true);
    try {
      await apiFetch(`/api/settings/pdf-templates/${draft.id}`, {
        method: 'PUT',
        body: JSON.stringify(draft),
      });
      onToast(`Modèle PDF « ${draft.name} » enregistré.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // TAXES CRUD
  const openTaxCreate = () => {
    setEditingTax(null);
    setTaxForm({ name: '', rate: 20, countryIso: 'FR', description: '', isDefault: false, isActive: true });
    setTaxModalOpen(true);
  };

  const openTaxEdit = (t: TaxRule) => {
    setEditingTax(t);
    setTaxForm({
      name: t.name,
      rate: t.rate,
      countryIso: t.countryIso,
      description: t.description,
      isDefault: t.isDefault,
      isActive: t.isActive,
    });
    setTaxModalOpen(true);
  };

  const handleSaveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingTax) {
        await apiFetch(`/api/settings/taxes/${editingTax.id}`, {
          method: 'PUT',
          body: JSON.stringify(taxForm),
        });
        onToast('Règle TVA mise à jour.');
      } else {
        await apiFetch('/api/settings/taxes', {
          method: 'POST',
          body: JSON.stringify(taxForm),
        });
        onToast('Règle TVA ajoutée.');
      }
      setTaxModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTaxActive = async (t: TaxRule) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/settings/taxes/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...t, isActive: !t.isActive }),
      });
      onToast(`TVA « ${t.name} » ${!t.isActive ? 'activée' : 'désactivée'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  // ZONES CRUD
  const openZoneCreate = () => {
    setEditingZone(null);
    setZoneForm({ name: '', countries: 'FR, BE, LU', isActive: true });
    setZoneModalOpen(true);
  };

  const openZoneEdit = (z: ShippingZone) => {
    setEditingZone(z);
    setZoneForm({ name: z.name, countries: z.countries.join(', '), isActive: z.isActive });
    setZoneModalOpen(true);
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const countries = zoneForm.countries
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);
      if (editingZone) {
        await apiFetch(`/api/settings/zones/${editingZone.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name: zoneForm.name, countries, isActive: zoneForm.isActive }),
        });
        onToast('Zone géographique mise à jour.');
      } else {
        await apiFetch('/api/settings/zones', {
          method: 'POST',
          body: JSON.stringify({ name: zoneForm.name, countries, isActive: zoneForm.isActive }),
        });
        onToast('Zone géographique ajoutée.');
      }
      setZoneModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // CARRIERS CRUD
  const handleSaveCarrier = async () => {
    if (!carrierDraft) return;
    setSaving(true);
    try {
      if (carrierDraft.id === 0) {
        await apiFetch('/api/settings/carriers', {
          method: 'POST',
          body: JSON.stringify(carrierDraft),
        });
        onToast('Nouveau transporteur créé.');
      } else {
        await apiFetch(`/api/settings/carriers/${carrierDraft.id}`, {
          method: 'PUT',
          body: JSON.stringify(carrierDraft),
        });
        onToast(`Transporteur « ${carrierDraft.name} » mis à jour.`);
      }
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // ORDER STATUSES CRUD
  const handleSaveStatus = async () => {
    if (!statusDraft) return;
    setSaving(true);
    try {
      if (statusDraft.id === 0) {
        await apiFetch('/api/settings/order-statuses', {
          method: 'POST',
          body: JSON.stringify(statusDraft),
        });
        onToast('Nouveau statut de commande créé.');
      } else {
        await apiFetch(`/api/settings/order-statuses/${statusDraft.id}`, {
          method: 'PUT',
          body: JSON.stringify(statusDraft),
        });
        onToast(`Statut « ${statusDraft.name} » enregistré.`);
      }
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // EMPLOYEES CRUD
  const openEmpCreate = () => {
    setEditingEmp(null);
    setEmpModuleSearch('');
    setShowEmpPwd(false);
    setEmpForm({
      firstName: '',
      lastName: '',
      email: '',
      roleName: 'Préparateur / Logistique',
      isSuperAdmin: false,
      isActive: true,
      requireLoginCredentials: false,
      sessionTimeoutMinutes: 480,
      newPassword: '',
      twoFactorMode: 'inherit',
      allowedIps: '',
      allowedHours: { enabled: false, start: '07:00', end: '21:00', weekdaysOnly: false },
      hiddenMenus: [],
      allowAllModules: true,
      allowedModuleCodes: [],
      permissions: buildDefaultPermissions(),
    });
    setEmpModalOpen(true);
  };

  const openEmpEdit = (emp: Employee) => {
    setEditingEmp(emp);
    setEmpModuleSearch('');
    setShowEmpPwd(false);
    const merged: EmployeePermissions = buildDefaultPermissions();
    for (const key of Object.keys(merged)) {
      if (emp.permissions && emp.permissions[key]) {
        merged[key] = { ...merged[key], ...emp.permissions[key] };
      }
    }
    setEmpForm({
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email,
      roleName: emp.roleName,
      isSuperAdmin: emp.isSuperAdmin,
      isActive: emp.isActive,
      requireLoginCredentials: Boolean(emp.requireLoginCredentials),
      sessionTimeoutMinutes: emp.sessionTimeoutMinutes || 480,
      newPassword: '',
      twoFactorMode: (emp.twoFactorMode || 'inherit') as EmployeeTwoFactorMode,
      allowedIps: emp.allowedIps || '',
      allowedHours: {
        enabled: Boolean(emp.allowedHours?.enabled),
        start: emp.allowedHours?.start || '07:00',
        end: emp.allowedHours?.end || '21:00',
        weekdaysOnly: Boolean(emp.allowedHours?.weekdaysOnly),
      },
      hiddenMenus: Array.isArray(emp.hiddenMenus) ? emp.hiddenMenus : [],
      allowAllModules: emp.allowAllModules !== false,
      allowedModuleCodes: Array.isArray(emp.allowedModuleCodes) ? emp.allowedModuleCodes : [],
      permissions: merged,
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingEmp) {
        await apiFetch(`/api/settings/employees/${editingEmp.id}`, {
          method: 'PUT',
          body: JSON.stringify(empForm),
        });
        onToast(`Employé « ${empForm.firstName} ${empForm.lastName} » mis à jour.`);
      } else {
        await apiFetch('/api/settings/employees', {
          method: 'POST',
          body: JSON.stringify(empForm),
        });
        onToast(`Employé « ${empForm.firstName} ${empForm.lastName} » créé.`);
      }
      setEmpModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEmployeeActive = async (emp: Employee) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/settings/employees/${emp.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          firstName: emp.firstName,
          lastName: emp.lastName,
          email: emp.email,
          roleName: emp.roleName,
          isSuperAdmin: emp.isSuperAdmin,
          isActive: !emp.isActive,
          permissions: emp.permissions || {},
        }),
      });
      onToast(`Compte employé ${!emp.isActive ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleSelectSimulatedEmployee = async (id: number | null) => {
    setSimulatedEmployeeId(id);
    setSimulatedEmpId(id);
    await onRefresh();
    onToast(
      id === null
        ? 'Retour au profil administrateur réel.'
        : 'Mode test de droits activé pour cet employé.'
    );
  };

  // AI SETTINGS
  const handleSaveAi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/settings/ai', {
        method: 'PUT',
        body: JSON.stringify(aiCfg),
      });
      onToast('Paramétrage IA sauvegardé.');
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const currentPdf = pdfDrafts[selectedPdfId] || data.pdfTemplates[0];
  const filteredLogs = data.employeeLogs.filter((l) => {
    if (!logSearch.trim()) return true;
    const q = logSearch.toLowerCase();
    return (
      l.employeeName.toLowerCase().includes(q) ||
      l.employeeEmail.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.resource.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  const wsCfg = (company.workspaceModulesConfig || {}) as Record<string, any>;
  const updateWs = (sectionKey: string, patch: Record<string, any>) => {
    setCompany({
      ...company,
      workspaceModulesConfig: {
        ...wsCfg,
        [sectionKey]: { ...(wsCfg[sectionKey] || {}), ...patch },
      },
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Paramétrage général du logiciel</h2>
        <p className="text-xs text-slate-500">
          8 pôles fonctionnels unifiés : Général &amp; Entreprise, Boutique &amp; Vitrine, Produits &amp; Stocks, Commandes &amp; Clients, Paiements &amp; Taxes, Livraison &amp; Transport, Conformité &amp; RGPD et Administration &amp; Système.
        </p>
      </div>

      {/* Barre d'onglets UNIFIÉE SUR UNE SEULE LIGNE : 8 pôles natifs + onglets personnalisés + modules épinglés */}
      {(() => {
        const uiCfg = data.company?.adminUiConfig;

        const dynamicSubTabLabel = (subId: SettingsTab): string => {
          switch (subId) {
            case 'languages':
              return `Langues (${data.languages.length})`;
            case 'currencies':
              return `Devises (${(data.currencies || []).filter((c) => c.isActive).length}/${(data.currencies || []).length})`;
            case 'warranties_settings':
              return `Garanties (${(data.productWarranties || []).length})`;
            case 'conditions_settings':
              return `États du produit (${(data.productConditions || []).length})`;
            case 'order_statuses':
              return `Statuts & Emails (${data.orderStatuses.length})`;
            case 'pdf':
              return `Documents PDF (${data.pdfTemplates.length})`;
            case 'shipping':
              return `Transporteurs (${data.carriers.length})`;
            case 'shipping_rules':
              return `Règles de transport (${(data.shippingRules || []).length})`;
            case 'countries':
              return `Pays & Livraison (${data.countries.length})`;
            default:
              return SETTINGS_SUBTAB_META[subId]?.defaultLabel || subId;
          }
        };

        const mpnModuleActive = Boolean(
          data.modules.find((m) => m.code === 'manufacturer_code_mpn')?.isEnabled
        );

        const getSubTabsForPillar = (pillarId: SettingsPillarId): Array<{ id: SettingsTab; label: string }> => {
          const pillar = SETTINGS_PILLARS.find((p) => p.id === pillarId);
          if (!pillar) return [];
          return pillar.subTabs
            .filter((subId) => (subId === 'mpn' ? mpnModuleActive : true))
            .map((subId) => ({
              id: subId,
              label: dynamicSubTabLabel(subId),
            }));
        };

        const activePillarId = getPillarForSettingsTab(tab);

        const unifiedSettingsTabs = buildUnifiedMenuTabs(
          'settings',
          SETTINGS_PILLARS.map((pillar) => {
            const subDefs = getSubTabsForPillar(pillar.id);
            const resolved = applyNativeSubTabConfig(
              'settings',
              pillar.id,
              subDefs,
              uiCfg,
              pillar.id === 'back_office_admin' ? { alwaysVisibleIds: ['admin_visual'] } : undefined
            );
            return {
              id: pillar.id,
              label: pillar.label,
              target: (resolved[0]?.id || pillar.defaultTab) as SettingsTab,
              isActive: !inlineExtraTabId && activePillarId === pillar.id,
            };
          }),
          uiCfg,
          getAttachedTabModules(data.modules || [], 'settings', uiCfg),
          { alwaysVisibleIds: ['back_office_admin'] }
        );

        const activeExtra = inlineExtraTabId
          ? unifiedSettingsTabs.find((x) => x.kind !== 'native' && x.id === inlineExtraTabId) || null
          : null;

        const hideHorizontalTabs = uiCfg?.navigationMode === 'sidebar_submenus';

        const renderSubBar = (
          parentId: SettingsPillarId,
          items: Array<{ id: SettingsTab; label: string }>,
          opts?: { alwaysVisibleIds?: string[] }
        ) => {
          const resolvedSubs = applyNativeSubTabConfig('settings', parentId, items, uiCfg, opts);
          const currentSub = resolvedSubs.find((s) => s.id === tab);
          const parentTabLabel =
            unifiedSettingsTabs.find((t) => t.kind === 'native' && t.id === parentId)?.label || '';
          const meta = SETTINGS_SUBTAB_META[tab];

          const scopePresentation = (() => {
            switch (meta?.scope) {
              case 'admin_and_frontend':
                return {
                  badge: 'Admin ↔ Boutique (Front-end)',
                  cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
                  icon: <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />,
                };
              case 'frontend':
                return {
                  badge: 'Boutique (Front-end)',
                  cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
                  icon: <Store className="w-3.5 h-3.5 shrink-0" />,
                };
              case 'system':
                return {
                  badge: 'Système & Serveur',
                  cls: 'bg-amber-50 text-amber-800 border-amber-200',
                  icon: <Server className="w-3.5 h-3.5 shrink-0" />,
                };
              default:
                return {
                  badge: 'Back-Office Admin',
                  cls: 'bg-slate-100 text-slate-700 border-slate-300',
                  icon: <Sliders className="w-3.5 h-3.5 shrink-0" />,
                };
            }
          })();

          return (
            <div className="space-y-2.5">
              {!hideHorizontalTabs && (
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-2 rounded-lg border border-slate-200">
                  {resolvedSubs.map((sub) => {
                    const isAct = tab === sub.id;
                    const pres = getSubTabButtonPresentation(isAct, {
                      bgColor: sub.bgColor,
                      textColor: sub.textColor,
                    });
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          setInlineExtraTabId(null);
                          setTab(sub.id);
                        }}
                        className={pres.className}
                        style={pres.style}
                      >
                        {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                        <span>{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentSub && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200/90 shadow-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span>Paramétrage</span>
                      <span>›</span>
                      <span className="font-semibold text-blue-700">{parentTabLabel}</span>
                      <span>›</span>
                      <span className="font-bold text-slate-900">{currentSub.label}</span>
                    </div>
                    <span className="hidden sm:inline text-slate-300">|</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${scopePresentation.cls}`}
                    >
                      {scopePresentation.icon}
                      <span>{scopePresentation.badge}</span>
                    </span>
                    {meta?.impactSummary && (
                      <span className="text-[11px] text-slate-600 leading-snug">
                        {meta.impactSummary}
                      </span>
                    )}
                  </div>

                  {meta?.relatedLinks && meta.relatedLinks.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {meta.relatedLinks.map((link, idx) => (
                        <button
                          key={`${tab}-rel-${idx}`}
                          type="button"
                          onClick={() => {
                            if (link.openStorefront) {
                              onOpenStorefront();
                            } else if (link.targetTab) {
                              setInlineExtraTabId(null);
                              setTab(link.targetTab);
                            } else if (link.workspaceTarget && onNavigateWorkspace) {
                              onNavigateWorkspace(link.workspaceTarget);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-200 transition-colors cursor-pointer"
                        >
                          {link.openStorefront ? (
                            <Store className="w-3 h-3 shrink-0" />
                          ) : (
                            <ArrowRight className="w-3 h-3 shrink-0" />
                          )}
                          <span>{link.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        };

        return (
          <>
            {!hideHorizontalTabs && (
              <div className="bg-slate-100/90 border border-slate-200 rounded-lg p-1.5 flex items-center gap-1.5 overflow-x-auto">
                {unifiedSettingsTabs.map((item) => {
                  const isAct =
                    item.kind === 'native' ? item.isActive : activeExtra?.id === item.id;
                  const pres = getTabButtonPresentation(isAct, {
                    bgColor: item.bgColor,
                    textColor: item.textColor,
                  });
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.kind === 'native') {
                          setInlineExtraTabId(null);
                          setTab(item.target);
                        } else {
                          setInlineExtraTabId(item.id);
                        }
                      }}
                      className={pres.className}
                      style={pres.style}
                    >
                      {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeExtra ? (
              <CustomTabContentPanel
                menuId="settings"
                customTab={activeExtra.kind === 'custom' ? activeExtra.customTab : null}
                pinnedModule={
                  activeExtra.kind === 'pinned_module'
                    ? { module: activeExtra.module, label: activeExtra.label }
                    : null
                }
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                canWrite={canWrite}
              />
            ) : (
              renderSubBar(
                activePillarId,
                getSubTabsForPillar(activePillarId),
                activePillarId === 'back_office_admin' ? { alwaysVisibleIds: ['admin_visual'] } : undefined
              )
            )}
          </>
        );
      })()}

      {/* CONTENU DU SOUS-ONGLET ACTIF + SOUS-ONGLETS DE MODULES RATTACHÉS */}
      {!inlineExtraTabId && (
      <AttachedSubTabsHost
        menuId="settings"
        parentTabKey={getPillarForSettingsTab(tab)}
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
        canWrite={canWrite}
      >
      {tab === 'currencies' && (
        <CurrenciesSettingsPanel
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      )}
      {tab === 'warranties_settings' && (
        <WarrantiesSettingsPanel
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      )}
      {tab === 'conditions_settings' && (
        <ProductConditionsSettingsPanel
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      )}
      {tab === 'required_product_fields' && (
        <ProductRequiredFieldsSettingsTab
          config={company.productRequiredFieldsConfig}
          onChange={(next) =>
            setCompany((prev) => ({
              ...prev,
              productRequiredFieldsConfig: next,
            }))
          }
          canWrite={canWrite}
        />
      )}
      {tab === 'software_updates' && (
        <GithubUpdaterPanel
          canWrite={canWrite}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}
      {tab === 'scale_ops' && (
        <EnterpriseScaleCenterView
          data={data}
          canWrite={canWrite}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}
      {tab === 'system_backup' && (
        <SystemBackupModulePanel
          canWrite={canWrite}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}
      {tab === 'ftp_manager' && (
        <FtpFileManagerPanel
          canWrite={canWrite}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}
      {tab === 'server_runtime' && (
        <ServerPhpInfoPanel
          canWrite={canWrite}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {/* DELAIS & LOGOS STOCK (dans Livraisons et Transporteurs) */}
      {tab === 'delivery_badges' && (
        <CatalogView
          data={data}
          forcedTab="delivery_badges"
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      )}

      {/* REGLAGES VISUEL ADMIN & MENUS ADMIN */}
      {tab === 'admin_visual' && (
        <AdminVisualSettingsTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      )}

      {/* RÉFÉRENCES SKU & DROIT D'ÉDITION SKU FOURNISSEUR (dans Produits & Stocks) */}
      {tab === 'sku_settings' && (
        <SkuSettingsTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          onNavigateTab={setTab}
        />
      )}

      {/* CODES EAN-13 ANTI-CONCURRENCE (dans Produits & Stocks) */}
      {tab === 'ean13' && (
        <Ean13SettingsTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      )}

      {/* REGLES CODE FABRICANT MPN (visible uniquement si le module manufacturer_code_mpn est actif) */}
      {tab === 'mpn' && (
        data.modules.find((m) => m.code === 'manufacturer_code_mpn')?.isEnabled ? (
          <MpnSettingsTab
            data={data}
            onRefresh={onRefresh}
            onToast={onToast}
            canWrite={canWrite}
          />
        ) : (
          <div className="bg-white border border-amber-200 rounded-lg p-6 text-sm text-amber-900">
            Le module « Gestion Code Fabricant (MPN) & Export Marketplaces » est actuellement désactivé. Activez-le depuis le menu Modules pour afficher et configurer les règles MPN.
          </div>
        )
      )}

      {/* STOCK CHEZ MARKETPLACES (dans Back office admin) */}
      {tab === 'marketplace_stock' && (() => {
        const mpCfg: MarketplaceStockConfig = {
          enabled: company.marketplaceStockConfig?.enabled ?? true,
          autoDeductOnMarketplaceOrder: company.marketplaceStockConfig?.autoDeductOnMarketplaceOrder ?? true,
          fallbackSourceWhenZero: company.marketplaceStockConfig?.fallbackSourceWhenZero ?? 'supplier_virtual',
          lowStockAlertThreshold: company.marketplaceStockConfig?.lowStockAlertThreshold ?? 5,
          matchByFamily: company.marketplaceStockConfig?.matchByFamily ?? true,
          autoRestoreOnCancelOrRefund: company.marketplaceStockConfig?.autoRestoreOnCancelOrRefund ?? true,
        };
        const updateMpCfg = (patch: Partial<MarketplaceStockConfig>) => {
          setCompany({
            ...company,
            marketplaceStockConfig: { ...mpCfg, ...patch },
          });
        };

        const inventoryRows: {
          productId: number;
          productName: string;
          sku: string;
          variantLabel?: string;
          marketplaceCode: string;
          quantity: number;
          warehouseLabel?: string;
        }[] = [];
        for (const p of data.products) {
          for (const entry of p.marketplaceStocks || []) {
            inventoryRows.push({
              productId: p.id,
              productName: p.name,
              sku: p.sku,
              marketplaceCode: entry.marketplaceCode,
              quantity: Number(entry.quantity || 0),
              warehouseLabel: entry.warehouseLabel,
            });
          }
          for (const v of p.variants || []) {
            for (const entry of v.marketplaceStocks || []) {
              inventoryRows.push({
                productId: p.id,
                productName: p.name,
                sku: v.sku || p.sku,
                variantLabel: v.label,
                marketplaceCode: entry.marketplaceCode,
                quantity: Number(entry.quantity || 0),
                warehouseLabel: entry.warehouseLabel,
              });
            }
          }
        }

        return (
          <div className="space-y-6 max-w-5xl">
            <form onSubmit={(e) => handleSaveCompany(e)} className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Store className="w-4 h-4 text-blue-700" />
                    <span>Gestion globale du « Stock chez Marketplaces » (FBA, Octopia, Fnac…)</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configurez la déduction automatique du stock déposé chez les marketplaces lors de l’import de commandes, le comportement à rupture et la recréditation en cas d’annulation.
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mpCfg.enabled}
                    onChange={(e) => updateMpCfg({ enabled: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Activer la gestion du Stock chez Marketplaces</div>
                    <p className="text-slate-600 mt-0.5">
                      Permet de renseigner manuellement un stock dédié par marketplace (Amazon FBA, Cdiscount Octopia, Fnac, etc.) sur chaque produit et déclinaison.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mpCfg.autoDeductOnMarketplaceOrder}
                    onChange={(e) => updateMpCfg({ autoDeductOnMarketplaceOrder: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Déduire automatiquement le stock marketplace sur commande importée</div>
                    <p className="text-slate-600 mt-0.5">
                      Lorsqu’une commande provient d’une marketplace et qu’un stock marketplace correspondant existe pour le produit ou sa déclinaison, la quantité vendue est déduite automatiquement.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mpCfg.matchByFamily}
                    onChange={(e) => updateMpCfg({ matchByFamily: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Regrouper par famille de marketplace (ex : Amazon FR / DE / EU FBA)</div>
                    <p className="text-slate-600 mt-0.5">
                      Si activé, un stock déclaré sur « Amazon » correspondra aussi aux commandes importées d’Amazon FR, DE, ES ou IT.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mpCfg.autoRestoreOnCancelOrRefund}
                    onChange={(e) => updateMpCfg({ autoRestoreOnCancelOrRefund: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Recréditer automatiquement le stock marketplace en cas d’annulation ou de remboursement</div>
                    <p className="text-slate-600 mt-0.5">
                      Restaure les unités déduites dans le stock de la marketplace concernée si la commande passe en statut Annulée ou Remboursée.
                    </p>
                  </div>
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="p-3.5 rounded-md border border-slate-200 bg-white">
                    <label className="block font-semibold text-slate-900 mb-1">
                      Bascule lorsque le stock marketplace atteint 0
                    </label>
                    <select
                      value={mpCfg.fallbackSourceWhenZero}
                      onChange={(e) =>
                        updateMpCfg({
                          fallbackSourceWhenZero: e.target.value as MarketplaceStockConfig['fallbackSourceWhenZero'],
                        })
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="supplier_virtual">Basculer sur le stock virtuel fournisseur</option>
                      <option value="internal">Basculer sur le stock interne dépôt</option>
                      <option value="alert_only">Conserver en rupture + alerte manuelle uniquement</option>
                    </select>
                  </div>

                  <div className="p-3.5 rounded-md border border-slate-200 bg-white">
                    <label className="block font-semibold text-slate-900 mb-1">
                      Seuil d’alerte stock faible marketplace (unités)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={mpCfg.lowStockAlertThreshold}
                      onChange={(e) =>
                        updateMpCfg({ lowStockAlertThreshold: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-32 px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
              </div>
            </form>

            {/* Inventaire en direct des produits & déclinaisons en stock chez Marketplaces */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    Inventaire actuel chez les Marketplaces ({inventoryRows.length} entrée{inventoryRows.length > 1 ? 's' : ''})
                  </h4>
                  <p className="text-xs text-slate-500">
                    Pour modifier ces quantités, ouvrez la fiche produit dans <strong>Catalogue &gt; Fournisseurs &amp; Stock</strong> ou sur chaque déclinaison.
                  </p>
                </div>
              </div>
              {inventoryRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Aucun produit ou déclinaison ne possède encore de stock déclaré chez une marketplace.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2.5 px-4">Produit / Déclinaison</th>
                        <th className="py-2.5 px-4">SKU</th>
                        <th className="py-2.5 px-4">Marketplace</th>
                        <th className="py-2.5 px-4">Entrepôt / Libellé</th>
                        <th className="py-2.5 px-4 text-right">Quantité restante</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inventoryRows.map((row, idx) => {
                        const meta = getMarketplaceVisualMeta(row.marketplaceCode);
                        const isLow = row.quantity <= mpCfg.lowStockAlertThreshold;
                        return (
                          <tr key={`${row.productId}-${row.sku}-${row.marketplaceCode}-${idx}`} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4">
                              <a
                                href={`/?editProduct=${row.productId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-blue-700 hover:underline"
                              >
                                {row.productName}
                              </a>
                              {row.variantLabel && (
                                <div className="text-[11px] text-slate-500">Déclinaison : {row.variantLabel}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-slate-600">{row.sku}</td>
                            <td className="py-2.5 px-4">
                              <span
                                style={{
                                  backgroundColor: meta.bgColor,
                                  color: meta.textColor,
                                  borderColor: meta.borderColor,
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold"
                              >
                                <Store className="w-3 h-3" />
                                <span>{meta.name}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">{row.warehouseLabel || '—'}</td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold">
                              <span
                                className={`px-2 py-0.5 rounded border ${
                                  row.quantity === 0
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : isLow
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {row.quantity}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* PARAMETRES CLIENTS & MOTS DE PASSE */}
      {tab === 'customers_settings' && (() => {
        const defaultVerifSubject = 'Confirmez votre adresse email — {shop_name}';
        const defaultVerifBody =
          'Bonjour {first_name},\n\nMerci d’avoir créé votre compte client sur {shop_name}.\n\nPour sécuriser votre compte et être certain de bien recevoir vos confirmations de commande, factures et suivis de colis, confirmez votre adresse email en cliquant sur le bouton ci-dessous ou en saisissant le code : {verification_code} (valable {expiry_minutes} minutes).\n\nVous serez automatiquement redirigé vers votre panier / espace client.\n\nÀ très vite,\nL’équipe {shop_name}';
        const defaultVerifBtn = 'Confirmer mon email et accéder à mon panier';

        const authCfg = {
          requirePasswordOnStorefront: company.customerAuthConfig?.requirePasswordOnStorefront ?? true,
          allowGuestCheckout: company.customerAuthConfig?.allowGuestCheckout ?? true,
          allowSelfRegistration: company.customerAuthConfig?.allowSelfRegistration ?? true,
          sendWelcomeEmailWithPassword: company.customerAuthConfig?.sendWelcomeEmailWithPassword ?? true,
          minPasswordLength: company.customerAuthConfig?.minPasswordLength ?? 8,
          emailVerificationMode: company.customerAuthConfig?.emailVerificationMode ?? 'non_blocking',
          requireEmailConfirmationField: company.customerAuthConfig?.requireEmailConfirmationField ?? true,
          enableEmailTypoSuggestions: company.customerAuthConfig?.enableEmailTypoSuggestions ?? true,
          showPasswordVisibilityToggle: company.customerAuthConfig?.showPasswordVisibilityToggle ?? true,
          verificationCodeExpiryMinutes: company.customerAuthConfig?.verificationCodeExpiryMinutes ?? 20,
          verificationRedirectTarget: company.customerAuthConfig?.verificationRedirectTarget ?? 'cart',
          verificationEmailSubject: company.customerAuthConfig?.verificationEmailSubject || defaultVerifSubject,
          verificationEmailBody: company.customerAuthConfig?.verificationEmailBody || defaultVerifBody,
          verificationEmailButtonLabel: company.customerAuthConfig?.verificationEmailButtonLabel || defaultVerifBtn,
        };
        const updateAuthCfg = (patch: Partial<typeof authCfg>) => {
          setCompany({
            ...company,
            customerAuthConfig: { ...authCfg, ...patch },
          });
        };
        const shopPreviewName = company.tradeName || company.companyName || 'Ma Boutique';
        const renderPreviewText = (tpl: string) =>
          tpl
            .replace(/\{first_name\}/g, 'Claire')
            .replace(/\{last_name\}/g, 'Moreau')
            .replace(/\{email\}/g, 'claire.moreau@email.fr')
            .replace(/\{shop_name\}/g, shopPreviewName)
            .replace(/\{verification_code\}/g, '482915')
            .replace(/\{verification_link\}/g, 'https://votre-boutique.fr/?verify_email=exemple')
            .replace(/\{expiry_minutes\}/g, String(authCfg.verificationCodeExpiryMinutes));

        return (
          <form onSubmit={(e) => handleSaveCompany(e)} className="bg-white border border-slate-200 rounded-lg p-5 space-y-6 max-w-4xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-700" />
                  <span>Paramètres des comptes clients, authentification &amp; vérification d’email</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configurez l’authentification Vitrine, la protection anti-faute de frappe, le mode de confirmation d’adresse email et le modèle d’email envoyé au client.
                </p>
              </div>
            </div>

            {/* 1. Paramètres généraux d'authentification */}
            <div className="space-y-3 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                1. Règles générales des comptes clients
              </div>
              <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authCfg.requirePasswordOnStorefront}
                  onChange={(e) => updateAuthCfg({ requirePasswordOnStorefront: e.target.checked })}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900">
                    Activer le système de mot de passe client sur le Site Vitrine
                  </div>
                  <p className="text-slate-600 mt-0.5">
                    Si activé, les clients ayant un mot de passe défini doivent le saisir pour accéder à leur espace « Mon Compte » et leurs téléchargements. Si désactivé, l’accès se fait uniquement par adresse email.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authCfg.allowGuestCheckout}
                  onChange={(e) => updateAuthCfg({ allowGuestCheckout: e.target.checked })}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900">Autoriser la commande en mode Invité (sans créer de compte)</div>
                  <p className="text-slate-600 mt-0.5">
                    Permet aux acheteurs de finaliser rapidement leur panier sans créer de mot de passe.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authCfg.allowSelfRegistration}
                  onChange={(e) => updateAuthCfg({ allowSelfRegistration: e.target.checked })}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900">Autoriser la création de compte libre sur la boutique</div>
                  <p className="text-slate-600 mt-0.5">
                    Affiche l’onglet « Créer un compte client » dans l’espace Mon Compte et lors du passage de commande.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authCfg.sendWelcomeEmailWithPassword}
                  onChange={(e) => updateAuthCfg({ sendWelcomeEmailWithPassword: e.target.checked })}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900">Proposer par défaut l’envoi du mot de passe par email lors d’une création Admin</div>
                  <p className="text-slate-600 mt-0.5">
                    Lorsque vous créez ou réinitialisez un mot de passe client depuis le Back-Office, journalise automatiquement l’envoi par email au client.
                  </p>
                </div>
              </label>

              <div className="p-3.5 rounded-md border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900">Longueur minimale des mots de passe clients</div>
                  <div className="text-slate-500">Recommandé : 8 caractères minimum (hachage scrypt sécurisé côté serveur).</div>
                </div>
                <input
                  type="number"
                  min={6}
                  max={32}
                  value={authCfg.minPasswordLength}
                  onChange={(e) => updateAuthCfg({ minPasswordLength: Math.max(6, Math.min(32, Number(e.target.value) || 8)) })}
                  className="w-24 px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            {/* 2. Mode de vérification d'email & protections anti-erreur */}
            <div className="space-y-3.5 text-xs pt-4 border-t border-slate-200">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Shield className="w-4 h-4 text-emerald-600" />
                <span>2. Vérification d’adresse email &amp; anti-erreur (Création de compte)</span>
              </div>
              <p className="text-slate-600">
                Choisissez comment éviter les fautes de frappe d’adresse email ou de mot de passe sans faire fuir vos clients lors du passage de commande.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(
                  [
                    {
                      id: 'non_blocking' as const,
                      badge: 'Recommandé · Meilleure conversion',
                      badgeColor: 'bg-emerald-100 text-emerald-800',
                      title: 'Confirmation non bloquante',
                      desc: 'Le client commande sans friction. Un email de confirmation avec lien (redirection panier/compte) lui est envoyé aussitôt en parallèle.',
                    },
                    {
                      id: 'otp_blocking' as const,
                      badge: 'Style Amazon / AliExpress',
                      badgeColor: 'bg-blue-100 text-blue-800',
                      title: 'Code rapide à 6 chiffres sur place',
                      desc: 'Envoie un code à 6 chiffres saisi directement dans le panier avant paiement. Le client ne quitte jamais sa commande.',
                    },
                    {
                      id: 'link_blocking' as const,
                      badge: 'Contrôle strict',
                      badgeColor: 'bg-amber-100 text-amber-800',
                      title: 'Lien obligatoire par email',
                      desc: 'Le client doit cliquer sur le lien reçu par email avant de valider. Le clic le ramène automatiquement sur son panier conservé.',
                    },
                  ]
                ).map((modeOption) => {
                  const selected = authCfg.emailVerificationMode === modeOption.id;
                  return (
                    <button
                      key={modeOption.id}
                      type="button"
                      onClick={() => updateAuthCfg({ emailVerificationMode: modeOption.id })}
                      className={`text-left p-3.5 rounded-lg border-2 transition cursor-pointer flex flex-col justify-between gap-2 ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${modeOption.badgeColor}`}>
                            {modeOption.badge}
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                              selected ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" />}
                          </span>
                        </div>
                        <div className="font-bold text-slate-900">{modeOption.title}</div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{modeOption.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Protections anti-erreur dans le formulaire */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authCfg.requireEmailConfirmationField}
                    onChange={(e) => updateAuthCfg({ requireEmailConfirmationField: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Champ « Confirmer l’email »</div>
                    <p className="text-[11px] text-slate-600 mt-0.5">Demande de saisir l’email une 2ᵉ fois pour bloquer toute faute de frappe.</p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authCfg.enableEmailTypoSuggestions}
                    onChange={(e) => updateAuthCfg({ enableEmailTypoSuggestions: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Correction auto des fautes</div>
                    <p className="text-[11px] text-slate-600 mt-0.5">Détecte gmial.com, hotmal.fr, yaho.fr, outlok.com… avec correction en 1 clic.</p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-200 bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={authCfg.showPasswordVisibilityToggle}
                    onChange={(e) => updateAuthCfg({ showPasswordVisibilityToggle: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Bouton « Œil » mot de passe</div>
                    <p className="text-[11px] text-slate-600 mt-0.5">Permet au client de vérifier visuellement son mot de passe avant de valider.</p>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-md border border-slate-200 bg-white flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">Redirection après clic sur le lien reçu par email</div>
                    <div className="text-[11px] text-slate-500">Page ouverte côté vitrine dès que le client valide son email.</div>
                  </div>
                  <select
                    value={authCfg.verificationRedirectTarget}
                    onChange={(e) =>
                      updateAuthCfg({
                        verificationRedirectTarget: e.target.value === 'account' ? 'account' : 'cart',
                      })
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white"
                  >
                    <option value="cart">Panier &amp; Commande (recommandé)</option>
                    <option value="account">Espace Mon Compte</option>
                  </select>
                </div>

                <div className="p-3 rounded-md border border-slate-200 bg-white flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">Validité du code / lien (minutes)</div>
                    <div className="text-[11px] text-slate-500">Durée avant expiration de sécurité (5 à 120 min).</div>
                  </div>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={authCfg.verificationCodeExpiryMinutes}
                    onChange={(e) =>
                      updateAuthCfg({
                        verificationCodeExpiryMinutes: Math.max(5, Math.min(120, Number(e.target.value) || 20)),
                      })
                    }
                    className="w-24 px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>

            {/* 3. Modèle d'email spécial de confirmation de compte */}
            <div className="space-y-3.5 text-xs pt-4 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Mail className="w-4 h-4 text-indigo-600" />
                  <span>3. Email spécial de confirmation de compte (personnalisable)</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateAuthCfg({
                      verificationEmailSubject: defaultVerifSubject,
                      verificationEmailBody: defaultVerifBody,
                      verificationEmailButtonLabel: defaultVerifBtn,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Réinitialiser le modèle par défaut</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">Objet de l’email</label>
                    <input
                      type="text"
                      value={authCfg.verificationEmailSubject}
                      onChange={(e) => updateAuthCfg({ verificationEmailSubject: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                      placeholder={defaultVerifSubject}
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-800 mb-1">Texte du bouton de confirmation</label>
                    <input
                      type="text"
                      value={authCfg.verificationEmailButtonLabel}
                      onChange={(e) => updateAuthCfg({ verificationEmailButtonLabel: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                      placeholder={defaultVerifBtn}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-800">Contenu du message</label>
                      <span className="text-[10px] text-slate-500">Cliquez sur une variable pour l’insérer</span>
                    </div>
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {[
                        '{first_name}',
                        '{last_name}',
                        '{email}',
                        '{shop_name}',
                        '{verification_code}',
                        '{verification_link}',
                        '{expiry_minutes}',
                      ].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            updateAuthCfg({
                              verificationEmailBody: `${authCfg.verificationEmailBody}${authCfg.verificationEmailBody.endsWith(' ') || !authCfg.verificationEmailBody ? '' : ' '}${v}`,
                            })
                          }
                          className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-mono text-[10px] font-semibold cursor-pointer"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={7}
                      value={authCfg.verificationEmailBody}
                      onChange={(e) => updateAuthCfg({ verificationEmailBody: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-sans leading-relaxed"
                    />
                  </div>
                </div>

                {/* Aperçu visuel en direct */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2.5 bg-slate-900 text-white text-[11px] font-semibold flex items-center justify-between">
                    <span>Aperçu de l’email reçu par le client</span>
                    <span className="text-[10px] text-slate-300">
                      Redirection : {authCfg.verificationRedirectTarget === 'cart' ? 'Panier' : 'Mon Compte'}
                    </span>
                  </div>
                  <div className="p-4 space-y-3 bg-white flex-1">
                    <div className="border-b border-slate-200 pb-2 space-y-0.5">
                      <div className="text-[11px] text-slate-500">
                        De : <strong className="text-slate-800">{shopPreviewName}</strong> ({company.email || 'contact@boutique.fr'})
                      </div>
                      <div className="text-xs font-bold text-slate-900">
                        Objet : {renderPreviewText(authCfg.verificationEmailSubject)}
                      </div>
                    </div>
                    <div className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                      {renderPreviewText(authCfg.verificationEmailBody)}
                    </div>
                    <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-center space-y-2">
                      <div className="text-[10px] uppercase tracking-wider font-bold text-indigo-700">
                        Code de vérification à 6 chiffres
                      </div>
                      <div className="text-xl font-mono font-extrabold tracking-[0.25em] text-indigo-950">
                        482915
                      </div>
                      <div className="pt-1">
                        <span className="inline-block px-4 py-2 rounded-md bg-indigo-700 text-white text-xs font-bold shadow-xs">
                          {renderPreviewText(authCfg.verificationEmailButtonLabel)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </form>
        );
      })()}

      {/* VITRINE, 55 THEMES (DONT 10 MARKETPLACES) & CMS */}
      {tab === 'storefront_builder' && (
        <StorefrontCmsBuilderView
          data={data}
          onRefresh={onRefresh}
          onToast={(msg, type) => onToast(msg, type === 'error' ? 'error' : 'success')}
          onRequestDelete={requestDelete}
          onOpenStorefront={onOpenStorefront}
          canWrite={canWrite}
          canDelete={canDelete}
          roleName={data.currentEmployee?.roleName || 'Administrateur'}
        />
      )}

      {/* MENUS, MEGA-MENUS & FILTRES BOUTIQUE */}
      {tab === 'storefront_menus_filters' && (
        <StorefrontMenusFiltersConfigPanel
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      )}

      {/* 1. SOCIETE & LOGOS */}
      {tab === 'company' && (
        <form onSubmit={(e) => handleSaveCompany(e)} className="bg-white border border-slate-200 rounded-lg p-6 space-y-6 max-w-4xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Raison sociale</label>
              <input type="text" value={company.companyName} onChange={(e) => setCompany({ ...company, companyName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nom commercial / Enseigne</label>
              <input type="text" value={company.tradeName} onChange={(e) => setCompany({ ...company, tradeName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SIRET</label>
              <input type="text" value={company.siret} onChange={(e) => setCompany({ ...company, siret: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">N° TVA Intracommunautaire</label>
              <input type="text" value={company.vatNumber} onChange={(e) => setCompany({ ...company, vatNumber: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Adresse du siège / Dépôt</label>
              <input type="text" value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Code postal & Ville</label>
              <div className="flex gap-2">
                <input type="text" value={company.postalCode} onChange={(e) => setCompany({ ...company, postalCode: e.target.value })} className="w-28 px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                <input type="text" value={company.city} onChange={(e) => setCompany({ ...company, city: e.target.value })} className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email de contact & SAV</label>
              <input type="email" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
              <input type="text" value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Devise & Fuseau horaire</label>
              <div className="flex gap-2">
                <select value={company.currency} onChange={(e) => setCompany({ ...company, currency: e.target.value })} className="w-28 px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
                <input type="text" value={company.timezone} onChange={(e) => setCompany({ ...company, timezone: e.target.value })} className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
              </div>
            </div>
          </div>

          {/* LOGOS SITE VITRINE & DOCUMENTS PDF */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="border border-slate-200 rounded-md p-4 space-y-3 bg-slate-50/60">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">Logo Vitrine / Site client</h4>
                  <p className="text-[11px] text-slate-500">Affiché sur la boutique front-office et le menu latéral.</p>
                </div>
                {company.storefrontLogoUrl && (
                  <button
                    type="button"
                    onClick={() => setCompany({ ...company, storefrontLogoUrl: '' })}
                    className="text-[11px] text-red-600 hover:underline cursor-pointer"
                  >
                    Retirer
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {company.storefrontLogoUrl ? (
                    <img src={company.storefrontLogoUrl} alt="Logo vitrine" className="max-w-full max-h-full object-contain p-1" />
                  ) : (
                    <span className="text-[10px] text-slate-400">Aucun</span>
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <input
                    type="text"
                    value={company.storefrontLogoUrl || ''}
                    onChange={(e) => setCompany({ ...company, storefrontLogoUrl: e.target.value })}
                    placeholder="URL logo vitrine ou importer un fichier..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Importer PNG / JPG</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readImageFile(f, (url) => setCompany({ ...company, storefrontLogoUrl: url }), (m) => onToast(m, 'error'));
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md p-4 space-y-3 bg-slate-50/60">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">Logo Factures & Documents PDF</h4>
                  <p className="text-[11px] text-slate-500">Utilisé dans les factures, bons de livraison et avoirs.</p>
                </div>
                {company.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setCompany({ ...company, logoUrl: '' })}
                    className="text-[11px] text-red-600 hover:underline cursor-pointer"
                  >
                    Retirer
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {company.logoUrl ? (
                    <img src={company.logoUrl} alt="Logo PDF" className="max-w-full max-h-full object-contain p-1" />
                  ) : (
                    <span className="text-[10px] text-slate-400">Aucun</span>
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <input
                    type="text"
                    value={company.logoUrl || ''}
                    onChange={(e) => setCompany({ ...company, logoUrl: e.target.value })}
                    placeholder="URL logo documents PDF ou importer..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Importer PNG / JPG</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readImageFile(f, (url) => setCompany({ ...company, logoUrl: url }), (m) => onToast(m, 'error'));
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Favicon navigateur (Admin & Site Vitrine) */}
          <div className="border border-slate-200 rounded-md p-4 space-y-3 bg-slate-50/60">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold text-slate-900">Favicon du site (onglet navigateur Admin & Vitrine)</h4>
                <p className="text-[11px] text-slate-500">Format PNG, JPG, WebP ou ICO (carré 32×32 ou 64×64 px recommandé, SVG bloqué par sécurité).</p>
              </div>
              {company.faviconUrl && (
                <button
                  type="button"
                  onClick={() => setCompany({ ...company, faviconUrl: '' })}
                  className="text-[11px] text-red-600 hover:underline cursor-pointer"
                >
                  Retirer
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                {company.faviconUrl ? (
                  <img src={company.faviconUrl} alt="Favicon" className="w-8 h-8 object-contain" />
                ) : (
                  <span className="text-[10px] text-slate-400">ICO</span>
                )}
              </div>
              <div className="flex-1 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={company.faviconUrl || ''}
                  onChange={(e) => setCompany({ ...company, faviconUrl: e.target.value })}
                  placeholder="URL favicon ou importer un fichier..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                />
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importer Favicon</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/x-icon,.ico"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readImageFile(f, (url) => setCompany({ ...company, faviconUrl: url }), (m) => onToast(m, 'error'));
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        </form>
      )}
      {tab === 'company' && (
        <div className="max-w-5xl">
          <CompanyDocVaultSection
            data={data}
            onRefresh={onRefresh}
            onToast={onToast}
            requestDelete={requestDelete}
            canWrite={canWrite}
            canDelete={canDelete}
          />
        </div>
      )}

      {/* 2. LANGUES */}
      {tab === 'languages' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-5xl">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Langues du site et du catalogue produits ({data.languages.length})</h3>
              <p className="text-xs text-slate-500">
                Cliquez sur le statut pour activer/désactiver une langue, modifiez son nom ou son code ISO, définissez la langue par défaut ou ajoutez de nouvelles langues.
              </p>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={openLangCreate}
                className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle langue</span>
              </button>
            )}
          </div>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Ordre</th>
                <th className="py-2.5 px-4">Code ISO</th>
                <th className="py-2.5 px-4">Langue</th>
                <th className="py-2.5 px-4">Nom natif</th>
                <th className="py-2.5 px-4">Statut (cliquer pour basculer)</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.languages.map((lang) => (
                <tr key={lang.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs text-slate-500">{lang.sortOrder}</td>
                  <td className="py-3 px-4 font-mono text-xs font-bold uppercase text-slate-700">{lang.isoCode}</td>
                  <td className="py-3 px-4 font-medium text-slate-900">
                    {lang.name}
                    {lang.isDefault && (
                      <span className="ml-2 px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-[11px] font-semibold">
                        Par défaut
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{lang.nativeName}</td>
                  <td className="py-3 px-4 text-xs">
                    <button
                      type="button"
                      disabled={!canWrite || lang.isDefault}
                      onClick={() => handleToggleLang(lang.id, { isActive: !lang.isActive })}
                      title={lang.isDefault ? 'La langue par défaut reste toujours active' : 'Cliquer pour activer ou désactiver'}
                      className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                        lang.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                      } ${!canWrite || lang.isDefault ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      {lang.isActive ? 'Activée' : 'Désactivée'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right text-xs">
                    <div className="inline-flex items-center gap-2">
                      {!lang.isDefault && canWrite && (
                        <button
                          type="button"
                          onClick={() => handleToggleLang(lang.id, { isDefault: true })}
                          className="px-2 py-1 border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded font-medium cursor-pointer"
                        >
                          Par défaut
                        </button>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openLangEdit(lang)}
                          className="px-2 py-1 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Modifier</span>
                        </button>
                      )}
                      {!lang.isDefault && (
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: `Supprimer la langue « ${lang.name} » ?`,
                              itemName: `${lang.name} (${lang.isoCode.toUpperCase()})`,
                              description: 'Cette langue ne sera plus disponible dans le sélecteur de la boutique ni dans les fiches produits.',
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/settings/languages/${lang.id}`, { method: 'DELETE' });
                                onToast(`Langue « ${lang.name} » supprimée.`);
                                await onRefresh();
                              },
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Supprimer cette langue"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. PAYS & LIVRAISON */}
      {tab === 'countries' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-700" />
                <span>Pays acceptés / refusés à la livraison ({data.countries.length})</span>
              </h3>
              <p className="text-xs text-slate-500">
                Activez ou désactivez chaque pays, autorisez ou bloquez la livraison par zone et ajoutez librement de nouveaux pays.
              </p>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={openCountryCreate}
                className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau pays</span>
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">ISO</th>
                  <th className="py-2.5 px-4">Pays</th>
                  <th className="py-2.5 px-4">Zone tarifaire</th>
                  <th className="py-2.5 px-4">Livraison</th>
                  <th className="py-2.5 px-4">Statut pays</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.countries.map((c) => {
                  const zone = data.shippingZones.find((z) => z.id === c.zoneId);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-xs font-bold text-slate-700">{c.isoCode}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{c.name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{zone?.name || 'Aucune zone'}</td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => handleQuickUpdateCountry(c, { shippingAllowed: !c.shippingAllowed })}
                          className={`text-xs font-semibold px-2 py-0.5 rounded border cursor-pointer ${
                            c.shippingAllowed
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-red-50 border-red-200 text-red-700'
                          }`}
                        >
                          {c.shippingAllowed ? 'Livraison acceptée' : 'Livraison bloquée'}
                        </button>
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => handleQuickUpdateCountry(c, { isActive: !c.isActive })}
                          className={`text-xs font-semibold cursor-pointer ${c.isActive ? 'text-emerald-700' : 'text-slate-400'}`}
                        >
                          {c.isActive ? 'Actif' : 'Désactivé'}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-2">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openCountryEdit(c)}
                            className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Modifier
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer ce pays',
                              itemName: `${c.name} (${c.isoCode})`,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/settings/countries/${c.id}`, { method: 'DELETE' });
                                onToast('Pays supprimé.');
                                await onRefresh();
                              },
                            })
                          }
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. DOCUMENTS PDF */}
      {tab === 'pdf' && currentPdf && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="space-y-2">
            {canWrite && (
              <button
                type="button"
                onClick={() => setNewPdfModal({ name: '', prefix: 'DOC-', nextNumber: 1001, accentColor: '#1D4ED8' })}
                className="w-full px-3 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau type de PDF</span>
              </button>
            )}
            {data.pdfTemplates.map((tpl) => (
              <div
                key={tpl.id}
                onClick={() => setSelectedPdfId(tpl.id)}
                className={`w-full text-left px-4 py-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                  selectedPdfId === tpl.id
                    ? 'bg-white border-blue-600 text-blue-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{tpl.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-[10px] ${tpl.isActive ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {tpl.isActive ? 'Actif' : 'Inactif'}
                    </span>
                    {!tpl.isSystem && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          requestDelete({
                            title: 'Supprimer le type de document PDF',
                            itemName: tpl.name,
                            description: 'Ce type de document personnalisé ne sera plus disponible dans les statuts de commande.',
                            canDelete,
                            onConfirm: async () => {
                              await apiFetch(`/api/settings/pdf-templates/${tpl.id}`, { method: 'DELETE' });
                              await onRefresh();
                              onToast('Type de document PDF supprimé.');
                            },
                          });
                        }}
                        className="p-0.5 text-red-500 hover:text-red-700"
                        title="Supprimer ce type personnalisé"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="font-mono text-[11px] font-normal text-slate-400 mt-0.5">
                  Prochain N° : {tpl.prefix}{tpl.nextNumber} {!tpl.isSystem ? '· Perso' : ''}
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nom du document</label>
                <input
                  type="text"
                  value={currentPdf.name}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, name: e.target.value } })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Préfixe numérotation</label>
                <input
                  type="text"
                  value={currentPdf.prefix}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, prefix: e.target.value } })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Prochain numéro</label>
                <input
                  type="number"
                  value={currentPdf.nextNumber}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, nextNumber: Number(e.target.value) } })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">En-tête du document</label>
                <input
                  type="text"
                  value={currentPdf.headerText}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, headerText: e.target.value } })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Couleur d’accent PDF</label>
                <input
                  type="color"
                  value={currentPdf.accentColor}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, accentColor: e.target.value } })}
                  className="w-24 h-9 p-1 border border-slate-300 rounded-md cursor-pointer"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mentions légales obligatoires</label>
              <textarea
                rows={3}
                value={currentPdf.legalMentions}
                onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, legalMentions: e.target.value } })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Pied de page enrichi (HTML sécurisé — retours, rétractation, garanties, SAV)
                </label>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setPdfDrafts({
                        ...pdfDrafts,
                        [currentPdf.id]: {
                          ...currentPdf,
                          footerText: `${currentPdf.footerText || ''}<p><strong>Droit de rétractation (14 jours) :</strong> Vous disposez de 14 jours à compter de la réception pour retourner un produit neuf dans son emballage d’origine. Contact SAV : ${data.company?.email || 'sav@boutique.fr'}.</p>`,
                        },
                      })
                    }
                    className="px-2 py-0.5 border border-slate-300 bg-slate-50 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                  >
                    + Bloc Rétractation 14j
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPdfDrafts({
                        ...pdfDrafts,
                        [currentPdf.id]: {
                          ...currentPdf,
                          footerText: `${currentPdf.footerText || ''}<p><strong>Garantie légale :</strong> Tous nos produits bénéficient de la garantie légale de conformité de 2 ans (art. L.217-3 du Code de la consommation).</p>`,
                        },
                      })
                    }
                    className="px-2 py-0.5 border border-slate-300 bg-slate-50 hover:bg-slate-100 rounded text-slate-700 cursor-pointer"
                  >
                    + Bloc Garantie 2 ans
                  </button>
                </div>
              </div>
              <RichHtmlEditor
                value={currentPdf.footerText || ''}
                minHeightPx={130}
                onChange={(html) =>
                  setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, footerText: html } })
                }
                placeholder="Ajoutez vos conditions de retour, mentions SAV, liens utiles ou coordonnées bancaires..."
              />
            </div>

            {/* Part C : Options avancées d'enrichissement des lignes PDF & Magasinier */}
            {(() => {
              const sc = currentPdf.styleConfig || {};
              const updateSc = (patch: Record<string, any>) =>
                setPdfDrafts({
                  ...pdfDrafts,
                  [currentPdf.id]: { ...currentPdf, styleConfig: { ...sc, ...patch } },
                });
              return (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4 text-xs">
                  <div className="font-bold text-slate-900">
                    Options enrichies des lignes produits, TVA transport, magasinier &amp; pied de page
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(sc.showProductPhoto)}
                        onChange={(e) => updateSc({ showProductPhoto: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">Afficher la photo de couverture produit</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sc.showUnitAndLineHtTtc !== false}
                        onChange={(e) => updateSc({ showUnitAndLineHtTtc: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">Afficher PU HT + PU TTC + Total HT + Total TTC</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sc.showCarrierVat !== false}
                        onChange={(e) => updateSc({ showCarrierVat: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">Détail frais de port HT &amp; TVA transporteur</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sc.showFooterDivider !== false}
                        onChange={(e) => updateSc({ showFooterDivider: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">Barre de séparation au-dessus du pied de page</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(sc.highlightInternalStock)}
                        onChange={(e) => updateSc({ highlightInternalStock: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">
                        Surligner les lignes en stock interne (repère magasinier)
                      </span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(sc.showDepotLocation)}
                        onChange={(e) => updateSc({ showDepotLocation: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">
                        Afficher le rayon / emplacement entrepôt (stock interne)
                      </span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sc.showProductCondition !== false}
                        onChange={(e) => updateSc({ showProductCondition: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">Afficher l’état du produit sous chaque ligne</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sc.showProductWarranty !== false}
                        onChange={(e) => updateSc({ showProductWarranty: e.target.checked })}
                      />
                      <span className="font-medium text-slate-800">Afficher la garantie produit sous chaque ligne</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Position photo produit</label>
                      <select
                        value={sc.productPhotoPosition || 'before_name'}
                        onChange={(e) => updateSc({ productPhotoPosition: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="before_sku">Avant la référence (SKU)</option>
                        <option value="after_sku">Après la référence (SKU)</option>
                        <option value="before_name">Avant la désignation</option>
                        <option value="after_name">Après la désignation</option>
                        <option value="right_end">À droite de la ligne</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Taille vignette (px)</label>
                      <input
                        type="number"
                        min={24}
                        max={80}
                        value={Number(sc.productPhotoSizePx || 40)}
                        onChange={(e) => updateSc({ productPhotoSizePx: Number(e.target.value) || 40 })}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Style ligne séparation</label>
                      <select
                        value={sc.footerDividerStyle || 'solid'}
                        onChange={(e) => updateSc({ footerDividerStyle: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="solid">Ligne pleine</option>
                        <option value="dashed">Ligne pointillée</option>
                        <option value="double">Double filet</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Couleur ligne séparation</label>
                      <input
                        type="color"
                        value={sc.footerDividerColor || '#CBD5E1'}
                        onChange={(e) => updateSc({ footerDividerColor: e.target.value })}
                        className="w-full h-8 p-0.5 border border-slate-300 rounded bg-white cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentPdf.isActive}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, isActive: e.target.checked } })}
                />
                <span>Modèle actif</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentPdf.showLogo}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, showLogo: e.target.checked } })}
                />
                <span>Afficher le logo société PDF</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentPdf.showVatBreakdown}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, showVatBreakdown: e.target.checked } })}
                />
                <span>Afficher le détail TVA par taux</span>
              </label>
            </div>

            <PdfThemesAndBlocksEditor
              tpl={currentPdf}
              onChange={(updated) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: updated })}
            />

            {/* Email par défaut associé à ce type de document PDF */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="text-xs font-bold text-slate-800">Email d’envoi associé à ce document PDF</div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Objet de l’email</label>
                <input
                  type="text"
                  value={currentPdf.emailSubject || ''}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, emailSubject: e.target.value } })}
                  placeholder="Votre document {{doc_number}} — Commande {{order_ref}}"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Message de l’email</label>
                <textarea
                  rows={3}
                  value={currentPdf.emailBody || ''}
                  onChange={(e) => setPdfDrafts({ ...pdfDrafts, [currentPdf.id]: { ...currentPdf, emailBody: e.target.value } })}
                  placeholder="Bonjour {{customer_name}}, veuillez trouver ci-joint votre document..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {newPdfModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden text-xs">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-sm text-slate-900">Créer un type de document PDF</span>
              <button type="button" onClick={() => setNewPdfModal(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block font-semibold mb-1">Nom du document *</label>
                <input
                  value={newPdfModal.name}
                  onChange={(e) => setNewPdfModal({ ...newPdfModal, name: e.target.value })}
                  placeholder="ex: Devis client, Certificat de garantie, Bon de retour..."
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Préfixe *</label>
                  <input
                    value={newPdfModal.prefix}
                    onChange={(e) => setNewPdfModal({ ...newPdfModal, prefix: e.target.value.toUpperCase() })}
                    placeholder="DEV-"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">N° départ</label>
                  <input
                    type="number"
                    value={newPdfModal.nextNumber}
                    onChange={(e) => setNewPdfModal({ ...newPdfModal, nextNumber: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Couleur</label>
                  <input
                    type="color"
                    value={newPdfModal.accentColor}
                    onChange={(e) => setNewPdfModal({ ...newPdfModal, accentColor: e.target.value })}
                    className="w-full h-9 border border-slate-300 rounded cursor-pointer"
                  />
                </div>
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setNewPdfModal(null)} className="px-3 py-1.5 border rounded bg-white">Annuler</button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  if (!newPdfModal.name.trim()) return onToast('Nom requis.', 'error');
                  setSaving(true);
                  try {
                    const created = await apiFetch<PdfTemplate>('/api/settings/pdf-templates', {
                      method: 'POST',
                      body: JSON.stringify(newPdfModal),
                    });
                    setNewPdfModal(null);
                    setSelectedPdfId(created.id);
                    await onRefresh();
                    onToast(`Type de document PDF « ${created.name} » créé.`);
                  } catch (err: any) {
                    onToast(err.message || 'Erreur création.', 'error');
                  } finally {
                    setSaving(false);
                  }
                }}
                className="px-4 py-1.5 bg-blue-700 text-white font-semibold rounded"
              >
                Créer le modèle PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. TAXES & TVA (+ RIO/IOSS CHINE & TVA ZONE EURO) */}
      {tab === 'taxes' && (
        <div className="space-y-5">
          <RioAndEuVatPanel data={data} onRefresh={onRefresh} onToast={onToast} canWrite={canWrite} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Règles de Taxes & TVA par pays ({data.taxRules.length})</h3>
              <p className="text-xs text-slate-500">Créez, modifiez, activez ou désactivez vos taux de TVA par pays (France, Zone Euro, UE & International).</p>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={openTaxCreate}
                className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle règle TVA</span>
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Règle de taxe</th>
                  <th className="py-2.5 px-4">Pays</th>
                  <th className="py-2.5 px-4 text-right">Taux TVA</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.taxRules.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">
                        {t.name} {t.isDefault && <span className="text-xs text-blue-700 font-semibold">(Défaut)</span>}
                      </div>
                      <div className="text-xs text-slate-500">{t.description}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{t.countryIso}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{t.rate.toFixed(1)} %</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleTaxActive(t)}
                        className={`text-xs font-semibold cursor-pointer ${t.isActive ? 'text-emerald-700' : 'text-slate-400'}`}
                      >
                        {t.isActive ? 'Active' : 'Désactivée'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right space-x-3">
                      {canWrite && (
                        <button type="button" onClick={() => openTaxEdit(t)} className="text-xs text-blue-700 hover:underline cursor-pointer">
                          Modifier
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          requestDelete({
                            title: 'Supprimer cette règle TVA',
                            itemName: `${t.name} (${t.rate}%)`,
                            canDelete,
                            roleName: data.currentEmployee?.roleName,
                            onConfirm: async () => {
                              await apiFetch(`/api/settings/taxes/${t.id}`, { method: 'DELETE' });
                              onToast('Règle TVA supprimée.');
                              await onRefresh();
                            },
                          })
                        }
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Supprimer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <BulkTaxUpdateSection data={data} onRefresh={onRefresh} onToast={onToast} canWrite={canWrite} />
        </div>
      )}

      {/* 6. EXPEDITION & TRANSPORTEURS */}
      {tab === 'shipping' && (
        <div className="space-y-6">
          {/* Zones géographiques */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Zones géographiques & pays desservis</h3>
                <p className="text-xs text-slate-500">Gérez vos zones tarifaires (modification, activation/désactivation et suppression protégée).</p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={openZoneCreate}
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouvelle zone</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {data.shippingZones.map((z) => (
                <div key={z.id} className="border border-slate-200 rounded-md p-3 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-slate-900">{z.name}</div>
                    <span className={`text-[10px] font-semibold ${z.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {z.isActive ? 'Active' : 'Inactif'}
                    </span>
                  </div>
                  <div className="font-mono text-slate-500">{z.countries.join(', ') || 'Aucun code ISO'}</div>
                  <div className="flex items-center gap-3 pt-1 border-t border-slate-100">
                    {canWrite && (
                      <button type="button" onClick={() => openZoneEdit(z)} className="text-blue-700 hover:underline cursor-pointer">
                        Modifier
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer cette zone géographique',
                          itemName: z.name,
                          canDelete,
                          roleName: data.currentEmployee?.roleName,
                          onConfirm: async () => {
                            await apiFetch(`/api/settings/zones/${z.id}`, { method: 'DELETE' });
                            onToast('Zone supprimée.');
                            await onRefresh();
                          },
                        })
                      }
                      className="text-red-600 hover:underline cursor-pointer"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Transporteurs + Tranches poids/prix */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            <div className="space-y-2">
              {canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCarrierId(0);
                    setCarrierDraft({
                      id: 0,
                      name: 'Nouveau transporteur',
                      code: `carrier_${Date.now()}`,
                      logoUrl: '',
                      delayText: '48h à 72h ouvrées',
                      trackingUrl: 'https://suivi.exemple.fr/?code=@',
                      billingMode: 'weight',
                      handlingFeeHt: 0,
                      freeShippingThreshold: 79,
                      minDays: 2,
                      maxDays: 4,
                      applyTax: true,
                      taxRuleId: data.taxRules.find((t) => t.isDefault)?.id || data.taxRules[0]?.id || null,
                      isActive: true,
                      ranges: [{ zoneId: data.shippingZones[0]?.id || 1, minVal: 0, maxVal: 5, priceHt: 5.9 }],
                    });
                  }}
                  className="w-full py-2 px-3 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouveau transporteur</span>
                </button>
              )}

              {data.carriers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCarrierId(c.id);
                    setCarrierDraft(JSON.parse(JSON.stringify(c)));
                  }}
                  className={`w-full text-left p-3.5 rounded-lg border text-xs cursor-pointer ${
                    selectedCarrierId === c.id
                      ? 'bg-white border-blue-600 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-semibold flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      {c.logoUrl ? (
                        <img src={c.logoUrl} alt="" className="w-4 h-4 object-contain shrink-0" />
                      ) : (
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className={`text-[10px] shrink-0 ${c.isActive ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {c.isActive ? 'Actif' : 'Off'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Tranches par {c.billingMode === 'weight' ? 'poids (kg)' : 'prix (€)'} · {c.ranges.length} tarif(s)
                  </div>
                </button>
              ))}
            </div>

            {carrierDraft && (
              <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={carrierDraft.isActive}
                      onChange={(e) => setCarrierDraft({ ...carrierDraft, isActive: e.target.checked })}
                    />
                    <span>Transporteur actif</span>
                  </label>
                  {carrierDraft.id > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer ce transporteur',
                          itemName: carrierDraft.name,
                          canDelete,
                          roleName: data.currentEmployee?.roleName,
                          onConfirm: async () => {
                            await apiFetch(`/api/settings/carriers/${carrierDraft.id}`, { method: 'DELETE' });
                            setCarrierDraft(null);
                            onToast('Transporteur supprimé.');
                            await onRefresh();
                          },
                        })
                      }
                      className="text-xs text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Supprimer le transporteur
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nom du transporteur</label>
                    <input type="text" value={carrierDraft.name} onChange={(e) => setCarrierDraft({ ...carrierDraft, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Logo transporteur (URL ou fichier)</label>
                    <div className="flex gap-2">
                      <input type="text" value={carrierDraft.logoUrl} onChange={(e) => setCarrierDraft({ ...carrierDraft, logoUrl: e.target.value })} placeholder="https://.../logo.png" className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md" />
                      <label className="px-2.5 py-2 border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100 text-xs cursor-pointer inline-flex items-center">
                        <Upload className="w-3.5 h-3.5" />
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) readImageFile(f, (url) => setCarrierDraft({ ...carrierDraft, logoUrl: url }), (m) => onToast(m, 'error'));
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Texte délai affiché au client</label>
                    <input type="text" value={carrierDraft.delayText} onChange={(e) => setCarrierDraft({ ...carrierDraft, delayText: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">URL de suivi (utiliser @ pour le numéro)</label>
                    <input type="text" value={carrierDraft.trackingUrl} onChange={(e) => setCarrierDraft({ ...carrierDraft, trackingUrl: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Facturation selon</label>
                    <select
                      value={carrierDraft.billingMode}
                      onChange={(e) => setCarrierDraft({ ...carrierDraft, billingMode: e.target.value as any })}
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white"
                    >
                      <option value="weight">Poids total (kg)</option>
                      <option value="price">Prix total (€)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Manutention HT (€)</label>
                    <input type="number" step="0.1" value={carrierDraft.handlingFeeHt} onChange={(e) => setCarrierDraft({ ...carrierDraft, handlingFeeHt: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Franco de port (€)</label>
                    <input type="number" step="1" value={carrierDraft.freeShippingThreshold} onChange={(e) => setCarrierDraft({ ...carrierDraft, freeShippingThreshold: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Délai min / max (j)</label>
                    <div className="flex gap-1.5">
                      <input type="number" value={carrierDraft.minDays} onChange={(e) => setCarrierDraft({ ...carrierDraft, minDays: Number(e.target.value) })} className="w-1/2 px-2 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                      <input type="number" value={carrierDraft.maxDays} onChange={(e) => setCarrierDraft({ ...carrierDraft, maxDays: Number(e.target.value) })} className="w-1/2 px-2 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                    </div>
                  </div>
                </div>

                {/* Paramétrage TVA sur ce transporteur */}
                <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={carrierDraft.applyTax !== false}
                      onChange={(e) =>
                        setCarrierDraft({
                          ...carrierDraft,
                          applyTax: e.target.checked,
                          taxRuleId: e.target.checked
                            ? carrierDraft.taxRuleId || data.taxRules.find((t) => t.isDefault)?.id || data.taxRules[0]?.id || null
                            : null,
                        })
                      }
                    />
                    <span>Appliquer la TVA sur ce transporteur (Oui / Non)</span>
                  </label>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Règle de taxe / TVA applicable aux frais de port
                    </label>
                    <select
                      disabled={carrierDraft.applyTax === false}
                      value={carrierDraft.taxRuleId ?? ''}
                      onChange={(e) =>
                        setCarrierDraft({
                          ...carrierDraft,
                          taxRuleId: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">{carrierDraft.applyTax === false ? 'Aucune TVA (Exonéré 0%)' : '-- Sélectionner une règle TVA --'}</option>
                      {data.taxRules.filter((t) => t.isActive).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.countryIso}) — {t.rate.toFixed(1)} %
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Tranches tarifaires par zone */}
                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-800">
                      Tranches tarifaires ({carrierDraft.billingMode === 'weight' ? 'kg' : '€'}) par zone
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setCarrierDraft({
                          ...carrierDraft,
                          ranges: [
                            ...carrierDraft.ranges,
                            { zoneId: data.shippingZones[0]?.id || 1, minVal: 0, maxVal: 5, priceHt: 6.9 },
                          ],
                        })
                      }
                      className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                    >
                      + Ajouter une tranche
                    </button>
                  </div>

                  <div className="space-y-2">
                    {carrierDraft.ranges.map((r, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                        <select
                          value={r.zoneId}
                          onChange={(e) =>
                            setCarrierDraft({
                              ...carrierDraft,
                              ranges: carrierDraft.ranges.map((x, i) => (i === idx ? { ...x, zoneId: Number(e.target.value) } : x)),
                            })
                          }
                          className="col-span-4 px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          {data.shippingZones.map((z) => (
                            <option key={z.id} value={z.id}>{z.name}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.1"
                          value={r.minVal}
                          onChange={(e) =>
                            setCarrierDraft({
                              ...carrierDraft,
                              ranges: carrierDraft.ranges.map((x, i) => (i === idx ? { ...x, minVal: Number(e.target.value) } : x)),
                            })
                          }
                          placeholder="Min"
                          className="col-span-2 px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                        <input
                          type="number"
                          step="0.1"
                          value={r.maxVal}
                          onChange={(e) =>
                            setCarrierDraft({
                              ...carrierDraft,
                              ranges: carrierDraft.ranges.map((x, i) => (i === idx ? { ...x, maxVal: Number(e.target.value) } : x)),
                            })
                          }
                          placeholder="Max"
                          className="col-span-2 px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                        <input
                          type="number"
                          step="0.05"
                          value={r.priceHt}
                          onChange={(e) =>
                            setCarrierDraft({
                              ...carrierDraft,
                              ranges: carrierDraft.ranges.map((x, i) => (i === idx ? { ...x, priceHt: Number(e.target.value) } : x)),
                            })
                          }
                          placeholder="Prix HT €"
                          className="col-span-3 px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCarrierDraft({
                              ...carrierDraft,
                              ranges: carrierDraft.ranges.filter((_, i) => i !== idx),
                            })
                          }
                          className="col-span-1 text-red-600 flex justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6B. REGLES DE TRANSPORT PAR FOURNISSEUR / CATEGORIE */}
      {tab === 'shipping_rules' && (
        <ShippingRulesTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      )}

      {/* 7. DELAIS & PREPARATION (+ LOGO OPTIONNEL) */}
      {tab === 'prep_delays' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 max-w-3xl">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Délai de préparation des commandes</h3>
            <p className="text-xs text-slate-500">
              Ajoutez un délai de préparation logistique, choisissez où l’afficher et ajoutez un logo personnalisé optionnel.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Délai min</label>
              <input type="number" min={0} value={company.prepDelayMin} onChange={(e) => setCompany({ ...company, prepDelayMin: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Délai max</label>
              <input type="number" min={0} value={company.prepDelayMax} onChange={(e) => setCompany({ ...company, prepDelayMax: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Unité</label>
              <select value={company.prepDelayUnit} onChange={(e) => setCompany({ ...company, prepDelayUnit: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="heures">Heures</option>
                <option value="jours ouvrés">Jours ouvrés</option>
              </select>
            </div>
          </div>

          <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={company.showPrepLogo}
                  onChange={(e) => setCompany({ ...company, showPrepLogo: e.target.checked })}
                />
                <span>Afficher un logo personnalisé à côté du délai de préparation</span>
              </label>
              {company.prepDelayLogoUrl && (
                <button
                  type="button"
                  onClick={() => setCompany({ ...company, prepDelayLogoUrl: '' })}
                  className="text-[11px] text-red-600 hover:underline cursor-pointer"
                >
                  Retirer le logo
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                {company.prepDelayLogoUrl ? (
                  <img src={company.prepDelayLogoUrl} alt="Logo préparation" className="max-w-full max-h-full object-contain p-1" />
                ) : (
                  <Truck className="w-5 h-5 text-slate-300" />
                )}
              </div>
              <input
                type="text"
                value={company.prepDelayLogoUrl || ''}
                onChange={(e) => setCompany({ ...company, prepDelayLogoUrl: e.target.value })}
                placeholder="URL du logo ou importer un fichier..."
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
              />
              <label className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                <span>Importer</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readImageFile(f, (url) => setCompany({ ...company, prepDelayLogoUrl: url, showPrepLogo: true }), (m) => onToast(m, 'error'));
                  }}
                />
              </label>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input type="checkbox" checked={company.showPrepOnProduct} onChange={(e) => setCompany({ ...company, showPrepOnProduct: e.target.checked })} />
              <span>Afficher le délai de préparation sur la page de vente produit</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input type="checkbox" checked={company.showPrepOnCart} onChange={(e) => setCompany({ ...company, showPrepOnCart: e.target.checked })} />
              <span>Afficher le délai de préparation dans le récapitulatif du panier</span>
            </label>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 flex items-center gap-3">
            {company.showPrepLogo && company.prepDelayLogoUrl && (
              <img src={company.prepDelayLogoUrl} alt="" className="w-8 h-8 object-contain shrink-0" />
            )}
            <div>
              <strong>Aperçu front-office :</strong> Préparation de votre commande sous{' '}
              <span className="font-semibold text-slate-900">
                {company.prepDelayMin} à {company.prepDelayMax} {company.prepDelayUnit}
              </span>{' '}
              avant remise au transporteur.
            </div>
          </div>
        </div>
      )}

      {/* 8. STATUTS DES COMMANDES (+ COULEUR FOND & TEXTE) */}
      {tab === 'order_statuses' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="space-y-2">
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setSelectedStatusId(0);
                  setStatusDraft({
                    id: 0,
                    code: `custom_${Date.now()}`,
                    name: 'Nouveau statut personnalisé',
                    color: '#0F766E',
                    textColor: '#FFFFFF',
                    isValid: true,
                    isPaid: false,
                    isShipped: false,
                    isDelivered: false,
                    allowInvoicePdf: false,
                    allowDeliveryPdf: false,
                    allowPurchaseOrderPdf: false,
                    allowCreditSlipPdf: false,
                    pdfTemplateType: 'none',
                    sendEmail: true,
                    emailSubject: 'Mise à jour commande {order_ref}',
                    emailHtmlTemplate: '<p>Bonjour {firstname},</p><p>Votre commande {order_ref} a évolué.</p>',
                    emailTextTemplate: 'Bonjour {firstname},\nVotre commande {order_ref} a évolué.',
                    attachProductManuals: false,
                    customAttachments: [],
                    refundMode: 'none',
                    isActive: true,
                    sortOrder: data.orderStatuses.length + 1,
                  });
                }}
                className="w-full py-2 px-3 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau statut</span>
              </button>
            )}

            {data.orderStatuses.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setSelectedStatusId(st.id);
                  setStatusDraft({ ...st, refundMode: st.refundMode || 'none' });
                }}
                className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs cursor-pointer ${
                  selectedStatusId === st.id
                    ? 'bg-white border-blue-600'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold"
                    style={{ backgroundColor: st.color, color: st.textColor || '#FFFFFF' }}
                  >
                    {st.name}
                  </span>
                  {!st.isActive && <span className="text-[10px] text-slate-400">Off</span>}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
                  <span>
                    {st.sendEmail ? 'Email auto' : 'Sans email'} · PDF :{' '}
                    {st.pdfTemplateType === 'none'
                      ? 'Aucun'
                      : data.pdfTemplates.find((t) => t.type === st.pdfTemplateType)?.name ||
                        DOCUMENT_TYPE_LABELS[st.pdfTemplateType as keyof typeof DOCUMENT_TYPE_LABELS] ||
                        st.pdfTemplateType}
                  </span>
                  {st.refundMode && st.refundMode !== 'none' && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                      Remb. {REFUND_MODE_LABELS[st.refundMode]}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>

          {statusDraft && (
            <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">Aperçu badge :</span>
                  <span
                    className="px-2.5 py-1 rounded text-xs font-semibold"
                    style={{ backgroundColor: statusDraft.color, color: statusDraft.textColor || '#FFFFFF' }}
                  >
                    {statusDraft.name || 'Statut'}
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={statusDraft.isActive}
                      onChange={(e) => setStatusDraft({ ...statusDraft, isActive: e.target.checked })}
                    />
                    <span>Statut actif</span>
                  </label>
                  {statusDraft.id > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer ce statut de commande',
                          itemName: statusDraft.name,
                          canDelete,
                          roleName: data.currentEmployee?.roleName,
                          onConfirm: async () => {
                            await apiFetch(`/api/settings/order-statuses/${statusDraft.id}`, { method: 'DELETE' });
                            setStatusDraft(null);
                            onToast('Statut supprimé.');
                            await onRefresh();
                          },
                        })
                      }
                      className="text-xs text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Supprimer
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nom du statut</label>
                  <input type="text" value={statusDraft.name} onChange={(e) => setStatusDraft({ ...statusDraft, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Couleur de fond</label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={statusDraft.color} onChange={(e) => setStatusDraft({ ...statusDraft, color: e.target.value })} className="w-10 h-9 p-0.5 border border-slate-300 rounded cursor-pointer" />
                    <input type="text" value={statusDraft.color} onChange={(e) => setStatusDraft({ ...statusDraft, color: e.target.value })} className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Couleur du texte</label>
                  <div className="flex items-center gap-2">
                    <input type="color" value={statusDraft.textColor || '#FFFFFF'} onChange={(e) => setStatusDraft({ ...statusDraft, textColor: e.target.value })} className="w-10 h-9 p-0.5 border border-slate-300 rounded cursor-pointer" />
                    <input type="text" value={statusDraft.textColor || '#FFFFFF'} onChange={(e) => setStatusDraft({ ...statusDraft, textColor: e.target.value })} className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs text-slate-700 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={statusDraft.isValid} onChange={(e) => setStatusDraft({ ...statusDraft, isValid: e.target.checked })} />
                  <span>Considérer comme valide</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={statusDraft.isPaid} onChange={(e) => setStatusDraft({ ...statusDraft, isPaid: e.target.checked })} />
                  <span>Commande payée</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={statusDraft.isShipped} onChange={(e) => setStatusDraft({ ...statusDraft, isShipped: e.target.checked })} />
                  <span>Commande expédiée</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={statusDraft.isDelivered} onChange={(e) => setStatusDraft({ ...statusDraft, isDelivered: e.target.checked })} />
                  <span>Commande livrée</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={statusDraft.allowInvoicePdf} onChange={(e) => setStatusDraft({ ...statusDraft, allowInvoicePdf: e.target.checked })} />
                  <span>Autoriser facture PDF</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={statusDraft.allowDeliveryPdf} onChange={(e) => setStatusDraft({ ...statusDraft, allowDeliveryPdf: e.target.checked })} />
                  <span>Autoriser bon livraison PDF</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={Boolean(statusDraft.allowPurchaseOrderPdf)} onChange={(e) => setStatusDraft({ ...statusDraft, allowPurchaseOrderPdf: e.target.checked })} />
                  <span>Autoriser bon de commande PDF</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={Boolean(statusDraft.allowCreditSlipPdf)} onChange={(e) => setStatusDraft({ ...statusDraft, allowCreditSlipPdf: e.target.checked })} />
                  <span>Autoriser avoir PDF</span>
                </label>
              </div>

              {/* Liaison Remboursement (Oui / Non + Mode de remboursement) */}
              <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-md space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-semibold text-indigo-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(statusDraft.refundMode && statusDraft.refundMode !== 'none')}
                      onChange={(e) =>
                        setStatusDraft({
                          ...statusDraft,
                          refundMode: e.target.checked
                            ? statusDraft.refundMode && statusDraft.refundMode !== 'none'
                              ? statusDraft.refundMode
                              : 'virement_rib'
                            : 'none',
                        })
                      }
                    />
                    <RotateCcw className="w-3.5 h-3.5 text-indigo-700" />
                    <span>Statut de remboursement (activer les champs de remboursement sur la fiche commande)</span>
                  </label>
                  <span className="px-2 py-0.5 text-[10px] font-semibold rounded border bg-white border-indigo-200 text-indigo-800">
                    {statusDraft.refundMode && statusDraft.refundMode !== 'none' ? 'Oui' : 'Non'}
                  </span>
                </div>

                {statusDraft.refundMode && statusDraft.refundMode !== 'none' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-indigo-950 mb-1">
                        Mode de remboursement associé à ce statut
                      </label>
                      <select
                        value={statusDraft.refundMode}
                        onChange={(e) =>
                          setStatusDraft({ ...statusDraft, refundMode: e.target.value as RefundMode })
                        }
                        className="w-full px-3 py-2 text-xs border border-indigo-200 rounded-md bg-white"
                      >
                        {(Object.entries(REFUND_MODE_LABELS) as [RefundMode, string][])
                          .filter(([k]) => k !== 'none')
                          .map(([mode, label]) => (
                            <option key={mode} value={mode}>
                              {label}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="flex items-center text-[11px] text-indigo-900 bg-white/80 border border-indigo-200/80 rounded-md px-3 py-2">
                      {statusDraft.refundMode === 'virement_rib'
                        ? 'Affichera la sélection du contact, de son RIB enregistré (IBAN/BIC), du montant et de la génération d’avoir.'
                        : statusDraft.refundMode === 'cheque'
                          ? 'Affichera les champs Banque émettrice, Numéro de chèque, Date, Ordre/Bénéficiaire et Montant.'
                          : 'Affichera les champs Montant, Référence de transaction, Motif et génération automatique d’avoir PDF.'}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Modèle PDF joint à l’email</label>
                  <select
                    value={statusDraft.pdfTemplateType}
                    onChange={(e) => setStatusDraft({ ...statusDraft, pdfTemplateType: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="none">Aucune pièce jointe PDF</option>
                    {data.pdfTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.type}>
                        {tpl.name} ({tpl.prefix}){!tpl.isActive ? ' [Inactif]' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input type="checkbox" checked={statusDraft.sendEmail} onChange={(e) => setStatusDraft({ ...statusDraft, sendEmail: e.target.checked })} />
                    <span>Envoyer un email au client lors du passage à ce statut</span>
                  </label>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Objet de l’email</label>
                  <input type="text" value={statusDraft.emailSubject} onChange={(e) => setStatusDraft({ ...statusDraft, emailSubject: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Modèle Email HTML</label>
                    <textarea rows={4} value={statusDraft.emailHtmlTemplate} onChange={(e) => setStatusDraft({ ...statusDraft, emailHtmlTemplate: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Modèle Email Texte brut</label>
                    <textarea rows={4} value={statusDraft.emailTextTemplate} onChange={(e) => setStatusDraft({ ...statusDraft, emailTextTemplate: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 font-mono">
                  Variables : {'{firstname}'} · {'{order_ref}'} · {'{status_name}'} · {'{carrier_name}'} · {'{tracking_number}'}
                </p>
              </div>

              <OrderStatusAttachmentsSection
                statusDraft={statusDraft}
                languages={data.languages}
                onChange={setStatusDraft}
                onToast={onToast}
              />
            </div>
          )}
        </div>
      )}

      {/* 9. MISE EN PAGE COMMANDES (ADMIN) — ÉDITEUR VISUEL GLISSER-DÉPOSER */}
      {tab === 'order_layout' && (
        <OrderLayoutGridBuilder
          blocks={company.orderLayoutConfig}
          gridCols={company.adminUiConfig?.orderGridConfig?.cols || 3}
          gridRows={company.adminUiConfig?.orderGridConfig?.rows || 5}
          canWrite={canWrite}
          saving={saving}
          defaultBlocks={DEFAULT_ORDER_LAYOUT_BLOCKS}
          onChange={(nextBlocks, nextCols, nextRows) =>
            setCompany({
              ...company,
              orderLayoutConfig: nextBlocks,
              adminUiConfig: {
                ...(company.adminUiConfig || {}),
                orderGridConfig: {
                  cols: nextCols,
                  rows: nextRows,
                  useGridLayout: true,
                },
              },
            })
          }
          onSave={() => handleSaveCompany()}
        />
      )}

      {/* 9B. URLS, DOMAINES & TRAFIC (STYLE PRESTASHOP) */}
      {tab === 'shop_urls' && (
        <ShopUrlsSettingsTab
          config={{
            ...DEFAULT_SHOP_URLS_CONFIG,
            ...(company.adminUiConfig?.shopUrlsConfig || {}),
          }}
          canWrite={canWrite}
          saving={saving}
          onChange={(nextShopUrls) =>
            setCompany({
              ...company,
              adminUiConfig: {
                ...(company.adminUiConfig || {}),
                shopUrlsConfig: nextShopUrls,
              },
            })
          }
          onSave={() => handleSaveCompany()}
          onToast={onToast}
        />
      )}

      {/* 10. EMPLOYES & DROITS GRANULAIRES (RBAC) */}
      {tab === 'employees' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-700" />
                <span>Comptes employés & permissions granulaires ({data.employees.length})</span>
              </h3>
              <p className="text-xs text-slate-500">
                Définissez finement les droits Lecture / Écriture / Suppression par section pour chaque membre de l’équipe.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canWrite && (
                <button
                  type="button"
                  onClick={openEmpCreate}
                  className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouvel employé</span>
                </button>
              )}
            </div>
          </div>

          {/* Simulateur de profil employé pour tester les restrictions RBAC en direct */}
          <div className="bg-amber-50 border border-amber-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-amber-900">
              <UserCheck className="w-4 h-4 shrink-0" />
              <div>
                <span className="font-semibold">Tester les permissions en direct : </span>
                <span>Simulez le rôle d’un employé (ex. sans droit de suppression) pour vérifier le blocage et les avertissements dans tout le logiciel.</span>
              </div>
            </div>
            <select
              value={simulatedEmpId === null ? '' : String(simulatedEmpId)}
              onChange={(e) => handleSelectSimulatedEmployee(e.target.value ? Number(e.target.value) : null)}
              className="px-3 py-1.5 text-xs border border-amber-300 rounded bg-white text-slate-900"
            >
              <option value="">Mon compte réel (Super Administrateur)</option>
              {data.employees
                .filter((e) => e.isActive)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    Simuler : {e.firstName} {e.lastName} ({e.roleName})
                  </option>
                ))}
            </select>
          </div>

          {/* Panneau Politique globale 2FA TOTP & Sessions Actives */}
          <SecurityPolicyAndSessionsPanel
            employees={data.employees}
            isSuperAdmin={Boolean(data.currentEmployee?.isSuperAdmin)}
            canWrite={canWrite}
            onRefresh={onRefresh}
            onToast={onToast}
            setupTargetEmployee={totpSetupEmp}
            onCloseSetupTarget={() => setTotpSetupEmp(null)}
          />

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Employé</th>
                  <th className="py-2.5 px-4">Rôle</th>
                  <th className="py-2.5 px-4">Droits</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.employees.map((emp) => {
                  const delCount = Object.values(emp.permissions || {}).filter((p) => p?.delete).length;
                  const writeCount = Object.values(emp.permissions || {}).filter((p) => p?.write).length;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {emp.firstName} {emp.lastName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">{emp.email}</div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className={`font-semibold ${emp.isSuperAdmin ? 'text-blue-700' : 'text-slate-700'}`}>
                          {emp.roleName}
                        </span>
                        {emp.isSuperAdmin && <span className="ml-1.5 text-[10px] text-blue-700 font-bold">(SUPER ADMIN)</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 space-y-1">
                        <div>
                          {emp.isSuperAdmin
                            ? 'Accès complet (Lecture / Écriture / Suppression)'
                            : `${writeCount} section(s) écriture · ${delCount} section(s) suppression`}
                        </div>
                        <div className="flex flex-wrap gap-1 text-[10px]">
                          {(() => {
                            const mins = emp.sessionTimeoutMinutes ?? 480;
                            const label =
                              mins >= 1440
                                ? `${Math.round(mins / 1440)}j`
                                : mins >= 60
                                  ? `${Math.round(mins / 60)}h`
                                  : `${mins} min`;
                            return (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                Cookie : {label}
                              </span>
                            );
                          })()}
                          {emp.requireLoginCredentials && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                              Identifiants requis
                            </span>
                          )}
                          {emp.totpEnabled && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                              2FA TOTP Active
                            </span>
                          )}
                          {!emp.totpEnabled && emp.twoFactorMode === 'required' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                              2FA Requise (à configurer)
                            </span>
                          )}
                          {emp.twoFactorMode === 'disabled' && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                              2FA Désactivée
                            </span>
                          )}
                          {Boolean((emp.allowedIps || '').trim()) && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 font-semibold">
                              IP filtrée
                            </span>
                          )}
                          {emp.allowedHours?.enabled && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                              Horaires {emp.allowedHours.start}–{emp.allowedHours.end}
                            </span>
                          )}
                          {!emp.isSuperAdmin && (emp.hiddenMenus?.length ?? 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              {emp.hiddenMenus?.length ?? 0} menu(s) masqué(s)
                            </span>
                          )}
                          {!emp.isSuperAdmin && emp.allowAllModules === false && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                              {(emp.allowedModuleCodes || []).length} module(s) autorisé(s)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleToggleEmployeeActive(emp)}
                          className={`text-xs font-semibold cursor-pointer ${emp.isActive ? 'text-emerald-700' : 'text-slate-400'}`}
                        >
                          {emp.isActive ? 'Actif' : 'Désactivé'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2.5 text-xs whitespace-nowrap">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => setTotpSetupEmp(emp)}
                            className="text-emerald-700 hover:underline cursor-pointer inline-flex items-center gap-1"
                            title="Générer le QR Code Authenticator pour cet employé"
                          >
                            <Smartphone className="w-3 h-3" />
                            <span>{emp.totpEnabled ? 'Reconfig. 2FA' : 'Activer 2FA'}</span>
                          </button>
                        )}
                        {canWrite && emp.totpEnabled && (
                          <button
                            type="button"
                            onClick={() =>
                              requestDelete({
                                title: 'Réinitialiser la double authentification 2FA',
                                itemName: `Clé Authenticator de ${emp.firstName} ${emp.lastName}`,
                                canDelete: canWrite,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/settings/employees/${emp.id}/totp-disable`, { method: 'POST' });
                                  onToast('Double authentification 2FA réinitialisée.');
                                  await onRefresh();
                                },
                              })
                            }
                            className="text-amber-700 hover:underline cursor-pointer"
                          >
                            Réinit. 2FA
                          </button>
                        )}
                        {canWrite && (
                          <button type="button" onClick={() => openEmpEdit(emp)} className="text-blue-700 hover:underline cursor-pointer">
                            Modifier &amp; droits
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer ce compte employé',
                              itemName: `${emp.firstName} ${emp.lastName} (${emp.email})`,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/settings/employees/${emp.id}`, { method: 'DELETE' });
                                onToast('Employé supprimé.');
                                await onRefresh();
                              },
                            })
                          }
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 11. LOGS EMPLOYES & PURGE */}
      {tab === 'logs' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-700" />
                  <span>Journal d’audit & politique de purge des logs employés</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Chaque création, modification, activation ou suppression est tracée automatiquement avec l’auteur et la date.
                </p>
              </div>
              <LogPeriodPurgeBar
                section="employee_logs"
                sectionLabel="Journal d’activité Employés"
                onPurged={onRefresh}
                onToast={onToast}
                canDelete={canDelete}
                requestDelete={requestDelete}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-slate-200 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={company.autoPurgeLogs}
                  onChange={(e) => setCompany({ ...company, autoPurgeLogs: e.target.checked })}
                />
                <span>Activer la purge automatique</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-slate-600">Conserver pendant</span>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={company.logRetentionDays}
                  onChange={(e) => setCompany({ ...company, logRetentionDays: Number(e.target.value) })}
                  className="w-20 px-2 py-1 border border-slate-300 rounded font-mono text-xs"
                />
                <span className="text-slate-600">jours</span>
              </div>
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filtrer par employé, action, détail..."
                className="ml-auto px-3 py-1.5 border border-slate-300 rounded text-xs w-64"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Date & heure</th>
                  <th className="py-2.5 px-4">Employé</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Ressource</th>
                  <th className="py-2.5 px-4">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Aucun log enregistré pour le moment.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('fr-FR')}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{log.employeeName}</div>
                        <div className="text-[11px] text-slate-400">{log.roleName}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-700">{log.action}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{log.resource}</td>
                      <td className="py-2.5 px-4 text-slate-700">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 11A-BIS. GESTION CENTRALISEE DES LOGS (NATIF & MODULES) */}
      {tab === 'logs_management' && (
        <LogsManagementSettingsTab
          onToast={onToast}
          requestDelete={requestDelete}
          canDelete={canDelete}
        />
      )}

      {/* 11B. EMAILS SMTP & PASSERELLES DE PAIEMENT / WEBHOOKS (ACCÈS DIRECT) */}
      {tab === 'email_payments' && (
        <div className="space-y-6 max-w-5xl">
          <OfflinePaymentModulesSettingsCard
            modules={data.modules || []}
            canWrite={canWrite}
            onRefresh={onRefresh}
            onToast={onToast}
          />
          <EmailSmtpSettingsPanel
            defaultEmail={company.email || ''}
            onToast={onToast}
            canDelete={canDelete}
            requestDelete={requestDelete}
          />
        </div>
      )}

      {/* 12. ESPACES DEDIES : PLANNING & SAV */}
      {tab === 'workspaces' && (
        <div className="space-y-6 max-w-5xl">
          <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
            <span>
              La configuration des emails transactionnels (SMTP, Brevo, Resend, Mailgun) et des passerelles de paiement se trouve désormais dans l’onglet dédié <strong>Emails SMTP &amp; Paiements</strong>.
            </span>
            <button
              type="button"
              onClick={() => setTab('email_payments')}
              className="px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer shrink-0"
            >
              Ouvrir Emails SMTP &amp; Paiements
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Planning */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CalendarClock className="w-4 h-4 text-blue-700" />
                <span>Planning & Tâches</span>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Vue par défaut</label>
                <select
                  value={wsCfg.planning?.defaultView || 'Semaine'}
                  onChange={(e) => updateWs('planning', { defaultView: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="Jour">Jour</option>
                  <option value="Semaine">Semaine</option>
                  <option value="Mois">Mois</option>
                  <option value="Kanban">Tableau Kanban</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Plage horaire ouvrée</label>
                <input
                  type="text"
                  value={wsCfg.planning?.workHours || '09:00 - 18:00'}
                  onChange={(e) => updateWs('planning', { workHours: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(wsCfg.planning?.autoReminders)}
                  onChange={(e) => updateWs('planning', { autoReminders: e.target.checked })}
                />
                <span>Activer les rappels tâches en retard</span>
              </label>
            </div>

            {/* SAV */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <LifeBuoy className="w-4 h-4 text-blue-700" />
                <span>SAV & Réclamations</span>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Objectif réponse SLA (heures)</label>
                <input
                  type="number"
                  min={1}
                  value={wsCfg.sav?.slaHours || 24}
                  onChange={(e) => updateWs('sav', { slaHours: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Adresse de retour colis SAV</label>
                <textarea
                  rows={2}
                  value={wsCfg.sav?.returnAddress || ''}
                  onChange={(e) => updateWs('sav', { returnAddress: e.target.value })}
                  placeholder="Service Retours — Entrepôt..."
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(wsCfg.sav?.autoAck)}
                  onChange={(e) => updateWs('sav', { autoAck: e.target.checked })}
                />
                <span>Accusé de réception ticket automatique</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* 13. PARAMETRAGE IA COMPLET */}
      {tab === 'ai' && (
        <form onSubmit={handleSaveAi} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Moteur IA Global &amp; Prompts Système</h3>
              <p className="text-[11px] text-slate-500">
                Synchronisé avec le Hub IA : le modèle choisi ici s’applique instantanément à tout le logiciel avec ses quotas automatiques.
              </p>
            </div>
            <button
              type="button"
              disabled={syncingAiCatalog}
              onClick={async () => {
                setSyncingAiCatalog(true);
                try {
                  const res = await apiFetch<any>('/api/ai-hub/models/sync', { method: 'POST' });
                  if (Array.isArray(res?.models) && res.models.length > 0) {
                    setAiModelsCatalog(res.models);
                  }
                  onToast('Liste des modèles Google Gemini synchronisée.');
                } catch (err: any) {
                  onToast(err?.message || 'Erreur synchronisation Google.', 'error');
                } finally {
                  setSyncingAiCatalog(false);
                }
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingAiCatalog ? 'animate-spin' : ''}`} />
              <span>{syncingAiCatalog ? 'Synchro Google...' : 'Synchroniser Google'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Modèle IA par défaut (Anciens + Nouveaux Pro)</label>
              <select
                value={aiCfg.defaultModel}
                onChange={(e) => setAiCfg({ ...aiCfg, defaultModel: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {(aiModelsCatalog.length > 0
                  ? aiModelsCatalog
                  : [
                      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', billingType: 'free', isNew: true, freeDailyTokens: 500000, freeDailyRequests: 1500, costPer1kInputEur: 0.00014, costPer1kOutputEur: 0.00055 },
                      { id: 'gemini-helium', label: 'Gemini Helium (4 Flash)', billingType: 'free', isNew: true, freeDailyTokens: 1000000, freeDailyRequests: 1500, costPer1kInputEur: 0.00012, costPer1kOutputEur: 0.00048 },
                      { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Pro)', billingType: 'paid', isNew: true, freeDailyTokens: 0, freeDailyRequests: 0, costPer1kInputEur: 0.0011, costPer1kOutputEur: 0.0042 },
                      { id: 'gemini-4-argon', label: 'Gemini 4 Argon (Pro Rapide)', billingType: 'paid', isNew: true, freeDailyTokens: 0, freeDailyRequests: 0, costPer1kInputEur: 0.0007, costPer1kOutputEur: 0.0028 },
                      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Pro Deep)', billingType: 'paid', isNew: true, freeDailyTokens: 0, freeDailyRequests: 0, costPer1kInputEur: 0.0018, costPer1kOutputEur: 0.0072 },
                      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', billingType: 'free', isNew: true, freeDailyTokens: 1500000, freeDailyRequests: 1500, costPer1kInputEur: 0.00007, costPer1kOutputEur: 0.00028 },
                      { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', billingType: 'free', isNew: false, freeDailyTokens: 1000000, freeDailyRequests: 1500, costPer1kInputEur: 0.00007, costPer1kOutputEur: 0.00028 },
                      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Classique)', billingType: 'free', isNew: false, freeDailyTokens: 250000, freeDailyRequests: 500, costPer1kInputEur: 0.00014, costPer1kOutputEur: 0.00055 },
                      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Classique)', billingType: 'paid', isNew: false, freeDailyTokens: 0, freeDailyRequests: 0, costPer1kInputEur: 0.00115, costPer1kOutputEur: 0.0046 },
                    ]
                ).map((m: any) => (
                  <option key={m.id} value={m.id}>
                    {m.label} [{m.billingType === 'paid' ? 'Payant' : 'Gratuit'}
                    {m.isNew ? ' · Nouveau' : ''}]
                  </option>
                ))}
              </select>
              {(() => {
                const chosen = aiModelsCatalog.find((m) => m.id === aiCfg.defaultModel);
                if (!chosen) return null;
                return (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {chosen.isNew && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold uppercase text-[9px]">
                        Nouveau
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold uppercase text-[9px] ${
                        chosen.billingType === 'paid'
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {chosen.billingType === 'paid' ? 'Payant' : 'Gratuit'}
                    </span>
                    <span className="text-slate-500 font-mono">
                      {chosen.billingType === 'paid'
                        ? `${(chosen.costPer1kInputEur * 1000).toFixed(2)} € / 1M in`
                        : `${(chosen.freeDailyTokens / 1000).toLocaleString('fr-FR')}k tok/j auto`}
                    </span>
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Niveau de raisonnement</label>
              <select value={aiCfg.thinkingLevel} onChange={(e) => setAiCfg({ ...aiCfg, thinkingLevel: e.target.value as any })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="LOW">Rapide (Faible latence)</option>
                <option value="MEDIUM">Équilibré</option>
                <option value="HIGH">Approfondi</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={aiCfg.autoSeoOnImport} onChange={(e) => setAiCfg({ ...aiCfg, autoSeoOnImport: e.target.checked })} />
                <span>Optimisation SEO auto lors des imports fournisseurs</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ton éditorial & charte de marque</label>
            <input type="text" value={aiCfg.editorialTone} onChange={(e) => setAiCfg({ ...aiCfg, editorialTone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md mb-2" />
            <input type="text" value={aiCfg.brandVoiceGuidelines} onChange={(e) => setAiCfg({ ...aiCfg, brandVoiceGuidelines: e.target.value })} placeholder="Arguments clés (garantie, livraison, SAV...)" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Langues cibles de traduction automatique IA</label>
            <div className="flex flex-wrap gap-2">
              {data.languages.filter((l) => !l.isDefault).map((l) => {
                const selected = (aiCfg.autoTranslateLangs || []).includes(l.isoCode);
                return (
                  <button
                    key={l.isoCode}
                    type="button"
                    onClick={() => {
                      const list = aiCfg.autoTranslateLangs || [];
                      setAiCfg({
                        ...aiCfg,
                        autoTranslateLangs: selected
                          ? list.filter((x) => x !== l.isoCode)
                          : [...list, l.isoCode],
                      });
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1 cursor-pointer ${
                      selected ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />}
                    <span>{l.name} ({l.isoCode.toUpperCase()})</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prompt système — Optimisation SEO Fiches Produits</label>
              <textarea rows={3} value={aiCfg.seoSystemPrompt} onChange={(e) => setAiCfg({ ...aiCfg, seoSystemPrompt: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prompt système — Mapping Catégories</label>
              <textarea rows={3} value={aiCfg.categoryMappingPrompt} onChange={(e) => setAiCfg({ ...aiCfg, categoryMappingPrompt: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prompt système — Réponses Emails & SAV</label>
              <textarea rows={3} value={aiCfg.savSystemPrompt} onChange={(e) => setAiCfg({ ...aiCfg, savSystemPrompt: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prompt système — Traduction multilingue</label>
              <textarea rows={3} value={aiCfg.translationPrompt} onChange={(e) => setAiCfg({ ...aiCfg, translationPrompt: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
          </div>
        </form>
      )}

      {/* 14. NORMES FR / UE PRODUITS */}
      {tab === 'standards' && (
        <StandardsSettingsTab
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          requestDelete={requestDelete}
          canWrite={canWrite}
          canDelete={canDelete}
        />
      )}

      {/* 15. RGPD EUROPÉEN & BANDEAU COOKIES CMP */}
      {tab === 'rgpd' && (
        <div className="space-y-5">
          <NativeCmpAdminSection onToast={onToast} canWrite={canWrite} />
          <RgpdSettingsTab
            data={data}
            company={company}
            setCompany={setCompany}
            onSaveCompany={() => handleSaveCompany()}
            onRefresh={onRefresh}
            onToast={onToast}
            canWrite={canWrite}
            saving={saving}
          />
        </div>
      )}

      {/* 16. PAGE CONTACT CLIENT & MODÈLES */}
      {tab === 'contact_client' && (
        <ContactClientSettingsTab
          company={company}
          setCompany={setCompany}
          onSaveCompany={() => handleSaveCompany()}
          canWrite={canWrite}
          saving={saving}
        />
      )}

      {/* MODAL LANGUE */}
      {langModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveLang} className="bg-white rounded-md border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingLang ? `Modifier la langue « ${editingLang.name} »` : 'Ajouter une nouvelle langue'}
              </h3>
              <button type="button" onClick={() => setLangModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Code ISO</label>
                <input
                  required
                  maxLength={5}
                  type="text"
                  value={langForm.isoCode}
                  onChange={(e) => setLangForm({ ...langForm, isoCode: e.target.value.toLowerCase() })}
                  placeholder="fr"
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded font-mono lowercase"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">Nom en français</label>
                <input
                  required
                  type="text"
                  value={langForm.name}
                  onChange={(e) => setLangForm({ ...langForm, name: e.target.value })}
                  placeholder="Japonais"
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">Nom natif</label>
                <input
                  required
                  type="text"
                  value={langForm.nativeName}
                  onChange={(e) => setLangForm({ ...langForm, nativeName: e.target.value })}
                  placeholder="日本語"
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Ordre</label>
                <input
                  type="number"
                  min={0}
                  value={langForm.sortOrder}
                  onChange={(e) => setLangForm({ ...langForm, sortOrder: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded font-mono"
                />
              </div>
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={langForm.isActive || langForm.isDefault}
                  disabled={langForm.isDefault}
                  onChange={(e) => setLangForm({ ...langForm, isActive: e.target.checked })}
                />
                <span>Langue activée sur le site et dans le catalogue</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={langForm.isDefault}
                  onChange={(e) => setLangForm({ ...langForm, isDefault: e.target.checked, isActive: e.target.checked ? true : langForm.isActive })}
                />
                <span>Définir comme langue par défaut de la boutique</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setLangModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded cursor-pointer">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL PAYS */}
      {countryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCountry} className="bg-white rounded-md border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingCountry ? 'Modifier le pays' : 'Ajouter un pays'}
              </h3>
              <button type="button" onClick={() => setCountryModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Code ISO</label>
                <input
                  required
                  maxLength={4}
                  type="text"
                  value={countryForm.isoCode}
                  onChange={(e) => setCountryForm({ ...countryForm, isoCode: e.target.value.toUpperCase() })}
                  placeholder="FR"
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded font-mono uppercase"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">Nom du pays</label>
                <input
                  required
                  type="text"
                  value={countryForm.name}
                  onChange={(e) => setCountryForm({ ...countryForm, name: e.target.value })}
                  placeholder="France"
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Zone géographique associée</label>
              <select
                value={countryForm.zoneId ?? ''}
                onChange={(e) => setCountryForm({ ...countryForm, zoneId: e.target.value ? Number(e.target.value) : null })}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                <option value="">Aucune zone</option>
                {data.shippingZones.map((z) => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={countryForm.shippingAllowed} onChange={(e) => setCountryForm({ ...countryForm, shippingAllowed: e.target.checked })} />
                <span>Livraison acceptée vers ce pays</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={countryForm.isActive} onChange={(e) => setCountryForm({ ...countryForm, isActive: e.target.checked })} />
                <span>Pays actif</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setCountryModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL TAXE TVA */}
      {taxModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveTax} className="bg-white rounded-md border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingTax ? 'Modifier la règle TVA' : 'Nouvelle règle TVA'}
              </h3>
              <button type="button" onClick={() => setTaxModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Nom</label>
              <input required type="text" value={taxForm.name} onChange={(e) => setTaxForm({ ...taxForm, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Taux (%)</label>
                <input required type="number" step="0.1" value={taxForm.rate} onChange={(e) => setTaxForm({ ...taxForm, rate: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded font-mono" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Code ISO Pays</label>
                <input required type="text" value={taxForm.countryIso} onChange={(e) => setTaxForm({ ...taxForm, countryIso: e.target.value.toUpperCase() })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded font-mono" />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Description</label>
              <input type="text" value={taxForm.description} onChange={(e) => setTaxForm({ ...taxForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded" />
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={taxForm.isDefault} onChange={(e) => setTaxForm({ ...taxForm, isDefault: e.target.checked })} />
                <span>Taxe par défaut</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={taxForm.isActive} onChange={(e) => setTaxForm({ ...taxForm, isActive: e.target.checked })} />
                <span>Règle active</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setTaxModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL ZONE GEOGRAPHIQUE */}
      {zoneModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveZone} className="bg-white rounded-md border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingZone ? 'Modifier la zone' : 'Nouvelle zone géographique'}
              </h3>
              <button type="button" onClick={() => setZoneModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Nom de la zone</label>
              <input required type="text" value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded" />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Codes pays ISO (séparés par des virgules)</label>
              <input required type="text" value={zoneForm.countries} onChange={(e) => setZoneForm({ ...zoneForm, countries: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded font-mono" />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={zoneForm.isActive} onChange={(e) => setZoneForm({ ...zoneForm, isActive: e.target.checked })} />
              <span>Zone active</span>
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setZoneModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL EMPLOYE & MATRICE DE DROITS, SESSION, MENUS & MODULES */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveEmployee} className="bg-white rounded-md border border-slate-200 max-w-3xl w-full p-5 space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingEmp ? 'Modifier l’employé, sa session & ses permissions' : 'Nouvel employé'}
              </h3>
              <button type="button" onClick={() => setEmpModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Prénom</label>
                <input required type="text" value={empForm.firstName} onChange={(e) => setEmpForm({ ...empForm, firstName: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Nom</label>
                <input required type="text" value={empForm.lastName} onChange={(e) => setEmpForm({ ...empForm, lastName: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Email de connexion</label>
                <input required type="email" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded font-mono" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Intitulé du rôle</label>
                <input required type="text" value={empForm.roleName} onChange={(e) => setEmpForm({ ...empForm, roleName: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-800 pt-1">
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input type="checkbox" checked={empForm.isSuperAdmin} onChange={(e) => setEmpForm({ ...empForm, isSuperAdmin: e.target.checked })} />
                <span>Super Administrateur (tous droits illimités)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={empForm.isActive} onChange={(e) => setEmpForm({ ...empForm, isActive: e.target.checked })} />
                <span>Compte actif</span>
              </label>
            </div>

            {/* Connexion employé, mot de passe & durée de validité du cookie de session */}
            <div className="p-3.5 rounded-md border border-indigo-200 bg-indigo-50/50 space-y-3 text-xs">
              <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-indigo-700" />
                <span>Sécurité de connexion &amp; Expiration du cookie de session</span>
              </div>
              <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="checkbox"
                  checked={empForm.requireLoginCredentials}
                  onChange={(e) => setEmpForm({ ...empForm, requireLoginCredentials: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  <strong>Demander identifiant (email) + mot de passe</strong> à cet employé (et redemander ses identifiants dès expiration du cookie de session).
                </span>
              </label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Mot de passe employé {editingEmp?.hasPassword ? '(déjà défini — laisser vide pour conserver)' : '(optionnel ou requis si verrouillage activé)'}
                  </label>
                  <div className="relative">
                    <input
                      type={showEmpPwd ? 'text' : 'password'}
                      value={empForm.newPassword}
                      onChange={(e) => setEmpForm({ ...empForm, newPassword: e.target.value })}
                      placeholder="Définir ou réinitialiser le mot de passe..."
                      className="w-full px-3 py-1.5 pr-9 text-xs border border-slate-300 rounded bg-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmpPwd((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                    >
                      {showEmpPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-indigo-700" />
                    <span>Durée de validité du cookie (en minutes)</span>
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={43200}
                      value={empForm.sessionTimeoutMinutes}
                      onChange={(e) => setEmpForm({ ...empForm, sessionTimeoutMinutes: Math.max(5, Number(e.target.value) || 480) })}
                      className="w-24 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                    />
                    <div className="flex flex-wrap gap-1">
                      {[
                        { m: 30, l: '30m' },
                        { m: 120, l: '2h' },
                        { m: 480, l: '8h' },
                        { m: 1440, l: '24h' },
                        { m: 10080, l: '7j' },
                        { m: 43200, l: '30j' },
                      ].map((p) => (
                        <button
                          key={p.m}
                          type="button"
                          onClick={() => setEmpForm({ ...empForm, sessionTimeoutMinutes: p.m })}
                          className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                            empForm.sessionTimeoutMinutes === p.m
                              ? 'bg-indigo-700 text-white border-indigo-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {p.l}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Règle 2FA individuelle, IP autorisées & horaires de travail */}
              <div className="pt-2.5 border-t border-indigo-200/70 grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Double authentification 2FA</span>
                  </label>
                  <select
                    value={empForm.twoFactorMode}
                    onChange={(e) => setEmpForm({ ...empForm, twoFactorMode: e.target.value as EmployeeTwoFactorMode })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="inherit">Suivre la politique globale</option>
                    <option value="required">Obligatoire pour cet employé</option>
                    <option value="optional">Optionnelle (si QR activé)</option>
                    <option value="disabled">Désactivée pour cet employé</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Liste blanche IP (optionnelle, séparées par virgules)
                  </label>
                  <input
                    type="text"
                    value={empForm.allowedIps}
                    onChange={(e) => setEmpForm({ ...empForm, allowedIps: e.target.value })}
                    placeholder="Ex: 82.64.10.25, 192.168.1.*"
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={empForm.allowedHours.enabled}
                      onChange={(e) =>
                        setEmpForm({
                          ...empForm,
                          allowedHours: { ...empForm.allowedHours, enabled: e.target.checked },
                        })
                      }
                    />
                    <span>Restreindre la plage horaire (Paris)</span>
                  </label>
                  {empForm.allowedHours.enabled && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="time"
                        value={empForm.allowedHours.start}
                        onChange={(e) =>
                          setEmpForm({
                            ...empForm,
                            allowedHours: { ...empForm.allowedHours, start: e.target.value },
                          })
                        }
                        className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                      <span className="text-slate-500">→</span>
                      <input
                        type="time"
                        value={empForm.allowedHours.end}
                        onChange={(e) =>
                          setEmpForm({
                            ...empForm,
                            allowedHours: { ...empForm.allowedHours, end: e.target.value },
                          })
                        }
                        className="px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                      <label className="flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(empForm.allowedHours.weekdaysOnly)}
                          onChange={(e) =>
                            setEmpForm({
                              ...empForm,
                              allowedHours: { ...empForm.allowedHours, weekdaysOnly: e.target.checked },
                            })
                          }
                        />
                        <span>Lun–Ven</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {!empForm.isSuperAdmin && (
              <>
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3">Section du logiciel</th>
                        <th className="py-2 px-3 text-center">Lecture</th>
                        <th className="py-2 px-3 text-center">Création / Édition</th>
                        <th className="py-2 px-3 text-center">Suppression</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {RBAC_SECTIONS.map((sec) => {
                        const p = empForm.permissions[sec.key] || { read: true, write: false, delete: false };
                        return (
                          <tr key={sec.key}>
                            <td className="py-2 px-3 font-medium text-slate-800">{sec.label}</td>
                            {(['read', 'write', 'delete'] as const).map((field) => (
                              <td key={field} className="py-2 px-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={Boolean(p[field])}
                                  onChange={(e) =>
                                    setEmpForm({
                                      ...empForm,
                                      permissions: {
                                        ...empForm.permissions,
                                        [sec.key]: { ...p, [field]: e.target.checked },
                                      },
                                    })
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Visibilité des menus latéraux par employé */}
                <div className="p-3.5 rounded-md border border-slate-200 space-y-2 text-xs">
                  <div className="font-semibold text-slate-900">
                    Menus visibles dans la barre latérale (décochez pour masquer un menu à cet employé)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {DEFAULT_ADMIN_MENU_ITEMS.map((menu) => {
                      const isHidden = empForm.hiddenMenus.includes(menu.id);
                      return (
                        <label
                          key={menu.id}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded border cursor-pointer ${
                            isHidden
                              ? 'bg-red-50/60 border-red-200 text-red-700 line-through'
                              : 'bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={!isHidden}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? empForm.hiddenMenus.filter((id) => id !== menu.id)
                                : [...empForm.hiddenMenus, menu.id];
                              setEmpForm({ ...empForm, hiddenMenus: next });
                            }}
                          />
                          <span className="truncate">{menu.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Visibilité des modules par employé */}
                <div className="p-3.5 rounded-md border border-slate-200 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">Accès et visibilité des Modules</div>
                    <label className="flex items-center gap-2 font-semibold text-blue-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={empForm.allowAllModules}
                        onChange={(e) => setEmpForm({ ...empForm, allowAllModules: e.target.checked })}
                      />
                      <span>Autoriser tous les modules ({data.modules.length})</span>
                    </label>
                  </div>
                  {!empForm.allowAllModules && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={empModuleSearch}
                        onChange={(e) => setEmpModuleSearch(e.target.value)}
                        placeholder="Filtrer les modules à autoriser (ex: Amazon, Stripe, BigBuy)..."
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                      />
                      <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 border border-slate-100 rounded bg-slate-50/50">
                        {data.modules
                          .filter((m) =>
                            !empModuleSearch.trim() ||
                            m.name.toLowerCase().includes(empModuleSearch.toLowerCase()) ||
                            m.code.toLowerCase().includes(empModuleSearch.toLowerCase())
                          )
                          .map((m) => {
                            const checked = empForm.allowedModuleCodes.includes(m.code);
                            return (
                              <label key={m.code} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-white cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const next = e.target.checked
                                      ? [...empForm.allowedModuleCodes, m.code]
                                      : empForm.allowedModuleCodes.filter((c) => c !== m.code);
                                    setEmpForm({ ...empForm, allowedModuleCodes: next });
                                  }}
                                />
                                <span className="truncate font-medium text-slate-800">{m.name}</span>
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setEmpModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded cursor-pointer disabled:opacity-50">
                Enregistrer l’employé
              </button>
            </div>
          </form>
        </div>
      )}
      </AttachedSubTabsHost>
      )}

      {/* Bandeau fixe d'actions en bas de page pour Paramétrage (standard du logiciel, zéro doublon) */}
      {(() => {
        // Les onglets autonomes ci-dessous affichent leur propre AdminStickyActionBar dédié
        const selfManagedStickyTabs: SettingsTab[] = [
          'storefront_builder',
          'admin_visual',
          'sku_settings',
          'ean13',
          'mpn',
          'storefront_menus_filters',
          'email_payments',
        ];
        if (selfManagedStickyTabs.includes(tab)) {
          return null;
        }

        const currentMeta = SETTINGS_SUBTAB_META[tab];
        const currentPillar = SETTINGS_PILLARS.find((p) => p.id === getPillarForSettingsTab(tab));

        let saveLabel: string | null = null;
        let onSaveClick: (() => void) | null = null;
        let extraSubtitle: string | null = null;

        switch (tab) {
          case 'company':
            saveLabel = 'Enregistrer société & logos';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'customers_settings':
            saveLabel = 'Enregistrer les paramètres clients';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'marketplace_stock':
            saveLabel = 'Enregistrer le stock Marketplaces';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'required_product_fields':
            saveLabel = 'Enregistrer les champs requis';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'pdf':
            saveLabel = 'Enregistrer le modèle PDF';
            onSaveClick = () => handleSavePdf();
            if (pdfDrafts[selectedPdfId]?.name) {
              extraSubtitle = `Modèle : ${pdfDrafts[selectedPdfId].name}`;
            }
            break;
          case 'shipping':
            if (carrierDraft) {
              saveLabel = 'Enregistrer le transporteur';
              onSaveClick = () => handleSaveCarrier();
              extraSubtitle = `Transporteur : ${carrierDraft.name || 'Nouveau'}`;
            }
            break;
          case 'prep_delays':
            saveLabel = 'Enregistrer les délais';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'delivery_badges':
            saveLabel = 'Enregistrer les badges';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'order_statuses':
            if (statusDraft) {
              saveLabel = 'Enregistrer le statut';
              onSaveClick = () => handleSaveStatus();
              extraSubtitle = `Statut : ${statusDraft.name || 'Nouveau'}`;
            }
            break;
          case 'order_layout':
            saveLabel = 'Enregistrer la mise en page';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'shop_urls':
            saveLabel = 'Enregistrer les URLs & Trafic';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'rgpd':
            saveLabel = 'Enregistrer RGPD';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'contact_client':
            saveLabel = 'Enregistrer Contact Client';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'logs':
            saveLabel = 'Enregistrer la rétention';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'workspaces':
            saveLabel = 'Enregistrer les espaces de travail';
            onSaveClick = () => handleSaveCompany();
            break;
          case 'ai':
            saveLabel = 'Enregistrer le paramétrage IA';
            onSaveClick = () => handleSaveAi();
            break;
          default:
            break;
        }

        const subtitleParts = [
          currentPillar ? `Rubrique : ${currentPillar.label}` : null,
          extraSubtitle,
        ].filter(Boolean);

        return (
          <AdminStickyActionBar
            title={`Paramétrage — ${currentMeta?.defaultLabel || tab}`}
            subtitle={subtitleParts.join(' · ') || 'Configuration du logiciel'}
            badge={
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                Configuration
              </span>
            }
            groups={[
              {
                key: 'nav',
                label: 'Raccourcis',
                content: (
                  <a
                    href="/?view=store"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Store className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Voir le site vitrine</span>
                    <span className="sm:hidden">Vitrine</span>
                  </a>
                ),
              },
              ...(saveLabel && onSaveClick
                ? [
                    {
                      key: 'save',
                      label: saveLabel,
                      content: (
                        <button
                          type="button"
                          onClick={onSaveClick}
                          disabled={saving || !canWrite}
                          className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-xs"
                        >
                          <Save className="w-3.5 h-3.5 shrink-0" />
                          <span>{saving ? 'Enregistrement...' : saveLabel}</span>
                        </button>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        );
      })()}
    </div>
  );
};
