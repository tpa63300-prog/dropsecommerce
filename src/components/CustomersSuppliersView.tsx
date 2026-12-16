import React, { useState, useMemo, useEffect, useDeferredValue } from 'react';
import { AdminPaginationBar } from './AdminPaginationBar.tsx';
import {
  BootstrapData,
  Brand,
  Customer,
  CustomerBankRib,
  CustomerBillingAddress,
  Supplier,
  SupplierImportDraft,
  MARKETPLACE_LABELS,
  formatEur,
} from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { SortableTh, useTableSort } from './SortableTableHeader.tsx';
import {
  Plus,
  Search,
  ExternalLink,
  Edit3,
  Trash2,
  X,
  CheckCircle2,
  Ban,
  Sparkles,
  FileEdit,
  Upload,
  Maximize2,
  Award,
  Building2,
  Save,
  Image as ImageIcon,
  Globe,
  MapPin,
  Landmark,
  KeyRound,
  User as UserIcon,
  Eye,
  EyeOff,
  Copy,
  RefreshCw,
  Mail,
  Star,
  SlidersHorizontal,
} from 'lucide-react';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { SupplierImportWorkbench } from './SupplierImportWorkbench.tsx';
import { CustomerEditModal, type CustomerModalTab } from './CustomerEditModal.tsx';
import { ListColumnsConfigModal } from './ListColumnsConfigModal.tsx';
import { resolveListColumns } from '../lib/listColumns.ts';
import { formatDualEurUsd } from '../lib/currency.ts';

function resizeImageToCanvas(
  srcUrl: string,
  widthPx: number,
  heightPx: number,
  fitMode: 'contain' | 'cover'
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = widthPx;
        canvas.height = heightPx;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas indisponible'));
        ctx.clearRect(0, 0, widthPx, heightPx);

        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) return reject(new Error('Image invalide'));

        if (fitMode === 'cover') {
          const scale = Math.max(widthPx / iw, heightPx / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          const dx = (widthPx - dw) / 2;
          const dy = (heightPx - dh) / 2;
          ctx.drawImage(img, dx, dy, dw, dh);
        } else {
          const scale = Math.min(widthPx / iw, heightPx / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          const dx = (widthPx - dw) / 2;
          const dy = (heightPx - dh) / 2;
          ctx.drawImage(img, dx, dy, dw, dh);
        }
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Impossible de charger cette image (CORS ou URL inaccessible).'));
    img.src = srcUrl;
  });
}

interface SharedViewProps {
  data: BootstrapData;
  forcedSubTab?: 'suppliers' | 'brands';
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onNavigateModules?: () => void;
}

