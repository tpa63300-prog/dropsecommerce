import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Gavel,
  History,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  Timer,
  Trash2,
  Users,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import { RADIO_STATIONS } from '../lib/radioStations.ts';
import type { BootstrapData, ErpModule } from '../types/erp.ts';
import { SafeRichHtmlDisplay } from './RichHtmlEditor.tsx';
import { MarketplaceGoogleHubPanel } from './MarketplaceGoogleHubPanel.tsx';
import { TikTokRadioConsole } from './TikTokRadioConsole.tsx';
import { TikTokLiveStreamPanel, type LiveChatMessageItem } from './TikTokLiveStreamPanel.tsx';
import { TikTokLogo } from './TikTokLogo.tsx';
import {
  TikTokLiveStatsPanel,
  type TikTokFinancialStats,
  type TikTokSessionStatRow,
} from './TikTokLiveStatsPanel.tsx';

interface TikTokLiveConfig {
  liveAuctionEnabled: boolean;
  auctionType: 'classic' | 'flash_1eur' | 'fixed_live' | 'sudden_death';
  defaultAuctionDurationSec: number;
  delayBetweenAuctionsSec: number;
  paymentTimeoutSec: number;
  antiSnipeSeconds: number;
  defaultStartPriceMode: 'fixed_1eur' | 'percent_ttc' | 'manual';
  defaultStartPricePct: number;
  defaultBidStepEur: number;
  reserveStockOnWin: boolean;
  autoExpireUnpaid: boolean;
  autoRelistOnExpire: boolean;
  restoreStockOnCancel: boolean;
  importOnlyPaidOrders: boolean;
  autoSyncStock: boolean;
  radioEnabled: boolean;
  radioDefaultVolume: number;
  radioStationId: string;
  radioCustomUrl: string;
  radioFavorites: string[];
  webhookSecret: string;
  tiktokLiveHandle: string;
  tiktokChatOverlayUrl: string;
  tiktokLivePollIntervalMs: number;
  orderImportTiming: 'immediate' | 'end_of_live';
  importAllowedStatuses: string[];
  preventOversellBeforeImport: boolean;
  autoImportOnSessionEnd: boolean;
  autoFillWinnerFromLive: boolean;
}

interface DetectedLiveWinner {
  handle: string;
  nickname: string;
  amountEur: number | null;
  message: string;
  source: 'webhook_won' | 'webhook_bid' | 'chat_bid' | 'moderator';
  detectedAt: string;
}

interface TikTokAuctionRow {
  id: number;
  lotNumber: string;
  sessionId: number | null;
  productId: number | null;
  variantId: number | null;
  productSku: string;
  productEan: string;
  productTitle: string;
  productImageUrl: string;
  recommendedPriceTtc: number;
  saleType: string;
  status: string;
  startingPriceTtc: number;
  bidStepEur: number;
  reservePriceTtc: number;
  winningPriceTtc: number;
  quantity: number;
  auctionDurationSec: number;
  paymentTimeoutSec: number;
  startedAt: string | null;
  endedAt: string | null;
  paymentDeadlineAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  cancelReason: string;
  buyerTiktokHandle: string;
  buyerFullName: string;
  buyerEmail: string;
  buyerPhone: string;
  buyerAddress: string;
  buyerPostalCode: string;
  buyerCity: string;
  buyerCountry: string;
  customerId: number | null;
  orderId: number | null;
  orderNumber: string;
  stockReserved: boolean;
  stockDeducted: boolean;
  tiktokOrderRef: string;
  paymentStatus: string;
  notes: string;
  createdAt: string;
}

interface ScannedProductPayload {
  id: number;
  variantId: number | null;
  variantLabel: string;
  sku: string;
  ean13: string;
  mpn: string;
  name: string;
  shortDescription: string;
  description: string;
  coverImageUrl: string;
  images: string[];
  brandName: string;
  categoryName: string;
  subCategoryName: string;
  supplierName: string;
  warrantyName: string;
  conditionName: string;
  purchasePriceHt: number;
  recommendedPriceTtc: number;
  salePriceHt: number;
  internalStock: number;
  virtualStock: number;
  bufferStock: number;
  tiktokStock: number;
  rawAvailableStock?: number;
  unimportedPaidQty?: number;
  virtualReservedQty?: number;
  totalAvailableStock: number;
  unpaidActiveAuctionCount: number;
  paidAuctionsCount: number;
  isActive: boolean;
  tiktokChannel: 'both' | 'shop_only' | 'live_auction_only' | 'disabled';
  suggestedStartPrice: number;
  suggestedBidStep: number;
  marketLinks: Array<{ label: string; url: string; isCustom: boolean }>;
  incomingRestock?: {
    totalIncomingQty: number;
    variantIncomingQty: number;
    byCombination?: Array<{
      variantId: number | null;
      variantLabel: string;
      quantityIncoming: number;
      orders: Array<{
        restockOrderId: number;
        orderNumber: string;
        supplierName: string;
        status: string;
        statusLabel: string;
        orderedAt: string | null;
        expectedDeliveryAt: string | null;
        variantId: number | null;
        variantLabel: string;
        quantityIncoming: number;
      }>;
    }>;
    orders: Array<{
      restockOrderId: number;
      orderNumber: string;
      supplierName: string;
      status: string;
      statusLabel: string;
      orderedAt: string | null;
      expectedDeliveryAt: string | null;
      variantId: number | null;
      variantLabel: string;
      quantityIncoming: number;
    }>;
  };
}

interface ConnectedEmployee {
  key: string;
  id: number | null;
  name: string;
  email: string;
  joinedAt: string;
  lastSeenAt: string;
}

interface OverviewPayload {
  moduleEnabled: boolean;
  config: TikTokLiveConfig;
  autoExpiredCount: number;
  activeSession: { id: number; title: string; tiktokLiveId: string; status: string; startedAt: string } | null;
  sessions: Array<{ id: number; title: string; status: string; startedAt: string; endedAt: string | null }>;
  liveAuction: TikTokAuctionRow | null;
  draftQueue: TikTokAuctionRow[];
  last15Finished: TikTokAuctionRow[];
  sessionAuctions?: TikTokAuctionRow[];
  auctions: TikTokAuctionRow[];
  connectedEmployees?: ConnectedEmployee[];
  detectedWinners?: DetectedLiveWinner[];
  latestDetectedWinner?: DetectedLiveWinner | null;
  unimportedTotalCount?: number;
  unimportedCountByStatus?: Record<string, number>;
  unimportedBySession?: Record<string, number>;
  globalStats?: TikTokFinancialStats;
  sessionStats?: TikTokSessionStatRow[];
  channelCounts: { both: number; shop_only: number; live_auction_only: number; disabled: number };
  kpis: {
    totalRevenueTtc: number;
    paidCount: number;
    awaitingPaymentCount: number;
    expiredCount: number;
    failedCount: number;
    cancelledCount: number;
    avgWinningTtc: number;
    paymentConversionPct: number;
  };
}

interface Props {
  module: ErpModule;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  onNavigateMenu?: (menuId: string) => void;
  initialFullscreen?: boolean;
  onExitGlobalFullscreen?: () => void;
  initialSubTab?: SubTab;
}

type SubTab = 'live_cockpit' | 'shop_channels' | 'settings_api' | 'history_stats';

const CANCEL_REASON_PRESETS = [
  'Demande client en live',
  'Erreur d’enchère / montant',
  'Rupture de stock constatée',
  'Client injoignable',
];

function formatElapsed(startIso: string | null | undefined, nowMs: number): string {
  if (!startIso) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(startIso).getTime()) / 1000));
  const hh = Math.floor(diffSec / 3600);
  const mm = Math.floor((diffSec % 3600) / 60);
  if (hh > 0) return `${hh}h${String(mm).padStart(2, '0')}m`;
  return `${mm} min`;
}

function formatDurationMin(joinedAtIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(joinedAtIso).getTime()) / 1000));
  const mins = Math.floor(diffSec / 60);
  if (mins < 1) return '<1 min';
  if (mins < 60) return `${mins} min`;
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  return `${hh}h${String(mm).padStart(2, '0')}`;
}

const CHANNEL_LABELS: Record<'both' | 'shop_only' | 'live_auction_only' | 'disabled', string> = {
  both: 'Boutique + Enchères Live',
  live_auction_only: 'Enchères Live uniquement',
  shop_only: 'Boutique TikTok uniquement',
  disabled: 'Non vendu sur TikTok',
};

