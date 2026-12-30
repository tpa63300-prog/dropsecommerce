import React, { useEffect, useState } from 'react';
import { BootstrapData, type AiTelemetrySummary, type GeminiModelOption } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { buildUnifiedMenuTabs, getTabButtonPresentation } from '../lib/adminMenus.ts';
import { getAttachedTabModules } from '../lib/modulePlacement.ts';
import { AttachedSubTabsHost } from './AttachedSubTabsHost.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { SeoProView } from './SeoProView.tsx';
import { SafeRichHtmlDisplay } from './RichHtmlEditor.tsx';
import {
  GOOGLE_META_DESC_MAX,
  GOOGLE_META_TITLE_MAX,
  GOOGLE_PRODUCT_TITLE_MAX,
  SeoCounterBadge,
} from './SeoLengthField.tsx';
import {
  Sparkles,
  Send,
  Check,
  Copy,
  Tags,
  Mail,
  MessageSquare,
  Cpu,
  Wallet,
  HelpCircle,
  ExternalLink,
  CheckCircle2,
  ShieldCheck,
  Save,
  ArrowRight,
  Zap,
  RefreshCw,
} from 'lucide-react';

interface AiAssistantViewProps {
  data: BootstrapData;
  externalTabId?: string | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite?: boolean;
}

type AiTab = 'seo_bulk' | 'seo' | 'hub' | 'mapping' | 'sav' | 'help' | 'guide';

