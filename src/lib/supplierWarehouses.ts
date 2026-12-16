import type { ErpModule } from '../types/erp.ts';

export interface SupplierWarehouseInfo {
  euCountries: string[]; // ex: ['DE', 'FR', 'PL']
  hasEu: boolean;
  hasUk: boolean;
  hasChina: boolean;
}

/**
 * Référentiel officiel des entrepôts (Europe + pays, Royaume-Uni, Chine)
 * pour tous les 95 fournisseurs directs vérifiés (affiché avant installation/activation).
 */
const SUPPLIER_WAREHOUSE_MAP: Record<string, { euCountries?: string[]; hasUk?: boolean; hasChina?: boolean }> = {
  // === 59 FOURNISSEURS DIRECTS EUROPÉENS ===
  // 9 conservés & vérifiés
  bigbuy_dropshipping: { euCountries: ['ES'] },
  vidaxl_dropshipping: { euCountries: ['NL', 'PL'] },
  nedis_europe: { euCountries: ['NL'] },
  westock_europe: { euCountries: ['FR'] },
  brandsdistribution_api: { euCountries: ['IT'] },
  bdroppy_dropshipping: { euCountries: ['IT'] },
  griffati_dropshipping: { euCountries: ['IT'] },
  matterhorn_wholesale: { euCountries: ['PL'] },
  ingram_micro_eu: { euCountries: ['FR', 'DE', 'NL'] },

  // 50 nouveaux fournisseurs directs Européens vérifiés
  td_synnex_eu: { euCountries: ['FR', 'DE', 'NL', 'ES', 'IT', 'BE', 'PL'], hasUk: true },
  also_europe: { euCountries: ['DE', 'FR', 'NL', 'PL', 'AT', 'FI', 'SE'] },
  esprinet_eu: { euCountries: ['IT', 'ES', 'PT'] },
  exertis_eu: { euCountries: ['FR', 'DE', 'NL', 'ES', 'IT', 'BE', 'PL'], hasUk: true },
  eet_group_eu: { euCountries: ['DK', 'FR', 'DE', 'NL', 'ES', 'IT', 'SE', 'PL'], hasUk: true },
  acadia_info_fr: { euCountries: ['FR'] },
  megasur_es: { euCountries: ['ES'] },
  infortisa_es: { euCountries: ['ES'] },
  globomatik_es: { euCountries: ['ES'] },
  depau_es: { euCountries: ['ES'] },
  computer_gross_it: { euCountries: ['IT'] },
  api_gmbh_de: { euCountries: ['DE', 'NL', 'AT'] },
  kosatec_de: { euCountries: ['DE'] },
  wortmann_de: { euCountries: ['DE', 'NL', 'FR', 'AT'] },
  phonedroid_pro_fr: { euCountries: ['FR'] },
  octopia_fr: { euCountries: ['FR', 'DE', 'ES', 'IT'] },
  edco_nl: { euCountries: ['NL'] },
  action_sa_pl: { euCountries: ['PL', 'DE', 'CZ'] },
  ab_sa_pl: { euCountries: ['PL', 'CZ', 'SK'] },
  elko_group_eu: { euCountries: ['LV', 'PL', 'DE', 'SE', 'RO'] },
  ikonka_pl: { euCountries: ['PL'] },
  pat_europe_nl: { euCountries: ['NL'] },
  service_best_nl: { euCountries: ['NL'] },
  sumex_es: { euCountries: ['ES'] },
  bgs_technic_de: { euCountries: ['DE'] },
  toya_yato_pl: { euCountries: ['PL', 'DE', 'ES', 'RO'] },
  ks_tools_de: { euCountries: ['DE', 'FR'] },
  hartje_de: { euCountries: ['DE', 'NL', 'BE', 'AT', 'DK'] },
  focelda_it: { euCountries: ['IT'] },
  wentronic_de: { euCountries: ['DE'] },
  hama_de: { euCountries: ['DE', 'FR', 'ES', 'PL', 'IT'], hasUk: true },
  gembird_nl: { euCountries: ['NL', 'DE', 'PL'] },
  bigben_connected_fr: { euCountries: ['FR', 'BE', 'DE', 'ES', 'IT'] },
  tronios_nl: { euCountries: ['NL'] },
  monacor_de: { euCountries: ['DE', 'FR', 'IT', 'PL', 'ES'] },
  adam_hall_de: { euCountries: ['DE', 'FR', 'ES', 'PL'], hasUk: true },
  aosom_b2b_eu: { euCountries: ['FR', 'DE', 'ES', 'IT', 'PL'], hasUk: true },
  costway_eu: { euCountries: ['FR', 'DE', 'IT', 'ES', 'PL'], hasUk: true },
  songmics_eu: { euCountries: ['DE', 'FR', 'ES', 'IT', 'PL'], hasUk: true },
  deuba_de: { euCountries: ['DE', 'FR', 'AT', 'NL', 'PL'] },
  koopman_nl: { euCountries: ['NL'] },
  groupe_jja_fr: { euCountries: ['FR'] },
  clayre_eef_nl: { euCountries: ['NL'] },
  boltze_de: { euCountries: ['DE'] },
  jline_be: { euCountries: ['BE'] },
  paulmann_de: { euCountries: ['DE', 'FR', 'AT', 'NL', 'BE'] },
  dropcom_pl: { euCountries: ['PL'] },
  trixie_de: { euCountries: ['DE'] },
  kerbl_de: { euCountries: ['DE', 'FR', 'PL', 'AT'] },
  gisela_es: { euCountries: ['ES'] },

  // === 36 FOURNISSEURS DIRECTS CHINOIS AVEC ENTREPÔTS EN EUROPE ===
  // 6 conservés & vérifiés
  sunsky_online: { euCountries: ['DE', 'FR', 'ES', 'PL', 'CZ'], hasUk: true, hasChina: true },
  aliexpress_ds_api: { euCountries: ['ES', 'FR', 'PL'], hasChina: true },
  dhgate_api: { euCountries: ['DE', 'FR', 'ES', 'PL'], hasChina: true },
  banggood_api: { euCountries: ['CZ', 'ES', 'PL'], hasChina: true },
  lightinthebox_api: { euCountries: ['DE', 'FR', 'ES', 'PL'], hasChina: true },
  geekbuying_api: { euCountries: ['PL', 'DE', 'ES', 'IT'], hasChina: true },

  // 30 nouveaux fournisseurs directs Chinois avec entrepôts Europe vérifiés
  vevor_eu: { euCountries: ['DE', 'FR', 'PL', 'ES', 'CZ', 'IT'], hasUk: true, hasChina: true },
  gshopper_eu: { euCountries: ['FR', 'DE', 'ES', 'PL'], hasChina: true },
  buybestgear_eu: { euCountries: ['PL', 'DE', 'FR', 'IT', 'ES'], hasChina: true },
  tradingshenzhen_eu: { euCountries: ['DE', 'PL'], hasChina: true },
  ugreen_eu: { euCountries: ['DE', 'FR', 'NL', 'PL'], hasUk: true, hasChina: true },
  baseus_eu: { euCountries: ['DE', 'PL', 'ES', 'FR'], hasChina: true },
  anker_eu: { euCountries: ['DE', 'NL', 'FR'], hasUk: true, hasChina: true },
  ecoflow_eu: { euCountries: ['DE', 'NL', 'FR', 'PL'], hasUk: true, hasChina: true },
  bluetti_eu: { euCountries: ['DE', 'NL', 'FR', 'ES', 'PL'], hasUk: true, hasChina: true },
  dreame_eu: { euCountries: ['DE', 'FR', 'PL', 'ES', 'IT'], hasChina: true },
  roborock_eu: { euCountries: ['DE', 'FR', 'PL', 'NL'], hasChina: true },
  tineco_eu: { euCountries: ['DE', 'FR', 'PL', 'ES', 'IT'], hasChina: true },
  reolink_eu: { euCountries: ['DE', 'FR', 'PL', 'ES'], hasUk: true, hasChina: true },
  ezviz_eu: { euCountries: ['NL', 'DE', 'FR', 'ES', 'PL'], hasChina: true },
  switchbot_eu: { euCountries: ['DE', 'FR', 'NL', 'PL'], hasUk: true, hasChina: true },
  aqara_eu: { euCountries: ['DE', 'FR', 'NL', 'PL'], hasUk: true, hasChina: true },
  creality_eu: { euCountries: ['DE', 'PL', 'CZ', 'FR'], hasUk: true, hasChina: true },
  bambulab_eu: { euCountries: ['DE', 'NL'], hasUk: true, hasChina: true },
  anycubic_eu: { euCountries: ['DE', 'PL', 'ES', 'FR'], hasUk: true, hasChina: true },
  elegoo_eu: { euCountries: ['DE', 'CZ', 'PL', 'FR'], hasUk: true, hasChina: true },
  smallrig_eu: { euCountries: ['DE', 'NL', 'PL'], hasUk: true, hasChina: true },
  neewer_eu: { euCountries: ['DE', 'FR', 'ES', 'IT'], hasUk: true, hasChina: true },
  ulanzi_eu: { euCountries: ['DE', 'PL', 'FR'], hasUk: true, hasChina: true },
  engwe_eu: { euCountries: ['PL', 'DE', 'NL', 'FR'], hasUk: true, hasChina: true },
  kukirin_eu: { euCountries: ['PL', 'DE', 'FR', 'ES'], hasChina: true },
  blackview_eu: { euCountries: ['ES', 'FR', 'DE', 'PL'], hasChina: true },
  ulefone_eu: { euCountries: ['DE', 'ES', 'FR', 'PL'], hasChina: true },
  oukitel_eu: { euCountries: ['DE', 'PL', 'ES', 'FR'], hasChina: true },
  chuwi_eu: { euCountries: ['ES', 'DE', 'PL', 'FR'], hasChina: true },
  minisforum_eu: { euCountries: ['DE', 'NL'], hasUk: true, hasChina: true },
};

