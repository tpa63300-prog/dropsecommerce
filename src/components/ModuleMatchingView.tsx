import React, { useMemo, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { BootstrapData, ErpModule, ModuleMapping } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import {
  GitCompareArrows,
  Plus,
  Trash2,
  Power,
  Settings,
  CheckCircle2,
  AlertCircle,
  Search,
  ArrowRight,
  Save,
  X,
  Wand2,
  Filter,
} from 'lucide-react';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  onOpenModules: () => void;
}

type DomainGroupKey = 'supplier' | 'marketplace' | 'shipping' | 'marketing' | 'accounting' | 'payment' | 'other';

const DOMAIN_GROUPS: { key: DomainGroupKey; label: string; description: string }[] = [
  { key: 'supplier', label: 'Fournisseurs Dropshipping', description: 'Catégories, transporteurs fournisseurs, entrepôts et TVA' },
  { key: 'marketplace', label: 'Marketplaces', description: 'Catégories distantes, attributs, transporteurs et statuts' },
  { key: 'shipping', label: 'Transporteurs', description: 'Correspondance transporteurs internes ↔ externes' },
  { key: 'marketing', label: 'Google Ads & Flux Shopping', description: 'Catégories Google, marques et attributs flux' },
  { key: 'accounting', label: 'Comptabilité & EBP', description: 'Comptes PCG, journaux et taux de TVA' },
  { key: 'payment', label: 'Paiements & PSP', description: 'Statuts commandes et comptes de transit' },
  { key: 'other', label: 'Autres modules', description: 'Modules utilitaires avancés (optionnel)' },
];

const MAPPING_TYPE_LABELS: Record<ModuleMapping['mappingType'], string> = {
  carrier: 'Transporteurs (Interne ↔ Externe)',
  category: 'Catégories',
  attribute: 'Attributs / Déclinaisons',
  brand: 'Marques',
  order_status: 'Statuts commande',
  tax: 'TVA & Taxes',
  warehouse: 'Entrepôts / Stocks',
  price_rule: 'Règles de prix',
  accounting_account: 'Comptes comptables (PCG)',
};

const COMMON_EXTERNAL_CARRIERS: { code: string; label: string }[] = [
  { code: 'YUNEXPRESS_FR', label: 'YunExpress France (Chine → FR IOSS)' },
  { code: 'CJPACKET_FAST_FR', label: 'CJPacket Fast Line FR' },
  { code: '4PX_EXPRESS_FR', label: '4PX Express France' },
  { code: 'YANWEN_SPECIAL_FR', label: 'Yanwen Special Line France' },
  { code: 'CAINIAO_STANDARD', label: 'Cainiao Standard Direct' },
  { code: 'GLS_EUROPE', label: 'GLS Europe / Business Parcel' },
  { code: 'DPD_CLASSIC_EU', label: 'DPD Classic / Predict EU' },
  { code: 'COLISSIMO_DOM', label: 'Colissimo Domicile Suivi' },
  { code: 'CHRONOPOST_13', label: 'Chronopost Express 24h' },
  { code: 'DHL_EXPRESS', label: 'DHL Express Worldwide' },
  { code: 'UPS_SAVER', label: 'UPS Express Saver' },
];

function classifyModuleGroup(m: ErpModule): DomainGroupKey {
  if (m.category === 'supplier_connector') return 'supplier';
  if (m.category === 'marketplace_connector') return 'marketplace';
  if (m.category === 'shipping') return 'shipping';
  if (m.category === 'marketing') return 'marketing';
  if (m.category === 'accounting') return 'accounting';
  if (m.category.startsWith('payment_')) return 'payment';
  return 'other';
}

function getAvailableMappingTypes(category: string): ModuleMapping['mappingType'][] {
  if (category === 'shipping') return ['carrier', 'order_status', 'tax'];
  if (category === 'accounting') return ['accounting_account', 'tax', 'order_status', 'category'];
  if (category.startsWith('payment_')) return ['order_status', 'accounting_account', 'tax'];
  if (category === 'marketing') return ['category', 'attribute', 'brand', 'carrier', 'tax'];
  if (category === 'marketplace_connector') return ['category', 'carrier', 'attribute', 'brand', 'order_status', 'tax', 'price_rule'];
  if (category === 'supplier_connector') return ['carrier', 'category', 'attribute', 'brand', 'warehouse', 'tax', 'price_rule'];
  return ['category', 'carrier', 'order_status', 'tax'];
}

