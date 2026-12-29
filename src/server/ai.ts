import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { db } from '../db/index.ts';
import { aiSettings, aiUsageLogs } from '../db/schema.ts';

export async function recordAiUsage(
  feature: string,
  model: string,
  response: any,
  employeeEmail = 'admin'
): Promise<void> {
  try {
    const meta = response?.usageMetadata || {};
    const promptTokens = Math.max(0, Number(meta.promptTokenCount || 0));
    const completionTokens = Math.max(0, Number(meta.candidatesTokenCount || meta.thoughtsTokenCount || 0));
    const totalTokens = Math.max(promptTokens + completionTokens, Number(meta.totalTokenCount || 0));
    if (totalTokens === 0 && promptTokens === 0 && completionTokens === 0) return;
    // Estimation par défaut en EUR (ajustable dans le module analytics_pro)
    const estimatedCostEur = Number(((promptTokens / 1000) * 0.00014 + (completionTokens / 1000) * 0.00055).toFixed(6));
    await db.insert(aiUsageLogs).values({
      feature,
      model,
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostEur,
      employeeEmail,
    });
  } catch (err) {
    console.error('[AI usage log] non-blocking error:', err);
  }
}

function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('La clé GEMINI_API_KEY n’est pas configurée côté serveur.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const AVAILABLE_GEMINI_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Recommandé — Rapide & Polyvalent)',
    tier: 'standard',
    speed: 'Très rapide',
    costPer1kInputEur: 0.00014,
    costPer1kOutputEur: 0.00055,
    recommendedFor: 'SEO, SAV, Traductions, Notices PDF, Vidéo Studio & Compta',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (Raisonnement Avancé & Qualité Pro)',
    tier: 'pro',
    speed: 'Rapide',
    costPer1kInputEur: 0.0011,
    costPer1kOutputEur: 0.0042,
    recommendedFor: 'Analyses complexes, audits sécurité, stratégie prix & juridique',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Haute Capacité & Multimédia)',
    tier: 'pro',
    speed: 'Équilibré',
    costPer1kInputEur: 0.0008,
    costPer1kOutputEur: 0.0032,
    recommendedFor: 'Documents longs, catalogues volumineux & analyses visuelles',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Ultra Économique)',
    tier: 'economy',
    speed: 'Instantané',
    costPer1kInputEur: 0.00007,
    costPer1kOutputEur: 0.00028,
    recommendedFor: 'Haut volume, catégorisation rapide & brouillons économiques',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite (Léger & Fiable)',
    tier: 'economy',
    speed: 'Instantané',
    costPer1kInputEur: 0.00007,
    costPer1kOutputEur: 0.00028,
    recommendedFor: 'Tâches légères en continu',
  },
] as const;

const ALLOWED_MODELS = new Set<string>(AVAILABLE_GEMINI_MODELS.map((m) => m.id));

export function resolveSafeModel(configuredModel?: string): string {
  if (configuredModel && ALLOWED_MODELS.has(configuredModel)) {
    return configuredModel;
  }
  return 'gemini-4-hydrogen';
}