const EU_COUNTRY_CODES = new Set([
  'FR', 'DE', 'ES', 'IT', 'PL', 'NL', 'BE', 'CZ', 'LV', 'EE', 'HU', 'PT', 'AT', 'SE', 'DK', 'IE', 'RO', 'BG', 'SK', 'SI', 'LT', 'FI', 'GR', 'HR', 'LU',
]);

/**
 * Retourne les entrepôts (Europe + pays, UK, Chine) d'un module fournisseur.
 * Retourne null pour les modules utilitaires qui ne sont pas des fournisseurs.
 */
export function getSupplierWarehouseInfo(mod: ErpModule): SupplierWarehouseInfo | null {
  if (mod.category !== 'supplier_connector') return null;

  const known = SUPPLIER_WAREHOUSE_MAP[mod.code];
  if (known) {
    const euCountries = known.euCountries || [];
    return {
      euCountries,
      hasEu: euCountries.length > 0,
      hasUk: Boolean(known.hasUk),
      hasChina: Boolean(known.hasChina),
    };
  }

  // Repli automatique pour tout futur connecteur fournisseur basé sur son configSchema (warehousePreference)
  const whField = (mod.configSchema || []).find((f) => f.key === 'warehousePreference');
  if (!whField || !Array.isArray(whField.options) || whField.options.length === 0) {
    return null;
  }

  const euSet = new Set<string>();
  let hasEu = false;
  let hasUk = false;
  let hasChina = false;

  for (const opt of whField.options) {
    const raw = `${opt.value || ''} ${opt.label || ''}`.toUpperCase();
    if (/\bCN\b|CN_|CHINE|CHINA|SHENZHEN|HANGZHOU|YIWU|GUANGZHOU|SHANGHAI|HONG\s*KONG/.test(raw)) {
      hasChina = true;
    }
    if (/\bUK\b|\bGB\b|UK_|ROYAUME-UNI|ANGLETERRE/.test(raw)) {
      hasUk = true;
    }
    if (/\bEU\b|\bUE\b|EUROPE/.test(raw)) {
      hasEu = true;
    }
    const tokens = raw.match(/\b[A-Z]{2}\b/g) || [];
    for (const tk of tokens) {
      if (EU_COUNTRY_CODES.has(tk)) {
        euSet.add(tk);
        hasEu = true;
      }
    }
  }

  if (!hasEu && !hasUk && !hasChina) return null;
  return {
    euCountries: Array.from(euSet),
    hasEu,
    hasUk,
    hasChina,
  };
}