const CHANNEL_BADGE_CLASS: Record<string, string> = {
  both: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  live_auction_only: 'bg-rose-50 text-rose-800 border-rose-200',
  shop_only: 'bg-sky-50 text-sky-800 border-sky-200',
  disabled: 'bg-slate-100 text-slate-500 border-slate-200',
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: 'En file', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  live: { label: 'EN DIRECT', cls: 'bg-rose-600 text-white border-rose-700' },
  awaiting_payment: { label: 'Attente paiement', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  paid: { label: 'Payé ✓', cls: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  expired_unpaid: { label: 'Expiré non payé', cls: 'bg-orange-100 text-orange-900 border-orange-300' },
  failed_payment: { label: 'Paiement échoué', cls: 'bg-red-100 text-red-900 border-red-300' },
  cancelled: { label: 'Annulé (client)', cls: 'bg-slate-200 text-slate-700 border-slate-300' },
  relisted: { label: 'Remis en vente', cls: 'bg-violet-100 text-violet-800 border-violet-300' },
};

function formatCountdown(targetIso: string | null, nowMs: number): { text: string; secondsLeft: number; urgent: boolean; expired: boolean } {
  if (!targetIso) return { text: '—', secondsLeft: 0, urgent: false, expired: false };
  const diffSec = Math.floor((new Date(targetIso).getTime() - nowMs) / 1000);
  if (diffSec <= 0) return { text: '00:00', secondsLeft: 0, urgent: true, expired: true };
  const mm = Math.floor(diffSec / 60);
  const ss = diffSec % 60;
  return {
    text: `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`,
    secondsLeft: diffSec,
    urgent: diffSec <= 30,
    expired: false,
  };
}

export const TikTokLiveCenterPanel: React.FC<Props> = ({
  module: mod,
  data,
  onRefresh,
  onToast,
  canWrite,
  onNavigateMenu,
  initialFullscreen = false,
  onExitGlobalFullscreen,
  initialSubTab = 'live_cockpit',
}) => {
  const [subTab, setSubTab] = useState<SubTab>(initialSubTab);
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [cfgDraft, setCfgDraft] = useState<TikTokLiveConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [autoPoll, setAutoPoll] = useState(true);

  // Scanner code-barres
  const [scanInput, setScanInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<ScannedProductPayload | null>(null);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  // Paramètres du lot à lancer
  const [lotStartPrice, setLotStartPrice] = useState<number>(1);
  const [lotBidStep, setLotBidStep] = useState<number>(2);
  const [lotDuration, setLotDuration] = useState<number>(30);
  const [lotPayTimeout, setLotPayTimeout] = useState<number>(300);
  const [lotQty, setLotQty] = useState<number>(1);
  const [lotSaleType, setLotSaleType] = useState<'live_auction' | 'live_flash' | 'fixed_live'>('live_auction');

  // Formulaire d'adjudication en direct
  const [adjHandle, setAdjHandle] = useState('');
  const [adjPrice, setAdjPrice] = useState<string>('');
  const [adjFullName, setAdjFullName] = useState('');
  const [adjEmail, setAdjEmail] = useState('');
  const [adjPhone, setAdjPhone] = useState('');
  const [adjAddress, setAdjAddress] = useState('');
  const [adjZip, setAdjZip] = useState('');
  const [adjCity, setAdjCity] = useState('');
  const [adjOrderRef, setAdjOrderRef] = useState('');
  const [adjAlreadyPaid, setAdjAlreadyPaid] = useState(false);
  const [showAdjDetails, setShowAdjDetails] = useState(false);

  // Session Live
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionLiveId, setSessionLiveId] = useState('');

  // Filtre & recherche des enchères (toutes celles du Live actif en plein écran)
  const [finishedFilter, setFinishedFilter] = useState<string>('all');
  const [auctionSearch, setAuctionSearch] = useState<string>('');
  const [cancelModalLot, setCancelModalLot] = useState<TikTokAuctionRow | null>(null);
  const [cancelReason, setCancelReason] = useState('Demande client en live');
  const [cancelRelistMode, setCancelRelistMode] = useState<'keep_stock' | 'relist_now' | 'relist_queue'>('keep_stock');
  const [cancelBusy, setCancelBusy] = useState(false);

  // Mode Plein Écran (Régie Live sans scroll) + présence multi-employés
  const [isFullscreen, setIsFullscreen] = useState(Boolean(initialFullscreen));
  const [showFsQuickSettings, setShowFsQuickSettings] = useState(false);
  const [connectedEmployees, setConnectedEmployees] = useState<ConnectedEmployee[]>([]);

  // Flux Live TikTok, messages clients & auto-détection du gagnant
  const [chatMessages, setChatMessages] = useState<LiveChatMessageItem[]>([]);
  const [chatViewerCount, setChatViewerCount] = useState(0);
  const [chatLastWebhookAt, setChatLastWebhookAt] = useState<string | null>(null);
  const [detectedWinners, setDetectedWinners] = useState<DetectedLiveWinner[]>([]);
  const [autoFillWinner, setAutoFillWinner] = useState(true);
  const lastAutoFilledKeyRef = useRef<string>('');

  // Import groupé des commandes en fin de Live
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [batchImportSessionId, setBatchImportSessionId] = useState<string>('all');
  const [batchImportStatuses, setBatchImportStatuses] = useState<string[]>(['paid']);
  const [batchImportBusy, setBatchImportBusy] = useState(false);

  // Lecteur Radio Live (117+ stations + favoris)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [radioPlaying, setRadioPlaying] = useState(false);
  const [radioMuted, setRadioMuted] = useState(false);
  const [radioVolume, setRadioVolume] = useState(35);
  const [radioDucked, setRadioDucked] = useState(false);
  const [radioStationId, setRadioStationId] = useState('fip');
  const [radioCustomUrl, setRadioCustomUrl] = useState('');
  const [radioFavorites, setRadioFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('tiktok_live_radio_favorites');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string');
      }
    } catch {
      // ignore storage errors
    }
    return ['fip', 'fg_chic', 'nrj', 'nova'];
  });
  const [radioError, setRadioError] = useState('');

  // Boutique & Canaux produits
  const [chanFilterSup, setChanFilterSup] = useState('');
  const [chanFilterCat, setChanFilterCat] = useState('');
  const [chanFilterVal, setChanFilterVal] = useState('');
  const [chanSearch, setChanSearch] = useState('');
  const [bulkChannelTarget, setBulkChannelTarget] = useState<'both' | 'shop_only' | 'live_auction_only' | 'disabled'>('live_auction_only');
  const [showClassicHub, setShowClassicHub] = useState(false);

  // Import manuel commande TikTok
  const [impSaleType, setImpSaleType] = useState<'tiktok_shop' | 'live_auction'>('tiktok_shop');
  const [impSku, setImpSku] = useState('');
  const [impQty, setImpQty] = useState(1);
  const [impPrice, setImpPrice] = useState('');
  const [impHandle, setImpHandle] = useState('');
  const [impName, setImpName] = useState('');
  const [impEmail, setImpEmail] = useState('');
  const [impPhone, setImpPhone] = useState('');
  const [impAddr, setImpAddr] = useState('');
  const [impZip, setImpZip] = useState('');
  const [impCity, setImpCity] = useState('');
  const [impRef, setImpRef] = useState('');
  const [impPaid, setImpPaid] = useState(true);

  const loadOverview = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await apiFetch<OverviewPayload>('/api/tiktok/overview');
      setOverview(res);
      if (Array.isArray(res.connectedEmployees)) {
        setConnectedEmployees(res.connectedEmployees);
      }
      if (Array.isArray(res.detectedWinners)) {
        setDetectedWinners(res.detectedWinners);
      }
      setCfgDraft((prev) => prev || res.config);
      if (res.autoExpiredCount > 0) {
        onToast(`${res.autoExpiredCount} enchère(s) expirée(s) non payée(s) — stock libre non réservé.`);
      }
      if (!silent) {
        setLotDuration(res.config.defaultAuctionDurationSec);
        setLotPayTimeout(res.config.paymentTimeoutSec);
        setLotBidStep(res.config.defaultBidStepEur);
        setRadioVolume(res.config.radioDefaultVolume);
        setRadioStationId(res.config.radioStationId || 'fip');
        setRadioCustomUrl(res.config.radioCustomUrl || '');
        setAutoFillWinner(res.config.autoFillWinnerFromLive !== false);
        setBatchImportStatuses(
          Array.isArray(res.config.importAllowedStatuses) && res.config.importAllowedStatuses.length > 0
            ? res.config.importAllowedStatuses
            : ['paid']
        );
        if (Array.isArray(res.config.radioFavorites) && res.config.radioFavorites.length > 0) {
          setRadioFavorites(res.config.radioFavorites);
        }
      }
    } catch (e: any) {
      if (!silent) onToast(e?.message || 'Erreur chargement cockpit TikTok Live', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onToast]);

  const loadLiveChat = useCallback(async () => {
    try {
      const res = await apiFetch<{
        messages: LiveChatMessageItem[];
        viewerCount: number;
        lastWebhookAt: string | null;
        detectedWinners?: DetectedLiveWinner[];
      }>('/api/tiktok/chat');
      setChatMessages(res.messages || []);
      setChatViewerCount(res.viewerCount || 0);
      setChatLastWebhookAt(res.lastWebhookAt || null);
      if (Array.isArray(res.detectedWinners)) {
        setDetectedWinners(res.detectedWinners);
      }
    } catch {
      // silent chat poll failure
    }
  }, []);

  useEffect(() => {
    void loadOverview(false);
    void loadLiveChat();
  }, [loadOverview, loadLiveChat]);

  // Horloge 1s pour les chronos live & délai de paiement
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Synchronisation automatique périodique (2s en plein écran, 5s en vue standard)
  useEffect(() => {
    if (!autoPoll || (!isFullscreen && subTab !== 'live_cockpit')) return;
    const pollMs = isFullscreen ? 2000 : 5000;
    const t = window.setInterval(() => {
      void loadOverview(true);
      void loadLiveChat();
    }, pollMs);
    return () => window.clearInterval(t);
  }, [autoPoll, subTab, isFullscreen, loadOverview, loadLiveChat]);

  // Gestion Plein Écran navigateur + touche Échap
  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // Fallback CSS fixed inset-0 déjà actif
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    setShowFsQuickSettings(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // ignore
    }
    onExitGlobalFullscreen?.();
  }, [onExitGlobalFullscreen]);

  // Présence temps réel multi-employés lorsque le panneau plein écran est ouvert
  useEffect(() => {
    if (!isFullscreen) return;
    let active = true;
    const sendPresence = (action: 'join' | 'heartbeat' | 'leave') => {
      void apiFetch<{ connectedEmployees?: ConnectedEmployee[] }>('/api/tiktok/presence', {
        method: 'POST',
        body: JSON.stringify({ action }),
      })
        .then((res) => {
          if (active && Array.isArray(res?.connectedEmployees)) {
            setConnectedEmployees(res.connectedEmployees);
          }
        })
        .catch(() => {});
    };
    sendPresence('join');
    const hb = window.setInterval(() => sendPresence('heartbeat'), 10000);
    const onUnload = () => {
      try {
        navigator.sendBeacon?.(
          '/api/tiktok/presence',
          new Blob([JSON.stringify({ action: 'leave' })], { type: 'application/json' })
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      active = false;
      window.clearInterval(hb);
      window.removeEventListener('beforeunload', onUnload);
      void apiFetch('/api/tiktok/presence', {
        method: 'POST',
        body: JSON.stringify({ action: 'leave' }),
      }).catch(() => {});
    };
  }, [isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (cancelModalLot) {
          setCancelModalLot(null);
          return;
        }
        exitFullscreen();
      }
    };
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        // Garde le mode CSS plein écran actif tant que l'utilisateur n'a pas quitté explicitement
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [isFullscreen, cancelModalLot, exitFullscreen]);

  // Application volume radio + ducking voix
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const effectiveVol = radioMuted ? 0 : (radioDucked ? radioVolume * 0.35 : radioVolume) / 100;
    el.volume = Math.max(0, Math.min(1, effectiveVol));
  }, [radioVolume, radioMuted, radioDucked]);

  // Fermeture propre de la caméra
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const handleScanCode = async (raw?: string) => {
    const code = (raw ?? scanInput).trim();
    if (!code) return;
    setScanning(true);
    try {
      const res = await apiFetch<{ product: ScannedProductPayload }>(`/api/tiktok/scan/${encodeURIComponent(code)}`);
      setScanned(res.product);
      setLotStartPrice(res.product.suggestedStartPrice);
      setLotBidStep(res.product.suggestedBidStep);
      setLotQty(1);
      setShowFullDesc(false);
      onToast(`Produit trouvé : ${res.product.name} (Stock dispo : ${res.product.totalAvailableStock})`);
      setScanInput('');
      scanInputRef.current?.focus();
    } catch (e: any) {
      setScanned(null);
      onToast(e?.message || `Aucun produit trouvé pour « ${code} ».`, 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleOpenCamera = async () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);

      const BD = (window as any).BarcodeDetector;
      if (BD) {
        const detector = new BD({ formats: ['ean_13', 'ean_8', 'code_128', 'qr_code', 'upc_a'] });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              const found = String(codes[0].rawValue);
              stopCamera();
              setScanInput(found);
              await handleScanCode(found);
              return;
            }
          } catch {
            // ignore transient frame errors
          }
          if (streamRef.current) window.setTimeout(tick, 450);
        };
        window.setTimeout(tick, 500);
      } else {
        onToast('Caméra ouverte — saisissez le code manuellement si votre navigateur ne supporte pas BarcodeDetector.');
      }
    } catch {
      onToast('Impossible d’accéder à la caméra (autorisez l’accès ou utilisez une douchette USB).', 'error');
    }
  };

  const handleLaunchAuction = async (launchImmediately: boolean) => {
    if (!scanned) return;
    try {
      await apiFetch('/api/tiktok/auctions', {
        method: 'POST',
        body: JSON.stringify({
          productId: scanned.id,
          variantId: scanned.variantId,
          saleType: lotSaleType,
          startingPriceTtc: lotStartPrice,
          bidStepEur: lotBidStep,
          quantity: lotQty,
          auctionDurationSec: lotDuration,
          paymentTimeoutSec: lotPayTimeout,
          launchImmediately,
        }),
      });
      onToast(
        launchImmediately
          ? `Enchère lancée EN DIRECT : ${scanned.name} (départ ${lotStartPrice.toFixed(2)} €)`
          : `Lot ajouté à la file d’attente : ${scanned.name}`
      );
      await loadOverview(true);
    } catch (e: any) {
      onToast(e?.message || 'Erreur lancement enchère.', 'error');
    }
  };

  const handleAdjudicate = async (lot: TikTokAuctionRow) => {
    const winPrice = Number(adjPrice) || lot.startingPriceTtc;
    if (!adjHandle.trim()) {
      onToast('Indiquez le pseudo TikTok du client gagnant (ex. @marie.parfums).', 'error');
      return;
    }
    try {
      const res = await apiFetch<any>(`/api/tiktok/auctions/${lot.id}/adjudicate`, {
        method: 'POST',
        body: JSON.stringify({
          winningPriceTtc: winPrice,
          buyerTiktokHandle: adjHandle.trim(),
          buyerFullName: adjFullName.trim() || undefined,
          buyerEmail: adjEmail.trim() || undefined,
          buyerPhone: adjPhone.trim() || undefined,
          buyerAddress: adjAddress.trim() || undefined,
          buyerPostalCode: adjZip.trim() || undefined,
          buyerCity: adjCity.trim() || undefined,
          tiktokOrderRef: adjOrderRef.trim() || undefined,
          paymentTimeoutSec: lotPayTimeout,
          alreadyPaid: adjAlreadyPaid,
        }),
      });
      setAdjHandle('');
      setAdjPrice('');
      setAdjFullName('');
      setAdjEmail('');
      setAdjPhone('');
      setAdjAddress('');
      setAdjZip('');
      setAdjCity('');
      setAdjOrderRef('');
      setAdjAlreadyPaid(false);
      onToast(
        res.order?.reference
          ? `Payé & importé ! Commande ${res.order.reference} créée.`
          : `Lot ${lot.lotNumber} adjugé à ${adjHandle} — chrono paiement démarré (stock NON réservé).`
      );
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur adjudication.', 'error');
    }
  };

  const handleMarkPaid = async (lotId: number) => {
    try {
      const res = await apiFetch<any>(`/api/tiktok/auctions/${lotId}/mark-paid`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res.deferredImport) {
        onToast('Paiement confirmé ! Import commande différé en fin de Live (stock déjà protégé anti-survente).');
      } else {
        onToast(`Paiement confirmé ! Commande ${res.order?.reference || res.auction?.orderNumber || ''} créée et stock déduit.`);
      }
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur validation paiement.', 'error');
    }
  };

  const openBatchImportModal = (sessionId?: number | null) => {
    setBatchImportSessionId(sessionId ? String(sessionId) : 'all');
    const configured = cfgDraft?.importAllowedStatuses || overview?.config.importAllowedStatuses || ['paid'];
    setBatchImportStatuses(configured.length > 0 ? configured : ['paid']);
    setBatchImportOpen(true);
  };

  const handleExecuteBatchImport = async () => {
    if (batchImportStatuses.length === 0) {
      onToast('Sélectionnez au moins un statut de paiement à importer.', 'error');
      return;
    }
    setBatchImportBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        importedCount: number;
        skippedCount: number;
        importedRefs: string[];
        errors: Array<{ lotNumber: string; error: string }>;
      }>(`/api/tiktok/sessions/${encodeURIComponent(batchImportSessionId)}/import-orders`, {
        method: 'POST',
        body: JSON.stringify({ statuses: batchImportStatuses }),
      });
      setBatchImportOpen(false);
      onToast(
        res.importedCount > 0
          ? `${res.importedCount} commande(s) importée(s) dans l’OMS${res.errors.length > 0 ? ` (${res.errors.length} erreur(s))` : ''}.`
          : 'Aucune commande éligible à importer pour les statuts sélectionnés.'
      );
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur lors de l’import groupé.', 'error');
    } finally {
      setBatchImportBusy(false);
    }
  };

  const handleMarkFailed = async (lotId: number) => {
    try {
      await apiFetch(`/api/tiktok/auctions/${lotId}/mark-failed`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Paiement échoué / refusé sur TikTok' }),
      });
      onToast('Lot marqué « Paiement échoué » (stock libre non réservé).');
      await loadOverview(true);
    } catch (e: any) {
      onToast(e?.message || 'Erreur.', 'error');
    }
  };

  const openCancelModal = (lot: TikTokAuctionRow) => {
    setCancelModalLot(lot);
    setCancelReason('Demande client en live');
    setCancelRelistMode('keep_stock');
  };

  const handleConfirmCancel = async () => {
    if (!cancelModalLot) return;
    setCancelBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        cancelledOrderRef?: string;
        relistedAuction?: TikTokAuctionRow | null;
      }>(`/api/tiktok/auctions/${cancelModalLot.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
          reason: cancelReason.trim() || 'Annulation demandée en live par le client',
          relistMode: cancelRelistMode,
        }),
      });
      const parts = ['Enchère annulée'];
      if (res.cancelledOrderRef) parts.push(`commande ${res.cancelledOrderRef} annulée (note privée ajoutée)`);
      if (cancelRelistMode === 'relist_now') parts.push('produit remis en enchère EN DIRECT');
      else if (cancelRelistMode === 'relist_queue') parts.push('produit ajouté à la file d’attente');
      else parts.push('produit conservé en stock');
      setCancelModalLot(null);
      onToast(`${parts.join(' · ')}.`);
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur annulation.', 'error');
    } finally {
      setCancelBusy(false);
    }
  };

  const handleRelist = async (lotId: number, launchImmediately = true) => {
    try {
      await apiFetch(`/api/tiktok/auctions/${lotId}/relist`, {
        method: 'POST',
        body: JSON.stringify({ launchImmediately }),
      });
      onToast(launchImmediately ? 'Produit remis en enchère EN DIRECT !' : 'Produit remis en file d’attente.');
      await loadOverview(true);
    } catch (e: any) {
      onToast(e?.message || 'Erreur remise en vente.', 'error');
    }
  };

  const handleSaveSettings = async (patch?: Partial<TikTokLiveConfig>) => {
    if (!cfgDraft) return;
    setSavingCfg(true);
    try {
      const payload = { ...cfgDraft, ...(patch || {}) };
      const res = await apiFetch<{ config: TikTokLiveConfig }>('/api/tiktok/settings', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCfgDraft(res.config);
      setLotDuration(res.config.defaultAuctionDurationSec);
      setLotPayTimeout(res.config.paymentTimeoutSec);
      setLotBidStep(res.config.defaultBidStepEur);
      onToast('Réglages TikTok Shop & Enchères Live enregistrés.');
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur sauvegarde réglages.', 'error');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleSelectRadioStation = useCallback(
    async (nextId: string, autoPlay = false) => {
      setRadioStationId(nextId);
      setRadioError('');
      const st = RADIO_STATIONS.find((s) => s.id === nextId);
      const url = nextId === 'custom' ? radioCustomUrl.trim() : st?.url || '';
      const el = audioRef.current;
      if (el && url && (autoPlay || radioPlaying)) {
        try {
          if (el.src !== url) el.src = url;
          await el.play();
          setRadioPlaying(true);
        } catch {
          setRadioError('Flux temporairement indisponible — cliquez sur Suivante.');
          setRadioPlaying(false);
        }
      }
    },
    [radioCustomUrl, radioPlaying]
  );

  const handleToggleRadioFavorite = useCallback(
    (id: string) => {
      setRadioFavorites((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev].slice(0, 20);
        try {
          localStorage.setItem('tiktok_live_radio_favorites', JSON.stringify(next));
        } catch {
          // ignore
        }
        if (canWrite && cfgDraft) {
          void apiFetch('/api/tiktok/settings', {
            method: 'POST',
            body: JSON.stringify({ radioFavorites: next }),
          }).catch(() => {});
        }
        return next;
      });
    },
    [canWrite, cfgDraft]
  );

  const handleToggleRadio = async () => {
    const station = RADIO_STATIONS.find((s) => s.id === radioStationId) || RADIO_STATIONS[0];
    const url = radioStationId === 'custom' ? radioCustomUrl.trim() : station.url;
    if (!url) {
      setRadioError('Renseignez une URL de flux audio valide (MP3 / AAC).');
      return;
    }
    setRadioError('');
    const el = audioRef.current;
    if (!el) return;
    if (radioPlaying) {
      el.pause();
      setRadioPlaying(false);
    } else {
      try {
        if (el.src !== url) el.src = url;
        await el.play();
        setRadioPlaying(true);
      } catch {
        setRadioError('Flux indisponible ou bloqué par le navigateur. Essayez une autre station.');
        setRadioPlaying(false);
      }
    }
  };

  const handleSaveLiveConnection = async (handle: string, overlayUrl: string) => {
    await handleSaveSettings({
      tiktokLiveHandle: handle,
      tiktokChatOverlayUrl: overlayUrl,
    });
    await loadLiveChat();
  };

  const handleSendModeratorMessage = async (handle: string, message: string, amountEur?: number | null) => {
    try {
      const res = await apiFetch<{ messages: LiveChatMessageItem[] }>('/api/tiktok/chat', {
        method: 'POST',
        body: JSON.stringify({ handle, message, amountEur: amountEur ?? undefined }),
      });
      setChatMessages(res.messages || []);
    } catch (e: any) {
      onToast(e?.message || 'Erreur ajout message live.', 'error');
    }
  };

  const handleClearChatMessages = async () => {
    try {
      await apiFetch('/api/tiktok/chat', {
        method: 'POST',
        body: JSON.stringify({ action: 'clear' }),
      });
      setChatMessages([]);
    } catch {
      // ignore
    }
  };

  const handleSelectBuyerFromChat = (handle: string, amountEur?: number | null) => {
    setAdjHandle(handle);
    if (amountEur && amountEur > 0) {
      setAdjPrice(String(amountEur));
    }
    onToast(`Client ${handle}${amountEur ? ` (${amountEur} €)` : ''} pré-rempli pour l’adjudication !`);
  };

  const handleSessionToggle = async () => {
    try {
      if (overview?.activeSession) {
        const res = await apiFetch<{ autoImportedCount?: number }>('/api/tiktok/sessions', {
          method: 'POST',
          body: JSON.stringify({ action: 'end', sessionId: overview.activeSession.id }),
        });
        onToast(
          res?.autoImportedCount
            ? `Session Live clôturée · ${res.autoImportedCount} commande(s) importée(s) automatiquement.`
            : 'Session Live clôturée. Vous pouvez importer les commandes de la session quand vous le souhaitez.'
        );
      } else {
        await apiFetch('/api/tiktok/sessions', {
          method: 'POST',
          body: JSON.stringify({
            action: 'start',
            title: sessionTitle.trim() || `Live Parfums ${new Date().toLocaleDateString('fr-FR')}`,
            tiktokLiveId: sessionLiveId.trim(),
          }),
        });
        onToast('Nouvelle session Live démarrée !');
      }
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur session Live.', 'error');
    }
  };

  // Auto-remplissage intelligent du @pseudo_gagnant depuis le webhook TikTok ou le meilleur enchérisseur détecté dans le Live
  useEffect(() => {
    if (!autoFillWinner) return;
    const lot = overview?.liveAuction;
    if (!lot) return;

    // 1. Si un webhook winner/auction_won a déjà pré-renseigné le pseudo directement sur le lot
    if (lot.buyerTiktokHandle && !adjHandle.trim()) {
      const k = `lot:${lot.id}:${lot.buyerTiktokHandle}`;
      if (lastAutoFilledKeyRef.current !== k) {
        lastAutoFilledKeyRef.current = k;
        setAdjHandle(lot.buyerTiktokHandle);
        if (lot.winningPriceTtc > 0) setAdjPrice(String(lot.winningPriceTtc));
      }
      return;
    }

    // 2. Sinon, proposer automatiquement le dernier gagnant / meilleur enchérisseur détecté pendant que le lot est en cours
    const latest = detectedWinners[0];
    if (!latest || !latest.handle) return;
    const lotStartMs = lot.startedAt ? new Date(lot.startedAt).getTime() : 0;
    const detMs = new Date(latest.detectedAt).getTime();
    if (detMs >= lotStartMs - 5000) {
      const k = `det:${lot.id}:${latest.handle}:${latest.amountEur ?? ''}:${latest.detectedAt}`;
      if (lastAutoFilledKeyRef.current !== k) {
        lastAutoFilledKeyRef.current = k;
        setAdjHandle(latest.handle);
        if (latest.amountEur && latest.amountEur > 0) {
          setAdjPrice(String(latest.amountEur));
        }
      }
    }
  }, [autoFillWinner, overview?.liveAuction, detectedWinners, adjHandle]);

  const filteredFinished = useMemo(() => {
    const list = overview?.last15Finished || [];
    if (finishedFilter === 'all') return list;
    return list.filter((a) => a.status === finishedFilter);
  }, [overview?.last15Finished, finishedFilter]);

  const filteredSessionAuctions = useMemo(() => {
    const source = overview?.sessionAuctions && overview.sessionAuctions.length >= 0
      ? overview.sessionAuctions
      : (overview?.last15Finished || []);
    const q = auctionSearch.trim().toLowerCase();
    return source.filter((a) => {
      if (finishedFilter !== 'all' && a.status !== finishedFilter) return false;
      if (!q) return true;
      const hay = `${a.buyerTiktokHandle} ${a.buyerFullName} ${a.productTitle} ${a.productSku} ${a.lotNumber} ${a.orderNumber}`.toLowerCase();
      return hay.includes(q);
    });
  }, [overview?.sessionAuctions, overview?.last15Finished, finishedFilter, auctionSearch]);

  const filteredChannelProducts = useMemo(() => {
    const q = chanSearch.trim().toLowerCase();
    return data.products.filter((p) => {
      const ch = p.tiktokChannel || 'both';
      if (chanFilterSup && String(p.defaultSupplierId || '') !== chanFilterSup) return false;
      if (chanFilterCat && String(p.categoryId || '') !== chanFilterCat) return false;
      if (chanFilterVal && ch !== chanFilterVal) return false;
      if (q && !`${p.name} ${p.sku} ${p.ean13}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.products, chanFilterSup, chanFilterCat, chanFilterVal, chanSearch]);

  const handleBulkChannelApply = async () => {
    if (filteredChannelProducts.length === 0) return;
    try {
      const res = await apiFetch<{ updatedCount: number }>('/api/tiktok/products/bulk-channel', {
        method: 'POST',
        body: JSON.stringify({
          tiktokChannel: bulkChannelTarget,
          productIds: filteredChannelProducts.map((p) => p.id),
        }),
      });
      onToast(`Canal « ${CHANNEL_LABELS[bulkChannelTarget]} » appliqué à ${res.updatedCount} produit(s).`);
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur mise à jour en masse.', 'error');
    }
  };

  const handleSingleChannelChange = async (productId: number, ch: 'both' | 'shop_only' | 'live_auction_only' | 'disabled') => {
    try {
      await apiFetch(`/api/tiktok/products/${productId}/meta`, {
        method: 'PUT',
        body: JSON.stringify({ tiktokChannel: ch }),
      });
      await Promise.all([loadOverview(true), onRefresh()]);
      onToast(`Canal TikTok mis à jour : ${CHANNEL_LABELS[ch]}`);
    } catch (e: any) {
      onToast(e?.message || 'Erreur.', 'error');
    }
  };

  const handleImportOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!impSku.trim() || !impHandle.trim() || !(Number(impPrice) > 0)) {
      onToast('Renseignez SKU/EAN, pseudo TikTok et prix TTC.', 'error');
      return;
    }
    try {
      const res = await apiFetch<any>('/api/tiktok/orders/import', {
        method: 'POST',
        body: JSON.stringify({
          saleType: impSaleType,
          skuOrEan: impSku.trim(),
          quantity: impQty,
          unitPriceTtc: Number(impPrice),
          buyerTiktokHandle: impHandle.trim(),
          buyerFullName: impName.trim(),
          buyerEmail: impEmail.trim(),
          buyerPhone: impPhone.trim(),
          buyerAddress: impAddr.trim(),
          buyerPostalCode: impZip.trim(),
          buyerCity: impCity.trim(),
          tiktokOrderRef: impRef.trim(),
          isPaid: impPaid,
        }),
      });
      onToast(
        res.importedToOrders
          ? `Vente TikTok importée ! Commande ${res.order?.reference || ''} créée.`
          : 'Vente ajoutée en attente de paiement (stock NON réservé).'
      );
      setImpSku('');
      setImpPrice('');
      setImpHandle('');
      setImpName('');
      setImpEmail('');
      setImpPhone('');
      setImpAddr('');
      setImpZip('');
      setImpCity('');
      setImpRef('');
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (err: any) {
      onToast(err?.message || 'Erreur import commande TikTok.', 'error');
    }
  };

  const handleExportCsv = () => {
    const rows = overview?.auctions || [];
    const header = ['Lot', 'Type', 'Statut', 'SKU', 'Produit', 'Prix Depart TTC', 'Prix Adjugé TTC', 'Qté', 'Client TikTok', 'Nom', 'Email', 'Téléphone', 'Commande ERP', 'Créé le'];
    const lines = [
      header.join(';'),
      ...rows.map((r) =>
        [
          r.lotNumber,
          r.saleType,
          r.status,
          r.productSku,
          `"${(r.productTitle || '').replace(/"/g, '""')}"`,
          r.startingPriceTtc.toFixed(2),
          r.winningPriceTtc.toFixed(2),
          r.quantity,
          r.buyerTiktokHandle,
          `"${(r.buyerFullName || '').replace(/"/g, '""')}"`,
          r.buyerEmail,
          r.buyerPhone,
          r.orderNumber,
          new Date(r.createdAt).toLocaleString('fr-FR'),
        ].join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tiktok-live-encheres-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const liveLot = overview?.liveAuction || null;
  const liveCd = formatCountdown(liveLot?.endedAt || null, nowMs);
  const webhookUrl = `${window.location.origin}/api/webhooks/tiktok/event`;
  const auctionsEnabled = cfgDraft ? cfgDraft.liveAuctionEnabled : overview?.config.liveAuctionEnabled ?? true;

  if (loading && !overview) {
    return (
      <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin" />
        Chargement du Cockpit TikTok Shop &amp; Enchères Live…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Audio persistant pour la radio live (ne s'arrête pas quand on change de sous-onglet) */}
      <audio ref={audioRef} preload="none" className="hidden" />

      {!initialFullscreen && (
        <>
      {/* Sous-onglets dédiés au module TikTok */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-white px-3 py-2 rounded-xl border border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'live_cockpit' as SubTab, label: 'Cockpit Live Enchères', icon: <Gavel className="w-3.5 h-3.5" />, badge: auctionsEnabled ? (liveLot ? 'LIVE' : 'Prêt') : 'OFF' },
            { id: 'shop_channels' as SubTab, label: 'Boutique TikTok & Canaux Produits', icon: <Store className="w-3.5 h-3.5" />, badge: String(data.products.length) },
            { id: 'settings_api' as SubTab, label: 'Réglages Enchères, API & Webhooks', icon: <Settings className="w-3.5 h-3.5" /> },
            { id: 'history_stats' as SubTab, label: 'Historique & Stats Live', icon: <History className="w-3.5 h-3.5" />, badge: String(overview?.auctions.length || 0) },
          ].map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                  active
                    ? 'bg-rose-600 text-white shadow-sm ring-2 ring-rose-400/50'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {t.badge && (
                  <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${active ? 'bg-black/25 text-white' : 'bg-slate-950/60 text-slate-300'}`}>
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={enterFullscreen}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
            title="Ouvrir la régie complète TikTok Live en plein écran sans défilement"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Passer en affichage complet</span>
          </button>
          <button
            type="button"
            onClick={() => setAutoPoll((p) => !p)}
            className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
              autoPoll ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300' : 'bg-slate-800 border-slate-600 text-slate-400'
            }`}
          >
            <RefreshCw className={`w-3 h-3 ${autoPoll ? 'animate-spin' : ''}`} />
            <span>{autoPoll ? 'Synchro 5s' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void loadOverview(true);
              void loadLiveChat();
            }}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold cursor-pointer whitespace-nowrap"
          >
            Actualiser
          </button>
        </div>
      </div>

      {/* SOUS-ONGLET 1 : COCKPIT LIVE MULTI-PANNEAUX */}
      {subTab === 'live_cockpit' && (
        <div className="space-y-3">
          {!auctionsEnabled && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  La fonctionnalité <strong>Ventes par Enchères Live</strong> est actuellement désactivée (<strong>NON</strong>).
                </span>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => void handleSaveSettings({ liveAuctionEnabled: true })}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md font-bold cursor-pointer"
                >
                  Activer les enchères Live (OUI)
                </button>
              )}
            </div>
          )}

          {/* Barre Session Live + Règle Stock Non Réservé */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 border ${
                  overview?.activeSession
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-slate-100 text-slate-600 border-slate-300'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${overview?.activeSession ? 'bg-rose-600 animate-pulse' : 'bg-slate-400'}`} />
                {overview?.activeSession ? `Session : ${overview.activeSession.title}` : 'Aucune session active'}
              </span>
              {!overview?.activeSession && (
                <>
                  <input
                    value={sessionTitle}
                    onChange={(e) => setSessionTitle(e.target.value)}
                    placeholder="Titre live (ex: Parfums Luxe #12)"
                    className="px-2.5 py-1 border border-slate-300 rounded text-xs w-48"
                  />
                  <input
                    value={sessionLiveId}
                    onChange={(e) => setSessionLiveId(e.target.value)}
                    placeholder="ID Live TikTok (optionnel)"
                    className="px-2.5 py-1 border border-slate-300 rounded text-xs font-mono w-36"
                  />
                </>
              )}
              <button
                type="button"
                onClick={handleSessionToggle}
                disabled={!canWrite}
                className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                  overview?.activeSession
                    ? 'bg-slate-800 hover:bg-slate-900 text-white'
                    : 'bg-rose-600 hover:bg-rose-700 text-white'
                }`}
              >
                {overview?.activeSession ? 'Clôturer le Live' : 'Démarrer le Live'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">
                {cfgDraft?.orderImportTiming === 'end_of_live'
                  ? '✓ Import commandes en fin de Live (anti-survente actif)'
                  : cfgDraft?.reserveStockOnWin
                  ? '⚠️ Stock réservé dès adjudication'
                  : '✓ Stock NON réservé tant que non payé'}
              </span>
              {(overview?.unimportedTotalCount || 0) > 0 && canWrite && (
                <button
                  type="button"
                  onClick={() => openBatchImportModal(overview?.activeSession?.id ?? null)}
                  className="px-2.5 py-1 rounded bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>Importer commandes ({overview!.unimportedTotalCount})</span>
                </button>
              )}
              <span className="px-2 py-1 rounded bg-blue-50 border border-blue-200 text-blue-900 font-semibold">
                Payées : {overview?.kpis.paidCount || 0} · CA : {(overview?.kpis.totalRevenueTtc || 0).toFixed(2)} €
              </span>
            </div>
          </div>

          {/* GRILLE PRINCIPALE MULTI-PANNEAUX */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            {/* COLONNE GAUCHE (7 cols) : SCANNER PRODUIT + FICHE + RÉGLAGES ENCHÈRE */}
            <div className="xl:col-span-7 space-y-3">
              {/* Scanner Code-barres */}
              <div className="bg-white border-2 border-indigo-200 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide">
                    <Barcode className="w-4 h-4 text-indigo-700" />
                    Scanner Code-Barres (EAN-13 / SKU / MPN) avant mise aux enchères
                  </h4>
                  <button
                    type="button"
                    onClick={handleOpenCamera}
                    className="px-2.5 py-1 rounded-md border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{cameraOpen ? 'Fermer caméra' : 'Scanner caméra'}</span>
                  </button>
                </div>

                {cameraOpen && (
                  <div className="rounded-lg overflow-hidden bg-black border border-slate-300 max-h-56 flex items-center justify-center">
                    <video ref={videoRef} playsInline muted className="w-full h-56 object-cover" />
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleScanCode();
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      ref={scanInputRef}
                      type="text"
                      value={scanInput}
                      onChange={(e) => setScanInput(e.target.value)}
                      placeholder="Bippez un code-barres EAN-13 ou saisissez SKU / Nom du parfum…"
                      className="w-full pl-9 pr-3 py-2.5 border-2 border-indigo-300 focus:border-indigo-600 rounded-lg text-sm font-mono font-semibold outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={scanning || !scanInput.trim()}
                    className="px-4 py-2.5 bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 text-white text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {scanning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Barcode className="w-3.5 h-3.5" />}
                    Rechercher
                  </button>
                </form>

                {/* Sélection rapide depuis le catalogue */}
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">Ou choisir rapidement :</span>
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) void handleScanCode(e.target.value);
                    }}
                    className="px-2 py-1 border border-slate-300 rounded bg-slate-50 text-xs max-w-xs"
                  >
                    <option value="">— Sélectionner un produit du catalogue —</option>
                    {data.products.slice(0, 60).map((p) => (
                      <option key={p.id} value={p.ean13 || p.sku}>
                        {p.name} ({p.ean13 || p.sku}) · Stock {p.internalStock + Math.max(0, p.virtualStock - p.bufferStock)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Fiche Produit Scanné */}
                {scanned ? (
                  <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-3 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="w-24 h-24 rounded-lg bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {scanned.coverImageUrl ? (
                          <img src={scanned.coverImageUrl} alt={scanned.name} className="w-full h-full object-cover" />
                        ) : (
                          <ShoppingBag className="w-8 h-8 text-slate-300" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-start justify-between gap-1.5">
                          <h5 className="text-sm font-bold text-slate-950 leading-snug">{scanned.name}</h5>
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${CHANNEL_BADGE_CLASS[scanned.tiktokChannel] || ''}`}>
                            {CHANNEL_LABELS[scanned.tiktokChannel]}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-600">
                          <span>SKU : <strong>{scanned.sku}</strong></span>
                          {scanned.ean13 && <span>EAN : <strong>{scanned.ean13}</strong></span>}
                          {scanned.mpn && <span>MPN : <strong>{scanned.mpn}</strong></span>}
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                          {scanned.brandName && <span className="px-1.5 py-0.5 bg-white border border-slate-200 rounded">{scanned.brandName}</span>}
                          {scanned.categoryName && <span className="px-1.5 py-0.5 bg-white border border-slate-200 rounded">{scanned.categoryName}</span>}
                          {scanned.conditionName && <span className="px-1.5 py-0.5 bg-white border border-slate-200 rounded">{scanned.conditionName}</span>}
                          {scanned.warrantyName && <span className="px-1.5 py-0.5 bg-white border border-slate-200 rounded">{scanned.warrantyName}</span>}
                          {scanned.supplierName && <span className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-indigo-700 font-medium">Fourn. : {scanned.supplierName}</span>}
                        </div>
                      </div>
                    </div>

                    {/* STOCKS & PRIX */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                      <div className="bg-white border border-emerald-300 rounded-lg p-2">
                        <div className="text-[10px] text-slate-500 font-semibold uppercase">Dispo réel</div>
                        <div className={`text-lg font-black font-mono tabular-nums ${scanned.totalAvailableStock > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                          {scanned.totalAvailableStock}
                        </div>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-lg p-2">
                        <div className="text-[10px] text-slate-500 uppercase">Interne</div>
                        <div className="text-sm font-bold font-mono text-slate-900">{scanned.internalStock}</div>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-lg p-2">
                        <div className="text-[10px] text-slate-500 uppercase">Fournisseur</div>
                        <div className="text-sm font-bold font-mono text-slate-900">{scanned.virtualStock}</div>
                      </div>
                      <div className="bg-white border border-indigo-200 rounded-lg p-2">
                        <div className="text-[10px] text-indigo-600 font-semibold uppercase">PVC Conseillé</div>
                        <div className="text-sm font-black font-mono text-indigo-800">{scanned.recommendedPriceTtc.toFixed(2)} €</div>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-lg p-2">
                        <div className="text-[10px] text-slate-500 uppercase">Coût achat HT</div>
                        <div className="text-sm font-bold font-mono text-slate-700">{scanned.purchasePriceHt.toFixed(2)} €</div>
                      </div>
                    </div>

                    {(scanned.unimportedPaidQty || 0) > 0 && (
                      <div className="text-[11px] bg-indigo-50 border border-indigo-200 text-indigo-950 px-2.5 py-1.5 rounded font-semibold">
                        🛡️ Anti-survente actif : <strong>{scanned.unimportedPaidQty}</strong> vente(s) payée(s) en attente d’import fin de Live sont déjà déduites du stock disponible (brut : {scanned.rawAvailableStock ?? scanned.totalAvailableStock}).
                      </div>
                    )}
                    {scanned.unpaidActiveAuctionCount > 0 && (
                      <div className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1.5 rounded font-medium">
                        ℹ️ {scanned.unpaidActiveAuctionCount} autre(s) enchère(s) active(s) ou en attente de paiement sur ce produit (non réservée(s) en stock tant que non payées).
                      </div>
                    )}

                    {/* Arrivage fournisseur en cours (différencié par combinaison) */}
                    {(() => {
                      const totalInc = scanned.incomingRestock?.totalIncomingQty ?? 0;
                      const combos =
                        scanned.incomingRestock?.byCombination && scanned.incomingRestock.byCombination.length > 0
                          ? scanned.incomingRestock.byCombination
                          : [];
                      return (
                        <div
                          className={`text-[11px] px-2.5 py-2 rounded border ${
                            totalInc > 0
                              ? 'bg-sky-50 border-sky-300 text-sky-950'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <div className="font-bold flex items-center justify-between gap-2">
                            <span>
                              📦 Arrivage fournisseur :{' '}
                              <span className="font-mono">
                                {totalInc > 0 ? `${totalInc} en cours d’arrivage` : '00 en cours d’arrivage'}
                              </span>
                            </span>
                            {combos.length > 1 && (
                              <span className="text-[10px] font-semibold text-sky-800 bg-sky-100 px-1.5 py-0.5 rounded">
                                {combos.length} combinaisons
                              </span>
                            )}
                          </div>
                          {totalInc > 0 && combos.length > 0 && (
                            <div className="mt-1.5 space-y-1">
                              {combos.map((c, idx) => {
                                const firstOrd = c.orders[0];
                                const isCurrent = scanned.variantId != null && c.variantId === scanned.variantId;
                                return (
                                  <div
                                    key={`${c.variantId ?? 'base'}_${idx}`}
                                    className={`flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded text-[10.5px] ${
                                      isCurrent
                                        ? 'bg-sky-100 border border-sky-400 font-semibold'
                                        : 'bg-white/80 border border-sky-200'
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 font-bold truncate max-w-[180px]">
                                        {c.variantLabel || 'Standard'}
                                      </span>
                                      <span className="font-mono font-black text-sky-950">
                                        {c.quantityIncoming} u. en cours d’arrivage
                                      </span>
                                    </div>
                                    {firstOrd && (
                                      <span className="text-[10px] text-slate-600 truncate">
                                        {firstOrd.supplierName} · <em>{firstOrd.statusLabel}</em>
                                        {firstOrd.expectedDeliveryAt
                                          ? ` · est. ${formatDateFr(firstOrd.expectedDeliveryAt)}`
                                          : ''}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Descriptif */}
                    {(scanned.shortDescription || scanned.description) && (
                      <div className="bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-700 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">Descriptif à lire pendant le Live</span>
                          {scanned.description && (
                            <button
                              type="button"
                              onClick={() => setShowFullDesc((v) => !v)}
                              className="text-[11px] text-indigo-700 font-semibold hover:underline cursor-pointer"
                            >
                              {showFullDesc ? 'Réduire' : 'Voir description complète'}
                            </button>
                          )}
                        </div>
                        {scanned.shortDescription && <SafeRichHtmlDisplay html={scanned.shortDescription} className="text-xs text-slate-700" />}
                        {showFullDesc && scanned.description && (
                          <div className="pt-2 border-t border-slate-100 max-h-40 overflow-y-auto">
                            <SafeRichHtmlDisplay html={scanned.description} className="text-xs text-slate-700" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Liens sites concurrents / marché */}
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold text-slate-700">Liens de référence marché (prix de vente constatés) :</div>
                      <div className="flex flex-wrap gap-1.5">
                        {scanned.marketLinks.map((lnk, idx) => (
                          <a
                            key={idx}
                            href={lnk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`px-2 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90 ${
                              lnk.isCustom
                                ? 'bg-indigo-700 text-white border-indigo-800'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            <span>{lnk.label}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ))}
                      </div>
                    </div>

                    {/* Lancement enchère */}
                    <div className="bg-white border-2 border-rose-200 rounded-lg p-3 space-y-2.5">
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                        <div className="col-span-2 sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Type</label>
                          <select
                            value={lotSaleType}
                            onChange={(e) => setLotSaleType(e.target.value as any)}
                            className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs font-medium"
                          >
                            <option value="live_auction">Enchère classique</option>
                            <option value="live_flash">Enchère Flash (1€)</option>
                            <option value="fixed_live">Prix fixe Live</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Départ (€)</label>
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={lotStartPrice}
                            onChange={(e) => setLotStartPrice(Math.max(0.5, Number(e.target.value)))}
                            className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Palier (€)</label>
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={lotBidStep}
                            onChange={(e) => setLotBidStep(Math.max(0.5, Number(e.target.value)))}
                            className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Durée (s)</label>
                          <input
                            type="number"
                            min={5}
                            value={lotDuration}
                            onChange={(e) => setLotDuration(Math.max(5, Number(e.target.value)))}
                            className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Qté lot</label>
                          <input
                            type="number"
                            min={1}
                            value={lotQty}
                            onChange={(e) => setLotQty(Math.max(1, Number(e.target.value)))}
                            className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={!canWrite || !auctionsEnabled || scanned.tiktokChannel === 'shop_only'}
                          onClick={() => void handleLaunchAuction(true)}
                          className="flex-1 px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Gavel className="w-4 h-4" />
                          <span>Lancer EN DIRECT sur TikTok Live</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite || !auctionsEnabled || scanned.tiktokChannel === 'shop_only'}
                          onClick={() => void handleLaunchAuction(false)}
                          className="px-3 py-2 border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>File d’attente</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="border border-dashed border-slate-300 rounded-lg p-5 text-center text-xs text-slate-500">
                    Scannez un code-barres (douchette USB, caméra ou recherche ci-dessus) pour afficher instantanément le stock réel, les prix conseillés, les liens marché et lancer l’enchère.
                  </div>
                )}
              </div>

              {/* Réglages rapides d'enchère (identiques TikTok Live) */}
              {cfgDraft && (
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide">
                      <Timer className="w-4 h-4 text-rose-600" />
                      Réglages Enchères Live (Durées, Paliers &amp; Chrono paiement)
                    </h4>
                    <button
                      type="button"
                      disabled={savingCfg || !canWrite}
                      onClick={() => void handleSaveSettings()}
                      className="px-3 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3 h-3" />
                      {savingCfg ? 'Enregistrement…' : 'Sauvegarder'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Type d’enchère</label>
                      <select
                        value={cfgDraft.auctionType}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, auctionType: e.target.value as any })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="classic">Classique (montante)</option>
                        <option value="flash_1eur">Flash départ 1€</option>
                        <option value="sudden_death">Mort subite (anti-snipe 0s)</option>
                        <option value="fixed_live">Prix fixe Live</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Durée enchère (s)</label>
                      <input
                        type="number"
                        min={5}
                        value={cfgDraft.defaultAuctionDurationSec}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, defaultAuctionDurationSec: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Pause entre 2 lots (s)</label>
                      <input
                        type="number"
                        min={0}
                        value={cfgDraft.delayBetweenAuctionsSec}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, delayBetweenAuctionsSec: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Chrono paiement client (s)</label>
                      <input
                        type="number"
                        min={15}
                        value={cfgDraft.paymentTimeoutSec}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setCfgDraft({ ...cfgDraft, paymentTimeoutSec: v });
                          setLotPayTimeout(v);
                        }}
                        className="w-full px-2 py-1.5 border border-amber-400 bg-amber-50 rounded font-mono font-bold text-amber-950"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Anti-snipe (+s)</label>
                      <input
                        type="number"
                        min={0}
                        value={cfgDraft.antiSnipeSeconds}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, antiSnipeSeconds: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Mode départ</label>
                      <select
                        value={cfgDraft.defaultStartPriceMode}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, defaultStartPriceMode: e.target.value as any })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="fixed_1eur">Toujours 1 €</option>
                        <option value="percent_ttc">% du PVC TTC</option>
                        <option value="manual">Manuel / fiche produit</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">% PVC (si mode %)</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={cfgDraft.defaultStartPricePct}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, defaultStartPricePct: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Palier défaut (€)</label>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={cfgDraft.defaultBidStepEur}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, defaultBidStepEur: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-700 pt-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!cfgDraft.reserveStockOnWin}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, reserveStockOnWin: !e.target.checked })}
                      />
                      <span className="font-semibold text-emerald-800">Ne PAS réserver le stock avant paiement</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfgDraft.autoExpireUnpaid}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, autoExpireUnpaid: e.target.checked })}
                      />
                      <span>Expirer auto si chrono dépassé</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfgDraft.autoRelistOnExpire}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, autoRelistOnExpire: e.target.checked })}
                      />
                      <span>Remise en file auto après expiration</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cfgDraft.restoreStockOnCancel}
                        onChange={(e) => setCfgDraft({ ...cfgDraft, restoreStockOnCancel: e.target.checked })}
                      />
                      <span>Restituer le stock si annulation</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* COLONNE DROITE (5 cols) : LOT EN DIRECT + 15 DERNIÈRES ENCHÈRES & PAIEMENTS + RADIO LIVE */}
            <div className="xl:col-span-5 space-y-3">
              {/* Lot EN DIRECT */}
              {liveLot && (
                <div className="bg-gradient-to-br from-rose-700 via-rose-800 to-slate-900 text-white rounded-xl p-3.5 space-y-3 shadow-md border border-rose-500/40">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {liveLot.productImageUrl && (
                        <img src={liveLot.productImageUrl} alt="" className="w-12 h-12 rounded-lg object-cover border border-white/30 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-white text-rose-700 text-[10px] font-black uppercase animate-pulse">EN DIRECT</span>
                          <span className="font-mono text-[11px] text-rose-100">{liveLot.lotNumber}</span>
                        </div>
                        <div className="text-xs font-bold truncate mt-0.5">{liveLot.productTitle}</div>
                        <div className="text-[11px] text-rose-100 font-mono">
                          Départ {liveLot.startingPriceTtc.toFixed(2)} € · Palier +{liveLot.bidStepEur.toFixed(2)} € · Qté {liveLot.quantity}
                        </div>
                      </div>
                    </div>
                    <div className={`px-2.5 py-1 rounded-lg font-mono text-lg font-black shrink-0 ${liveCd.urgent ? 'bg-amber-400 text-slate-950' : 'bg-black/40 text-white'}`}>
                      {liveCd.text}
                    </div>
                  </div>

                  {/* Formulaire d'adjudication rapide + Auto-détection gagnant */}
                  <div className="bg-black/25 rounded-lg p-2.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-amber-200 font-semibold">
                        <input
                          type="checkbox"
                          checked={autoFillWinner}
                          onChange={(e) => setAutoFillWinner(e.target.checked)}
                        />
                        <span>Auto-remplir @pseudo_gagnant depuis le Live / Webhook</span>
                      </label>
                      {detectedWinners[0] && (
                        <span className="text-emerald-200 font-mono">
                          Détecté : {detectedWinners[0].handle}
                          {detectedWinners[0].amountEur ? ` (${detectedWinners[0].amountEur.toFixed(2)} €)` : ''}
                        </span>
                      )}
                    </div>
                    {detectedWinners.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 text-[10px]">
                        <span className="text-rose-100/80">1-clic :</span>
                        {detectedWinners.slice(0, 4).map((w) => (
                          <button
                            key={w.handle}
                            type="button"
                            onClick={() => {
                              setAdjHandle(w.handle);
                              if (w.amountEur && w.amountEur > 0) setAdjPrice(String(w.amountEur));
                            }}
                            className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white font-mono font-bold cursor-pointer"
                          >
                            {w.handle}{w.amountEur ? ` · ${w.amountEur}€` : ''}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={adjHandle}
                        onChange={(e) => setAdjHandle(e.target.value)}
                        placeholder="@pseudo_client_tiktok *"
                        className="px-2 py-1.5 rounded bg-white text-slate-900 font-semibold text-xs"
                      />
                      <input
                        type="number"
                        step={0.5}
                        value={adjPrice}
                        onChange={(e) => setAdjPrice(e.target.value)}
                        placeholder={`Prix adjugé (${liveLot.startingPriceTtc} €)`}
                        className="px-2 py-1.5 rounded bg-white text-slate-900 font-mono font-bold text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setShowAdjDetails((v) => !v)}
                        className="underline text-rose-100 cursor-pointer"
                      >
                        {showAdjDetails ? 'Masquer coordonnées' : '+ Coordonnées client (optionnel)'}
                      </button>
                      <label className="inline-flex items-center gap-1 cursor-pointer text-emerald-200 font-semibold">
                        <input type="checkbox" checked={adjAlreadyPaid} onChange={(e) => setAdjAlreadyPaid(e.target.checked)} />
                        <span>Déjà payé sur TikTok</span>
                      </label>
                    </div>
                    {showAdjDetails && (
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <input value={adjFullName} onChange={(e) => setAdjFullName(e.target.value)} placeholder="Nom complet" className="px-2 py-1 rounded bg-white text-slate-900 text-[11px]" />
                        <input value={adjPhone} onChange={(e) => setAdjPhone(e.target.value)} placeholder="Téléphone" className="px-2 py-1 rounded bg-white text-slate-900 text-[11px]" />
                        <input value={adjEmail} onChange={(e) => setAdjEmail(e.target.value)} placeholder="Email" className="px-2 py-1 rounded bg-white text-slate-900 text-[11px] col-span-2" />
                        <input value={adjAddress} onChange={(e) => setAdjAddress(e.target.value)} placeholder="Adresse livraison" className="px-2 py-1 rounded bg-white text-slate-900 text-[11px] col-span-2" />
                        <input value={adjZip} onChange={(e) => setAdjZip(e.target.value)} placeholder="CP" className="px-2 py-1 rounded bg-white text-slate-900 text-[11px]" />
                        <input value={adjCity} onChange={(e) => setAdjCity(e.target.value)} placeholder="Ville" className="px-2 py-1 rounded bg-white text-slate-900 text-[11px]" />
                        <input value={adjOrderRef} onChange={(e) => setAdjOrderRef(e.target.value)} placeholder="Réf. commande TikTok" className="px-2 py-1 rounded bg-white text-slate-900 text-[11px] col-span-2 font-mono" />
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleAdjudicate(liveLot)}
                        className="flex-1 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black rounded-md cursor-pointer"
                      >
                        {adjAlreadyPaid ? 'Adjuger & Créer commande payée' : `Adjuger (chrono paiement ${lotPayTimeout}s)`}
                      </button>
                      <button
                        type="button"
                        onClick={() => openCancelModal(liveLot)}
                        className="px-2.5 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-md font-semibold cursor-pointer"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* File d'attente rapide */}
              {(overview?.draftQueue.length || 0) > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-700">File d’attente ({overview!.draftQueue.length})</div>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {overview!.draftQueue.map((q) => (
                      <div key={q.id} className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 px-2 py-1 rounded border border-slate-200">
                        <span className="truncate font-medium text-slate-800">{q.productTitle} ({q.startingPriceTtc.toFixed(2)} €)</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/tiktok/auctions/${q.id}/start`, { method: 'POST' });
                              await loadOverview(true);
                            }}
                            className="px-2 py-0.5 bg-rose-600 text-white rounded font-bold cursor-pointer"
                          >
                            Lancer
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/tiktok/auctions/${q.id}`, { method: 'DELETE' });
                              await loadOverview(true);
                            }}
                            className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* LES 15 DERNIÈRES ENCHÈRES TERMINÉES & PAIEMENTS */}
              <div className="bg-white border-2 border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    15 dernières enchères terminées &amp; Paiements
                  </h4>
                  <span className="text-[10px] font-mono bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-bold">
                    Attente : {overview?.kpis.awaitingPaymentCount || 0}
                  </span>
                </div>
                <div className="px-3 py-1.5 border-b border-slate-100 flex flex-wrap gap-1 text-[10px]">
                  {[
                    ['all', 'Toutes'],
                    ['awaiting_payment', 'Attente'],
                    ['paid', 'Payées'],
                    ['expired_unpaid', 'Expirées'],
                    ['failed_payment', 'Échouées'],
                    ['cancelled', 'Annulées'],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFinishedFilter(id)}
                      className={`px-2 py-0.5 rounded font-bold border cursor-pointer ${
                        finishedFilter === id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                  {filteredFinished.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Aucune enchère terminée pour ce filtre.
                    </div>
                  ) : (
                    filteredFinished.map((a) => {
                      const sm = STATUS_META[a.status] || { label: a.status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                      const payCd = a.status === 'awaiting_payment' ? formatCountdown(a.paymentDeadlineAt, nowMs) : null;
                      return (
                        <div key={a.id} className="p-2.5 space-y-1.5 hover:bg-slate-50/70">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              {a.productImageUrl && (
                                <img src={a.productImageUrl} alt="" className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-slate-900 truncate">{a.productTitle}</div>
                                <div className="text-[10px] text-slate-600 font-mono truncate">
                                  {a.lotNumber} · <strong>{a.buyerTiktokHandle || 'Client inconnu'}</strong>
                                  {a.buyerFullName ? ` (${a.buyerFullName})` : ''}
                                </div>
                                {a.orderNumber && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigateMenu?.('orders')}
                                    className="text-[10px] font-mono font-bold text-blue-700 hover:underline cursor-pointer"
                                  >
                                    Commande : {a.orderNumber} →
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="text-right shrink-0 space-y-0.5">
                              <div className="text-xs font-black font-mono text-slate-950">
                                {(a.winningPriceTtc || a.startingPriceTtc).toFixed(2)} €
                              </div>
                              <span className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-bold ${sm.cls}`}>
                                {sm.label}
                              </span>
                            </div>
                          </div>

                          {/* Chrono paiement en direct */}
                          {payCd && (
                            <div className={`flex items-center justify-between px-2 py-1 rounded text-[11px] font-mono font-bold ${payCd.urgent ? 'bg-red-100 text-red-900 animate-pulse' : 'bg-amber-50 text-amber-900'}`}>
                              <span>⏱ Chrono paiement client :</span>
                              <span>{payCd.expired ? 'EXPIRÉ !' : payCd.text}</span>
                            </div>
                          )}

                          {/* Actions rapides */}
                          <div className="flex flex-wrap items-center gap-1 text-[10px]">
                            {!a.stockReserved && a.status === 'awaiting_payment' && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                                Stock non réservé
                              </span>
                            )}
                            {a.status === 'awaiting_payment' && canWrite && (
                              <>
                                <button type="button" onClick={() => void handleMarkPaid(a.id)} className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold cursor-pointer inline-flex items-center gap-0.5">
                                  <CheckCircle2 className="w-3 h-3" /> Payé &amp; Importer
                                </button>
                                <button type="button" onClick={() => void handleMarkFailed(a.id)} className="px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded font-bold cursor-pointer">
                                  Échoué
                                </button>
                              </>
                            )}
                            {['awaiting_payment', 'paid'].includes(a.status) && canWrite && (
                              <button type="button" onClick={() => openCancelModal(a)} className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded font-semibold cursor-pointer inline-flex items-center gap-0.5">
                                <XCircle className="w-3 h-3" /> Annuler (client)
                              </button>
                            )}
                            {['expired_unpaid', 'failed_payment', 'cancelled'].includes(a.status) && canWrite && (
                              <button type="button" onClick={() => void handleRelist(a.id, true)} className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold cursor-pointer inline-flex items-center gap-0.5">
                                <RotateCcw className="w-3 h-3" /> Remettre en vente
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* CONSOLE RADIO LIVE AMÉLIORÉE (117+ STATIONS) */}
              <TikTokRadioConsole
                playing={radioPlaying}
                muted={radioMuted}
                volume={radioVolume}
                ducked={radioDucked}
                stationId={radioStationId}
                customUrl={radioCustomUrl}
                error={radioError}
                favorites={radioFavorites}
                onTogglePlay={() => void handleToggleRadio()}
                onToggleMute={() => setRadioMuted((m) => !m)}
                onChangeVolume={(v) => {
                  setRadioMuted(false);
                  setRadioVolume(v);
                }}
                onToggleDuck={() => setRadioDucked((d) => !d)}
                onSelectStation={(id, autoPlay) => void handleSelectRadioStation(id, autoPlay)}
                onChangeCustomUrl={setRadioCustomUrl}
                onToggleFavorite={handleToggleRadioFavorite}
              />

              {/* CONNEXION TIKTOK LIVE & MESSAGES CLIENTS */}
              <div className="h-[360px]">
                <TikTokLiveStreamPanel
                  tiktokHandle={cfgDraft?.tiktokLiveHandle || overview?.config.tiktokLiveHandle || ''}
                  overlayUrl={cfgDraft?.tiktokChatOverlayUrl || overview?.config.tiktokChatOverlayUrl || ''}
                  messages={chatMessages}
                  viewerCount={chatViewerCount}
                  lastWebhookAt={chatLastWebhookAt}
                  canWrite={canWrite}
                  onSaveConnection={handleSaveLiveConnection}
                  onSendModeratorMessage={handleSendModeratorMessage}
                  onClearMessages={handleClearChatMessages}
                  onSelectBuyerForAuction={handleSelectBuyerFromChat}
                  onToast={onToast}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 2 : BOUTIQUE TIKTOK & CANAUX PRODUITS + IMPORT VENTE */}
      {subTab === 'shop_channels' && (
        <div className="space-y-4">
          {/* KPIs répartition canaux */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Boutique + Enchères Live', val: overview?.channelCounts.both ?? 0, cls: 'border-indigo-200 bg-indigo-50 text-indigo-900' },
              { label: 'Enchères Live uniquement', val: overview?.channelCounts.live_auction_only ?? 0, cls: 'border-rose-200 bg-rose-50 text-rose-900' },
              { label: 'Boutique TikTok uniquement', val: overview?.channelCounts.shop_only ?? 0, cls: 'border-sky-200 bg-sky-50 text-sky-900' },
              { label: 'Non vendus sur TikTok', val: overview?.channelCounts.disabled ?? 0, cls: 'border-slate-200 bg-slate-50 text-slate-700' },
            ].map((k) => (
              <div key={k.label} className={`border rounded-xl p-3 ${k.cls}`}>
                <div className="text-[11px] font-medium">{k.label}</div>
                <div className="text-xl font-black font-mono mt-0.5">{k.val}</div>
              </div>
            ))}
          </div>

          {/* Affectation en masse canal TikTok */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide">
              <Layers className="w-4 h-4 text-indigo-700" />
              Affectation en masse du canal TikTok (ex. Fournisseur Parfums → Enchères Live uniquement)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              <select value={chanFilterSup} onChange={(e) => setChanFilterSup(e.target.value)} className="px-2.5 py-2 border border-slate-300 rounded-md bg-white">
                <option value="">Tous fournisseurs</option>
                {data.suppliers.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
              </select>
              <select value={chanFilterCat} onChange={(e) => setChanFilterCat(e.target.value)} className="px-2.5 py-2 border border-slate-300 rounded-md bg-white">
                <option value="">Toutes catégories</option>
                {data.categories.filter((c) => !c.parentId).map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
              </select>
              <select value={chanFilterVal} onChange={(e) => setChanFilterVal(e.target.value)} className="px-2.5 py-2 border border-slate-300 rounded-md bg-white">
                <option value="">Tous canaux TikTok</option>
                <option value="both">Boutique + Enchères Live</option>
                <option value="live_auction_only">Enchères Live uniquement</option>
                <option value="shop_only">Boutique TikTok uniquement</option>
                <option value="disabled">Désactivé TikTok</option>
              </select>
              <input value={chanSearch} onChange={(e) => setChanSearch(e.target.value)} placeholder="Rechercher nom, SKU, EAN…" className="px-2.5 py-2 border border-slate-300 rounded-md lg:col-span-2" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs">
              <span><strong>{filteredChannelProducts.length}</strong> produit(s) filtré(s)</span>
              <div className="flex flex-wrap items-center gap-2">
                <select value={bulkChannelTarget} onChange={(e) => setBulkChannelTarget(e.target.value as any)} className="px-2.5 py-1.5 border border-slate-300 rounded bg-white font-semibold">
                  <option value="both">Boutique + Enchères Live</option>
                  <option value="live_auction_only">Enchères Live uniquement</option>
                  <option value="shop_only">Boutique TikTok uniquement</option>
                  <option value="disabled">Non vendu sur TikTok</option>
                </select>
                <button
                  type="button"
                  disabled={!canWrite || filteredChannelProducts.length === 0}
                  onClick={handleBulkChannelApply}
                  className="px-3.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 text-white rounded font-bold cursor-pointer"
                >
                  Appliquer aux {filteredChannelProducts.length} produit(s)
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3">SKU / EAN</th>
                    <th className="py-2 px-3">Produit</th>
                    <th className="py-2 px-3 text-right">Stock dispo</th>
                    <th className="py-2 px-3 text-right">PVC TTC</th>
                    <th className="py-2 px-3">Canal TikTok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredChannelProducts.slice(0, 60).map((p) => {
                    const avail = p.internalStock + Math.max(0, p.virtualStock - p.bufferStock);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{p.sku}{p.ean13 ? ` · ${p.ean13}` : ''}</td>
                        <td className="py-2 px-3 font-medium text-slate-900 max-w-xs truncate">{p.name}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold">{avail}</td>
                        <td className="py-2 px-3 text-right font-mono">{p.salePriceTtc.toFixed(2)} €</td>
                        <td className="py-2 px-3">
                          <select
                            value={p.tiktokChannel || 'both'}
                            disabled={!canWrite}
                            onChange={(e) => void handleSingleChannelChange(p.id, e.target.value as any)}
                            className={`px-2 py-1 rounded border text-[11px] font-bold ${CHANNEL_BADGE_CLASS[p.tiktokChannel || 'both']}`}
                          >
                            <option value="both">Boutique + Enchères Live</option>
                            <option value="live_auction_only">Enchères Live uniquement</option>
                            <option value="shop_only">Boutique TikTok uniquement</option>
                            <option value="disabled">Désactivé TikTok</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Import rapide vente Boutique / Enchère TikTok */}
          <form onSubmit={handleImportOrder} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wide">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Importer une vente TikTok Shop / Enchère dans Commandes ERP
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <select value={impSaleType} onChange={(e) => setImpSaleType(e.target.value as any)} className="px-2.5 py-2 border border-slate-300 rounded bg-white">
                <option value="tiktok_shop">Vente Boutique TikTok</option>
                <option value="live_auction">Vente Enchère Live TikTok</option>
              </select>
              <input value={impSku} onChange={(e) => setImpSku(e.target.value)} placeholder="SKU ou EAN-13 produit *" className="px-2.5 py-2 border border-slate-300 rounded font-mono" />
              <input type="number" step={0.01} value={impPrice} onChange={(e) => setImpPrice(e.target.value)} placeholder="Prix unitaire TTC (€) *" className="px-2.5 py-2 border border-slate-300 rounded font-mono" />
              <input type="number" min={1} value={impQty} onChange={(e) => setImpQty(Math.max(1, Number(e.target.value)))} placeholder="Qté" className="px-2.5 py-2 border border-slate-300 rounded font-mono" />
              <input value={impHandle} onChange={(e) => setImpHandle(e.target.value)} placeholder="@pseudo_tiktok *" className="px-2.5 py-2 border border-slate-300 rounded" />
              <input value={impName} onChange={(e) => setImpName(e.target.value)} placeholder="Nom complet client" className="px-2.5 py-2 border border-slate-300 rounded" />
              <input value={impEmail} onChange={(e) => setImpEmail(e.target.value)} placeholder="Email client" className="px-2.5 py-2 border border-slate-300 rounded" />
              <input value={impPhone} onChange={(e) => setImpPhone(e.target.value)} placeholder="Téléphone client" className="px-2.5 py-2 border border-slate-300 rounded" />
              <input value={impAddr} onChange={(e) => setImpAddr(e.target.value)} placeholder="Adresse livraison" className="px-2.5 py-2 border border-slate-300 rounded lg:col-span-2" />
              <input value={impZip} onChange={(e) => setImpZip(e.target.value)} placeholder="Code postal" className="px-2.5 py-2 border border-slate-300 rounded" />
              <input value={impCity} onChange={(e) => setImpCity(e.target.value)} placeholder="Ville" className="px-2.5 py-2 border border-slate-300 rounded" />
              <input value={impRef} onChange={(e) => setImpRef(e.target.value)} placeholder="Référence commande TikTok" className="px-2.5 py-2 border border-slate-300 rounded font-mono lg:col-span-2" />
              <label className="inline-flex items-center gap-2 px-2 py-2 bg-slate-50 border border-slate-200 rounded cursor-pointer font-semibold">
                <input type="checkbox" checked={impPaid} onChange={(e) => setImpPaid(e.target.checked)} />
                <span>Paiement confirmé sur TikTok</span>
              </label>
              <button type="submit" disabled={!canWrite} className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded font-bold cursor-pointer">
                Importer la vente
              </button>
            </div>
          </form>

          {/* Connecteur classique TikTok Shop (catégories, exclusions, règles export, flux) */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
            <button
              type="button"
              onClick={() => setShowClassicHub((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-bold text-slate-800 cursor-pointer"
            >
              <span>Connecteur Catalogue TikTok Shop avancé (matching catégories, exclusions SKU, règles export &amp; MAJ stocks/prix)</span>
              <span className="text-indigo-700 underline">{showClassicHub ? 'Masquer' : 'Afficher'}</span>
            </button>
            {showClassicHub && (
              <MarketplaceGoogleHubPanel
                initialModule={mod}
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                canWrite={canWrite}
              />
            )}
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 3 : RÉGLAGES ENCHÈRES, API & WEBHOOKS */}
      {subTab === 'settings_api' && cfgDraft && (
        <div className="space-y-4">
          {/* Interrupteur principal Oui / Non */}
          <div className={`border-2 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${cfgDraft.liveAuctionEnabled ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-300'}`}>
            <div>
              <div className="text-sm font-bold text-slate-950">Activer la fonctionnalité « Ventes par Enchères en Live » sur TikTok</div>
              <p className="text-xs text-slate-600">
                Activez ou désactivez les enchères live à tout moment sans perdre vos réglages Boutique TikTok Shop.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canWrite || savingCfg}
                onClick={() => void handleSaveSettings({ liveAuctionEnabled: true })}
                className={`px-4 py-2 rounded-lg text-xs font-black border cursor-pointer ${cfgDraft.liveAuctionEnabled ? 'bg-emerald-700 text-white border-emerald-800' : 'bg-white text-slate-600 border-slate-300'}`}
              >
                OUI — Actif
              </button>
              <button
                type="button"
                disabled={!canWrite || savingCfg}
                onClick={() => void handleSaveSettings({ liveAuctionEnabled: false })}
                className={`px-4 py-2 rounded-lg text-xs font-black border cursor-pointer ${!cfgDraft.liveAuctionEnabled ? 'bg-red-700 text-white border-red-800' : 'bg-white text-slate-600 border-slate-300'}`}
              >
                NON — Désactivé
              </button>
            </div>
          </div>

          {/* Règles d'import des commandes (Immédiat ou Fin de Live) & Protection anti-survente */}
          <div className="bg-white border-2 border-indigo-200 rounded-xl p-4 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Import des commandes Live &amp; Protection anti-survente sur stock réel</h4>
                <p className="text-slate-600 text-[11px] mt-0.5">
                  Configurez si les commandes sont importées pendant le Live ou groupées uniquement à la fin, quels statuts de paiement importer et comment protéger le stock réel.
                </p>
              </div>
              <button
                type="button"
                disabled={savingCfg || !canWrite}
                onClick={() => void handleSaveSettings()}
                className="px-3.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-md font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Enregistrer
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${cfgDraft.orderImportTiming === 'immediate' ? 'bg-indigo-50 border-indigo-400' : 'bg-slate-50 border-slate-200'}`}>
                <input
                  type="radio"
                  name="orderImportTiming"
                  checked={cfgDraft.orderImportTiming === 'immediate'}
                  onChange={() => setCfgDraft({ ...cfgDraft, orderImportTiming: 'immediate' })}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Import immédiat au fil de l’eau</div>
                  <div className="text-[11px] text-slate-600">Crée chaque commande ERP dès que le paiement client est confirmé pendant le Live.</div>
                </div>
              </label>

              <label className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${cfgDraft.orderImportTiming === 'end_of_live' ? 'bg-indigo-50 border-indigo-400' : 'bg-slate-50 border-slate-200'}`}>
                <input
                  type="radio"
                  name="orderImportTiming"
                  checked={cfgDraft.orderImportTiming === 'end_of_live'}
                  onChange={() => setCfgDraft({ ...cfgDraft, orderImportTiming: 'end_of_live' })}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-bold text-slate-900">Importer toutes les commandes uniquement à la fin du Live</div>
                  <div className="text-[11px] text-slate-600">Conserve les ventes dans la session pendant le Live, protège le stock en temps réel, puis importe tout en lot selon les statuts cochés ci-dessous.</div>
                </div>
              </label>
            </div>

            <div className="space-y-2">
              <div className="font-bold text-slate-800">Statuts de paiement autorisés lors de l’import groupé :</div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'paid', label: 'Payées (recommandé)' },
                  { id: 'awaiting_payment', label: 'En attente de paiement' },
                  { id: 'failed_payment', label: 'Paiement échoué' },
                  { id: 'expired_unpaid', label: 'Expirées non payées' },
                  { id: 'cancelled', label: 'Annulées' },
                ].map((st) => {
                  const checked = (cfgDraft.importAllowedStatuses || ['paid']).includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border font-semibold cursor-pointer ${
                        checked ? 'bg-emerald-50 border-emerald-400 text-emerald-950' : 'bg-white border-slate-300 text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const curr = new Set(cfgDraft.importAllowedStatuses || ['paid']);
                          if (e.target.checked) curr.add(st.id);
                          else if (curr.size > 1) curr.delete(st.id);
                          setCfgDraft({ ...cfgDraft, importAllowedStatuses: Array.from(curr) });
                        }}
                      />
                      <span>{st.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgDraft.preventOversellBeforeImport}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, preventOversellBeforeImport: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  <strong className="text-emerald-950">Bloquer la survente avant import</strong>
                  <span className="block text-[10px] text-emerald-800">Déduit virtuellement les ventes payées non encore importées du stock réel vendable.</span>
                </span>
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgDraft.autoImportOnSessionEnd}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, autoImportOnSessionEnd: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  <strong className="text-slate-900">Import auto à la clôture du Live</strong>
                  <span className="block text-[10px] text-slate-600">Importe automatiquement la session dès que vous cliquez « Clôturer Live ».</span>
                </span>
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50/60 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgDraft.autoFillWinnerFromLive}
                  onChange={(e) => {
                    setCfgDraft({ ...cfgDraft, autoFillWinnerFromLive: e.target.checked });
                    setAutoFillWinner(e.target.checked);
                  }}
                  className="mt-0.5"
                />
                <span>
                  <strong className="text-amber-950">Auto-remplir @pseudo_gagnant</strong>
                  <span className="block text-[10px] text-amber-800">Pré-remplit le gagnant détecté par webhook ou dans les commentaires du Live.</span>
                </span>
              </label>
            </div>
          </div>

          {/* Webhook temps réel */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <h4 className="font-bold text-slate-900">Webhook temps réel TikTok Shop &amp; Live Events</h4>
            <p className="text-slate-600">
              Configurez cette URL dans votre TikTok Partner Center, TikFinity, n8n ou Make pour synchroniser automatiquement <code className="font-mono">auction_won</code> (auto-remplissage gagnant), <code className="font-mono">live_bid</code>, <code className="font-mono">order_paid</code>, <code className="font-mono">payment_failed</code> et <code className="font-mono">order_cancelled</code>.
            </p>
            <div className="flex flex-wrap gap-2">
              <input readOnly value={webhookUrl} className="flex-1 min-w-[260px] px-3 py-2 bg-slate-50 border border-slate-300 rounded font-mono" />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(webhookUrl);
                  onToast('URL Webhook TikTok copiée !');
                }}
                className="px-3 py-2 bg-slate-800 text-white rounded font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copier
              </button>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[220px]">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Secret Webhook (en-tête x-tiktok-webhook-secret)</label>
                <input
                  type="password"
                  value={cfgDraft.webhookSecret}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, webhookSecret: e.target.value })}
                  placeholder="whsec_..."
                  className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <button
                type="button"
                disabled={savingCfg || !canWrite}
                onClick={() => void handleSaveSettings()}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                Enregistrer tous les réglages Live
              </button>
            </div>
          </div>

          <MarketplaceGoogleHubPanel
            initialModule={mod}
            data={data}
            onRefresh={onRefresh}
            onToast={onToast}
            canWrite={canWrite}
          />
        </div>
      )}

      {/* SOUS-ONGLET 4 : HISTORIQUE & STATS */}
      {subTab === 'history_stats' && overview && (
        <div className="space-y-4">
          {overview.globalStats && overview.sessionStats ? (
            <TikTokLiveStatsPanel
              globalStats={overview.globalStats}
              sessionStats={overview.sessionStats}
              activeSessionId={overview.activeSession?.id ?? null}
              onOpenFullscreen={enterFullscreen}
            />
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 text-center">
              {[
                { label: 'CA Live Encaissé', val: `${overview.kpis.totalRevenueTtc.toFixed(2)} €`, cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
                { label: 'Enchères Payées', val: String(overview.kpis.paidCount), cls: 'bg-white border-slate-200 text-slate-900' },
                { label: 'Conversion Paiement', val: `${overview.kpis.paymentConversionPct}%`, cls: 'bg-indigo-50 border-indigo-200 text-indigo-900' },
                { label: 'Panier Moyen', val: `${overview.kpis.avgWinningTtc.toFixed(2)} €`, cls: 'bg-white border-slate-200 text-slate-900' },
                { label: 'Expirées Non Payées', val: String(overview.kpis.expiredCount), cls: 'bg-orange-50 border-orange-200 text-orange-900' },
                { label: 'Échouées / Annulées', val: String(overview.kpis.failedCount + overview.kpis.cancelledCount), cls: 'bg-red-50 border-red-200 text-red-900' },
              ].map((k) => (
                <div key={k.label} className={`border rounded-xl p-3 ${k.cls}`}>
                  <div className="text-[10px] uppercase font-semibold">{k.label}</div>
                  <div className="text-lg font-black font-mono mt-0.5">{k.val}</div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900">Historique complet des lots &amp; commandes TikTok ({overview.auctions.length})</h4>
              <div className="flex flex-wrap items-center gap-2">
                {(overview.unimportedTotalCount || 0) > 0 && canWrite && (
                  <button
                    type="button"
                    onClick={() => openBatchImportModal(null)}
                    className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Importer les commandes non importées ({overview.unimportedTotalCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exporter CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-[480px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Lot</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Produit</th>
                    <th className="py-2 px-3">Client TikTok</th>
                    <th className="py-2 px-3 text-right">Montant</th>
                    <th className="py-2 px-3">Statut</th>
                    <th className="py-2 px-3">Commande ERP</th>
                    <th className="py-2 px-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.auctions.map((a) => {
                    const sm = STATUS_META[a.status] || { label: a.status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
                    return (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono text-[11px]">{a.lotNumber}</td>
                        <td className="py-2 px-3 text-[11px]">{a.saleType === 'tiktok_shop' ? 'Boutique' : 'Enchère Live'}</td>
                        <td className="py-2 px-3 max-w-[200px] truncate font-medium">{a.productTitle}</td>
                        <td className="py-2 px-3 font-mono text-[11px]">{a.buyerTiktokHandle || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold">{(a.winningPriceTtc || a.startingPriceTtc).toFixed(2)} €</td>
                        <td className="py-2 px-3"><span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${sm.cls}`}>{sm.label}</span></td>
                        <td className="py-2 px-3 font-mono text-[11px] text-blue-700 font-bold">{a.orderNumber || '—'}</td>
                        <td className="py-2 px-3 text-[11px] text-slate-500">{new Date(a.createdAt).toLocaleString('fr-FR')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* ===================================================================== */}
      {/* FENÊTRE RÉGIE PLEIN ÉCRAN (SANS SCROLL GLOBAL — TOUT SUR 1 ÉCRAN)      */}
      {/* ===================================================================== */}
      {isFullscreen && (
        <div className="fixed inset-0 z-[90] h-dvh w-screen overflow-y-auto lg:h-screen lg:overflow-hidden bg-slate-950 text-slate-100 flex flex-col">
          {/* BARRE SUPÉRIEURE COMPACTE (52px) */}
          <header className="min-h-12 py-1.5 px-3 bg-slate-900 border-b border-slate-800 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-3 shrink-0 sticky top-0 z-20 lg:static">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded bg-white text-black flex items-center justify-center shrink-0">
                <TikTokLogo className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                Régie TikTok Live
              </span>
              <span className="text-slate-700" aria-hidden="true">|</span>
              {overview?.activeSession ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-300 whitespace-nowrap shrink-0">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  <span className="truncate max-w-[160px]">{overview.activeSession.title}</span>
                  <span className="font-mono tabular-nums text-white bg-rose-600/80 px-1.5 py-0.5 rounded text-[10px]">
                    {formatElapsed(overview.activeSession.startedAt, nowMs)}
                  </span>
                </span>
              ) : (
                <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">Session prête</span>
              )}
              <button
                type="button"
                onClick={handleSessionToggle}
                disabled={!canWrite}
                className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                  overview?.activeSession
                    ? 'bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200'
                    : 'bg-rose-600 hover:bg-rose-700 text-white'
                }`}
              >
                {overview?.activeSession ? 'Clôturer Live' : 'Démarrer Live'}
              </button>
            </div>

            {/* Indicateurs clés + présence employés en plein écran */}
            <div className="hidden lg:flex items-center gap-3 text-[11px] min-w-0">
              {connectedEmployees.length > 0 && (
                <div
                  className="flex items-center gap-1.5 text-sky-300 bg-sky-950/60 border border-sky-500/40 px-2 py-0.5 rounded min-w-0 max-w-[340px]"
                  title={connectedEmployees.map((e) => `${e.name} (connecté depuis ${formatDurationMin(e.joinedAt, nowMs)})`).join(' · ')}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-medium">
                    Connectés :{' '}
                    <strong className="text-white">
                      {connectedEmployees.map((e) => `${e.name} (${formatDurationMin(e.joinedAt, nowMs)})`).join(', ')}
                    </strong>
                  </span>
                </div>
              )}
              <div className="flex items-center gap-2.5 font-mono tabular-nums text-slate-300 shrink-0 whitespace-nowrap">
                <span>
                  CA : <strong className="text-emerald-400">{(overview?.kpis.totalRevenueTtc || 0).toFixed(2)} €</strong>
                </span>
                <span className="text-slate-700">·</span>
                <span>
                  Payées : <strong className="text-white">{overview?.kpis.paidCount || 0}</strong>
                </span>
                <span className="text-slate-700">·</span>
                <span>
                  Attente : <strong className="text-amber-400">{overview?.kpis.awaitingPaymentCount || 0}</strong>
                </span>
              </div>
            </div>

            {/* Actions droite */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowFsQuickSettings((v) => !v)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  showFsQuickSettings
                    ? 'bg-indigo-600 border-indigo-500 text-white'
                    : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Réglages</span>
              </button>
              <button
                type="button"
                onClick={() => setAutoPoll((p) => !p)}
                className={`px-2 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  autoPoll
                    ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <RefreshCw className={`w-3 h-3 ${autoPoll ? 'animate-spin' : ''}`} />
                <span>{autoPoll ? '2s' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={exitFullscreen}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-rose-600 border border-slate-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Quitter plein écran</span>
              </button>
            </div>
          </header>

          {/* BANDEAU RÉGLAGES RAPIDES (pliable 1 clic pour ne jamais sacrifier l'espace) */}
          {showFsQuickSettings && cfgDraft && (
            <div className="px-3 py-2 bg-slate-900/95 border-b border-indigo-500/40 flex flex-wrap items-end gap-2.5 text-[11px] shrink-0">
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Enchères actives</label>
                <button
                  type="button"
                  onClick={() => void handleSaveSettings({ liveAuctionEnabled: !cfgDraft.liveAuctionEnabled })}
                  className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                    cfgDraft.liveAuctionEnabled ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                  }`}
                >
                  {cfgDraft.liveAuctionEnabled ? 'OUI — Actif' : 'NON — Off'}
                </button>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Type</label>
                <select
                  value={cfgDraft.auctionType}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, auctionType: e.target.value as any })}
                  className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white"
                >
                  <option value="classic">Classique</option>
                  <option value="flash_1eur">Flash 1€</option>
                  <option value="sudden_death">Mort subite</option>
                  <option value="fixed_live">Prix fixe</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Durée lot (s)</label>
                <input
                  type="number"
                  min={5}
                  value={cfgDraft.defaultAuctionDurationSec}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCfgDraft({ ...cfgDraft, defaultAuctionDurationSec: v });
                    setLotDuration(v);
                  }}
                  className="w-20 px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-amber-300 mb-0.5">Chrono paiement (s)</label>
                <input
                  type="number"
                  min={15}
                  value={cfgDraft.paymentTimeoutSec}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCfgDraft({ ...cfgDraft, paymentTimeoutSec: v });
                    setLotPayTimeout(v);
                  }}
                  className="w-24 px-2 py-1 rounded bg-amber-950/60 border border-amber-500/60 text-amber-200 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Palier (€)</label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={cfgDraft.defaultBidStepEur}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCfgDraft({ ...cfgDraft, defaultBidStepEur: v });
                    setLotBidStep(v);
                  }}
                  className="w-20 px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white font-mono"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 py-1 cursor-pointer text-emerald-300 font-semibold">
                <input
                  type="checkbox"
                  checked={!cfgDraft.reserveStockOnWin}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, reserveStockOnWin: !e.target.checked })}
                />
                <span>Stock NON réservé avant paiement</span>
              </label>
              <label className="inline-flex items-center gap-1.5 py-1 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={cfgDraft.autoExpireUnpaid}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, autoExpireUnpaid: e.target.checked })}
                />
                <span>Expiration auto</span>
              </label>
              <button
                type="button"
                disabled={savingCfg || !canWrite}
                onClick={() => void handleSaveSettings()}
                className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer ml-auto"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingCfg ? 'Sauvegarde…' : 'Enregistrer'}</span>
              </button>
            </div>
          )}

          {/* GRILLE 3 COLONNES PLEIN ÉCRAN (Gauche: Live TikTok | Milieu: Scanner + Radio | Droite: Enchère & Statuts) */}
          <div className="lg:flex-1 lg:min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 p-2.5 pb-6 lg:pb-2.5 overflow-visible lg:overflow-hidden">
            {/* =============================================================== */}
            {/* COLONNE MILIEU (4 cols) : SCANNER PRODUIT + RADIO LIVE          */}
            {/* =============================================================== */}
            <section className="lg:col-span-4 lg:order-2 flex flex-col gap-2.5 lg:min-h-0">
              {/* Scanner & Produit scanné */}
              <div className="lg:flex-1 lg:min-h-0 bg-slate-900 border border-indigo-500/40 rounded-xl flex flex-col lg:overflow-hidden">
                <div className="px-3 py-2 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Barcode className="w-4 h-4 text-indigo-400" />
                    <span>Scanner Produit &amp; Lancement Lot</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenCamera}
                    className="px-2 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Camera className="w-3 h-3" />
                    <span>{cameraOpen ? 'Fermer' : 'Caméra'}</span>
                  </button>
                </div>

                <div className="p-2.5 space-y-2 lg:flex-1 lg:min-h-0 flex flex-col lg:overflow-y-auto">
                  {cameraOpen && (
                    <div className="rounded-lg overflow-hidden bg-black border border-slate-700 h-32 shrink-0">
                      <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                    </div>
                  )}

                  {/* Champ scan + choix rapide */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleScanCode();
                    }}
                    className="flex gap-1.5 shrink-0"
                  >
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-indigo-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={scanInputRef}
                        type="text"
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        placeholder="Bippez EAN-13, SKU ou nom parfum…"
                        className="w-full pl-8 pr-2.5 py-2 rounded-lg bg-slate-950 border border-indigo-500/50 focus:border-indigo-400 text-xs font-mono text-white placeholder-slate-500 outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={scanning || !scanInput.trim()}
                      className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      {scanning ? '…' : 'Scan'}
                    </button>
                  </form>

                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) void handleScanCode(e.target.value);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] text-slate-200 shrink-0"
                  >
                    <option value="">— Sélection rapide catalogue ({data.products.length} produits) —</option>
                    {data.products.slice(0, 80).map((p) => (
                      <option key={p.id} value={p.ean13 || p.sku}>
                        {p.name} ({p.ean13 || p.sku}) · Stock {p.internalStock + Math.max(0, p.virtualStock - p.bufferStock)}
                      </option>
                    ))}
                  </select>

                  {scanned ? (
                    <div className="space-y-2 flex-1 min-h-0 flex flex-col">
                      {/* Identité produit scanné */}
                      <div className="flex gap-2.5 bg-slate-950/60 border border-slate-800 rounded-lg p-2 shrink-0">
                        <div className="w-16 h-16 rounded-md bg-slate-800 border border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                          {scanned.coverImageUrl ? (
                            <img src={scanned.coverImageUrl} alt={scanned.name} className="w-full h-full object-cover" />
                          ) : (
                            <ShoppingBag className="w-6 h-6 text-slate-600" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white leading-snug line-clamp-2">
                            {scanned.name}
                            {scanned.variantLabel && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-600/40 border border-indigo-400/40 text-indigo-200 text-[10px] font-semibold">
                                {scanned.variantLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                            SKU {scanned.sku} {scanned.ean13 ? `· EAN ${scanned.ean13}` : ''}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                            {[scanned.brandName, scanned.supplierName, scanned.conditionName].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </div>

                      {/* Chiffres clés stocks & prix */}
                      <div className="grid grid-cols-4 gap-1.5 text-center shrink-0">
                        <div className="bg-slate-950 border border-emerald-500/40 rounded-lg py-1.5 px-1">
                          <div className="text-[9px] text-slate-400">Dispo réel</div>
                          <div className={`text-base font-black font-mono tabular-nums ${scanned.totalAvailableStock > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {scanned.totalAvailableStock}
                          </div>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-lg py-1.5 px-1">
                          <div className="text-[9px] text-slate-400">Int / Fourn</div>
                          <div className="text-xs font-bold font-mono tabular-nums text-slate-200 mt-0.5">
                            {scanned.internalStock}/{scanned.virtualStock}
                          </div>
                        </div>
                        <div className="bg-slate-950 border border-indigo-500/40 rounded-lg py-1.5 px-1">
                          <div className="text-[9px] text-indigo-300">PVC TTC</div>
                          <div className="text-xs font-black font-mono tabular-nums text-indigo-300 mt-0.5">
                            {scanned.recommendedPriceTtc.toFixed(2)} €
                          </div>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded-lg py-1.5 px-1">
                          <div className="text-[9px] text-slate-400">Achat HT</div>
                          <div className="text-xs font-bold font-mono tabular-nums text-slate-300 mt-0.5">
                            {scanned.purchasePriceHt.toFixed(2)} €
                          </div>
                        </div>
                      </div>

                      {(scanned.unimportedPaidQty || 0) > 0 && (
                        <div className="text-[10px] bg-indigo-950/70 border border-indigo-500/40 text-indigo-200 px-2 py-1 rounded shrink-0">
                          Anti-survente : <strong>{scanned.unimportedPaidQty}</strong> payé(s) non importé(s) déduit(s) (brut {scanned.rawAvailableStock ?? scanned.totalAvailableStock}).
                        </div>
                      )}

                      {(() => {
                        const totalInc = scanned.incomingRestock?.totalIncomingQty ?? 0;
                        const combos =
                          scanned.incomingRestock?.byCombination && scanned.incomingRestock.byCombination.length > 0
                            ? scanned.incomingRestock.byCombination
                            : [];
                        const hasScannedCombo =
                          scanned.variantId == null ||
                          combos.some((c) => c.variantId === scanned.variantId);
                        return (
                          <div
                            className={`text-[10px] px-2 py-1.5 rounded border shrink-0 ${
                              totalInc > 0
                                ? 'bg-sky-950/80 border-sky-500/50 text-sky-100'
                                : 'bg-slate-950 border-slate-800 text-slate-400'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span>
                                📦{' '}
                                <strong>
                                  {totalInc > 0 ? `${totalInc} en cours d’arrivage` : '00 en cours d’arrivage'}
                                </strong>
                              </span>
                              {combos.length > 1 && (
                                <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200">
                                  {combos.length} combinaisons
                                </span>
                              )}
                            </div>

                            {totalInc > 0 && combos.length > 0 && (
                              <div className="mt-1 space-y-1">
                                {!hasScannedCombo && (
                                  <div className="flex items-center justify-between gap-1.5 px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-slate-300">
                                    <span className="font-semibold truncate">
                                      {scanned.variantLabel || 'Déclinaison scannée'}
                                    </span>
                                    <span className="font-mono font-bold shrink-0">00 en cours d’arrivage</span>
                                  </div>
                                )}
                                {combos.map((c, idx) => {
                                  const firstOrd = c.orders[0];
                                  const isCurrent = scanned.variantId != null && c.variantId === scanned.variantId;
                                  return (
                                    <div
                                      key={`${c.variantId ?? 'base'}_${idx}`}
                                      className={`flex items-center justify-between gap-2 px-1.5 py-0.5 rounded border ${
                                        isCurrent
                                          ? 'bg-sky-800/70 border-sky-400 text-white'
                                          : 'bg-slate-950/70 border-sky-500/30 text-sky-100'
                                      }`}
                                    >
                                      <div className="min-w-0 flex items-center gap-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 border border-indigo-400/40 text-indigo-100 font-bold truncate max-w-[140px]">
                                          {c.variantLabel || 'Standard'}
                                        </span>
                                        {firstOrd && (
                                          <span className="text-[9.5px] text-sky-200/80 truncate hidden sm:inline">
                                            {firstOrd.supplierName}
                                            {firstOrd.expectedDeliveryAt
                                              ? ` · est. ${formatDateFr(firstOrd.expectedDeliveryAt)}`
                                              : ''}
                                          </span>
                                        )}
                                      </div>
                                      <span className="font-mono font-black text-sky-200 whitespace-nowrap shrink-0">
                                        {c.quantityIncoming} u. en cours d’arrivage
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Liens marché compacts */}
                      <div className="flex flex-wrap gap-1 shrink-0">
                        {scanned.marketLinks.slice(0, 6).map((lnk, idx) => (
                          <a
                            key={idx}
                            href={lnk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 border ${
                              lnk.isCustom
                                ? 'bg-indigo-600 text-white border-indigo-500'
                                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                            }`}
                          >
                            <span>{lnk.label.replace(/\s*\([^)]*\)/, '')}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ))}
                      </div>

                      {/* Résumé produit compact */}
                      {scanned.shortDescription && (
                        <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2 text-[11px] text-slate-300 max-h-20 overflow-y-auto shrink-0">
                          <SafeRichHtmlDisplay html={scanned.shortDescription} className="text-[11px] text-slate-300" />
                        </div>
                      )}

                      {/* Lancement rapide enchère */}
                      <div className="mt-auto bg-slate-950 border border-rose-500/40 rounded-lg p-2 space-y-2 shrink-0">
                        <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                          <div>
                            <label className="block text-slate-400 mb-0.5">Départ €</label>
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              value={lotStartPrice}
                              onChange={(e) => setLotStartPrice(Math.max(0.5, Number(e.target.value)))}
                              className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-0.5">Palier €</label>
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              value={lotBidStep}
                              onChange={(e) => setLotBidStep(Math.max(0.5, Number(e.target.value)))}
                              className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-0.5">Durée (s)</label>
                            <input
                              type="number"
                              min={5}
                              value={lotDuration}
                              onChange={(e) => setLotDuration(Math.max(5, Number(e.target.value)))}
                              className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-0.5">Qté</label>
                            <input
                              type="number"
                              min={1}
                              value={lotQty}
                              onChange={(e) => setLotQty(Math.max(1, Number(e.target.value)))}
                              className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-white font-mono text-xs"
                            />
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={!canWrite || !auctionsEnabled || scanned.tiktokChannel === 'shop_only'}
                            onClick={() => void handleLaunchAuction(true)}
                            className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Gavel className="w-3.5 h-3.5" />
                            <span>Lancer EN DIRECT</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite || !auctionsEnabled || scanned.tiktokChannel === 'shop_only'}
                            onClick={() => void handleLaunchAuction(false)}
                            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>File</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-4 border border-dashed border-slate-800 rounded-lg text-slate-400 space-y-1.5">
                      <Barcode className="w-7 h-7 text-indigo-400/70" />
                      <div className="text-xs font-semibold text-slate-300">Prêt pour le scan code-barres</div>
                      <div className="text-[11px] max-w-xs">
                        Bippez un parfum avec la douchette USB ou sélectionnez un produit ci-dessus pour voir stock, prix marché et lancer le lot.
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Console Radio Améliorée (117+ stations) */}
              <div className="shrink-0">
                <TikTokRadioConsole
                  playing={radioPlaying}
                  muted={radioMuted}
                  volume={radioVolume}
                  ducked={radioDucked}
                  stationId={radioStationId}
                  customUrl={radioCustomUrl}
                  error={radioError}
                  favorites={radioFavorites}
                  compact
                  onTogglePlay={() => void handleToggleRadio()}
                  onToggleMute={() => setRadioMuted((m) => !m)}
                  onChangeVolume={(v) => {
                    setRadioMuted(false);
                    setRadioVolume(v);
                  }}
                  onToggleDuck={() => setRadioDucked((d) => !d)}
                  onSelectStation={(id, autoPlay) => void handleSelectRadioStation(id, autoPlay)}
                  onChangeCustomUrl={setRadioCustomUrl}
                  onToggleFavorite={handleToggleRadioFavorite}
                />
              </div>
            </section>

            {/* =============================================================== */}
            {/* COLONNE DROITE (4 cols) : LOT EN DIRECT + ENCHÈRES DU LIVE      */}
            {/* =============================================================== */}
            <section className="lg:col-span-4 lg:order-3 flex flex-col gap-2.5 lg:min-h-0">
              {/* Lot EN DIRECT / File */}
              {liveLot ? (
                <div className="bg-slate-900 border-2 border-rose-500 rounded-xl p-3 space-y-2 shrink-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {liveLot.productImageUrl && (
                        <img src={liveLot.productImageUrl} alt="" className="w-11 h-11 rounded-lg object-cover border border-slate-700 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[10px]">
                          <span className="font-black text-rose-400 tracking-wide">EN DIRECT</span>
                          <span className="font-mono text-slate-400">{liveLot.lotNumber}</span>
                        </div>
                        <div className="text-xs font-bold text-white truncate">{liveLot.productTitle}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Départ {liveLot.startingPriceTtc.toFixed(2)} € · +{liveLot.bidStepEur.toFixed(2)} € · Qté {liveLot.quantity}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`px-2.5 py-1 rounded-lg font-mono tabular-nums text-xl font-black shrink-0 ${
                        liveCd.urgent ? 'bg-amber-400 text-slate-950' : 'bg-rose-600 text-white'
                      }`}
                    >
                      {liveCd.text}
                    </div>
                  </div>

                  {/* Auto-détection gagnant + 1-clic */}
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                    <label className="inline-flex items-center gap-1 text-amber-300 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoFillWinner}
                        onChange={(e) => setAutoFillWinner(e.target.checked)}
                      />
                      <span>Auto @gagnant</span>
                    </label>
                    {detectedWinners.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {detectedWinners.slice(0, 3).map((w) => (
                          <button
                            key={w.handle}
                            type="button"
                            onClick={() => {
                              setAdjHandle(w.handle);
                              if (w.amountEur && w.amountEur > 0) setAdjPrice(String(w.amountEur));
                            }}
                            className="px-1.5 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-emerald-200 font-mono font-bold cursor-pointer"
                            title="Cliquer pour remplir instantanément"
                          >
                            {w.handle}{w.amountEur ? ` ${w.amountEur}€` : ''}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Adjudication rapide */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      value={adjHandle}
                      onChange={(e) => setAdjHandle(e.target.value)}
                      placeholder="@pseudo_gagnant *"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 text-white text-xs font-mono font-bold outline-none"
                    />
                    <input
                      type="number"
                      step={0.5}
                      value={adjPrice}
                      onChange={(e) => setAdjPrice(e.target.value)}
                      placeholder={`Prix adjugé (${liveLot.startingPriceTtc} €)`}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 text-white text-xs font-mono font-bold outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px]">
                    <button
                      type="button"
                      onClick={() => setShowAdjDetails((v) => !v)}
                      className="text-slate-300 underline cursor-pointer"
                    >
                      {showAdjDetails ? 'Masquer détails' : '+ Coordonnées client'}
                    </button>
                    <label className="inline-flex items-center gap-1 text-emerald-300 font-semibold cursor-pointer">
                      <input type="checkbox" checked={adjAlreadyPaid} onChange={(e) => setAdjAlreadyPaid(e.target.checked)} />
                      <span>Déjà payé</span>
                    </label>
                  </div>

                  {showAdjDetails && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <input value={adjFullName} onChange={(e) => setAdjFullName(e.target.value)} placeholder="Nom complet" className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px]" />
                      <input value={adjPhone} onChange={(e) => setAdjPhone(e.target.value)} placeholder="Téléphone" className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px]" />
                      <input value={adjEmail} onChange={(e) => setAdjEmail(e.target.value)} placeholder="Email" className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px] col-span-2" />
                      <input value={adjAddress} onChange={(e) => setAdjAddress(e.target.value)} placeholder="Adresse" className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px] col-span-2" />
                      <input value={adjZip} onChange={(e) => setAdjZip(e.target.value)} placeholder="CP" className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px]" />
                      <input value={adjCity} onChange={(e) => setAdjCity(e.target.value)} placeholder="Ville" className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-[11px]" />
                    </div>
                  )}

                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleAdjudicate(liveLot)}
                      className="flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
                    >
                      {adjAlreadyPaid ? 'Adjuger & Créer commande payée' : `Adjuger (chrono ${lotPayTimeout}s)`}
                    </button>
                    <button
                      type="button"
                      onClick={() => openCancelModal(liveLot)}
                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 shrink-0">
                  <div>
                    <div className="text-xs font-bold text-slate-200">Aucune enchère en direct</div>
                    <div className="text-[11px] text-slate-400">
                      Scannez un produit à gauche ou lancez un lot de la file ({overview?.draftQueue.length || 0}).
                    </div>
                  </div>
                  {(overview?.draftQueue.length || 0) > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const first = overview!.draftQueue[0];
                        await apiFetch(`/api/tiktok/auctions/${first.id}/start`, { method: 'POST' });
                        await loadOverview(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Lancer le suivant
                    </button>
                  )}
                </div>
              )}

              {/* TOUTES LES ENCHÈRES DU LIVE EN COURS + RECHERCHE */}
              <div className="min-h-[340px] lg:min-h-0 lg:flex-1 bg-slate-900 border border-amber-500/35 rounded-xl flex flex-col overflow-hidden">
                <div className="px-3 py-2 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white min-w-0">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="truncate">
                      {overview?.activeSession
                        ? `Enchères du Live (${filteredSessionAuctions.length})`
                        : `Toutes les enchères récentes (${filteredSessionAuctions.length})`}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-amber-300 font-bold shrink-0">
                    Attente : {overview?.kpis.awaitingPaymentCount || 0}
                  </span>
                </div>

                {/* Barre de recherche rapide pour retrouver une enchère à annuler */}
                <div className="px-2.5 py-1.5 border-b border-slate-800 bg-slate-950/40 shrink-0">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={auctionSearch}
                      onChange={(e) => setAuctionSearch(e.target.value)}
                      placeholder="Rechercher @pseudo, nom, produit, SKU ou lot…"
                      className="w-full pl-7 pr-6 py-1 rounded bg-slate-900 border border-slate-700 focus:border-amber-400 text-[11px] text-white placeholder-slate-500 outline-none"
                    />
                    {auctionSearch && (
                      <button
                        type="button"
                        onClick={() => setAuctionSearch('')}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs cursor-pointer"
                        title="Effacer la recherche"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {/* Filtres statut */}
                <div className="px-2.5 py-1.5 border-b border-slate-800 flex flex-wrap gap-1 text-[10px] shrink-0">
                  {[
                    ['all', 'Toutes'],
                    ['awaiting_payment', 'Attente'],
                    ['paid', 'Payées'],
                    ['expired_unpaid', 'Expirées'],
                    ['failed_payment', 'Échouées'],
                    ['cancelled', 'Annulées'],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFinishedFilter(id)}
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
                        finishedFilter === id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Liste scrollable en interne uniquement (plus récentes en haut) */}
                <div className="max-h-[420px] lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto divide-y divide-slate-800">
                  {filteredSessionAuctions.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Aucune enchère trouvée pour ce filtre ou cette recherche.
                    </div>
                  ) : (
                    filteredSessionAuctions.map((a) => {
                      const payCd = a.status === 'awaiting_payment' ? formatCountdown(a.paymentDeadlineAt, nowMs) : null;
                      const statusText =
                        a.status === 'paid'
                          ? 'text-emerald-400'
                          : a.status === 'awaiting_payment'
                          ? 'text-amber-300'
                          : a.status === 'failed_payment'
                          ? 'text-rose-400'
                          : 'text-slate-400';
                      const sm = STATUS_META[a.status] || { label: a.status, cls: '' };
                      return (
                        <div key={a.id} className="p-2.5 space-y-1.5 hover:bg-slate-800/40">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-bold text-white truncate">{a.productTitle}</div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                {a.lotNumber} · <strong className="text-sky-300">{a.buyerTiktokHandle || 'Client'}</strong>
                                {a.orderNumber ? ` · ${a.orderNumber}` : ''}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-black font-mono tabular-nums text-white">
                                {(a.winningPriceTtc || a.startingPriceTtc).toFixed(2)} €
                              </div>
                              <div className={`text-[10px] font-bold ${statusText}`}>{sm.label}</div>
                            </div>
                          </div>

                          {payCd && (
                            <div
                              className={`flex items-center justify-between px-2 py-1 rounded text-[11px] font-mono tabular-nums font-bold ${
                                payCd.urgent
                                  ? 'bg-rose-600/30 border border-rose-500 text-rose-200'
                                  : 'bg-amber-500/15 border border-amber-500/40 text-amber-200'
                              }`}
                            >
                              <span>Chrono paiement :</span>
                              <span>{payCd.expired ? 'EXPIRÉ !' : payCd.text}</span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1 text-[10px]">
                            {a.status === 'awaiting_payment' && canWrite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleMarkPaid(a.id)}
                                  className="px-2 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer inline-flex items-center gap-0.5"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Payé &amp; Importer</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleMarkFailed(a.id)}
                                  className="px-2 py-0.5 rounded bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-500/40 font-bold cursor-pointer"
                                >
                                  Échoué
                                </button>
                              </>
                            )}
                            {['awaiting_payment', 'paid'].includes(a.status) && canWrite && (
                              <button
                                type="button"
                                onClick={() => openCancelModal(a)}
                                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold cursor-pointer inline-flex items-center gap-0.5"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Annuler</span>
                              </button>
                            )}
                            {['expired_unpaid', 'failed_payment', 'cancelled'].includes(a.status) && canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleRelist(a.id, true)}
                                className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer inline-flex items-center gap-0.5"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Remettre en vente</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>

            {/* =============================================================== */}
            {/* COLONNE GAUCHE (4 cols) : LIVE TIKTOK & MESSAGES CLIENTS        */}
            {/* =============================================================== */}
            <section className="lg:col-span-4 lg:order-1 min-h-[420px] lg:min-h-0 flex flex-col">
              <TikTokLiveStreamPanel
                tiktokHandle={cfgDraft?.tiktokLiveHandle || overview?.config.tiktokLiveHandle || ''}
                overlayUrl={cfgDraft?.tiktokChatOverlayUrl || overview?.config.tiktokChatOverlayUrl || ''}
                messages={chatMessages}
                viewerCount={chatViewerCount}
                lastWebhookAt={chatLastWebhookAt}
                canWrite={canWrite}
                darkSurface
                onSaveConnection={handleSaveLiveConnection}
                onSendModeratorMessage={handleSendModeratorMessage}
                onClearMessages={handleClearChatMessages}
                onSelectBuyerForAuction={handleSelectBuyerFromChat}
                onToast={onToast}
              />
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE COMPLÈTE D'ANNULATION D'ENCHÈRE (+ ANNULATION COMMANDE ERP)    */}
      {/* ===================================================================== */}
      {cancelModalLot && (
        <div className="fixed inset-0 z-[110] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">Annuler l’enchère {cancelModalLot.lotNumber}</h3>
                  <p className="text-[11px] text-rose-800 truncate">
                    {cancelModalLot.productTitle} · {cancelModalLot.buyerTiktokHandle || 'Sans client'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !cancelBusy && setCancelModalLot(null)}
                className="text-slate-500 hover:text-slate-800 text-lg leading-none cursor-pointer px-1"
              >
                ×
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {cancelModalLot.orderNumber && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="leading-snug">
                    La commande ERP associée <strong>{cancelModalLot.orderNumber}</strong> sera automatiquement{' '}
                    <strong>annulée</strong> avec une <strong>note privée interne</strong> indiquant le motif du client.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-800">Motif communiqué par le client *</label>
                <div className="flex flex-wrap gap-1.5">
                  {CANCEL_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCancelReason(preset)}
                      className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                        cancelReason === preset
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Précisez la raison du client…"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:border-rose-500 outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-800">Que faire du produit après annulation ?</label>
                <div className="space-y-1.5">
                  {[
                    {
                      id: 'keep_stock' as const,
                      title: 'Conserver en stock (ne pas remettre en vente)',
                      desc: 'Le lot reste annulé et le stock reste disponible dans le catalogue.',
                    },
                    {
                      id: 'relist_now' as const,
                      title: 'Remettre immédiatement aux enchères EN DIRECT',
                      desc: 'Crée un nouveau lot avec les mêmes paramètres et le lance tout de suite.',
                    },
                    {
                      id: 'relist_queue' as const,
                      title: 'Ajouter à la file d’attente des enchères',
                      desc: 'Prépare un nouveau lot en brouillon à relancer quand vous le souhaitez.',
                    },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                        cancelRelistMode === opt.id
                          ? 'bg-indigo-50 border-indigo-400'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="cancelRelistMode"
                        checked={cancelRelistMode === opt.id}
                        onChange={() => setCancelRelistMode(opt.id)}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-bold text-slate-900">{opt.title}</div>
                        <div className="text-[11px] text-slate-500">{opt.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => setCancelModalLot(null)}
                className="px-3.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Fermer
              </button>
              <button
                type="button"
                disabled={cancelBusy || !cancelReason.trim()}
                onClick={() => void handleConfirmCancel()}
                className="px-4 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {cancelBusy ? 'Annulation…' : 'Confirmer l’annulation'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODALE D'IMPORT GROUPÉ DES COMMANDES DU LIVE (FIN DE SESSION) */}
      {batchImportOpen && overview && (
        <div className="fixed inset-0 z-[115] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-indigo-50 border-b border-indigo-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Importer les commandes du Live vers l’OMS</h3>
                <p className="text-[11px] text-indigo-800">Choisissez la session et les statuts de paiement à importer (sans doublon).</p>
              </div>
              <button
                type="button"
                onClick={() => !batchImportBusy && setBatchImportOpen(false)}
                className="text-slate-500 hover:text-slate-800 text-lg leading-none cursor-pointer px-1"
              >
                ×
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Session Live à importer</label>
                <select
                  value={batchImportSessionId}
                  onChange={(e) => setBatchImportSessionId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="all">Toutes les sessions (lots non importés : {overview.unimportedTotalCount || 0})</option>
                  {overview.sessions.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.title} ({new Date(s.startedAt).toLocaleDateString('fr-FR')}) — {overview.unimportedBySession?.[String(s.id)] || 0} non importé(s)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-slate-800">Statuts de paiement à inclure :</div>
                <div className="space-y-1.5">
                  {[
                    { id: 'paid', label: 'Payées (recommandé — déduit le stock réel)' },
                    { id: 'awaiting_payment', label: 'En attente de paiement' },
                    { id: 'failed_payment', label: 'Paiement échoué' },
                    { id: 'expired_unpaid', label: 'Expirées non payées' },
                    { id: 'cancelled', label: 'Annulées' },
                  ].map((st) => {
                    const checked = batchImportStatuses.includes(st.id);
                    const count = overview.unimportedCountByStatus?.[st.id] || 0;
                    return (
                      <label
                        key={st.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer ${
                          checked ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold' : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setBatchImportStatuses((prev) =>
                                e.target.checked ? Array.from(new Set([...prev, st.id])) : prev.filter((x) => x !== st.id)
                              );
                            }}
                          />
                          <span>{st.label}</span>
                        </span>
                        <span className="font-mono text-[11px] font-bold">{count}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={batchImportBusy}
                onClick={() => setBatchImportOpen(false)}
                className="px-3.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={batchImportBusy || batchImportStatuses.length === 0}
                onClick={() => void handleExecuteBatchImport()}
                className="px-4 py-1.5 rounded-md bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                {batchImportBusy ? 'Import en cours…' : 'Lancer l’import'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
