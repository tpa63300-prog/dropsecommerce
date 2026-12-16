import React, { useEffect, useState, useRef, useMemo } from 'react';
import { BootstrapData, AiVideoProject, VideoSceneItem } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { VOICE_CATALOG_40, findVoicePersona, type VoicePersona } from '../lib/voiceCatalog.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { ProductSearchSelect } from './ProductSearchSelect.tsx';
import {
  Film,
  Sparkles,
  Play,
  Square,
  Download,
  Save,
  CheckCircle2,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Volume2,
  Upload,
  FileEdit,
  X,
  Image as ImageIcon,
  Mic,
  Music,
  Sliders,
  Layers,
  Subtitles,
  Search,
  Loader2,
  Package,
} from 'lucide-react';

interface Props {
  data: BootstrapData;
  initialProjectId?: number | null;
  onClearInitialProject?: () => void;
  initialProductId?: number | null;
  onClearInitialProduct?: () => void;
  lockProduct?: boolean;
  onSavedOrFinalized?: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

type ColorFilterId = 'none' | 'cinema' | 'bright' | 'contrast' | 'warm' | 'cool' | 'bw_luxury';
type SubtitleStyleId = 'classic' | 'karaoke_yellow' | 'box_modern' | 'minimal_shadow';
type WatermarkPos = 'top_left' | 'top_right' | 'bottom_left' | 'bottom_right';

const COLOR_FILTERS: { id: ColorFilterId; label: string; cssFilter: string }[] = [
  { id: 'none', label: 'Naturel', cssFilter: 'none' },
  { id: 'cinema', label: 'Cinéma', cssFilter: 'contrast(1.12) saturate(1.18) brightness(0.96)' },
  { id: 'bright', label: 'Lumineux', cssFilter: 'brightness(1.12) saturate(1.1)' },
  { id: 'contrast', label: 'Punchy Ads', cssFilter: 'contrast(1.22) saturate(1.28)' },
  { id: 'warm', label: 'Chaleureux', cssFilter: 'sepia(0.18) saturate(1.2) brightness(1.03)' },
  { id: 'cool', label: 'Tech Froid', cssFilter: 'hue-rotate(12deg) contrast(1.08) saturate(1.12)' },
  { id: 'bw_luxury', label: 'Luxe N&B', cssFilter: 'grayscale(1) contrast(1.2)' },
];

const MUSIC_MOODS: { id: string; label: string }[] = [
  { id: 'upbeat_tech', label: 'Électro Tech Dynamique' },
  { id: 'pop_viral', label: 'Pop Virale TikTok / Reels' },
  { id: 'luxury_piano', label: 'Piano Luxe & Élégant' },
  { id: 'corporate_clean', label: 'Corporate Pro & Clair' },
  { id: 'cinematic_epic', label: 'Cinématique Épique' },
  { id: 'none', label: 'Sans musique de fond' },
];

function makeDefaultScenes(imgUrl = ''): VideoSceneItem[] {
  return [
    {
      id: `sc_${Date.now()}_1`,
      title: 'Accroche visuelle',
      durationSec: 3,
      mediaType: imgUrl ? 'image' : 'color',
      mediaUrl: imgUrl,
      caption: 'Découvrez la nouveauté incontournable',
      voiceText: 'Stop ! Découvrez notre offre phare du moment.',
      badgeText: 'NOUVEAU',
      transition: 'zoom',
      bgColor: '#0F172A',
    },
    {
      id: `sc_${Date.now()}_2`,
      title: 'Démonstration bénéfices',
      durationSec: 4,
      mediaType: imgUrl ? 'image' : 'color',
      mediaUrl: imgUrl,
      caption: 'Qualité pro & livraison rapide en France',
      voiceText: 'Conçu pour durer, expédié rapidement depuis nos entrepôts européens.',
      badgeText: 'LIVRAISON 48H',
      transition: 'slide',
      bgColor: '#1E293B',
    },
    {
      id: `sc_${Date.now()}_3`,
      title: 'Appel à l’action final',
      durationSec: 4,
      mediaType: imgUrl ? 'image' : 'color',
      mediaUrl: imgUrl,
      caption: 'Commandez aujourd’hui sur notre boutique',
      voiceText: 'Cliquez sur le lien pour profiter de ce tarif exclusif dès maintenant !',
      badgeText: 'OFFRE LIMITÉE',
      transition: 'fade',
      bgColor: '#1D4ED8',
    },
  ];
}

export const AiVideoStudioView: React.FC<Props> = ({
  data,
  initialProjectId,
  onClearInitialProject,
  initialProductId,
  onClearInitialProduct,
  lockProduct = false,
  onSavedOrFinalized,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const allProjects = data.aiVideoProjects || [];

  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState('Nouvelle publicité vidéo produit');
  const [productId, setProductId] = useState<number | null>(null);
  const [productSku, setProductSku] = useState('');
  const [platform, setPlatform] = useState<AiVideoProject['platform']>('tiktok');
  const [aspectRatio, setAspectRatio] = useState<AiVideoProject['aspectRatio']>('9:16');
  const [hookText, setHookText] = useState('Ne passez pas à côté de cette pépite !');
  const [voiceoverScript, setVoiceoverScript] = useState(
    'Stop ! Découvrez notre produit vedette, expédié rapidement avec garantie et service client en France. Commandez dès aujourd’hui !'
  );
  const [voiceStyle, setVoiceStyle] = useState<string>(VOICE_CATALOG_40[0].id);
  const [ctaText, setCtaText] = useState('Commandez maintenant sur notre boutique !');
  const [showPrice, setShowPrice] = useState(true);
  const [priceLabel, setPriceLabel] = useState('');
  const [showLogo, setShowLogo] = useState(true);
  const [logoUrl, setLogoUrl] = useState(data.company?.logoUrl || '');
  const [brandColor, setBrandColor] = useState('#2563EB');
  const [musicMood, setMusicMood] = useState('upbeat_tech');
  const [hashtags, setHashtags] = useState('#bonplan #ecommerce #france #nouveaute');
  const [customBrief, setCustomBrief] = useState('');
  const [renderedVideoUrl, setRenderedVideoUrl] = useState('');
  const [scenes, setScenes] = useState<VideoSceneItem[]>(() => makeDefaultScenes());

  // Pro studio controls (color grading, subtitles, audio mixer, watermark, 40-voice filter)
  const [colorFilter, setColorFilter] = useState<ColorFilterId>('cinema');
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyleId>('karaoke_yellow');
  const [watermarkPos, setWatermarkPos] = useState<WatermarkPos>('top_left');
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(85);
  const [voiceVolume, setVoiceVolume] = useState<number>(100);
  const [musicVolume, setMusicVolume] = useState<number>(35);
  const [voiceGenderFilter, setVoiceGenderFilter] = useState<'all' | 'homme' | 'femme'>('all');
  const [voiceSearch, setVoiceSearch] = useState('');
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [testingVoiceId, setTestingVoiceId] = useState<string | null>(null);

  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSceneIdx, setCurrentSceneIdx] = useState(0);
  const [finalizeModalOpen, setFinalizeModalOpen] = useState(false);
  const [finalizeProdId, setFinalizeProdId] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedImgsRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const activeVoice: VoicePersona = useMemo(() => findVoicePersona(voiceStyle), [voiceStyle]);

  const filteredVoices = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    return VOICE_CATALOG_40.filter((v) => {
      if (voiceGenderFilter !== 'all' && v.gender !== voiceGenderFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.style.toLowerCase().includes(q) ||
        v.tagline.toLowerCase().includes(q) ||
        v.bestFor.toLowerCase().includes(q) ||
        v.accent.toLowerCase().includes(q)
      );
    });
  }, [voiceGenderFilter, voiceSearch]);

  const selectedProduct = useMemo(
    () => data.products.find((p) => p.id === productId) || null,
    [data.products, productId]
  );

  const loadProjectIntoEditor = (proj: AiVideoProject) => {
    setEditingId(proj.id);
    setTitle(proj.title);
    setProductId(proj.productId);
    setProductSku(proj.productSku || '');
    setPlatform(proj.platform);
    setAspectRatio(proj.aspectRatio);
    setHookText(proj.hookText || '');
    setVoiceoverScript(proj.voiceoverScript || '');
    setVoiceStyle(findVoicePersona(proj.voiceStyle).id);
    setCtaText(proj.ctaText || '');
    setShowPrice(proj.showPrice);
    setPriceLabel(proj.priceLabel || '');
    setShowLogo(proj.showLogo);
    setLogoUrl(proj.logoUrl || data.company?.logoUrl || '');
    setBrandColor(proj.brandColor || '#2563EB');
    setMusicMood(proj.musicMood || 'upbeat_tech');
    setHashtags(proj.hashtags || '');
    setRenderedVideoUrl(proj.renderedVideoUrl || '');
    setScenes(proj.scenes && proj.scenes.length > 0 ? proj.scenes : makeDefaultScenes());
  };

  useEffect(() => {
    if (!initialProjectId) return;
    const found = allProjects.find((p) => p.id === initialProjectId);
    if (found) loadProjectIntoEditor(found);
    onClearInitialProject?.();
  }, [initialProjectId, allProjects, onClearInitialProject]);

  useEffect(() => {
    if (!initialProductId || initialProjectId) return;
    const prod = data.products.find((p) => p.id === initialProductId);
    if (prod) {
      setEditingId(null);
      setProductId(prod.id);
      setProductSku(prod.sku);
      setPriceLabel(`${prod.salePriceTtc.toFixed(2)} € TTC`);
      setTitle(`Vidéo produit — ${prod.name.slice(0, 60)}`);
      setRenderedVideoUrl('');
      const imgs = (prod.images || []).map((i) => i.url);
      setScenes(makeDefaultScenes(imgs[0] || '').map((sc, idx) => ({
        ...sc,
        mediaType: imgs.length > 0 ? 'image' : sc.mediaType,
        mediaUrl: imgs.length > 0 ? imgs[idx % imgs.length] : sc.mediaUrl,
      })));
    }
    onClearInitialProduct?.();
  }, [initialProductId, initialProjectId, data.products, onClearInitialProduct]);

  const handleSelectProduct = (pidStr: string) => {
    const pid = pidStr ? Number(pidStr) : null;
    setProductId(pid);
    const prod = data.products.find((p) => p.id === pid);
    if (prod) {
      setProductSku(prod.sku);
      setPriceLabel(`${prod.salePriceTtc.toFixed(2)} € TTC`);
      if (!editingId) setTitle(`Pub Vidéo — ${prod.name.slice(0, 60)}`);
      const imgs = (prod.images || []).map((i) => i.url);
      if (imgs.length > 0) {
        setScenes((prev) =>
          prev.map((sc, idx) => ({
            ...sc,
            mediaType: 'image',
            mediaUrl: sc.mediaUrl || imgs[idx % imgs.length],
          }))
        );
      }
    } else {
      setProductSku('');
    }
  };

  const resetNewProject = () => {
    setEditingId(null);
    setTitle('Nouvelle publicité vidéo produit');
    if (!lockProduct) {
      setProductId(null);
      setProductSku('');
    }
    setHookText('Ne passez pas à côté de cette pépite !');
    setVoiceoverScript('');
    setPriceLabel('');
    setRenderedVideoUrl('');
    setScenes(makeDefaultScenes());
  };

  const stopAudioPlayback = () => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
  };

  const playVoiceSample = async (persona: VoicePersona, textToSpeak?: string) => {
    stopAudioPlayback();
    const sampleText =
      (textToSpeak || '').trim() ||
      `Bonjour, je suis ${persona.name}. Découvrez notre sélection exclusive, livrée rapidement chez vous avec garantie incluse.`;
    setTestingVoiceId(persona.id);
    try {
      const res = await apiFetch<{
        ok: boolean;
        mode: 'gemini_tts' | 'browser_fallback';
        audioDataUrl: string | null;
        voice: VoicePersona;
      }>('/api/video-studio/tts-preview', {
        method: 'POST',
        body: JSON.stringify({ voiceId: persona.id, text: sampleText.slice(0, 580) }),
      });

      if (res.mode === 'gemini_tts' && res.audioDataUrl) {
        const audio = new Audio(res.audioDataUrl);
        audio.volume = Math.max(0, Math.min(1, voiceVolume / 100));
        audioRef.current = audio;
        audio.onended = () => setTestingVoiceId(null);
        audio.onerror = () => setTestingVoiceId(null);
        await audio.play();
        onToast(`Voix studio IA « ${persona.name} » (${persona.style}) en lecture.`);
        return;
      }

      // Fallback Web Speech différencié selon timbre/vitesse du persona
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(sampleText);
        utter.lang = 'fr-FR';
        utter.pitch = persona.fallbackPitch;
        utter.rate = persona.fallbackRate;
        utter.volume = Math.max(0, Math.min(1, voiceVolume / 100));
        const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('fr'));
        if (voices.length > 0) {
          const wanted = voices.find((v) =>
            persona.gender === 'femme'
              ? /am[eé]lie|audrey|marie|julie|hortense|celine|denise|female|femme/i.test(v.name)
              : /thomas|paul|nicolas|henri|daniel|male|homme/i.test(v.name)
          );
          if (wanted) utter.voice = wanted;
        }
        utter.onend = () => setTestingVoiceId(null);
        utter.onerror = () => setTestingVoiceId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setTestingVoiceId(null);
      }
    } catch (e: any) {
      setTestingVoiceId(null);
      onToast(e.message || 'Impossible de lire l’extrait vocal.', 'error');
    }
  };

  const handleAiGenerate = async () => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    setAiBusy(true);
    try {
      const res = await apiFetch<{
        title: string;
        hookText: string;
        voiceoverScript: string;
        ctaText: string;
        hashtags: string;
        priceLabel: string;
        scenes: VideoSceneItem[];
      }>('/api/video-studio/ai-generate', {
        method: 'POST',
        body: JSON.stringify({
          productId,
          customBrief: `${customBrief}${customBrief ? ' | ' : ''}Voix choisie : ${activeVoice.name} (${activeVoice.style})`,
          platform,
          voiceStyle: activeVoice.id,
          sceneCount: Math.max(3, Math.min(6, scenes.length || 4)),
        }),
      });
      if (res.title) setTitle(res.title);
      if (res.hookText) setHookText(res.hookText);
      if (res.voiceoverScript) setVoiceoverScript(res.voiceoverScript);
      if (res.ctaText) setCtaText(res.ctaText);
      if (res.hashtags) setHashtags(res.hashtags);
      if (res.priceLabel) setPriceLabel(res.priceLabel);
      if (res.scenes && res.scenes.length > 0) setScenes(res.scenes);
      onToast('Script, paroles voix-off et storyboard générés par l’IA !');
    } catch (e: any) {
      onToast(e.message || 'Erreur génération IA.', 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const totalDuration = useMemo(
    () => scenes.reduce((sum, s) => sum + Math.max(1, Number(s.durationSec || 3)), 0),
    [scenes]
  );

  const buildPayload = (status: 'draft' | 'finalized') => ({
    title: (title || '').trim().slice(0, 220) || 'Vidéo IA produit',
    status,
    productId: productId && productId > 0 ? productId : null,
    productSku: (productSku || '').slice(0, 100),
    platform: platform || 'tiktok',
    aspectRatio: aspectRatio || '9:16',
    durationSec: Math.max(5, Math.min(180, Math.round(totalDuration || 12))),
    hookText: (hookText || '').slice(0, 380),
    voiceoverScript: (voiceoverScript || '').slice(0, 7500),
    voiceStyle: activeVoice.id || 'dynamique_fr',
    ctaText: (ctaText || '').slice(0, 280),
    showPrice: Boolean(showPrice),
    priceLabel: (priceLabel || '').slice(0, 100),
    showLogo: Boolean(showLogo),
    logoUrl: logoUrl || '',
    musicMood: musicMood || 'upbeat_tech',
    brandColor: brandColor || '#2563EB',
    scenes: (scenes || []).slice(0, 20).map((s, idx) => ({
      id: s.id || `sc_${idx + 1}`,
      title: (s.title || '').slice(0, 200),
      durationSec: Math.max(1, Math.min(60, Number(s.durationSec) || 4)),
      mediaType: s.mediaType === 'video' || s.mediaType === 'color' ? s.mediaType : 'image',
      mediaUrl: s.mediaUrl || '',
      caption: (s.caption || '').slice(0, 480),
      voiceText: (s.voiceText || '').slice(0, 950),
      badgeText: (s.badgeText || '').slice(0, 100),
      transition: s.transition === 'fade' || s.transition === 'slide' || s.transition === 'cut' ? s.transition : 'zoom',
      bgColor: (s.bgColor || '#0F172A').slice(0, 30),
    })),
    renderedVideoUrl: (renderedVideoUrl || '').trim(),
    thumbnailUrl: scenes.find((s) => s.mediaType === 'image' && s.mediaUrl)?.mediaUrl || '',
    hashtags: (hashtags || '').slice(0, 750),
    aiPromptNotes: (customBrief || '').slice(0, 1800),
  });

  const handleSaveDraft = async (): Promise<AiVideoProject | null> => {
    if (!canWrite) {
      onToast('Droits insuffisants.', 'error');
      return null;
    }
    setSaving(true);
    try {
      const payload = buildPayload('draft');
      let saved: AiVideoProject;
      if (editingId) {
        const res = await apiFetch<{ project: AiVideoProject }>(`/api/video-studio/projects/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        saved = res.project;
      } else {
        const res = await apiFetch<{ project: AiVideoProject }>('/api/video-studio/projects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        saved = res.project;
        setEditingId(saved.id);
      }
      onToast('Vidéo enregistrée en brouillon (modifiable à tout moment).');
      await onRefresh();
      return saved;
    } catch (e: any) {
      onToast(e.message || 'Erreur sauvegarde brouillon vidéo.', 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const finalizeForProduct = async (targetProdId: number | null) => {
    if (!canWrite) return;
    setSaving(true);
    try {
      let targetId = editingId;
      if (!targetId) {
        const created = await handleSaveDraft();
        if (!created) return;
        targetId = created.id;
      } else {
        await apiFetch(`/api/video-studio/projects/${targetId}`, {
          method: 'PUT',
          body: JSON.stringify(buildPayload('draft')),
        });
      }
      const prod = targetProdId ? data.products.find((p) => p.id === targetProdId) : null;
      await apiFetch(`/api/video-studio/projects/${targetId}/finalize`, {
        method: 'POST',
        body: JSON.stringify({
          productId: targetProdId,
          productSku: prod?.sku || (targetProdId ? productSku : ''),
          renderedVideoUrl,
        }),
      });
      setFinalizeModalOpen(false);
      onToast(
        targetProdId
          ? 'Vidéo activée et ajoutée dans « Photos & Vidéos & Modes d’emploi » du produit !'
          : 'Vidéo activée (disponible dans Catalogue → filtre « Vidéos actives non associées ») !'
      );
      await onRefresh();
      onSavedOrFinalized?.();
    } catch (e: any) {
      onToast(e.message || 'Erreur lors de la finalisation.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openFinalize = () => {
    if (lockProduct) {
      void finalizeForProduct(productId);
      return;
    }
    setFinalizeProdId(productId);
    setFinalizeModalOpen(true);
  };

  const handleConfirmFinalize = async () => {
    await finalizeForProduct(finalizeProdId);
  };

  const getCachedImage = (url: string): HTMLImageElement | null => {
    if (!url) return null;
    const existing = loadedImgsRef.current.get(url);
    if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    loadedImgsRef.current.set(url, img);
    return null;
  };

  const drawFrame = (sceneIdx: number, progress: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const sc = scenes[sceneIdx] || scenes[0];
    if (!sc) return;

    const activeFilter = COLOR_FILTERS.find((f) => f.id === colorFilter)?.cssFilter || 'none';

    ctx.fillStyle = sc.bgColor || '#0F172A';
    ctx.fillRect(0, 0, W, H);

    // Image de fond avec Ken Burns + filtre couleur
    if (sc.mediaType === 'image' && sc.mediaUrl) {
      const img = getCachedImage(sc.mediaUrl);
      if (img) {
        const zoom = sc.transition === 'zoom' ? 1 + progress * 0.1 : 1.03;
        const slideX = sc.transition === 'slide' ? (1 - Math.min(1, progress * 3)) * 28 : 0;
        const imgRatio = img.naturalWidth / img.naturalHeight;
        const canRatio = W / H;
        let dw = W;
        let dh = H;
        if (imgRatio > canRatio) {
          dh = H * zoom;
          dw = dh * imgRatio;
        } else {
          dw = W * zoom;
          dh = dw / imgRatio;
        }
        ctx.save();
        ctx.filter = activeFilter;
        if (sc.transition === 'fade' && progress < 0.25) {
          ctx.globalAlpha = progress / 0.25;
        }
        ctx.drawImage(img, (W - dw) / 2 + slideX, (H - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    // Dégradés lisibilité
    const gradTop = ctx.createLinearGradient(0, 0, 0, H * 0.28);
    gradTop.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
    gradTop.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = gradTop;
    ctx.fillRect(0, 0, W, H * 0.28);

    const gradBot = ctx.createLinearGradient(0, H * 0.56, 0, H);
    gradBot.addColorStop(0, 'rgba(2, 6, 23, 0)');
    gradBot.addColorStop(1, 'rgba(2, 6, 23, 0.88)');
    ctx.fillStyle = gradBot;
    ctx.fillRect(0, H * 0.56, W, H * 0.44);

    // Filigrane / Logo boutique positionnable + opacité
    if (showLogo) {
      const brandLabel = (data.company?.tradeName || data.company?.companyName || 'BOUTIQUE').slice(0, 22);
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, Math.min(1, watermarkOpacity / 100));
      ctx.font = 'bold 13px sans-serif';
      const lw = ctx.measureText(brandLabel).width;
      const xPos =
        watermarkPos === 'top_right' || watermarkPos === 'bottom_right' ? W - lw - 18 : 18;
      const yPos =
        watermarkPos === 'bottom_left' || watermarkPos === 'bottom_right' ? H - 18 : 28;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(brandLabel, xPos, yPos);
      ctx.restore();
    }

    // Badge promo scène
    if (sc.badgeText) {
      const txt = sc.badgeText.toUpperCase().slice(0, 20);
      ctx.font = 'bold 11px sans-serif';
      const tw = ctx.measureText(txt).width + 18;
      const bx = watermarkPos === 'top_right' ? 16 : W - tw - 16;
      ctx.fillStyle = brandColor || '#2563EB';
      ctx.fillRect(bx, 14, tw, 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(txt, bx + 9, 30);
    }

    // Accroche choc (scène 0)
    if (sceneIdx === 0 && hookText) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fillRect(16, 52, W - 32, 40);
      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(hookText.slice(0, 40), 24, 77);
    }

    // Badge prix
    if (showPrice && priceLabel) {
      ctx.font = 'bold 15px sans-serif';
      const pw = ctx.measureText(priceLabel).width + 22;
      ctx.fillStyle = '#10B981';
      ctx.fillRect(18, H - 134, pw, 30);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(priceLabel, 29, H - 114);
    }

    // Sous-titres / texte incrusté stylisés
    const captionText = sc.caption || sc.title || '';
    const captionLines = captionText.match(/.{1,28}(\s|$)/g) || [''];
    ctx.font = 'bold 16px sans-serif';
    captionLines.slice(0, 2).forEach((rawLine, li) => {
      const line = rawLine.trim();
      const yLine = H - 74 + li * 23;
      if (subtitleStyle === 'box_modern') {
        const lw = ctx.measureText(line).width + 14;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.fillRect(14, yLine - 16, lw, 22);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(line, 21, yLine);
      } else if (subtitleStyle === 'karaoke_yellow') {
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillText(line, 20, yLine + 2);
        ctx.fillStyle = li === 0 && progress > 0.25 ? '#FACC15' : '#FFFFFF';
        ctx.fillText(line, 18, yLine);
      } else if (subtitleStyle === 'minimal_shadow') {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillText(line, 19, yLine + 1.5);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(line, 18, yLine);
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(line, 18, yLine);
      }
    });

    // CTA sur dernière scène
    if (sceneIdx === scenes.length - 1 && ctaText) {
      ctx.fillStyle = brandColor || '#2563EB';
      ctx.fillRect(18, H - 36, W - 36, 26);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(ctaText.slice(0, 44), 26, H - 19);
    }

    // Barre de progression en bas
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(0, H - 4, W, 4);
    ctx.fillStyle = brandColor || '#2563EB';
    ctx.fillRect(0, H - 4, W * ((sceneIdx + progress) / Math.max(1, scenes.length)), 4);
  };

  useEffect(() => {
    scenes.forEach((s) => {
      if (s.mediaType === 'image' && s.mediaUrl) getCachedImage(s.mediaUrl);
    });
    const t = setTimeout(() => drawFrame(currentSceneIdx, 0.35), 100);
    return () => clearTimeout(t);
  }, [
    scenes,
    currentSceneIdx,
    aspectRatio,
    hookText,
    ctaText,
    showPrice,
    priceLabel,
    showLogo,
    brandColor,
    colorFilter,
    subtitleStyle,
    watermarkPos,
    watermarkOpacity,
  ]);

  const stopPreview = () => {
    setIsPlaying(false);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    stopAudioPlayback();
    setTestingVoiceId(null);
  };

  const playPreview = (withVoice = false) => {
    stopPreview();
    if (scenes.length === 0) return;
    setIsPlaying(true);

    if (withVoice && voiceoverScript.trim()) {
      void playVoiceSample(activeVoice, voiceoverScript);
    }

    const durationsMs = scenes.map((s) => Math.max(1, Number(s.durationSec || 3)) * 1000);
    const totalMs = durationsMs.reduce((a, b) => a + b, 0);
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      if (elapsed >= totalMs) {
        setIsPlaying(false);
        setCurrentSceneIdx(0);
        drawFrame(0, 0);
        return;
      }
      let acc = 0;
      let idx = 0;
      let prog = 0;
      for (let i = 0; i < durationsMs.length; i++) {
        if (elapsed < acc + durationsMs[i]) {
          idx = i;
          prog = (elapsed - acc) / durationsMs[i];
          break;
        }
        acc += durationsMs[i];
      }
      setCurrentSceneIdx(idx);
      drawFrame(idx, prog);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const exportWebmVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      onToast('Votre navigateur ne supporte pas l’export vidéo Canvas MediaRecorder.', 'error');
      return;
    }
    stopPreview();
    setExporting(true);
    try {
      const stream = canvas.captureStream(24);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });
      recorder.start();

      const durationsMs = scenes.map((s) => Math.max(1, Number(s.durationSec || 3)) * 1000);
      const totalMs = durationsMs.reduce((a, b) => a + b, 0);
      const start = performance.now();

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsed = now - start;
          if (elapsed >= totalMs) {
            resolve();
            return;
          }
          let acc = 0;
          let idx = 0;
          let prog = 0;
          for (let i = 0; i < durationsMs.length; i++) {
            if (elapsed < acc + durationsMs[i]) {
              idx = i;
              prog = (elapsed - acc) / durationsMs[i];
              break;
            }
            acc += durationsMs[i];
          }
          drawFrame(idx, prog);
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      const blob = await donePromise;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(title || 'video-ia').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onToast('Vidéo publicitaire PRO exportée au format .webm !');
    } catch (e: any) {
      onToast(e.message || 'Erreur lors du rendu vidéo.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const updateScene = (idx: number, patch: Partial<VideoSceneItem>) => {
    setScenes((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const moveScene = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= scenes.length) return;
    setScenes((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleUploadSceneFile = (idx: number, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateScene(idx, {
          mediaType: file.type.startsWith('video/') ? 'video' : 'image',
          mediaUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const canvasDims =
    aspectRatio === '9:16'
      ? { w: 270, h: 480 }
      : aspectRatio === '4:5'
        ? { w: 320, h: 400 }
        : aspectRatio === '1:1'
          ? { w: 360, h: 360 }
          : { w: 480, h: 270 };

  return (
    <div className="space-y-5">
      {/* En-tête Studio Vidéo IA PRO */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Studio Création de Vidéos IA PRO
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-bold bg-violet-100 text-violet-800 rounded">
                40 Voix IA (20 H / 20 F) · Timeline Multi-Pistes · Filtres Cinéma
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Créez vos publicités TikTok, Reels, YouTube Shorts, 4:5 et fiches produits avec 40 voix-off IA réalistes, sous-titres animés, étalonnage couleur et export direct.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Colonne gauche : Config PRO, 40 Voix IA, Timeline Multi-Pistes & Scènes */}
          <div className="xl:col-span-7 space-y-4">
            {/* Configuration générale & IA */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Titre du projet vidéo</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                {lockProduct && selectedProduct ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Produit associé</label>
                    <div className="w-full px-3 py-2 text-xs border border-violet-200 bg-violet-50/70 text-violet-950 rounded-md flex items-center gap-2 font-medium">
                      <Package className="w-4 h-4 text-violet-600 shrink-0" />
                      <span className="truncate">
                        <span className="font-mono font-bold">[{selectedProduct.sku}]</span> {selectedProduct.name}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Produit source (photos &amp; prix auto)</label>
                    <ProductSearchSelect
                      products={data.products}
                      value={productId}
                      onChange={(pid) => handleSelectProduct(pid ? String(pid) : '')}
                      freeOptionLabel="Sans produit (création libre)"
                      placeholder="Rechercher par SKU ou nom de produit..."
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Plateforme</label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="tiktok">TikTok</option>
                    <option value="reels">Instagram Reels</option>
                    <option value="shorts">YouTube Shorts</option>
                    <option value="youtube">YouTube 16:9</option>
                    <option value="storefront">Fiche Vitrine</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Format vidéo</label>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="9:16">Vertical 9:16 (TikTok/Reels)</option>
                    <option value="4:5">Portrait 4:5 (Feed Ads)</option>
                    <option value="1:1">Carré 1:1 (Social)</option>
                    <option value="16:9">Paysage 16:9 (YouTube/Site)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Étalonnage couleur</label>
                  <select
                    value={colorFilter}
                    onChange={(e) => setColorFilter(e.target.value as ColorFilterId)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    {COLOR_FILTERS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Couleur marque</label>
                  <input
                    type="color"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="w-full h-8 border border-slate-300 rounded cursor-pointer"
                  />
                </div>
              </div>

              {/* SÉLECTEUR PRO 40 VOIX IA (20 Hommes + 20 Femmes) */}
              <div className="border border-indigo-200 bg-indigo-50/50 rounded-lg p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mic className="w-4 h-4 text-indigo-700" />
                    <span className="text-xs font-bold text-indigo-950">
                      Casting Voix-Off Studio IA (40 voix : 20 Hommes & 20 Femmes)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVoicePickerOpen((v) => !v)}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-indigo-300 text-indigo-800 hover:bg-indigo-100 rounded cursor-pointer"
                  >
                    {voicePickerOpen ? 'Réduire le catalogue 40 voix' : 'Choisir parmi les 40 voix →'}
                  </button>
                </div>

                {/* Voix active sélectionnée */}
                <div className="bg-white border border-indigo-200 rounded-md p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{activeVoice.name}</span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                          activeVoice.gender === 'femme'
                            ? 'bg-pink-50 text-pink-700 border border-pink-200'
                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {activeVoice.gender === 'femme' ? 'Femme' : 'Homme'} · {activeVoice.ageRange}
                      </span>
                      <span className="text-[11px] font-medium text-indigo-700">{activeVoice.style}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {activeVoice.tagline} · Idéal pour : <strong>{activeVoice.bestFor}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => playVoiceSample(activeVoice)}
                    disabled={testingVoiceId !== null}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {testingVoiceId === activeVoice.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>Écouter un extrait</span>
                  </button>
                </div>

                {/* Grille interactive 40 voix */}
                {voicePickerOpen && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 bg-white border border-slate-200 rounded p-0.5 text-[11px]">
                        {(
                          [
                            ['all', 'Toutes (40)'],
                            ['homme', 'Hommes (20)'],
                            ['femme', 'Femmes (20)'],
                          ] as const
                        ).map(([g, label]) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setVoiceGenderFilter(g)}
                            className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                              voiceGenderFilter === g ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="flex-1 min-w-[160px] relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={voiceSearch}
                          onChange={(e) => setVoiceSearch(e.target.value)}
                          placeholder="Filtrer par prénom, style (luxe, TikTok, UGC, sport)..."
                          className="w-full pl-8 pr-2.5 py-1 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                      {filteredVoices.map((v) => {
                        const selected = v.id === activeVoice.id;
                        return (
                          <div
                            key={v.id}
                            onClick={() => setVoiceStyle(v.id)}
                            className={`p-2.5 rounded-md border text-left cursor-pointer transition ${
                              selected
                                ? 'bg-indigo-600 text-white border-indigo-700'
                                : 'bg-white border-slate-200 hover:border-indigo-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs font-bold truncate">{v.name}</span>
                                <span
                                  className={`px-1.5 py-0.2 text-[9px] font-semibold rounded ${
                                    selected
                                      ? 'bg-white/20 text-white'
                                      : v.gender === 'femme'
                                        ? 'bg-pink-50 text-pink-700'
                                        : 'bg-blue-50 text-blue-700'
                                  }`}
                                >
                                  {v.gender === 'femme' ? 'F' : 'H'} · {v.ageRange}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setVoiceStyle(v.id);
                                  void playVoiceSample(v);
                                }}
                                className={`p-1 rounded cursor-pointer ${
                                  selected ? 'bg-white/20 hover:bg-white/30 text-white' : 'bg-slate-100 hover:bg-indigo-100 text-indigo-700'
                                }`}
                                title={`Écouter ${v.name}`}
                              >
                                {testingVoiceId === v.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Volume2 className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                            <div className={`text-[10px] font-semibold mt-0.5 ${selected ? 'text-indigo-100' : 'text-indigo-700'}`}>
                              {v.style} · {v.accent}
                            </div>
                            <div className={`text-[10px] truncate mt-0.5 ${selected ? 'text-white/85' : 'text-slate-500'}`}>
                              {v.tagline}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Assistant IA Script & Storyboard */}
              <div className="p-3.5 bg-violet-50 border border-violet-200 rounded-lg space-y-2">
                <label className="block text-xs font-bold text-violet-900">
                  Consignes IA (ton, promo, angle marketing, cible)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={customBrief}
                    onChange={(e) => setCustomBrief(e.target.value)}
                    placeholder="Ex: Insister sur -20% cette semaine, livraison 48h France, style viral TikTok..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-violet-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleAiGenerate}
                    disabled={aiBusy || !canWrite}
                    className="px-4 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiBusy ? 'Génération IA...' : 'Générer Script, Paroles & Scènes IA'}</span>
                  </button>
                </div>
              </div>

              {/* Accroche, Paroles, CTA, Sous-titres & Filigrane */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Accroche choc (3 premières sec.)</label>
                  <input
                    type="text"
                    value={hookText}
                    onChange={(e) => setHookText(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Appel à l’action final (CTA)</label>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Paroles / Script Voix-off ({activeVoice.name})
                  </label>
                  <button
                    type="button"
                    onClick={() => playPreview(true)}
                    className="text-[11px] font-semibold text-violet-700 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Écouter la voix-off + aperçu
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={voiceoverScript}
                  onChange={(e) => setVoiceoverScript(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              {/* Habillage : Prix, Filigrane, Sous-titres, Hashtags */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
                  <span>Prix :</span>
                  <input
                    type="text"
                    value={priceLabel}
                    onChange={(e) => setPriceLabel(e.target.value)}
                    placeholder="49,90 €"
                    className="w-24 px-2 py-1 text-xs border border-slate-300 rounded font-mono"
                  />
                </label>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Style sous-titres animés</label>
                  <select
                    value={subtitleStyle}
                    onChange={(e) => setSubtitleStyle(e.target.value as SubtitleStyleId)}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="karaoke_yellow">Karaoké Jaune (TikTok)</option>
                    <option value="box_modern">Encart Sombre Moderne</option>
                    <option value="minimal_shadow">Minimaliste Ombré</option>
                    <option value="classic">Classique Blanc</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Hashtags</label>
                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    placeholder="#hashtags"
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs bg-slate-50 border border-slate-200 rounded-md p-2.5">
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer font-medium">
                  <input type="checkbox" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} />
                  <span>Filigrane marque</span>
                </label>
                {showLogo && (
                  <>
                    <select
                      value={watermarkPos}
                      onChange={(e) => setWatermarkPos(e.target.value as WatermarkPos)}
                      className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="top_left">Haut gauche</option>
                      <option value="top_right">Haut droite</option>
                      <option value="bottom_left">Bas gauche</option>
                      <option value="bottom_right">Bas droite</option>
                    </select>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                      <span>Opacité {watermarkOpacity}%</span>
                      <input
                        type="range"
                        min={20}
                        max={100}
                        value={watermarkOpacity}
                        onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                        className="w-24"
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            {/* TIMELINE MULTI-PISTES VISUELLE PRO */}
            <div className="bg-slate-950 text-white border border-slate-800 rounded-lg p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-violet-400" />
                  <span className="text-xs font-bold">Timeline Multi-Pistes ({totalDuration}s)</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                  <label className="flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Voix {voiceVolume}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={voiceVolume}
                      onChange={(e) => setVoiceVolume(Number(e.target.value))}
                      className="w-16"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Musique {musicVolume}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(Number(e.target.value))}
                      className="w-16"
                    />
                  </label>
                </div>
              </div>

              {/* Piste 1 : Scènes vidéo */}
              <div className="flex items-center gap-2">
                <span className="w-20 text-[10px] font-semibold text-slate-400 shrink-0">Piste Vidéo</span>
                <div className="flex-1 flex gap-1 h-8">
                  {scenes.map((sc, idx) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setCurrentSceneIdx(idx)}
                      style={{ flexGrow: Math.max(1, sc.durationSec || 3) }}
                      className={`h-full rounded px-2 text-left text-[10px] font-semibold truncate border cursor-pointer transition ${
                        currentSceneIdx === idx
                          ? 'bg-violet-600 border-violet-300 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      S{idx + 1} · {sc.durationSec}s ({sc.transition})
                    </button>
                  ))}
                </div>
              </div>

              {/* Piste 2 : Sous-titres */}
              <div className="flex items-center gap-2">
                <span className="w-20 text-[10px] font-semibold text-amber-300 shrink-0 flex items-center gap-1">
                  <Subtitles className="w-3 h-3" /> Sous-titres
                </span>
                <div className="flex-1 flex gap-1 h-6">
                  {scenes.map((sc, idx) => (
                    <button
                      key={`sub_${sc.id}`}
                      type="button"
                      onClick={() => setCurrentSceneIdx(idx)}
                      style={{ flexGrow: Math.max(1, sc.durationSec || 3) }}
                      className="h-full rounded px-1.5 text-[10px] truncate bg-amber-500/20 border border-amber-500/40 text-amber-200 text-left cursor-pointer"
                    >
                      {sc.caption || '—'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Piste 3 : Voix-Off */}
              <div className="flex items-center gap-2">
                <span className="w-20 text-[10px] font-semibold text-indigo-300 shrink-0">Voix-Off</span>
                <div className="flex-1 h-6 rounded bg-indigo-600/30 border border-indigo-500/50 px-2.5 flex items-center justify-between text-[10px] text-indigo-100">
                  <span className="truncate">
                    {activeVoice.name} ({activeVoice.style}) — {voiceoverScript.slice(0, 60) || 'Aucun script'}
                  </span>
                  <span className="font-mono shrink-0 ml-2">{voiceVolume}%</span>
                </div>
              </div>

              {/* Piste 4 : Musique de fond */}
              <div className="flex items-center gap-2">
                <span className="w-20 text-[10px] font-semibold text-emerald-300 shrink-0">Musique</span>
                <div className="flex-1 flex items-center gap-2">
                  <select
                    value={musicMood}
                    onChange={(e) => setMusicMood(e.target.value)}
                    className="flex-1 h-6 px-2 text-[10px] rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-100"
                  >
                    {MUSIC_MOODS.map((m) => (
                      <option key={m.id} value={m.id} className="bg-slate-900 text-white">
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Éditeur multi-scènes */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Storyboard & Scènes ({scenes.length} scènes · {totalDuration}s)
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setScenes((prev) => [
                      ...prev,
                      {
                        id: `sc_${Date.now()}`,
                        title: `Scène ${prev.length + 1}`,
                        durationSec: 4,
                        mediaType: 'image',
                        mediaUrl: selectedProduct?.images?.[0]?.url || '',
                        caption: 'Point fort du produit',
                        voiceText: '',
                        badgeText: '',
                        transition: 'zoom',
                        bgColor: '#0F172A',
                      },
                    ])
                  }
                  className="px-2.5 py-1 bg-slate-900 text-white text-xs font-semibold rounded flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Ajouter une scène
                </button>
              </div>

              <div className="space-y-3">
                {scenes.map((sc, idx) => (
                  <div
                    key={sc.id}
                    onClick={() => setCurrentSceneIdx(idx)}
                    className={`p-3.5 rounded-lg border space-y-2.5 cursor-pointer ${
                      currentSceneIdx === idx ? 'border-violet-400 bg-violet-50/40' : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        Scène {idx + 1} — {sc.title || 'Sans titre'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => moveScene(idx, -1)} className="p-1 text-slate-500 hover:bg-white rounded cursor-pointer">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => moveScene(idx, 1)} className="p-1 text-slate-500 hover:bg-white rounded cursor-pointer">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        {scenes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setScenes((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={sc.caption}
                        onChange={(e) => updateScene(idx, { caption: e.target.value })}
                        placeholder="Texte / Sous-titre incrusté à l'écran"
                        className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                      />
                      <input
                        type="text"
                        value={sc.badgeText}
                        onChange={(e) => updateScene(idx, { badgeText: e.target.value })}
                        placeholder="Badge (-20%, 48H...)"
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={sc.mediaUrl}
                          onChange={(e) => updateScene(idx, { mediaType: e.target.value ? 'image' : 'color', mediaUrl: e.target.value })}
                          placeholder="URL photo/vidéo produit ou fournisseur..."
                          className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                        />
                        <label className="px-2 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded text-xs text-slate-700 flex items-center gap-1 cursor-pointer shrink-0">
                          <Upload className="w-3 h-3" />
                          <span>Fichier</span>
                          <input
                            type="file"
                            accept="image/*,video/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadSceneFile(idx, f);
                            }}
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={sc.durationSec}
                          onChange={(e) => updateScene(idx, { durationSec: Number(e.target.value) })}
                          className="w-16 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono"
                          title="Durée en secondes"
                        />
                        <select
                          value={sc.transition}
                          onChange={(e) => updateScene(idx, { transition: e.target.value as any })}
                          className="flex-1 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        >
                          <option value="zoom">Zoom</option>
                          <option value="slide">Glissé</option>
                          <option value="fade">Fondu</option>
                          <option value="cut">Cut</option>
                        </select>
                      </div>
                    </div>

                    {selectedProduct && (selectedProduct.images || []).length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                        <span className="text-[10px] text-slate-500 flex items-center gap-1 shrink-0">
                          <ImageIcon className="w-3 h-3" /> Photos produit :
                        </span>
                        {selectedProduct.images.slice(0, 6).map((im) => (
                          <button
                            key={im.id}
                            type="button"
                            onClick={() => updateScene(idx, { mediaType: 'image', mediaUrl: im.url })}
                            className={`w-8 h-8 rounded overflow-hidden border-2 shrink-0 cursor-pointer ${
                              sc.mediaUrl === im.url ? 'border-violet-600' : 'border-slate-200'
                            }`}
                          >
                            <img src={im.url} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Colonne droite : Aperçu Canvas temps réel + Export + Finalisation */}
          <div className="xl:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 sticky top-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Sliders className="w-4 h-4 text-violet-600" />
                  <span>Aperçu en direct ({aspectRatio})</span>
                </h3>
                <span className="text-xs font-mono text-slate-500">
                  Scène {currentSceneIdx + 1}/{scenes.length} · {totalDuration}s
                </span>
              </div>

              <div className="bg-slate-950 rounded-lg p-4 flex items-center justify-center">
                <canvas
                  ref={canvasRef}
                  width={canvasDims.w}
                  height={canvasDims.h}
                  className="rounded-md shadow-lg max-w-full h-auto border border-slate-700"
                />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isPlaying ? (
                  <>
                    <button
                      type="button"
                      onClick={() => playPreview(false)}
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" /> Lire l’aperçu
                    </button>
                    <button
                      type="button"
                      onClick={() => playPreview(true)}
                      className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" /> Lire avec {activeVoice.name}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={stopPreview}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" /> Arrêter
                  </button>
                )}

                <button
                  type="button"
                  onClick={exportWebmVideo}
                  disabled={exporting}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exporting ? 'Rendu vidéo...' : 'Télécharger (.webm)'}</span>
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Lien vidéo externe (optionnel — YouTube / MP4 hébergé pour fiche produit)
                </label>
                <input
                  type="text"
                  value={renderedVideoUrl}
                  onChange={(e) => setRenderedVideoUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md font-mono"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const saved = await handleSaveDraft();
                    if (saved) onSavedOrFinalized?.();
                  }}
                  disabled={saving || !canWrite}
                  className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Sauvegarde...' : 'Enregistrer en brouillon'}</span>
                </button>
                <button
                  type="button"
                  onClick={openFinalize}
                  disabled={saving || !canWrite}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {lockProduct
                      ? 'Finaliser & Activer la vidéo sur ce produit'
                      : 'Finaliser & Activer la vidéo'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

      {/* MODALE FINALISATION & MATCHING PRODUIT (uniquement en création libre hors fiche produit) */}
      {finalizeModalOpen && !lockProduct && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Finaliser &amp; Activer la vidéo</h3>
              <button type="button" onClick={() => setFinalizeModalOpen(false)} className="text-slate-400 hover:text-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Associez cette vidéo à un produit par SKU/nom, ou laissez en <strong>Sans produit (création libre)</strong> pour la retrouver dans <strong>Catalogue → Vidéos actives non associées</strong>.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Associer à quel produit ?</label>
              <ProductSearchSelect
                products={data.products}
                value={finalizeProdId}
                onChange={(pid) => setFinalizeProdId(pid)}
                freeOptionLabel="Sans produit (création libre)"
                placeholder="Rechercher par SKU ou nom de produit..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setFinalizeModalOpen(false)}
                className="px-3.5 py-2 border border-slate-300 text-xs font-medium rounded-md cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmFinalize}
                disabled={saving}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirmer & Publier</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