// ============================================================================
// CLIENTS (Facturation séparée, RIB bancaires illimités, Source, Mot de passe)
// ============================================================================
export const CustomersView: React.FC<SharedViewProps> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [modalCustomer, setModalCustomer] = useState<Partial<Customer> | null>(null);
  const [modalTab, setModalTab] = useState<CustomerModalTab>('identity');
  const deferredSearch = useDeferredValue(search);
  const [custPage, setCustPage] = useState(1);
  const [custPageSize, setCustPageSize] = useState(50);

  useEffect(() => {
    setCustPage(1);
  }, [deferredSearch, sourceFilter]);

  // Agrégation O(N) des commandes par client (évite un O(Clients × Commandes) lors du tri et du rendu)
  const customerOrdersStatsMap = useMemo(() => {
    const map = new Map<number, { count: number; totalTtc: number }>();
    for (const o of data.orders) {
      if (!o.customerId) continue;
      const prev = map.get(o.customerId) || { count: 0, totalTtc: 0 };
      prev.count += 1;
      prev.totalTtc += o.totalTtc;
      map.set(o.customerId, prev);
    }
    return map;
  }, [data.orders]);

  const filtered = useMemo(() => {
    const q = deferredSearch.toLowerCase().trim();
    return data.customers.filter((c) => {
      const matchesQ =
        !q ||
        `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (MARKETPLACE_LABELS[c.marketplaceSource] || c.marketplaceSource).toLowerCase().includes(q);
      const matchesSource = sourceFilter === 'all' || c.marketplaceSource === sourceFilter;
      return matchesQ && matchesSource;
    });
  }, [data.customers, deferredSearch, sourceFilter]);

  const openCreate = () => {
    setModalTab('identity');
    setModalCustomer({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      company: '',
      marketplaceSource: 'boutique_directe',
      marketplaceCustomerId: '',
      address: '',
      postalCode: '',
      city: '',
      countryIso: 'FR',
      hasSeparateBillingAddress: false,
      billingAddress: null,
      bankRibs: [],
      notes: '',
      isActive: true,
    });
  };

  const openEdit = (c: Customer, initialTab: CustomerModalTab = 'identity') => {
    setModalTab(initialTab);
    setModalCustomer({
      ...c,
      hasSeparateBillingAddress: Boolean(c.hasSeparateBillingAddress),
      billingAddress: c.billingAddress || null,
      bankRibs: Array.isArray(c.bankRibs) ? c.bankRibs : [],
    });
  };

  const toggleCustomerActive = async (c: Customer) => {
    try {
      await apiFetch(`/api/customers/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          firstName: c.firstName,
          lastName: c.lastName,
          email: c.email,
          phone: c.phone,
          company: c.company,
          marketplaceSource: c.marketplaceSource,
          marketplaceCustomerId: c.marketplaceCustomerId,
          address: c.address,
          postalCode: c.postalCode,
          city: c.city,
          countryIso: c.countryIso,
          hasSeparateBillingAddress: Boolean(c.hasSeparateBillingAddress),
          billingAddress: c.billingAddress || null,
          bankRibs: c.bankRibs || [],
          notes: c.notes,
          isActive: !c.isActive,
        }),
      });
      onToast(`Compte client ${c.firstName} ${c.lastName} ${!c.isActive ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const getSourceBadgeClass = (src: string) => {
    if (src === 'boutique_directe') return 'bg-blue-50 text-blue-800 border-blue-200';
    if (src === 'sur_place') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    return 'bg-amber-50 text-amber-800 border-amber-200';
  };

  const [showColumnsModal, setShowColumnsModal] = useState(false);
  const activeCustomerCols = resolveListColumns(
    'customers',
    data.company?.adminUiConfig?.listColumnsConfig
  ).filter((c) => c.visible);

  const {
    sort: custSort,
    toggleSort: toggleCustSort,
    sortedItems: sortedCustomers,
  } = useTableSort(
    filtered,
    useMemo(
      () => ({
        name: (c: Customer) => `${c.firstName} ${c.lastName}`,
        contact: (c: Customer) => c.email,
        address: (c: Customer) => `${c.city} ${c.postalCode}`,
        source: (c: Customer) => c.marketplaceSource || '',
        orders_stats: (c: Customer) => customerOrdersStatsMap.get(c.id)?.totalTtc || 0,
        rib_status: (c: Customer) => c.bankRibs?.length || 0,
        active: (c: Customer) => (c.isActive ? 1 : 0),
      }),
      [customerOrdersStatsMap]
    )
  );

  const paginatedCustomers = useMemo(() => {
    const start = (custPage - 1) * custPageSize;
    return sortedCustomers.slice(start, start + custPageSize);
  }, [sortedCustomers, custPage, custPageSize]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Clients & Comptes ({data.customers.length})</h2>
          <p className="text-xs text-slate-500">
            Gérez les fiches clients, sources d’origine (site, sur place, marketplaces), adresses de livraison/facturation, RIB bancaires de remboursement et mots de passe.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowColumnsModal(true)}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Colonnes &amp; Liens</span>
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={openCreate}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Nouveau client</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un client par nom, email, ville ou source..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="all">Toutes sources clients</option>
            {Object.entries(MARKETPLACE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                {activeCustomerCols.map((col) => (
                  <SortableTh
                    key={col.id}
                    label={col.customLabel || col.def.label}
                    sortKey={(col.id in { name: 1, contact: 1, address: 1, source: 1, orders_stats: 1, rib_status: 1 } ? col.id : 'name') as any}
                    sort={custSort}
                    onSort={toggleCustSort}
                    align={col.id === 'orders_stats' ? 'right' : col.id === 'rib_status' ? 'center' : 'left'}
                    className="py-2.5 px-4"
                  />
                ))}
                <SortableTh label="Compte" sortKey="active" sort={custSort} onSort={toggleCustSort} align="center" className="py-2.5 px-4" />
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedCustomers.map((c) => {
                const stats = customerOrdersStatsMap.get(c.id) || { count: 0, totalTtc: 0 };
                const custOrdersCount = stats.count;
                const spent = stats.totalTtc;
                const ribCount = c.bankRibs?.length || 0;
                const copyField = (val: string, label: string) => {
                  if (!val) return;
                  navigator.clipboard?.writeText(val);
                  onToast(`${label} copié : ${val}`);
                };

                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    {activeCustomerCols.map((col) => {
                      const det = col.detailLevel === 'detailed';
                      const act = col.clickAction;
                      switch (col.id) {
                        case 'name':
                          return (
                            <td key={col.id} className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => {
                                  if (act === 'open_customer_modal') openEdit(c, 'identity');
                                  else if (act === 'copy_value') copyField(`${c.firstName} ${c.lastName}`, 'Nom client');
                                }}
                                className={`text-left group ${act !== 'none' ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                <div className={`font-medium text-slate-900 ${act !== 'none' ? 'group-hover:text-blue-700 group-hover:underline' : ''}`}>
                                  {c.firstName} {c.lastName}
                                  {det && c.company ? (
                                    <span className="text-xs text-slate-400 font-normal"> · {c.company}</span>
                                  ) : null}
                                </div>
                                {det && c.notes && (
                                  <div className="text-[11px] text-slate-400 truncate max-w-[220px]">{c.notes}</div>
                                )}
                              </button>
                            </td>
                          );

                        case 'contact':
                          return (
                            <td
                              key={col.id}
                              className="py-3 px-4 text-xs text-slate-600"
                              onClick={() => {
                                if (act === 'copy_value') copyField(c.email, 'Email');
                                else if (act === 'open_customer_modal') openEdit(c, 'identity');
                              }}
                            >
                              <div className={act !== 'none' ? 'cursor-pointer hover:text-blue-700 hover:underline' : ''}>
                                {c.email}
                              </div>
                              {det && (
                                <div className="text-[11px] text-slate-400">
                                  {c.phone || 'Sans tél.'} {c.hasPassword ? '· Accès sécurisé' : ''}
                                </div>
                              )}
                            </td>
                          );

                        case 'source':
                          return (
                            <td
                              key={col.id}
                              className="py-3 px-4 text-xs"
                              onClick={() => {
                                if (act === 'filter_by_value') setSourceFilter(c.marketplaceSource);
                                else if (act === 'open_customer_modal') openEdit(c, 'identity');
                              }}
                            >
                              <span
                                className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${
                                  act !== 'none' ? 'cursor-pointer' : ''
                                } ${getSourceBadgeClass(c.marketplaceSource)}`}
                              >
                                {MARKETPLACE_LABELS[c.marketplaceSource] || c.marketplaceSource}
                              </span>
                              {det && c.marketplaceCustomerId && (
                                <div className="font-mono text-[10px] text-slate-400 mt-0.5">{c.marketplaceCustomerId}</div>
                              )}
                            </td>
                          );

                        case 'address':
                          return (
                            <td
                              key={col.id}
                              className="py-3 px-4 text-xs text-slate-600"
                              onClick={() => {
                                if (act === 'copy_value') copyField(`${c.address}, ${c.postalCode} ${c.city} (${c.countryIso})`, 'Adresse');
                                else if (act === 'open_customer_modal') openEdit(c, 'addresses');
                              }}
                            >
                              <div className={act !== 'none' ? 'cursor-pointer hover:text-blue-700' : ''}>
                                {c.postalCode} {c.city} ({c.countryIso})
                              </div>
                              {det && (
                                <>
                                  {c.address && <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{c.address}</div>}
                                  {c.hasSeparateBillingAddress && c.billingAddress?.city && (
                                    <div className="text-[10px] text-indigo-700 font-medium">
                                      Facturation : {c.billingAddress.postalCode} {c.billingAddress.city}
                                    </div>
                                  )}
                                </>
                              )}
                            </td>
                          );

                        case 'orders_stats':
                          return (
                            <td
                              key={col.id}
                              className="py-3 px-4 text-right font-mono text-xs tabular-nums"
                              onClick={() => act === 'open_customer_modal' && openEdit(c, 'identity')}
                            >
                              <div className="font-semibold text-slate-900">
                                {custOrdersCount} cmd · {formatEur(spent)}
                              </div>
                              {det && spent > 0 && (
                                <div className="text-[10px] text-slate-400">
                                  {formatDualEurUsd(spent, data.currencies)}
                                </div>
                              )}
                            </td>
                          );

                        case 'rib_status':
                          return (
                            <td key={col.id} className="py-3 px-4 text-center">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEdit(c, 'ribs')}
                                  className={`px-2 py-0.5 rounded border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                                    ribCount > 0
                                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                      : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                                  }`}
                                >
                                  <Landmark className="w-3 h-3" />
                                  <span>{ribCount} RIB</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEdit(c, 'security')}
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                                    c.hasPassword
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100'
                                  }`}
                                >
                                  <KeyRound className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                          );

                        default:
                          return <td key={col.id} className="py-3 px-4 text-xs">—</td>;
                      }
                    })}
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => toggleCustomerActive(c)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                          c.isActive
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {c.isActive ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                        {c.isActive ? 'Actif' : 'Inactif'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => openEdit(c, 'identity')}
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer disabled:opacity-40"
                          title="Modifier le client"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer le compte client',
                              itemName: `${c.firstName} ${c.lastName}`,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/customers/${c.id}`, { method: 'DELETE' });
                                onToast('Client supprimé.');
                                await onRefresh();
                              },
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          title="Supprimer le client"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <AdminPaginationBar
          totalItems={sortedCustomers.length}
          page={custPage}
          pageSize={custPageSize}
          onPageChange={setCustPage}
          onPageSizeChange={setCustPageSize}
          itemLabel="clients"
        />
      </div>

      <ListColumnsConfigModal
        isOpen={showColumnsModal}
        onClose={() => setShowColumnsModal(false)}
        initialListKey="customers"
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
      />

      {modalCustomer && (
        <CustomerEditModal
          customer={modalCustomer}
          initialTab={modalTab}
          data={data}
          onClose={() => setModalCustomer(null)}
          onSaved={onRefresh}
          onToast={onToast}
        />
      )}
    </div>
  );
};

// ============================================================================
// FOURNISSEURS MULTI-SOURCES + STUDIO PRÉ-IMPORT PRODUIT + BROUILLONS
// ============================================================================
export const SuppliersView: React.FC<SharedViewProps> = ({
  data,
  forcedSubTab,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onNavigateModules,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<'suppliers' | 'brands'>(forcedSubTab || 'suppliers');
  const activeSubTab: 'suppliers' | 'brands' = forcedSubTab || internalSubTab;
  const setActiveSubTab = (t: 'suppliers' | 'brands') => setInternalSubTab(t);
  const [supplierRegionFilter, setSupplierRegionFilter] = useState<'all' | 'europe' | 'chine' | 'internal'>('all');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierStatusFilter, setSupplierStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modalSupplier, setModalSupplier] = useState<Partial<Supplier> | null>(null);
  const [modalBrand, setModalBrand] = useState<Partial<Brand> | null>(null);
  const [saving, setSaving] = useState(false);
  const [resizingAll, setResizingAll] = useState(false);
  const [brandLogoCfg, setBrandLogoCfg] = useState<{ widthPx: number; heightPx: number; fitMode: 'contain' | 'cover' }>(() => ({
    widthPx: data.company?.brandLogoConfig?.widthPx || 96,
    heightPx: data.company?.brandLogoConfig?.heightPx || 96,
    fitMode: data.company?.brandLogoConfig?.fitMode || 'contain',
  }));
  const [workbenchState, setWorkbenchState] = useState<{
    supplier: Supplier;
    draft?: SupplierImportDraft | null;
  } | null>(null);

  const getSupplierOrigin = (sup: Supplier): { zone: 'europe' | 'chine' | 'internal'; tag: string; cleanNotes: string } => {
    if (sup.type === 'internal') {
      return { zone: 'internal', tag: 'Entrepôt interne · FR', cleanNotes: sup.notes || '' };
    }
    const raw = sup.notes || '';
    const match = raw.match(/^\[([^\]]+)\]\s*(.*)$/);
    const tag = match ? match[1] : '';
    const cleanNotes = match ? match[2] : raw;
    const lowerTag = tag.toLowerCase();
    const lowerCode = (sup.code || '').toLowerCase();
    if (
      lowerTag.startsWith('europe') ||
      lowerCode.endsWith('_eu') ||
      lowerCode.endsWith('_fr')
    ) {
      return { zone: 'europe', tag: tag || 'Europe · UE', cleanNotes };
    }
    if (
      lowerTag.startsWith('chine') ||
      lowerCode.endsWith('_cn') ||
      lowerCode.includes('sunsky') ||
      lowerCode.includes('cj_') ||
      lowerCode.includes('ali')
    ) {
      return { zone: 'chine', tag: tag || 'Chine', cleanNotes };
    }
    return {
      zone: sup.currency === 'EUR' ? 'europe' : 'chine',
      tag: tag || (sup.currency === 'EUR' ? 'Europe' : 'Chine / International'),
      cleanNotes,
    };
  };

  const supplierCounts = {
    all: data.suppliers.length,
    europe: data.suppliers.filter((s) => getSupplierOrigin(s).zone === 'europe').length,
    chine: data.suppliers.filter((s) => getSupplierOrigin(s).zone === 'chine').length,
    internal: data.suppliers.filter((s) => getSupplierOrigin(s).zone === 'internal').length,
  };

  const filteredSuppliers = data.suppliers.filter((sup) => {
    const origin = getSupplierOrigin(sup);
    if (supplierRegionFilter !== 'all' && origin.zone !== supplierRegionFilter) return false;
    if (supplierStatusFilter === 'active' && !sup.isActive) return false;
    if (supplierStatusFilter === 'inactive' && sup.isActive) return false;
    const q = supplierSearch.trim().toLowerCase();
    if (q) {
      const hay = `${sup.name} ${sup.code} ${sup.notes || ''} ${sup.website || ''} ${origin.tag}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const openNewSupplier = () =>
    setModalSupplier({
      name: '',
      code: '',
      type: 'dropshipping',
      website: '',
      contactEmail: '',
      contactPhone: '',
      currency: 'EUR',
      defaultLeadTimeDays: 5,
      defaultBufferStock: 5,
      defaultShippingCostHt: 4.5,
      notes: '',
      isActive: true,
    });

  const openNewBrand = () =>
    setModalBrand({
      name: '',
      website: '',
      description: '',
      logoUrl: '',
      isActive: true,
    });

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalSupplier) return;
    setSaving(true);
    try {
      const payload = {
        name: modalSupplier.name || '',
        code:
          modalSupplier.code ||
          (modalSupplier.name || 'fourn').toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        type: modalSupplier.type || 'dropshipping',
        website: modalSupplier.website || '',
        contactEmail: modalSupplier.contactEmail || '',
        contactPhone: modalSupplier.contactPhone || '',
        currency: modalSupplier.currency || 'EUR',
        defaultLeadTimeDays: Number(modalSupplier.defaultLeadTimeDays ?? 5),
        defaultBufferStock: Number(modalSupplier.defaultBufferStock ?? 5),
        defaultShippingCostHt: Number(modalSupplier.defaultShippingCostHt ?? 4.5),
        moduleCode: modalSupplier.moduleCode || '',
        notes: modalSupplier.notes || '',
        isActive: modalSupplier.isActive !== false,
      };
      if (modalSupplier.id) {
        await apiFetch(`/api/suppliers/${modalSupplier.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Fournisseur mis à jour.');
      } else {
        await apiFetch('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Fournisseur ajouté avec succès.');
      }
      setModalSupplier(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleSupplierActive = async (sup: Supplier) => {
    try {
      await apiFetch(`/api/suppliers/${sup.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...sup, isActive: !sup.isActive }),
      });
      onToast(`Fournisseur ${sup.name} ${!sup.isActive ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalBrand) return;
    setSaving(true);
    try {
      let finalLogoUrl = modalBrand.logoUrl || '';
      // Auto-resize uploaded data URL logo to configured uniform size
      if (finalLogoUrl.startsWith('data:image/')) {
        try {
          finalLogoUrl = await resizeImageToCanvas(
            finalLogoUrl,
            brandLogoCfg.widthPx,
            brandLogoCfg.heightPx,
            brandLogoCfg.fitMode
          );
        } catch {
          // keep original if canvas fails
        }
      }
      const payload = {
        name: modalBrand.name || '',
        website: modalBrand.website || '',
        description: modalBrand.description || '',
        logoUrl: finalLogoUrl,
        isActive: modalBrand.isActive !== false,
      };
      if (modalBrand.id) {
        await apiFetch(`/api/brands/${modalBrand.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast(`Marque « ${payload.name} » mise à jour.`);
      } else {
        await apiFetch('/api/brands', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast(`Marque « ${payload.name} » créée.`);
      }
      setModalBrand(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleBrandActive = async (b: Brand) => {
    try {
      await apiFetch(`/api/brands/${b.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: b.name,
          website: b.website,
          description: b.description,
          logoUrl: b.logoUrl,
          isActive: !b.isActive,
        }),
      });
      onToast(`Marque « ${b.name} » ${!b.isActive ? 'activée' : 'désactivée'}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleUploadBrandLogo = (file: File) => {
    if (!file.type.startsWith('image/')) {
      onToast('Veuillez sélectionner une image PNG, JPG ou WebP.', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onToast('Image trop lourde (max 2 Mo).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setModalBrand((prev) => (prev ? { ...prev, logoUrl: reader.result as string } : prev));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBrandLogoConfig = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch('/api/settings/company', {
        method: 'PUT',
        body: JSON.stringify({
          ...data.company,
          brandLogoConfig: brandLogoCfg,
        }),
      });
      onToast(`Format uniforme enregistré (${brandLogoCfg.widthPx} × ${brandLogoCfg.heightPx} px).`);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBatchResizeBrands = async () => {
    if (!canWrite) return;
    const brandsWithLogo = data.brands.filter((b) => b.logoUrl && b.logoUrl.trim().length > 0);
    setResizingAll(true);
    try {
      // 1. Save preferred uniform size on companySettings first
      await apiFetch('/api/settings/company', {
        method: 'PUT',
        body: JSON.stringify({
          ...data.company,
          brandLogoConfig: brandLogoCfg,
        }),
      });

      if (brandsWithLogo.length === 0) {
        onToast(`Format uniforme ${brandLogoCfg.widthPx} × ${brandLogoCfg.heightPx} px enregistré. Ajoutez des logos aux marques pour les redimensionner.`);
        await onRefresh();
        return;
      }

      let resizedCount = 0;
      let skippedCount = 0;
      for (const b of brandsWithLogo) {
        try {
          const dataUrl = await resizeImageToCanvas(
            b.logoUrl,
            brandLogoCfg.widthPx,
            brandLogoCfg.heightPx,
            brandLogoCfg.fitMode
          );
          await apiFetch(`/api/brands/${b.id}`, {
            method: 'PUT',
            body: JSON.stringify({
              name: b.name,
              website: b.website,
              description: b.description,
              logoUrl: dataUrl,
              isActive: b.isActive,
            }),
          });
          resizedCount++;
        } catch {
          skippedCount++;
        }
      }
      onToast(
        `${resizedCount} image(s) de marque redimensionnée(s) en ${brandLogoCfg.widthPx} × ${brandLogoCfg.heightPx} px${
          skippedCount > 0 ? ` (${skippedCount} URL externe(s) affichée(s) au même gabarit)` : ''
        }.`
      );
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setResizingAll(false);
    }
  };

  const pendingDrafts = data.importDrafts.filter((d) => d.status === 'draft');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Fournisseurs & Marques</h2>
          <p className="text-xs text-slate-500">
            Gérez vos fournisseurs dropshipping/grossistes, vos pré-imports IA ainsi que vos marques et leurs logos harmonisés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!forcedSubTab && (
            <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveSubTab('suppliers')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'suppliers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Fournisseurs ({data.suppliers.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('brands')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === 'brands' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>Marques & Logos ({data.brands.length})</span>
              </button>
            </div>
          )}

          {activeSubTab === 'suppliers' ? (
            <button
              type="button"
              disabled={!canWrite}
              onClick={openNewSupplier}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau fournisseur</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canWrite}
              onClick={openNewBrand}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle marque</span>
            </button>
          )}
        </div>
      </div>

      {activeSubTab === 'brands' && (
        <div className="space-y-4">
          {/* Panneau de taille uniforme & redimensionnement en lot des logos de marques */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Maximize2 className="w-4 h-4 text-blue-700" />
                  <span>Format uniforme des icônes / logos de marques</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Choisissez la dimension souhaitée (largeur × hauteur en pixels) puis redimensionnez toutes les images de marques en un clic pour un affichage parfaitement homogène.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {([
                  [64, 64, '64×64'],
                  [96, 96, '96×96'],
                  [128, 128, '128×128'],
                  [160, 96, '160×96'],
                  [200, 120, '200×120'],
                ] as const).map(([w, h, lbl]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setBrandLogoCfg((prev) => ({ ...prev, widthPx: w, heightPx: h }))}
                    className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer ${
                      brandLogoCfg.widthPx === w && brandLogoCfg.heightPx === h
                        ? 'bg-blue-50 border-blue-400 text-blue-800 font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Largeur (px)</label>
                <input
                  type="number"
                  min={24}
                  max={512}
                  value={brandLogoCfg.widthPx}
                  onChange={(e) => setBrandLogoCfg({ ...brandLogoCfg, widthPx: Math.max(24, Math.min(512, Number(e.target.value) || 96)) })}
                  className="w-24 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Hauteur (px)</label>
                <input
                  type="number"
                  min={24}
                  max={512}
                  value={brandLogoCfg.heightPx}
                  onChange={(e) => setBrandLogoCfg({ ...brandLogoCfg, heightPx: Math.max(24, Math.min(512, Number(e.target.value) || 96)) })}
                  className="w-24 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Ajustement image</label>
                <select
                  value={brandLogoCfg.fitMode}
                  onChange={(e) => setBrandLogoCfg({ ...brandLogoCfg, fitMode: e.target.value as 'contain' | 'cover' })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="contain">Proportionnel (fond transparent, sans coupe)</option>
                  <option value="cover">Remplissage cadré (recadré centré)</option>
                </select>
              </div>
              <button
                type="button"
                disabled={!canWrite || saving}
                onClick={handleSaveBrandLogoConfig}
                className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer la taille</span>
              </button>
              <button
                type="button"
                disabled={!canWrite || resizingAll}
                onClick={handleBatchResizeBrands}
                className="px-3.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>
                  {resizingAll
                    ? 'Redimensionnement en cours...'
                    : `Redimensionner toutes les images (${brandLogoCfg.widthPx}×${brandLogoCfg.heightPx} px)`}
                </span>
              </button>
            </div>
          </div>

          {/* Tableau des marques avec aperçu au gabarit uniforme */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Logo / Icône</th>
                  <th className="py-2.5 px-4">Marque & Description</th>
                  <th className="py-2.5 px-4">Site officiel</th>
                  <th className="py-2.5 px-4 text-right">Produits</th>
                  <th className="py-2.5 px-4 text-center">État</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.brands.map((b) => {
                  const previewW = Math.min(120, Math.max(40, brandLogoCfg.widthPx));
                  const previewH = Math.min(80, Math.max(32, brandLogoCfg.heightPx));
                  return (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div
                          style={{ width: `${previewW}px`, height: `${previewH}px` }}
                          className="rounded border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden p-1"
                        >
                          {b.logoUrl ? (
                            <img
                              src={b.logoUrl}
                              alt={b.name}
                              referrerPolicy="no-referrer"
                              className={`w-full h-full ${brandLogoCfg.fitMode === 'cover' ? 'object-cover' : 'object-contain'}`}
                            />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-slate-300" />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{b.name}</div>
                        {b.description && <div className="text-xs text-slate-500 line-clamp-1">{b.description}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {b.website ? (
                          <a href={b.website} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline inline-flex items-center gap-1">
                            <span>{b.website}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {data.products.filter((p) => p.brandId === b.id).length}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => toggleBrandActive(b)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                            b.isActive
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-500'
                          }`}
                        >
                          {b.isActive ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                          {b.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => setModalBrand(b)}
                            className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer disabled:opacity-40"
                            title="Modifier la marque & son logo"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              requestDelete({
                                title: 'Supprimer la marque',
                                itemName: b.name,
                                canDelete,
                                roleName: data.currentEmployee?.roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/brands/${b.id}`, { method: 'DELETE' });
                                  onToast('Marque supprimée.');
                                  await onRefresh();
                                },
                              })
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            title="Supprimer la marque"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeSubTab === 'suppliers' && (
        <>

      {/* Brouillons d'import enregistrés */}
      {pendingDrafts.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
              <FileEdit className="w-4 h-4" />
              Brouillons d’import en attente ({pendingDrafts.length})
            </h3>
            <span className="text-[11px] text-amber-700">Reprenez un produit préparé pour le finaliser</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pendingDrafts.map((draft) => {
              const sup = data.suppliers.find((s) => s.id === draft.supplierId);
              return (
                <div key={draft.id} className="bg-white border border-amber-200 rounded p-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{draft.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {sup?.name || 'Fournisseur'} · <span className="font-mono">{draft.supplierSku}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {sup && (
                      <button
                        type="button"
                        onClick={() => setWorkbenchState({ supplier: sup, draft })}
                        className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded text-[11px] font-medium"
                      >
                        Reprendre
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer le brouillon d’import',
                          itemName: draft.title,
                          canDelete,
                          roleName: data.currentEmployee?.roleName,
                          onConfirm: async () => {
                            await apiFetch(`/api/import-drafts/${draft.id}`, { method: 'DELETE' });
                            onToast('Brouillon supprimé.');
                            await onRefresh();
                          },
                        })
                      }
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filtres Zone Europe / Chine & Recherche fournisseurs */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['all', `Tous (${supplierCounts.all})`],
            ['europe', `Europe (${supplierCounts.europe})`],
            ['chine', `Chine (${supplierCounts.chine})`],
            ['internal', `Interne (${supplierCounts.internal})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSupplierRegionFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer transition-colors ${
                supplierRegionFilter === key
                  ? key === 'europe'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : key === 'chine'
                      ? 'bg-amber-700 text-white border-amber-700'
                      : 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={supplierSearch}
              onChange={(e) => setSupplierSearch(e.target.value)}
              placeholder="Rechercher nom, pays, spécialité (high-tech, mode, parfums, POD)..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <select
            value={supplierStatusFilter}
            onChange={(e) => setSupplierStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="all">Tous statuts</option>
            <option value="active">Actifs uniquement</option>
            <option value="inactive">Inactifs uniquement</option>
          </select>
        </div>
      </div>

      {/* Liste des fournisseurs */}
      {filteredSuppliers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
          Aucun fournisseur ne correspond à votre filtre actuel.
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredSuppliers.map((sup) => {
          const linkedCount = data.products.filter(
            (p) => p.defaultSupplierId === sup.id || p.supplierLinks.some((l) => l.supplierId === sup.id)
          ).length;
          const mod = data.modules.find((m) => m.code === sup.moduleCode);
          const origin = getSupplierOrigin(sup);
          const originBadgeCls =
            origin.zone === 'europe'
              ? 'bg-blue-50 text-blue-800 border-blue-200'
              : origin.zone === 'chine'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200';
          return (
            <div key={sup.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{sup.name}</h3>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border ${originBadgeCls}`}>
                        <Globe className="w-3 h-3" />
                        {origin.tag}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Code <span className="font-mono">{sup.code}</span>
                      {' · '}{sup.type === 'dropshipping' ? 'Dropshipping API' : sup.type === 'internal' ? 'Entrepôt interne' : 'Grossiste'}
                      {' · '}Devise : {sup.currency}
                      {' · '}{linkedCount} produit(s) lié(s)
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => toggleSupplierActive(sup)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                        sup.isActive
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-100 border-slate-200 text-slate-500'
                      }`}
                    >
                      {sup.isActive ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                      {sup.isActive ? 'Actif' : 'Inactif'}
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => setModalSupplier(sup)}
                      className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer disabled:opacity-40"
                      title="Modifier le fournisseur"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer le fournisseur',
                          itemName: sup.name,
                          canDelete,
                          roleName: data.currentEmployee?.roleName,
                          onConfirm: async () => {
                            await apiFetch(`/api/suppliers/${sup.id}`, { method: 'DELETE' });
                            onToast('Fournisseur supprimé.');
                            await onRefresh();
                          },
                        })
                      }
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      title="Supprimer le fournisseur"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4 mt-4 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400 block">Délai moyen</span>
                    <span className="font-mono font-semibold text-slate-800">{sup.defaultLeadTimeDays} jours</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Stock tampon défaut</span>
                    <span className="font-mono font-semibold text-slate-800">{sup.defaultBufferStock} unités</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Port moyen HT</span>
                    <span className="font-mono font-semibold text-slate-800">{formatEur(sup.defaultShippingCostHt)}</span>
                  </div>
                </div>

                {origin.cleanNotes && <p className="text-xs text-slate-500 mt-3">{origin.cleanNotes}</p>}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  {sup.website && (
                    <a
                      href={sup.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 border border-slate-300 rounded text-xs text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Portail</span>
                    </a>
                  )}
                  {mod && onNavigateModules && (
                    <button
                      type="button"
                      onClick={onNavigateModules}
                      className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer border ${
                        mod.isEnabled
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {mod.isEnabled ? `API v${mod.version} active` : `API v${mod.version} (à configurer)`}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!canWrite}
                  onClick={() => setWorkbenchState({ supplier: sup, draft: null })}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Studio Pré-Import produit</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}
        </>
      )}

      {/* Modal Création / Édition Marque & Logo */}
      {modalBrand && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveBrand} className="bg-white rounded-lg border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {modalBrand.id ? `Modifier la marque « ${modalBrand.name} »` : 'Nouvelle marque'}
              </h3>
              <button type="button" onClick={() => setModalBrand(null)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Nom de la marque *</label>
                <input
                  required
                  value={modalBrand.name || ''}
                  onChange={(e) => setModalBrand({ ...modalBrand, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Site officiel</label>
                <input
                  value={modalBrand.website || ''}
                  onChange={(e) => setModalBrand({ ...modalBrand, website: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={modalBrand.description || ''}
                  onChange={(e) => setModalBrand({ ...modalBrand, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded"
                />
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Logo / Icône de la marque</span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Format uniforme : {brandLogoCfg.widthPx}×{brandLogoCfg.heightPx} px
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-20 h-16 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0 p-1">
                    {modalBrand.logoUrl ? (
                      <img src={modalBrand.logoUrl} alt="Aperçu logo" referrerPolicy="no-referrer" className="max-w-full max-h-full object-contain" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-300" />
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input
                      type="text"
                      value={modalBrand.logoUrl || ''}
                      onChange={(e) => setModalBrand({ ...modalBrand, logoUrl: e.target.value })}
                      placeholder="URL de l’image ou importer un fichier ci-dessous..."
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 font-medium cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Importer PNG / JPG / WebP</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadBrandLogo(f);
                          }}
                        />
                      </label>
                      {modalBrand.logoUrl && (
                        <button
                          type="button"
                          onClick={() => setModalBrand({ ...modalBrand, logoUrl: '' })}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          Retirer
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={modalBrand.isActive !== false}
                  onChange={(e) => setModalBrand({ ...modalBrand, isActive: e.target.checked })}
                />
                <span>Marque active</span>
              </label>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setModalBrand(null)} className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer disabled:opacity-50">
                {saving ? 'Enregistrement...' : 'Enregistrer la marque'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Création / Édition Fournisseur */}
      {modalSupplier && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveSupplier} className="bg-white rounded-lg border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {modalSupplier.id ? `Modifier ${modalSupplier.name}` : 'Nouveau fournisseur'}
              </h3>
              <button type="button" onClick={() => setModalSupplier(null)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Nom du fournisseur *</label>
                  <input required value={modalSupplier.name || ''} onChange={(e) => setModalSupplier({ ...modalSupplier, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Code unique</label>
                  <input value={modalSupplier.code || ''} onChange={(e) => setModalSupplier({ ...modalSupplier, code: e.target.value })} placeholder="auto" className="w-full px-3 py-2 border border-slate-300 rounded font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Type</label>
                  <select value={modalSupplier.type || 'dropshipping'} onChange={(e) => setModalSupplier({ ...modalSupplier, type: e.target.value as any })} className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white">
                    <option value="dropshipping">Dropshipping</option>
                    <option value="wholesale">Grossiste</option>
                    <option value="internal">Entrepôt interne</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Devise</label>
                  <select value={modalSupplier.currency || 'EUR'} onChange={(e) => setModalSupplier({ ...modalSupplier, currency: e.target.value })} className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white">
                    <option value="EUR">EUR (€)</option>
                    <option value="USD">USD ($)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Site Web</label>
                  <input value={modalSupplier.website || ''} onChange={(e) => setModalSupplier({ ...modalSupplier, website: e.target.value })} placeholder="https://..." className="w-full px-3 py-2 border border-slate-300 rounded" />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Email contact</label>
                  <input value={modalSupplier.contactEmail || ''} onChange={(e) => setModalSupplier({ ...modalSupplier, contactEmail: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-600 mb-1">Délai (j)</label>
                  <input type="number" value={modalSupplier.defaultLeadTimeDays ?? 5} onChange={(e) => setModalSupplier({ ...modalSupplier, defaultLeadTimeDays: Number(e.target.value) })} className="w-full px-2 py-2 border border-slate-300 rounded font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Tampon</label>
                  <input type="number" value={modalSupplier.defaultBufferStock ?? 5} onChange={(e) => setModalSupplier({ ...modalSupplier, defaultBufferStock: Number(e.target.value) })} className="w-full px-2 py-2 border border-slate-300 rounded font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Port HT (€)</label>
                  <input type="number" step="0.1" value={modalSupplier.defaultShippingCostHt ?? 4.5} onChange={(e) => setModalSupplier({ ...modalSupplier, defaultShippingCostHt: Number(e.target.value) })} className="w-full px-2 py-2 border border-slate-300 rounded font-mono" />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Notes logistiques</label>
                <textarea rows={2} value={modalSupplier.notes || ''} onChange={(e) => setModalSupplier({ ...modalSupplier, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" />
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={modalSupplier.isActive !== false} onChange={(e) => setModalSupplier({ ...modalSupplier, isActive: e.target.checked })} />
                <span>Fournisseur actif</span>
              </label>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setModalSupplier(null)} className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50">
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Studio Pré-Import Fournisseur */}
      {workbenchState && (
        <SupplierImportWorkbench
          supplier={workbenchState.supplier}
          initialDraft={workbenchState.draft}
          data={data}
          onClose={() => setWorkbenchState(null)}
          onRefresh={onRefresh}
          notify={onToast}
        />
      )}
    </div>
  );
};
