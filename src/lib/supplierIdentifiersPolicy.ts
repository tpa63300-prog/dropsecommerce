export type SupplierIdentifierFieldKey = 'supplierSku' | 'supplierEan13' | 'supplierMpn';

export type SupplierFieldEditMode = 'admin_only' | 'selected_employees' | 'nobody';

export interface SupplierFieldEditRule {
  mode: SupplierFieldEditMode;
  allowedEmployeeIds: number[];
}

export interface SupplierIdentifiersEditPolicy {
  supplierSku: SupplierFieldEditRule;
  supplierEan13: SupplierFieldEditRule;
  supplierMpn: SupplierFieldEditRule;
}

export const DEFAULT_SUPPLIER_FIELD_RULE: SupplierFieldEditRule = {
  mode: 'admin_only',
  allowedEmployeeIds: [],
};

export const DEFAULT_SUPPLIER_IDENTIFIERS_POLICY: SupplierIdentifiersEditPolicy = {
  supplierSku: { ...DEFAULT_SUPPLIER_FIELD_RULE },
  supplierEan13: { ...DEFAULT_SUPPLIER_FIELD_RULE },
  supplierMpn: { ...DEFAULT_SUPPLIER_FIELD_RULE },
};

export const SUPPLIER_FIELD_LABELS: Record<
  SupplierIdentifierFieldKey,
  { short: string; full: string; description: string }
> = {
  supplierSku: {
    short: 'SKU fournisseur',
    full: 'SKU fournisseur (référence d’origine)',
    description:
      'S’applique aux fournisseurs manuels et de dropshipping (API, scraper, import automatique, Studio Pré-Import, etc.).',
  },
  supplierEan13: {
    short: 'EAN fournisseur',
    full: 'Code EAN-13 fournisseur (d’origine)',
    description:
      'S’applique aux fournisseurs manuels et de dropshipping (API, scraper, import automatique, Studio Pré-Import, etc.).',
  },
  supplierMpn: {
    short: 'MPN fournisseur',
    full: 'Code fabricant / MPN fournisseur (d’origine)',
    description:
      'S’applique aux fournisseurs manuels et de dropshipping (API, scraper, import automatique, Studio Pré-Import, etc.).',
  },
};

export function normalizeSupplierFieldRule(raw: any): SupplierFieldEditRule {
  const modeRaw = raw?.mode;
  const mode: SupplierFieldEditMode =
    modeRaw === 'admin_only' || modeRaw === 'selected_employees' || modeRaw === 'nobody'
      ? modeRaw
      : 'admin_only';
  const ids: number[] = Array.isArray(raw?.allowedEmployeeIds)
    ? Array.from(
        new Set<number>(
          raw.allowedEmployeeIds
            .map((v: any) => Number(v))
            .filter((n: number) => Number.isInteger(n) && n > 0)
        )
      )
    : [];
  return { mode, allowedEmployeeIds: ids };
}

export function normalizeSupplierIdentifiersPolicy(raw: any): SupplierIdentifiersEditPolicy {
  return {
    supplierSku: normalizeSupplierFieldRule(raw?.supplierSku),
    supplierEan13: normalizeSupplierFieldRule(raw?.supplierEan13),
    supplierMpn: normalizeSupplierFieldRule(raw?.supplierMpn),
  };
}

export function getSupplierIdentifiersPolicyFromAdminUi(
  adminUiConfig?: Record<string, any> | null
): SupplierIdentifiersEditPolicy {
  return normalizeSupplierIdentifiersPolicy(adminUiConfig?.supplierIdentifiersPolicy);
}

/**
 * Détermine si un employé donné a le droit de modifier un champ fournisseur existant
 * (SKU fournisseur, EAN fournisseur ou MPN fournisseur).
 */
export function canEditSupplierIdentifier(
  policy: SupplierIdentifiersEditPolicy | null | undefined,
  field: SupplierIdentifierFieldKey,
  employee?: { id?: number | null; isSuperAdmin?: boolean | null } | null
): boolean {
  const normalized = normalizeSupplierIdentifiersPolicy(policy);
  const rule = normalized[field];
  if (rule.mode === 'nobody') return false;
  if (rule.mode === 'admin_only') return Boolean(employee?.isSuperAdmin);
  if (rule.mode === 'selected_employees') {
    if (!employee?.id) return false;
    return rule.allowedEmployeeIds.includes(Number(employee.id));
  }
  return false;
}

export function describeSupplierFieldRule(
  rule: SupplierFieldEditRule,
  employees?: Array<{ id: number; firstName: string; lastName: string }>
): string {
  if (rule.mode === 'nobody') {
    return 'Verrouillé pour tous (lecture seule)';
  }
  if (rule.mode === 'admin_only') {
    return 'Administrateurs uniquement';
  }
  const count = rule.allowedEmployeeIds.length;
  if (count === 0) {
    return 'Aucun employé sélectionné (lecture seule pour tous)';
  }
  if (employees && employees.length > 0 && count <= 2) {
    const names = rule.allowedEmployeeIds
      .map((id) => {
        const emp = employees.find((e) => e.id === id);
        return emp ? `${emp.firstName} ${emp.lastName}`.trim() : `#${id}`;
      })
      .join(', ');
    return `Employés autorisés : ${names}`;
  }
  return `${count} employé${count > 1 ? 's' : ''} sélectionné${count > 1 ? 's' : ''}`;
}
