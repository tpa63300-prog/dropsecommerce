/**
 * Translittération automatique ASCII pour l'envoi de commandes API vers les fournisseurs
 * hors UE (notamment Chine : Sunsky Online, AliExpress, CJ Dropshipping, Banggood, DHgate...)
 * qui rejettent ou corrompent les caractères accentués, ligatures et symboles spéciaux.
 */

const SPECIAL_CHAR_MAP: Record<string, string> = {
  'œ': 'oe',
  'Œ': 'OE',
  'æ': 'ae',
  'Æ': 'AE',
  'ß': 'ss',
  'ø': 'o',
  'Ø': 'O',
  'ł': 'l',
  'Ł': 'L',
  'đ': 'd',
  'Đ': 'D',
  'ð': 'd',
  'Ð': 'D',
  'þ': 'th',
  'Þ': 'TH',
  '€': 'EUR',
  '£': 'GBP',
  '°': ' ',
  'º': ' ',
  'ª': ' ',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
  '«': '"',
  '»': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  ' ': ' ',
  '·': ' ',
};

export function sanitizeForSupplierAscii(input?: string | null): string {
  if (!input || typeof input !== 'string') return '';
  let out = '';
  for (const ch of input) {
    out += SPECIAL_CHAR_MAP[ch] !== undefined ? SPECIAL_CHAR_MAP[ch] : ch;
  }
  // NFD decomposition strips diacritics (é -> e, è -> e, ç -> c, à -> a, ü -> u, ñ -> n...)
  out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Keep only safe printable ASCII characters accepted by Chinese & international shipping APIs
  out = out.replace(/[^\x20-\x7E]/g, ' ');
  // Collapse redundant spaces
  return out.replace(/\s+/g, ' ').trim();
}

export interface AddressSanitizationDiff {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface SanitizedShippingResult<T extends Record<string, any>> {
  sanitized: T;
  changes: AddressSanitizationDiff[];
  hasChanges: boolean;
}

const FIELD_LABELS: Record<string, string> = {
  firstName: 'Prénom',
  lastName: 'Nom',
  company: 'Société',
  address1: 'Adresse ligne 1',
  address2: 'Adresse ligne 2',
  postalCode: 'Code postal',
  city: 'Ville',
  phone: 'Téléphone',
};

export function sanitizeAddressForSupplierApi<T extends Record<string, any>>(
  address: T | null | undefined,
  enabled = true
): SanitizedShippingResult<T> {
  const src = (address || {}) as T;
  if (!enabled) {
    return { sanitized: { ...src }, changes: [], hasChanges: false };
  }
  const sanitized: Record<string, any> = { ...src };
  const changes: AddressSanitizationDiff[] = [];

  for (const field of ['firstName', 'lastName', 'company', 'address1', 'address2', 'postalCode', 'city', 'phone']) {
    if (typeof src[field] === 'string') {
      const before = src[field];
      const after = sanitizeForSupplierAscii(before);
      sanitized[field] = after;
      if (before !== after) {
        changes.push({
          field,
          label: FIELD_LABELS[field] || field,
          before,
          after,
        });
      }
    }
  }

  return {
    sanitized: sanitized as T,
    changes,
    hasChanges: changes.length > 0,
  };
}

export function isNonEuOrChinaSupplier(supplier: { code?: string; name?: string; moduleCode?: string; notes?: string } | null | undefined): boolean {
  if (!supplier) return false;
  const hay = `${supplier.code || ''} ${supplier.name || ''} ${supplier.moduleCode || ''} ${supplier.notes || ''}`.toLowerCase();
  return /sunsky|chine|china|shenzhen|hangzhou|yiwu|aliexpress|cj|banggood|dhgate|eprolo|tvcmall|chinabrands|lightinthebox|geekbuying|supdropshipping|udroppy|temu|1688|taobao|_cn\b/.test(hay);
}
