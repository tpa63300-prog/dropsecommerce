import React, { useMemo } from 'react';
import { Hash, Lock, ArrowRight } from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import type { SettingsTab } from './SettingsView.tsx';
import { SupplierFieldPermissionCard } from './SupplierFieldPermissionCard.tsx';
import {
  describeSupplierFieldRule,
  getSupplierIdentifiersPolicyFromAdminUi,
} from '../lib/supplierIdentifiersPolicy.ts';
import { AdminStickyActionBar } from './AdminStickyActionBar.tsx';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onNavigateTab?: (tab: SettingsTab) => void;
}

export const SkuSettingsTab: React.FC<Props> = ({ data, onRefresh, onToast, onNavigateTab }) => {
  const stats = useMemo(() => {
    const prods = data.products || [];
    const totalProducts = prods.length;
    const withSupplierSku = prods.filter(
      (p) => Boolean((p.supplierSku || '').trim() || (p.supplierLinks || []).some((l) => (l.supplierSku || '').trim()))
    ).length;
    let totalVariants = 0;
    let variantsWithSupplierSku = 0;
    for (const p of prods) {
      for (const v of p.variants || []) {
        totalVariants++;
        if ((v.supplierSku || '').trim()) variantsWithSupplierSku++;
      }
    }
    return { totalProducts, withSupplierSku, totalVariants, variantsWithSupplierSku };
  }, [data.products]);

  const policy = useMemo(
    () => getSupplierIdentifiersPolicyFromAdminUi(data.company?.adminUiConfig as Record<string, any> | undefined),
    [data.company?.adminUiConfig]
  );

  return (
    <div className="space-y-5 pb-20">
      {/* En-tête */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Hash className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Références SKU & Protection des SKU Fournisseurs
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded border bg-slate-100 text-slate-700 border-slate-300 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>{describeSupplierFieldRule(policy.supplierSku, data.employees)}</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Contrôlez qui peut modifier la référence SKU d’origine des fournisseurs (fournisseurs manuels et connecteurs dropshipping en mode API, scraper, automatique ou Studio Pré-Import). Le SKU interne de votre boutique reste géré séparément.
            </p>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Produits total</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{stats.totalProducts}</div>
          <div className="text-xs text-slate-500">Fiches publiées & brouillons</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Avec SKU fournisseur</div>
          <div className="text-2xl font-extrabold text-blue-700 mt-1">
            {stats.withSupplierSku} / {stats.totalProducts}
          </div>
          <div className="text-xs text-slate-500">Références protégées</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Déclinaisons avec SKU fourn.</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {stats.variantsWithSupplierSku} / {stats.totalVariants}
          </div>
          <div className="text-xs text-slate-500">Combinaisons produit</div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Politique d’édition</div>
          <div className="text-sm font-bold text-slate-900 mt-2 leading-snug">
            {policy.supplierSku.mode === 'nobody'
              ? 'Verrouillé (personne)'
              : policy.supplierSku.mode === 'admin_only'
                ? 'Admin uniquement'
                : `${policy.supplierSku.allowedEmployeeIds.length} employé(s)`}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">SKU fournisseur uniquement</div>
        </div>
      </div>

      {/* Carte de droit de modification SKU fournisseur */}
      <SupplierFieldPermissionCard
        data={data}
        field="supplierSku"
        sectionTitle="1. Droit de modification du SKU fournisseur (manuels & dropshipping API / scraper / auto)"
        onRefresh={onRefresh}
        onToast={onToast}
      />

      {/* Liens rapides vers EAN-13 et MPN */}
      {onNavigateTab && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Configurez également les mêmes droits de modification pour les autres identifiants fournisseurs :
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('ean13')}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Codes EAN-13 (EAN fournisseur)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('mpn')}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>MPN (MPN fournisseur)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <AdminStickyActionBar
        title="Références SKU"
        subtitle={`SKU fournisseur : ${describeSupplierFieldRule(policy.supplierSku, data.employees)}`}
        badge={
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            SKU
          </span>
        }
        groups={[]}
      />
    </div>
  );
};
