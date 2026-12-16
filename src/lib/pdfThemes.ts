export interface PdfThemePreset {
  id: string;
  name: string;
  category: string;
  accentColor: string;
  secondaryColor: string;
  headerBg: string;
  headerText: string;
  tableHeaderBg: string;
  tableHeaderText: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  fontFamily: string;
  titleSizePx: number;
  bodySizePx: number;
  headerLayout: 'split' | 'banner' | 'centered' | 'sidebar_band';
}

export interface PdfBlockConfig {
  key: 'header' | 'header_note' | 'addresses' | 'promo_summary' | 'items_table' | 'totals' | 'notes' | 'legal_footer';
  label: string;
  visible: boolean;
  order: number;
  textColor?: string;
  fontSizePx?: number;
}

export const DEFAULT_PDF_BLOCKS: PdfBlockConfig[] = [
  { key: 'header', label: 'En-tête Société, Logo & Numéro document', visible: true, order: 1 },
  { key: 'header_note', label: 'Bandeau texte d’en-tête', visible: true, order: 2 },
  { key: 'addresses', label: 'Blocs Facturation & Livraison / Transporteur', visible: true, order: 3 },
  { key: 'promo_summary', label: 'Encart Réduction / Code promo appliqué', visible: true, order: 4 },
  { key: 'items_table', label: 'Tableau détaillé des articles', visible: true, order: 5 },
  { key: 'totals', label: 'Récapitulatif HT, Remises, TVA & Net TTC', visible: true, order: 6 },
  { key: 'notes', label: 'Remarques & Notes document', visible: true, order: 7 },
  { key: 'legal_footer', label: 'Mentions légales obligatoires & Pied de page', visible: true, order: 8 },
];

