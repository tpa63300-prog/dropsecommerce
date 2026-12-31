import React, { useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  ShoppingBag,
  Globe,
  BookOpen,
  CreditCard,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Plus,
  Trash2,
  RefreshCw,
  Copy,
  Download,
  Save,
  TrendingUp,
  Target,
  ShieldCheck,
  Search,
  Edit3,
  X,
} from 'lucide-react';
import type {
  BootstrapData,
  GoogleAdsCampaign,
  GoogleAdsPayment,
  GoogleCenterState,
} from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { apiFetch, getSimulatedEmployeeId } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import { auth } from '../lib/firebase.ts';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

type CenterSubTab = 'coach' | 'guide' | 'campaigns' | 'shopping' | 'webmaster' | 'updates';

interface ProductAuditRow {
  id: number;
  sku: string;
  ean13: string;
  name: string;
  categoryName: string;
  salePriceTtc: number;
  marginAmount: number;
  marginPercent: number;
  stockTotal: number;
  coverUrl: string;
  isActive: boolean;
  excludedFromShopping: boolean;
  verdict: 'recommended' | 'optimize' | 'low_margin' | 'forbidden_risk';
  score: number;
  breakEvenCpaEur: number;
  recommendedMaxCpcEur: number;
  issues: string[];
  warnings: string[];
}

interface GoogleCenterPayload {
  state: GoogleCenterState;
  campaigns: GoogleAdsCampaign[];
  payments: GoogleAdsPayment[];
  productAudit: ProductAuditRow[];
  sitemapPreview: {
    baseDomain: string;
    sitemapUrl?: string;
    robotsUrl?: string;
    totalUrls: number;
    productsCount: number;
    categoriesCount: number;
    brandsCount?: number;
    facetPagesCount?: number;
    cmsCount: number;
    imagesCount?: number;
    suppliersProtectedCount?: number;
    xml: string;
    robotsTxt: string;
  };
  metricsSummary: {
    totalSpendEur: number;
    totalRevenueEur: number;
    totalClicks: number;
    totalImpressions: number;
    totalConversions: number;
    globalRoas: number;
    avgCpcEur: number;
    avgCpaEur: number;
    activeDailyBudgetEur: number;
    estimatedMonthlyBudgetEur: number;
    totalPaidEur: number;
    totalDueEur: number;
  };
}

interface GuideStepDef {
  id: string;
  num: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  imageAlt: string;
  googleUrl: string;
  googleCta: string;
  explanation: string;
  checklist: string[];
  noviceTip: string;
}

const GUIDE_STEPS: GuideStepDef[] = [
  {
    id: 'step_account_expert',
    num: '01',
    title: 'Créer et sécuriser son compte Google Ads en Mode Expert',
    subtitle: 'Évitez le « Mode Intelligent » simplifié qui limite votre contrôle sur les mots-clés et les budgets.',
    imageUrl: '/src/assets/images/gads_step_account_1796656362982.jpg',
    imageAlt: 'Schéma création de compte Google Ads en Mode Expert avec structure de campagne et budget',
    googleUrl: 'https://ads.google.com/nav/login',
    googleCta: 'Ouvrir Google Ads (Mode Expert)',
    explanation:
      'Lors de votre première connexion à Google Ads, cliquez sur « Passer en mode Expert » puis « Créer un compte sans campagne ». Vérifiez immédiatement le fuseau horaire (Europe/Paris) et la devise (EUR) car ils ne peuvent plus être modifiés ensuite. Activez la validation en 2 étapes sur votre compte Google pour sécuriser votre budget.',
    checklist: [
      'Cliquer sur « Créer un compte sans campagne » pour accéder au Mode Expert complet',
      'Vérifier Pays = France, Fuseau = GMT+1 Paris, Devise = Euro (EUR)',
      'Copier votre ID Client à 10 chiffres (ex. 123-456-7890) dans l’onglet Webmaster / Config ci-contre',
      'Activer la double authentification (2FA) sur le compte administrateur Google',
    ],
    noviceTip:
      'Conseil débutant : Ne créez jamais une campagne à la va-vite pendant l’inscription. Terminez d’abord le suivi des conversions (étape 02) pour que Google sache quelles publicités rapportent vraiment des commandes.',
  },
  {
    id: 'step_conversions_consent',
    num: '02',
    title: 'Installer le suivi des conversions & Consent Mode v2 (RGPD UE)',
    subtitle: 'Indispensable en France et en Europe pour mesurer vos vraies commandes et respecter les règles Google.',
    imageUrl: '/src/assets/images/gads_step_conversion_1796656362894.jpg',
    imageAlt: 'Schéma tunnel panier relié au bouclier RGPD Consent Mode v2 et suivi des conversions en temps réel',
    googleUrl: 'https://ads.google.com/aw/conversions',
    googleCta: 'Configurer les Conversions Google Ads',
    explanation:
      'Sans suivi des conversions « Achat » avec la valeur TTC réelle de chaque commande, l’algorithme Google Ads dépense votre budget à l’aveugle sur de simples curieux. Créez une action de conversion « Achat » (Site Web), récupérez votre balise Google Tag (AW-XXXXXXXXX) et vérifiez que le Consent Mode v2 est actif.',
    checklist: [
      'Dans Google Ads : Objectifs → Conversions → Nouvelle action → Site Web → Catégorie « Achat »',
      'Choisir « Utiliser des valeurs différentes pour chaque conversion » (montant réel de commande)',
      'Reporter votre identifiant AW-XXXXXXXXX dans l’onglet « Webmaster & Config »',
      'Garder le Consent Mode v2 activé (exigé par Google pour diffuser en Europe / EEE)',
    ],
    noviceTip:
      'Vérifiez toujours votre suivi en passant une commande test de 1 € avant de dépasser 15 €/jour de budget publicitaire.',
  },
  {
    id: 'step_merchant_shopping',
    num: '03',
    title: 'Connecter Google Merchant Center Next & valider votre flux Shopping',
    subtitle: 'Faites apparaître vos produits avec photo, prix TTC et disponibilité directement en haut de Google.',
    imageUrl: '/src/assets/images/gads_step_shopping_1796656363499.jpg',
    imageAlt: 'Schéma connexion des fiches produits et codes EAN vers Google Shopping Merchant Center',
    googleUrl: 'https://merchants.google.com/',
    googleCta: 'Ouvrir Google Merchant Center Next',
    explanation:
      'Google Shopping est souvent le canal le plus rentable en e-commerce car l’acheteur voit la photo et le prix AVANT de cliquer (moins de clics inutiles). Avant de soumettre votre flux XML depuis notre onglet « Google Shopping », assurez-vous que vos CGV, politique de retour 14 jours, frais de livraison et coordonnées complètes sont visibles sur votre boutique.',
    checklist: [
      'Créer votre compte Merchant Center Next et revendiquer l’URL de votre boutique',
      'Renseigner les frais de port et la politique de retour (14 jours minimum UE) dans Merchant Center',
      'Exporter le flux XML filtré depuis notre onglet « Google Shopping » et le planifier en récupération quotidienne',
      'Associer votre compte Merchant Center à votre compte Google Ads (Paramètres → Applications associées)',
    ],
    noviceTip:
      'Attention suspension : Google Merchant Center suspend souvent les boutiques qui ont un prix différent entre le flux et le panier, des mentions légales incomplètes ou des produits interdits. Utilisez notre auditeur Shopping avant l’envoi.',
  },
  {
    id: 'step_keywords_campaign',
    num: '04',
    title: 'Lancer sa 1ère campagne ciblée (Mots-clés d’achat + Mots-clés négatifs)',
    subtitle: 'Concentrez 100% de votre budget sur vos 5 à 15 meilleurs produits à forte marge.',
    imageUrl: '/src/assets/images/gads_step_keywords_1796656363669.jpg',
    imageAlt: 'Schéma entonnoir mots-clés d’achat haute intention avec filtrage des mots-clés négatifs',
    googleUrl: 'https://ads.google.com/aw/campaigns/new',
    googleCta: 'Créer une Campagne dans Google Ads',
    explanation:
      'L’erreur n°1 des débutants est de pousser tout le catalogue en requête large. Démarrez avec une campagne Shopping Standard ou Search ciblée sur vos produits ayant plus de 25 € de marge brute, en correspondance « Expression exacte » ou « Mot-clé exact », et ajoutez dès le jour 1 une liste de mots-clés négatifs (« gratuit », « occasion », « leboncoin », « pdf », « notice », « avis »).',
    checklist: [
      'Sélectionner uniquement les produits classés « Recommandé » dans notre auditeur (stock > 0 + marge suffisante)',
      'Désactiver « Réseau Display » dans une campagne Search pour ne pas diluer le budget',
      'Cibler géographiquement « Présence : personnes situées dans les zones ciblées » (France uniquement au départ)',
      'Copier-coller les mots-clés négatifs générés par notre Coach IA dès la création',
    ],
    noviceTip:
      'En démarrage sans historique de conversions, commencez en « Maximiser les clics » avec un CPC max plafonné (calculé par notre onglet Shopping) ou en « Maximiser les conversions » après 15 à 30 ventes.',
  },
  {
    id: 'step_billing_control',
    num: '05',
    title: 'Piloter sa facturation, ses seuils de paiement et ses plafonds',
    subtitle: 'Gardez une maîtrise totale de votre trésorerie sans jamais dépasser votre budget mensuel.',
    imageUrl: '/src/assets/images/gads_step_account_1796656362982.jpg',
    imageAlt: 'Tableau de suivi des budgets quotidiens, seuils de paiement et retour sur investissement',
    googleUrl: 'https://ads.google.com/aw/billing/summary',
    googleCta: 'Ouvrir Facturation & Paiements Google Ads',
    explanation:
      'Google Ads peut dépenser jusqu’à 2× votre budget quotidien un jour de forte demande, mais ne dépassera jamais 30,4 × votre budget quotidien sur le mois. Les prélèvements se déclenchent automatiquement à chaque seuil atteint (ex. 50 €, 200 €, 500 €) ou le 1er du mois. Enregistrez chaque échéance dans notre onglet « Campagnes & Paiements » pour suivre votre trésorerie au centime près.',
    checklist: [
      'Ajouter une carte bancaire professionnelle ou mandat SEPA dans Google Ads Facturation',
      'Vérifier votre numéro de TVA intracommunautaire FR (facturation Google Ireland en autoliquidation HT)',
      'Fixer votre plafond mensuel de sécurité dans notre Centre Google ADS',
      'Enregistrer chaque facture Google dans l’onglet Paiements & votre comptabilité (compte 623100)',
    ],
    noviceTip:
      'Astuce comptable France : renseignez bien votre n° de TVA intracommunautaire dans votre profil de paiement Google Ads (statut Entreprise) pour recevoir des factures conformes en autoliquidation.',
  },
  {
    id: 'step_search_console_sitemap',
    num: '06',
    title: 'Indexation Google Search Console, Sitemap XML & Optimisation hebdomadaire',
    subtitle: 'Captez du trafic gratuit durable en complément de vos pubs payantes.',
    imageUrl: '/src/assets/images/gads_step_console_1796656364364.jpg',
    imageAlt: 'Schéma arborescence Sitemap XML et radar d’indexation Google Search Console',
    googleUrl: 'https://search.google.com/search-console',
    googleCta: 'Ouvrir Google Search Console',
    explanation:
      'Google Search Console (anciennement Google Webmaster Tools) est 100% gratuit et vous montre exactement sur quelles recherches Google affiche votre site, quelles pages ont des erreurs d’indexation et l’état de votre Sitemap XML. Associez-le à votre site via notre onglet « Webmaster & Sitemap ».',
    checklist: [
      'Ajouter votre propriété domaine ou préfixe URL dans Google Search Console',
      'Valider la propriété via la balise HTML meta générée dans l’onglet Webmaster',
      'Soumettre l’URL de votre fichier sitemap.xml dans Search Console → Sitemaps',
      'Chaque lundi : inspecter les termes de recherche Ads, exclure les termes non rentables et augmenter de +15% les campagnes au-dessus du ROAS cible',
    ],
    noviceTip:
      'Ne touchez pas aux enchères d’une campagne tous les jours : laissez toujours 7 jours complets d’apprentissage à Google avant de juger ou modifier.',
  },
];

