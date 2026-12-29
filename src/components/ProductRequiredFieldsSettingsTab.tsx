import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  RotateCcw,
  Search,
  ShieldAlert,
  Square,
  CheckCircle2,
} from 'lucide-react';
import {
  PRODUCT_REQUIRED_FIELD_CATALOG,
  buildDefaultProductRequiredFieldsConfig,
  normalizeProductRequiredFieldsConfig,
  type ProductRequiredFieldKey,
  type ProductRequiredFieldsConfig,
} from '../lib/productRequiredFields.ts';

interface Props {
  config?: ProductRequiredFieldsConfig | null;
  onChange: (next: ProductRequiredFieldsConfig) => void;
  canWrite: boolean;
}

export const ProductRequiredFieldsSettingsTab: React.FC<Props> = ({
  config,
  onChange,
  canWrite,
}) => {
  const [search, setSearch] = useState('');
  const cfg = useMemo(() => normalizeProductRequiredFieldsConfig(config), [config]);

  const activeCount = useMemo(
    () => Object.values(cfg.fields).filter(Boolean).length,
    [cfg.fields]
  );

  const groupedCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups = new Map<string, typeof PRODUCT_REQUIRED_FIELD_CATALOG>();
    for (const meta of PRODUCT_REQUIRED_FIELD_CATALOG) {
      if (
        q &&
        !meta.label.toLowerCase().includes(q) &&
        !meta.description.toLowerCase().includes(q) &&
        !meta.group.toLowerCase().includes(q) &&
        !meta.editorTabHint.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = groups.get(meta.group) || [];
      list.push(meta);
      groups.set(meta.group, list);
    }
    return Array.from(groups.entries());
  }, [search]);

  const toggleField = (key: ProductRequiredFieldKey) => {
    if (!canWrite) return;
    onChange({
      ...cfg,
      fields: {
        ...cfg.fields,
        [key]: !cfg.fields[key],
      },
    });
  };

  const setAllFields = (val: boolean) => {
    if (!canWrite) return;
    const nextFields = { ...cfg.fields };
    for (const meta of PRODUCT_REQUIRED_FIELD_CATALOG) {
      nextFields[meta.key] = val;
    }
    onChange({ ...cfg, fields: nextFields });
  };

  const resetDefaults = () => {
    if (!canWrite) return;
    onChange(buildDefaultProductRequiredFieldsConfig());
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-blue-700" />
              <span>Champs minimums requis pour la création &amp; l’import produit</span>
            </h3>
            <p className="text-xs text-slate-500 max-w-3xl">
              Activez ou désactivez chaque champ de la fiche produit devant être obligatoirement renseigné avant
              d’autoriser la création (saisie manuelle, import en masse, import fournisseur, CSV, scraper externe ou API).
              Tant qu’un champ coché ci-dessous manque, la création est bloquée avec un message explicite.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold">
              {activeCount} / {PRODUCT_REQUIRED_FIELD_CATALOG.length} champ(s) requis
            </span>
          </div>
        </div>

        {/* Règles d'application globales */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={cfg.enforceOnCreate}
              onChange={(e) => onChange({ ...cfg, enforceOnCreate: e.target.checked })}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-slate-900">Bloquer création manuelle &amp; API</div>
              <div className="text-[11px] text-slate-500">
                Vérifie les champs requis dans l’éditeur produit et via <code className="font-mono">POST /api/products</code>.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={cfg.enforceOnImport}
              onChange={(e) => onChange({ ...cfg, enforceOnImport: e.target.checked })}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-slate-900">Bloquer imports en masse / CSV / fournisseurs</div>
              <div className="text-[11px] text-slate-500">
                Applique les mêmes exigences lors des imports fournisseur, CSV et publications de brouillons.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={cfg.enforceOnUpdate}
              onChange={(e) => onChange({ ...cfg, enforceOnUpdate: e.target.checked })}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-slate-900">Vérifier aussi à la modification</div>
              <div className="text-[11px] text-slate-500">
                Si coché, bloque aussi l’enregistrement d’une fiche existante incomplète.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={cfg.allowZeroPurchasePrice}
              onChange={(e) => onChange({ ...cfg, allowZeroPurchasePrice: e.target.checked })}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-slate-800">Autoriser Prix d’achat = 0 €</div>
              <div className="text-[11px] text-slate-500">
                Sinon un prix d’achat strictement supérieur à 0 € est exigé.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={cfg.allowZeroSalePrice}
              onChange={(e) => onChange({ ...cfg, allowZeroSalePrice: e.target.checked })}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-slate-800">Autoriser Prix de vente = 0 €</div>
              <div className="text-[11px] text-slate-500">
                Sinon un prix de vente HT ou TTC supérieur à 0 € est exigé.
              </div>
            </div>
          </label>
        </div>

        {/* Barre d'actions & recherche */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrer les champs de la fiche produit..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              disabled={!canWrite}
              onClick={resetDefaults}
              className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-md font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Profil minimum recommandé</span>
            </button>
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => setAllFields(true)}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Tout cocher</span>
            </button>
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => setAllFields(false)}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Tout décocher</span>
            </button>
          </div>
        </div>
      </div>

      {/* Groupes de champs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {groupedCatalog.map(([groupName, items]) => {
          const groupEnabledCount = items.filter((m) => cfg.fields[m.key]).length;
          return (
            <div key={groupName} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">{groupName}</span>
                <span className="text-[11px] font-mono text-slate-600">
                  {groupEnabledCount}/{items.length} requis
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {items.map((meta) => {
                  const checked = Boolean(cfg.fields[meta.key]);
                  return (
                    <label
                      key={meta.key}
                      className={`flex items-start justify-between gap-3 px-4 py-2.5 text-xs cursor-pointer transition-colors ${
                        checked ? 'bg-blue-50/40 hover:bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!canWrite}
                          checked={checked}
                          onChange={() => toggleField(meta.key)}
                          className="mt-0.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                            <span>{meta.label}</span>
                            {meta.recommendedDefault && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                                Recommandé
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{meta.description}</div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            checked
                              ? 'bg-blue-700 text-white border-blue-800'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {checked && <CheckCircle2 className="w-3 h-3" />}
                          {checked ? 'Requis' : 'Optionnel'}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-0.5">{meta.editorTabHint}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