function resolveThinkingLevel(level?: string): ThinkingLevel {
  if (level === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (level === 'HIGH') return ThinkingLevel.HIGH;
  return ThinkingLevel.LOW;
}

export async function getActiveAiSettings() {
  const rows = await db.select().from(aiSettings).limit(1);
  return rows[0] || {
    defaultModel: 'gemini-4-hydrogen',
    thinkingLevel: 'LOW',
    editorialTone: 'Professionnel, rassurant et orienté conversion e-commerce',
    seoSystemPrompt: 'Tu es un expert SEO e-commerce PrestaShop.',
    categoryMappingPrompt: 'Associe chaque produit à la catégorie la plus pertinente.',
    savSystemPrompt: 'Tu es un conseiller SAV e-commerce courtois et efficace.',
    translationPrompt: 'Traduis fidèlement la fiche produit en adaptant le SEO.',
    brandVoiceGuidelines: '',
  };
}

function stripTagsAndSpecialMeta(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[^\p{L}\p{N}\s.,!?'"’\-:/()%€+]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function trimToSeoLimit(raw: string, max: number, cleanMeta = false): string {
  const base = (cleanMeta ? stripTagsAndSpecialMeta(raw) : String(raw || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
  if (base.length <= max) return base;
  const sliced = base.slice(0, max);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(max * 0.65) ? sliced.slice(0, lastSpace) : sliced;
  return cut.replace(/[,;:\-–—\s]+$/, '').trim();
}

export async function generateProductSeo(params: {
  productName: string;
  rawDescription: string;
  sku: string;
  categoryName?: string;
  brandName?: string;
  targetLanguages: string[];
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);

  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr'];
  const prompt = `Optimise cette fiche produit pour un site e-commerce PrestaShop dans les langues suivantes : ${langs.join(', ')}.
Produit : ${params.productName}
SKU : ${params.sku}
Catégorie : ${params.categoryName || 'Non définie'}
Marque : ${params.brandName || 'Non définie'}
Description actuelle / notes : ${params.rawDescription || 'Aucune'}

Ton éditorial : ${cfg.editorialTone}
Consignes de marque : ${cfg.brandVoiceGuidelines}

Retourne un tableau JSON d'objets (un par langue demandée) contenant : isoCode, name (IMPÉRATIF : <= 70 caractères recommandés Google, clair et sans bourrage), shortDescription (160-240 caractères), description (texte riche structuré clair), metaTitle (IMPÉRATIF : <= 60 caractères stricts), metaDescription (IMPÉRATIF : <= 155 caractères stricts, texte brut sans balises HTML ni caractères spéciaux décoratifs), slug (url-simplifiee), imageMetaTitle (balise title optimisée pour la photo produit).`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: cfg.seoSystemPrompt,
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            isoCode: { type: Type.STRING },
            name: { type: Type.STRING },
            shortDescription: { type: Type.STRING },
            description: { type: Type.STRING },
            metaTitle: { type: Type.STRING },
            metaDescription: { type: Type.STRING },
            slug: { type: Type.STRING },
            imageMetaTitle: { type: Type.STRING },
          },
          required: ['isoCode', 'name', 'shortDescription', 'description', 'metaTitle', 'metaDescription', 'slug', 'imageMetaTitle'],
        },
      },
    },
  });

  await recordAiUsage('product_seo', model, response);
  const text = (response.text ?? '[]').trim();
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) return [];
  return parsed.map((item: any) => ({
    ...item,
    name: trimToSeoLimit(item?.name || '', 70, false),
    metaTitle: trimToSeoLimit(item?.metaTitle || '', 60, true),
    metaDescription: trimToSeoLimit(item?.metaDescription || '', 155, true),
  }));
}

export async function suggestCategoryMapping(params: {
  sourceCategoryOrProduct: string;
  existingCategories: { id: number; name: string; slug: string }[];
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);

  const catList = params.existingCategories
    .map((c) => `- ID ${c.id} : ${c.name} (slug: ${c.slug})`)
    .join('\n');

  const prompt = `Élément fournisseur à classer : "${params.sourceCategoryOrProduct}"

Catégories disponibles dans la boutique :
${catList}

Choisis l'ID de catégorie le plus pertinent, donne un niveau de confiance (0 à 100), explique brièvement en français et propose 3 mots-clés SEO associés.`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: cfg.categoryMappingPrompt,
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedCategoryId: { type: Type.INTEGER },
          recommendedCategoryName: { type: Type.STRING },
          confidencePercent: { type: Type.INTEGER },
          rationale: { type: Type.STRING },
          seoKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['recommendedCategoryId', 'recommendedCategoryName', 'confidencePercent', 'rationale', 'seoKeywords'],
      },
    },
  });

  await recordAiUsage('category_mapping', model, response);
  return JSON.parse((response.text ?? '{}').trim());
}

export async function generateSavReply(params: {
  customerMessage: string;
  orderContext?: string;
  language?: string;
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);

  const prompt = `Langue de réponse souhaitée : ${params.language || 'fr'}
Contexte commande / client : ${params.orderContext || 'Non précisé'}
Message reçu du client :
"""
${params.customerMessage}
"""

Rédige un objet d'email clair, une version texte prête à envoyer et une version HTML propre.`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: `${cfg.savSystemPrompt} Ton éditorial : ${cfg.editorialTone}.`,
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subject: { type: Type.STRING },
          textBody: { type: Type.STRING },
          htmlBody: { type: Type.STRING },
          internalSummary: { type: Type.STRING },
        },
        required: ['subject', 'textBody', 'htmlBody', 'internalSummary'],
      },
    },
  });

  await recordAiUsage('sav_reply', model, response);
  return JSON.parse((response.text ?? '{}').trim());
}

