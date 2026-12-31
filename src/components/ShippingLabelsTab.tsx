import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PackagePlus,
  Printer,
  Truck,
  Sparkles,
  RefreshCw,
  Search,
  Download,
  Upload,
  Settings,
  Box,
  TrendingUp,
  FileSpreadsheet,
  ScanBarcode,
  RotateCcw,
  Ban,
  MapPin,
  SlidersHorizontal,
  Plus,
  Edit3,
  Trash2,
  X,
  ClipboardCheck,
  ExternalLink,
  Check,
  PlugZap,
  Calculator,
} from 'lucide-react';
import { apiFetch, getNativeAdminToken } from '../lib/api.ts';
import { auth } from '../lib/firebase.ts';
import { formatDateFr, formatDateTimeFr } from '../lib/dateFormat.ts';
import { downloadShippingLabelsPdf, downloadShippingManifestPdf } from '../lib/shippingLabelPdf.ts';
import {
  formatEur,
  type BootstrapData,
  type Carrier,
  type OrderStatus,
  type ShippingHubSettings,
  type ShippingLabelRecord,
  type ShippingPackage,
} from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

interface ServiceCatalogEntry {
  code: string;
  name: string;
  carrierLabel: string;
  maxWeightKg: number;
  maxThicknessCm: number | null;
  isPickupPoint: boolean;
  delayLabel: string;
  supportsNoContractAggregator: boolean;
}