const FALLBACK_GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    shortLabel: 'G4 Hydrogen',
    family: 'gemini-4',
    tier: 'standard',
    billingType: 'free',
    isNew: true,
    speed: 'Très rapide',
    freeDailyRequests: 1500,
    freeDailyTokens: 500_000,
    costPer1kInputEur: 0.00014,
    costPer1kOutputEur: 0.00055,
    recommendedFor: 'SEO, SAV, Traductions, Notices PDF & Compta',
    desc: 'Modèle principal nouvelle génération : équilibre vitesse/précision pour tout le back-office.',
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (4 Flash)',
    shortLabel: 'G4 Helium',
    family: 'gemini-4',
    tier: 'standard',
    billingType: 'free',
    isNew: true,
    speed: 'Ultra rapide',
    freeDailyRequests: 1500,
    freeDailyTokens: 1_000_000,
    costPer1kInputEur: 0.00012,
    costPer1kOutputEur: 0.00048,
    recommendedFor: 'Fiches produits & SAV instantané',
    desc: 'Nouvelle génération Flash ultra réactive.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (Pro)',
    shortLabel: 'G4 Neon Pro',
    family: 'gemini-4',
    tier: 'pro',
    billingType: 'paid',
    isNew: true,
    speed: 'Rapide',
    freeDailyRequests: 0,
    freeDailyTokens: 0,
    costPer1kInputEur: 0.0011,
    costPer1kOutputEur: 0.0042,
    recommendedFor: 'Raisonnement complexe & SEO Pro',
    desc: 'Modèle Pro payant à haut raisonnement.',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon (Pro Rapide)',
    shortLabel: 'G4 Argon Pro',
    family: 'gemini-4',
    tier: 'pro',
    billingType: 'paid',
    isNew: true,
    speed: 'Rapide',
    freeDailyRequests: 0,
    freeDailyTokens: 0,
    costPer1kInputEur: 0.0007,
    costPer1kOutputEur: 0.0028,
    recommendedFor: 'Catalogue multi-langues Pro & OCR',
    desc: 'Modèle Pro optimisé rapidité/coût.',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Pro Deep)',
    shortLabel: 'G4 Carbon Pro',
    family: 'gemini-4',
    tier: 'pro',
    billingType: 'paid',
    isNew: true,
    speed: 'Approfondi',
    freeDailyRequests: 0,
    freeDailyTokens: 0,
    costPer1kInputEur: 0.0018,
    costPer1kOutputEur: 0.0072,
    recommendedFor: 'Audit approfondi & documents complexes',
    desc: 'Modèle Pro le plus puissant pour raisonnements approfondis.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    shortLabel: 'G3.5 Lite',
    family: 'gemini-3.5',
    tier: 'economy',
    billingType: 'free',
    isNew: true,
    speed: 'Instantané',
    freeDailyRequests: 1500,
    freeDailyTokens: 1_500_000,
    costPer1kInputEur: 0.00007,
    costPer1kOutputEur: 0.00028,
    recommendedFor: 'Haut volume & imports de masse',
    desc: 'Ultra économique pour imports massifs.',
  },
];

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({ data, externalTabId, onRefresh, onToast, canWrite = true }) => {
  const [tab, setTab] = useState<AiTab>('seo_bulk');
  const [inlineExtraTabId, setInlineExtraTabId] = useState<string | null>(null);

  useEffect(() => {
    if (!externalTabId) return;
    const nativeIds: AiTab[] = ['seo_bulk', 'seo', 'hub', 'mapping', 'sav', 'help', 'guide'];
    if (nativeIds.includes(externalTabId as AiTab)) {
      setInlineExtraTabId(null);
      setTab(externalTabId as AiTab);
    } else {
      setInlineExtraTabId(externalTabId);
    }
  }, [externalTabId]);

  // Hub IA & Crédits state
  const aiHubMod = data.modules.find((m) => m.code === 'ai_central_hub');
  const modCfg = (aiHubMod?.config || {}) as Record<string, any>;
  const initialTelem = data.aiTelemetry;
  const [hubModel, setHubModel] = useState<string>(
    String(initialTelem?.activeModel || modCfg.activeModel || data.aiSettings?.defaultModel || 'gemini-4-hydrogen')
  );
  const [billingMode, setBillingMode] = useState<'free' | 'paid'>(
    initialTelem?.effectiveBillingMode || (modCfg.billingMode === 'paid' ? 'paid' : 'free')
  );
  const [monthlyBudgetEur, setMonthlyBudgetEur] = useState<number>(
    Number(initialTelem?.monthlyBudgetLimitEur ?? modCfg.monthlyBudgetEur ?? 50)
  );
  const [alertThresholdPct, setAlertThresholdPct] = useState<number>(
    Number(initialTelem?.alertThresholdPct ?? modCfg.alertThresholdPct ?? 80)
  );
  const [availableModels, setAvailableModels] = useState<GeminiModelOption[]>(FALLBACK_GEMINI_MODELS);
  const [syncingModels, setSyncingModels] = useState(false);
  const [enabledFunctions, setEnabledFunctions] = useState<Record<string, boolean>>({
    seo_products: true,
    seo_categories: true,
    seo_facets: true,
    seo_comparator: true,
    seo_brands: true,
    seo_cms: true,
    seo_home_images: true,
    manuals_pdf: true,
    video_studio: true,
    sav_marketplaces: true,
    category_mapping: true,
    ebp_accounting: true,
    ...(modCfg.enabledFunctions && typeof modCfg.enabledFunctions === 'object' ? modCfg.enabledFunctions : {}),
  });
  const [savingHub, setSavingHub] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState<AiTelemetrySummary | null>(initialTelem || null);

  const loadHubOverview = async (syncFromGoogle = false) => {
    try {
      const res = await apiFetch<any>(`/api/ai-hub/overview${syncFromGoogle ? '?sync=1' : ''}`);
      if (!res) return;
      setLiveTelemetry(res as AiTelemetrySummary);
      if (Array.isArray(res.availableModels) && res.availableModels.length > 0) {
        setAvailableModels(res.availableModels);
      }
      if (res.activeModel) setHubModel(res.activeModel);
      if (res.effectiveBillingMode) setBillingMode(res.effectiveBillingMode === 'paid' ? 'paid' : 'free');
      if (res.monthlyBudgetLimitEur !== undefined) setMonthlyBudgetEur(Number(res.monthlyBudgetLimitEur));
      if (res.alertThresholdPct !== undefined) setAlertThresholdPct(Number(res.alertThresholdPct));
      if (res.enabledFunctions && typeof res.enabledFunctions === 'object') {
        setEnabledFunctions((prev) => ({ ...prev, ...res.enabledFunctions }));
      }
    } catch {
      // fallback silencieux sur bootstrap
    }
  };

  useEffect(() => {
    void loadHubOverview(false);
  }, [data.aiSettings?.defaultModel]);

  const handleSyncGoogleModels = async () => {
    setSyncingModels(true);
    try {
      const res = await apiFetch<any>('/api/ai-hub/models/sync', { method: 'POST' });
      if (Array.isArray(res.models) && res.models.length > 0) {
        setAvailableModels(res.models);
      }
      if (res.telemetry) {
        setLiveTelemetry(res.telemetry);
      }
      onToast(
        res.status === 'ok'
          ? `Catalogue synchronisé avec Google (${(res.models || []).length} modèles compatibles disponibles).`
          : 'Catalogue local à jour (connexion Google indisponible ou clé absente).'
      );
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de la synchronisation Google.', 'error');
    } finally {
      setSyncingModels(false);
    }
  };

  const handleSelectModelCard = (m: GeminiModelOption) => {
    setHubModel(m.id);
    // Adaptation automatique Gratuit vs Payant selon le modèle sélectionné
    if (m.billingType === 'paid') {
      setBillingMode('paid');
    } else if (billingMode === 'paid' && liveTelemetry?.billingLockedByPaidModel) {
      // Si l'utilisateur revient d'un modèle exclusivement payant vers un modèle gratuit, repasse en Gratuit auto
      setBillingMode('free');
    }
  };

  const handleSaveHub = async (overrideFunctions?: Record<string, boolean>) => {
    setSavingHub(true);
    try {
      const nextFuncs = overrideFunctions || enabledFunctions;
      const res = await apiFetch<any>('/api/ai-hub/config', {
        method: 'PUT',
        body: JSON.stringify({
          activeModel: hubModel,
          billingMode,
          monthlyBudgetEur,
          alertThresholdPct,
          enabledFunctions: nextFuncs,
        }),
      });
      if (res?.telemetry) {
        setLiveTelemetry(res.telemetry);
      }
      await onRefresh();
      onToast(`Hub IA mis à jour — Modèle actif : ${hubModel} appliqué partout.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour du Hub IA.', 'error');
    } finally {
      setSavingHub(false);
    }
  };

  // SEO Multi-Zones state (Produits, Catégories & Sous-catégories, Filtrage/Facettes, Comparateur, Marques, CMS, Accueil)
  type SeoStudioScope = 'product' | 'category' | 'facet' | 'comparator' | 'brand' | 'cms' | 'home';
  const [seoScope, setSeoScope] = useState<SeoStudioScope>('product');
  const [selectedProdId, setSelectedProdId] = useState<number>(data.products[0]?.id || 0);
  const [selectedCatId, setSelectedCatId] = useState<number>(data.categories[0]?.id || 0);
  const [selectedBrandId, setSelectedBrandId] = useState<number>(data.brands[0]?.id || 0);
  const [selectedCmsId, setSelectedCmsId] = useState<number>(data.cmsPages?.[0]?.id || 0);
  const [facetTargetCategoryId, setFacetTargetCategoryId] = useState<number>(data.categories[0]?.id || 0);
  const [facetTargetBrandId, setFacetTargetBrandId] = useState<number>(0);
  const [facetTargetMaxPrice, setFacetTargetMaxPrice] = useState<string>('');
  const [facetTargetLabel, setFacetTargetLabel] = useState<string>('');
  const [seoLoading, setSeoLoading] = useState(false);
  const [seoApplying, setSeoApplying] = useState(false);
  const [seoResults, setSeoResults] = useState<any[]>([]);
  const [scopedSeoResult, setScopedSeoResult] = useState<{
    h1Title: string;
    metaTitle: string;
    metaDescription: string;
    slug: string;
    introText: string;
    seoKeywords: string[];
    faqItems?: Array<{ question: string; answer: string }>;
  } | null>(null);

  // Mapping state
  const [rawSupplierLabel, setRawSupplierLabel] = useState('Smart Watch Bluetooth 5.3 Waterproof GPS Sport Bracelet');
  const [mappingLoading, setMappingLoading] = useState(false);
  const [mappingResult, setMappingResult] = useState<any>(null);

  // SAV state
  const [savOrderId, setSavOrderId] = useState<string>(data.orders[0] ? String(data.orders[0].id) : '');
  const [savMessage, setSavMessage] = useState('Bonjour, je n’ai pas encore reçu mon numéro de suivi pour ma commande. Pouvez-vous me dire quand elle sera livrée ?');
  const [savLoading, setSavLoading] = useState(false);
  const [savResult, setSavResult] = useState<any>(null);

  // Help chat state
  const [helpPrompt, setHelpPrompt] = useState('');
  const [helpLoading, setHelpLoading] = useState(false);
  const [helpMessages, setHelpMessages] = useState<{ role: 'user' | 'ai'; text: string }[]>([]);

  const activeLangCodes = data.languages.filter((l) => l.isActive).map((l) => l.isoCode);

  const handleRunSeo = async () => {
    const prod = data.products.find((p) => p.id === selectedProdId);
    if (!prod) return;
    setSeoLoading(true);
    try {
      const cat = data.categories.find((c) => c.id === prod.categoryId)?.name;
      const brand = data.brands.find((b) => b.id === prod.brandId)?.name;
      const res = await apiFetch<{ translations: any[] }>('/api/ai/product-seo', {
        method: 'POST',
        body: JSON.stringify({
          productName: prod.name,
          rawDescription: prod.description || prod.shortDescription,
          sku: prod.sku,
          categoryName: cat,
          brandName: brand,
          targetLanguages: activeLangCodes.slice(0, 4),
        }),
      });
      setSeoResults(res.translations || []);
      onToast(`Optimisation SEO générée dans ${res.translations.length} langue(s).`);
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setSeoLoading(false);
    }
  };

  const handleApplySeoToProduct = async () => {
    const prod = data.products.find((p) => p.id === selectedProdId);
    if (!prod || seoResults.length === 0) return;
    try {
      const nextTranslations = { ...(prod.translations || {}) };
      let frItem: any = null;
      for (const item of seoResults) {
        nextTranslations[item.isoCode] = {
          name: item.name,
          shortDescription: item.shortDescription,
          description: item.description,
          metaTitle: item.metaTitle,
          metaDescription: item.metaDescription,
          slug: item.slug,
        };
        if (item.isoCode === 'fr') frItem = item;
      }
      await apiFetch(`/api/products/${prod.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...prod,
          name: frItem?.name || prod.name,
          shortDescription: frItem?.shortDescription || prod.shortDescription,
          description: frItem?.description || prod.description,
          metaTitle: frItem?.metaTitle || prod.metaTitle,
          metaDescription: frItem?.metaDescription || prod.metaDescription,
          slug: frItem?.slug || prod.slug,
          translations: nextTranslations,
          images: prod.images.map((img, i) =>
            i === 0 && frItem?.imageMetaTitle ? { ...img, metaTitle: frItem.imageMetaTitle } : img
          ),
        }),
      });
      onToast('Fiches SEO et traductions appliquées au produit en base PostgreSQL.');
      await onRefresh();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const handleRunScopedSeo = async () => {
    if (seoScope === 'product') {
      await handleRunSeo();
      return;
    }
    setSeoLoading(true);
    setScopedSeoResult(null);
    try {
      let title = '';
      let context = '';
      const shopName = data.company?.tradeName || data.company?.companyName || 'Boutique';

      if (seoScope === 'category') {
        const cat = data.categories.find((c) => c.id === selectedCatId);
        if (!cat) throw new Error('Sélectionnez une catégorie ou sous-catégorie.');
        const parent = cat.parentId ? data.categories.find((c) => c.id === cat.parentId) : null;
        const subCats = data.categories.filter((c) => c.parentId === cat.id).map((c) => c.name);
        const catProds = data.products.filter((p) => p.categoryId === cat.id).slice(0, 8).map((p) => p.name);
        title = parent ? `${parent.name} › ${cat.name}` : cat.name;
        context = `Slug actuel : ${cat.slug}\nDescription actuelle : ${cat.description || 'Aucune'}\nCatégorie parente : ${parent?.name || 'Racine'}\nSous-catégories : ${subCats.join(', ') || 'Aucune'}\nExemples de produits : ${catProds.join(', ') || 'Catalogue général'}`;
      } else if (seoScope === 'facet') {
        const cat = data.categories.find((c) => c.id === facetTargetCategoryId);
        const brand = data.brands.find((b) => b.id === facetTargetBrandId);
        const parts = [
          facetTargetLabel.trim(),
          cat?.name || '',
          brand?.name ? `Marque ${brand.name}` : '',
          facetTargetMaxPrice ? `moins de ${facetTargetMaxPrice} €` : '',
        ].filter(Boolean);
        title = parts.join(' — ') || 'Sélection filtrée boutique';
        context = `Combinaison de filtres à facettes indexable Google :\nCatégorie : ${cat?.name || 'Toutes'}\nMarque : ${brand?.name || 'Toutes'}\nPrix max : ${facetTargetMaxPrice ? `${facetTargetMaxPrice} €` : 'Libre'}\nStock : Produits en stock uniquement`;
      } else if (seoScope === 'comparator') {
        const sampleProds = data.products.slice(0, 8).map((p) => `${p.name} (${p.salePriceTtc} €)`).join(', ');
        title = `Comparateur de produits ${shopName}`;
        context = `Page native /comparateur permettant de comparer jusqu'à 4 produits côte à côte (prix TTC, promos, caractéristiques techniques, poids, garanties, disponibilités et avis vérifiés).\nExemples de produits du catalogue : ${sampleProds}`;
      } else if (seoScope === 'brand') {
        const brand = data.brands.find((b) => b.id === selectedBrandId);
        if (!brand) throw new Error('Sélectionnez une marque.');
        const brandProds = data.products.filter((p) => p.brandId === brand.id).slice(0, 10).map((p) => p.name);
        title = brand.name;
        context = `Slug actuel : ${brand.slug}\nDescription actuelle : ${brand.description || 'Aucune'}\nProduits vendus de cette marque : ${brandProds.join(', ') || 'Gamme complète'}`;
      } else if (seoScope === 'cms') {
        const pg = (data.cmsPages || []).find((p) => p.id === selectedCmsId);
        if (!pg) throw new Error('Sélectionnez une page CMS.');
        title = pg.title;
        context = `Slug : ${pg.slug}\nMeta Title actuel : ${pg.metaTitle || 'Aucun'}\nMeta Description actuelle : ${pg.metaDescription || 'Aucune'}\nExtrait contenu : ${String(pg.contentHtml || '').replace(/<[^>]+>/g, ' ').slice(0, 450)}`;
      } else if (seoScope === 'home') {
        const topCats = data.categories.filter((c) => !c.parentId).slice(0, 8).map((c) => c.name);
        title = `Page d’accueil ${shopName}`;
        context = `Catégories principales : ${topCats.join(', ')}\nNombre de produits actifs : ${data.products.length}\nPays / Devise : ${data.company?.countryIso || 'FR'} / ${data.company?.currency || 'EUR'}`;
      }

      const res = await apiFetch<{ result: any }>('/api/ai-hub/generate-seo', {
        method: 'POST',
        body: JSON.stringify({
          scope: seoScope,
          title,
          context,
          language: activeLangCodes[0] || 'fr',
        }),
      });
      setScopedSeoResult(res.result);
      onToast('Contenu & balises SEO générés par le Hub IA.');
    } catch (e: any) {
      onToast(e.message || 'Erreur génération SEO IA.', 'error');
    } finally {
      setSeoLoading(false);
    }
  };

  const handleApplyScopedSeo = async () => {
    if (!scopedSeoResult) return;
    setSeoApplying(true);
    try {
      const targetId =
        seoScope === 'category'
          ? selectedCatId
          : seoScope === 'brand'
            ? selectedBrandId
            : seoScope === 'cms'
              ? selectedCmsId
              : undefined;
      const res = await apiFetch<{ message: string }>('/api/ai-hub/apply-seo', {
        method: 'POST',
        body: JSON.stringify({
          scope: seoScope,
          targetId,
          categoryId: seoScope === 'facet' && facetTargetCategoryId > 0 ? facetTargetCategoryId : null,
          brandId: seoScope === 'facet' && facetTargetBrandId > 0 ? facetTargetBrandId : null,
          maxPrice: seoScope === 'facet' && facetTargetMaxPrice ? Number(facetTargetMaxPrice) : null,
          onlyInStock: true,
          seo: scopedSeoResult,
        }),
      });
      onToast(res.message || 'SEO appliqué avec succès.');
      await onRefresh();
    } catch (e: any) {
      onToast(e.message || 'Erreur application SEO.', 'error');
    } finally {
      setSeoApplying(false);
    }
  };

  const handleRunMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawSupplierLabel.trim()) return;
    setMappingLoading(true);
    try {
      const res = await apiFetch('/api/ai/category-mapping', {
        method: 'POST',
        body: JSON.stringify({ sourceCategoryOrProduct: rawSupplierLabel }),
      });
      setMappingResult(res);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setMappingLoading(false);
    }
  };

  const handleRunSav = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!savMessage.trim()) return;
    setSavLoading(true);
    try {
      const ord = data.orders.find((o) => String(o.id) === savOrderId);
      const orderCtx = ord
        ? `Commande ${ord.reference}, client ${ord.customer?.firstName} ${ord.customer?.lastName}, statut: ${ord.status?.name}, transporteur: ${ord.carrier?.name || 'Non défini'}, tracking: ${ord.trackingNumber || 'Pas encore généré'}, délai préparation boutique: ${data.company.prepDelayMin}-${data.company.prepDelayMax} ${data.company.prepDelayUnit}.`
        : 'Aucune commande sélectionnée.';
      const res = await apiFetch('/api/ai/sav-reply', {
        method: 'POST',
        body: JSON.stringify({
          customerMessage: savMessage,
          orderContext: orderCtx,
          language: 'fr',
        }),
      });
      setSavResult(res);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSavLoading(false);
    }
  };

  const handleAskHelp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!helpPrompt.trim()) return;
    const q = helpPrompt.trim();
    setHelpMessages((prev) => [...prev, { role: 'user', text: q }]);
    setHelpPrompt('');
    setHelpLoading(true);
    try {
      const summary = `${data.products.length} produits, ${data.orders.length} commandes, ${data.suppliers.length} fournisseurs, ${data.languages.filter((l) => l.isActive).length} langues actives.`;
      const res = await apiFetch<{ answer: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: q, contextSummary: summary }),
      });
      setHelpMessages((prev) => [...prev, { role: 'ai', text: res.answer }]);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setHelpLoading(false);
    }
  };

  const uiCfg = data.company?.adminUiConfig;
  const unifiedAiTabs = buildUnifiedMenuTabs(
    'ai',
    [
      { id: 'seo_bulk' as AiTab, label: 'SEO en masse & Audit' },
      { id: 'seo' as AiTab, label: 'Générateur IA SEO & Traductions' },
      { id: 'hub' as AiTab, label: 'Paramétrage IA, Modèles & Crédits' },
      { id: 'mapping' as AiTab, label: 'Mapping Catégories IA' },
      { id: 'sav' as AiTab, label: 'Réponses Emails & SAV IA' },
      { id: 'help' as AiTab, label: 'Assistant Chat IA' },
      { id: 'guide' as AiTab, label: 'Guide IA' },
    ],
    uiCfg,
    getAttachedTabModules(data.modules || [], 'ai', uiCfg)
  );
  const activeExtraAiTab = inlineExtraTabId
    ? unifiedAiTabs.find((x) => x.kind !== 'native' && x.id === inlineExtraTabId) || null
    : null;

  const selectedModelMeta =
    availableModels.find((m) => m.id === hubModel) ||
    liveTelemetry?.activeModelMeta ||
    FALLBACK_GEMINI_MODELS[0];

  const effectiveBillingMode: 'free' | 'paid' =
    selectedModelMeta.billingType === 'paid' ? 'paid' : billingMode;

  const autoFreeTokenLimit = effectiveBillingMode === 'free' ? selectedModelMeta.freeDailyTokens || 500_000 : 0;
  const autoFreeReqLimit = effectiveBillingMode === 'free' ? selectedModelMeta.freeDailyRequests || 1500 : 0;
  const tokensUsedToday = liveTelemetry?.tokensToday ?? 0;
  const callsToday = liveTelemetry?.callsToday ?? 0;
  const callsMonth = liveTelemetry?.callsMonth ?? 0;
  const tokensMonth = liveTelemetry?.tokensMonth ?? 0;
  const paidTokensToday = liveTelemetry?.paidTokensToday ?? tokensUsedToday;
  const paidTokensMonth = liveTelemetry?.paidTokensMonth ?? tokensMonth;
  const spentTodayEur = liveTelemetry?.spentTodayEur ?? 0;
  const spentMonthEur = liveTelemetry?.spentMonthEur ?? 0;
  const freeTokensRemaining = Math.max(0, autoFreeTokenLimit - tokensUsedToday);
  const freeReqsRemaining = Math.max(0, autoFreeReqLimit - callsToday);
  const remainingGoogleLimitEur = Math.max(0, monthlyBudgetEur - spentMonthEur);

  const usedPct =
    effectiveBillingMode === 'paid'
      ? Math.min(100, Math.round((spentMonthEur / Math.max(0.01, monthlyBudgetEur)) * 100))
      : Math.min(100, Math.round((tokensUsedToday / Math.max(1, autoFreeTokenLimit)) * 100));

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-indigo-700 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">IA / SEO — Référencement, Optimisation &amp; Paramétrage IA</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedModelMeta.isNew && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200">
                Nouveau
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                effectiveBillingMode === 'paid'
                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}
            >
              {effectiveBillingMode === 'paid' ? 'Payant' : 'Gratuit'}
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
              Modèle actif : {selectedModelMeta.label} ({hubModel})
            </span>
          </div>
        </div>

        {uiCfg?.navigationMode !== 'sidebar_submenus' && (
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/90 border border-slate-200 p-1.5 rounded-lg">
            {unifiedAiTabs.map((item) => {
              const isAct =
                item.kind === 'native'
                  ? !activeExtraAiTab && tab === item.id
                  : activeExtraAiTab?.id === item.id;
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
                      setTab(item.id);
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
      </div>

      {activeExtraAiTab ? (
        <CustomTabContentPanel
          menuId="ai"
          customTab={activeExtraAiTab.kind === 'custom' ? activeExtraAiTab.customTab : null}
          pinnedModule={
            activeExtraAiTab.kind === 'pinned_module'
              ? { module: activeExtraAiTab.module, label: activeExtraAiTab.label }
              : null
          }
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        />
      ) : (
        <AttachedSubTabsHost
          menuId="ai"
          parentTabKey={tab}
          data={data}
          onRefresh={onRefresh}
          onToast={onToast}
          canWrite={canWrite}
        >
          {/* TAB 0: AUDIT & SEO EN MASSE (PRODUITS, CATÉGORIES & SOUS-CATÉGORIES, CMS, IMAGES, SITEMAP) */}
          {tab === 'seo_bulk' && (
            <SeoProView
              data={data}
              onRefresh={onRefresh}
              onToast={onToast}
              canWrite={canWrite}
              embeddedInUnifiedHub
            />
          )}

          {/* TAB 1: HUB IA, MODÈLES SYNCHRONISÉS GOOGLE & QUOTAS AUTOMATIQUES */}
          {tab === 'hub' && (
            <div className="space-y-5">
              {/* Cartes KPI temps réel */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between">
                    <span>Modèle IA actif</span>
                    <Cpu className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div className="text-sm font-bold text-indigo-900 mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span>{selectedModelMeta.label}</span>
                    {selectedModelMeta.isNew && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold uppercase">
                        Nouveau
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                        effectiveBillingMode === 'paid'
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {effectiveBillingMode === 'paid' ? 'Payant' : 'Gratuit'}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-1 flex items-center gap-1 font-mono">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{hubModel}</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between">
                    <span>
                      {effectiveBillingMode === 'paid'
                        ? 'Reste avant limite facture Google'
                        : 'Tokens gratuits restants (24h)'}
                    </span>
                    <Wallet className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-lg font-bold font-mono text-slate-900 mt-1">
                    {effectiveBillingMode === 'paid' ? (
                      <>
                        {remainingGoogleLimitEur.toFixed(2)} €{' '}
                        <span className="text-xs font-normal text-slate-500">/ {monthlyBudgetEur.toFixed(2)} €</span>
                      </>
                    ) : (
                      <>
                        {freeTokensRemaining.toLocaleString('fr-FR')}{' '}
                        <span className="text-xs font-normal text-slate-500">tok rest.</span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {effectiveBillingMode === 'paid'
                      ? `Dépensé ce mois : ${spentMonthEur.toFixed(4)} €`
                      : `Utilisés : ${tokensUsedToday.toLocaleString('fr-FR')} / ${autoFreeTokenLimit.toLocaleString('fr-FR')} tok`}
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
                    <div
                      className={`h-full rounded-full ${usedPct >= alertThresholdPct ? 'bg-amber-500' : 'bg-indigo-600'}`}
                      style={{ width: `${Math.min(100, Math.max(2, usedPct))}%` }}
                    />
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between">
                    <span>
                      {effectiveBillingMode === 'paid' ? 'Tokens payants consommés' : 'Appels & Tokens (24h / mois)'}
                    </span>
                    <Zap className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-lg font-bold font-mono text-slate-900 mt-1">
                    {effectiveBillingMode === 'paid'
                      ? `${paidTokensMonth.toLocaleString('fr-FR')} tok`
                      : `${callsToday} / ${autoFreeReqLimit} req`}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-mono">
                    {effectiveBillingMode === 'paid'
                      ? `Aujourd’hui : ${paidTokensToday.toLocaleString('fr-FR')} tok (${spentTodayEur.toFixed(4)} €)`
                      : `${callsMonth} req · ${tokensMonth.toLocaleString('fr-FR')} tok ce mois`}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between">
                    <span>Synchro Catalogue Google</span>
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-xs font-bold text-emerald-700 mt-1.5">
                    {liveTelemetry?.serverKeyConfigured !== false
                      ? liveTelemetry?.googleSyncStatus === 'ok' || liveTelemetry?.googleSyncStatus === 'cached'
                        ? `Connecté (${availableModels.length} modèles)`
                        : 'Clé serveur prête'
                      : 'Clé serveur absente'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {liveTelemetry?.modelsLastSyncedAt
                      ? `Sync : ${new Date(liveTelemetry.modelsLastSyncedAt).toLocaleTimeString('fr-FR')}`
                      : 'Quotas et tarifs détectés automatiquement'}
                  </div>
                </div>
              </div>

              {/* Sélecteur de modèle IA synchronisé avec Google + Suivi Automatique */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Catalogue des modèles Google Gemini (Anciens + Nouveaux Pro &amp; Flash)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Synchronisé avec Google AI. Choisissez un modèle : toutes les sections du logiciel (SEO, Vidéo, Notices, Scraper, SAV, Compta EBP, Google Ads) l’utilisent sans erreur de compatibilité.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={syncingModels}
                      onClick={() => void handleSyncGoogleModels()}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingModels ? 'animate-spin' : ''}`} />
                      <span>{syncingModels ? 'Synchro Google...' : 'Actualiser Google'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {availableModels.map((m) => {
                      const selected = hubModel === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectModelCard(m)}
                          className={`text-left p-3.5 rounded-lg border-2 transition cursor-pointer flex flex-col justify-between gap-2 ${
                            selected
                              ? 'border-indigo-600 bg-indigo-50/60'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-bold text-xs text-slate-900">{m.label}</span>
                              <div className="flex items-center gap-1">
                                {m.isNew && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-amber-100 text-amber-800 border border-amber-200">
                                    Nouveau
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                    m.billingType === 'paid'
                                      ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                      : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  }`}
                                >
                                  {m.billingType === 'paid' ? 'Payant' : 'Gratuit'}
                                </span>
                              </div>
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                              {m.id} · {m.speed}
                              {m.autoDiscoveredFromGoogle ? ' · Vérifié Google' : ''}
                            </div>
                            <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">{m.desc}</p>
                          </div>

                          <div className="pt-2 border-t border-slate-100 text-[10px] font-mono text-slate-600 flex flex-wrap items-center justify-between gap-1">
                            {m.billingType === 'paid' ? (
                              <>
                                <span className="text-purple-700 font-semibold">
                                  {(m.costPer1kInputEur * 1000).toFixed(2)} € / 1M in
                                </span>
                                <span className="text-purple-700 font-semibold">
                                  {(m.costPer1kOutputEur * 1000).toFixed(2)} € / 1M out
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-emerald-700 font-semibold">
                                  {(m.freeDailyTokens / 1000).toLocaleString('fr-FR')}k tok/jour
                                </span>
                                <span className="text-slate-500">{m.freeDailyRequests} req/j auto</span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">Calcul Automatique &amp; Limite Google</h3>
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Mode de facturation détecté</label>
                      {selectedModelMeta.billingType === 'paid' ? (
                        <div className="p-2.5 rounded-md border border-purple-200 bg-purple-50 text-purple-900 text-[11px]">
                          <div className="font-bold">Modèle Pro Payant (Google Cloud)</div>
                          <p className="mt-0.5 text-purple-700">
                            Ce modèle n’inclut pas d’offre gratuite : les tokens et montants en € sont calculés automatiquement ci-dessous.
                          </p>
                        </div>
                      ) : (
                        <select
                          value={billingMode}
                          onChange={(e) => setBillingMode(e.target.value as 'free' | 'paid')}
                          className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="free">Offre Gratuite Google (Quotas calculés auto)</option>
                          <option value="paid">Compte Payant Google Cloud (Facturation active)</option>
                        </select>
                      )}
                    </div>

                    {effectiveBillingMode === 'free' ? (
                      <div className="p-3 rounded-md border border-emerald-200 bg-emerald-50/70 space-y-2">
                        <div className="text-[11px] font-bold text-emerald-900">
                          Quotas Gratuits Calculés Automatiquement
                        </div>
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-600">Quota journalier du modèle :</span>
                          <span className="font-mono font-bold text-slate-900">
                            {autoFreeTokenLimit.toLocaleString('fr-FR')} tok
                          </span>
                        </div>
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-600">Tokens utilisés (24h) :</span>
                          <span className="font-mono font-bold text-indigo-700">
                            {tokensUsedToday.toLocaleString('fr-FR')} tok
                          </span>
                        </div>
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-600">Tokens gratuits restants :</span>
                          <span className="font-mono font-bold text-emerald-700">
                            {freeTokensRemaining.toLocaleString('fr-FR')} tok
                          </span>
                        </div>
                        <div className="flex justify-between text-[11px] pt-1 border-t border-emerald-200/70">
                          <span className="text-slate-600">Requêtes (24h) :</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {callsToday} util. / {freeReqsRemaining} rest. (max {autoFreeReqLimit})
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="p-3 rounded-md border border-purple-200 bg-purple-50/70 space-y-2">
                          <div className="text-[11px] font-bold text-purple-900">
                            Dépenses Payantes Réelles (Calcul Auto)
                          </div>
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-600">Tokens payants (24h / mois) :</span>
                            <span className="font-mono font-bold text-slate-900">
                              {paidTokensToday.toLocaleString('fr-FR')} / {paidTokensMonth.toLocaleString('fr-FR')}
                            </span>
                          </div>
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-600">Montant utilisé (ce mois) :</span>
                            <span className="font-mono font-bold text-amber-700">
                              {spentMonthEur.toFixed(4)} €
                            </span>
                          </div>
                          <div className="flex justify-between text-[11px] pt-1 border-t border-purple-200/70">
                            <span className="text-slate-600">Reste avant limite facture :</span>
                            <span className="font-mono font-bold text-emerald-700">
                              {remainingGoogleLimitEur.toFixed(2)} €
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Limite de facture mensuelle Google (€)
                          </label>
                          <input
                            type="number"
                            step="1"
                            min={1}
                            value={monthlyBudgetEur}
                            onChange={(e) => setMonthlyBudgetEur(Number(e.target.value))}
                            className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-xs bg-white"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Seuil d’alerte visuelle (%)</label>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        value={alertThresholdPct}
                        onChange={(e) => setAlertThresholdPct(Number(e.target.value))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-xs bg-white"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={savingHub}
                      onClick={() => void handleSaveHub()}
                      className="w-full py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingHub ? 'Enregistrement...' : 'Appliquer le modèle & réglages IA'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTab('guide')}
                      className="w-full py-2 border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800 font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Besoin d’aide ? Ouvrir le Guide IA débutant</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Fonctions connectées au module centralisé (Activation / Pilotage direct) */}
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Fonctions du logiciel pilotées par ce Module Centralisé IA
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Activez ou désactivez chaque périmètre piloté par le moteur IA centralisé, ou lancez directement le Studio SEO dédié.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                    {Object.values(enabledFunctions).filter(Boolean).length} / 12 actives
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  {(
                    [
                      { key: 'seo_products', label: 'SEO Produits & Traductions', scope: 'product' as SeoStudioScope, desc: 'Titres, descriptions, slugs, alt photos multilingues' },
                      { key: 'seo_categories', label: 'SEO Catégories & Sous-catégories', scope: 'category' as SeoStudioScope, desc: 'H1, texte éditorial, FAQ et maillage arborescence' },
                      { key: 'seo_facets', label: 'SEO Filtrage & Facettes', scope: 'facet' as SeoStudioScope, desc: 'Pages filtres indexables Google (/selection/...)' },
                      { key: 'seo_comparator', label: 'SEO Comparateur de produits', scope: 'comparator' as SeoStudioScope, desc: 'Balises, guide d’achat & FAQ page /comparateur' },
                      { key: 'seo_brands', label: 'SEO Pages Marques', scope: 'brand' as SeoStudioScope, desc: 'Pages marques (/marque/...) sans mention fournisseur' },
                      { key: 'seo_cms', label: 'SEO Pages CMS & Guides', scope: 'cms' as SeoStudioScope, desc: 'Meta Title/Description pages éditoriales & légales' },
                      { key: 'seo_home_images', label: 'SEO Accueil & Balises ALT', scope: 'home' as SeoStudioScope, desc: 'Meta accueil boutique & optimisation visuels' },
                      { key: 'manuals_pdf', label: 'Notices / Modes d’emploi PDF', desc: 'Extraction, traduction et schématisation PDF' },
                      { key: 'video_studio', label: 'Studio Vidéo IA Produit', desc: 'Scripts, voix-off et fiches vidéo produits' },
                      { key: 'sav_marketplaces', label: 'SAV & Réclamations Marketplaces', desc: 'Réponses clients contextualisées aux commandes' },
                      { key: 'category_mapping', label: 'Mapping Catégories & Import', desc: 'Classement automatique des flux fournisseurs' },
                      { key: 'ebp_accounting', label: 'Assistant Comptable EBP & Factur-X', desc: 'OCR factures, imputation PCG & contrôle TVA' },
                    ] as Array<{ key: string; label: string; desc: string; scope?: SeoStudioScope }>
                  ).map((fn) => {
                    const isOn = enabledFunctions[fn.key] !== false;
                    return (
                      <div
                        key={fn.key}
                        className={`p-3 rounded-lg border flex flex-col justify-between gap-2 transition ${
                          isOn ? 'bg-slate-50/80 border-slate-200' : 'bg-slate-100/60 border-slate-200 opacity-65'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-start gap-2 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={isOn}
                              onChange={(e) => {
                                const next = { ...enabledFunctions, [fn.key]: e.target.checked };
                                setEnabledFunctions(next);
                                void handleSaveHub(next);
                              }}
                              className="mt-0.5 rounded"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 text-[11px] leading-snug">{fn.label}</div>
                              <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">{fn.desc}</div>
                            </div>
                          </label>
                          <span className={`w-2 h-2 rounded-full shrink-0 mt-1 ${isOn ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                        </div>
                        {fn.scope && isOn && (
                          <button
                            type="button"
                            onClick={() => {
                              setSeoScope(fn.scope!);
                              setScopedSeoResult(null);
                              setTab('seo');
                            }}
                            className="self-start text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>Ouvrir le studio SEO</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: STUDIO SEO IA MULTI-ZONES */}
          {tab === 'seo' && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              {/* Sélecteur de périmètre SEO */}
              <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
                {(
                  [
                    { id: 'product', label: 'Produits & Traductions' },
                    { id: 'category', label: 'Catégories & Sous-catégories' },
                    { id: 'facet', label: 'Filtrage & Facettes SEO' },
                    { id: 'comparator', label: 'Comparateur Produits' },
                    { id: 'brand', label: 'Marques (/marque/...)' },
                    { id: 'cms', label: 'Pages CMS & Guides' },
                    { id: 'home', label: 'Page d’accueil Boutique' },
                  ] as Array<{ id: SeoStudioScope; label: string }>
                ).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setSeoScope(sc.id);
                      setScopedSeoResult(null);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition ${
                      seoScope === sc.id
                        ? 'bg-indigo-700 text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>

              {seoScope === 'product' ? (
                <>
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex-1 min-w-[260px]">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Produit du catalogue à optimiser</label>
                      <select
                        value={selectedProdId}
                        onChange={(e) => setSelectedProdId(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                      >
                        {data.products.map((p) => (
                          <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunSeo}
                      disabled={seoLoading}
                      className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{seoLoading ? 'Rédaction IA en cours...' : `Optimiser SEO (${activeLangCodes.slice(0, 4).join(', ').toUpperCase()})`}</span>
                    </button>
                    {seoResults.length > 0 && (
                      <button
                        type="button"
                        onClick={handleApplySeoToProduct}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>Appliquer à la fiche produit</span>
                      </button>
                    )}
                  </div>

                  {seoResults.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                      {seoResults.map((r, i) => (
                        <div key={i} className="border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                          <div className="font-bold text-blue-700 uppercase">Langue : {r.isoCode}</div>
                          <div className={`p-2 rounded border ${(r.name || '').length > GOOGLE_PRODUCT_TITLE_MAX ? 'bg-red-100 border-red-400 text-red-950' : 'border-transparent'}`}>
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-0.5">
                              <span className="text-slate-500">Nom :</span>
                              <SeoCounterBadge length={(r.name || '').length} max={GOOGLE_PRODUCT_TITLE_MAX} label={`max ${GOOGLE_PRODUCT_TITLE_MAX} car. Google`} />
                            </div>
                            <strong className="text-slate-900">{r.name}</strong>
                          </div>
                          <div className={`p-2 rounded border ${(r.metaTitle || '').length > GOOGLE_META_TITLE_MAX ? 'bg-red-100 border-red-400 text-red-950' : 'border-transparent'}`}>
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-0.5">
                              <span className="text-slate-500">Meta Title :</span>
                              <SeoCounterBadge length={(r.metaTitle || '').length} max={GOOGLE_META_TITLE_MAX} label={`max ${GOOGLE_META_TITLE_MAX} car. Google`} />
                            </div>
                            <span>{r.metaTitle}</span>
                          </div>
                          <div className={`p-2 rounded border ${(r.metaDescription || '').length > GOOGLE_META_DESC_MAX ? 'bg-red-100 border-red-400 text-red-950' : 'border-transparent'}`}>
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-0.5">
                              <span className="text-slate-500">Meta Description :</span>
                              <SeoCounterBadge length={(r.metaDescription || '').length} max={GOOGLE_META_DESC_MAX} label={`max ${GOOGLE_META_DESC_MAX} car. Google`} />
                            </div>
                            <span>{r.metaDescription}</span>
                          </div>
                          <div><span className="text-slate-400">Meta Title Photo :</span> {r.imageMetaTitle}</div>
                          <div><span className="text-slate-400">Slug :</span> <span className="font-mono">{r.slug}</span></div>
                          <SafeRichHtmlDisplay html={r.shortDescription || ''} className="text-slate-600 pt-1 [&_p]:mb-1" />
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end gap-3">
                    {seoScope === 'category' && (
                      <div className="flex-1 min-w-[260px]">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Catégorie ou sous-catégorie à optimiser
                        </label>
                        <select
                          value={selectedCatId}
                          onChange={(e) => setSelectedCatId(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {data.categories.map((c) => {
                            const parent = c.parentId ? data.categories.find((p) => p.id === c.parentId) : null;
                            return (
                              <option key={c.id} value={c.id}>
                                {parent ? `${parent.name} › ${c.name}` : c.name} (/{c.slug})
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    {seoScope === 'facet' && (
                      <div className="w-full grid grid-cols-1 md:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Catégorie filtrée</label>
                          <select
                            value={facetTargetCategoryId}
                            onChange={(e) => setFacetTargetCategoryId(Number(e.target.value))}
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value={0}>Toutes catégories</option>
                            {data.categories.map((c) => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Marque filtrée</label>
                          <select
                            value={facetTargetBrandId}
                            onChange={(e) => setFacetTargetBrandId(Number(e.target.value))}
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value={0}>Toutes marques</option>
                            {data.brands.map((b) => (
                              <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Prix max (€, optionnel)</label>
                          <input
                            type="number"
                            min={0}
                            value={facetTargetMaxPrice}
                            onChange={(e) => setFacetTargetMaxPrice(e.target.value)}
                            placeholder="Ex: 199"
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Angle / Mot-clé cible</label>
                          <input
                            type="text"
                            value={facetTargetLabel}
                            onChange={(e) => setFacetTargetLabel(e.target.value)}
                            placeholder="Ex: Meilleurs modèles pas chers"
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                          />
                        </div>
                      </div>
                    )}

                    {seoScope === 'comparator' && (
                      <div className="flex-1 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3">
                        Optimise les balises Title, Meta Description, H1, texte éditorial guide d’achat et FAQ structurée de la page native <strong>/comparateur</strong>.
                      </div>
                    )}

                    {seoScope === 'brand' && (
                      <div className="flex-1 min-w-[260px]">
                        <label className="block text-xs font-medium text-slate-700 mb-1">Marque à optimiser</label>
                        <select
                          value={selectedBrandId}
                          onChange={(e) => setSelectedBrandId(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {data.brands.map((b) => (
                            <option key={b.id} value={b.id}>{b.name} (/marque/{b.slug})</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {seoScope === 'cms' && (
                      <div className="flex-1 min-w-[260px]">
                        <label className="block text-xs font-medium text-slate-700 mb-1">Page CMS ou guide à optimiser</label>
                        <select
                          value={selectedCmsId}
                          onChange={(e) => setSelectedCmsId(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        >
                          {(data.cmsPages || []).map((pg) => (
                            <option key={pg.id} value={pg.id}>{pg.title} (/page/{pg.slug})</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {seoScope === 'home' && (
                      <div className="flex-1 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3">
                        Génère un Meta Title, une Meta Description et des mots-clés optimisés pour la page d’accueil de <strong>{data.company?.tradeName || data.company?.companyName}</strong>.
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRunScopedSeo()}
                        disabled={seoLoading}
                        className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>{seoLoading ? 'Génération IA en cours...' : 'Générer le SEO avec l’IA'}</span>
                      </button>
                      {scopedSeoResult && (
                        <button
                          type="button"
                          disabled={seoApplying}
                          onClick={() => void handleApplyScopedSeo()}
                          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-4 h-4" />
                          <span>{seoApplying ? 'Enregistrement...' : 'Appliquer en base de données'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {scopedSeoResult && (
                    <div className="border border-indigo-200 bg-indigo-50/30 rounded-lg p-4 space-y-3 text-xs">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 uppercase">Titre H1</span>
                          <div className="font-bold text-slate-900 mt-0.5">{scopedSeoResult.h1Title}</div>
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 uppercase">Slug URL indexable</span>
                          <div className="font-mono text-indigo-800 mt-0.5">{scopedSeoResult.slug}</div>
                        </div>
                        <div className={`p-2 rounded border ${scopedSeoResult.metaTitle.length > GOOGLE_META_TITLE_MAX ? 'bg-red-100 border-red-400 text-red-950' : 'border-transparent'}`}>
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-slate-500 uppercase">Meta Title</span>
                            <SeoCounterBadge length={scopedSeoResult.metaTitle.length} max={GOOGLE_META_TITLE_MAX} label={`max ${GOOGLE_META_TITLE_MAX} car. Google`} />
                          </div>
                          <div className="text-slate-900 mt-0.5">{scopedSeoResult.metaTitle}</div>
                        </div>
                        <div className={`p-2 rounded border ${scopedSeoResult.metaDescription.length > GOOGLE_META_DESC_MAX ? 'bg-red-100 border-red-400 text-red-950' : 'border-transparent'}`}>
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-slate-500 uppercase">Meta Description</span>
                            <SeoCounterBadge length={scopedSeoResult.metaDescription.length} max={GOOGLE_META_DESC_MAX} label={`max ${GOOGLE_META_DESC_MAX} car. Google`} />
                          </div>
                          <div className="text-slate-700 mt-0.5">{scopedSeoResult.metaDescription}</div>
                        </div>
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold text-slate-500 uppercase">Texte éditorial SEO</span>
                        <p className="text-slate-700 mt-1 leading-relaxed whitespace-pre-line">{scopedSeoResult.introText}</p>
                      </div>
                      {Array.isArray(scopedSeoResult.seoKeywords) && scopedSeoResult.seoKeywords.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {scopedSeoResult.seoKeywords.map((kw, i) => (
                            <span key={i} className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-800 text-[11px] font-medium">
                              {kw}
                            </span>
                          ))}
                        </div>
                      )}
                      {Array.isArray(scopedSeoResult.faqItems) && scopedSeoResult.faqItems.length > 0 && (
                        <div className="pt-2 border-t border-indigo-200/70 space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase">FAQ SEO générée</div>
                          {scopedSeoResult.faqItems.map((f, i) => (
                            <div key={i} className="bg-white rounded border border-slate-200 p-2.5">
                              <div className="font-semibold text-slate-900">{f.question}</div>
                              <div className="text-slate-600 mt-0.5">{f.answer}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MAPPING CATEGORIES */}
          {tab === 'mapping' && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <form onSubmit={handleRunMapping} className="space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Intitulé produit ou catégorie brute d’un fournisseur (ex : Sunsky Online, BigBuy)
                </label>
                <div className="flex gap-3">
                  <input
                    type="text"
                    value={rawSupplierLabel}
                    onChange={(e) => setRawSupplierLabel(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                  <button
                    type="submit"
                    disabled={mappingLoading}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Tags className="w-4 h-4" />
                    <span>{mappingLoading ? 'Analyse...' : 'Mapper la catégorie'}</span>
                  </button>
                </div>
              </form>

              {mappingResult && (
                <div className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-slate-900">
                      Catégorie recommandée : #{mappingResult.recommendedCategoryId} — {mappingResult.recommendedCategoryName}
                    </div>
                    <span className="font-mono text-xs font-semibold text-emerald-700">
                      Confiance {mappingResult.confidencePercent} %
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{mappingResult.rationale}</p>
                  {mappingResult.seoKeywords && (
                    <div className="text-xs text-slate-500 pt-2">
                      Mots-clés SEO suggérés : {mappingResult.seoKeywords.join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: SAV EMAILS */}
          {tab === 'sav' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleRunSav} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-700" />
                  <h3 className="text-sm font-semibold text-slate-900">Message client reçu</h3>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Associer une commande OMS (contexte auto)</label>
                  <select
                    value={savOrderId}
                    onChange={(e) => setSavOrderId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Aucune commande</option>
                    {data.orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.reference} — {o.customer?.firstName} {o.customer?.lastName} ({o.status?.name})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Message du client</label>
                  <textarea
                    rows={5}
                    value={savMessage}
                    onChange={(e) => setSavMessage(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savLoading}
                  className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
                >
                  {savLoading ? 'Rédaction en cours...' : 'Générer la réponse SAV'}
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Proposition de réponse</h3>
                  {savResult && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(`Objet : ${savResult.subject}\n\n${savResult.textBody}`);
                        onToast('Réponse copiée dans le presse-papiers.');
                      }}
                      className="text-xs text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copier</span>
                    </button>
                  )}
                </div>
                {!savResult ? (
                  <p className="text-xs text-slate-500 py-10 text-center">
                    Sélectionnez une commande et cliquez sur « Générer la réponse SAV ».
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded font-semibold text-slate-900">
                      Objet : {savResult.subject}
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded p-3.5">
                      {savResult.textBody}
                    </pre>
                    <div className="text-slate-500">
                      Note interne : {savResult.internalSummary}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: CHAT ASSISTANT IA */}
          {tab === 'help' && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <MessageSquare className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-semibold text-slate-900">Assistant Chat & Conseil stratégique E-commerce</h3>
              </div>

              <div className="space-y-3 min-h-[220px] max-h-[380px] overflow-y-auto">
                {helpMessages.length === 0 && (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Posez une question sur vos règles de marge, la TVA européenne OSS, l’intégration Sunsky Online ou vos fiches produits.
                  </p>
                )}
                {helpMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-lg text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-blue-50 text-slate-900 ml-12 border border-blue-100'
                        : 'bg-slate-50 text-slate-800 mr-12 border border-slate-200'
                    }`}
                  >
                    {m.text}
                  </div>
                ))}
              </div>

              <form onSubmit={handleAskHelp} className="flex gap-2">
                <input
                  type="text"
                  value={helpPrompt}
                  onChange={(e) => setHelpPrompt(e.target.value)}
                  placeholder="Ex : Quelle règle de marge appliquer pour proposer la livraison gratuite sur Amazon et sur mon site ?"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  disabled={helpLoading}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{helpLoading ? '...' : 'Envoyer'}</span>
                </button>
              </form>
            </div>
          )}

          {/* TAB 6: AIDE IA (GUIDE DÉBUTANT AVEC SCHÉMA VISUEL & LIENS OFFICIELS) */}
          {tab === 'guide' && (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-indigo-700" />
                  <span>Guide Débutant — Comprendre & Gérer votre IA pas à pas (sans compétence technique)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Tout est expliqué simplement pour que vous sachiez comment fonctionne votre IA, comment profiter du quota gratuit ou passer en compte payant, et comment ne jamais dépasser votre budget.
                </p>
              </div>

              {/* Schéma visuel en 4 étapes */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {[
                  {
                    step: 'Étape 1',
                    title: 'Un seul moteur central',
                    desc: 'Dans l’onglet « Hub IA », vous choisissez le modèle souhaité (ex. Gemini 4 Hydrogen). Il alimente automatiquement tout votre logiciel.',
                    color: 'bg-indigo-50 border-indigo-200 text-indigo-900',
                  },
                  {
                    step: 'Étape 2',
                    title: 'Offre Gratuite incluse',
                    desc: 'Google AI Studio offre un quota gratuit renouvelé chaque jour : idéal pour démarrer sans carte bancaire.',
                    color: 'bg-sky-50 border-sky-200 text-sky-900',
                  },
                  {
                    step: 'Étape 3',
                    title: 'Passage en Payant (si gros volume)',
                    desc: 'Lorsque votre boutique traite des centaines de fiches/jour, activez la facturation sur Google Cloud Billing pour lever les limites.',
                    color: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                  },
                  {
                    step: 'Étape 4',
                    title: 'Contrôle en direct',
                    desc: 'Votre jauge de crédits/quotas est toujours visible dans la barre supérieure et sur votre Tableau de bord.',
                    color: 'bg-amber-50 border-amber-200 text-amber-900',
                  },
                ].map((card, i) => (
                  <div key={card.step} className={`rounded-lg border p-4 space-y-1.5 relative ${card.color}`}>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-75 flex items-center justify-between">
                      <span>{card.step}</span>
                      {i < 3 && <ArrowRight className="w-3.5 h-3.5 hidden md:block" />}
                    </div>
                    <div className="text-xs font-bold">{card.title}</div>
                    <p className="text-[11px] leading-relaxed opacity-90">{card.desc}</p>
                  </div>
                ))}
              </div>

              {/* Liens officiels directs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <a
                  href="https://aistudio.google.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition block space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-bold text-indigo-700">
                    <span>1. Ouvrir Google AI Studio</span>
                    <ExternalLink className="w-4 h-4" />
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Accédez à votre espace officiel Google AI Studio pour vérifier votre accès gratuit, vos modèles disponibles et vos quotas en temps réel.
                  </p>
                  <div className="text-[10px] font-mono text-slate-400">https://aistudio.google.com/</div>
                </a>

                <a
                  href="https://console.cloud.google.com/billing"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-lg border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 transition block space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-700">
                    <span>2. Gérer Facturation & Crédits Cloud</span>
                    <ExternalLink className="w-4 h-4" />
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Activez un compte payant, ajoutez un plafond mensuel strict (alerte budget) et téléchargez vos factures Google Cloud pour votre comptabilité.
                  </p>
                  <div className="text-[10px] font-mono text-slate-400">https://console.cloud.google.com/billing</div>
                </a>

                <a
                  href="https://ai.google.dev/gemini-api/docs/pricing"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition block space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-bold text-blue-700">
                    <span>3. Consulter les tarifs officiels</span>
                    <ExternalLink className="w-4 h-4" />
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Comparez les tarifs par million de tokens entre Gemini 4 Hydrogen, Neon, Carbon et Flash-Lite pour choisir le plus rentable.
                  </p>
                  <div className="text-[10px] font-mono text-slate-400">https://ai.google.dev/gemini-api/docs/pricing</div>
                </a>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-700 space-y-1.5">
                <div className="font-bold text-slate-900">Bon à savoir sur la sécurité :</div>
                <p>
                  Pour protéger votre boutique contre le vol de crédits, la connexion à l’IA s’effectue exclusivement sur le serveur sécurisé (via la variable d’environnement <code className="font-mono bg-white px-1 py-0.5 rounded border">GEMINI_API_KEY</code>). Aucune clé secrète n’est jamais affichée ni stockée dans votre navigateur.
                </p>
              </div>
            </div>
          )}
        </AttachedSubTabsHost>
      )}
    </div>
  );
};