export async function askBackofficeAssistant(params: {
  question: string;
  contextSummary?: string;
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);

  const response = await ai.models.generateContent({
    model,
    contents: `Contexte boutique actuel : ${params.contextSummary || 'Back-office e-commerce & dropshipping multi-fournisseurs'}\n\nQuestion de l'administrateur :\n${params.question}`,
    config: {
      systemInstruction: `Tu es l'assistant IA intégré au « Logiciel e-commerce dropshipping ». Tu aides l'administrateur en français sur le SEO, les règles de marge, la logistique multi-fournisseurs, le mapping transporteurs/marketplaces et le SAV. Sois concis, structuré et actionnable.`,
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
    },
  });

  await recordAiUsage('chat_assistant', model, response);
  return {
    answer: response.text || 'Aucune réponse générée.',
    model,
  };
}

export async function assistSupplierImport(params: {
  supplierName: string;
  rawTitle: string;
  rawDescription: string;
  purchasePriceHt: number;
  shippingCostHt: number;
  includeShipping: boolean;
  categories: { id: number; parentId: number | null; name: string }[];
  brands: { id: number; name: string }[];
  targetLanguages: string[];
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);

  const rootCats = params.categories.filter((c) => !c.parentId);
  const subCats = params.categories.filter((c) => c.parentId);
  const catText = rootCats
    .map((c) => {
      const subs = subCats.filter((s) => s.parentId === c.id).map((s) => `  - Sous-cat ID ${s.id}: ${s.name}`).join('\n');
      return `- Cat ID ${c.id}: ${c.name}${subs ? '\n' + subs : ''}`;
    })
    .join('\n');

  const brandText = params.brands.map((b) => `- Marque ID ${b.id}: ${b.name}`).join('\n');
  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr', 'en'];

  const prompt = `Tu prépares l'import d'un produit dropshipping depuis le fournisseur "${params.supplierName}".
Titre brut fournisseur : "${params.rawTitle}"
Description brute fournisseur : "${params.rawDescription || 'Non fournie'}"
Prix d'achat HT : ${params.purchasePriceHt} EUR | Frais de port fournisseur HT : ${params.shippingCostHt} EUR | Inclure port dans calcul marge : ${params.includeShipping ? 'Oui' : 'Non'}.

Catégories et sous-catégories disponibles :
${catText || 'Aucune'}

Marques disponibles :
${brandText || 'Aucune'}

Langues cibles à générer : ${langs.join(', ')}

Tâches :
1. Choisis l'ID de catégorie parente (recommendedCategoryId, 0 si aucune) et l'ID de sous-catégorie (recommendedSubCategoryId, 0 si aucune) les plus pertinents.
2. Choisis l'ID de marque existante (recommendedBrandId, 0 si aucune) ou propose un nom de marque.
3. Donne un conseil concis de positionnement tarifaire/marge en français (pricingAdvice).
4. Génère des fiches SEO optimisées (name <= 70 caractères Google stricts, shortDescription, description, metaTitle <= 60 caractères stricts, metaDescription <= 155 caractères stricts sans caractères spéciaux ni HTML, slug) pour chaque langue demandée.`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: `${cfg.seoSystemPrompt} ${cfg.categoryMappingPrompt} Ton éditorial : ${cfg.editorialTone}.`,
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedCategoryId: { type: Type.INTEGER },
          recommendedSubCategoryId: { type: Type.INTEGER },
          recommendedBrandId: { type: Type.INTEGER },
          suggestedBrandName: { type: Type.STRING },
          pricingAdvice: { type: Type.STRING },
          translations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                isoCode: { type: Type.STRING },
                name: { type: Type.STRING },
                shortDescription: { type: Type.STRING },
                description: { type: Type.STRING },
                metaTitle: { type: Type.STRING },
                metaDescription: { type: Type.STRING },
                slug: { type: Type.STRING },
              },
              required: ['isoCode', 'name', 'shortDescription', 'description', 'metaTitle', 'metaDescription', 'slug'],
            },
          },
        },
        required: ['recommendedCategoryId', 'recommendedSubCategoryId', 'recommendedBrandId', 'suggestedBrandName', 'pricingAdvice', 'translations'],
      },
    },
  });

  await recordAiUsage('supplier_import', model, response);
  const parsed = JSON.parse((response.text ?? '{}').trim());
  if (parsed && Array.isArray(parsed.translations)) {
    parsed.translations = parsed.translations.map((tr: any) => ({
      ...tr,
      name: trimToSeoLimit(tr?.name || '', 70, false),
      metaTitle: trimToSeoLimit(tr?.metaTitle || '', 60, true),
      metaDescription: trimToSeoLimit(tr?.metaDescription || '', 155, true),
    }));
  }
  return parsed;
}