interface HubOrderItem {
  id: number;
  productId: number | null;
  variantId: number | null;
  sku: string;
  productName: string;
  variantLabel: string;
  quantity: number;
  stockSource: string;
  depotLocation: string;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

interface HubOrder {
  id: number;
  reference: string;
  createdAt: string;
  statusId: number | null;
  statusName: string;
  statusColor: string;
  statusTextColor: string;
  paymentStatus: string;
  carrierId: number | null;
  carrierName: string;
  carrierCode: string;
  trackingNumber: string;
  trackingUrl: string;
  totalTtc: number;
  shippingHt: number;
  shippingTtc: number;
  storageKind: 'internal_only' | 'mixed' | 'dropship_only';
  waveId: number | null;
  waveNumber: string | null;
  recipient: {
    firstName: string;
    lastName: string;
    company: string;
    address1: string;
    address2: string;
    postalCode: string;
    city: string;
    countryIso: string;
    phone: string;
    email: string;
  };
  items: HubOrderItem[];
  unitsCount: number;
  packing: {
    totalItemsWeightKg: number;
    totalWeightKg: number;
    totalVolumeCm3: number;
    canFitLettreSuivie: boolean;
    suggestedPackageId: number | null;
    suggestedPackageName: string;
    packagingCostHt: number;
    dimensions: { lengthCm: number; widthCm: number; heightCm: number };
    originalServiceCode: string;
    recommendedServiceCode: string;
    optimizationNotice: string;
  };
  estimatedCarrierCostHt: number;
  estimatedMarginHt: number;
  hasActiveLabel: boolean;
  latestLabel: ShippingLabelRecord | null;
}

interface QuoteRow {
  serviceCode: string;
  serviceName: string;
  carrierLabel: string;
  delayLabel: string;
  isPickupPoint: boolean;
  eligible: boolean;
  reason: string;
  costHt: number;
  publicGridHt: number;
  netMarginHt: number;
}

interface HubOverviewResponse {
  orders: HubOrder[];
  labels: ShippingLabelRecord[];
  packages: ShippingPackage[];
  services: ServiceCatalogEntry[];
  statuses: OrderStatus[];
  carriers: Carrier[];
  waves: Array<{ id: number; waveNumber: string; status: string; cartName: string; totalOrders: number }>;
  settings: ShippingHubSettings;
  kpis: {
    labelsTodayCount: number;
    totalLabelsCount: number;
    totalClientShippingHt: number;
    totalCarrierCostHt: number;
    totalPackagingCostHt: number;
    totalNetMarginHt: number;
    potentialSavingsHt: number;
  };
}

interface OrderDispatchDraft {
  serviceCode: string;
  packageId: number | null;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  parcelsCount: number;
  insuranceEur: number;
  signatureRequired: boolean;
  isReturnLabel: boolean;
  pickupPointId: string;
  pickupPointName: string;
  notes: string;
  recipient: HubOrder['recipient'];
  customsData: {
    enabled: boolean;
    category: 'merchandise' | 'gift' | 'documents' | 'commercial_sample' | 'returned_goods';
    hsCode: string;
    originCountryIso: string;
    declaredValueEur: number;
    contentsDescription: string;
  };
}

interface Props {
  data: BootstrapData;
  initialOrderId?: number | null;
  initialWaveId?: number | null;
  onClearExternalFilter?: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

type HubSubTab = 'dispatch' | 'lettre_suivie' | 'history' | 'packages' | 'settings';

function getZoneFromIso(iso: string): 'fr' | 'eu' | 'world' {
  const c = (iso || 'FR').trim().toUpperCase();
  if (c === 'FR' || c === 'MC') return 'fr';
  const eu = new Set([
    'BE', 'LU', 'DE', 'NL', 'ES', 'IT', 'PT', 'AT', 'IE', 'DK', 'SE', 'FI',
    'PL', 'CZ', 'SK', 'HU', 'RO', 'BG', 'HR', 'SI', 'GR', 'EE', 'LV', 'LT', 'MT', 'CY',
  ]);
  return eu.has(c) ? 'eu' : 'world';
}

export const ShippingLabelsTab: React.FC<Props> = ({
  data,
  initialOrderId,
  initialWaveId,
  onClearExternalFilter,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [subTab, setSubTab] = useState<HubSubTab>('dispatch');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<HubOverviewResponse | null>(null);

  // Filtres vue À expédier
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [storageFilter, setStorageFilter] = useState<'all' | 'internal_only' | 'mixed' | 'dropship_only'>('internal_only');
  const [waveFilter, setWaveFilter] = useState<string>(() => (initialWaveId ? String(initialWaveId) : 'all'));
  const [zoneFilter, setZoneFilter] = useState<'all' | 'fr' | 'eu' | 'world'>('all');
  const [labelStateFilter, setLabelStateFilter] = useState<'unlabeled' | 'all'>('unlabeled');

  // Sélection & réglages du lot courant
  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
  const [draftsByOrder, setDraftsByOrder] = useState<Record<number, OrderDispatchDraft>>({});
  const [labelFormat, setLabelFormat] = useState<'10x15' | 'a4_4up'>('10x15');
  const [batchTargetStatusId, setBatchTargetStatusId] = useState<number | ''>('');
  const [autoUpdateOrder, setAutoUpdateOrder] = useState(true);
  const [autoSendEmail, setAutoSendEmail] = useState(true);
  const [autoDownloadPdf, setAutoDownloadPdf] = useState(true);

  // Modale d'édition complète d'expédition + comparateur devis
  const [editingOrder, setEditingOrder] = useState<HubOrder | null>(null);
  const [modalQuotes, setModalQuotes] = useState<QuoteRow[]>([]);
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [addressValidationMsg, setAddressValidationMsg] = useState<{ ok: boolean; text: string; suggestions: string[] } | null>(null);

  // Sous-onglet Lettre Suivie MonTimbrenLigne Pro
  const [lsSelectedIds, setLsSelectedIds] = useState<number[]>([]);
  const [importText, setImportText] = useState('');
  const [importServiceCode, setImportServiceCode] = useState<'lettre_verte_suivie' | 'lettre_plus_suivie'>('lettre_verte_suivie');
  const [importTargetStatusId, setImportTargetStatusId] = useState<number | ''>('');
  const [importSendEmail, setImportSendEmail] = useState(true);
  const [scanPairRef, setScanPairRef] = useState('');
  const [scanPairTracking, setScanPairTracking] = useState('');

  // Sous-onglet Historique & Bordereaux
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('all');
  const [selectedLabelIds, setSelectedLabelIds] = useState<number[]>([]);

  // Sous-onglet Emballages & Simulateur
  const [editingPkg, setEditingPkg] = useState<Partial<ShippingPackage> | null>(null);
  const [simWeight, setSimWeight] = useState(0.45);
  const [simLength, setSimLength] = useState(24);
  const [simWidth, setSimWidth] = useState(17);
  const [simHeight, setSimHeight] = useState(2.8);
  const [simCountry, setSimCountry] = useState('FR');
  const [simClientPaid, setSimClientPaid] = useState(6.9);
  const [simPkgCost, setSimPkgCost] = useState(0.35);
  const [simQuotes, setSimQuotes] = useState<QuoteRow[]>([]);

  // Sous-onglet Paramètres Connecteurs
  const [settingsForm, setSettingsForm] = useState<Partial<ShippingHubSettings> & {
    boxtalPassword?: string;
    boxtalApiKey?: string;
    sendcloudPublicKey?: string;
    sendcloudSecretKey?: string;
    packlinkApiKey?: string;
    laposteOkapiKey?: string;
  }>({});
  const [testConnectionResult, setTestConnectionResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [liveMethods, setLiveMethods] = useState<Array<{ id: number; name: string; carrier: string; minWeightKg: number; maxWeightKg: number }>>([]);
  const [loadingLiveMethods, setLoadingLiveMethods] = useState(false);

  // Recherche Points Relais (Sendcloud / Sandbox)
  const [pickupPoints, setPickupPoints] = useState<
    Array<{ id: string; name: string; address: string; postalCode: string; city: string; carrier: string; distanceMeters: number }>
  >([]);
  const [pickupPointsSource, setPickupPointsSource] = useState<'sendcloud' | 'sandbox' | null>(null);
  const [loadingPickupPoints, setLoadingPickupPoints] = useState(false);

  const handleDownloadOfficialPdf = async (lbl: ShippingLabelRecord) => {
    try {
      let token = getNativeAdminToken();
      if (!token && auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }
      if (!token) {
        onToast('Session expirée : reconnectez-vous pour télécharger le PDF officiel.', 'error');
        return;
      }
      const resp = await fetch(`/api/shipping-hub/labels/${lbl.id}/official-pdf`, {
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as any;
        throw new Error(errJson?.error || `HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `etiquette-officielle-${lbl.orderReference || lbl.labelNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      onToast(`PDF officiel transporteur téléchargé (${lbl.orderReference}).`);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de récupérer le PDF officiel transporteur.', 'error');
    }
  };

  const handleSearchPickupPoints = async (ord: HubOrder, draft: OrderDispatchDraft) => {
    setLoadingPickupPoints(true);
    try {
      const res = await apiFetch<{
        source: 'sendcloud' | 'sandbox';
        points: Array<{ id: string; name: string; address: string; postalCode: string; city: string; carrier: string; distanceMeters: number }>;
      }>('/api/shipping-hub/pickup-points', {
        method: 'POST',
        body: JSON.stringify({
          postalCode: draft.recipient.postalCode,
          countryIso: draft.recipient.countryIso || 'FR',
          city: draft.recipient.city,
          serviceCode: draft.serviceCode,
        }),
      });
      setPickupPoints(res.points || []);
      setPickupPointsSource(res.source || null);
      if (!res.points || res.points.length === 0) {
        onToast('Aucun point relais trouvé pour ce code postal.', 'error');
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur recherche points relais.', 'error');
      setPickupPoints([]);
    } finally {
      setLoadingPickupPoints(false);
    }
  };

  const buildDraftForOrder = useCallback((ord: HubOrder): OrderDispatchDraft => {
    const rec = ord.recipient;
    return {
      serviceCode: ord.packing.recommendedServiceCode || 'colissimo_domicile',
      packageId: ord.packing.suggestedPackageId || null,
      weightKg: ord.packing.totalWeightKg || 0.35,
      lengthCm: ord.packing.dimensions.lengthCm || 20,
      widthCm: ord.packing.dimensions.widthCm || 15,
      heightCm: ord.packing.dimensions.heightCm || 10,
      parcelsCount: 1,
      insuranceEur: 0,
      signatureRequired: ord.packing.recommendedServiceCode === 'colissimo_signature',
      isReturnLabel: false,
      pickupPointId: '',
      pickupPointName: '',
      notes: '',
      recipient: { ...rec },
      customsData: {
        enabled: getZoneFromIso(rec.countryIso) === 'world',
        category: 'merchandise',
        hsCode: '',
        originCountryIso: 'FR',
        declaredValueEur: Number(ord.totalTtc || 0),
        contentsDescription: ord.items.map((i) => i.productName).join(', ').slice(0, 180),
      },
    };
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<HubOverviewResponse>('/api/shipping-hub/overview');
      setOverview(res);
      setLabelFormat(res.settings?.defaultLabelFormat || '10x15');
      setAutoSendEmail(res.settings?.autoSendTrackingEmail !== false);
      setSettingsForm({ ...res.settings });

      // Préparer les brouillons locaux par commande
      setDraftsByOrder((prev) => {
        const next = { ...prev };
        for (const o of res.orders) {
          if (!next[o.id]) next[o.id] = buildDraftForOrder(o);
        }
        return next;
      });

      // Déterminer statut cible par défaut (« Expédiée »)
      setBatchTargetStatusId((prev) => {
        if (prev !== '') return prev;
        if (res.settings?.autoTargetOrderStatusId) return res.settings.autoTargetOrderStatusId;
        const shipped = res.statuses.find((s) => /expédi|expedi|en cours de livraison/i.test(s.name));
        return shipped?.id || '';
      });
      setImportTargetStatusId((prev) => {
        if (prev !== '') return prev;
        if (res.settings?.autoTargetOrderStatusId) return res.settings.autoTargetOrderStatusId;
        const shipped = res.statuses.find((s) => /expédi|expedi/i.test(s.name));
        return shipped?.id || '';
      });
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement Centre Expéditions.', 'error');
    } finally {
      setLoading(false);
    }
  }, [buildDraftForOrder, onToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Prise en charge deep-link depuis WavePicking ou OrdersView
  useEffect(() => {
    if (!overview) return;
    if (initialWaveId) {
      setWaveFilter(String(initialWaveId));
      setStorageFilter('all');
      setLabelStateFilter('all');
      const ids = overview.orders.filter((o) => o.waveId === initialWaveId).map((o) => o.id).slice(0, 50);
      if (ids.length > 0) setSelectedOrderIds(ids);
      setSubTab('dispatch');
    }
  }, [initialWaveId, overview]);

  useEffect(() => {
    if (!overview || !initialOrderId) return;
    const hit = overview.orders.find((o) => o.id === initialOrderId);
    if (hit) {
      setStorageFilter('all');
      setLabelStateFilter('all');
      setSearchQuery(hit.reference);
      setSelectedOrderIds([hit.id]);
      setSubTab('dispatch');
      setEditingOrder(hit);
    }
  }, [initialOrderId, overview]);

  // Requête devis live dès qu'on ouvre la modale détaillée
  const refreshModalQuotes = useCallback(
    async (draft: OrderDispatchDraft, ord: HubOrder) => {
      setLoadingQuotes(true);
      try {
        const pkg = overview?.packages.find((p) => p.id === draft.packageId);
        const res = await apiFetch<{ quotes: QuoteRow[] }>('/api/shipping-hub/quote', {
          method: 'POST',
          body: JSON.stringify({
            weightKg: Math.max(0.02, Number(draft.weightKg || 0.3)),
            lengthCm: Number(draft.lengthCm || 20),
            widthCm: Number(draft.widthCm || 15),
            heightCm: Number(draft.heightCm || 10),
            countryIso: draft.recipient.countryIso || 'FR',
            parcelsCount: Number(draft.parcelsCount || 1),
            insuranceEur: Number(draft.insuranceEur || 0),
            clientShippingPaidHt: draft.isReturnLabel ? 0 : Number(ord.shippingHt || 0),
            packagingCostHt: Number(pkg?.packagingCostHt || 0.45),
          }),
        });
        setModalQuotes(res.quotes || []);
      } catch {
        setModalQuotes([]);
      } finally {
        setLoadingQuotes(false);
      }
    },
    [overview?.packages]
  );

  useEffect(() => {
    if (!editingOrder) return;
    const d = draftsByOrder[editingOrder.id] || buildDraftForOrder(editingOrder);
    void refreshModalQuotes(d, editingOrder);
    setAddressValidationMsg(null);
    setPickupPoints([]);
    setPickupPointsSource(null);
  }, [editingOrder, buildDraftForOrder]); // eslint-disable-line react-hooks/exhaustive-deps

  const packagesById = useMemo(
    () => new Map((overview?.packages || []).map((p) => [p.id, p])),
    [overview?.packages]
  );

  // Estimation côté client immédiate pour la liste (alignée sur les grilles serveur)
  const estimateDraftCostHt = useCallback(
    (ord: HubOrder, draft: OrderDispatchDraft): { carrierCostHt: number; packagingCostHt: number; netMarginHt: number } => {
      const pkg = draft.packageId ? packagesById.get(draft.packageId) : null;
      const pkgCost = Number(pkg?.packagingCostHt ?? ord.packing.packagingCostHt ?? 0.45);
      // Estimation rapide par rapport à l'estimation serveur initiale ou recalcul
      const zone = getZoneFromIso(draft.recipient.countryIso);
      const w = Math.max(0.02, draft.weightKg) / Math.max(1, draft.parcelsCount);
      let base = 5.58;
      if (draft.serviceCode === 'lettre_verte_suivie' || draft.serviceCode === 'lettre_plus_suivie') {
        if (zone === 'fr') base = w <= 0.1 ? 2.98 : w <= 0.25 ? 4.68 : w <= 0.5 ? 6.2 : w <= 1 ? 7.75 : 9.45;
        else base = w <= 0.25 ? 9.9 : 14.5;
        if (draft.serviceCode === 'lettre_plus_suivie') base += 1.45;
      } else if (draft.serviceCode.startsWith('colissimo')) {
        if (zone === 'fr') base = w <= 0.25 ? 4.16 : w <= 0.5 ? 5.58 : w <= 1 ? 7.12 : w <= 2 ? 8.21 : w <= 5 ? 12.62 : 18.33;
        else if (zone === 'eu') base = w <= 1 ? 13.9 : w <= 2 ? 15.8 : 22.0;
        else base = w <= 1 ? 27.9 : 39.0;
        if (draft.serviceCode === 'colissimo_signature') base += 1.25;
        if (draft.serviceCode === 'colissimo_relais' && zone === 'fr') base = Math.max(3.65, base - 0.85);
      } else if (draft.serviceCode === 'chronopost_relais') {
        base = w <= 1 ? 4.95 : w <= 2 ? 5.95 : w <= 4 ? 7.95 : 11.9;
      } else if (draft.serviceCode.startsWith('chronopost')) {
        base = zone === 'fr' ? (w <= 1 ? 16.9 : w <= 2 ? 19.5 : 24.9) : 29.0;
        if (draft.serviceCode === 'chronopost_18') base = Math.max(9.9, base - 2.4);
      } else if (draft.serviceCode === 'mondial_relay') {
        base = w <= 0.5 ? 3.58 : w <= 1 ? 4.16 : w <= 2 ? 4.99 : 6.95;
      }
      const prov = overview?.settings?.activeProvider || 'native_sandbox';
      const factor = !draft.serviceCode.startsWith('lettre') && (prov === 'boxtal' || prov === 'sendcloud' || prov === 'packlink') ? 0.82 : 1;
      const ins = draft.insuranceEur > 0 ? Math.max(1.5, draft.insuranceEur * 0.012) : 0;
      const carrierCostHt = Number((base * Math.max(1, draft.parcelsCount) * factor + ins).toFixed(2));
      const paid = draft.isReturnLabel ? 0 : Number(ord.shippingHt || 0);
      const netMarginHt = Number((paid - carrierCostHt - pkgCost).toFixed(2));
      return { carrierCostHt, packagingCostHt: pkgCost, netMarginHt };
    },
    [overview?.settings?.activeProvider, packagesById]
  );

  const filteredOrders = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.orders.filter((o) => {
      if (labelStateFilter === 'unlabeled' && o.hasActiveLabel) return false;
      if (statusFilter !== 'all' && String(o.statusId || '') !== statusFilter) return false;
      if (storageFilter !== 'all' && o.storageKind !== storageFilter) return false;
      if (waveFilter !== 'all' && String(o.waveId || '') !== waveFilter) return false;
      if (zoneFilter !== 'all' && getZoneFromIso(o.recipient.countryIso) !== zoneFilter) return false;
      if (!q) return true;
      return (
        o.reference.toLowerCase().includes(q) ||
        `${o.recipient.firstName} ${o.recipient.lastName}`.toLowerCase().includes(q) ||
        o.recipient.postalCode.toLowerCase().includes(q) ||
        o.recipient.city.toLowerCase().includes(q) ||
        o.trackingNumber.toLowerCase().includes(q) ||
        o.items.some((it) => it.sku.toLowerCase().includes(q) || it.productName.toLowerCase().includes(q))
      );
    });
  }, [overview, labelStateFilter, statusFilter, storageFilter, waveFilter, zoneFilter, searchQuery]);

  const lettreSuivieOrders = useMemo(() => {
    if (!overview) return [];
    return overview.orders.filter((o) => !o.hasActiveLabel && (o.packing.canFitLettreSuivie || o.packing.recommendedServiceCode.startsWith('lettre')));
  }, [overview]);

  const filteredHistoryLabels = useMemo(() => {
    if (!overview) return [];
    const q = historySearch.trim().toLowerCase();
    return overview.labels.filter((l) => {
      if (historyStatusFilter !== 'all' && l.status !== historyStatusFilter) return false;
      if (!q) return true;
      return (
        l.labelNumber.toLowerCase().includes(q) ||
        l.orderReference.toLowerCase().includes(q) ||
        l.trackingNumber.toLowerCase().includes(q) ||
        l.carrierName.toLowerCase().includes(q) ||
        `${l.recipientSnapshot?.firstName || ''} ${l.recipientSnapshot?.lastName || ''}`.toLowerCase().includes(q)
      );
    });
  }, [overview, historySearch, historyStatusFilter]);

  const updateOrderDraft = (orderId: number, patch: Partial<OrderDispatchDraft>) => {
    const ord = overview?.orders.find((o) => o.id === orderId);
    setDraftsByOrder((prev) => {
      const base = prev[orderId] || (ord ? buildDraftForOrder(ord) : null);
      if (!base) return prev;
      return { ...prev, [orderId]: { ...base, ...patch } };
    });
  };

  const handlePackageChangeForOrder = (ord: HubOrder, packageId: number | null) => {
    const draft = draftsByOrder[ord.id] || buildDraftForOrder(ord);
    const pkg = packageId ? packagesById.get(packageId) : null;
    const prevPkg = draft.packageId ? packagesById.get(draft.packageId) : null;
    const itemsNetW = Math.max(0.02, draft.weightKg - (prevPkg ? prevPkg.tareWeightGrams / 1000 : 0));
    const nextW = Number((itemsNetW + (pkg ? pkg.tareWeightGrams / 1000 : 0)).toFixed(3));
    const patch: Partial<OrderDispatchDraft> = {
      packageId,
      weightKg: nextW,
      ...(pkg
        ? {
            lengthCm: pkg.maxLengthCm,
            widthCm: pkg.maxWidthCm,
            heightCm: pkg.maxHeightCm,
          }
        : {}),
    };
    updateOrderDraft(ord.id, patch);
    if (editingOrder?.id === ord.id) {
      void refreshModalQuotes({ ...draft, ...patch }, ord);
    }
  };

  const handleGenerateLabels = async (orderIds: number[]) => {
    if (!canWrite || !overview) return;
    if (orderIds.length === 0) {
      onToast('Sélectionnez au moins une commande à affranchir.', 'error');
      return;
    }
    if (orderIds.length > 50) {
      onToast('Maximum 50 commandes par lot d’affranchissement.', 'error');
      return;
    }

    setBusy(true);
    try {
      const items = orderIds
        .map((id) => {
          const ord = overview.orders.find((o) => o.id === id);
          if (!ord) return null;
          const d = draftsByOrder[id] || buildDraftForOrder(ord);
          return {
            orderId: id,
            waveId: ord.waveId,
            serviceCode: d.serviceCode,
            packageId: d.packageId,
            weightKg: Number(d.weightKg || 0.35),
            lengthCm: Number(d.lengthCm || 20),
            widthCm: Number(d.widthCm || 15),
            heightCm: Number(d.heightCm || 10),
            parcelsCount: Number(d.parcelsCount || 1),
            insuranceEur: Number(d.insuranceEur || 0),
            signatureRequired: d.signatureRequired,
            isReturnLabel: d.isReturnLabel,
            pickupPointId: d.pickupPointId,
            pickupPointName: d.pickupPointName,
            labelFormat,
            notes: d.notes,
            recipient: d.recipient,
            customsData: d.customsData,
          };
        })
        .filter(Boolean);

      const res = await apiFetch<{
        labels: ShippingLabelRecord[];
        updatedOrdersCount: number;
        emailsSentCount: number;
        decrementedConsumablesCount?: number;
      }>(
        '/api/shipping-hub/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            items,
            updateOrderTrackingAndCarrier: autoUpdateOrder,
            targetOrderStatusId: batchTargetStatusId === '' ? null : Number(batchTargetStatusId),
            sendTrackingEmail: autoSendEmail,
          }),
        }
      );

      onToast(
        `${res.labels.length} étiquette(s) affranchie(s) ! ${res.updatedOrdersCount} commande(s) mise(s) à jour · ${res.emailsSentCount} e-mail(s) suivi envoyé(s).`
      );

      if (typeof window !== 'undefined' && (res.decrementedConsumablesCount || 0) > 0) {
        window.dispatchEvent(new CustomEvent('erp-consumables-updated'));
      }

      if (autoDownloadPdf && res.labels.length > 0) {
        const officialLabels = res.labels.filter((l) => l.externalLabelUrl);
        if (officialLabels.length > 0) {
          for (const ol of officialLabels) {
            await handleDownloadOfficialPdf(ol);
          }
        }
        const localLabels = res.labels.filter((l) => !l.externalLabelUrl);
        if (localLabels.length > 0) {
          await downloadShippingLabelsPdf(localLabels, data.company, labelFormat);
        }
      }

      setSelectedOrderIds([]);
      setEditingOrder(null);
      await loadOverview();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la génération des étiquettes.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleValidateAddress = async (postalCode: string, city: string, countryIso: string) => {
    try {
      const res = await apiFetch<{ valid: boolean; exactMatch: boolean; suggestions: string[] }>(
        '/api/shipping-hub/validate-address',
        {
          method: 'POST',
          body: JSON.stringify({ postalCode, city, countryIso }),
        }
      );
      if (res.suggestions.length === 0) {
        setAddressValidationMsg({
          ok: res.valid,
          text: countryIso.toUpperCase() === 'FR' ? 'Code postal non reconnu par La Poste / Etalab.' : 'Format international accepté.',
          suggestions: [],
        });
      } else if (res.exactMatch) {
        setAddressValidationMsg({
          ok: true,
          text: `Commune validée (${postalCode} ${res.suggestions[0]}).`,
          suggestions: res.suggestions,
        });
      } else {
        setAddressValidationMsg({
          ok: false,
          text: `Ville différente pour le CP ${postalCode} : cliquez pour corriger.`,
          suggestions: res.suggestions,
        });
      }
    } catch {
      onToast('Impossible de vérifier le code postal.', 'error');
    }
  };

  const handleExportMonTimbrenLigne = async () => {
    const ids = lsSelectedIds.length > 0 ? lsSelectedIds : lettreSuivieOrders.map((o) => o.id).slice(0, 100);
    if (ids.length === 0) {
      onToast('Aucune commande éligible Lettre Suivie à exporter.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ csvContent: string; filename: string; rowsCount: number }>(
        '/api/shipping-hub/montimbrenligne/export',
        { method: 'POST', body: JSON.stringify({ orderIds: ids }) }
      );
      const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(url);
      onToast(`CSV MonTimbrenLigne Pro téléchargé (${res.rowsCount} commande(s)).`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur export CSV MonTimbrenLigne.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleImportMonTimbrenLigne = async () => {
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const entries: Array<{ orderReference: string; trackingNumber: string; serviceCode: 'lettre_verte_suivie' | 'lettre_plus_suivie' }> = [];

    for (const ln of lines) {
      const parts = ln.split(/[;,\t]+/).map((p) => p.replace(/^"|"$/g, '').trim()).filter(Boolean);
      if (parts.length < 2) continue;
      if (/^ref/i.test(parts[0]) && /suivi|track/i.test(parts[1])) continue;
      entries.push({
        orderReference: parts[0],
        trackingNumber: parts[1],
        serviceCode: importServiceCode,
      });
    }

    if (entries.length === 0) {
      onToast('Saisissez au moins une ligne « Reference ; NumeroSuivi ».', 'error');
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch<{ matched: number; notFound: string[] }>(
        '/api/shipping-hub/montimbrenligne/import-tracking',
        {
          method: 'POST',
          body: JSON.stringify({
            entries,
            targetOrderStatusId: importTargetStatusId === '' ? null : Number(importTargetStatusId),
            sendTrackingEmail: importSendEmail,
          }),
        }
      );
      onToast(
        `${res.matched} suivi(s) Lettre Suivie importé(s) et associé(s) !${
          res.notFound.length > 0 ? ` Introuvables : ${res.notFound.join(', ')}` : ''
        }`
      );
      setImportText('');
      await loadOverview();
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur réimport suivi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateManifest = async () => {
    if (!overview) return;
    const ids =
      selectedLabelIds.length > 0
        ? selectedLabelIds
        : filteredHistoryLabels.filter((l) => l.status !== 'cancelled').map((l) => l.id).slice(0, 100);
    if (ids.length === 0) {
      onToast('Sélectionnez au moins une étiquette valide pour le bordereau.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ manifestRef: string; labels: ShippingLabelRecord[] }>(
        '/api/shipping-hub/labels/manifest',
        { method: 'POST', body: JSON.stringify({ labelIds: ids }) }
      );
      downloadShippingManifestPdf(res.labels, data.company, res.manifestRef);
      onToast(`Bordereau ${res.manifestRef} généré (${res.labels.length} colis).`);
      setSelectedLabelIds([]);
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur création bordereau.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPkg || !canWrite) return;
    setBusy(true);
    try {
      const payload = {
        code: String(editingPkg.code || 'COLIS'),
        name: String(editingPkg.name || ''),
        packageType: editingPkg.packageType || 'box',
        carrierHint: editingPkg.carrierHint || 'any',
        maxLengthCm: Number(editingPkg.maxLengthCm || 20),
        maxWidthCm: Number(editingPkg.maxWidthCm || 15),
        maxHeightCm: Number(editingPkg.maxHeightCm || 10),
        tareWeightGrams: Number(editingPkg.tareWeightGrams || 80),
        maxWeightKg: Number(editingPkg.maxWeightKg || 5),
        packagingCostHt: Number(editingPkg.packagingCostHt || 0.45),
        isLettreSuivieCompatible: Boolean(editingPkg.isLettreSuivieCompatible),
        isDefault: Boolean(editingPkg.isDefault),
        isActive: editingPkg.isActive !== false,
      };
      if (editingPkg.id) {
        await apiFetch(`/api/shipping-hub/packages/${editingPkg.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onToast('Emballage mis à jour.');
      } else {
        await apiFetch('/api/shipping-hub/packages', { method: 'POST', body: JSON.stringify(payload) });
        onToast('Emballage ajouté à l’entrepôt.');
      }
      setEditingPkg(null);
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde emballage.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSimulator = async () => {
    try {
      const res = await apiFetch<{ quotes: QuoteRow[] }>('/api/shipping-hub/quote', {
        method: 'POST',
        body: JSON.stringify({
          weightKg: simWeight,
          lengthCm: simLength,
          widthCm: simWidth,
          heightCm: simHeight,
          countryIso: simCountry,
          clientShippingPaidHt: simClientPaid,
          packagingCostHt: simPkgCost,
        }),
      });
      setSimQuotes(res.quotes || []);
    } catch (err: any) {
      onToast(err?.message || 'Erreur simulation.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/shipping-hub/settings', {
        method: 'PUT',
        body: JSON.stringify(settingsForm),
      });
      onToast('Paramètres transporteurs & règles enregistrés.');
      await loadOverview();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde paramètres.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTestConnection = async (provider: string) => {
    setTestConnectionResult(null);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; error?: string }>(
        '/api/shipping-hub/test-connection',
        { method: 'POST', body: JSON.stringify({ provider }) }
      );
      setTestConnectionResult({ ok: res.ok, text: res.message || res.error || 'OK' });
    } catch (err: any) {
      setTestConnectionResult({ ok: false, text: err?.message || 'Échec du test de connexion.' });
    }
  };

  const handleLoadLiveMethods = async () => {
    setLoadingLiveMethods(true);
    try {
      const res = await apiFetch<{
        methods: Array<{ id: number; name: string; carrier: string; minWeightKg: number; maxWeightKg: number }>;
      }>('/api/shipping-hub/live-methods');
      setLiveMethods(res.methods || []);
      onToast(`${(res.methods || []).length} méthode(s) Sendcloud récupérée(s).`);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de charger les méthodes Sendcloud.', 'error');
    } finally {
      setLoadingLiveMethods(false);
    }
  };

  const internalReadyCount = useMemo(
    () => (overview?.orders || []).filter((o) => !o.hasActiveLabel && o.storageKind === 'internal_only').length,
    [overview?.orders]
  );

  const selectedMarginPreview = useMemo(() => {
    if (!overview || selectedOrderIds.length === 0) return null;
    let clientHt = 0;
    let costHt = 0;
    let marginHt = 0;
    let weightKg = 0;
    for (const id of selectedOrderIds) {
      const ord = overview.orders.find((o) => o.id === id);
      if (!ord) continue;
      const d = draftsByOrder[id] || buildDraftForOrder(ord);
      const est = estimateDraftCostHt(ord, d);
      clientHt += d.isReturnLabel ? 0 : ord.shippingHt;
      costHt += est.carrierCostHt + est.packagingCostHt;
      marginHt += est.netMarginHt;
      weightKg += d.weightKg;
    }
    return {
      clientHt: Number(clientHt.toFixed(2)),
      costHt: Number(costHt.toFixed(2)),
      marginHt: Number(marginHt.toFixed(2)),
      weightKg: Number(weightKg.toFixed(2)),
    };
  }, [overview, selectedOrderIds, draftsByOrder, buildDraftForOrder, estimateDraftCostHt]);

  return (
    <div className="space-y-4">
      {/* Bandeau En-tête & KPI Magasinier / Rentabilité Frais de port */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-blue-700" />
                <span>Centre d’Expéditions, Colisage &amp; Affranchissement Transporteurs</span>
              </h2>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                  overview?.settings?.environment === 'production'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
              >
                {overview?.settings?.environment === 'production'
                  ? `PRODUCTION (${overview?.settings?.activeProvider?.toUpperCase()})`
                  : `MODE SANDBOX (${overview?.settings?.activeProvider?.toUpperCase() || 'NATIF'})`}
              </span>
              {(initialWaveId || initialOrderId) && onClearExternalFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setWaveFilter('all');
                    setSearchQuery('');
                    onClearExternalFilter();
                  }}
                  className="px-2 py-0.5 rounded text-[11px] bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  <span>Réinitialiser le filtre ciblé</span>
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Solution 100 % sans contrat pro obligatoire : affranchissez Lettre Suivie, Colissimo, Chronopost et Mondial Relay,
              optimisez vos cartons (≤ 3 cm) et pilotez votre bénéfice réel sur les frais de port.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadOverview()}
            className="px-3 py-1.5 border border-slate-300 rounded-md bg-white hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>

        {/* Cartes KPI */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
            <div className="text-[11px] text-blue-700 font-semibold">À affranchir (Entrepôt)</div>
            <div className="text-xl font-black text-blue-950 font-mono mt-0.5">{internalReadyCount}</div>
            <div className="text-[10px] text-blue-700">Stock réel prêt à partir</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-600 font-semibold">Étiquettes du jour</div>
            <div className="text-xl font-black text-slate-900 font-mono mt-0.5">{overview?.kpis.labelsTodayCount ?? 0}</div>
            <div className="text-[10px] text-slate-500">Total archivé : {overview?.kpis.totalLabelsCount ?? 0}</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-600 font-semibold">Port encaissé clients HT</div>
            <div className="text-xl font-black text-slate-900 font-mono mt-0.5">
              {formatEur(overview?.kpis.totalClientShippingHt ?? 0)}
            </div>
            <div className="text-[10px] text-slate-500">Sur colis générés</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-600 font-semibold">Coût port + emballages</div>
            <div className="text-xl font-black text-slate-900 font-mono mt-0.5">
              {formatEur((overview?.kpis.totalCarrierCostHt ?? 0) + (overview?.kpis.totalPackagingCostHt ?? 0))}
            </div>
            <div className="text-[10px] text-slate-500">
              dont cartons : {formatEur(overview?.kpis.totalPackagingCostHt ?? 0)}
            </div>
          </div>
          <div
            className={`p-3 rounded-lg border ${
              (overview?.kpis.totalNetMarginHt ?? 0) >= 0
                ? 'bg-emerald-50 border-emerald-300'
                : 'bg-rose-50 border-rose-300'
            }`}
          >
            <div className="text-[11px] font-bold flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Bénéfice net Port HT</span>
            </div>
            <div
              className={`text-xl font-black font-mono mt-0.5 ${
                (overview?.kpis.totalNetMarginHt ?? 0) >= 0 ? 'text-emerald-800' : 'text-rose-800'
              }`}
            >
              {(overview?.kpis.totalNetMarginHt ?? 0) >= 0 ? '+' : ''}
              {formatEur(overview?.kpis.totalNetMarginHt ?? 0)}
            </div>
            <div className="text-[10px] opacity-80">Gain ou perte réelle port</div>
          </div>
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
            <div className="text-[11px] text-amber-800 font-bold flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Économies possibles</span>
            </div>
            <div className="text-xl font-black text-amber-900 font-mono mt-0.5">
              +{formatEur(overview?.kpis.potentialSavingsHt ?? 0)}
            </div>
            <div className="text-[10px] text-amber-800">Via bascule Lettre Suivie ≤ 3 cm</div>
          </div>
        </div>

        {/* Navigation 5 sous-onglets */}
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-lg border border-slate-200 text-xs font-bold">
          {[
            { id: 'dispatch' as const, label: `À expédier (${filteredOrders.length})`, icon: <Truck className="w-3.5 h-3.5" /> },
            { id: 'lettre_suivie' as const, label: `Lettre Suivie MonTimbrenLigne (${lettreSuivieOrders.length})`, icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
            { id: 'history' as const, label: `Historique & Bordereaux (${overview?.labels.length ?? 0})`, icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
            { id: 'packages' as const, label: `Cartons, Enveloppes & Marge (${overview?.packages.length ?? 0})`, icon: <Box className="w-3.5 h-3.5" /> },
            { id: 'settings' as const, label: 'Connecteurs API (Sans Contrat) & Règles', icon: <Settings className="w-3.5 h-3.5" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 cursor-pointer transition-all ${
                subTab === t.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 bg-white/80 hover:bg-white border border-slate-200/80'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 1 : À EXPÉDIER (UNITAIRE & LOTS 1-50)                     */}
      {/* ===================================================================== */}
      {subTab === 'dispatch' && (
        <div className="space-y-3">
          {overview?.settings?.environment === 'production' ? (
            <div className="bg-emerald-50 border border-emerald-300 rounded-lg px-3.5 py-2 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>MODE PRODUCTION ACTIF ({overview.settings.activeProvider?.toUpperCase()}) :</strong> chaque affranchissement débite réellement votre compte {overview.settings.activeProvider?.toUpperCase()} et génère le vrai PDF officiel du transporteur.
              </div>
              <button
                type="button"
                onClick={() => setSubTab('settings')}
                className="px-2.5 py-1 rounded bg-white border border-emerald-300 text-emerald-900 font-semibold hover:bg-emerald-100 cursor-pointer"
              >
                Basculer Sandbox / API
              </button>
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-300 rounded-lg px-3.5 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>MODE BAC À SABLE (SANDBOX) :</strong> aucun débit transporteur réel. Passez en <strong>Production</strong> dans Connecteurs API quand vos clés Sendcloud / Packlink PRO sont prêtes.
              </div>
              <button
                type="button"
                onClick={() => setSubTab('settings')}
                className="px-2.5 py-1 rounded bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
              >
                Configurer API Réelle
              </button>
            </div>
          )}

          {/* Barre de filtres avancés magasinier */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
              <div className="relative md:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher CMD, client, CP, ville, SKU..."
                  className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <select
                value={storageFilter}
                onChange={(e) => setStorageFilter(e.target.value as any)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-semibold"
              >
                <option value="internal_only">Stock réel entrepôt uniquement</option>
                <option value="mixed">Commandes mixtes (Dépôt + Dropship)</option>
                <option value="dropship_only">Dropshipping fournisseur seul</option>
                <option value="all">Tous types de stockage</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="all">Tous statuts commandes</option>
                {(overview?.statuses || []).map((st) => (
                  <option key={st.id} value={String(st.id)}>
                    {st.name}
                  </option>
                ))}
              </select>

              <select
                value={waveFilter}
                onChange={(e) => setWaveFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="all">Toutes vagues chariot</option>
                {(overview?.waves || []).map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.waveNumber} ({w.cartName})
                  </option>
                ))}
              </select>

              <div className="flex gap-1.5">
                <select
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value as any)}
                  className="flex-1 px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="all">Toutes zones</option>
                  <option value="fr">France / MC</option>
                  <option value="eu">Union Européenne</option>
                  <option value="world">Hors UE (CN23)</option>
                </select>
                <select
                  value={labelStateFilter}
                  onChange={(e) => setLabelStateFilter(e.target.value as any)}
                  className="flex-1 px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="unlabeled">À étiqueter</option>
                  <option value="all">Toutes (+ déjà étiquetées)</option>
                </select>
              </div>
            </div>

            {/* Barre d'automatisation & validation par lot */}
            <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedOrderIds(filteredOrders.slice(0, 50).map((o) => o.id))}
                  className="px-2.5 py-1 rounded border border-blue-300 bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100 cursor-pointer"
                >
                  Tout cocher (max 50)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedOrderIds(
                      filteredOrders
                        .filter((o) => o.packing.canFitLettreSuivie)
                        .slice(0, 50)
                        .map((o) => o.id)
                    )
                  }
                  className="px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  Cocher gab. Lettre Suivie ≤ 3cm
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrderIds([])}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Tout décocher
                </button>
                {selectedMarginPreview && (
                  <span className="ml-1 px-2.5 py-1 rounded bg-slate-100 border border-slate-300 font-mono font-bold text-slate-800">
                    Lot : {selectedOrderIds.length} cmd · {selectedMarginPreview.weightKg} kg · Coût{' '}
                    {formatEur(selectedMarginPreview.costHt)} · Marge nette{' '}
                    <span className={selectedMarginPreview.marginHt >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {selectedMarginPreview.marginHt >= 0 ? '+' : ''}
                      {formatEur(selectedMarginPreview.marginHt)}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={labelFormat}
                  onChange={(e) => setLabelFormat(e.target.value as '10x15' | 'a4_4up')}
                  className="px-2 py-1.5 border border-slate-300 rounded-md bg-white font-semibold"
                  title="Format d'impression PDF"
                >
                  <option value="10x15">Imprimante thermique 10×15 cm</option>
                  <option value="a4_4up">Planche A4 (4 étiquettes / page)</option>
                </select>

                <select
                  value={batchTargetStatusId}
                  onChange={(e) => setBatchTargetStatusId(e.target.value ? Number(e.target.value) : '')}
                  className="px-2 py-1.5 border border-slate-300 rounded-md bg-white max-w-[190px]"
                  title="Nouveau statut appliqué automatiquement aux commandes"
                >
                  <option value="">Ne pas changer le statut</option>
                  {(overview?.statuses || []).map((st) => (
                    <option key={st.id} value={st.id}>
                      Passer en : {st.name}
                    </option>
                  ))}
                </select>

                <label className="flex items-center gap-1 cursor-pointer text-slate-700">
                  <input type="checkbox" checked={autoUpdateOrder} onChange={(e) => setAutoUpdateOrder(e.target.checked)} />
                  <span>Auto-suivi CMD</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer text-slate-700">
                  <input type="checkbox" checked={autoSendEmail} onChange={(e) => setAutoSendEmail(e.target.checked)} />
                  <span>Email suivi</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer text-slate-700">
                  <input type="checkbox" checked={autoDownloadPdf} onChange={(e) => setAutoDownloadPdf(e.target.checked)} />
                  <span>PDF auto</span>
                </label>

                <button
                  type="button"
                  disabled={busy || !canWrite || selectedOrderIds.length === 0}
                  onClick={() => void handleGenerateLabels(selectedOrderIds)}
                  className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-45 shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Affranchir &amp; Éditer ({selectedOrderIds.length})</span>
                </button>
              </div>
            </div>
          </div>

          {/* Tableau principal des colis à affranchir */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredOrders.length > 0 && selectedOrderIds.length === Math.min(50, filteredOrders.length)}
                      onChange={(e) =>
                        setSelectedOrderIds(e.target.checked ? filteredOrders.slice(0, 50).map((o) => o.id) : [])
                      }
                    />
                  </th>
                  <th className="py-2.5 px-3">Commande / Stockage</th>
                  <th className="py-2.5 px-3">Destinataire &amp; Pays</th>
                  <th className="py-2.5 px-3">Service Transporteur</th>
                  <th className="py-2.5 px-3">Carton / Gabarit &amp; Poids</th>
                  <th className="py-2.5 px-3">Rentabilité Port (HT)</th>
                  <th className="py-2.5 px-3 text-right">Actions Magasinier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredOrders.map((ord) => {
                  const checked = selectedOrderIds.includes(ord.id);
                  const draft = draftsByOrder[ord.id] || buildDraftForOrder(ord);
                  const calc = estimateDraftCostHt(ord, draft);
                  const zone = getZoneFromIso(draft.recipient.countryIso);

                  return (
                    <tr key={ord.id} className={checked ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'}>
                      <td className="py-2.5 px-3 align-top">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedOrderIds((prev) =>
                              prev.includes(ord.id)
                                ? prev.filter((i) => i !== ord.id)
                                : prev.length < 50
                                  ? [...prev, ord.id]
                                  : prev
                            )
                          }
                        />
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-slate-900">{ord.reference}</span>
                          <span className="text-[10px] text-slate-400">{formatDateFr(ord.createdAt)}</span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                            style={{ backgroundColor: ord.statusColor, color: ord.statusTextColor || '#fff' }}
                          >
                            {ord.statusName}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              ord.storageKind === 'internal_only'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : ord.storageKind === 'mixed'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {ord.storageKind === 'internal_only'
                              ? 'Entrepôt'
                              : ord.storageKind === 'mixed'
                                ? 'Mixte'
                                : 'Dropship'}
                          </span>
                          {ord.waveNumber && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-indigo-50 text-indigo-800 border border-indigo-200">
                              {ord.waveNumber}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ord.unitsCount} art. · Choix client : <strong>{ord.carrierName}</strong>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-0.5">
                        <div className="font-semibold text-slate-900">
                          {draft.recipient.firstName} {draft.recipient.lastName}
                          {draft.recipient.company ? ` (${draft.recipient.company})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate max-w-[200px]" title={draft.recipient.address1}>
                          {draft.recipient.address1}
                        </div>
                        <div className="text-[11px] font-mono font-bold text-slate-800">
                          {draft.recipient.postalCode} {draft.recipient.city} · {draft.recipient.countryIso}
                          {zone === 'world' && (
                            <span className="ml-1 px-1 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px]">CN23</span>
                          )}
                        </div>
                        {draft.pickupPointId && (
                          <div className="text-[10px] text-amber-800 font-semibold">
                            Relais #{draft.pickupPointId} {draft.pickupPointName}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-1 min-w-[210px]">
                        <select
                          value={draft.serviceCode}
                          onChange={(e) => updateOrderDraft(ord.id, { serviceCode: e.target.value })}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-semibold text-[11px]"
                        >
                          {(overview?.services || []).map((svc) => (
                            <option key={svc.code} value={svc.code}>
                              {svc.name}
                            </option>
                          ))}
                        </select>
                        {ord.packing.optimizationNotice && (
                          <div className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                            {ord.packing.optimizationNotice}
                          </div>
                        )}
                        {ord.hasActiveLabel && ord.latestLabel && (
                          <div className="text-[10px] text-blue-800 font-mono font-bold">
                            Étiquette : {ord.latestLabel.trackingNumber}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-1 min-w-[200px]">
                        <select
                          value={draft.packageId ?? ''}
                          onChange={(e) => handlePackageChangeForOrder(ord, e.target.value ? Number(e.target.value) : null)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                        >
                          <option value="">Colis sur mesure</option>
                          {(overview?.packages || [])
                            .filter((p) => p.isActive)
                            .map((p) => {
                              const hasStock = typeof p.stockCurrent === 'number';
                              const isLow = hasStock && typeof p.alertThreshold === 'number' && p.stockCurrent! <= p.alertThreshold;
                              const stockStr = hasStock ? ` · Stock: ${p.stockCurrent}${isLow ? ' ⚠️' : ''}` : '';
                              return (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({formatEur(p.packagingCostHt)}{stockStr})
                                </option>
                              );
                            })}
                        </select>
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <label className="text-slate-500">Poids (kg) :</label>
                          <input
                            type="number"
                            step="0.05"
                            min={0.02}
                            max={100}
                            value={draft.weightKg}
                            onChange={(e) => updateOrderDraft(ord.id, { weightKg: Math.max(0.02, Number(e.target.value) || 0.1) })}
                            className="w-16 px-1.5 py-0.5 border border-slate-300 rounded font-mono font-bold text-slate-900"
                          />
                          <span className="text-slate-400 font-mono">
                            {Math.round(draft.lengthCm)}×{Math.round(draft.widthCm)}×{Math.round(draft.heightCm)}
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-0.5 font-mono text-[11px]">
                        <div className="flex justify-between gap-2 text-slate-600">
                          <span>Payé client :</span>
                          <span className="font-bold text-slate-900">{formatEur(ord.shippingHt)}</span>
                        </div>
                        <div className="flex justify-between gap-2 text-slate-600">
                          <span>Coût réel :</span>
                          <span>{formatEur(calc.carrierCostHt + calc.packagingCostHt)}</span>
                        </div>
                        <div
                          className={`mt-1 px-1.5 py-0.5 rounded font-bold text-center border ${
                            calc.netMarginHt >= 0
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          Marge : {calc.netMarginHt >= 0 ? '+' : ''}
                          {formatEur(calc.netMarginHt)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right space-y-1">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingOrder(ord)}
                            className="px-2 py-1 border border-slate-300 bg-white hover:bg-slate-100 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            title="Éditer adresse, dimensions, multi-colis, assurance, douane & comparer tous les transporteurs"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            <span>Comparer / Éditer</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy || !canWrite}
                            onClick={() => void handleGenerateLabels([ord.id])}
                            className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-45"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Affranchir</span>
                          </button>
                        </div>
                        {ord.latestLabel && (
                          <div className="flex flex-col items-end gap-0.5">
                            {ord.latestLabel.externalLabelUrl && (
                              <button
                                type="button"
                                onClick={() => void handleDownloadOfficialPdf(ord.latestLabel!)}
                                className="text-[11px] text-emerald-700 hover:underline font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF Transporteur Officiel</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void downloadShippingLabelsPdf([ord.latestLabel!], data.company, labelFormat)
                              }
                              className="text-[11px] text-teal-700 hover:underline font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Download className="w-3 h-3" />
                              <span>Réimprimer PDF</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Aucune commande ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 2 : LETTRE SUIVIE SANS CONTRAT (MONTIMBRENLIGNE PRO)      */}
      {/* ===================================================================== */}
      {subTab === 'lettre_suivie' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-amber-600" />
                  <span>Étape 1 : Export lot Lettre Suivie ≤ 3 cm / ≤ 2 kg (Sans contrat La Poste)</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Générez le fichier CSV officiel à importer dans La Poste MonTimbrenLigne Pro puis payez en 1 CB pour tout le lot.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="https://www.laposte.fr/professionnel/mon-timbre-en-ligne"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 font-bold rounded-md inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ouvrir MonTimbrenLigne</span>
                </a>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleExportMonTimbrenLigne()}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exporter CSV ({lsSelectedIds.length > 0 ? lsSelectedIds.length : lettreSuivieOrders.length})</span>
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-[420px]">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={lettreSuivieOrders.length > 0 && lsSelectedIds.length === lettreSuivieOrders.length}
                        onChange={(e) => setLsSelectedIds(e.target.checked ? lettreSuivieOrders.map((o) => o.id) : [])}
                      />
                    </th>
                    <th className="py-2 px-3">Commande</th>
                    <th className="py-2 px-3">Destinataire</th>
                    <th className="py-2 px-3">Poids total</th>
                    <th className="py-2 px-3">Marge port est.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {lettreSuivieOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-amber-50/40">
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={lsSelectedIds.includes(o.id)}
                          onChange={() =>
                            setLsSelectedIds((prev) => (prev.includes(o.id) ? prev.filter((x) => x !== o.id) : [...prev, o.id]))
                          }
                        />
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-slate-900">
                        <div>{o.reference}</div>
                        <div className="text-[10px] font-sans font-normal text-slate-500">{formatDateFr(o.createdAt)}</div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold">
                          {o.recipient.firstName} {o.recipient.lastName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {o.recipient.postalCode} {o.recipient.city} ({o.recipient.countryIso})
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono">{Math.round(o.packing.totalWeightKg * 1000)} g</td>
                      <td className="py-2 px-3 font-mono font-bold text-emerald-700">
                        {o.estimatedMarginHt >= 0 ? '+' : ''}
                        {formatEur(o.estimatedMarginHt)}
                      </td>
                    </tr>
                  ))}
                  {lettreSuivieOrders.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Aucune commande en attente compatible Lettre Suivie (≤ 3 cm).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-3">
              <ScanBarcode className="w-4 h-4 text-blue-700" />
              <span>Étape 2 : Réimport massif ou Scan Douchette des N° de suivi</span>
            </h3>

            {/* Scan rapide douchette */}
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-2">
              <div className="font-bold text-blue-950 text-[11px]">Ajout rapide par douchette code-barres :</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={scanPairRef}
                  onChange={(e) => setScanPairRef(e.target.value)}
                  placeholder="Réf. CMD (ex: CMD-2026-0001)"
                  className="px-2.5 py-1.5 border border-blue-300 rounded bg-white font-mono"
                />
                <input
                  type="text"
                  value={scanPairTracking}
                  onChange={(e) => setScanPairTracking(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && scanPairRef.trim() && scanPairTracking.trim()) {
                      e.preventDefault();
                      setImportText((prev) => `${prev ? `${prev}\n` : ''}${scanPairRef.trim()};${scanPairTracking.trim()}`);
                      setScanPairRef('');
                      setScanPairTracking('');
                    }
                  }}
                  placeholder="N° Suivi La Poste (1L...)"
                  className="px-2.5 py-1.5 border border-blue-300 rounded bg-white font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!scanPairRef.trim() || !scanPairTracking.trim()) return;
                  setImportText((prev) => `${prev ? `${prev}\n` : ''}${scanPairRef.trim()};${scanPairTracking.trim()}`);
                  setScanPairRef('');
                  setScanPairTracking('');
                }}
                className="px-2.5 py-1 bg-blue-700 text-white font-semibold rounded text-[11px] cursor-pointer"
              >
                + Ajouter au lot d’import
              </button>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Collez vos lignes CSV (`Référence ; N° de suivi`) :
              </label>
              <textarea
                rows={7}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'CMD-2026-0001;1L00492817263\nCMD-2026-0002;1L00492817264'}
                className="w-full p-2.5 border border-slate-300 rounded-md font-mono text-[11px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Service Lettre Suivie</label>
                <select
                  value={importServiceCode}
                  onChange={(e) => setImportServiceCode(e.target.value as any)}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="lettre_verte_suivie">Lettre Verte Suivie</option>
                  <option value="lettre_plus_suivie">Lettre Services Plus Suivie</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nouveau statut commande</label>
                <select
                  value={importTargetStatusId}
                  onChange={(e) => setImportTargetStatusId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">Conserver le statut actuel</option>
                  {(overview?.statuses || []).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input type="checkbox" checked={importSendEmail} onChange={(e) => setImportSendEmail(e.target.checked)} />
              <span>Envoyer automatiquement l’e-mail de suivi au client pour chaque ligne</span>
            </label>

            <button
              type="button"
              disabled={busy || !canWrite || !importText.trim()}
              onClick={() => void handleImportMonTimbrenLigne()}
              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Upload className="w-4 h-4" />
              <span>Associer les numéros de suivi &amp; mettre à jour les commandes</span>
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 3 : HISTORIQUE, REIMPRESSIONS, OKAPI & BORDEREAUX         */}
      {/* ===================================================================== */}
      {subTab === 'history' && (
        <div className="space-y-3 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Rechercher N° suivi, CMD, client..."
                  className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-md w-60"
                />
              </div>
              <select
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="all">Tous états d’étiquette</option>
                <option value="generated">Générée</option>
                <option value="printed">Imprimée</option>
                <option value="manifested">Remise sur bordereau</option>
                <option value="in_transit">En transit</option>
                <option value="delivered">Livrée</option>
                <option value="cancelled">Annulée</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedLabelIds.length === 0}
                onClick={() => {
                  const chosen = filteredHistoryLabels.filter((l) => selectedLabelIds.includes(l.id));
                  void downloadShippingLabelsPdf(chosen, data.company, labelFormat);
                }}
                className="px-3 py-1.5 border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Réimprimer PDF lot ({selectedLabelIds.length})</span>
              </button>
              <button
                type="button"
                disabled={busy || !canWrite}
                onClick={() => void handleGenerateManifest()}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Bordereau de remise PDF ({selectedLabelIds.length || 'Valides'})</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredHistoryLabels.length > 0 && selectedLabelIds.length === filteredHistoryLabels.length}
                      onChange={(e) =>
                        setSelectedLabelIds(e.target.checked ? filteredHistoryLabels.map((l) => l.id) : [])
                      }
                    />
                  </th>
                  <th className="py-2.5 px-3">Étiquette / Date</th>
                  <th className="py-2.5 px-3">Commande &amp; Destinataire</th>
                  <th className="py-2.5 px-3">Transporteur &amp; N° Suivi</th>
                  <th className="py-2.5 px-3">Marge Port (HT)</th>
                  <th className="py-2.5 px-3">État &amp; Suivi Live</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredHistoryLabels.map((lbl) => (
                  <tr key={lbl.id} className={lbl.status === 'cancelled' ? 'opacity-50 bg-slate-50' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 px-3 align-top">
                      <input
                        type="checkbox"
                        checked={selectedLabelIds.includes(lbl.id)}
                        onChange={() =>
                          setSelectedLabelIds((prev) => (prev.includes(lbl.id) ? prev.filter((x) => x !== lbl.id) : [...prev, lbl.id]))
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <div className="font-mono font-bold text-slate-900">{lbl.labelNumber}</div>
                      <div className="text-[11px] text-slate-500">{formatDateTimeFr(lbl.createdAt)}</div>
                      {lbl.isReturnLabel && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                          RETOUR SAV
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <div className="font-mono font-bold">{lbl.orderReference}</div>
                      <div className="text-[11px] text-slate-700">
                        {lbl.recipientSnapshot?.firstName} {lbl.recipientSnapshot?.lastName} · {lbl.recipientSnapshot?.postalCode}{' '}
                        {lbl.recipientSnapshot?.city}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {lbl.packageName} · {Number(lbl.weightKg).toFixed(2)} kg
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <div className="font-semibold text-slate-900">{lbl.serviceName}</div>
                      <div className="font-mono font-bold text-blue-800">{lbl.trackingNumber}</div>
                      {lbl.manifestBatchRef && (
                        <div className="text-[10px] text-emerald-700 font-mono">Bordereau : {lbl.manifestBatchRef}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top font-mono text-[11px]">
                      <div>Client : {formatEur(lbl.clientShippingPaidHt)}</div>
                      <div>Coût : {formatEur(lbl.carrierCostHt + lbl.packagingCostHt)}</div>
                      <div className={`font-bold ${lbl.handlingMarginHt >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {lbl.handlingMarginHt >= 0 ? '+' : ''}
                        {formatEur(lbl.handlingMarginHt)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-300 uppercase">
                        {lbl.status}
                      </span>
                      {lbl.liveTrackingStatus && (
                        <div className="text-[10px] text-slate-600 mt-1 max-w-[180px]">{lbl.liveTrackingStatus}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top text-right space-y-1">
                      <div className="flex justify-end gap-1 flex-wrap">
                        {lbl.externalLabelUrl && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadOfficialPdf(lbl)}
                            className="px-2 py-1 border border-emerald-400 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                            title="Télécharger le vrai PDF officiel renvoyé par le transporteur"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF Officiel</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void downloadShippingLabelsPdf([lbl], data.company, '10x15')}
                          className="px-2 py-1 border border-slate-300 bg-white hover:bg-slate-100 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          PDF 10×15
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/shipping-hub/labels/${lbl.id}/check-tracking`, { method: 'POST' });
                              onToast('Suivi vérifié.');
                              await loadOverview();
                            } catch (e: any) {
                              onToast(e?.message || 'Erreur suivi.', 'error');
                            }
                          }}
                          className="px-2 py-1 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded text-[11px] cursor-pointer"
                          title="Interroger le suivi La Poste Okapi v2"
                        >
                          Suivi
                        </button>
                        {!lbl.isReturnLabel && lbl.status !== 'cancelled' && canWrite && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const ret = await apiFetch<ShippingLabelRecord>(
                                  `/api/shipping-hub/labels/${lbl.id}/create-return`,
                                  { method: 'POST' }
                                );
                                await downloadShippingLabelsPdf([ret], data.company, '10x15');
                                onToast('Étiquette retour SAV générée.');
                                await loadOverview();
                              } catch (e: any) {
                                onToast(e?.message || 'Erreur retour SAV.', 'error');
                              }
                            }}
                            className="px-2 py-1 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded text-[11px] cursor-pointer inline-flex items-center gap-0.5"
                            title="Générer une étiquette retour SAV"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Retour</span>
                          </button>
                        )}
                        {lbl.status !== 'cancelled' && canWrite && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/shipping-hub/labels/${lbl.id}/cancel`, { method: 'POST' });
                              onToast('Étiquette annulée.');
                              await loadOverview();
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title="Annuler cette étiquette"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredHistoryLabels.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Aucune étiquette éditée pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 4 : CARTONS / ENVELOPPES & SIMULATEUR RENTABILITE PORT    */}
      {/* ===================================================================== */}
      {subTab === 'packages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Gamme d’emballages de votre entrepôt</h3>
                <p className="text-[11px] text-slate-500">
                  Le logiciel calcule automatiquement l’emballage le plus petit et ajoute son poids à vide (tare) et son coût carton.
                </p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() =>
                    setEditingPkg({
                      code: '',
                      name: '',
                      packageType: 'box',
                      carrierHint: 'any',
                      maxLengthCm: 25,
                      maxWidthCm: 20,
                      maxHeightCm: 12,
                      tareWeightGrams: 110,
                      maxWeightKg: 5,
                      packagingCostHt: 0.55,
                      isLettreSuivieCompatible: false,
                      isDefault: false,
                      isActive: true,
                    })
                  }
                  className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-md flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter un carton</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3">Emballage</th>
                    <th className="py-2 px-3">Dimensions max</th>
                    <th className="py-2 px-3">Tare / Max</th>
                    <th className="py-2 px-3">Stock</th>
                    <th className="py-2 px-3">Coût HT</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(overview?.packages || []).map((pkg) => {
                    const hasStock = typeof pkg.stockCurrent === 'number';
                    const isLow = hasStock && typeof pkg.alertThreshold === 'number' && pkg.stockCurrent! <= pkg.alertThreshold;
                    return (
                    <tr key={pkg.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{pkg.name}</span>
                          {pkg.isLettreSuivieCompatible && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">≤ 3 cm</span>
                          )}
                          {pkg.isDefault && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">Défaut</span>
                          )}
                          {pkg.consumableId && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">Consommable</span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">{pkg.code}</div>
                      </td>
                      <td className="py-2 px-3 font-mono">
                        {pkg.maxLengthCm} × {pkg.maxWidthCm} × {pkg.maxHeightCm} cm
                      </td>
                      <td className="py-2 px-3 font-mono">
                        {pkg.tareWeightGrams} g · max {pkg.maxWeightKg} kg
                      </td>
                      <td className="py-2 px-3 font-mono">
                        {hasStock ? (
                          <span className={`px-1.5 py-0.5 rounded font-bold ${isLow ? 'bg-rose-100 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
                            {pkg.stockCurrent} u{isLow ? ' (Bas)' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold">{formatEur(pkg.packagingCostHt)}</td>
                      <td className="py-2 px-3 text-right space-x-1.5">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => setEditingPkg({ ...pkg })}
                            className="p-1 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer cet emballage',
                                itemName: pkg.name,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/shipping-hub/packages/${pkg.id}`, { method: 'DELETE' });
                                  onToast('Emballage supprimé.');
                                  await loadOverview();
                                },
                              })
                            }
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Simulateur comparateur rentabilité frais de port */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2.5">
              <Calculator className="w-4 h-4 text-emerald-700" />
              <span>Simulateur Multi-Transporteurs &amp; Marge Frais de Port</span>
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-0.5">Poids (kg)</label>
                <input type="number" step="0.05" value={simWeight} onChange={(e) => setSimWeight(Number(e.target.value) || 0.2)} className="w-full px-2 py-1 border border-slate-300 rounded font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-0.5">Pays (ISO)</label>
                <input type="text" value={simCountry} onChange={(e) => setSimCountry(e.target.value.toUpperCase())} className="w-full px-2 py-1 border border-slate-300 rounded font-mono uppercase" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-0.5">Facturé client HT (€)</label>
                <input type="number" step="0.1" value={simClientPaid} onChange={(e) => setSimClientPaid(Number(e.target.value) || 0)} className="w-full px-2 py-1 border border-slate-300 rounded font-mono font-bold text-blue-800" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-0.5">Long. (cm)</label>
                <input type="number" value={simLength} onChange={(e) => setSimLength(Number(e.target.value) || 20)} className="w-full px-2 py-1 border border-slate-300 rounded font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-0.5">Larg. (cm)</label>
                <input type="number" value={simWidth} onChange={(e) => setSimWidth(Number(e.target.value) || 15)} className="w-full px-2 py-1 border border-slate-300 rounded font-mono" />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-0.5">Épais. (cm)</label>
                <input type="number" step="0.2" value={simHeight} onChange={(e) => setSimHeight(Number(e.target.value) || 3)} className="w-full px-2 py-1 border border-slate-300 rounded font-mono" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="block font-semibold text-slate-600 mb-0.5">Coût carton/enveloppe (€ HT)</label>
                <input type="number" step="0.05" value={simPkgCost} onChange={(e) => setSimPkgCost(Number(e.target.value) || 0)} className="w-full px-2 py-1 border border-slate-300 rounded font-mono" />
              </div>
              <button
                type="button"
                onClick={() => void handleRunSimulator()}
                className="mt-4 px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded cursor-pointer"
              >
                Comparer les tarifs
              </button>
            </div>

            {simQuotes.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100 max-h-72 overflow-y-auto">
                {simQuotes.map((q) => (
                  <div
                    key={q.serviceCode}
                    className={`p-2 rounded border flex items-center justify-between ${
                      !q.eligible
                        ? 'bg-slate-50 border-slate-200 opacity-55'
                        : q.netMarginHt >= 0
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-rose-50/50 border-rose-200'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-slate-900">{q.serviceName}</div>
                      <div className="text-[10px] text-slate-500">{q.eligible ? q.delayLabel : q.reason}</div>
                    </div>
                    {q.eligible && (
                      <div className="text-right font-mono">
                        <div className="font-bold text-slate-900">{formatEur(q.costHt)} HT</div>
                        <div className={`text-[11px] font-bold ${q.netMarginHt >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          Marge : {q.netMarginHt >= 0 ? '+' : ''}
                          {formatEur(q.netMarginHt)}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SOUS-ONGLET 5 : CONNECTEURS API SANS CONTRAT PRO & REGLES AUTOMATISEES */}
      {/* ===================================================================== */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <PlugZap className="w-4 h-4 text-blue-700" />
                  <span>Choix du Connecteur d’Affranchissement (Sans contrat pro requis)</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Vous n’avez aucun contrat Colissimo/Chronopost : utilisez l’un de ces agrégateurs gratuits à l’inscription (paiement à l’étiquette par CB / solde) ou testez en Sandbox natif.
                </p>
              </div>
              <select
                value={settingsForm.environment || 'sandbox'}
                onChange={(e) => setSettingsForm((s) => ({ ...s, environment: e.target.value as any }))}
                className="px-3 py-1.5 border-2 border-slate-300 rounded-md font-bold bg-white"
              >
                <option value="sandbox">Mode Bac à sable (Simulation complète sans débit)</option>
                <option value="production">Mode Production (Débit réel API transporteur)</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              {[
                { id: 'native_sandbox', title: 'Natif / Sandbox', desc: '100 % intégré · Grilles réelles + PDF 10×15' },
                { id: 'boxtal', title: 'Boxtal (Sans contrat)', desc: 'Colissimo, Chronopost, Mondial Relay remisés' },
                { id: 'sendcloud', title: 'Sendcloud API v2', desc: 'Sans contrat dès 1 colis · Suivi auto' },
                { id: 'packlink', title: 'Packlink PRO API', desc: 'Sans engagement · France & Europe' },
                { id: 'laposte_okapi', title: 'La Poste Okapi', desc: 'Suivi v2 gratuit 3-en-1 + Affranchissement' },
              ].map((p) => {
                const active = (settingsForm.activeProvider || 'native_sandbox') === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSettingsForm((s) => ({ ...s, activeProvider: p.id as any }))}
                    className={`p-3 rounded-lg border-2 text-left cursor-pointer transition-all ${
                      active ? 'border-blue-700 bg-blue-50/70 shadow-xs' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="font-bold text-slate-900">{p.title}</div>
                    <div className="text-[11px] text-slate-600 mt-1">{p.desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>Sendcloud (Sans contrat)</span>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection('sendcloud')}
                    className="text-[11px] text-blue-700 hover:underline cursor-pointer"
                  >
                    Tester
                  </button>
                </div>
                <input
                  type="text"
                  placeholder={settingsForm.sendcloudHasPublicKey ? 'Clé publique enregistrée (laisser vide)' : 'Public Key Sendcloud'}
                  value={settingsForm.sendcloudPublicKey || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, sendcloudPublicKey: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
                <input
                  type="password"
                  placeholder={settingsForm.sendcloudHasSecretKey ? 'Clé secrète enregistrée (laisser vide)' : 'Secret Key Sendcloud'}
                  value={settingsForm.sendcloudSecretKey || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, sendcloudSecretKey: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>Boxtal (Sans contrat)</span>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection('boxtal')}
                    className="text-[11px] text-blue-700 hover:underline cursor-pointer"
                  >
                    Tester
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Login / Email Boxtal"
                  value={settingsForm.boxtalLogin || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, boxtalLogin: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="password"
                  placeholder={settingsForm.boxtalHasApiKey ? 'Clé API enregistrée' : 'Clé API v3 / Mot de passe'}
                  value={settingsForm.boxtalApiKey || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, boxtalApiKey: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>Packlink PRO</span>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection('packlink')}
                    className="text-[11px] text-blue-700 hover:underline cursor-pointer"
                  >
                    Tester
                  </button>
                </div>
                <input
                  type="password"
                  placeholder={settingsForm.packlinkHasApiKey ? 'Clé API Packlink enregistrée' : 'Authorization API Key Packlink'}
                  value={settingsForm.packlinkApiKey || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, packlinkApiKey: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>La Poste Okapi (Suivi Live)</span>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection('laposte_okapi')}
                    className="text-[11px] text-blue-700 hover:underline cursor-pointer"
                  >
                    Tester
                  </button>
                </div>
                <input
                  type="password"
                  placeholder={settingsForm.laposteOkapiHasKey ? 'X-Okapi-Key enregistrée' : 'X-Okapi-Key (developer.laposte.fr)'}
                  value={settingsForm.laposteOkapiKey || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, laposteOkapiKey: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
                <input
                  type="text"
                  placeholder="N° contrat pro (optionnel)"
                  value={settingsForm.laposteContractNumber || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, laposteContractNumber: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
            </div>

            {testConnectionResult && (
              <div
                className={`p-2.5 rounded-lg border text-xs font-semibold ${
                  testConnectionResult.ok
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-rose-50 border-rose-300 text-rose-900'
                }`}
              >
                {testConnectionResult.text}
              </div>
            )}

            {settingsForm.activeProvider === 'sendcloud' && (
              <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-blue-950">
                    Diagnostic méthodes Sendcloud actives sur votre compte (Colissimo, Chronopost, Mondial Relay)
                  </span>
                  <button
                    type="button"
                    disabled={loadingLiveMethods}
                    onClick={() => void handleLoadLiveMethods()}
                    className="px-3 py-1 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded cursor-pointer disabled:opacity-45"
                  >
                    {loadingLiveMethods ? 'Chargement...' : 'Vérifier méthodes réelles Sendcloud'}
                  </button>
                </div>
                {liveMethods.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pt-1">
                    {liveMethods.slice(0, 18).map((m) => (
                      <div key={m.id} className="px-2 py-1 rounded bg-white border border-blue-100 text-[11px]">
                        <div className="font-bold text-slate-900 truncate">{m.name}</div>
                        <div className="text-slate-500 font-mono">
                          #{m.id} · {m.carrier} ({m.minWeightKg}-{m.maxWeightKg} kg)
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 border-b border-slate-100 pb-2">
                Automatisation Commande, Rentabilité &amp; Compta EBP
              </h4>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Format PDF par défaut</label>
                  <select
                    value={settingsForm.defaultLabelFormat || '10x15'}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, defaultLabelFormat: e.target.value as any }))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="10x15">Thermique 10×15 cm (Zebra / Dymo)</option>
                    <option value="a4_4up">Planche A4 (4 étiquettes / page)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Statut auto après affranchissement</label>
                  <select
                    value={settingsForm.autoTargetOrderStatusId ?? ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        autoTargetOrderStatusId: e.target.value ? Number(e.target.value) : null,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">Manuel / Ne pas modifier</option>
                    {(overview?.statuses || []).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.allowDowngradeColissimoToLettreSuivie !== false}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, allowDowngradeColissimoToLettreSuivie: e.target.checked }))}
                  />
                  <span>
                    <strong>Optimiser automatiquement ma marge port :</strong> basculer un Colissimo éligible ≤ 3 cm / ≤ 2 kg vers Lettre Suivie
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.autoSendTrackingEmail !== false}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, autoSendTrackingEmail: e.target.checked }))}
                  />
                  <span>Envoyer automatiquement l’e-mail de suivi client à la création d’étiquette</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settingsForm.autoBookAccountingExpense)}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, autoBookAccountingExpense: e.target.checked }))}
                  />
                  <span>Comptabiliser automatiquement la dépense d’affranchissement en Compta EBP (Compte 624200)</span>
                </label>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 border-b border-slate-100 pb-2">
                Adresse d’expédition entrepôt (si différente du siège)
              </h4>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsForm.senderOverrideEnabled)}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, senderOverrideEnabled: e.target.checked }))}
                />
                <span>Utiliser une adresse d’entrepôt personnalisée sur mes étiquettes</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Nom entrepôt / Boutique"
                  value={settingsForm.senderName || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, senderName: e.target.value }))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded col-span-2"
                />
                <input
                  type="text"
                  placeholder="Adresse dépôt"
                  value={settingsForm.senderAddress || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, senderAddress: e.target.value }))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded col-span-2"
                />
                <input
                  type="text"
                  placeholder="Code postal"
                  value={settingsForm.senderPostalCode || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, senderPostalCode: e.target.value }))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded"
                />
                <input
                  type="text"
                  placeholder="Ville"
                  value={settingsForm.senderCity || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, senderCity: e.target.value }))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={busy || !canWrite}
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-md cursor-pointer disabled:opacity-45"
                >
                  Enregistrer tous les réglages
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* MODALE D'ÉDITION COMPLETE D'EXPÉDITION & COMPARATEUR MULTI-TRANSPORTEURS */}
      {/* ===================================================================== */}
      {editingOrder && overview && (() => {
        const draft = draftsByOrder[editingOrder.id] || buildDraftForOrder(editingOrder);
        const calc = estimateDraftCostHt(editingOrder, draft);
        const svcMeta = overview.services.find((s) => s.code === draft.serviceCode);

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
              <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold flex items-center gap-2">
                    <Truck className="w-4 h-4 text-emerald-400" />
                    <span>Préparation &amp; Affranchissement — {editingOrder.reference}</span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Port payé client : <strong>{formatEur(editingOrder.shippingHt)} HT</strong> · Marge nette estimée :{' '}
                    <strong className={calc.netMarginHt >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {calc.netMarginHt >= 0 ? '+' : ''}
                      {formatEur(calc.netMarginHt)}
                    </strong>
                  </div>
                </div>
                <button type="button" onClick={() => setEditingOrder(null)} className="p-1 hover:bg-white/10 rounded cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Colonne Gauche : Destinataire, Colisage & Options */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Coordonnées destinataire éditables */}
                  <div className="p-3.5 rounded-lg border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-blue-700" />
                        <span>Coordonnées destinataire (vérifiables avant édition)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleValidateAddress(
                            draft.recipient.postalCode,
                            draft.recipient.city,
                            draft.recipient.countryIso
                          )
                        }
                        className="px-2 py-1 rounded border border-blue-300 bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100 cursor-pointer"
                      >
                        Vérifier CP / Ville (La Poste)
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Prénom"
                        value={draft.recipient.firstName}
                        onChange={(e) =>
                          updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, firstName: e.target.value } })
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded"
                      />
                      <input
                        type="text"
                        placeholder="Nom"
                        value={draft.recipient.lastName}
                        onChange={(e) =>
                          updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, lastName: e.target.value } })
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded"
                      />
                      <input
                        type="text"
                        placeholder="Société (optionnel)"
                        value={draft.recipient.company}
                        onChange={(e) =>
                          updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, company: e.target.value } })
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded col-span-2"
                      />
                      <input
                        type="text"
                        placeholder="Adresse ligne 1"
                        value={draft.recipient.address1}
                        onChange={(e) =>
                          updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, address1: e.target.value } })
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded col-span-2"
                      />
                      <input
                        type="text"
                        placeholder="Code postal"
                        value={draft.recipient.postalCode}
                        onChange={(e) =>
                          updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, postalCode: e.target.value } })
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Ville"
                          value={draft.recipient.city}
                          onChange={(e) =>
                            updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, city: e.target.value } })
                          }
                          className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded"
                        />
                        <input
                          type="text"
                          placeholder="FR"
                          maxLength={2}
                          value={draft.recipient.countryIso}
                          onChange={(e) =>
                            updateOrderDraft(editingOrder.id, {
                              recipient: { ...draft.recipient, countryIso: e.target.value.toUpperCase() },
                            })
                          }
                          className="w-12 px-2 py-1.5 border border-slate-300 rounded font-mono uppercase text-center"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Téléphone (SMS relais)"
                        value={draft.recipient.phone}
                        onChange={(e) =>
                          updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, phone: e.target.value } })
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded"
                      />
                      <input
                        type="email"
                        placeholder="E-mail suivi"
                        value={draft.recipient.email}
                        onChange={(e) =>
                          updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, email: e.target.value } })
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded"
                      />
                    </div>
                    {addressValidationMsg && (
                      <div
                        className={`p-2 rounded text-[11px] flex flex-wrap items-center gap-2 ${
                          addressValidationMsg.ok
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-900 border border-amber-200'
                        }`}
                      >
                        <span>{addressValidationMsg.text}</span>
                        {addressValidationMsg.suggestions.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() =>
                              updateOrderDraft(editingOrder.id, { recipient: { ...draft.recipient, city: sug } })
                            }
                            className="px-1.5 py-0.5 bg-white border border-amber-300 rounded font-bold cursor-pointer"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Colisage, Tare & Options */}
                  <div className="p-3.5 rounded-lg border border-slate-200 space-y-2.5">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Box className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Colisage réel, Poids total (Articles {editingOrder.packing.totalItemsWeightKg} kg + Tare) &amp; Options</span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <div className="col-span-2">
                        <label className="block text-slate-600 mb-0.5">Carton / Enveloppe</label>
                        <select
                          value={draft.packageId ?? ''}
                          onChange={(e) =>
                            handlePackageChangeForOrder(editingOrder, e.target.value ? Number(e.target.value) : null)
                          }
                          className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          <option value="">Dimensions personnalisées</option>
                          {overview.packages.map((p) => {
                            const hasStock = typeof p.stockCurrent === 'number';
                            const isLow = hasStock && typeof p.alertThreshold === 'number' && p.stockCurrent! <= p.alertThreshold;
                            return (
                              <option key={p.id} value={p.id}>
                                {p.name}{hasStock ? ` (Stock: ${p.stockCurrent}${isLow ? ' ⚠️' : ''})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-0.5">Poids total (kg)</label>
                        <input
                          type="number"
                          step="0.05"
                          value={draft.weightKg}
                          onChange={(e) => {
                            const w = Math.max(0.02, Number(e.target.value) || 0.1);
                            updateOrderDraft(editingOrder.id, { weightKg: w });
                            void refreshModalQuotes({ ...draft, weightKg: w }, editingOrder);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-0.5">Nb colis</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={draft.parcelsCount}
                          onChange={(e) => {
                            const n = Math.max(1, Number(e.target.value) || 1);
                            updateOrderDraft(editingOrder.id, { parcelsCount: n });
                            void refreshModalQuotes({ ...draft, parcelsCount: n }, editingOrder);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-0.5">Long. (cm)</label>
                        <input
                          type="number"
                          value={draft.lengthCm}
                          onChange={(e) => updateOrderDraft(editingOrder.id, { lengthCm: Number(e.target.value) || 20 })}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-0.5">Larg. (cm)</label>
                        <input
                          type="number"
                          value={draft.widthCm}
                          onChange={(e) => updateOrderDraft(editingOrder.id, { widthCm: Number(e.target.value) || 15 })}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-0.5">Épais. (cm)</label>
                        <input
                          type="number"
                          step="0.2"
                          value={draft.heightCm}
                          onChange={(e) => {
                            const h = Number(e.target.value) || 3;
                            updateOrderDraft(editingOrder.id, { heightCm: h });
                            void refreshModalQuotes({ ...draft, heightCm: h }, editingOrder);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-0.5">Assurance (€)</label>
                        <input
                          type="number"
                          min={0}
                          value={draft.insuranceEur}
                          onChange={(e) => {
                            const ins = Number(e.target.value) || 0;
                            updateOrderDraft(editingOrder.id, { insuranceEur: ins });
                            void refreshModalQuotes({ ...draft, insuranceEur: ins }, editingOrder);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                        />
                      </div>
                    </div>

                    {svcMeta?.isPickupPoint && (
                      <div className="space-y-2 pt-1 bg-amber-50 p-2.5 rounded border border-amber-200">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-amber-950 text-[11px]">
                            Point Relais / Locker ({draft.recipient.postalCode} {draft.recipient.city})
                          </span>
                          <button
                            type="button"
                            disabled={loadingPickupPoints}
                            onClick={() => void handleSearchPickupPoints(editingOrder, draft)}
                            className="px-2.5 py-1 rounded bg-amber-700 hover:bg-amber-800 text-white font-semibold text-[11px] cursor-pointer disabled:opacity-45"
                          >
                            {loadingPickupPoints ? 'Recherche...' : 'Rechercher points relais autour du CP'}
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="ID Point Relais (ex: FR-084219)"
                            value={draft.pickupPointId}
                            onChange={(e) => updateOrderDraft(editingOrder.id, { pickupPointId: e.target.value })}
                            className="px-2 py-1 border border-amber-300 rounded bg-white font-mono"
                          />
                          <input
                            type="text"
                            placeholder="Nom / Enseigne du Point Relais"
                            value={draft.pickupPointName}
                            onChange={(e) => updateOrderDraft(editingOrder.id, { pickupPointName: e.target.value })}
                            className="px-2 py-1 border border-amber-300 rounded bg-white"
                          />
                        </div>
                        {pickupPoints.length > 0 && (
                          <div className="max-h-36 overflow-y-auto space-y-1 pt-1">
                            <div className="text-[10px] text-amber-800 font-semibold">
                              Source : {pickupPointsSource === 'sendcloud' ? 'API officielle Sendcloud' : 'Simulation Sandbox locale'} — cliquez pour sélectionner :
                            </div>
                            {pickupPoints.map((pt) => (
                              <button
                                key={pt.id}
                                type="button"
                                onClick={() =>
                                  updateOrderDraft(editingOrder.id, {
                                    pickupPointId: pt.id,
                                    pickupPointName: `${pt.name} (${pt.address}, ${pt.postalCode} ${pt.city})`,
                                  })
                                }
                                className={`w-full text-left px-2 py-1.5 rounded border text-[11px] cursor-pointer flex items-center justify-between ${
                                  draft.pickupPointId === pt.id
                                    ? 'bg-amber-200 border-amber-500 font-bold'
                                    : 'bg-white border-amber-200 hover:bg-amber-100'
                                }`}
                              >
                                <span className="truncate">
                                  <strong>{pt.name}</strong> — {pt.address}, {pt.postalCode} {pt.city}
                                </span>
                                <span className="font-mono text-[10px] text-slate-600 shrink-0 ml-2">
                                  #{pt.id} · {pt.distanceMeters}m
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.signatureRequired}
                          onChange={(e) => updateOrderDraft(editingOrder.id, { signatureRequired: e.target.checked })}
                        />
                        <span>Remise contre signature</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.isReturnLabel}
                          onChange={(e) => updateOrderDraft(editingOrder.id, { isReturnLabel: e.target.checked })}
                        />
                        <span>Étiquette Retour SAV</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.customsData.enabled}
                          onChange={(e) =>
                            updateOrderDraft(editingOrder.id, {
                              customsData: { ...draft.customsData, enabled: e.target.checked },
                            })
                          }
                        />
                        <span>Déclaration douane CN23 (Hors UE)</span>
                      </label>
                    </div>

                    {draft.customsData.enabled && (
                      <div className="grid grid-cols-3 gap-2 pt-1 bg-purple-50 p-2.5 rounded border border-purple-200">
                        <input
                          type="text"
                          placeholder="Code SH / HS Code (ex: 851762)"
                          value={draft.customsData.hsCode}
                          onChange={(e) =>
                            updateOrderDraft(editingOrder.id, {
                              customsData: { ...draft.customsData, hsCode: e.target.value },
                            })
                          }
                          className="px-2 py-1 border border-purple-300 rounded bg-white font-mono"
                        />
                        <input
                          type="number"
                          placeholder="Valeur déclarée (€)"
                          value={draft.customsData.declaredValueEur}
                          onChange={(e) =>
                            updateOrderDraft(editingOrder.id, {
                              customsData: { ...draft.customsData, declaredValueEur: Number(e.target.value) || 0 },
                            })
                          }
                          className="px-2 py-1 border border-purple-300 rounded bg-white font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Nature marchandises"
                          value={draft.customsData.contentsDescription}
                          onChange={(e) =>
                            updateOrderDraft(editingOrder.id, {
                              customsData: { ...draft.customsData, contentsDescription: e.target.value },
                            })
                          }
                          className="px-2 py-1 border border-purple-300 rounded bg-white"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Colonne Droite : Comparateur Live Multi-Transporteurs */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-emerald-700" />
                      <span>Comparateur tarifs &amp; marges en direct</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => void refreshModalQuotes(draft, editingOrder)}
                      className="text-blue-700 hover:underline font-semibold cursor-pointer"
                    >
                      Recalculer
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                    {loadingQuotes ? (
                      <div className="p-6 text-center text-slate-400">Calcul des tarifs transporteurs...</div>
                    ) : (
                      modalQuotes.map((q) => {
                        const isChosen = draft.serviceCode === q.serviceCode;
                        return (
                          <button
                            key={q.serviceCode}
                            type="button"
                            disabled={!q.eligible}
                            onClick={() => updateOrderDraft(editingOrder.id, { serviceCode: q.serviceCode })}
                            className={`w-full text-left p-2.5 rounded-lg border-2 flex items-center justify-between transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                              isChosen
                                ? 'border-blue-700 bg-blue-50/80 shadow-xs'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                {isChosen && <Check className="w-3.5 h-3.5 text-blue-700" />}
                                <span>{q.serviceName}</span>
                              </div>
                              <div className="text-[10px] text-slate-500 mt-0.5">{q.eligible ? q.delayLabel : q.reason}</div>
                            </div>
                            {q.eligible && (
                              <div className="text-right font-mono shrink-0 ml-2">
                                <div className="font-bold text-slate-900">{formatEur(q.costHt)} HT</div>
                                <div
                                  className={`text-[10px] font-bold ${
                                    q.netMarginHt >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  Marge : {q.netMarginHt >= 0 ? '+' : ''}
                                  {formatEur(q.netMarginHt)}
                                </div>
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Contenu prélèvement rapide */}
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                    <div className="font-bold text-slate-700 text-[11px]">Articles à mettre dans ce colis :</div>
                    {editingOrder.items.map((it) => (
                      <div key={it.id} className="flex justify-between text-[11px] text-slate-700">
                        <span className="truncate pr-2">
                          ×{it.quantity} {it.productName}
                        </span>
                        <span className="font-mono text-slate-500 shrink-0">{it.depotLocation || it.sku}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                <span className="text-[11px] text-slate-500">
                  Format PDF sélectionné : <strong>{labelFormat === '10x15' ? 'Thermique 10×15 cm' : 'Planche A4 4-en-1'}</strong>
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingOrder(null)}
                    className="px-4 py-2 border border-slate-300 bg-white rounded-md font-semibold cursor-pointer"
                  >
                    Fermer
                  </button>
                  <button
                    type="button"
                    disabled={busy || !canWrite}
                    onClick={() => void handleGenerateLabels([editingOrder.id])}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Affranchir &amp; Générer l’étiquette PDF</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modale ajout / modification Emballage Entrepôt */}
      {editingPkg && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePackage}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="font-bold text-sm text-slate-900">
                {editingPkg.id ? 'Modifier l’emballage entrepôt' : 'Nouvel emballage / carton entrepôt'}
              </div>
              <button type="button" onClick={() => setEditingPkg(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">Code interne</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingPkg.id)}
                  value={editingPkg.code || ''}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                  placeholder="CARTON_S"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">Coût unitaire HT (€)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={editingPkg.packagingCostHt ?? 0.45}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, packagingCostHt: Number(e.target.value) || 0 }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-0.5">Nom affiché</label>
                <input
                  type="text"
                  required
                  value={editingPkg.name || ''}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Carton Standard S (25×18×10 cm)"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">Longueur max (cm)</label>
                <input
                  type="number"
                  required
                  value={editingPkg.maxLengthCm ?? 25}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, maxLengthCm: Number(e.target.value) || 20 }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">Largeur max (cm)</label>
                <input
                  type="number"
                  required
                  value={editingPkg.maxWidthCm ?? 18}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, maxWidthCm: Number(e.target.value) || 15 }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">Épaisseur / Hauteur (cm)</label>
                <input
                  type="number"
                  step="0.5"
                  required
                  value={editingPkg.maxHeightCm ?? 10}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, maxHeightCm: Number(e.target.value) || 10 }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-0.5">Tare à vide (grammes)</label>
                <input
                  type="number"
                  required
                  value={editingPkg.tareWeightGrams ?? 90}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, tareWeightGrams: Number(e.target.value) || 50 }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingPkg.isLettreSuivieCompatible)}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, isLettreSuivieCompatible: e.target.checked }))}
                />
                <span>Compatible Lettre Suivie (≤ 3 cm)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingPkg.isDefault)}
                  onChange={(e) => setEditingPkg((p) => ({ ...p, isDefault: e.target.checked }))}
                />
                <span>Emballage par défaut</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPkg(null)}
                className="px-3 py-1.5 border border-slate-300 rounded cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 bg-blue-700 text-white font-bold rounded cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