function safeExternalHref(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : 'https://ads.google.com/';
  } catch {
    return 'https://ads.google.com/';
  }
}

export function GoogleAdsCenterView({
  data,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}: Props) {
  const [subTab, setSubTab] = useState<CenterSubTab>('coach');
  const [loading, setLoading] = useState(true);
  const [center, setCenter] = useState<GoogleCenterPayload | null>(null);

  // Simulateur & Coach IA Complet state
  const [goalForm, setGoalForm] = useState({
    targetOrdersPerMonth: 45,
    avgBasketEur: 69,
    dailyBudgetEur: 25,
    avgMarginPct: 40,
    campaignType: 'mixte' as 'search' | 'shopping' | 'pmax' | 'mixte',
    country: 'France',
    sectorNotes: '',
    objective: 'rentabilite_roas' as
      | 'ventes_volume'
      | 'rentabilite_roas'
      | 'notoriete_trafic'
      | 'lancement_produits'
      | 'remarketing_paniers',
    experienceLevel: 'debutant' as 'debutant' | 'intermediaire' | 'avance',
    shippingCostEur: 4.9,
    paymentFeePct: 1.8,
    returnRatePct: 4,
    vatRatePct: 20,
    conversionRatePct: 1.8,
    customCpcEur: 0.48,
    repeatRate: 1.25,
    competitionLevel: 'moyenne' as 'faible' | 'moyenne' | 'forte',
    categoryId: null as number | null,
    deviceFocus: 'tous' as 'tous' | 'mobile_first' | 'desktop_first',
  });
  const [showAdvancedParams, setShowAdvancedParams] = useState(true);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachResult, setCoachResult] = useState<{
    math: Record<string, any>;
    coaching: {
      scoreFaisabilite?: number;
      verdict?: string;
      verdictTitle?: string;
      honestAnalysis?: string;
      budgetAdvice?: string;
      recommendedCampaignStructure?: string;
      budgetSplit?: Array<{ canal: string; pourcentage: number; budgetJourEur: number; objectif: string }>;
      plan90Jours?: Array<{ phase: string; periode: string; objectif: string; kpiCible: string; actions: string[] }>;
      biddingStrategy?: { depart?: string; apres30Conversions?: string; conseilEnchere?: string };
      stopLossRules?: Array<{ declencheur: string; actionImmediate: string; pourquoi: string }>;
      audienceTargeting?: { audiencesChaudes?: string[]; audiencesFroides?: string[]; exclusions?: string[] };
      adExtensions?: { liensAnnexes?: string[]; accroches?: string[]; extraitsStructures?: string[] };
      landingPageChecklist?: string[];
      competitorAngles?: string[];
      keywordsPositive?: string[];
      keywordsNegative?: string[];
      adHeadlines?: string[];
      adDescriptions?: string[];
      productsToPromote?: Array<{ name: string; reason: string }>;
      productsToAvoid?: Array<{ name: string; reason: string }>;
      nextActions?: Array<{ step: string; detail: string; googleUrl: string }>;
    };
  } | null>(null);

  // Chat Q&A interactif avec le Coach Google Ads
  const [coachQuestion, setCoachQuestion] = useState('');
  const [coachAsking, setCoachAsking] = useState(false);
  const [coachChat, setCoachChat] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);

  // Campaigns modal
  const [campaignModal, setCampaignModal] = useState<{
    open: boolean;
    editingId: number | null;
    name: string;
    campaignType: GoogleAdsCampaign['campaignType'];
    status: GoogleAdsCampaign['status'];
    dailyBudgetEur: number;
    targetOrdersPerMonth: number;
    targetAvgBasketEur: number;
    targetRoas: number;
    productIds: number[];
    keywordsText: string;
    negativeKeywordsText: string;
    impressions: number;
    clicks: number;
    costEur: number;
    conversions: number;
    revenueEur: number;
    googleCampaignId: string;
    notes: string;
  } | null>(null);
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Payments modal
  const [paymentModal, setPaymentModal] = useState<{
    open: boolean;
    label: string;
    amountEur: number;
    dueDate: string;
    status: GoogleAdsPayment['status'];
    paymentMethod: string;
    googleInvoiceRef: string;
    billingThresholdEur: number;
    notes: string;
  } | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);

  // Shopping filter
  const [shopFilter, setShopFilter] = useState<'all' | 'recommended' | 'optimize' | 'low_margin' | 'forbidden_risk'>('all');
  const [shopSearch, setShopSearch] = useState('');

  // Webmaster / Config form
  const [configForm, setConfigForm] = useState({
    googleAdsCustomerId: '',
    merchantCenterId: '',
    searchConsoleProperty: '',
    googleTagId: '',
    searchConsoleVerificationToken: '',
    consentModeV2Enabled: true,
    monthlyBudgetCapEur: 900,
  });
  const [savingConfig, setSavingConfig] = useState(false);

  // Live Google updates watch
  const [updatesLoading, setUpdatesLoading] = useState(false);

  const loadCenter = async () => {
    setLoading(true);
    try {
      const payload = await apiFetch<GoogleCenterPayload>('/api/google-center/state');
      setCenter(payload);
      const st = payload.state;
      setConfigForm({
        googleAdsCustomerId: st.googleAdsCustomerId || '',
        merchantCenterId: st.merchantCenterId || '',
        searchConsoleProperty: st.searchConsoleProperty || '',
        googleTagId: st.googleTagId || '',
        searchConsoleVerificationToken: st.searchConsoleVerificationToken || '',
        consentModeV2Enabled: st.consentModeV2Enabled !== false,
        monthlyBudgetCapEur: Number(st.monthlyBudgetCapEur || 900),
      });
      if (st.noviceGoalSettings && typeof st.noviceGoalSettings.targetOrdersPerMonth === 'number') {
        setGoalForm((prev) => ({
          ...prev,
          targetOrdersPerMonth: Number(st.noviceGoalSettings.targetOrdersPerMonth || prev.targetOrdersPerMonth),
          avgBasketEur: Number(st.noviceGoalSettings.avgBasketEur || prev.avgBasketEur),
          dailyBudgetEur: Number(st.noviceGoalSettings.dailyBudgetEur || prev.dailyBudgetEur),
          avgMarginPct: Number(st.noviceGoalSettings.avgMarginPct || prev.avgMarginPct),
          campaignType: (st.noviceGoalSettings.campaignType as any) || prev.campaignType,
          country: String(st.noviceGoalSettings.country || prev.country),
          sectorNotes: String(st.noviceGoalSettings.sectorNotes || prev.sectorNotes),
        }));
      }
    } catch (err: any) {
      onToast(err.message || 'Impossible de charger le Centre Google ADS.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCenter();
  }, []);

  // Auto-remplissage depuis les vraies stats de la boutique
  const autofillFromStoreStats = () => {
    const validOrders = (data.orders || []).filter((o) => Number(o.totalTtc || 0) > 0);
    const activeProducts = (data.products || []).filter((p) => p.isActive && !p.isDraft && Number(p.salePriceTtc || 0) > 0);
    const avgBasket =
      validOrders.length > 0
        ? Math.round(validOrders.reduce((s, o) => s + Number(o.totalTtc || 0), 0) / validOrders.length)
        : activeProducts.length > 0
          ? Math.round(activeProducts.reduce((s, p) => s + Number(p.salePriceTtc || 0), 0) / activeProducts.length)
          : 69;
    const avgMargin =
      activeProducts.length > 0
        ? Math.round(
            Math.max(
              10,
              Math.min(
                85,
                activeProducts.reduce((s, p) => s + Number(p.marginPercent || 35), 0) / activeProducts.length
              )
            )
          )
        : 40;
    const topCats = (data.categories || []).slice(0, 4).map((c) => c.name).join(', ');
    setGoalForm((prev) => ({
      ...prev,
      avgBasketEur: Math.max(5, avgBasket),
      avgMarginPct: avgMargin,
      sectorNotes: prev.sectorNotes || (topCats ? `Catégories phares : ${topCats}` : prev.sectorNotes),
    }));
    onToast(`Panier moyen (${avgBasket} €) et marge moyenne (${avgMargin}%) calculés depuis votre vraie boutique.`);
  };

  const applyGoalPreset = (preset: 'prudent' | 'croissance' | 'scaling' | 'destockage') => {
    if (preset === 'prudent') {
      setGoalForm((prev) => ({
        ...prev,
        objective: 'rentabilite_roas',
        experienceLevel: 'debutant',
        dailyBudgetEur: 12,
        targetOrdersPerMonth: 18,
        campaignType: 'shopping',
        conversionRatePct: 1.6,
        customCpcEur: 0.38,
      }));
    } else if (preset === 'croissance') {
      setGoalForm((prev) => ({
        ...prev,
        objective: 'rentabilite_roas',
        experienceLevel: 'intermediaire',
        dailyBudgetEur: 35,
        targetOrdersPerMonth: 55,
        campaignType: 'mixte',
        conversionRatePct: 2.0,
        customCpcEur: 0.45,
      }));
    } else if (preset === 'scaling') {
      setGoalForm((prev) => ({
        ...prev,
        objective: 'ventes_volume',
        experienceLevel: 'avance',
        dailyBudgetEur: 85,
        targetOrdersPerMonth: 140,
        campaignType: 'pmax',
        conversionRatePct: 2.2,
        customCpcEur: 0.52,
      }));
    } else {
      setGoalForm((prev) => ({
        ...prev,
        objective: 'remarketing_paniers',
        dailyBudgetEur: 20,
        targetOrdersPerMonth: 35,
        campaignType: 'mixte',
        conversionRatePct: 2.5,
        customCpcEur: 0.35,
      }));
    }
  };

  // Simulateur économique complet temps réel + 3 Scénarios (Pessimiste / Réaliste / Optimiste)
  const liveMath = useMemo(() => {
    const monthlyBudget = Math.round(goalForm.dailyBudgetEur * 30.4 * 100) / 100;
    const compMult =
      goalForm.competitionLevel === 'forte' ? 1.2 : goalForm.competitionLevel === 'faible' ? 0.82 : 1.0;
    const estCpc = Math.max(0.05, Math.round(goalForm.customCpcEur * compMult * 100) / 100);
    const estConvRate = Math.max(0.002, goalForm.conversionRatePct / 100);

    const vatDiv = 1 + goalForm.vatRatePct / 100;
    const basketHt = goalForm.avgBasketEur / vatDiv;
    const grossMarginBeforeFees = basketHt * (goalForm.avgMarginPct / 100);
    const paymentFee = goalForm.avgBasketEur * (goalForm.paymentFeePct / 100);
    const marginPerOrder =
      Math.round(
        (grossMarginBeforeFees - goalForm.shippingCostEur - paymentFee) * (1 - goalForm.returnRatePct / 100) * 100
      ) / 100;
    const ltvMarginPerCustomer = Math.round(marginPerOrder * goalForm.repeatRate * 100) / 100;

    const buildScen = (label: string, cpcF: number, cvrF: number) => {
      const cpc = Math.max(0.05, Math.round(estCpc * cpcF * 100) / 100);
      const cvr = Math.max(0.002, estConvRate * cvrF);
      const clicks = Math.round(monthlyBudget / cpc);
      const orders = Math.max(0, Math.round(clicks * cvr));
      const revenue = Math.round(orders * goalForm.avgBasketEur);
      const cpa = orders > 0 ? Math.round((monthlyBudget / orders) * 100) / 100 : 0;
      const roas = monthlyBudget > 0 ? Math.round((revenue / monthlyBudget) * 100) / 100 : 0;
      const netM1 = Math.round(orders * marginPerOrder - monthlyBudget);
      const netLtv = Math.round(orders * ltvMarginPerCustomer - monthlyBudget);
      return { label, cpc, cvrPct: Math.round(cvr * 1000) / 10, clicks, orders, revenue, cpa, roas, netM1, netLtv };
    };

    const scenarios = {
      pessimiste: buildScen('Pessimiste', 1.25, 0.7),
      realiste: buildScen('Réaliste', 1.0, 1.0),
      optimiste: buildScen('Optimiste', 0.85, 1.35),
    };

    const estClicks = scenarios.realiste.clicks;
    const realisticOrders = scenarios.realiste.orders;
    const requiredCpa =
      goalForm.targetOrdersPerMonth > 0 ? Math.round((monthlyBudget / goalForm.targetOrdersPerMonth) * 100) / 100 : 0;
    const realisticCpa = scenarios.realiste.cpa;
    const neededDailyBudget = Math.ceil(((goalForm.targetOrdersPerMonth / estConvRate) * estCpc) / 30.4);
    const breakEvenRoas =
      marginPerOrder > 0 ? Math.round((goalForm.avgBasketEur / marginPerOrder) * 100) / 100 : 9.99;
    const estNetProfit = scenarios.realiste.netM1;
    const estNetProfitLtv = scenarios.realiste.netLtv;

    let quickStatus: 'jouable' | 'ambitieux' | 'non_rentable' = 'jouable';
    if (marginPerOrder <= 5 || (realisticCpa > marginPerOrder && realisticCpa > ltvMarginPerCustomer)) {
      quickStatus = 'non_rentable';
    } else if (realisticOrders < goalForm.targetOrdersPerMonth * 0.75 || realisticCpa > marginPerOrder) {
      quickStatus = 'ambitieux';
    }

    return {
      monthlyBudget,
      estCpc,
      estClicks,
      realisticOrders,
      marginPerOrder,
      ltvMarginPerCustomer,
      requiredCpa,
      realisticCpa,
      neededDailyBudget,
      breakEvenRoas,
      estNetProfit,
      estNetProfitLtv,
      quickStatus,
      scenarios,
    };
  }, [goalForm]);

  const runAiCoach = async () => {
    setCoachLoading(true);
    try {
      const res = await apiFetch<any>('/api/google-center/ai/coach', {
        method: 'POST',
        body: JSON.stringify(goalForm),
      });
      setCoachResult(res);
      onToast('Plan stratégique complet Coach IA Google Ads généré avec succès.');
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de l’analyse IA Google Ads.', 'error');
    } finally {
      setCoachLoading(false);
    }
  };

  const askCoachQuestion = async (customQ?: string) => {
    const q = (customQ ?? coachQuestion).trim();
    if (q.length < 3 || coachAsking) return;
    const nextHistory = [...coachChat, { role: 'user' as const, text: q }];
    setCoachChat(nextHistory);
    setCoachQuestion('');
    setCoachAsking(true);
    try {
      const res = await apiFetch<{ answer: string }>('/api/google-center/ai/ask', {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          history: coachChat.slice(-6),
          goalContext: goalForm,
        }),
      });
      setCoachChat((prev) => [...prev, { role: 'assistant', text: res.answer || 'Aucune réponse.' }]);
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de la réponse du Coach IA.', 'error');
    } finally {
      setCoachAsking(false);
    }
  };

  const exportCoachPlanMarkdown = () => {
    if (!coachResult?.coaching) return;
    const c = coachResult.coaching;
    const lines = [
      `# Plan Stratégique Google Ads — ${c.verdictTitle || 'Coach IA'}`,
      `Score de faisabilité : ${c.scoreFaisabilite ?? '—'}/100 (${c.verdict || ''})`,
      `Objectif : ${goalForm.targetOrdersPerMonth} commandes/mois | Panier : ${goalForm.avgBasketEur} € | Budget : ${goalForm.dailyBudgetEur} €/jour (${liveMath.monthlyBudget} €/mois)`,
      `Marge nette réelle/cmd : ${liveMath.marginPerOrder} € | ROAS seuil : ${liveMath.breakEvenRoas}×`,
      '',
      '## Verdict & Analyse',
      c.honestAnalysis || '',
      '',
      '## Stratégie Budget',
      c.budgetAdvice || '',
      '',
      '## Répartition Budgétaire',
      ...(c.budgetSplit || []).map((b) => `- ${b.canal} : ${b.pourcentage}% (${b.budgetJourEur} €/j) — ${b.objectif}`),
      '',
      '## Feuille de route 90 jours',
      ...(c.plan90Jours || []).map(
        (p) => `### ${p.phase} (${p.periode}) — KPI : ${p.kpiCible}\n${p.objectif}\n${(p.actions || []).map((a) => `- ${a}`).join('\n')}`
      ),
      '',
      '## Règles Stop-Loss (Coupe-circuit)',
      ...(c.stopLossRules || []).map((r) => `- SI ${r.declencheur} → ${r.actionImmediate} (${r.pourquoi})`),
      '',
      '## Mots-clés positifs',
      ...(c.keywordsPositive || []).map((k) => `"${k}"`),
      '',
      '## Mots-clés négatifs',
      ...(c.keywordsNegative || []).map((k) => `-${k}`),
      '',
      '## Titres annonces (<= 30 car.)',
      ...(c.adHeadlines || []).map((h) => `- ${h}`),
      '',
      '## Descriptions annonces (<= 90 car.)',
      ...(c.adDescriptions || []).map((d) => `- ${d}`),
    ];
    downloadTextFile(lines.join('\n'), `plan-google-ads-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown');
    onToast('Plan Google Ads complet téléchargé (.md).');
  };

  const toggleGuideStep = async (stepId: string) => {
    if (!center || !canWrite) return;
    const curr = center.state.completedSteps || [];
    const next = curr.includes(stepId) ? curr.filter((x) => x !== stepId) : [...curr, stepId];
    try {
      await apiFetch('/api/google-center/state', {
        method: 'PUT',
        body: JSON.stringify({ completedSteps: next }),
      });
      setCenter((prev) =>
        prev ? { ...prev, state: { ...prev.state, completedSteps: next } } : prev
      );
      onToast('Progression du guide Google Ads sauvegardée.');
    } catch (err: any) {
      onToast(err.message || 'Impossible de sauvegarder cette étape.', 'error');
    }
  };

  const toggleProductShoppingExclusion = async (productId: number) => {
    if (!center || !canWrite) return;
    const curr = center.state.excludedShoppingProductIds || [];
    const next = curr.includes(productId)
      ? curr.filter((id) => id !== productId)
      : [...curr, productId];
    try {
      await apiFetch('/api/google-center/state', {
        method: 'PUT',
        body: JSON.stringify({ excludedShoppingProductIds: next }),
      });
      await loadCenter();
      onToast(
        curr.includes(productId)
          ? 'Produit réinclus dans le flux Google Shopping.'
          : 'Produit exclu du flux Google Shopping.'
      );
    } catch (err: any) {
      onToast(err.message || 'Erreur mise à jour exclusion Shopping.', 'error');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await apiFetch('/api/google-center/state', {
        method: 'PUT',
        body: JSON.stringify(configForm),
      });
      await loadCenter();
      onToast('Configuration Google Ads / Merchant Center / Search Console enregistrée.');
    } catch (err: any) {
      onToast(err.message || 'Erreur sauvegarde configuration.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const openCreateCampaignFromCoach = () => {
    const recommendedIds = (center?.productAudit || [])
      .filter((p) => p.verdict === 'recommended' && !p.excludedFromShopping)
      .slice(0, 10)
      .map((p) => p.id);
    setCampaignModal({
      open: true,
      editingId: null,
      name: `Campagne ${goalForm.campaignType.toUpperCase()} — Objectif ${goalForm.targetOrdersPerMonth} cmd/mois`,
      campaignType: goalForm.campaignType === 'mixte' ? 'pmax' : goalForm.campaignType,
      status: 'draft',
      dailyBudgetEur: goalForm.dailyBudgetEur,
      targetOrdersPerMonth: goalForm.targetOrdersPerMonth,
      targetAvgBasketEur: goalForm.avgBasketEur,
      targetRoas: liveMath.breakEvenRoas + 0.8,
      productIds: recommendedIds,
      keywordsText: (coachResult?.coaching?.keywordsPositive || []).join('\n'),
      negativeKeywordsText: (coachResult?.coaching?.keywordsNegative || [
        'gratuit',
        'occasion',
        'leboncoin',
        'notice pdf',
        'avis',
        'mode d emploi',
      ]).join('\n'),
      impressions: 0,
      clicks: 0,
      costEur: 0,
      conversions: 0,
      revenueEur: 0,
      googleCampaignId: '',
      notes: coachResult?.coaching?.recommendedCampaignStructure || '',
    });
    setSubTab('campaigns');
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignModal) return;
    setSavingCampaign(true);
    try {
      const payload = {
        name: campaignModal.name.trim(),
        campaignType: campaignModal.campaignType,
        status: campaignModal.status,
        objective: 'sales' as const,
        dailyBudgetEur: Number(campaignModal.dailyBudgetEur || 10),
        targetOrdersPerMonth: Number(campaignModal.targetOrdersPerMonth || 10),
        targetAvgBasketEur: Number(campaignModal.targetAvgBasketEur || 50),
        targetRoas: Number(campaignModal.targetRoas || 3),
        productIds: campaignModal.productIds,
        keywords: campaignModal.keywordsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        negativeKeywords: campaignModal.negativeKeywordsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        impressions: Number(campaignModal.impressions || 0),
        clicks: Number(campaignModal.clicks || 0),
        costEur: Number(campaignModal.costEur || 0),
        conversions: Number(campaignModal.conversions || 0),
        revenueEur: Number(campaignModal.revenueEur || 0),
        googleCampaignId: campaignModal.googleCampaignId.trim(),
        notes: campaignModal.notes.trim(),
      };
      if (campaignModal.editingId) {
        await apiFetch(`/api/google-center/campaigns/${campaignModal.editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Campagne Google Ads mise à jour.');
      } else {
        await apiFetch('/api/google-center/campaigns', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Nouvelle campagne Google Ads enregistrée.');
      }
      setCampaignModal(null);
      await loadCenter();
    } catch (err: any) {
      onToast(err.message || 'Erreur sauvegarde campagne.', 'error');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModal) return;
    setSavingPayment(true);
    try {
      await apiFetch('/api/google-center/payments', {
        method: 'POST',
        body: JSON.stringify({
          label: paymentModal.label.trim(),
          amountEur: Number(paymentModal.amountEur || 0),
          dueDate: paymentModal.dueDate,
          paidAt: paymentModal.status === 'paid' ? new Date().toISOString().slice(0, 10) : '',
          status: paymentModal.status,
          paymentMethod: paymentModal.paymentMethod.trim() || 'CB Entreprise',
          googleInvoiceRef: paymentModal.googleInvoiceRef.trim(),
          billingThresholdEur: Number(paymentModal.billingThresholdEur || 500),
          notes: paymentModal.notes.trim(),
        }),
      });
      setPaymentModal(null);
      await loadCenter();
      onToast('Échéance de paiement Google Ads enregistrée.');
    } catch (err: any) {
      onToast(err.message || 'Erreur enregistrement paiement.', 'error');
    } finally {
      setSavingPayment(false);
    }
  };

  const markPaymentPaid = async (pay: GoogleAdsPayment) => {
    try {
      await apiFetch(`/api/google-center/payments/${pay.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: 'paid',
          paidAt: new Date().toISOString().slice(0, 10),
        }),
      });
      await loadCenter();
      onToast(`Paiement « ${pay.label} » marqué comme payé.`);
    } catch (err: any) {
      onToast(err.message || 'Impossible de mettre à jour le paiement.', 'error');
    }
  };

  const runLiveGoogleUpdates = async () => {
    setUpdatesLoading(true);
    try {
      await apiFetch('/api/google-center/ai/updates', { method: 'POST' });
      await loadCenter();
      onToast('Veille en direct des mises à jour Google actualisée.');
    } catch (err: any) {
      onToast(err.message || 'Impossible de charger la veille Google.', 'error');
    } finally {
      setUpdatesLoading(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => onToast(`${label} copié dans le presse-papiers.`))
      .catch(() => onToast('Impossible de copier automatiquement.', 'error'));
  };

  const downloadTextFile = (content: string, fileName: string, mime = 'application/xml') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const downloadShoppingFeedXml = async () => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Session non authentifiée.');
      const token = await user.getIdToken();
      const headers = new Headers({ Authorization: `Bearer ${token}` });
      const simId = getSimulatedEmployeeId();
      if (simId !== null) headers.set('X-Simulate-Employee-Id', String(simId));
      const res = await fetch('/api/google-center/shopping-feed.xml', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) throw new Error('Erreur génération du flux XML Google Shopping.');
      const xml = await res.text();
      downloadTextFile(xml, 'google-shopping-feed.xml', 'application/xml');
      onToast('Flux XML Google Shopping téléchargé.');
    } catch (err: any) {
      onToast(err.message || 'Erreur téléchargement flux Shopping.', 'error');
    }
  };

  const completedStepsCount = (center?.state.completedSteps || []).length;
  const setupProgressPct = Math.round((completedStepsCount / GUIDE_STEPS.length) * 100);

  const auditStats = useMemo(() => {
    const rows = center?.productAudit || [];
    return {
      total: rows.length,
      recommended: rows.filter((r) => r.verdict === 'recommended').length,
      optimize: rows.filter((r) => r.verdict === 'optimize').length,
      lowMargin: rows.filter((r) => r.verdict === 'low_margin').length,
      forbidden: rows.filter((r) => r.verdict === 'forbidden_risk').length,
    };
  }, [center?.productAudit]);

  const filteredShoppingProducts = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    return (center?.productAudit || []).filter((p) => {
      if (shopFilter !== 'all' && p.verdict !== shopFilter) return false;
      if (q && !`${p.name} ${p.sku} ${p.ean13} ${p.categoryName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [center?.productAudit, shopFilter, shopSearch]);

  if (loading && !center) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
        Chargement du Centre Google ADS, Shopping & Search Console...
      </div>
    );
  }

  const m = center?.metricsSummary;
  const newsDigest = center?.state?.lastNewsDigest || {};

  return (
    <div className="space-y-5">
      {/* En-tête allégé de la Centrale Google (1 ligne + liens directs) */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-slate-900 min-w-0 truncate">
            Module : Centre Google ADS — Coaching IA, Campagnes, Shopping & Search Console{' '}
            <span className="font-mono text-xs font-normal text-slate-500">v2.2.0</span>{' '}
            <span className="text-slate-400">·</span>{' '}
            <span className="text-xs font-semibold text-emerald-700">Module actif</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="https://ads.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Ouvrir Google Ads</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://merchants.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Merchant Center</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://search.google.com/search-console"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Search Console</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Bandeau KPI synthétique */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
          <div>
            <div className="text-[11px] text-slate-500">Progression Guide Setup</div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {completedStepsCount}/{GUIDE_STEPS.length} ({setupProgressPct}%)
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Produits prêts Shopping</div>
            <div className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
              {auditStats.recommended} / {auditStats.total}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Budget actif / mois est.</div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatEur(m?.estimatedMonthlyBudgetEur || 0)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">ROAS Global suivi</div>
            <div className="text-base font-bold font-mono tabular-nums text-blue-700 mt-0.5">
              {m?.globalRoas ? `${m.globalRoas.toFixed(2)}×` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Paiements Google à prévoir</div>
            <div className="text-base font-bold font-mono tabular-nums text-amber-700 mt-0.5">
              {formatEur(m?.totalDueEur || 0)}
            </div>
          </div>
        </div>

        {/* Navigation interne des 6 pôles du Centre Google ADS */}
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          {(
            [
              ['coach', 'Coach IA & Objectifs', <Target className="w-3.5 h-3.5" key="i1" />],
              ['guide', `Guide Visuel Pas-à-Pas (${completedStepsCount}/${GUIDE_STEPS.length})`, <BookOpen className="w-3.5 h-3.5" key="i2" />],
              ['campaigns', `Campagnes & Paiements (${center?.campaigns.length || 0})`, <CreditCard className="w-3.5 h-3.5" key="i3" />],
              ['shopping', `Google Shopping (${auditStats.recommended} prêts)`, <ShoppingBag className="w-3.5 h-3.5" key="i4" />],
              ['webmaster', 'Webmaster & Sitemap', <Globe className="w-3.5 h-3.5" key="i5" />],
              ['updates', 'Veille MAJ Google (Live)', <Sparkles className="w-3.5 h-3.5" key="i6" />],
            ] as [CenterSubTab, string, React.ReactNode][]
          ).map(([key, label, icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subTab === key
                  ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ================================================================= */}
      {/* SOUS-ONGLET 1 : STUDIO COMPLET COACH IA & OBJECTIFS GOOGLE ADS    */}
      {/* ================================================================= */}
      {subTab === 'coach' && (
        <div className="space-y-5">
          {/* Barre de profils rapides & synchronisation boutique */}
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-700 mr-1">Profils rapides :</span>
              <button
                type="button"
                onClick={() => applyGoalPreset('prudent')}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-800 font-medium cursor-pointer"
              >
                Démarrage prudent (12€/j)
              </button>
              <button
                type="button"
                onClick={() => applyGoalPreset('croissance')}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-800 font-medium cursor-pointer"
              >
                Croissance rentable (35€/j)
              </button>
              <button
                type="button"
                onClick={() => applyGoalPreset('scaling')}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-800 font-medium cursor-pointer"
              >
                Accélération PMax (85€/j)
              </button>
              <button
                type="button"
                onClick={() => applyGoalPreset('destockage')}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-800 font-medium cursor-pointer"
              >
                Relance paniers / Promo (20€/j)
              </button>
            </div>
            <button
              type="button"
              onClick={autofillFromStoreStats}
              className="px-3 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Remplir depuis mes vraies stats boutique</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Colonne gauche : Formulaire complet d'objectifs & coûts réels */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">1. Vos objectifs & paramètres réels</h3>
                <button
                  type="button"
                  onClick={() => setShowAdvancedParams((v) => !v)}
                  className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  {showAdvancedParams ? 'Masquer options avancées' : 'Afficher options avancées'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Objectif prioritaire</label>
                  <select
                    value={goalForm.objective}
                    onChange={(e) => setGoalForm({ ...goalForm, objective: e.target.value as any })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="rentabilite_roas">Rentabilité maximale (ROAS)</option>
                    <option value="ventes_volume">Volume de ventes & parts de marché</option>
                    <option value="lancement_produits">Lancement nouveaux produits</option>
                    <option value="remarketing_paniers">Relance paniers & visiteurs chauds</option>
                    <option value="notoriete_trafic">Trafic qualifié & notoriété</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Votre niveau Google Ads</label>
                  <select
                    value={goalForm.experienceLevel}
                    onChange={(e) => setGoalForm({ ...goalForm, experienceLevel: e.target.value as any })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="debutant">Débutant (guidé pas-à-pas)</option>
                    <option value="intermediaire">Intermédiaire (optimisation ROAS)</option>
                    <option value="avance">Avancé (scaling & enchères)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Objectif commandes / mois</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={goalForm.targetOrdersPerMonth}
                    onChange={(e) =>
                      setGoalForm({ ...goalForm, targetOrdersPerMonth: Math.max(1, Number(e.target.value || 1)) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Panier moyen TTC (€)</label>
                  <input
                    type="number"
                    min={5}
                    max={50000}
                    value={goalForm.avgBasketEur}
                    onChange={(e) =>
                      setGoalForm({ ...goalForm, avgBasketEur: Math.max(5, Number(e.target.value || 5)) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Budget pub / jour (€)</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={goalForm.dailyBudgetEur}
                    onChange={(e) =>
                      setGoalForm({ ...goalForm, dailyBudgetEur: Math.max(1, Number(e.target.value || 1)) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Marge brute moyenne (%)</label>
                  <input
                    type="number"
                    min={5}
                    max={95}
                    value={goalForm.avgMarginPct}
                    onChange={(e) =>
                      setGoalForm({ ...goalForm, avgMarginPct: Math.max(5, Math.min(95, Number(e.target.value || 30))) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Type de campagne</label>
                  <select
                    value={goalForm.campaignType}
                    onChange={(e) => setGoalForm({ ...goalForm, campaignType: e.target.value as any })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="mixte">Mixte (Shopping + Search recommandé)</option>
                    <option value="shopping">Google Shopping Standard</option>
                    <option value="pmax">Performance Max (PMax)</option>
                    <option value="search">Réseau de Recherche (Search)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Catégorie ciblée</label>
                  <select
                    value={goalForm.categoryId ?? ''}
                    onChange={(e) =>
                      setGoalForm({ ...goalForm, categoryId: e.target.value ? Number(e.target.value) : null })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Tout le catalogue</option>
                    {(data.categories || []).map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {showAdvancedParams && (
                <div className="pt-3 border-t border-slate-200 space-y-3 text-xs">
                  <div className="font-bold text-slate-800">Coûts réels & hypothèses de simulation</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Port / cmd (€)</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={200}
                        value={goalForm.shippingCostEur}
                        onChange={(e) => setGoalForm({ ...goalForm, shippingCostEur: Math.max(0, Number(e.target.value || 0)) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Frais CB (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={15}
                        value={goalForm.paymentFeePct}
                        onChange={(e) => setGoalForm({ ...goalForm, paymentFeePct: Math.max(0, Number(e.target.value || 0)) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Retours (%)</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={40}
                        value={goalForm.returnRatePct}
                        onChange={(e) => setGoalForm({ ...goalForm, returnRatePct: Math.max(0, Number(e.target.value || 0)) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">TVA (%)</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={30}
                        value={goalForm.vatRatePct}
                        onChange={(e) => setGoalForm({ ...goalForm, vatRatePct: Math.max(0, Number(e.target.value || 0)) })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Curseurs temps réel CVR, CPC, LTV */}
                  <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-md p-3">
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                        <span>Taux de conversion estimé (CVR)</span>
                        <span className="font-mono text-blue-700">{goalForm.conversionRatePct.toFixed(1)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={6}
                        step={0.1}
                        value={goalForm.conversionRatePct}
                        onChange={(e) => setGoalForm({ ...goalForm, conversionRatePct: Number(e.target.value) })}
                        className="w-full accent-blue-700"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                        <span>Coût par clic moyen estimé (CPC)</span>
                        <span className="font-mono text-blue-700">{goalForm.customCpcEur.toFixed(2)} €</span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={2.5}
                        step={0.05}
                        value={goalForm.customCpcEur}
                        onChange={(e) => setGoalForm({ ...goalForm, customCpcEur: Number(e.target.value) })}
                        className="w-full accent-blue-700"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                        <span>Réachat client sur 12 mois (LTV)</span>
                        <span className="font-mono text-blue-700">{goalForm.repeatRate.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={3}
                        step={0.05}
                        value={goalForm.repeatRate}
                        onChange={(e) => setGoalForm({ ...goalForm, repeatRate: Number(e.target.value) })}
                        className="w-full accent-blue-700"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Zone géo</label>
                      <input
                        type="text"
                        value={goalForm.country}
                        onChange={(e) => setGoalForm({ ...goalForm, country: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Concurrence</label>
                      <select
                        value={goalForm.competitionLevel}
                        onChange={(e) => setGoalForm({ ...goalForm, competitionLevel: e.target.value as any })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="faible">Faible (niche)</option>
                        <option value="moyenne">Moyenne</option>
                        <option value="forte">Forte (très disputée)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Appareils</label>
                      <select
                        value={goalForm.deviceFocus}
                        onChange={(e) => setGoalForm({ ...goalForm, deviceFocus: e.target.value as any })}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="tous">Mobile + PC</option>
                        <option value="mobile_first">Priorité Mobile</option>
                        <option value="desktop_first">Priorité PC</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className="text-xs">
                <label className="block font-semibold text-slate-700 mb-1">
                  Votre niche, arguments ou contraintes (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={goalForm.sectorNotes}
                  onChange={(e) => setGoalForm({ ...goalForm, sectorNotes: e.target.value })}
                  placeholder="Ex: Livraison 48h France, SAV français, paiement 4× sans frais, produits exclusifs..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <button
                type="button"
                disabled={coachLoading || !canWrite}
                onClick={runAiCoach}
                className="w-full py-2.5 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {coachLoading
                    ? 'Calcul du plan 90 jours, enchères, mots-clés & Stop-Loss...'
                    : 'Générer mon Plan Stratégique Complet IA (90 jours + Stop-Loss)'}
                </span>
              </button>
            </div>

            {/* Colonne droite : Simulateur 3 Scénarios & Rentabilité réelle */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    2. Simulateur de rentabilité réelle & 3 Scénarios
                  </h3>
                  <p className="text-xs text-slate-500">
                    Inclut TVA ({goalForm.vatRatePct}%), port ({formatEur(goalForm.shippingCostEur)}), frais bancaires ({goalForm.paymentFeePct}%) et retours ({goalForm.returnRatePct}%).
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded ${
                    liveMath.quickStatus === 'jouable'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : liveMath.quickStatus === 'ambitieux'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {liveMath.quickStatus === 'jouable'
                    ? 'Équation rentable & jouable'
                    : liveMath.quickStatus === 'ambitieux'
                      ? 'Objectif tendu (ajustements conseillés)'
                      : 'Alerte : risque de perte en l’état'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Marge nette / cmd (CPA Max)</div>
                  <div className={`text-base font-bold font-mono tabular-nums mt-0.5 ${liveMath.marginPerOrder > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {formatEur(liveMath.marginPerOrder)}
                  </div>
                  <div className="text-[10px] text-slate-500">LTV : {formatEur(liveMath.ltvMarginPerCustomer)}</div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">ROAS seuil zéro perte</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {liveMath.breakEvenRoas.toFixed(2)}×
                  </div>
                  <div className="text-[10px] text-slate-500">Cible : {(liveMath.breakEvenRoas + 0.8).toFixed(2)}×</div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Budget/j pour {goalForm.targetOrdersPerMonth} cmd</div>
                  <div className="text-base font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                    {formatEur(liveMath.neededDailyBudget)}/j
                  </div>
                  <div className="text-[10px] text-slate-500">Actuel : {formatEur(goalForm.dailyBudgetEur)}/j</div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Bénéfice net / mois (LTV)</div>
                  <div className={`text-base font-bold font-mono tabular-nums mt-0.5 ${liveMath.estNetProfitLtv >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {liveMath.estNetProfitLtv >= 0 ? '+' : ''}
                    {formatEur(liveMath.estNetProfitLtv)}
                  </div>
                  <div className="text-[10px] text-slate-500">Mois 1 : {liveMath.estNetProfit >= 0 ? '+' : ''}{formatEur(liveMath.estNetProfit)}</div>
                </div>
              </div>

              {/* Tableau comparatif 3 Scénarios */}
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold">Scénario ({formatEur(liveMath.monthlyBudget)}/mois)</th>
                      <th className="text-right px-2.5 py-2 font-semibold">CPC</th>
                      <th className="text-right px-2.5 py-2 font-semibold">CVR</th>
                      <th className="text-right px-2.5 py-2 font-semibold">Clics</th>
                      <th className="text-right px-2.5 py-2 font-semibold">Cmd</th>
                      <th className="text-right px-2.5 py-2 font-semibold">CA TTC</th>
                      <th className="text-right px-2.5 py-2 font-semibold">ROAS</th>
                      <th className="text-right px-3 py-2 font-semibold">Net M1 / LTV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {[
                      { key: 'pessimiste', sc: liveMath.scenarios.pessimiste, rowCls: 'bg-rose-50/30' },
                      { key: 'realiste', sc: liveMath.scenarios.realiste, rowCls: 'bg-blue-50/40 font-semibold' },
                      { key: 'optimiste', sc: liveMath.scenarios.optimiste, rowCls: 'bg-emerald-50/30' },
                    ].map(({ key, sc, rowCls }) => (
                      <tr key={key} className={rowCls}>
                        <td className="px-3 py-2 font-sans font-semibold text-slate-900">{sc.label}</td>
                        <td className="px-2.5 py-2 text-right">{sc.cpc.toFixed(2)}€</td>
                        <td className="px-2.5 py-2 text-right">{sc.cvrPct.toFixed(1)}%</td>
                        <td className="px-2.5 py-2 text-right">{sc.clicks.toLocaleString('fr-FR')}</td>
                        <td className="px-2.5 py-2 text-right text-blue-700">{sc.orders}</td>
                        <td className="px-2.5 py-2 text-right">{formatEur(sc.revenue)}</td>
                        <td className="px-2.5 py-2 text-right">{sc.roas.toFixed(2)}×</td>
                        <td className="px-3 py-2 text-right">
                          <span className={sc.netM1 >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                            {sc.netM1 >= 0 ? '+' : ''}{formatEur(sc.netM1)}
                          </span>
                          <span className="text-slate-400"> / </span>
                          <span className={sc.netLtv >= 0 ? 'text-emerald-800' : 'text-rose-700'}>
                            {sc.netLtv >= 0 ? '+' : ''}{formatEur(sc.netLtv)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {liveMath.quickStatus !== 'jouable' && (
                <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <strong>Conseil immédiat :</strong> Avec vos coûts réels, votre marge nette disponible par commande est de{' '}
                  <strong>{formatEur(liveMath.marginPerOrder)}</strong>. Pour sécuriser la rentabilité, visez un budget de{' '}
                  <strong>{formatEur(liveMath.neededDailyBudget)}/j</strong> ou concentrez Google Shopping sur vos articles à marge &gt; 20 € nets.
                </div>
              )}

              {/* Chat interactif Questions-Réponses Coach IA Google Ads */}
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                    <span>Poser une question directe au Coach IA Google Ads</span>
                  </div>
                  {coachChat.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCoachChat([])}
                      className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Effacer
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Comment baisser mon CPC rapidement ?',
                    'Pourquoi des produits sont refusés sur Shopping ?',
                    'Quand passer en Performance Max ?',
                    'Comment éviter les clics inutiles ?',
                    'Comment configurer le suivi conversions ?',
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={coachAsking}
                      onClick={() => askCoachQuestion(q)}
                      className="px-2 py-1 text-[11px] rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700 cursor-pointer disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
                {coachChat.length > 0 && (
                  <div className="max-h-60 overflow-y-auto space-y-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
                    {coachChat.map((msg, i) => (
                      <div
                        key={i}
                        className={`p-2.5 rounded-md whitespace-pre-line leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-blue-700 text-white ml-8'
                            : 'bg-white border border-slate-200 text-slate-800 mr-4'
                        }`}
                      >
                        {msg.text}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={coachQuestion}
                    onChange={(e) => setCoachQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void askCoachQuestion();
                      }
                    }}
                    placeholder="Posez n’importe quelle question sur vos campagnes, enchères, Merchant Center..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    disabled={coachAsking || coachQuestion.trim().length < 3}
                    onClick={() => askCoachQuestion()}
                    className="px-3.5 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {coachAsking ? 'Réponse...' : 'Demander'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Résultat complet du Coach IA (Plan 90 jours, Budget Split, Stop-Loss, Enchères, Audiences, Annonces, Extensions) */}
          {coachResult?.coaching && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-14 h-14 rounded-lg border flex flex-col items-center justify-center shrink-0 font-mono ${
                      (coachResult.coaching.scoreFaisabilite ?? 70) >= 70
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : (coachResult.coaching.scoreFaisabilite ?? 70) >= 45
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-rose-50 border-rose-300 text-rose-800'
                    }`}
                  >
                    <span className="text-lg font-extrabold leading-none">
                      {Math.round(coachResult.coaching.scoreFaisabilite ?? 70)}
                    </span>
                    <span className="text-[10px]">/100</span>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Plan stratégique personnalisé basé sur votre catalogue réel</div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">
                      {coachResult.coaching.verdictTitle || 'Plan d’action Google Ads sur mesure'}
                    </h3>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={exportCoachPlanMarkdown}
                    className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exporter le plan (.md)</span>
                  </button>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={openCreateCampaignFromCoach}
                      className="px-4 py-2 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Créer cette campagne en brouillon</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Analyse, Budget & Structure */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
                <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-900">Verdict honnête & faisabilité</div>
                  <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                    {coachResult.coaching.honestAnalysis}
                  </p>
                </div>
                <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-900">Stratégie budget & paliers</div>
                  <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                    {coachResult.coaching.budgetAdvice}
                  </p>
                </div>
                <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-900">Structure de campagne recommandée</div>
                  <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                    {coachResult.coaching.recommendedCampaignStructure}
                  </p>
                </div>
              </div>

              {/* Répartition budgétaire + Stratégie d'enchères */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-slate-100 text-xs">
                {(coachResult.coaching.budgetSplit || []).length > 0 && (
                  <div className="lg:col-span-7 space-y-2.5">
                    <div className="font-bold text-slate-900">
                      Répartition budgétaire recommandée ({formatEur(goalForm.dailyBudgetEur)}/jour)
                    </div>
                    <div className="space-y-2">
                      {(coachResult.coaching.budgetSplit || []).map((b, idx) => (
                        <div key={idx} className="p-2.5 rounded-md border border-slate-200 bg-slate-50/60 space-y-1">
                          <div className="flex items-center justify-between font-semibold text-slate-900">
                            <span>{b.canal}</span>
                            <span className="font-mono text-blue-700">
                              {b.pourcentage}% · {formatEur(b.budgetJourEur)}/j
                            </span>
                          </div>
                          <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full"
                              style={{ width: `${Math.min(100, Math.max(4, Number(b.pourcentage || 0)))}%` }}
                            />
                          </div>
                          <div className="text-[11px] text-slate-600">{b.objectif}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {coachResult.coaching.biddingStrategy && (
                  <div className="lg:col-span-5 space-y-2.5">
                    <div className="font-bold text-slate-900">Stratégie d’enchères évolutive</div>
                    <div className="p-3.5 rounded-md border border-blue-200 bg-blue-50/40 space-y-2.5">
                      <div>
                        <div className="text-[11px] font-bold text-blue-900">Au lancement (0 à 30 ventes/mois)</div>
                        <div className="text-slate-700 mt-0.5">{coachResult.coaching.biddingStrategy.depart}</div>
                      </div>
                      <div className="pt-2 border-t border-blue-200/70">
                        <div className="text-[11px] font-bold text-emerald-900">Après 30 conversions/mois</div>
                        <div className="text-slate-700 mt-0.5">{coachResult.coaching.biddingStrategy.apres30Conversions}</div>
                      </div>
                      {coachResult.coaching.biddingStrategy.conseilEnchere && (
                        <div className="pt-2 border-t border-blue-200/70 text-[11px] text-slate-600">
                          {coachResult.coaching.biddingStrategy.conseilEnchere}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Feuille de route 90 jours */}
              {(coachResult.coaching.plan90Jours || []).length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-blue-700" />
                    <span>Feuille de route opérationnelle sur 90 jours</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                    {(coachResult.coaching.plan90Jours || []).map((ph, idx) => (
                      <div key={idx} className="p-3 rounded-md border border-slate-200 bg-slate-50/50 space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900">{ph.phase}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                            {ph.periode}
                          </span>
                        </div>
                        <div className="text-slate-700 font-medium">{ph.objectif}</div>
                        <ul className="space-y-1 text-[11px] text-slate-600 list-disc pl-4">
                          {(ph.actions || []).map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                        <div className="pt-1.5 border-t border-slate-200 text-[11px] font-semibold text-emerald-800">
                          KPI cible : {ph.kpiCible}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Règles Stop-Loss (Coupe-circuit anti-perte) */}
              {(coachResult.coaching.stopLossRules || []).length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs">
                  <div className="font-bold text-rose-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Règles Stop-Loss (Coupe-circuit pour ne jamais brûler de budget)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(coachResult.coaching.stopLossRules || []).map((rule, idx) => (
                      <div key={idx} className="p-3 rounded-md border border-rose-200 bg-rose-50/40 space-y-1">
                        <div className="font-bold text-rose-950">SI : {rule.declencheur}</div>
                        <div className="font-semibold text-slate-900">→ {rule.actionImmediate}</div>
                        <div className="text-[11px] text-slate-600">{rule.pourquoi}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Audiences & Checklist Fiche Produit + Angles Concurrentiels */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-4 border-t border-slate-100 text-xs">
                {coachResult.coaching.audienceTargeting && (
                  <div className="p-3.5 rounded-md border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-900">Audiences & Ciblage</div>
                    <div>
                      <div className="text-[11px] font-semibold text-emerald-800">Audiences chaudes (Remarketing)</div>
                      <ul className="list-disc pl-4 text-slate-700 space-y-0.5 mt-0.5">
                        {(coachResult.coaching.audienceTargeting.audiencesChaudes || []).map((a, i) => <li key={i}>{a}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-blue-800">Audiences froides intentionnistes</div>
                      <ul className="list-disc pl-4 text-slate-700 space-y-0.5 mt-0.5">
                        {(coachResult.coaching.audienceTargeting.audiencesFroides || []).map((a, i) => <li key={i}>{a}</li>)}
                      </ul>
                    </div>
                    {(coachResult.coaching.audienceTargeting.exclusions || []).length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold text-rose-800">À exclure</div>
                        <ul className="list-disc pl-4 text-slate-700 space-y-0.5 mt-0.5">
                          {(coachResult.coaching.audienceTargeting.exclusions || []).map((a, i) => <li key={i}>{a}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {(coachResult.coaching.landingPageChecklist || []).length > 0 && (
                  <div className="p-3.5 rounded-md border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-900">Checklist Fiche Produit (avant d’envoyer le trafic)</div>
                    <ul className="space-y-1.5 text-slate-700">
                      {(coachResult.coaching.landingPageChecklist || []).map((item, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(coachResult.coaching.competitorAngles || []).length > 0 && (
                  <div className="p-3.5 rounded-md border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-900">Angles différenciants face aux concurrents</div>
                    <ul className="space-y-1.5 text-slate-700 list-disc pl-4">
                      {(coachResult.coaching.competitorAngles || []).map((ang, i) => (
                        <li key={i}>{ang}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Produits à pousser vs Produits à éviter */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-4 border-t border-slate-100 text-xs">
                <div className="space-y-2">
                  <div className="font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Produits de votre catalogue à lancer en priorité</span>
                  </div>
                  <ul className="space-y-2">
                    {(coachResult.coaching.productsToPromote || []).map((item, idx) => (
                      <li key={idx} className="p-2.5 rounded-md bg-emerald-50/60 border border-emerald-200">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-slate-700 mt-0.5">{item.reason}</div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2">
                  <div className="font-bold text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Produits à éviter / ne pas mettre en pub maintenant</span>
                  </div>
                  <ul className="space-y-2">
                    {(coachResult.coaching.productsToAvoid || []).map((item, idx) => (
                      <li key={idx} className="p-2.5 rounded-md bg-rose-50/60 border border-rose-200">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-slate-700 mt-0.5">{item.reason}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Mots-clés positifs / négatifs + Textes d'annonces & Extensions */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-4 border-t border-slate-100 text-xs">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">Mots-clés d’achat conseillés</span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText((coachResult.coaching.keywordsPositive || []).join('\n'), 'Mots-clés positifs')
                      }
                      className="text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copier
                    </button>
                  </div>
                  <div className="p-3 rounded-md bg-slate-50 border border-slate-200 font-mono text-[11px] space-y-1 max-h-56 overflow-y-auto">
                    {(coachResult.coaching.keywordsPositive || []).map((kw, i) => (
                      <div key={i}>&quot;{kw}&quot;</div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">Mots-clés négatifs (à exclure J1)</span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText((coachResult.coaching.keywordsNegative || []).join('\n'), 'Mots-clés négatifs')
                      }
                      className="text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copier
                    </button>
                  </div>
                  <div className="p-3 rounded-md bg-rose-50/50 border border-rose-200 font-mono text-[11px] space-y-1 max-h-56 overflow-y-auto text-rose-900">
                    {(coachResult.coaching.keywordsNegative || []).map((kw, i) => (
                      <div key={i}>-{kw}</div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">Annonces & Extensions prêtes à copier</span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          [
                            '=== TITRES ===',
                            ...(coachResult.coaching.adHeadlines || []),
                            '=== DESCRIPTIONS ===',
                            ...(coachResult.coaching.adDescriptions || []),
                            '=== ACCROCHES ===',
                            ...(coachResult.coaching.adExtensions?.accroches || []),
                          ].join('\n'),
                          'Textes d’annonces'
                        )
                      }
                      className="text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copier tout
                    </button>
                  </div>
                  <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2 max-h-56 overflow-y-auto">
                    <div>
                      <div className="text-[10px] font-bold text-slate-500 mb-1">Titres (≤ 30 car.)</div>
                      {(coachResult.coaching.adHeadlines || []).map((h, i) => (
                        <div key={i} className="text-blue-800 font-semibold">
                          {h} <span className="text-[10px] text-slate-400 font-mono">({h.length})</span>
                        </div>
                      ))}
                    </div>
                    <div className="pt-1 border-t border-slate-200">
                      <div className="text-[10px] font-bold text-slate-500 mb-1">Descriptions (≤ 90 car.)</div>
                      {(coachResult.coaching.adDescriptions || []).map((d, i) => (
                        <div key={i} className="text-slate-700 mb-1">
                          {d}
                        </div>
                      ))}
                    </div>
                    {coachResult.coaching.adExtensions && (
                      <div className="pt-1 border-t border-slate-200 space-y-1">
                        {(coachResult.coaching.adExtensions.liensAnnexes || []).length > 0 && (
                          <div>
                            <div className="text-[10px] font-bold text-slate-500">Liens annexes</div>
                            <div className="text-slate-700">{(coachResult.coaching.adExtensions.liensAnnexes || []).join(' · ')}</div>
                          </div>
                        )}
                        {(coachResult.coaching.adExtensions.accroches || []).length > 0 && (
                          <div>
                            <div className="text-[10px] font-bold text-slate-500">Accroches</div>
                            <div className="text-slate-700">{(coachResult.coaching.adExtensions.accroches || []).join(' · ')}</div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Prochaines actions avec liens exacts Google */}
              {(coachResult.coaching.nextActions || []).length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs">
                  <div className="font-bold text-slate-900">Plan d’action immédiat (liens directs Google Ads)</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(coachResult.coaching.nextActions || []).map((act, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-md border border-slate-200 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            0{idx + 1}. {act.step}
                          </div>
                          <p className="text-slate-600 mt-1 leading-relaxed">{act.detail}</p>
                        </div>
                        <a
                          href={safeExternalHref(act.googleUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:underline font-semibold inline-flex items-center gap-1"
                        >
                          <span>Accéder dans Google</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SOUS-ONGLET 2 : GUIDE VISUEL PAS-À-PAS (IMAGES + LIENS DIRECTS)   */}
      {/* ================================================================= */}
      {subTab === 'guide' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                Parcours Visuel Débutant — 6 étapes pour lancer Google Ads, Shopping & Search Console sans erreur
              </h3>
              <p className="text-xs text-slate-500">
                Cochez chaque étape au fur et à mesure : votre progression est sauvegardée dans votre ERP.
              </p>
            </div>
            <div className="flex items-center gap-3 min-w-[220px]">
              <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                <div
                  className="h-full bg-blue-700 transition-all"
                  style={{ width: `${setupProgressPct}%` }}
                />
              </div>
              <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
                {setupProgressPct}%
              </span>
            </div>
          </div>

          <div className="space-y-5">
            {GUIDE_STEPS.map((st) => {
              const isDone = (center?.state.completedSteps || []).includes(st.id);
              return (
                <article
                  key={st.id}
                  className={`bg-white border rounded-lg overflow-hidden ${
                    isDone ? 'border-emerald-300' : 'border-slate-200'
                  }`}
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                    {/* Visuel pédagogique 16:9 */}
                    <div className="lg:col-span-5 bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 flex items-center justify-center overflow-hidden">
                      <img
                        src={st.imageUrl}
                        alt={st.imageAlt}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover min-h-[220px]"
                      />
                    </div>

                    {/* Explication étape par étape + Checklist + Lien Google */}
                    <div className="lg:col-span-7 p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="text-xs font-mono font-semibold text-blue-700">
                              Étape {st.num} / 06
                            </div>
                            <h4 className="text-base font-bold text-slate-900 mt-0.5">{st.title}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">{st.subtitle}</p>
                          </div>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => toggleGuideStep(st.id)}
                            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                              isDone
                                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isDone ? 'Étape validée' : 'Marquer comme faite'}</span>
                          </button>
                        </div>

                        <p className="text-xs text-slate-700 leading-relaxed">{st.explanation}</p>

                        <ul className="space-y-1.5 text-xs text-slate-800">
                          {st.checklist.map((item, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="font-mono text-blue-700 font-bold">·</span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>

                        <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700">
                          <strong className="text-slate-900">Conseil pratique : </strong>
                          {st.noviceTip}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <span className="text-[11px] font-mono text-slate-500 truncate max-w-md">
                          {st.googleUrl}
                        </span>
                        <a
                          href={st.googleUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <span>{st.googleCta}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SOUS-ONGLET 3 : CAMPAGNES, PERFORMANCES & SUIVI PAIEMENTS GOOGLE  */}
      {/* ================================================================= */}
      {subTab === 'campaigns' && (
        <div className="space-y-5">
          {/* Section Campagnes */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Suivi de vos campagnes Google Ads & Shopping
                </h3>
                <p className="text-xs text-slate-500">
                  Pilotez vos budgets, saisissez vos résultats hebdomadaires et recevez un verdict automatique de rentabilité.
                </p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() =>
                    setCampaignModal({
                      open: true,
                      editingId: null,
                      name: '',
                      campaignType: 'shopping',
                      status: 'draft',
                      dailyBudgetEur: 20,
                      targetOrdersPerMonth: 30,
                      targetAvgBasketEur: 65,
                      targetRoas: 3.5,
                      productIds: [],
                      keywordsText: '',
                      negativeKeywordsText: 'gratuit\noccasion\nleboncoin\nnotice pdf\navis',
                      impressions: 0,
                      clicks: 0,
                      costEur: 0,
                      conversions: 0,
                      revenueEur: 0,
                      googleCampaignId: '',
                      notes: '',
                    })
                  }
                  className="px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouvelle campagne</span>
                </button>
              )}
            </div>

            {(center?.campaigns || []).length === 0 ? (
              <div className="p-8 text-center border border-slate-200 rounded-md text-xs text-slate-500 space-y-2">
                <div>Aucune campagne Google Ads enregistrée pour le moment.</div>
                <div>Utilisez le Coach IA ou cliquez sur « Nouvelle campagne » pour préparer votre première campagne.</div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                      <th className="py-2.5 pr-3 font-semibold">Campagne</th>
                      <th className="py-2.5 px-2 font-semibold">Statut</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Budget/j</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Clics</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Dépensé</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Ventes</th>
                      <th className="py-2.5 px-2 font-semibold text-right">CA généré</th>
                      <th className="py-2.5 px-2 font-semibold text-right">ROAS / Verdict</th>
                      <th className="py-2.5 pl-2 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(center?.campaigns || []).map((c) => {
                      const roas = c.costEur > 0 ? c.revenueEur / c.costEur : 0;
                      const verdictLabel =
                        c.costEur === 0
                          ? 'En préparation'
                          : roas >= c.targetRoas
                            ? 'Rentable (+15% budget possible)'
                            : roas >= c.targetRoas * 0.7
                              ? 'À optimiser (mots-clés négatifs)'
                              : 'Alerte : sous-performante';
                      const verdictColor =
                        c.costEur === 0
                          ? 'text-slate-500'
                          : roas >= c.targetRoas
                            ? 'text-emerald-700 font-semibold'
                            : roas >= c.targetRoas * 0.7
                              ? 'text-amber-700 font-semibold'
                              : 'text-rose-700 font-semibold';

                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-slate-900">{c.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {c.campaignType.toUpperCase()} · {c.productIds.length} produit(s) · {c.keywords.length} mots-clés
                            </div>
                          </td>
                          <td className="py-3 px-2 font-medium text-slate-700">
                            {c.status === 'active'
                              ? 'Active'
                              : c.status === 'paused'
                                ? 'En pause'
                                : c.status === 'ended'
                                  ? 'Terminée'
                                  : 'Brouillon'}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums">
                            {formatEur(c.dailyBudgetEur)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums">
                            {c.clicks.toLocaleString('fr-FR')}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums">
                            {formatEur(c.costEur)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold">
                            {c.conversions}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                            {formatEur(c.revenueEur)}
                          </td>
                          <td className="py-3 px-2 text-right">
                            <div className="font-mono tabular-nums font-bold text-slate-900">
                              {roas > 0 ? `${roas.toFixed(2)}×` : '—'}
                            </div>
                            <div className={`text-[11px] ${verdictColor}`}>{verdictLabel}</div>
                          </td>
                          <td className="py-3 pl-2 text-right whitespace-nowrap">
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCampaignModal({
                                    open: true,
                                    editingId: c.id,
                                    name: c.name,
                                    campaignType: c.campaignType,
                                    status: c.status,
                                    dailyBudgetEur: c.dailyBudgetEur,
                                    targetOrdersPerMonth: c.targetOrdersPerMonth,
                                    targetAvgBasketEur: c.targetAvgBasketEur,
                                    targetRoas: c.targetRoas,
                                    productIds: c.productIds || [],
                                    keywordsText: (c.keywords || []).join('\n'),
                                    negativeKeywordsText: (c.negativeKeywords || []).join('\n'),
                                    impressions: c.impressions,
                                    clicks: c.clicks,
                                    costEur: c.costEur,
                                    conversions: c.conversions,
                                    revenueEur: c.revenueEur,
                                    googleCampaignId: c.googleCampaignId || '',
                                    notes: c.notes || '',
                                  })
                                }
                                className="p-1.5 text-slate-600 hover:text-blue-700 cursor-pointer"
                                title="Modifier & saisir stats"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  requestDelete({
                                    title: 'Supprimer cette campagne Google Ads ?',
                                    itemName: c.name,
                                    canDelete,
                                    onConfirm: async () => {
                                      await apiFetch(`/api/google-center/campaigns/${c.id}`, {
                                        method: 'DELETE',
                                      });
                                      await loadCenter();
                                      onToast('Campagne supprimée.');
                                    },
                                  })
                                }
                                className="p-1.5 text-slate-500 hover:text-rose-700 cursor-pointer"
                                title="Supprimer"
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
            )}
          </div>

          {/* Section Paiements & Facturation Google Ads */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Paiements Google Ads à effectuer & Historique Facturation
                </h3>
                <p className="text-xs text-slate-500">
                  Suivez vos seuils de prélèvement automatique Google Ads, factures mensuelles et plafonds budgétaires.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="https://ads.google.com/aw/billing/summary"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>Facturation Google Ads</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentModal({
                        open: true,
                        label: `Prélèvement Google Ads — ${new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}`,
                        amountEur: 500,
                        dueDate: new Date().toISOString().slice(0, 10),
                        status: 'scheduled',
                        paymentMethod: 'CB Entreprise',
                        googleInvoiceRef: '',
                        billingThresholdEur: 500,
                        notes: '',
                      })
                    }
                    className="px-3.5 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter un paiement / seuil</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Total déjà payé à Google</div>
                <div className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                  {formatEur(m?.totalPaidEur || 0)}
                </div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Paiements à effectuer / programmés</div>
                <div className="text-base font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                  {formatEur(m?.totalDueEur || 0)}
                </div>
              </div>
              <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Plafond mensuel de sécurité configuré</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {formatEur(center?.state.monthlyBudgetCapEur || 900)}
                </div>
              </div>
            </div>

            {(center?.payments || []).length === 0 ? (
              <div className="p-6 text-center border border-slate-200 rounded-md text-xs text-slate-500">
                Aucun paiement ou seuil de facturation Google Ads enregistré pour le moment.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Libellé / Réf. Facture</th>
                      <th className="py-2 px-2 font-semibold">Échéance</th>
                      <th className="py-2 px-2 font-semibold">Moyen</th>
                      <th className="py-2 px-2 font-semibold text-right">Montant</th>
                      <th className="py-2 px-2 font-semibold">Statut</th>
                      <th className="py-2 pl-2 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(center?.payments || []).map((pay) => (
                      <tr key={pay.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900">{pay.label}</div>
                          {pay.googleInvoiceRef && (
                            <div className="text-[11px] font-mono text-slate-500">
                              Réf : {pay.googleInvoiceRef}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-slate-600">
                          {formatDateFr(pay.dueDate)}
                        </td>
                        <td className="py-2.5 px-2 text-slate-700">{pay.paymentMethod}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatEur(pay.amountEur)}
                        </td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`text-xs font-semibold ${
                              pay.status === 'paid'
                                ? 'text-emerald-700'
                                : pay.status === 'overdue'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {pay.status === 'paid'
                              ? `Payé${pay.paidAt ? ` (${formatDateFr(pay.paidAt)})` : ''}`
                              : pay.status === 'overdue'
                                ? 'En retard'
                                : pay.status === 'scheduled'
                                  ? 'Programmé'
                                  : 'À payer'}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          {canWrite && pay.status !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => markPaymentPaid(pay)}
                              className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold mr-1.5 cursor-pointer"
                            >
                              Marquer payé
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer cette ligne de paiement Google Ads ?',
                                  itemName: pay.label,
                                  canDelete,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/google-center/payments/${pay.id}`, {
                                      method: 'DELETE',
                                    });
                                    await loadCenter();
                                    onToast('Paiement supprimé.');
                                  },
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SOUS-ONGLET 4 : GOOGLE SHOPPING & AUDIT PRODUITS AUTORISÉS/RISQUE */}
      {/* ================================================================= */}
      {subTab === 'shopping' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Audit Google Shopping & Contrôle Produits Autorisés / Interdits
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chaque produit de votre catalogue est contrôlé selon les règles Google Merchant Center (image, EAN-13,
                titre, stock, marge suffisante pour payer le clic, détection de produits interdits ou restreints).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadShoppingFeedXml}
                className="px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger Flux XML Merchant Center</span>
              </button>
              <a
                href="https://merchants.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Merchant Center</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Filtres Shopping */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['all', `Tous (${auditStats.total})`],
                  ['recommended', `Recommandés (${auditStats.recommended})`],
                  ['optimize', `À optimiser (${auditStats.optimize})`],
                  ['low_margin', `Marge serrée (${auditStats.lowMargin})`],
                  ['forbidden_risk', `Risque interdit (${auditStats.forbidden})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setShopFilter(k)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    shopFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={shopSearch}
                onChange={(e) => setShopSearch(e.target.value)}
                placeholder="Filtrer par produit, SKU, EAN..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="py-2.5 pr-3 font-semibold">Produit</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Prix TTC / Marge</th>
                  <th className="py-2.5 px-2 font-semibold text-right">CPA Max / CPC conseillé</th>
                  <th className="py-2.5 px-2 font-semibold">Diagnostic Google Shopping</th>
                  <th className="py-2.5 pl-2 font-semibold text-right">Flux Shopping</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredShoppingProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        {p.coverUrl ? (
                          <img
                            src={p.coverUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                            <ShoppingBag className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate max-w-xs">{p.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {p.sku} · {p.ean13 ? `EAN ${p.ean13}` : 'Sans EAN'} · Stock {p.stockTotal}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900">{formatEur(p.salePriceTtc)}</div>
                      <div className={p.marginAmount >= 12 ? 'text-emerald-700' : 'text-amber-700'}>
                        +{formatEur(p.marginAmount)} ({p.marginPercent.toFixed(0)}%)
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      <div className="text-slate-900">CPA ≤ {formatEur(p.breakEvenCpaEur)}</div>
                      <div className="text-[11px] text-slate-500">CPC ≤ {formatEur(p.recommendedMaxCpcEur)}</div>
                    </td>
                    <td className="py-3 px-2 max-w-md">
                      <div className="flex items-center gap-1.5 font-semibold">
                        {p.verdict === 'recommended' && (
                          <span className="text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Recommandé ({p.score}/100)
                          </span>
                        )}
                        {p.verdict === 'optimize' && (
                          <span className="text-amber-700 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" /> À optimiser ({p.score}/100)
                          </span>
                        )}
                        {p.verdict === 'low_margin' && (
                          <span className="text-amber-700 inline-flex items-center gap-1">
                            <TrendingUp className="w-3.5 h-3.5" /> Marge trop juste ({p.score}/100)
                          </span>
                        )}
                        {p.verdict === 'forbidden_risk' && (
                          <span className="text-rose-700 inline-flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" /> Risque interdit Google
                          </span>
                        )}
                      </div>
                      {p.issues.map((msg, i) => (
                        <div key={`i-${i}`} className="text-[11px] text-rose-700 mt-0.5">
                          · {msg}
                        </div>
                      ))}
                      {p.warnings.map((msg, i) => (
                        <div key={`w-${i}`} className="text-[11px] text-amber-800 mt-0.5">
                          · {msg}
                        </div>
                      ))}
                    </td>
                    <td className="py-3 pl-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!canWrite || p.verdict === 'forbidden_risk'}
                        onClick={() => toggleProductShoppingExclusion(p.id)}
                        className={`px-3 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                          p.verdict === 'forbidden_risk' || p.excludedFromShopping
                            ? 'bg-slate-100 text-slate-600 border border-slate-300 hover:bg-slate-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {p.verdict === 'forbidden_risk'
                          ? 'Bloqué auto'
                          : p.excludedFromShopping
                            ? 'Exclu (Réinclure)'
                            : 'Inclus dans flux'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SOUS-ONGLET 5 : GOOGLE SEARCH CONSOLE (WEBMASTER) & SITEMAP XML   */}
      {/* ================================================================= */}
      {subTab === 'webmaster' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Paramètres Google Ads / Merchant / Search Console */}
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3.5 text-xs"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Identifiants & Sécurité Google (Ads, Merchant & Search Console)
              </h3>
              <p className="text-slate-500 mt-0.5">
                Centralisez tous vos identifiants Google officiels et vos garde-fous européens.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Domaine / Propriété Search Console
              </label>
              <input
                type="url"
                value={configForm.searchConsoleProperty}
                onChange={(e) => setConfigForm({ ...configForm, searchConsoleProperty: e.target.value })}
                placeholder="https://www.votreboutique.fr"
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ID Client Google Ads
                </label>
                <input
                  type="text"
                  value={configForm.googleAdsCustomerId}
                  onChange={(e) => setConfigForm({ ...configForm, googleAdsCustomerId: e.target.value })}
                  placeholder="123-456-7890"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ID Google Merchant Center
                </label>
                <input
                  type="text"
                  value={configForm.merchantCenterId}
                  onChange={(e) => setConfigForm({ ...configForm, merchantCenterId: e.target.value })}
                  placeholder="123456789"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Google Tag (AW- / G-)
                </label>
                <input
                  type="text"
                  value={configForm.googleTagId}
                  onChange={(e) => setConfigForm({ ...configForm, googleTagId: e.target.value })}
                  placeholder="AW-123456789"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Plafond budget mensuel (€)
                </label>
                <input
                  type="number"
                  min={0}
                  value={configForm.monthlyBudgetCapEur}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, monthlyBudgetCapEur: Number(e.target.value || 0) })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Code de vérification HTML Google Search Console
              </label>
              <input
                type="text"
                value={configForm.searchConsoleVerificationToken}
                onChange={(e) =>
                  setConfigForm({ ...configForm, searchConsoleVerificationToken: e.target.value })
                }
                placeholder="ex: AbCdEfGhIjKlMnOpQrStUvWxYz123456789"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
              {configForm.searchConsoleVerificationToken && (
                <div className="mt-1.5 p-2 rounded bg-slate-50 border border-slate-200 font-mono text-[10px] text-slate-600 break-all">
                  {`<meta name="google-site-verification" content="${configForm.searchConsoleVerificationToken}" />`}
                </div>
              )}
            </div>

            <label className="flex items-start gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.consentModeV2Enabled}
                onChange={(e) => setConfigForm({ ...configForm, consentModeV2Enabled: e.target.checked })}
                className="mt-0.5"
              />
              <span className="text-slate-700">
                <strong>Google Consent Mode v2 (RGPD Europe)</strong> activé pour respecter les exigences Google Ads
                en France et dans l’EEE.
              </span>
            </label>

            {canWrite && (
              <button
                type="submit"
                disabled={savingConfig}
                className="w-full py-2.5 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingConfig ? 'Enregistrement...' : 'Enregistrer la configuration Google'}</span>
              </button>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-1.5">
              <div className="font-bold text-slate-900">Outils officiels Webmaster Google</div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="https://search.google.com/search-console/sitemaps"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>Soumettre Sitemap</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <span className="text-slate-300">·</span>
                <a
                  href="https://search.google.com/test/rich-results"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>Test Résultats Enrichis</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <span className="text-slate-300">·</span>
                <a
                  href="https://pagespeed.web.dev/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>PageSpeed Insights</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </form>

          {/* Sitemap XML & Robots.txt en direct (Moteur natif unifié, 0 fournisseur exposé) */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Sitemap XML & Robots.txt générés en direct (Natif)
                </h3>
                <p className="text-slate-500">
                  {center?.sitemapPreview.totalUrls || 0} URL indexables : {center?.sitemapPreview.productsCount || 0}{' '}
                  produits · {center?.sitemapPreview.categoriesCount || 0} catégories ·{' '}
                  {center?.sitemapPreview.brandsCount || 0} marques · {center?.sitemapPreview.facetPagesCount || 0} facettes SEO ·{' '}
                  {center?.sitemapPreview.cmsCount || 0} CMS · {center?.sitemapPreview.imagesCount || 0} images
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(center?.sitemapPreview.xml || '', 'Sitemap XML')}
                  className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copier XML
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile(center?.sitemapPreview.xml || '', 'sitemap.xml')}
                  className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Télécharger sitemap.xml
                </button>
              </div>
            </div>

            {/* Lien Sitemap prêt à indiquer à Google Search Console + Garantie 0 fournisseur */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  Lien du Sitemap à indiquer dans Google Search Console :
                </span>
                <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  0 fournisseur exposé ({center?.sitemapPreview.suppliersProtectedCount ?? 0} masqués)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={
                    center?.sitemapPreview.sitemapUrl ||
                    `${(center?.sitemapPreview.baseDomain || window.location.origin).replace(/\/+$/, '')}/sitemap.xml`
                  }
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 font-mono text-[11px] font-semibold bg-white border border-slate-300 rounded"
                />
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      center?.sitemapPreview.sitemapUrl ||
                        `${(center?.sitemapPreview.baseDomain || window.location.origin).replace(/\/+$/, '')}/sitemap.xml`,
                      'Lien du Sitemap'
                    )
                  }
                  className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Copier le lien
                </button>
                <a
                  href={
                    configForm.searchConsoleProperty
                      ? `https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(configForm.searchConsoleProperty)}`
                      : 'https://search.google.com/search-console/sitemaps'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" /> Soumettre à Google
                </a>
              </div>
            </div>

            <pre className="p-3.5 rounded-md bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-64 overflow-y-auto leading-relaxed">
              {center?.sitemapPreview.xml}
            </pre>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">Fichier robots.txt recommandé (fournisseurs bloqués)</span>
                <button
                  type="button"
                  onClick={() => copyText(center?.sitemapPreview.robotsTxt || '', 'robots.txt')}
                  className="text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Copier robots.txt
                </button>
              </div>
              <pre className="p-3 rounded-md bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 overflow-x-auto">
                {center?.sitemapPreview.robotsTxt}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SOUS-ONGLET 6 : VEILLE LIVE MISES À JOUR GOOGLE & STANDARDS       */}
      {/* ================================================================= */}
      {subTab === 'updates' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl space-y-1">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                <span>Veille en direct : Mises à jour Google Ads, Merchant Center Next & Search Console</span>
              </h3>
              <p className="text-slate-600 leading-relaxed">
                Google fait évoluer régulièrement ses algorithmes (Performance Max, Consent Mode v2, politiques
                anti-fausse déclaration Merchant Center, Core Updates SEO). Cliquez ci-dessous pour interroger le web
                officiel Google en direct et obtenir un bulletin d’actions à jour.
              </p>
            </div>
            <button
              type="button"
              disabled={updatesLoading || !canWrite}
              onClick={runLiveGoogleUpdates}
              className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updatesLoading ? 'animate-spin' : ''}`} />
              <span>
                {updatesLoading ? 'Recherche live Google en cours...' : 'Actualiser la veille Google (Live)'}
              </span>
            </button>
          </div>

          {newsDigest?.summaryMarkdown ? (
            <div className="space-y-4">
              <div className="text-[11px] text-slate-500">
                Dernière actualisation :{' '}
                <strong className="font-mono">
                  {newsDigest.checkedAt ? new Date(newsDigest.checkedAt).toLocaleString('fr-FR') : 'Récente'}
                </strong>
              </div>
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 whitespace-pre-line leading-relaxed text-slate-800">
                {newsDigest.summaryMarkdown}
              </div>
              {Array.isArray(newsDigest.sources) && newsDigest.sources.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-bold text-slate-900">Sources officielles consultées</div>
                  <ul className="space-y-1">
                    {newsDigest.sources.map((s: any, idx: number) => (
                      <li key={idx}>
                        <a
                          href={safeExternalHref(s.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{s.title || s.url}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 text-center border border-slate-200 rounded-md text-slate-500 space-y-2">
              <div>Aucun bulletin de veille Google n’a encore été chargé.</div>
              <div>
                Cliquez sur <strong>« Actualiser la veille Google (Live) »</strong> pour récupérer les dernières
                nouveautés et alertes officielles Google Ads, Shopping et Search Console.
              </div>
            </div>
          )}

          {/* Rappel permanent des 4 règles de sécurité anti-suspension Google */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-md border border-slate-200">
              <div className="font-bold text-slate-900">1. Transparence Merchant Center</div>
              <p className="text-slate-600 mt-1">
                Adresse réelle, SIRET, téléphone/email SAV, CGV et politique de retour 14j doivent être identiques sur
                le site et dans Merchant Center.
              </p>
            </div>
            <div className="p-3 rounded-md border border-slate-200">
              <div className="font-bold text-slate-900">2. Cohérence Prix & Stock</div>
              <p className="text-slate-600 mt-1">
                Le prix TTC et le statut En stock du flux XML doivent correspondre exactement à la fiche produit et au
                panier final.
              </p>
            </div>
            <div className="p-3 rounded-md border border-slate-200">
              <div className="font-bold text-slate-900">3. Produits interdits / restreints</div>
              <p className="text-slate-600 mt-1">
                Zéro contrefaçon, armes, tabac/vape, CBD, promesses médicales non prouvées ou fausses promotions
                barrees (Omnibus).
              </p>
            </div>
            <div className="p-3 rounded-md border border-slate-200">
              <div className="font-bold text-slate-900">4. Consent Mode v2 UE</div>
              <p className="text-slate-600 mt-1">
                Bannière cookies conforme RGPD reliée au Google Tag obligatoire pour le remarketing et le suivi
                conversions en Europe.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALE CRÉATION / ÉDITION CAMPAGNE GOOGLE ADS                     */}
      {/* ================================================================= */}
      {campaignModal?.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h4 className="text-sm font-bold text-slate-900">
                {campaignModal.editingId ? 'Modifier la campagne & saisir ses statistiques' : 'Nouvelle campagne Google Ads'}
              </h4>
              <button
                type="button"
                onClick={() => setCampaignModal(null)}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCampaign} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom de la campagne *</label>
                  <input
                    type="text"
                    required
                    value={campaignModal.name}
                    onChange={(e) => setCampaignModal({ ...campaignModal, name: e.target.value })}
                    placeholder="Ex: Shopping — Meilleures marges FR"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ID Campagne Google (optionnel)</label>
                  <input
                    type="text"
                    value={campaignModal.googleCampaignId}
                    onChange={(e) => setCampaignModal({ ...campaignModal, googleCampaignId: e.target.value })}
                    placeholder="Ex: 21459871234"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Type</label>
                  <select
                    value={campaignModal.campaignType}
                    onChange={(e) =>
                      setCampaignModal({ ...campaignModal, campaignType: e.target.value as any })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="shopping">Google Shopping</option>
                    <option value="search">Search (Texte)</option>
                    <option value="pmax">Performance Max</option>
                    <option value="display_remarketing">Remarketing</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Statut</label>
                  <select
                    value={campaignModal.status}
                    onChange={(e) => setCampaignModal({ ...campaignModal, status: e.target.value as any })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="draft">Brouillon</option>
                    <option value="active">Active</option>
                    <option value="paused">En pause</option>
                    <option value="ended">Terminée</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Budget / jour (€)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={campaignModal.dailyBudgetEur}
                    onChange={(e) =>
                      setCampaignModal({ ...campaignModal, dailyBudgetEur: Number(e.target.value || 1) })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ROAS Cible (×)</label>
                  <input
                    type="number"
                    min={0.5}
                    step="0.1"
                    value={campaignModal.targetRoas}
                    onChange={(e) =>
                      setCampaignModal({ ...campaignModal, targetRoas: Number(e.target.value || 3) })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* Saisie des résultats réels */}
              <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-800">Performances observées (mise à jour suivi)</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Impressions</label>
                    <input
                      type="number"
                      min={0}
                      value={campaignModal.impressions}
                      onChange={(e) =>
                        setCampaignModal({ ...campaignModal, impressions: Number(e.target.value || 0) })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Clics</label>
                    <input
                      type="number"
                      min={0}
                      value={campaignModal.clicks}
                      onChange={(e) =>
                        setCampaignModal({ ...campaignModal, clicks: Number(e.target.value || 0) })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Coût (€)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={campaignModal.costEur}
                      onChange={(e) =>
                        setCampaignModal({ ...campaignModal, costEur: Number(e.target.value || 0) })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Ventes</label>
                    <input
                      type="number"
                      min={0}
                      value={campaignModal.conversions}
                      onChange={(e) =>
                        setCampaignModal({ ...campaignModal, conversions: Number(e.target.value || 0) })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">CA généré (€)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={campaignModal.revenueEur}
                      onChange={(e) =>
                        setCampaignModal({ ...campaignModal, revenueEur: Number(e.target.value || 0) })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mots-clés ciblés (1 par ligne)</label>
                  <textarea
                    rows={4}
                    value={campaignModal.keywordsText}
                    onChange={(e) => setCampaignModal({ ...campaignModal, keywordsText: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mots-clés négatifs (1 par ligne)</label>
                  <textarea
                    rows={4}
                    value={campaignModal.negativeKeywordsText}
                    onChange={(e) =>
                      setCampaignModal({ ...campaignModal, negativeKeywordsText: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Produits inclus ({campaignModal.productIds.length} sélectionné(s))
                </label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-md p-2 space-y-1">
                  {data.products.map((p) => {
                    const checked = campaignModal.productIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCampaignModal({
                              ...campaignModal,
                              productIds: checked
                                ? campaignModal.productIds.filter((id) => id !== p.id)
                                : [...campaignModal.productIds, p.id],
                            })
                          }
                        />
                        <span className="truncate">{p.name}</span>
                        <span className="font-mono text-slate-400 ml-auto">{formatEur(p.salePriceTtc)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCampaignModal(null)}
                  className="px-3.5 py-2 rounded-md border border-slate-300 bg-white font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingCampaign}
                  className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingCampaign ? 'Enregistrement...' : 'Enregistrer la campagne'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALE AJOUT PAIEMENT / SEUIL FACTURATION GOOGLE ADS              */}
      {/* ================================================================= */}
      {paymentModal?.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h4 className="text-sm font-bold text-slate-900">Enregistrer un paiement / seuil Google Ads</h4>
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePayment} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Libellé *</label>
                <input
                  type="text"
                  required
                  value={paymentModal.label}
                  onChange={(e) => setPaymentModal({ ...paymentModal, label: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Montant (€) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={paymentModal.amountEur}
                    onChange={(e) =>
                      setPaymentModal({ ...paymentModal, amountEur: Number(e.target.value || 0) })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date échéance</label>
                  <input
                    type="date"
                    value={paymentModal.dueDate}
                    onChange={(e) => setPaymentModal({ ...paymentModal, dueDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Statut</label>
                  <select
                    value={paymentModal.status}
                    onChange={(e) => setPaymentModal({ ...paymentModal, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="pending">À payer</option>
                    <option value="scheduled">Programmé (seuil auto)</option>
                    <option value="paid">Déjà payé</option>
                    <option value="overdue">En retard</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Moyen de règlement</label>
                  <input
                    type="text"
                    value={paymentModal.paymentMethod}
                    onChange={(e) => setPaymentModal({ ...paymentModal, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Référence facture Google (optionnel)</label>
                <input
                  type="text"
                  value={paymentModal.googleInvoiceRef}
                  onChange={(e) => setPaymentModal({ ...paymentModal, googleInvoiceRef: e.target.value })}
                  placeholder="Ex: 4982716450"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setPaymentModal(null)}
                  className="px-3.5 py-2 rounded-md border border-slate-300 bg-white font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingPayment}
                  className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPayment ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