export async function generateProductManualFromScratch(params: {
  productName: string;
  productDescription?: string;
  specsNotes?: string;
  schematized: boolean;
  targetLanguages: string[];
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);
  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr'];

  const prompt = `Rédige un mode d'emploi professionnel complet de A à Z pour le produit suivant :
Produit : ${params.productName}
Description : ${params.productDescription || 'Non renseignée'}
Notes / caractéristiques techniques : ${params.specsNotes || 'Standard grand public conforme CE / UE'}
Format schématisé demandé : ${params.schematized ? 'OUI — pour chaque section, fournis 3 à 4 étapes courtes dans schematicSteps pour dessiner un schéma pas-à-pas clair.' : 'NON — manuel rédigé structuré sans étapes schématisées.'}
Langues à générer : ${langs.join(', ')}

Structure attendue par langue (4 à 6 sections : Contenu de la boîte & sécurité, Première mise en route, Utilisation quotidienne, Entretien & nettoyage, Dépannage rapide, Conformité & recyclage).
Propose aussi un nom de fichier PDF propre par langue (ex: notice-produit-fr.pdf).`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: `Tu es un rédacteur technique industriel spécialiste des notices produits européennes claires et pédagogiques.`,
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            isoCode: { type: Type.STRING },
            pdfFileName: { type: Type.STRING },
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  body: { type: Type.STRING },
                  schematicSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['heading', 'body'],
              },
            },
          },
          required: ['isoCode', 'pdfFileName', 'title', 'summary', 'sections'],
        },
      },
    },
  });

  await recordAiUsage('manual_studio', model, response);
  return JSON.parse((response.text ?? '[]').trim());
}

export async function translateManualFromImageOrText(params: {
  sourceImageDataUrl?: string;
  sourceText?: string;
  sourceLang: string;
  targetLanguages: string[];
  schematized: boolean;
  productName?: string;
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);
  const langs = params.targetLanguages.length > 0 ? params.targetLanguages : ['fr'];

  const parts: any[] = [];
  if (params.sourceImageDataUrl) {
    const match = params.sourceImageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/);
    if (match) {
      parts.push({
        inlineData: {
          mimeType: match[1] === 'image/jpg' ? 'image/jpeg' : match[1],
          data: match[2],
        },
      });
    }
  }

  parts.push({
    text: `Analyse ce document/image de mode d'emploi fournisseur (langue source : ${params.sourceLang || 'auto'}) pour le produit "${params.productName || 'Produit'}".
Texte complémentaire fourni :
"""
${params.sourceText || '(Utilise principalement l’image fournie)'}
"""
Extrais toutes les consignes, restructure-les proprement et traduis-les dans les langues cibles suivantes : ${langs.join(', ')}.
Mode schématisé : ${params.schematized ? 'OUI (remplis schematicSteps avec 3-4 étapes courtes par section)' : 'NON'}.
Retourne un tableau JSON avec isoCode, pdfFileName, title, summary et sections.`,
  });

  const response = await ai.models.generateContent({
    model,
    contents: { parts },
    config: {
      systemInstruction: `Tu es un traducteur technique et expert en notices produits multilingues (chinois, anglais, français, allemand, espagnol, italien, turc, etc.).`,
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            isoCode: { type: Type.STRING },
            pdfFileName: { type: Type.STRING },
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  body: { type: Type.STRING },
                  schematicSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['heading', 'body'],
              },
            },
          },
          required: ['isoCode', 'pdfFileName', 'title', 'summary', 'sections'],
        },
      },
    },
  });

  await recordAiUsage('translation', model, response);
  return JSON.parse((response.text ?? '[]').trim());
}

