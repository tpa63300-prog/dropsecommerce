import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  MessageSquare,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import type {
  BootstrapData,
  CompanySettings,
  Language,
  OrderStatus,
  PdfTemplate,
  ProductStandard,
  StatusAttachment,
} from '../types/erp.ts';
import { DEFAULT_PDF_BLOCKS, PDF_THEMES, type PdfBlockConfig } from '../lib/pdfThemes.ts';
import { downloadImagesAsMultiPagePdf } from '../lib/pdfGenerator.ts';
import { apiFetch } from '../lib/api.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';

/* =========================================================================
 * 1. 42 PDF THEMES + DRAG & DROP BLOCKS EDITOR (for SettingsView PDF tab)
 * ========================================================================= */
export function PdfThemesAndBlocksEditor({
  tpl,
  onChange,
}: {
  tpl: PdfTemplate;
  onChange: (updated: PdfTemplate) => void;
}) {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('Tous');
  const [dragKey, setDragKey] = useState<string | null>(null);

  const cats = useMemo(() => ['Tous', ...Array.from(new Set(PDF_THEMES.map((t) => t.category)))], []);
  const filtered = useMemo(
    () =>
      PDF_THEMES.filter((t) => {
        if (cat !== 'Tous' && t.category !== cat) return false;
        if (search.trim()) return t.name.toLowerCase().includes(search.toLowerCase());
        return true;
      }),
    [cat, search]
  );

  const blocks: PdfBlockConfig[] =
    Array.isArray(tpl.blocksConfig) && tpl.blocksConfig.length > 0
      ? tpl.blocksConfig
      : DEFAULT_PDF_BLOCKS;

  const styleCfg = (tpl.styleConfig || {}) as Record<string, any>;

  const handleDrop = (targetKey: string) => {
    if (!dragKey || dragKey === targetKey) return;
    const list = [...blocks];
    const fromIdx = list.findIndex((b) => b.key === dragKey);
    const toIdx = list.findIndex((b) => b.key === targetKey);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    onChange({
      ...tpl,
      blocksConfig: list.map((b, i) => ({ ...b, order: i + 1 })),
    });
    setDragKey(null);
  };

  return (
    <div className="space-y-4 pt-4 border-t border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900">
            Galerie des 42 Thèmes PDF (Factures, Bons de livraison, Avoirs)
          </h4>
          <p className="text-[11px] text-slate-500">
            Sélectionnez un modèle parmi 42 designs professionnels puis personnalisez librement ses couleurs, polices et blocs.
          </p>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrer 42 thèmes PDF..."
            className="pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {cats.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`px-2 py-1 text-[11px] font-semibold rounded ${
              cat === c ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-60 overflow-y-auto pr-1">
        {filtered.map((th) => {
          const active = (tpl.themeId || 'pdf_01_classic_paris') === th.id;
          return (
            <button
              key={th.id}
              type="button"
              onClick={() =>
                onChange({
                  ...tpl,
                  themeId: th.id,
                  accentColor: th.accentColor,
                  styleConfig: {
                    ...styleCfg,
                    accentColor: th.accentColor,
                    headerBg: th.headerBg,
                    headerText: th.headerText,
                    titleSizePx: th.titleSizePx,
                    bodySizePx: th.bodySizePx,
                  },
                })
              }
              className={`text-left border rounded overflow-hidden transition ${
                active ? 'border-blue-600 ring-2 ring-blue-200' : 'border-slate-200 hover:border-slate-400'
              }`}
            >
              <div className="h-9 px-2 flex items-center justify-between" style={{ backgroundColor: th.headerBg, color: th.headerText }}>
                <span className="text-[10px] font-bold truncate">{th.headerLayout}</span>
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: th.accentColor }} />
              </div>
              <div className="px-2 py-1.5 bg-white flex items-center justify-between gap-1">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-900 truncate">{th.name}</div>
                  <div className="text-[10px] text-slate-500">{th.category}</div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Style overrides */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 bg-slate-50 border border-slate-200 rounded">
        <div>
          <label className="block text-slate-600 mb-1">Fond En-tête</label>
          <input
            type="color"
            value={styleCfg.headerBg || '#FFFFFF'}
            onChange={(e) => onChange({ ...tpl, styleConfig: { ...styleCfg, headerBg: e.target.value } })}
            className="w-full h-8 border border-slate-300 rounded cursor-pointer"
          />
        </div>
        <div>
          <label className="block text-slate-600 mb-1">Texte En-tête</label>
          <input
            type="color"
            value={styleCfg.headerText || '#0F172A'}
            onChange={(e) => onChange({ ...tpl, styleConfig: { ...styleCfg, headerText: e.target.value } })}
            className="w-full h-8 border border-slate-300 rounded cursor-pointer"
          />
        </div>
        <div>
          <label className="block text-slate-600 mb-1">Taille Titre (px)</label>
          <input
            type="number"
            min={12}
            max={28}
            value={styleCfg.titleSizePx || 18}
            onChange={(e) => onChange({ ...tpl, styleConfig: { ...styleCfg, titleSizePx: Number(e.target.value) } })}
            className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
          />
        </div>
        <div>
          <label className="block text-slate-600 mb-1">Taille Corps (px)</label>
          <input
            type="number"
            min={9}
            max={18}
            value={styleCfg.bodySizePx || 12}
            onChange={(e) => onChange({ ...tpl, styleConfig: { ...styleCfg, bodySizePx: Number(e.target.value) } })}
            className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
          />
        </div>
      </div>

      {/* Drag & Drop PDF Blocks */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-800">
          Ordre et visibilité des blocs du PDF (Glisser-Déposer)
        </div>
        <div className="space-y-1.5">
          {blocks.map((blk, idx) => (
            <div
              key={blk.key}
              draggable
              onDragStart={() => setDragKey(blk.key)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(blk.key)}
              className={`flex items-center gap-2 p-2 bg-white border rounded text-xs cursor-move ${
                dragKey === blk.key ? 'border-blue-500 bg-blue-50 opacity-70' : 'border-slate-200'
              }`}
            >
              <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-mono text-[11px] text-slate-500 w-5">#{idx + 1}</span>
              <span className="flex-1 font-medium text-slate-800">{blk.label}</span>
              <input
                type="color"
                value={blk.textColor || '#0F172A'}
                title="Couleur texte du bloc"
                onChange={(e) => {
                  const next = blocks.map((b) => (b.key === blk.key ? { ...b, textColor: e.target.value } : b));
                  onChange({ ...tpl, blocksConfig: next });
                }}
                className="w-6 h-6 border border-slate-300 rounded cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  const next = blocks.map((b) => (b.key === blk.key ? { ...b, visible: !b.visible } : b));
                  onChange({ ...tpl, blocksConfig: next });
                }}
                className={`p-1 rounded ${blk.visible ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}
              >
                {blk.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
 * 2. ORDER STATUS PDF ATTACHMENTS & EXPIRATION (for Order Statuses tab)
 * ========================================================================= */
export function OrderStatusAttachmentsSection({
  statusDraft,
  languages,
  onChange,
  onToast,
}: {
  statusDraft: OrderStatus;
  languages: Language[];
  onChange: (updated: OrderStatus) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const activeLangs = languages.filter((l) => l.isActive);
  const customAtts = Array.isArray(statusDraft.customAttachments) ? statusDraft.customAttachments : [];

  const addAttachment = () => {
    const nameByLang: Record<string, string> = {};
    activeLangs.forEach((l) => {
      nameByLang[l.isoCode] = `guide-commande-${l.isoCode}.pdf`;
    });
    const next: StatusAttachment = {
      id: `att-${Date.now()}`,
      nameByLang,
      fileDataUrl: '',
      sourceImages: [],
      expirationDays: 30,
      expirationDate: null,
    };
    onChange({
      ...statusDraft,
      customAttachments: [...customAtts, next],
    });
  };

  const updateAtt = (idx: number, patch: Partial<StatusAttachment>) => {
    const next = customAtts.map((a, i) => (i === idx ? { ...a, ...patch } : a));
    onChange({ ...statusDraft, customAttachments: next });
  };

  const handleUploadAttImages = (idx: number, files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((f) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const current = customAtts[idx];
          if (f.type === 'application/pdf') {
            updateAtt(idx, { fileDataUrl: reader.result });
            onToast('Fichier PDF joint au statut.');
          } else if (f.type.startsWith('image/')) {
            updateAtt(idx, { sourceImages: [...(current.sourceImages || []), reader.result] });
            onToast('Image ajoutée (sera convertie automatiquement en PDF multi-pages).');
          }
        }
      };
      reader.readAsDataURL(f);
    });
  };

  return (
    <div className="pt-4 border-t border-slate-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-blue-600" />
            Fichiers & Notices PDF proposés en téléchargement client sur ce statut
          </h4>
          <p className="text-[11px] text-slate-500">
            Définissez des noms de PDF par langue, joignez des images converties automatiquement en PDF multi-pages et fixez une durée ou date d’expiration.
          </p>
        </div>
        <button
          type="button"
          onClick={addAttachment}
          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Joindre un fichier / images PDF
        </button>
      </div>

      <label className="flex items-center gap-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded p-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={Boolean(statusDraft.attachProductManuals)}
          onChange={(e) => onChange({ ...statusDraft, attachProductManuals: e.target.checked })}
        />
        <span>
          Débloquer automatiquement les notices / modes d’emploi finalisés des produits de la commande dès ce statut
        </span>
      </label>

      {customAtts.map((att, idx) => (
        <div key={att.id} className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">Document joint #{idx + 1}</span>
            <div className="flex items-center gap-2">
              <label className="px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1">
                <Upload className="w-3 h-3" /> Charger PDF ou Images (→ PDF)
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => handleUploadAttImages(idx, e.target.files)}
                />
              </label>
              {(att.sourceImages?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadImagesAsMultiPagePdf(
                      att.sourceImages || [],
                      att.nameByLang?.fr || 'document.pdf',
                      att.nameByLang?.fr
                    )
                  }
                  className="px-2 py-1 text-blue-700 bg-blue-50 rounded font-medium"
                >
                  Tester PDF ({att.sourceImages?.length} p.)
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...statusDraft,
                    customAttachments: customAtts.filter((_, i) => i !== idx),
                  })
                }
                className="p-1 text-red-600 hover:bg-red-50 rounded"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {activeLangs.map((lang) => (
              <div key={lang.isoCode} className="flex items-center border border-slate-200 rounded bg-white overflow-hidden">
                <span className="px-2 py-1 bg-slate-200 font-bold uppercase text-[10px]">{lang.isoCode}</span>
                <input
                  type="text"
                  value={att.nameByLang?.[lang.isoCode] || ''}
                  onChange={(e) =>
                    updateAtt(idx, {
                      nameByLang: { ...(att.nameByLang || {}), [lang.isoCode]: e.target.value },
                    })
                  }
                  placeholder={`document-${lang.isoCode}.pdf`}
                  className="w-full px-2 py-1 text-xs focus:outline-none"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-slate-600">Expiration (jours) :</span>
              <input
                type="number"
                min={0}
                value={att.expirationDays ?? 30}
                onChange={(e) => updateAtt(idx, { expirationDays: Number(e.target.value) })}
                className="w-20 px-2 py-1 border border-slate-300 rounded bg-white"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-600">Ou date fixe :</span>
              <input
                type="date"
                value={att.expirationDate ? String(att.expirationDate).slice(0, 10) : ''}
                onChange={(e) => updateAtt(idx, { expirationDate: e.target.value || null })}
                className="px-2 py-1 border border-slate-300 rounded bg-white"
              />
            </div>
            <span className="text-[11px] text-emerald-700 font-medium">
              {att.fileDataUrl
                ? 'PDF direct chargé ✓'
                : (att.sourceImages?.length || 0) > 0
                ? `${att.sourceImages?.length} image(s) prête(s) en PDF multi-pages ✓`
                : 'Aucun fichier importé'}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/* =========================================================================
 * 3. NORMES & STANDARDS FR / UE TAB
 * ========================================================================= */
export function StandardsSettingsTab({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}) {
  const [editing, setEditing] = useState<Partial<ProductStandard> | null>(null);
  const [saving, setSaving] = useState(false);

  const openNew = () =>
    setEditing({
      code: '',
      name: '',
      region: 'EU',
      description: '',
      logoUrl: '',
      mandatoryText: '',
      isActive: true,
    });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.code?.trim() || !editing?.name?.trim()) return;
    setSaving(true);
    try {
      if (editing.id) {
        await apiFetch(`/api/standards/${editing.id}`, { method: 'PUT', body: JSON.stringify(editing) });
        onToast('Norme mise à jour.');
      } else {
        await apiFetch('/api/standards', { method: 'POST', body: JSON.stringify(editing) });
        onToast('Nouvelle norme créée.');
      }
      setEditing(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Normes & Standards Produits FR / UE</h3>
          <p className="text-xs text-slate-500">
            Créez et gérez vos marquages obligatoires (CE, RoHS, DEEE, Triman, NF, REACH ou normes personnalisées) rattachables aux fiches produits.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={openNew}
            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Nouvelle norme FR / UE
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
            <tr>
              <th className="py-2.5 px-3">Code</th>
              <th className="py-2.5 px-3">Nom de la norme</th>
              <th className="py-2.5 px-3">Zone</th>
              <th className="py-2.5 px-3">Mention légale obligatoire</th>
              <th className="py-2.5 px-3">État</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data.productStandards || []).map((st) => (
              <tr key={st.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono font-bold text-slate-900 flex items-center gap-2">
                  {st.logoUrl && <img src={st.logoUrl} alt="" className="w-5 h-5 object-contain" />}
                  {st.code}
                </td>
                <td className="py-2.5 px-3 font-semibold text-slate-800">{st.name}</td>
                <td className="py-2.5 px-3 font-mono">{st.region}</td>
                <td className="py-2.5 px-3 text-slate-600 max-w-md truncate">{st.mandatoryText || st.description}</td>
                <td className="py-2.5 px-3">
                  <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${st.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                    {st.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-right space-x-1">
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => setEditing(st)}
                      className="px-2 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded font-medium"
                    >
                      Modifier
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      requestDelete({
                        title: 'Supprimer la norme',
                        itemName: `${st.code} — ${st.name}`,
                        canDelete,
                        roleName: data.currentEmployee?.roleName,
                        onConfirm: async () => {
                          await apiFetch(`/api/standards/${st.id}`, { method: 'DELETE' });
                          onToast('Norme supprimée.');
                          await onRefresh();
                        },
                      })
                    }
                    className="p-1 text-red-600 hover:bg-red-50 rounded align-middle"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-md border border-slate-200 max-w-lg w-full p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-sm font-bold text-slate-900">
                {editing.id ? 'Modifier la norme' : 'Créer une norme / certification FR ou UE'}
              </h4>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-slate-600 mb-1">Code *</label>
                <input
                  required
                  value={editing.code || ''}
                  onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })}
                  placeholder="CE, NF, TRIMAN"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono uppercase"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 mb-1">Intitulé complet *</label>
                <input
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Conformité Européenne"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-600 mb-1">Région</label>
                <select
                  value={editing.region || 'EU'}
                  onChange={(e) => setEditing({ ...editing, region: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="FR">France (FR)</option>
                  <option value="EU">Union Européenne (UE)</option>
                  <option value="INT">International</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Logo pictographique (optionnel)</label>
                <label className="px-2.5 py-1.5 border border-slate-300 rounded bg-slate-50 cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Importer logo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => setEditing({ ...editing, logoUrl: String(r.result || '') });
                      r.readAsDataURL(f);
                    }}
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Description</label>
              <input
                value={editing.description || ''}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Mention légale affichée sur la fiche produit</label>
              <textarea
                rows={2}
                value={editing.mandatoryText || ''}
                onChange={(e) => setEditing({ ...editing, mandatoryText: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.isActive ?? true}
                onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
              />
              Norme active
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 border border-slate-300 rounded">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-1.5 bg-blue-700 text-white font-semibold rounded">
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
 * 4. RGPD EUROPÉEN TAB (Paramétrage complet + Registre demandes clients)
 * ========================================================================= */
export function RgpdSettingsTab({
  data,
  company,
  setCompany,
  onSaveCompany,
  onRefresh,
  onToast,
  canWrite,
  saving,
}: {
  data: BootstrapData;
  company: CompanySettings;
  setCompany: (c: any) => void;
  onSaveCompany: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
  saving: boolean;
}) {
  const rgpd = (company.rgpdSettings || {}) as Record<string, any>;
  const updateRgpd = (patch: Record<string, any>) =>
    setCompany({ ...company, rgpdSettings: { ...rgpd, ...patch } });

  const handleTreatRgpd = async (id: number, status: 'traitee' | 'refusee', anonymizeCustomer = false) => {
    try {
      await apiFetch(`/api/rgpd-requests/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          anonymizeCustomer,
          notes: anonymizeCustomer
            ? 'Client anonymisé conformément au droit à l’effacement RGPD (Art. 17).'
            : `Demande marquée ${status} par l’administrateur.`,
        }),
      });
      await onRefresh();
      onToast(anonymizeCustomer ? 'Données client anonymisées et demande clôturée.' : 'Demande RGPD mise à jour.');
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Conformité RGPD Européen (UE 2016/679)</h3>
              <p className="text-[11px] text-slate-500">
                Paramétrez votre DPO, la bannière cookies, les durées légales de conservation, les consentements et les droits clients.
              </p>
            </div>
          </div>
          {canWrite && (
            <button
              type="button"
              disabled={saving}
              onClick={onSaveCompany}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Enregistrer RGPD
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Délégué à la Protection des Données (DPO)</label>
            <input
              value={rgpd.dpoName || ''}
              onChange={(e) => updateRgpd({ dpoName: e.target.value })}
              placeholder="Service Protection des Données"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Email DPO / Exercice des droits</label>
            <input
              type="email"
              value={rgpd.dpoEmail || ''}
              onChange={(e) => updateRgpd({ dpoEmail: e.target.value })}
              placeholder="dpo@votre-boutique.fr"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Téléphone DPO</label>
            <input
              value={rgpd.dpoPhone || ''}
              onChange={(e) => updateRgpd({ dpoPhone: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Titre Bannière Cookies</label>
            <input
              value={rgpd.cookieBannerTitle || ''}
              onChange={(e) => updateRgpd({ cookieBannerTitle: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Texte consentement Tunnel de commande</label>
            <input
              value={rgpd.checkoutConsentText || ''}
              onChange={(e) => updateRgpd({ checkoutConsentText: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">Message Bannière Cookies</label>
            <textarea
              rows={2}
              value={rgpd.cookieBannerMessage || ''}
              onChange={(e) => updateRgpd({ cookieBannerMessage: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-200 rounded">
          <div>
            <label className="block text-slate-600 mb-1">Conservation clients inactifs (mois)</label>
            <input
              type="number"
              value={rgpd.dataRetentionMonths ?? 36}
              onChange={(e) => updateRgpd({ dataRetentionMonths: Number(e.target.value) })}
              className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Archivage factures (ans, légal 10 ans)</label>
            <input
              type="number"
              value={rgpd.invoiceRetentionYears ?? 10}
              onChange={(e) => updateRgpd({ invoiceRetentionYears: Number(e.target.value) })}
              className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={rgpd.cookieBannerEnabled ?? true}
              onChange={(e) => updateRgpd({ cookieBannerEnabled: e.target.checked })}
            />
            Bannière cookies active
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={rgpd.allowCustomerSelfExport ?? true}
              onChange={(e) => updateRgpd({ allowCustomerSelfExport: e.target.checked })}
            />
            Export JSON libre côté client
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={rgpd.allowCustomerSelfErasure ?? true}
              onChange={(e) => updateRgpd({ allowCustomerSelfErasure: e.target.checked })}
            />
            Droit à l’oubli dans Mon Compte
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={rgpd.analyticsConsentRequired ?? true}
              onChange={(e) => updateRgpd({ analyticsConsentRequired: e.target.checked })}
            />
            Consentement Analytics requis
          </label>
        </div>
      </div>

      {/* RGPD Requests Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
          <h4 className="text-xs font-bold text-slate-900">
            Registre des demandes RGPD clients ({(data.rgpdRequests || []).length})
          </h4>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
            <tr>
              <th className="py-2 px-3">Email client</th>
              <th className="py-2 px-3">Type</th>
              <th className="py-2 px-3">Statut</th>
              <th className="py-2 px-3">Notes</th>
              <th className="py-2 px-3 text-right">Traitement</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data.rgpdRequests || []).map((req) => (
              <tr key={req.id}>
                <td className="py-2 px-3 font-medium">{req.customerEmail}</td>
                <td className="py-2 px-3 font-mono">{req.requestType}</td>
                <td className="py-2 px-3">
                  <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${req.status === 'traitee' ? 'bg-emerald-100 text-emerald-800' : req.status === 'refusee' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                    {req.status}
                  </span>
                </td>
                <td className="py-2 px-3 text-slate-600">{req.notes || '—'}</td>
                <td className="py-2 px-3 text-right space-x-1">
                  {canWrite && req.status === 'en_attente' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleTreatRgpd(req.id, 'traitee', false)}
                        className="px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-medium"
                      >
                        Marquer traitée
                      </button>
                      {req.requestType === 'erasure' && (
                        <button
                          type="button"
                          onClick={() => handleTreatRgpd(req.id, 'traitee', true)}
                          className="px-2 py-1 bg-red-600 text-white rounded text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <UserX className="w-3 h-3" /> Anonymiser client
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
            {(data.rgpdRequests || []).length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-500">
                  Aucune demande RGPD reçue pour le moment.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* =========================================================================
 * 5. PARAMÉTRAGE CONTACT CLIENT (Modèles de messages prédéfinis)
 * ========================================================================= */
export function ContactClientSettingsTab({
  company,
  setCompany,
  onSaveCompany,
  canWrite,
  saving,
}: {
  company: CompanySettings;
  setCompany: (c: any) => void;
  onSaveCompany: () => Promise<void>;
  canWrite: boolean;
  saving: boolean;
}) {
  const cfg = (company.contactConfig || {}) as {
    enabled?: boolean;
    recipientEmail?: string;
    allowOrderSelection?: boolean;
    allowProductSelection?: boolean;
    templates?: { key: string; label: string; subject: string; body: string }[];
  };

  const templates = Array.isArray(cfg.templates) ? cfg.templates : [];

  const updateCfg = (patch: Record<string, any>) =>
    setCompany({ ...company, contactConfig: { ...cfg, ...patch } });

  const addTemplate = () => {
    updateCfg({
      templates: [
        ...templates,
        {
          key: `tpl_${Date.now()}`,
          label: 'Nouveau motif de contact',
          subject: 'Demande concernant ma commande',
          body: 'Bonjour,\nJe vous contacte au sujet de ma commande {order_ref}.\nCordialement.',
        },
      ],
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-blue-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Page Contact Clients Dédiée & Modèles de messages prédéfinis
            </h3>
            <p className="text-[11px] text-slate-500">
              Permettez aux clients de sélectionner une commande, les produits concernés et un modèle d’email pré-rédigé.
            </p>
          </div>
        </div>
        {canWrite && (
          <button
            type="button"
            disabled={saving}
            onClick={onSaveCompany}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" /> Enregistrer Contact Client
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
        <div>
          <label className="block font-medium text-slate-700 mb-1">Email destinataire SAV</label>
          <input
            type="email"
            value={cfg.recipientEmail || company.email || ''}
            onChange={(e) => updateCfg({ recipientEmail: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
          />
        </div>
        <label className="flex items-center gap-2 cursor-pointer pt-4">
          <input
            type="checkbox"
            checked={cfg.allowOrderSelection ?? true}
            onChange={(e) => updateCfg({ allowOrderSelection: e.target.checked })}
          />
          Sélection d’une commande par le client
        </label>
        <label className="flex items-center gap-2 cursor-pointer pt-4">
          <input
            type="checkbox"
            checked={cfg.allowProductSelection ?? true}
            onChange={(e) => updateCfg({ allowProductSelection: e.target.checked })}
          />
          Sélection des produits de la commande
        </label>
      </div>

      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h4 className="font-bold text-slate-800">Modèles de messages proposés au client ({templates.length})</h4>
          <button
            type="button"
            onClick={addTemplate}
            className="px-2.5 py-1 bg-slate-800 text-white rounded inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Ajouter un modèle
          </button>
        </div>

        {templates.map((t, idx) => (
          <div key={t.key} className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={t.label}
                onChange={(e) =>
                  updateCfg({
                    templates: templates.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                  })
                }
                placeholder="Nom du motif affiché au client"
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold"
              />
              <div className="flex gap-1.5">
                <input
                  value={t.subject}
                  onChange={(e) =>
                    updateCfg({
                      templates: templates.map((x, i) => (i === idx ? { ...x, subject: e.target.value } : x)),
                    })
                  }
                  placeholder="Objet pré-rempli"
                  className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                />
                <button
                  type="button"
                  onClick={() => updateCfg({ templates: templates.filter((_, i) => i !== idx) })}
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              value={t.body}
              onChange={(e) =>
                updateCfg({
                  templates: templates.map((x, i) => (i === idx ? { ...x, body: e.target.value } : x)),
                })
              }
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