function isModuleConfigured(mod: ErpModule): boolean {
  const schema = mod.configSchema || [];
  if (schema.length === 0) return true;
  const cfg = mod.config || {};
  return schema.some((f) => {
    const v = cfg[f.key];
    return typeof v === 'string' ? v.trim().length > 0 : Boolean(v);
  });
}

export function ModuleMatchingView({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  onOpenModules,
}: Props) {
  const [groupFilter, setGroupFilter] = useState<'all' | DomainGroupKey>('all');
  const [showOtherModules, setShowOtherModules] = useState(false);
  const [moduleSearch, setModuleSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState<string>('');
  const [mappingType, setMappingType] = useState<ModuleMapping['mappingType']>('carrier');
  const [mappingSearch, setMappingSearch] = useState('');
  const [busy, setBusy] = useState(false);

  // Quick inline draft for unmapped local items (super fast matching!)
  const [quickDrafts, setQuickDrafts] = useState<Record<string, { remoteKey: string; remoteLabel: string }>>({});
  const [showUnmappedOnly, setShowUnmappedOnly] = useState(false);

  const [newForm, setNewForm] = useState<{
    open: boolean;
    localKey: string;
    localLabel: string;
    remoteKey: string;
    remoteLabel: string;
  }>({ open: false, localKey: '', localLabel: '', remoteKey: '', remoteLabel: '' });

  const allMappings = data.moduleMappings || [];

  // Par défaut : n'affiche que les modules nécessitant réellement un matching externe (plus propre, sans fouillis!)
  const eligibleModules = useMemo(() => {
    return data.modules
      .filter((m) => m.isEnabled)
      .filter((m) => showOtherModules || classifyModuleGroup(m) !== 'other');
  }, [data.modules, showOtherModules]);

  const filteredModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    return eligibleModules.filter((m) => {
      if (groupFilter !== 'all' && classifyModuleGroup(m) !== groupFilter) return false;
      if (q && !`${m.name} ${m.code}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [eligibleModules, groupFilter, moduleSearch]);

  const groupedSidebar = useMemo(() => {
    const map = new Map<DomainGroupKey, ErpModule[]>();
    for (const g of DOMAIN_GROUPS) map.set(g.key, []);
    for (const m of filteredModules) {
      const k = classifyModuleGroup(m);
      map.get(k)?.push(m);
    }
    return DOMAIN_GROUPS.filter((g) => (map.get(g.key)?.length || 0) > 0).map((g) => ({
      ...g,
      items: map.get(g.key) || [],
    }));
  }, [filteredModules]);

  const activeModule = useMemo(() => {
    if (!filteredModules.length) return null;
    return filteredModules.find((m) => m.code === selectedCode) || filteredModules[0];
  }, [filteredModules, selectedCode]);

  const allowedTypes = useMemo(
    () => (activeModule ? getAvailableMappingTypes(activeModule.category) : (['carrier'] as ModuleMapping['mappingType'][])),
    [activeModule]
  );

  const effectiveType: ModuleMapping['mappingType'] = allowedTypes.includes(mappingType)
    ? mappingType
    : allowedTypes[0];

  const localOptions = useMemo(() => {
    switch (effectiveType) {
      case 'category':
        return data.categories.map((c) => ({ key: String(c.id), label: c.name }));
      case 'attribute':
        return (data.attributeGroups || []).flatMap((g) => [
          { key: `group:${g.id}`, label: `[Groupe] ${g.name}` },
          ...(g.values || []).map((v) => ({ key: `val:${v.id}`, label: `${g.name} : ${v.name}` })),
        ]);
      case 'brand':
        return data.brands.map((b) => ({ key: String(b.id), label: b.name }));
      case 'carrier':
        return data.carriers.map((c) => ({ key: String(c.id), label: c.name }));
      case 'order_status':
        return data.orderStatuses.map((s) => ({ key: String(s.id), label: s.name }));
      case 'tax':
        return data.taxRules.map((t) => ({ key: String(t.id), label: `${t.name} (${t.rate}%)` }));
      case 'price_rule':
        return data.marginRules.map((r) => ({ key: String(r.id), label: r.name }));
      case 'warehouse':
        return [
          { key: 'internal_main', label: 'Entrepôt principal interne' },
          ...data.suppliers.slice(0, 60).map((s) => ({ key: `sup:${s.id}`, label: `Dépôt ${s.name} (${s.currency})` })),
        ];
      case 'accounting_account':
        return [
          { key: 'sale_vat_20', label: 'Ventes marchandises TVA 20%' },
          { key: 'sale_vat_10', label: 'Ventes marchandises TVA 10%' },
          { key: 'sale_vat_55', label: 'Ventes marchandises TVA 5,5%' },
          { key: 'shipping_revenue', label: 'Frais de port facturés' },
          { key: 'vat_collected_20', label: 'TVA collectée 20%' },
          { key: 'vat_deductible_20', label: 'TVA déductible 20%' },
          { key: 'purchase_goods', label: 'Achats marchandises / dropshipping' },
          { key: 'client_default', label: 'Compte collectif Clients' },
          { key: 'supplier_default', label: 'Compte collectif Fournisseurs' },
          { key: 'bank_default', label: 'Banque principale' },
          { key: 'payment_paypal', label: 'Compte transit PayPal / Stripe' },
        ];
      default:
        return [];
    }
  }, [effectiveType, data]);

  const moduleTypeMappings = useMemo(() => {
    if (!activeModule) return [];
    return allMappings.filter((mp) => mp.moduleCode === activeModule.code && mp.mappingType === effectiveType);
  }, [allMappings, activeModule, effectiveType]);

  const mappedLocalKeys = useMemo(() => new Set(moduleTypeMappings.map((m) => m.localKey)), [moduleTypeMappings]);

  const unmappedLocalOptions = useMemo(() => {
    const q = mappingSearch.trim().toLowerCase();
    return localOptions
      .filter((o) => !mappedLocalKeys.has(o.key))
      .filter((o) => !q || o.label.toLowerCase().includes(q) || o.key.toLowerCase().includes(q));
  }, [localOptions, mappedLocalKeys, mappingSearch]);

  const visibleMappings = useMemo(() => {
    const q = mappingSearch.trim().toLowerCase();
    return moduleTypeMappings.filter((mp) => {
      if (!q) return true;
      return (
        mp.localLabel.toLowerCase().includes(q) ||
        mp.localKey.toLowerCase().includes(q) ||
        mp.remoteKey.toLowerCase().includes(q) ||
        mp.remoteLabel.toLowerCase().includes(q)
      );
    });
  }, [moduleTypeMappings, mappingSearch]);

  const saveSingleMapping = async (payload: {
    localKey: string;
    localLabel: string;
    remoteKey: string;
    remoteLabel?: string;
  }) => {
    if (!activeModule) return;
    if (!payload.localKey.trim() || !payload.remoteKey.trim()) {
      onToast('Renseignez l’élément local et le code distant.', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/module-mappings', {
        method: 'POST',
        body: JSON.stringify({
          moduleCode: activeModule.code,
          mappingType: effectiveType,
          localKey: payload.localKey.trim(),
          localLabel: payload.localLabel.trim() || payload.localKey.trim(),
          remoteKey: payload.remoteKey.trim(),
          remoteLabel: (payload.remoteLabel || payload.remoteKey).trim(),
          isActive: true,
        }),
      });
      await onRefresh();
      onToast(`Correspondance « ${payload.localLabel} » enregistrée.`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur création matching.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoMatchByName = async () => {
    if (!activeModule || !canWrite) return;
    const toCreate = unmappedLocalOptions.slice(0, 10);
    if (toCreate.length === 0) {
      onToast('Tous les éléments locaux sont déjà mappés pour ce type.');
      return;
    }
    setBusy(true);
    try {
      for (const opt of toCreate) {
        const slugKey = opt.label
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 36);
        await apiFetch('/api/module-mappings', {
          method: 'POST',
          body: JSON.stringify({
            moduleCode: activeModule.code,
            mappingType: effectiveType,
            localKey: opt.key,
            localLabel: opt.label,
            remoteKey: slugKey || opt.key,
            remoteLabel: opt.label,
            isActive: true,
          }),
        });
      }
      await onRefresh();
      onToast(`${toCreate.length} correspondance(s) pré-remplies automatiquement (modifiables à tout moment).`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur auto-matching.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleMapping = async (mp: ModuleMapping) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/module-mappings/${mp.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !mp.isActive }),
      });
      await onRefresh();
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur.', 'error');
    }
  };

  const groupCounts = useMemo(() => {
    const c: Record<string, number> = { all: eligibleModules.length };
    for (const g of DOMAIN_GROUPS) {
      c[g.key] = eligibleModules.filter((m) => classifyModuleGroup(m) === g.key).length;
    }
    return c;
  }, [eligibleModules]);

  const coveragePct =
    localOptions.length > 0
      ? Math.min(100, Math.round((mappedLocalKeys.size / localOptions.length) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* En-tête propre et filtres principaux */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GitCompareArrows className="w-4 h-4 text-blue-700" />
              Centre de Matching des Modules
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sélectionnez un connecteur dans la colonne de gauche puis reliez facilement vos transporteurs, catégories, attributs, TVA ou comptes comptables.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50">
              <input
                type="checkbox"
                checked={showOtherModules}
                onChange={(e) => setShowOtherModules(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Afficher aussi les modules utilitaires</span>
            </label>
            <button
              type="button"
              onClick={onOpenModules}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-md flex items-center gap-1.5 text-slate-700 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              Gérer les modules
            </button>
          </div>
        </div>

        {/* Barre de domaines épurée */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setGroupFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
              groupFilter === 'all' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Tous ({groupCounts.all})
          </button>
          {DOMAIN_GROUPS.filter((g) => g.key !== 'other' || showOtherModules).map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => setGroupFilter(g.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                groupFilter === g.key ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {g.label} ({groupCounts[g.key] || 0})
            </button>
          ))}
        </div>
      </div>

      {filteredModules.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
          <div className="text-sm font-bold text-slate-800">Aucun module actif dans cette sélection</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Activez vos connecteurs fournisseurs, marketplaces, transporteurs ou comptabilité dans le Gestionnaire de Modules pour les retrouver classés ici.
          </p>
          <button
            type="button"
            onClick={onOpenModules}
            className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-md hover:bg-blue-800 cursor-pointer"
          >
            Ouvrir le Gestionnaire de Modules
          </button>
        </div>
      ) : (
        /* Architecture 2 colonnes : Colonne gauche structurée par domaine + Zone droite de matching rapide */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Colonne gauche : liste organisée et recherchable des modules */}
          <div className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-2.5 border-b border-slate-200 bg-slate-50">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={moduleSearch}
                  onChange={(e) => setModuleSearch(e.target.value)}
                  placeholder="Rechercher un connecteur..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                />
              </div>
            </div>
            <div className="max-h-[640px] overflow-y-auto divide-y divide-slate-100">
              {groupedSidebar.map((grp) => (
                <div key={grp.key}>
                  <div className="px-3 py-1.5 bg-slate-50/90 text-[11px] font-bold text-slate-500 border-b border-slate-100">
                    {grp.label} ({grp.items.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {grp.items.map((mod) => {
                      const configured = isModuleConfigured(mod);
                      const count = allMappings.filter((mp) => mp.moduleCode === mod.code).length;
                      const isSelected = activeModule?.code === mod.code;
                      return (
                        <button
                          key={mod.code}
                          type="button"
                          onClick={() => {
                            setSelectedCode(mod.code);
                            const nextTypes = getAvailableMappingTypes(mod.category);
                            if (!nextTypes.includes(mappingType)) setMappingType(nextTypes[0]);
                            setNewForm({ open: false, localKey: '', localLabel: '', remoteKey: '', remoteLabel: '' });
                          }}
                          className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer ${
                            isSelected ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            {configured ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                            <span className={`text-xs truncate ${isSelected ? 'font-bold' : 'font-medium'}`}>
                              {mod.name}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Colonne droite : Atelier de correspondance du module sélectionné */}
          {activeModule && (
            <div className="lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-lg overflow-hidden">
              {/* En-tête module sélectionné */}
              <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{activeModule.name}</h3>
                    <span className="text-[11px] font-mono text-slate-500">v{activeModule.version}</span>
                    {!isModuleConfigured(activeModule) && (
                      <span className="text-[11px] font-semibold text-amber-800">
                        · Identifiants API à compléter
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                    <span>
                      Couverture « {MAPPING_TYPE_LABELS[effectiveType]} » :{' '}
                      <strong className="font-mono text-slate-800">{mappedLocalKeys.size} / {localOptions.length}</strong> ({coveragePct}%)
                    </span>
                    <span>·</span>
                    <span>
                      Dernière synchro : {activeModule.lastSyncAt ? new Date(activeModule.lastSyncAt).toLocaleString('fr-FR') : 'Jamais'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canWrite && unmappedLocalOptions.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleAutoMatchByName}
                      className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      title="Pré-remplir automatiquement jusqu'à 10 correspondances par nom"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Auto-matcher ({Math.min(10, unmappedLocalOptions.length)})
                    </button>
                  )}
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() =>
                        setNewForm({ open: !newForm.open, localKey: '', localLabel: '', remoteKey: '', remoteLabel: '' })
                      }
                      className="px-3 py-1.5 bg-blue-700 text-white text-xs font-semibold rounded-md hover:bg-blue-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Ajout manuel
                    </button>
                  )}
                </div>
              </div>

              {/* Onglets de type de matching + barre de filtre */}
              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                <div className="flex flex-wrap gap-1">
                  {allowedTypes.map((t) => {
                    const cnt = allMappings.filter((m) => m.moduleCode === activeModule.code && m.mappingType === t).length;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setMappingType(t)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition cursor-pointer ${
                          effectiveType === t
                            ? 'bg-blue-50 text-blue-700 font-bold border border-blue-200'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {MAPPING_TYPE_LABELS[t]} ({cnt})
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowUnmappedOnly(!showUnmappedOnly)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border inline-flex items-center gap-1 cursor-pointer ${
                      showUnmappedOnly
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Filter className="w-3 h-3" />
                    À matcher ({unmappedLocalOptions.length})
                  </button>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={mappingSearch}
                      onChange={(e) => setMappingSearch(e.target.value)}
                      placeholder="Filtrer..."
                      className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md w-40 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Formulaire d'ajout manuel complet */}
              {newForm.open && canWrite && (
                <div className="p-4 bg-blue-50/60 border-b border-blue-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-800">
                      Nouvelle correspondance — {MAPPING_TYPE_LABELS[effectiveType]}
                    </span>
                    <button type="button" onClick={() => setNewForm({ ...newForm, open: false })} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end text-xs">
                    <div className="md:col-span-4">
                      <label className="block font-semibold text-slate-700 mb-1">Élément local (votre boutique)</label>
                      <select
                        value={newForm.localKey}
                        onChange={(e) => {
                          const found = localOptions.find((o) => o.key === e.target.value);
                          setNewForm({ ...newForm, localKey: e.target.value, localLabel: found?.label || e.target.value });
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">-- Sélectionner --</option>
                        {localOptions.map((o) => (
                          <option key={o.key} value={o.key}>{o.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label className="block font-semibold text-slate-700 mb-1">Code / ID distant *</label>
                      <input
                        type="text"
                        value={newForm.remoteKey}
                        onChange={(e) => setNewForm({ ...newForm, remoteKey: e.target.value })}
                        placeholder={effectiveType === 'accounting_account' ? 'ex: 707100' : 'ex: YUNEXPRESS_FR'}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block font-semibold text-slate-700 mb-1">Libellé distant</label>
                      <input
                        type="text"
                        value={newForm.remoteLabel}
                        onChange={(e) => setNewForm({ ...newForm, remoteLabel: e.target.value })}
                        placeholder="ex: YunExpress Standard"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          await saveSingleMapping(newForm);
                          setNewForm({ open: false, localKey: '', localLabel: '', remoteKey: '', remoteLabel: '' });
                        }}
                        className="w-full px-3 py-1.5 bg-emerald-600 text-white font-semibold rounded hover:bg-emerald-700 inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Ajouter
                      </button>
                    </div>
                  </div>
                  {effectiveType === 'carrier' && (
                    <div className="mt-3 pt-2.5 border-t border-blue-200/70">
                      <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        Pré-remplissage rapide d’un transporteur fournisseur :
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {COMMON_EXTERNAL_CARRIERS.map((preset) => (
                          <button
                            key={preset.code}
                            type="button"
                            onClick={() => setNewForm((prev) => ({ ...prev, remoteKey: preset.code, remoteLabel: preset.label }))}
                            className="px-2 py-1 text-[11px] bg-white hover:bg-blue-100 border border-blue-200 rounded text-slate-700 cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Mode Matching Rapide en ligne (éléments locaux non encore mappés) */}
              {showUnmappedOnly ? (
                <div className="divide-y divide-slate-100">
                  {unmappedLocalOptions.length === 0 ? (
                    <div className="p-10 text-center text-xs text-emerald-700 font-medium">
                      Tous les éléments locaux « {MAPPING_TYPE_LABELS[effectiveType]} » sont mappés pour {activeModule.name} !
                    </div>
                  ) : (
                    unmappedLocalOptions.map((opt) => {
                      const d = quickDrafts[opt.key] || { remoteKey: '', remoteLabel: '' };
                      return (
                        <div key={opt.key} className="px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs hover:bg-slate-50">
                          <div className="min-w-[200px] flex-1">
                            <div className="font-semibold text-slate-900">{opt.label}</div>
                            <div className="text-[10px] font-mono text-slate-400">Local: {opt.key}</div>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <input
                            type="text"
                            value={d.remoteKey}
                            onChange={(e) =>
                              setQuickDrafts((prev) => ({ ...prev, [opt.key]: { ...d, remoteKey: e.target.value } }))
                            }
                            placeholder={`Code ${activeModule.name}...`}
                            className="w-44 px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white"
                          />
                          <input
                            type="text"
                            value={d.remoteLabel}
                            onChange={(e) =>
                              setQuickDrafts((prev) => ({ ...prev, [opt.key]: { ...d, remoteLabel: e.target.value } }))
                            }
                            placeholder="Libellé distant (opt.)"
                            className="w-44 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                          />
                          <button
                            type="button"
                            disabled={busy || !canWrite || !d.remoteKey.trim()}
                            onClick={async () => {
                              await saveSingleMapping({
                                localKey: opt.key,
                                localLabel: opt.label,
                                remoteKey: d.remoteKey,
                                remoteLabel: d.remoteLabel || opt.label,
                              });
                              setQuickDrafts((prev) => {
                                const next = { ...prev };
                                delete next[opt.key];
                                return next;
                              });
                            }}
                            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded disabled:opacity-40 cursor-pointer"
                          >
                            Lier
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                /* Tableau des correspondances déjà enregistrées */
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="text-left px-4 py-2 font-semibold">Élément local</th>
                        <th className="text-center px-2 py-2 w-8"></th>
                        <th className="text-left px-3 py-2 font-semibold">Code distant ({activeModule.name})</th>
                        <th className="text-left px-3 py-2 font-semibold">Libellé distant</th>
                        <th className="text-center px-3 py-2 font-semibold">Actif</th>
                        <th className="text-right px-4 py-2 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleMappings.map((mp) => (
                        <tr key={mp.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{mp.localLabel}</div>
                            <div className="text-[10px] font-mono text-slate-400">{mp.localKey}</div>
                          </td>
                          <td className="text-center text-slate-400">
                            <ArrowRight className="w-3.5 h-3.5 inline" />
                          </td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-blue-700">{mp.remoteKey}</td>
                          <td className="px-3 py-2.5 text-slate-700">{mp.remoteLabel || '—'}</td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => toggleMapping(mp)}
                              className={`p-1 rounded cursor-pointer ${mp.isActive ? 'text-emerald-600 hover:bg-emerald-50' : 'text-slate-400 hover:bg-slate-100'}`}
                              title={mp.isActive ? 'Désactiver' : 'Activer'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                requestDelete({
                                  title: 'Supprimer cette correspondance',
                                  itemName: `${mp.localLabel} → ${mp.remoteKey}`,
                                  description: `Correspondance du module ${activeModule.name}.`,
                                  canDelete,
                                  onConfirm: async () => {
                                    await apiFetch(`/api/module-mappings/${mp.id}`, { method: 'DELETE' });
                                    await onRefresh();
                                    onToast('Correspondance supprimée.');
                                  },
                                })
                              }
                              className="p-1.5 rounded text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {visibleMappings.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-slate-400 space-y-2">
                            <p>
                              Aucune correspondance « {MAPPING_TYPE_LABELS[effectiveType]} » enregistrée pour {activeModule.name}.
                            </p>
                            {unmappedLocalOptions.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setShowUnmappedOnly(true)}
                                className="text-blue-700 font-semibold hover:underline cursor-pointer"
                              >
                                Passer en mode « À matcher ({unmappedLocalOptions.length}) » pour lier rapidement en ligne →
                              </button>
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