export type AiSeoScope =
  | 'category'
  | 'facet'
  | 'comparator'
  | 'brand'
  | 'cms'
  | 'home'
  | 'images_alt';

export async function generateScopedSeo(params: {
  scope: AiSeoScope;
  title: string;
  context: string;
  shopName?: string;
  language?: string;
  employeeEmail?: string;
}) {
  const ai = getClient();
  const cfg = await getActiveAiSettings();
  const model = resolveSafeModel(cfg.defaultModel);
  const lang = (params.language || 'fr').toUpperCase();

  const scopeGuidance: Record<AiSeoScope, string> = {
    category:
      'Optimise le SEO e-commerce d’une catégorie ou sous-catégorie (maillage interne, intention d’achat, H1 vendeur, texte d’introduction SEO 80-140 mots, FAQ 2-3 questions).',
    facet:
      'Optimise une page de filtrage à facettes indexable (longue traîne SEO Google : ex. Catégorie + Marque + Prix/Stock) avec URL slug propre, H1 naturel, Meta Title <= 60 car., Meta Description <= 155 car., et texte éditorial unique anti-duplicate content.',
    comparator:
      'Optimise le SEO de la page Comparateur de produits (critères objectifs de choix, guide d’achat rapide, balises Title/Meta à fort CTR et FAQ comparatif).',
    brand:
      'Optimise la page officielle d’une Marque sur la boutique (notoriété, gamme de produits, garantie, zéro mention de fournisseur/grossiste).',
    cms:
      'Optimise une page éditoriale CMS ou guide d’achat (structure claire, Meta Title/Description à fort taux de clic, texte enrichi).',
    home:
      'Optimise la page d’accueil de la boutique e-commerce (positionnement marque, proposition de valeur, mots-clés principaux).',
    images_alt:
      'Génère des textes alternatifs ALT et attributs Title SEO naturels et descriptifs pour les visuels produits/boutique (sans bourrage de mots-clés).',
  };

  const prompt = `Boutique : ${params.shopName || 'Boutique e-commerce'}
Langue cible : ${lang}
Périmètre SEO : ${params.scope}
Directive métier : ${scopeGuidance[params.scope]}
Cible à optimiser : ${params.title}
Contexte réel de la boutique :
${params.context}

Règles strictes :
- Ne JAMAIS mentionner de nom de fournisseur, grossiste ou dropshipper.
- Ton éditorial : ${cfg.editorialTone}. ${cfg.brandVoiceGuidelines || ''}
- metaTitle <= 60 caractères, metaDescription <= 155 caractères, slug propre en minuscules avec tirets sans accents.
- Retourne un objet JSON complet avec : h1Title, metaTitle, metaDescription, slug, introText, seoKeywords (5 à 8 mots-clés longue traîne), faqItems (2 à 3 Q/R utiles).`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: cfg.seoSystemPrompt || 'Tu es un consultant senior SEO e-commerce (PrestaShop & Google Search).',
      thinkingConfig: { thinkingLevel: resolveThinkingLevel(cfg.thinkingLevel) },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          h1Title: { type: Type.STRING },
          metaTitle: { type: Type.STRING },
          metaDescription: { type: Type.STRING },
          slug: { type: Type.STRING },
          introText: { type: Type.STRING },
          seoKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
          faqItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
              },
              required: ['question', 'answer'],
            },
          },
        },
        required: ['h1Title', 'metaTitle', 'metaDescription', 'slug', 'introText', 'seoKeywords', 'faqItems'],
      },
    },
  });

  await recordAiUsage(`seo_${params.scope}`, model, response, params.employeeEmail || 'admin');
  const parsed = JSON.parse((response.text ?? '{}').trim());
  return {
    ...parsed,
    metaTitle: trimToSeoLimit(parsed?.metaTitle || '', 60, true),
    metaDescription: trimToSeoLimit(parsed?.metaDescription || '', 155, true),
  };
}



