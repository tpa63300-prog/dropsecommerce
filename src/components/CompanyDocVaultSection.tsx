import React, { useState, useMemo } from 'react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import { imagesToPdfDataUrl } from '../lib/pdfGenerator.ts';
import type { BootstrapData, CompanyDocSection } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import {
  FolderLock,
  Plus,
  Upload,
  Eye,
  Download,
  Trash2,
  X,
  FileText,
  Save,
  AlertTriangle,
} from 'lucide-react';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export function CompanyDocVaultSection({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}: Props) {
  const sections = data.companyDocSections || [];
  const docs = data.companyDocuments || [];

  const [selectedSectionId, setSelectedSectionId] = useState<number | null>(sections[0]?.id ?? null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; fileName: string; dataUrl: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Create section modal
  const [sectionModal, setSectionModal] = useState<{
    name: string;
    description: string;
    docTypesText: string;
  } | null>(null);

  // Upload doc form
  const [uploadForm, setUploadForm] = useState<{
    open: boolean;
    sectionId: number;
    docType: string;
    title: string;
    fileName: string;
    fileDataUrl: string;
    pageCount: number;
    fileSizeBytes: number;
    issueDate: string;
    expiryDate: string;
    notes: string;
  }>({
    open: false,
    sectionId: sections[0]?.id || 0,
    docType: sections[0]?.docTypes?.[0] || 'Kbis',
    title: '',
    fileName: '',
    fileDataUrl: '',
    pageCount: 1,
    fileSizeBytes: 0,
    issueDate: new Date().toISOString().slice(0, 10),
    expiryDate: '',
    notes: '',
  });

  const activeSection: CompanyDocSection | null = useMemo(
    () => sections.find((s) => s.id === selectedSectionId) || sections[0] || null,
    [sections, selectedSectionId]
  );

  const visibleDocs = useMemo(
    () => (activeSection ? docs.filter((d) => d.sectionId === activeSection.id) : docs),
    [docs, activeSection]
  );

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const arr = Array.from(files);
    const pdf = arr.find((f) => f.type === 'application/pdf');
    try {
      if (pdf) {
        if (pdf.size > 14_000_000) return onToast('PDF trop volumineux (max 14 Mo).', 'error');
        const dataUrl = await readAsDataUrl(pdf);
        setUploadForm((f) => ({
          ...f,
          fileName: pdf.name,
          title: f.title || pdf.name.replace(/\.pdf$/i, ''),
          fileDataUrl: dataUrl,
          pageCount: 1,
          fileSizeBytes: pdf.size,
        }));
      } else {
        const imgs = arr.filter((f) => ['image/png', 'image/jpeg', 'image/webp'].includes(f.type));
        if (imgs.length === 0) return onToast('Formats autorisés : PDF, PNG, JPEG ou WebP uniquement.', 'error');
        const dataUrls = await Promise.all(imgs.map(readAsDataUrl));
        const res = await imagesToPdfDataUrl(dataUrls, uploadForm.title || imgs[0].name);
        const autoName = `${imgs[0].name.replace(/\.[^.]+$/, '')}.pdf`;
        setUploadForm((f) => ({
          ...f,
          fileName: autoName,
          title: f.title || autoName.replace(/\.pdf$/i, ''),
          fileDataUrl: res.dataUrl,
          pageCount: res.pageCount,
          fileSizeBytes: res.sizeBytes,
        }));
        onToast(`${imgs.length} image(s) convertie(s) automatiquement en PDF (${res.pageCount} page(s)).`);
      }
    } catch {
      onToast('Erreur lors de la lecture ou conversion PDF.', 'error');
    }
  };

  const createSection = async () => {
    if (!sectionModal?.name.trim()) return onToast('Nom de section requis.', 'error');
    setBusy(true);
    try {
      const created = await apiFetch<CompanyDocSection>('/api/company-docs/sections', {
        method: 'POST',
        body: JSON.stringify({
          name: sectionModal.name.trim(),
          description: sectionModal.description.trim(),
          docTypes: sectionModal.docTypesText
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          sortOrder: (sections.length + 1) * 10,
          isActive: true,
        }),
      });
      setSelectedSectionId(created.id);
      setSectionModal(null);
      await onRefresh();
      onToast('Section ajoutée au coffre-fort.');
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur création section.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveDocument = async () => {
    const sid = uploadForm.sectionId || activeSection?.id;
    if (!sid || !uploadForm.title.trim() || !uploadForm.fileDataUrl) {
      return onToast('Section, titre et fichier PDF/images requis.', 'error');
    }
    setBusy(true);
    try {
      await apiFetch('/api/company-docs', {
        method: 'POST',
        body: JSON.stringify({
          sectionId: sid,
          docType: uploadForm.docType.trim() || 'Autre',
          title: uploadForm.title.trim(),
          fileName: uploadForm.fileName || 'document.pdf',
          mimeType: 'application/pdf',
          fileDataUrl: uploadForm.fileDataUrl,
          pageCount: uploadForm.pageCount,
          fileSizeBytes: uploadForm.fileSizeBytes,
          issueDate: uploadForm.issueDate,
          expiryDate: uploadForm.expiryDate,
          notes: uploadForm.notes,
        }),
      });
      setUploadForm((f) => ({
        ...f,
        open: false,
        title: '',
        fileName: '',
        fileDataUrl: '',
        notes: '',
        expiryDate: '',
      }));
      await onRefresh();
      onToast('Document société archivé en PDF dans le coffre-fort.');
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Erreur archivage.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const isExpiringSoon = (expiryDate: string) => {
    if (!expiryDate) return false;
    const diff = new Date(expiryDate).getTime() - Date.now();
    return diff <= 30 * 24 * 60 * 60 * 1000;
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FolderLock className="w-4 h-4 text-[#1D4ED8]" />
            Coffre-fort interne des documents société ({docs.length})
          </h4>
          <p className="text-slate-500 mt-0.5">
            Archivez vos Kbis, statuts, RC Pro, RIB, contrats fournisseurs… Les photos importées (1 ou plusieurs) sont converties automatiquement en PDF multi-pages.
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSectionModal({ name: '', description: '', docTypesText: 'Contrat, Avenant, Attestation' })}
              className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-md font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Nouvelle section
            </button>
            {activeSection && (
              <button
                type="button"
                onClick={() =>
                  setUploadForm((f) => ({
                    ...f,
                    open: true,
                    sectionId: activeSection.id,
                    docType: activeSection.docTypes?.[0] || 'Document',
                  }))
                }
                className="px-3 py-1.5 bg-[#1D4ED8] hover:bg-blue-700 text-white rounded-md font-semibold flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Ajouter un document PDF / image
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sections pills */}
      <div className="flex flex-wrap gap-1.5">
        {sections.map((sec) => {
          const count = docs.filter((d) => d.sectionId === sec.id).length;
          const active = activeSection?.id === sec.id;
          return (
            <div
              key={sec.id}
              onClick={() => setSelectedSectionId(sec.id)}
              className={`px-3 py-1.5 rounded-md cursor-pointer flex items-center gap-2 border transition ${
                active ? 'bg-blue-50 border-[#1D4ED8] text-[#1D4ED8] font-bold' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>{sec.name}</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200">{count}</span>
              {canDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    requestDelete({
                      title: 'Supprimer la section du coffre-fort',
                      itemName: sec.name,
                      description: `Les ${count} document(s) de cette section seront supprimés.`,
                      canDelete,
                      onConfirm: async () => {
                        await apiFetch(`/api/company-docs/sections/${sec.id}`, { method: 'DELETE' });
                        await onRefresh();
                        onToast('Section supprimée.');
                      },
                    });
                  }}
                  className="text-red-500 hover:text-red-700"
                  title="Supprimer cette section"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Inline upload form */}
      {uploadForm.open && activeSection && (
        <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-lg space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900">Archiver un document dans « {activeSection.name} »</span>
            <button type="button" onClick={() => setUploadForm((f) => ({ ...f, open: false }))}>
              <X className="w-4 h-4 text-slate-500" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Type de document</label>
              <input
                list="company-doc-types"
                value={uploadForm.docType}
                onChange={(e) => setUploadForm({ ...uploadForm, docType: e.target.value })}
                placeholder="ex: Kbis, RC Pro, RIB…"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
              <datalist id="company-doc-types">
                {(activeSection.docTypes || []).map((dt) => (
                  <option key={dt} value={dt} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-semibold mb-1">Titre du document *</label>
              <input
                value={uploadForm.title}
                onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                placeholder="ex: Extrait Kbis Nov. 2026"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Fichier PDF ou photo(s) *</label>
              <label className="flex items-center gap-2 px-3 py-1.5 border border-dashed border-blue-400 bg-white rounded cursor-pointer hover:bg-blue-50">
                <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span className="truncate">{uploadForm.fileName || 'Choisir PDF ou PNG/JPEG/WebP…'}</span>
                <input
                  type="file"
                  multiple
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                />
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block font-semibold mb-1">Date d’émission</label>
              <input type="date" value={uploadForm.issueDate} onChange={(e) => setUploadForm({ ...uploadForm, issueDate: e.target.value })} className="w-full px-2.5 py-1.5 border rounded bg-white" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Date d’expiration (optionnel)</label>
              <input type="date" value={uploadForm.expiryDate} onChange={(e) => setUploadForm({ ...uploadForm, expiryDate: e.target.value })} className="w-full px-2.5 py-1.5 border rounded bg-white" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Notes internes</label>
              <input value={uploadForm.notes} onChange={(e) => setUploadForm({ ...uploadForm, notes: e.target.value })} placeholder="Commentaire…" className="w-full px-2.5 py-1.5 border rounded bg-white" />
            </div>
            <button
              type="button"
              onClick={saveDocument}
              disabled={busy}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Enregistrer en PDF
            </button>
          </div>
        </div>
      )}

      {/* Documents table */}
      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="w-full">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-2 text-left">Document</th>
              <th className="px-3 py-2 text-left">Type</th>
              <th className="px-3 py-2 text-left">Émission</th>
              <th className="px-3 py-2 text-left">Expiration</th>
              <th className="px-3 py-2 text-left">Pages / Taille</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleDocs.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50">
                <td className="px-3 py-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    {d.title}
                  </div>
                  <div className="text-[11px] text-slate-500">{d.fileName} {d.notes ? `· ${d.notes}` : ''}</div>
                </td>
                <td className="px-3 py-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">{d.docType}</span>
                </td>
                <td className="px-3 py-2 font-mono text-slate-600">{formatDateFr(d.issueDate)}</td>
                <td className="px-3 py-2 font-mono">
                  {d.expiryDate ? (
                    <span className={`inline-flex items-center gap-1 ${isExpiringSoon(d.expiryDate) ? 'text-red-600 font-bold' : 'text-slate-600'}`}>
                      {isExpiringSoon(d.expiryDate) && <AlertTriangle className="w-3 h-3" />}
                      {formatDateFr(d.expiryDate)}
                    </span>
                  ) : '—'}
                </td>
                <td className="px-3 py-2 text-slate-500">
                  {d.pageCount} p. · {d.fileSizeBytes > 0 ? `${Math.max(1, Math.round(d.fileSizeBytes / 1024))} Ko` : 'PDF'}
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewDoc({ title: d.title, fileName: d.fileName, dataUrl: d.fileDataUrl })}
                      className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
                      title="Visualiser"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={d.fileDataUrl}
                      download={d.fileName}
                      className="p-1.5 rounded text-blue-700 hover:bg-blue-50"
                      title="Télécharger PDF"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer le document société',
                          itemName: d.title,
                          description: 'Ce document archivé sera définitivement supprimé du coffre-fort.',
                          canDelete,
                          onConfirm: async () => {
                            await apiFetch(`/api/company-docs/${d.id}`, { method: 'DELETE' });
                            await onRefresh();
                            onToast('Document supprimé.');
                          },
                        })
                      }
                      className="p-1.5 rounded text-red-600 hover:bg-red-50"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {visibleDocs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Aucun document dans cette section. Cliquez sur « Ajouter un document PDF / image ».
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create Section Modal */}
      {sectionModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-sm text-slate-900">Nouvelle section de coffre-fort</span>
              <button type="button" onClick={() => setSectionModal(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block font-semibold mb-1">Nom de la section *</label>
                <input value={sectionModal.name} onChange={(e) => setSectionModal({ ...sectionModal, name: e.target.value })} placeholder="ex: Douanes & Importation" className="w-full px-2.5 py-1.5 border rounded" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input value={sectionModal.description} onChange={(e) => setSectionModal({ ...sectionModal, description: e.target.value })} placeholder="ex: Numéro EORI, certificats CE..." className="w-full px-2.5 py-1.5 border rounded" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Types de documents (séparés par virgule)</label>
                <input value={sectionModal.docTypesText} onChange={(e) => setSectionModal({ ...sectionModal, docTypesText: e.target.value })} className="w-full px-2.5 py-1.5 border rounded" />
              </div>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setSectionModal(null)} className="px-3 py-1.5 border rounded bg-white">Annuler</button>
              <button type="button" onClick={createSection} disabled={busy} className="px-4 py-1.5 bg-[#1D4ED8] text-white font-semibold rounded">Créer</button>
            </div>
          </div>
        </div>
      )}

      {/* Preview PDF Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <span className="font-bold text-sm truncate">{previewDoc.title}</span>
              <div className="flex items-center gap-2">
                <a href={previewDoc.dataUrl} download={previewDoc.fileName} className="px-3 py-1 bg-blue-600 rounded text-xs font-semibold">
                  Télécharger PDF
                </a>
                <button type="button" onClick={() => setPreviewDoc(null)} className="p-1 hover:bg-white/10 rounded">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe src={previewDoc.dataUrl} title={previewDoc.title} className="flex-1 w-full bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
}
