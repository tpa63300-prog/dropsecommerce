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
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ErpModule } from '../types/erp.ts';
import { SafeRichHtmlDisplay } from './RichHtmlEditor.tsx';
import { MarketplaceGoogleHubPanel } from './MarketplaceGoogleHubPanel.tsx';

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
  webhookSecret: string;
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
  totalAvailableStock: number;
  unpaidActiveAuctionCount: number;
  paidAuctionsCount: number;
  isActive: boolean;
  tiktokChannel: 'both' | 'shop_only' | 'live_auction_only' | 'disabled';
  suggestedStartPrice: number;
  suggestedBidStep: number;
  marketLinks: Array<{ label: string; url: string; isCustom: boolean }>;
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
  auctions: TikTokAuctionRow[];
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
}

type SubTab = 'live_cockpit' | 'shop_channels' | 'settings_api' | 'history_stats';

const RADIO_STATIONS = [
  { id: 'fip', label: 'FIP (Éclectique & Chic)', url: 'https://icecast.radiofrance.fr/fip-midfi.mp3' },
  { id: 'fip_groove', label: 'FIP Groove (Soul / Funk)', url: 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3' },
  { id: 'fip_electro', label: 'FIP Electro (Dynamique)', url: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3' },
  { id: 'nova', label: 'Radio Nova (Tendance FR)', url: 'https://novazz.ice.infomaniak.ch/novazz-128.mp3' },
  { id: 'somafm_groove', label: 'SomaFM Groove Salad (Lounge)', url: 'https://ice2.somafm.com/groovesalad-128-mp3' },
  { id: 'somafm_lush', label: 'SomaFM Lush (Chill Vocal)', url: 'https://ice2.somafm.com/lush-128-mp3' },
  { id: 'custom', label: 'URL Flux personnalisé (MP3/AAC)', url: '' },
];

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
}) => {
  const [subTab, setSubTab] = useState<SubTab>('live_cockpit');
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

  // Filtre des 15 dernières enchères
  const [finishedFilter, setFinishedFilter] = useState<string>('all');
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [cancelReason, setCancelReason] = useState('Demande client en live');

  // Lecteur Radio Live
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [radioPlaying, setRadioPlaying] = useState(false);
  const [radioMuted, setRadioMuted] = useState(false);
  const [radioVolume, setRadioVolume] = useState(35);
  const [radioDucked, setRadioDucked] = useState(false);
  const [radioStationId, setRadioStationId] = useState('fip');
  const [radioCustomUrl, setRadioCustomUrl] = useState('');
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
      }
    } catch (e: any) {
      if (!silent) onToast(e?.message || 'Erreur chargement cockpit TikTok Live', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  // Horloge 1s pour les chronos live & délai de paiement
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Synchronisation automatique périodique (5s)
  useEffect(() => {
    if (!autoPoll || subTab !== 'live_cockpit') return;
    const t = window.setInterval(() => {
      void loadOverview(true);
    }, 5000);
    return () => window.clearInterval(t);
  }, [autoPoll, subTab, loadOverview]);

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
      onToast(`Paiement confirmé ! Commande ${res.order?.reference || res.auction?.orderNumber || ''} créée et stock déduit.`);
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur validation paiement.', 'error');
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

  const handleConfirmCancel = async (lotId: number) => {
    try {
      await apiFetch(`/api/tiktok/auctions/${lotId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() || 'Annulation demandée en live par le client' }),
      });
      setCancellingId(null);
      onToast('Enchère annulée — stock libre disponible pour remise en vente.');
      await Promise.all([loadOverview(true), onRefresh()]);
    } catch (e: any) {
      onToast(e?.message || 'Erreur annulation.', 'error');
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

  const handleSessionToggle = async () => {
    try {
      if (overview?.activeSession) {
        await apiFetch('/api/tiktok/sessions', {
          method: 'POST',
          body: JSON.stringify({ action: 'end', sessionId: overview.activeSession.id }),
        });
        onToast('Session Live clôturée.');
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
      await loadOverview(true);
    } catch (e: any) {
      onToast(e?.message || 'Erreur session Live.', 'error');
    }
  };

  const filteredFinished = useMemo(() => {
    const list = overview?.last15Finished || [];
    if (finishedFilter === 'all') return list;
    return list.filter((a) => a.status === finishedFilter);
  }, [overview?.last15Finished, finishedFilter]);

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
            onClick={() => setAutoPoll((p) => !p)}
            className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
              autoPoll ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300' : 'bg-slate-800 border-slate-600 text-slate-400'
            }`}
          >
            <RefreshCw className={`w-3 h-3 ${autoPoll ? 'animate-spin' : ''}`} />
            <span>{autoPoll ? 'Synchro 5s' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold cursor-pointer"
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
                {cfgDraft?.reserveStockOnWin ? '⚠️ Stock réservé dès adjudication' : '✓ Stock NON réservé tant que non payé'}
              </span>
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

                    {scanned.unpaidActiveAuctionCount > 0 && (
                      <div className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1.5 rounded font-medium">
                        ℹ️ {scanned.unpaidActiveAuctionCount} autre(s) enchère(s) active(s) ou en attente de paiement sur ce produit (non réservée(s) en stock tant que non payées).
                      </div>
                    )}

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

                  {/* Formulaire d'adjudication rapide */}
                  <div className="bg-black/25 rounded-lg p-2.5 space-y-2 text-xs">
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
                        onClick={() => setCancellingId(liveLot.id)}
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

                          {cancellingId === a.id && (
                            <div className="flex items-center gap-1.5 bg-slate-100 p-1.5 rounded">
                              <input
                                value={cancelReason}
                                onChange={(e) => setCancelReason(e.target.value)}
                                placeholder="Motif annulation client…"
                                className="flex-1 px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
                              />
                              <button type="button" onClick={() => void handleConfirmCancel(a.id)} className="px-2 py-1 bg-red-600 text-white rounded text-[10px] font-bold cursor-pointer">Confirmer</button>
                              <button type="button" onClick={() => setCancellingId(null)} className="px-1.5 py-1 bg-white border border-slate-300 rounded text-[10px] cursor-pointer">Non</button>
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
                            {['awaiting_payment', 'paid'].includes(a.status) && canWrite && cancellingId !== a.id && (
                              <button type="button" onClick={() => setCancellingId(a.id)} className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded font-semibold cursor-pointer inline-flex items-center gap-0.5">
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

              {/* LECTEUR RADIO / MUSIQUE LIVE */}
              <div className="bg-slate-900 text-white rounded-xl p-3.5 space-y-2.5 border border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className={`p-1.5 rounded-lg ${radioPlaying ? 'bg-rose-600 animate-pulse' : 'bg-slate-800'}`}>
                      <Radio className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <Music2 className="w-3.5 h-3.5 text-rose-400" />
                        Radio / Musique d’ambiance Live
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {radioPlaying ? 'Diffusion en cours pendant le live' : 'En pause — choisissez une station ci-dessous'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleRadio}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                      radioPlaying ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-emerald-500 hover:bg-emerald-600 text-slate-950'
                    }`}
                  >
                    {radioPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {radioPlaying ? 'Pause' : 'Lecture'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                  <select
                    value={radioStationId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setRadioStationId(nextId);
                      setRadioError('');
                      const st = RADIO_STATIONS.find((s) => s.id === nextId);
                      if (radioPlaying && st && st.url && audioRef.current) {
                        audioRef.current.src = st.url;
                        void audioRef.current.play().catch(() => setRadioError('Erreur flux station.'));
                      }
                    }}
                    className="sm:col-span-7 px-2 py-1.5 rounded bg-slate-800 border border-slate-700 text-white text-xs"
                  >
                    {RADIO_STATIONS.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setRadioDucked((d) => !d)}
                    className={`sm:col-span-5 px-2 py-1.5 rounded text-[11px] font-bold border cursor-pointer ${
                      radioDucked
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {radioDucked ? 'Voix ON (Volume -65%)' : 'Baisser pour parler'}
                  </button>
                </div>

                {radioStationId === 'custom' && (
                  <input
                    value={radioCustomUrl}
                    onChange={(e) => setRadioCustomUrl(e.target.value)}
                    placeholder="https://mon-flux-radio.fr/stream.mp3"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-800 border border-slate-700 text-white text-xs font-mono"
                  />
                )}

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRadioMuted((m) => !m)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    {radioMuted || radioVolume === 0 ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={radioMuted ? 0 : radioVolume}
                    onChange={(e) => {
                      setRadioMuted(false);
                      setRadioVolume(Number(e.target.value));
                    }}
                    className="flex-1 accent-rose-500"
                  />
                  <span className="font-mono text-[11px] w-10 text-right">{radioMuted ? '0%' : `${radioVolume}%`}</span>
                </div>
                {radioError && <div className="text-[11px] text-amber-300">{radioError}</div>}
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

          {/* Webhook temps réel */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <h4 className="font-bold text-slate-900">Webhook temps réel TikTok Shop &amp; Live Events</h4>
            <p className="text-slate-600">
              Configurez cette URL dans votre TikTok Partner Center pour synchroniser automatiquement les événements <code className="font-mono">order_paid</code>, <code className="font-mono">payment_failed</code> et <code className="font-mono">order_cancelled</code>.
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

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900">Historique complet des lots &amp; commandes TikTok ({overview.auctions.length})</h4>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter CSV
              </button>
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
    </div>
  );
};