const PDF_BASES: [string, string, string, string, string, string, string, PdfThemePreset['headerLayout']][] = [
  ['pdf_01_classic_paris', '01. Classique Parisien', 'Classique', '#1D4ED8', '#EFF6FF', '#FFFFFF', '#0F172A', 'split'],
  ['pdf_02_navy_corp', '02. Corporate Bleu Marine', 'Corporate', '#0F2B46', '#F1F5F9', '#0F2B46', '#FFFFFF', 'banner'],
  ['pdf_03_swiss_minimal', '03. Minimaliste Suisse', 'Minimaliste', '#111827', '#F9FAFB', '#FFFFFF', '#111827', 'split'],
  ['pdf_04_emerald_bank', '04. Banque Émeraude', 'Corporate', '#047857', '#ECFDF5', '#047857', '#FFFFFF', 'banner'],
  ['pdf_05_gold_luxury', '05. Luxe Or & Noir', 'Luxe', '#B45309', '#FFFBEB', '#18181B', '#FDE68A', 'banner'],
  ['pdf_06_slate_tech', '06. Tech Ardoise', 'Moderne', '#334155', '#F8FAFC', '#1E293B', '#F8FAFC', 'sidebar_band'],
  ['pdf_07_crimson_exec', '07. Exécutif Carmin', 'Corporate', '#991B1B', '#FEF2F2', '#FFFFFF', '#1F2937', 'split'],
  ['pdf_08_teal_clean', '08. Sarcelle Épuré', 'Moderne', '#0F766E', '#F0FDFA', '#FFFFFF', '#0F172A', 'split'],
  ['pdf_09_indigo_saas', '09. SaaS Indigo', 'Moderne', '#4338CA', '#EEF2FF', '#4338CA', '#FFFFFF', 'banner'],
  ['pdf_10_charcoal_mono', '10. Charbon Monochrome', 'Minimaliste', '#27272A', '#F4F4F5', '#27272A', '#FFFFFF', 'sidebar_band'],
  ['pdf_11_champagne_atelier', '11. Atelier Champagne', 'Luxe', '#8B6B3E', '#FAF6F0', '#FAF6F0', '#2A2118', 'centered'],
  ['pdf_12_cobalt_pro', '12. Cobalt Facturation', 'Corporate', '#2563EB', '#EFF6FF', '#1E3A8A', '#FFFFFF', 'banner'],
  ['pdf_13_bordeaux_maison', '13. Maison Bordeaux', 'Luxe', '#7F1D1D', '#FDF2F4', '#FFFFFF', '#3F1218', 'centered'],
  ['pdf_14_olive_bio', '14. Bio Olive', 'Éco', '#4D7C0F', '#F7FEE7', '#FFFFFF', '#1F291A', 'split'],
  ['pdf_15_steel_indus', '15. Industriel Acier', 'Industriel', '#475569', '#F1F5F9', '#334155', '#FFFFFF', 'sidebar_band'],
  ['pdf_16_amber_craft', '16. Artisanat Ambre', 'Éco', '#D97706', '#FFFBEB', '#FFFFFF', '#292524', 'split'],
  ['pdf_17_sky_clinic', '17. Clinique Azur', 'Corporate', '#0284C7', '#F0F9FF', '#0369A1', '#FFFFFF', 'banner'],
  ['pdf_18_plum_studio', '18. Studio Prune', 'Créatif', '#6D28D9', '#F5F3FF', '#5B21B6', '#FFFFFF', 'banner'],
  ['pdf_19_terracotta_warm', '19. Terracotta Chaud', 'Éco', '#C2410C', '#FFF7ED', '#FFFFFF', '#3C2317', 'split'],
  ['pdf_20_graphite_ledger', '20. Grand Livre Graphite', 'Comptable', '#1F2937', '#F3F4F6', '#FFFFFF', '#111827', 'split'],
  ['pdf_21_royal_blue_center', '21. Centré Bleu Royal', 'Classique', '#1E40AF', '#EFF6FF', '#FFFFFF', '#1E3A8A', 'centered'],
  ['pdf_22_forest_certif', '22. Forêt Certifié', 'Éco', '#166534', '#F0FDF4', '#14532D', '#FFFFFF', 'banner'],
  ['pdf_23_rose_boutique', '23. Boutique Rose', 'Créatif', '#BE185D', '#FDF2F8', '#FFFFFF', '#4A1D2F', 'centered'],
  ['pdf_24_bronze_heritage', '24. Héritage Bronze', 'Luxe', '#78350F', '#FEF3C7', '#292524', '#FDE68A', 'sidebar_band'],
  ['pdf_25_cyan_digital', '25. Digital Cyan', 'Moderne', '#0891B2', '#ECFEFF', '#0E7490', '#FFFFFF', 'banner'],
  ['pdf_26_sand_arch', '26. Architecture Sable', 'Minimaliste', '#78716C', '#F5F5F4', '#FFFFFF', '#1C1917', 'split'],
  ['pdf_27_midnight_exec', '27. Minuit Exécutif', 'Luxe', '#0F172A', '#E2E8F0', '#0F172A', '#FFFFFF', 'banner'],
  ['pdf_28_ruby_retail', '28. Commerce Rubis', 'Créatif', '#E11D48', '#FFF1F2', '#BE123C', '#FFFFFF', 'sidebar_band'],
  ['pdf_29_sage_minimal', '29. Sauge Minimal', 'Éco', '#3F6B4E', '#F4F7F4', '#FFFFFF', '#1E2D24', 'split'],
  ['pdf_30_ocean_logistics', '30. Logistique Océan', 'Industriel', '#0369A1', '#E0F2FE', '#0C4A6E', '#FFFFFF', 'banner'],
  ['pdf_31_compact_audit', '31. Comptable Compact', 'Comptable', '#374151', '#F9FAFB', '#FFFFFF', '#111827', 'split'],
  ['pdf_32_noir_gallery', '32. Galerie Noire', 'Luxe', '#09090B', '#F4F4F5', '#09090B', '#FAFAFA', 'centered'],
  ['pdf_33_copper_design', '33. Cuivre Design', 'Créatif', '#B45309', '#FFF7ED', '#451A03', '#FED7AA', 'sidebar_band'],
  ['pdf_34_mint_fresh', '34. Menthe Fraîche', 'Moderne', '#059669', '#ECFDF5', '#FFFFFF', '#064E3B', 'split'],
  ['pdf_35_cobalt_band', '35. Bandeau Latéral Bleu', 'Moderne', '#1D4ED8', '#DBEAFE', '#1D4ED8', '#FFFFFF', 'sidebar_band'],
  ['pdf_36_burgundy_classic', '36. Classique Bourgogne', 'Classique', '#881337', '#FFF1F2', '#FFFFFF', '#4C0519', 'split'],
  ['pdf_37_espresso_craft', '37. Espresso Artisanal', 'Éco', '#7C2D12', '#FEF2F2', '#431407', '#FFEDD5', 'banner'],
  ['pdf_38_violet_agency', '38. Agence Violet', 'Créatif', '#7C3AED', '#F5F3FF', '#FFFFFF', '#2E1065', 'split'],
  ['pdf_39_titanium_invoice', '39. Facture Titane', 'Industriel', '#334155', '#E2E8F0', '#FFFFFF', '#0F172A', 'split'],
  ['pdf_40_gold_serif', '40. Prestige Serif Or', 'Luxe', '#A16207', '#FEFCE8', '#FFFFFF', '#1C1917', 'centered'],
  ['pdf_41_carbon_express', '41. Express Carbone', 'Industriel', '#18181B', '#E4E4E7', '#18181B', '#FACC15', 'banner'],
  ['pdf_42_paris_haute', '42. Haute Facture Paris', 'Luxe', '#1E293B', '#F8FAFC', '#FFFFFF', '#0F172A', 'centered'],
];

export const PDF_THEMES: PdfThemePreset[] = PDF_BASES.map(([id, name, category, accent, secondary, headerBg, headerText, headerLayout]) => ({
  id,
  name,
  category,
  accentColor: accent,
  secondaryColor: secondary,
  headerBg,
  headerText,
  tableHeaderBg: secondary,
  tableHeaderText: '#0F172A',
  textColor: '#0F172A',
  mutedColor: '#64748B',
  borderColor: '#E2E8F0',
  fontFamily:
    category === 'Luxe' || name.includes('Serif')
      ? 'Georgia, "Times New Roman", serif'
      : category === 'Comptable'
        ? '"IBM Plex Mono", monospace'
        : '"Plus Jakarta Sans", system-ui, sans-serif',
  titleSizePx: 18,
  bodySizePx: 12,
  headerLayout,
}));

export function resolvePdfTheme(themeId?: string, styleConfig?: Record<string, any>): PdfThemePreset {
  const base = PDF_THEMES.find((t) => t.id === themeId) || PDF_THEMES[0];
  return {
    ...base,
    ...(styleConfig || {}),
  };
}
