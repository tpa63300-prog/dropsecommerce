import type { ErpModule, Supplier } from '../types/erp.ts';

/**
 * Retourne UNIQUEMENT les fournisseurs dropshipping dont le module API correspondant
 * (category === 'supplier_connector') est actuellement ACTIVÉ (isEnabled === true).
 * Utilisé partout dans le logiciel afin de ne jamais afficher ou proposer un fournisseur
 * dropshipping dont le module est désactivé.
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
 * Vérifie si un fournisseur donné possède son module dropshipping activé.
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
