import type { ErpModule, Supplier } from '../types/erp.ts';

/**
 * Détermine si un fournisseur est rattaché à un module dropshipping connu (`supplier_connector`).
 */
export function findLinkedSupplierModule(
  supplier: Supplier,
  modules: ErpModule[] | undefined | null
): ErpModule | undefined {
  const allModules = (Array.isArray(modules) ? modules : []).filter(
    (m) => m.category === 'supplier_connector'
  );
  const supModLower = (supplier.moduleCode || '').trim().toLowerCase();
  const supCodeLower = (supplier.code || '').trim().toLowerCase();
  const supNameLower = (supplier.name || '').trim().toLowerCase();

  if (supModLower === 'manual' || supplier.type === 'wholesale') {
    return undefined;
  }

  return allModules.find((mod) => {
    const modCodeLower = (mod.code || '').toLowerCase();
    const prefix = modCodeLower.split('_')[0];
    const modNameLower = (mod.name || '').toLowerCase();
    if (supModLower && supModLower === modCodeLower) return true;
    if (supCodeLower && supCodeLower === modCodeLower) return true;
    if (
      supModLower === '' &&
      prefix.length >= 3 &&
      (supCodeLower === prefix || supCodeLower.startsWith(`${prefix}_`) || (supNameLower && modNameLower.includes(supNameLower) && supNameLower.length >= 4))
    ) {
      return true;
    }
    return false;
  });
}

/**
 * Retourne TOUS les fournisseurs actifs utilisables dans le logiciel :
 * 1) Les fournisseurs dropshipping dont le module API (`supplier_connector`) est ACTIVÉ,
 * 2) Les fournisseurs ajoutés manuellement (non rattachés à un module désactivé) qui sont actifs (`isActive === true`).
 * Les fournisseurs de modules dropshipping désactivés restent strictement masqués.
 */
export function getActiveDropshipSuppliers(
  suppliers: Supplier[] | undefined | null,
  modules: ErpModule[] | undefined | null,
  options?: { includeInternal?: boolean }
): Supplier[] {
  const allSuppliers = Array.isArray(suppliers) ? suppliers : [];
  const allModules = Array.isArray(modules) ? modules : [];

  const activeMods = allModules.filter(
    (m) => m.category === 'supplier_connector' && m.isEnabled
  );

  const matched: Supplier[] = [];
  const seenIds = new Set<number>();

  // 1. Fournisseurs dont le module Dropshipping est activé
  for (const mod of activeMods) {
    const modCodeLower = (mod.code || '').toLowerCase();
    const prefix = modCodeLower.split('_')[0];
    const modNameLower = (mod.name || '').toLowerCase();

    const found =
      allSuppliers.find((s) => (s.moduleCode || '').toLowerCase() === modCodeLower) ||
      allSuppliers.find((s) => (s.code || '').toLowerCase() === modCodeLower) ||
      allSuppliers.find(
        (s) =>
          (prefix.length >= 2 && (s.code || '').toLowerCase().includes(prefix)) ||
          (prefix.length >= 2 && (s.name || '').toLowerCase().includes(prefix)) ||
          (s.name && modNameLower.includes(s.name.toLowerCase()))
      );

    if (found && !seenIds.has(found.id)) {
      seenIds.add(found.id);
      matched.push(found);
    }
  }

  // 2. Fournisseurs ajoutés manuellement (actifs et non rattachés à un module dropshipping désactivé)
  for (const s of allSuppliers) {
    if (seenIds.has(s.id)) continue;
    if (s.type === 'internal' || s.code === 'internal_stock') continue;
    if (!s.isActive) continue;
    const linkedMod = findLinkedSupplierModule(s, allModules);
    if (!linkedMod || linkedMod.isEnabled) {
      seenIds.add(s.id);
      matched.push(s);
    }
  }

  if (options?.includeInternal) {
    for (const s of allSuppliers) {
      if (seenIds.has(s.id)) continue;
      if (s.type === 'internal' || s.code === 'internal_stock') {
        seenIds.add(s.id);
        matched.push(s);
      }
    }
  }

  return matched.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/**
 * Vérifie si un fournisseur donné est actif (module dropshipping activé OU fournisseur manuel actif).
 */
export function isSupplierModuleActive(
  supplier: Supplier | null | undefined,
  modules: ErpModule[] | undefined | null
): boolean {
  if (!supplier) return false;
  if (supplier.type === 'internal' || supplier.code === 'internal_stock') return true;
  const active = getActiveDropshipSuppliers([supplier], modules);
  return active.length > 0;
}
