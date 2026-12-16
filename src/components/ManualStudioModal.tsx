import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileImage,
  FileText,
  HelpCircle,
  Languages,
  PackageCheck,
  Palette,
  Plus,
  QrCode,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type {
  CompanySettings,
  Language,
  ManualLangContent,
  ManualSection,
  OrderStatus,
  Product,
  ProductManual,
} from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { downloadImagesAsMultiPagePdf, downloadProductManualPdf } from '../lib/pdfGenerator.ts';
import { ProductSearchSelect } from './ProductSearchSelect.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
  existingManual?: ProductManual | null;
  productId?: number | null;
  importDraftId?: number | null;
  productName: string;
  productDescription?: string;
  products?: Product[];
  allowProductSelect?: boolean;
  languages: Language[];
  orderStatuses: OrderStatus[];
  company: CompanySettings | null;
  onSaved: (manual: ProductManual) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const SAFETY_PICTOGRAMS: { code: string; label: string }[] = [
  { code: 'CE', label: 'CE Conformité UE' },
  { code: 'RoHS', label: 'RoHS Sans plomb' },
  { code: 'WEEE', label: 'DEEE Tri séparé' },
  { code: 'VOLTAGE', label: 'Tension électrique' },
  { code: 'ATTENTION', label: 'Avertissement' },
  { code: 'HEAT', label: 'Surface chaude' },
  { code: 'WATER', label: 'Craint l’humidité' },
  { code: 'CHILDREN', label: 'Hors enfants' },
  { code: 'RECYCLAGE', label: 'Recyclable' },
];

const MANUAL_THEMES: {
  id: NonNullable<ManualLangContent['themeId']>;
  label: string;
  headerCls: string;
  accentHex: string;
}[] = [
  { id: 'industrial_pro', label: 'Industriel Pro', headerCls: 'bg-slate-900 text-white', accentHex: '#1D4ED8' },
  { id: 'minimalist', label: 'Minimaliste', headerCls: 'bg-zinc-900 text-white', accentHex: '#475569' },
  { id: 'tech_blue', label: 'Technique Bleu', headerCls: 'bg-sky-950 text-white', accentHex: '#0284C7' },
  { id: 'eco_green', label: 'Éco-responsable', headerCls: 'bg-emerald-900 text-white', accentHex: '#059669' },
];

function slugifyFile(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'notice-produit'
  );
}

export function ManualStudioModal({
  open,
  onClose,
  existingManual,
  productId = null,
  importDraftId = null,
  productName,
  productDescription = '',
  products = [],
  allowProductSelect = false,
  languages,
  orderStatuses,
  company,
  onSaved,
  onToast,
}: Props) {
  const activeLangs = useMemo(
    () => (languages.filter((l) => l.isActive).length > 0 ? languages.filter((l) => l.isActive) : languages),
    [languages]
  );

  const [selectedProductId, setSelectedProductId] = useState<number | null>(
    productId ?? existingManual?.productId ?? null
  );
  const selectedProductObj = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );
  const effectiveProductName = selectedProductObj?.name || productName || 'Nouveau produit';

  const defaultSlug = slugifyFile(effectiveProductName || 'notice-produit');
  const [title, setTitle] = useState(
    existingManual?.title || `Mode d’emploi — ${effectiveProductName}`
  );
  const [status, setStatus] = useState<'en_preparation' | 'finalise'>(
    existingManual?.status || 'en_preparation'
  );
  const [schematized, setSchematized] = useState<boolean>(existingManual?.schematized ?? true);
  const [pdfFileNames, setPdfFileNames] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = { ...(existingManual?.pdfFileNames || {}) };
    activeLangs.forEach((l) => {
      if (!init[l.isoCode]) init[l.isoCode] = `${defaultSlug}-notice-${l.isoCode}.pdf`;
    });
    return init;
  });
  const [sourceImages, setSourceImages] = useState<string[]>(existingManual?.sourceImages || []);
  const [translations, setTranslations] = useState<Record<string, ManualLangContent>>(
    existingManual?.translations || {
      fr: {
        title: `Mode d’emploi — ${productName || 'Produit'}`,
        summary: 'Guide complet de mise en service, sécurité, utilisation quotidienne et dépannage.',
        themeId: 'industrial_pro',
        includeToc: true,
        boxContents: ['1 × Produit principal', '1 × Accessoire / câble d’alimentation', '1 × Notice d’utilisation'],
        safetyPictograms: ['CE', 'RoHS', 'WEEE', 'ATTENTION', 'RECYCLAGE'],
        safetyNotes: ['Lisez attentivement cette notice avant toute première utilisation.'],
        specsTable: [
          { label: 'Conformité', value: 'Normes européennes CE / RoHS' },
          { label: 'Garantie', value: 'Garantie légale & SAV France' },
        ],
        sections: [
          {
            heading: 'Mise en service rapide',
            body: 'Vérifiez l’intégralité des éléments dans la boîte puis suivez les étapes numérotées ci-dessous.',
            schematicSteps: ['Déballer', 'Vérifier pièces', 'Alimenter', 'Démarrer'],
          },
        ],
        troubleshooting: [
          {
            symptom: 'L’appareil ne démarre pas',
            cause: 'Alimentation ou batterie déchargée',
            fix: 'Vérifiez le branchement ou rechargez pendant 30 minutes.',
          },
        ],
        maintenance: 'Nettoyez avec un chiffon doux et sec. Conservez à l’abri de l’humidité.',
        warrantyContact: `${company?.tradeName || company?.companyName || 'Service Client'} · ${company?.email || 'sav@boutique.fr'}`,
        qrCodeUrl: company?.website || '',
      },
    }
  );
  const [expirationDays, setExpirationDays] = useState<number>(existingManual?.expirationDays ?? 30);
  const [expirationDate, setExpirationDate] = useState<string>(
    existingManual?.expirationDate ? String(existingManual.expirationDate).slice(0, 10) : ''
  );
  const [attachOnOrderStatusIds, setAttachOnOrderStatusIds] = useState<number[]>(
    existingManual?.attachOnOrderStatusIds ||
      orderStatuses.filter((s) => s.isPaid || s.isShipped).slice(0, 2).map((s) => s.id)
  );
  const [isActive, setIsActive] = useState<boolean>(existingManual?.isActive ?? true);

  const [activeLang, setActiveLang] = useState<string>(activeLangs[0]?.isoCode || 'fr');
  const [aiTargetLangs, setAiTargetLangs] = useState<string[]>(activeLangs.slice(0, 3).map((l) => l.isoCode));
  const [specsNotes, setSpecsNotes] = useState('');
  const [supplierRawText, setSupplierRawText] = useState('');
  const [sourceLang, setSourceLang] = useState('auto');
  const [selectedImageIdxForOcr, setSelectedImageIdxForOcr] = useState<number>(0);
  const [aiBusy, setAiBusy] = useState<'generate' | 'translate' | 'pro_blocks' | 'pictograms' | 'simplify' | null>(null);
  const [saving, setSaving] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);

  if (!open) return null;

  const currentLangContent: ManualLangContent = translations[activeLang] || {
    title,
    summary: '',
    sections: [],
    themeId: 'industrial_pro',
    includeToc: true,
    boxContents: [],
    specsTable: [],
    safetyPictograms: [],
    safetyNotes: [],
    troubleshooting: [],
    maintenance: '',
    warrantyContact: `${company?.tradeName || company?.companyName || ''} ${company?.email || ''}`.trim(),
    qrCodeUrl: company?.website || '',
  };

  const activeTheme = MANUAL_THEMES.find((t) => t.id === (currentLangContent.themeId || 'industrial_pro')) || MANUAL_THEMES[0];

  const updateCurrentLang = (patch: Partial<ManualLangContent>) => {
    setTranslations((prev) => ({
      ...prev,
      [activeLang]: { ...currentLangContent, ...patch },
    }));
  };

  const updateSection = (idx: number, patch: Partial<ManualSection>) => {
    const next = [...(currentLangContent.sections || [])];
    next[idx] = { ...next[idx], ...patch };
    updateCurrentLang({ sections: next });
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const list = [...(currentLangContent.sections || [])];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    updateCurrentLang({ sections: list });
  };

  const addSection = () => {
    updateCurrentLang({
      sections: [
        ...(currentLangContent.sections || []),
        {
          heading: 'Nouveau chapitre',
          body: '',
          schematicSteps: schematized ? ['Étape 1', 'Étape 2'] : [],
        },
      ],
    });
  };

  const removeSection = (idx: number) => {
    updateCurrentLang({
      sections: (currentLangContent.sections || []).filter((_, i) => i !== idx),
    });
  };

  const togglePictogram = (code: string) => {
    const cur = currentLangContent.safetyPictograms || [];
    updateCurrentLang({
      safetyPictograms: cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code],
    });
  };

  const handleUploadNoticeImages = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) {
        onToast(`Le fichier ${file.name} n’est pas une image.`, 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setSourceImages((prev) => [...prev, reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleAiGenerate = async () => {
    const targets = aiTargetLangs.length > 0 ? aiTargetLangs : [activeLang];
    setAiBusy('generate');
    try {
      const res = await apiFetch<{ translations: Record<string, ManualLangContent> }>('/api/ai/manual-generate', {
        method: 'POST',
        body: JSON.stringify({
          productName: productName || title,
          productDescription,
          specsNotes,
          schematized,
          targetLanguages: targets,
        }),
      });
      setTranslations((prev) => {
        const merged = { ...prev };
        for (const [iso, val] of Object.entries(res.translations || {})) {
          merged[iso] = { ...(prev[iso] || {}), ...val };
        }
        return merged;
      });
      onToast(`Mode d’emploi généré par IA en ${targets.map((t) => t.toUpperCase()).join(', ')}.`, 'success');
    } catch (e: any) {
      onToast(e.message || 'Erreur lors de la génération IA.', 'error');
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiTranslateSupplierDoc = async () => {
    const imgToUse = sourceImages[selectedImageIdxForOcr];
    if (!imgToUse && !supplierRawText.trim()) {
      onToast('Importez d’abord une image de notice fournisseur ou collez le texte source.', 'error');
      return;
    }
    const targets = aiTargetLangs.length > 0 ? aiTargetLangs : [activeLang];
    setAiBusy('translate');
    try {
      const res = await apiFetch<{ translations: Record<string, ManualLangContent> }>('/api/ai/manual-translate', {
        method: 'POST',
        body: JSON.stringify({
          sourceImageDataUrl: imgToUse || undefined,
          sourceText: supplierRawText.trim() || undefined,
          sourceLang,
          targetLanguages: targets,
          schematized,
          productName: productName || title,
        }),
      });
      setTranslations((prev) => {
        const merged = { ...prev };
        for (const [iso, val] of Object.entries(res.translations || {})) {
          merged[iso] = { ...(prev[iso] || {}), ...val };
        }
        return merged;
      });
      onToast(`Document fournisseur extrait & traduit en ${targets.map((t) => t.toUpperCase()).join(', ')}.`, 'success');
    } catch (e: any) {
      onToast(e.message || 'Erreur lors de la traduction IA.', 'error');
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiProEnhance = async (mode: 'generate_pro_blocks' | 'detect_pictograms' | 'simplify') => {
    setAiBusy(mode === 'generate_pro_blocks' ? 'pro_blocks' : mode === 'detect_pictograms' ? 'pictograms' : 'simplify');
    try {
      const currentText =
        mode === 'simplify'
          ? (currentLangContent.sections || []).map((s) => `${s.heading} : ${s.body}`).join('\n\n') || currentLangContent.summary
          : `${productDescription || ''} ${specsNotes || ''}`.trim();

      const res = await apiFetch<{
        ok: boolean;
        simplifiedText?: string;
        pictograms?: string[];
        safetyNotes?: string[];
        boxContents?: string[];
        specsTable?: { label: string; value: string }[];
        troubleshooting?: { symptom: string; cause: string; fix: string }[];
        maintenance?: string;
      }>('/api/ai/manual-enhance', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          productName: productName || title,
          currentText,
          langIso: activeLang,
        }),
      });

      if (mode === 'generate_pro_blocks') {
        updateCurrentLang({
          boxContents: res.boxContents?.length ? res.boxContents : currentLangContent.boxContents,
          specsTable: res.specsTable?.length ? res.specsTable : currentLangContent.specsTable,
          troubleshooting: res.troubleshooting?.length ? res.troubleshooting : currentLangContent.troubleshooting,
          safetyPictograms: res.pictograms?.length ? res.pictograms : currentLangContent.safetyPictograms,
          safetyNotes: res.safetyNotes?.length ? res.safetyNotes : currentLangContent.safetyNotes,
          maintenance: res.maintenance || currentLangContent.maintenance,
        });
        onToast('Blocs PRO (Boîte, Caractéristiques, Sécurité, FAQ Dépannage, Entretien) générés par IA !', 'success');
      } else if (mode === 'detect_pictograms') {
        updateCurrentLang({
          safetyPictograms: res.pictograms?.length ? res.pictograms : currentLangContent.safetyPictograms,
          safetyNotes: res.safetyNotes?.length ? res.safetyNotes : currentLangContent.safetyNotes,
        });
        onToast('Pictogrammes réglementaires & consignes de sécurité détectés par IA !', 'success');
      } else if (mode === 'simplify' && res.simplifiedText) {
        updateCurrentLang({ summary: res.simplifiedText.slice(0, 500) });
        onToast('Résumé et langage simplifiés pour le grand public !', 'success');
      }
    } catch (e: any) {
      onToast(e.message || 'Erreur assistant PRO notice.', 'error');
    } finally {
      setAiBusy(null);
    }
  };

  const handleSave = async (targetStatus: 'en_preparation' | 'finalise') => {
    if (!title.trim()) {
      onToast('Veuillez indiquer un titre de notice.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        productId: selectedProductId ?? existingManual?.productId ?? null,
        importDraftId: importDraftId ?? existingManual?.importDraftId ?? null,
        title: title.trim(),
        status: targetStatus,
        schematized,
        pdfFileNames,
        sourceImages,
        translations,
        expirationDays: Number(expirationDays) || 0,
        expirationDate: expirationDate ? expirationDate : null,
        attachOnOrderStatusIds,
        isActive,
      };

      const saved = existingManual?.id
        ? await apiFetch<ProductManual>(`/api/manuals/${existingManual.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<ProductManual>('/api/manuals', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      setStatus(targetStatus);
      onSaved(saved);
      onToast(
        targetStatus === 'finalise'
          ? 'Notice PRO finalisée et prête pour téléchargement PDF client.'
          : 'Notice enregistrée « En préparation » — vous pourrez la poursuivre plus tard.',
        'success'
      );
      onClose();
    } catch (e: any) {
      onToast(e.message || 'Erreur sauvegarde notice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatusId = (sid: number) => {
    setAttachOnOrderStatusIds((prev) => (prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]));
  };

  const toggleAiLang = (iso: string) => {
    setAiTargetLangs((prev) => (prev.includes(iso) ? prev.filter((c) => c !== iso) : [...prev, iso]));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-lg border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#1E293B] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded bg-blue-600 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold truncate">
                  Studio Mode d’emploi & Notices PDF PRO
                </h2>
                <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-500/30 border border-blue-400/50 rounded">
                  4 Thèmes · Pictogrammes CE/RoHS · Blocs Constructeur · IA
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                Produit : {effectiveProductName} · Statut :{' '}
                <span className={status === 'finalise' ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                  {status === 'finalise' ? 'Finalisé (actif côté client)' : 'Brouillon (En préparation)'}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLivePreview((v) => !v)}
              className={`px-3 py-1.5 text-xs font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer ${
                showLivePreview ? 'bg-emerald-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showLivePreview ? 'Retour à l’éditeur' : 'Aperçu PDF en direct'}</span>
            </button>
            <button type="button" onClick={onClose} className="p-1.5 text-slate-300 hover:text-white rounded cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50">
          {showLivePreview ? (
            /* APERÇU VISUEL PRO EN DIRECT */
            <div className="max-w-3xl mx-auto bg-white border border-slate-300 rounded-lg shadow-md overflow-hidden">
              <div className={`px-6 py-5 ${activeTheme.headerCls}`}>
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider opacity-80">
                  <span>{company?.tradeName || company?.companyName || 'NOTICE OFFICIELLE PRODUIT'}</span>
                  <span>LANGUE : {activeLang.toUpperCase()}</span>
                </div>
                <h3 className="text-xl font-bold mt-1">{currentLangContent.title || title}</h3>
              </div>

              <div className="p-6 space-y-5 text-xs text-slate-700">
                {currentLangContent.summary && (
                  <div className="p-3.5 rounded bg-slate-100 border border-slate-200 text-slate-800">
                    {currentLangContent.summary}
                  </div>
                )}

                {currentLangContent.includeToc && (
                  <div className="p-3.5 rounded border border-slate-200 bg-slate-50 space-y-1">
                    <div className="text-[11px] font-bold uppercase" style={{ color: activeTheme.accentHex }}>
                      Sommaire automatique
                    </div>
                    <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                      {currentLangContent.boxContents?.length ? <li>Contenu de la boîte</li> : null}
                      {currentLangContent.safetyPictograms?.length ? <li>Consignes de sécurité & Pictogrammes</li> : null}
                      {currentLangContent.specsTable?.length ? <li>Caractéristiques techniques</li> : null}
                      {(currentLangContent.sections || []).map((s, i) => (
                        <li key={i}>{i + 1}. {s.heading}</li>
                      ))}
                      {currentLangContent.troubleshooting?.length ? <li>Dépannage & FAQ</li> : null}
                      {currentLangContent.maintenance ? <li>Entretien & Stockage</li> : null}
                    </ul>
                  </div>
                )}

                {currentLangContent.boxContents && currentLangContent.boxContents.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold text-slate-900 border-l-4 pl-2" style={{ borderColor: activeTheme.accentHex }}>
                      Contenu de la boîte
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {currentLangContent.boxContents.map((item, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {((currentLangContent.safetyPictograms?.length || 0) > 0 || (currentLangContent.safetyNotes?.length || 0) > 0) && (
                  <div className="space-y-2 p-3.5 rounded bg-amber-50 border border-amber-200">
                    <h4 className="font-bold text-amber-950 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-amber-700" /> Sécurité & Pictogrammes réglementaires
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {(currentLangContent.safetyPictograms || []).map((code) => (
                        <span key={code} className="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-900 font-bold text-[10px]">
                          {SAFETY_PICTOGRAMS.find((p) => p.code === code)?.label || code}
                        </span>
                      ))}
                    </div>
                    {(currentLangContent.safetyNotes || []).map((note, i) => (
                      <div key={i} className="text-[11px] text-red-800 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{note}</span>
                      </div>
                    ))}
                  </div>
                )}

                {currentLangContent.specsTable && currentLangContent.specsTable.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold text-slate-900 border-l-4 pl-2" style={{ borderColor: activeTheme.accentHex }}>
                      Caractéristiques techniques
                    </h4>
                    <table className="w-full border border-slate-200 text-xs">
                      <tbody>
                        {currentLangContent.specsTable.map((row, i) => (
                          <tr key={i} className="border-b border-slate-200">
                            <td className="bg-slate-50 font-semibold px-3 py-1.5 w-2/5">{row.label}</td>
                            <td className="px-3 py-1.5">{row.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {(currentLangContent.sections || []).map((sec, i) => (
                  <div key={i} className="space-y-2">
                    <h4 className="font-bold text-slate-900 border-l-4 pl-2" style={{ borderColor: activeTheme.accentHex }}>
                      {i + 1}. {sec.heading}
                    </h4>
                    {schematized && sec.schematicSteps && sec.schematicSteps.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {sec.schematicSteps.slice(0, 4).map((st, si) => (
                          <div key={si} className="p-2 rounded border border-slate-200 bg-slate-50">
                            <div className="text-[10px] font-bold" style={{ color: activeTheme.accentHex }}>
                              ÉTAPE {si + 1}
                            </div>
                            <div className="text-[11px] font-medium text-slate-800 mt-0.5">{st}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="whitespace-pre-line leading-relaxed">{sec.body}</p>
                  </div>
                ))}

                {currentLangContent.troubleshooting && currentLangContent.troubleshooting.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-900 border-l-4 pl-2" style={{ borderColor: activeTheme.accentHex }}>
                      Dépannage & FAQ
                    </h4>
                    {currentLangContent.troubleshooting.map((faq, i) => (
                      <div key={i} className="p-2.5 rounded border border-slate-200 bg-slate-50 space-y-0.5">
                        <div className="font-bold text-slate-900">{faq.symptom}</div>
                        <div className="text-[11px] text-slate-500">Cause : {faq.cause}</div>
                        <div className="text-[11px] font-medium text-emerald-700">Solution : {faq.fix}</div>
                      </div>
                    ))}
                  </div>
                )}

                {currentLangContent.maintenance && (
                  <div className="space-y-1">
                    <h4 className="font-bold text-slate-900 border-l-4 pl-2" style={{ borderColor: activeTheme.accentHex }}>
                      Entretien & Stockage
                    </h4>
                    <p>{currentLangContent.maintenance}</p>
                  </div>
                )}

                {(currentLangContent.warrantyContact || currentLangContent.qrCodeUrl) && (
                  <div className="p-3.5 rounded border-2 bg-slate-50 flex flex-wrap items-center justify-between gap-2" style={{ borderColor: activeTheme.accentHex }}>
                    <div>
                      <div className="font-bold text-[11px] uppercase" style={{ color: activeTheme.accentHex }}>
                        Garantie & Support SAV
                      </div>
                      <div className="text-xs font-medium text-slate-800">{currentLangContent.warrantyContact}</div>
                      {currentLangContent.qrCodeUrl && (
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">{currentLangContent.qrCodeUrl}</div>
                      )}
                    </div>
                    <QrCode className="w-8 h-8 text-slate-400" />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Top metadata grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md p-4 space-y-3">
                  {allowProductSelect && products.length > 0 && (
                    <div className="p-3 rounded-md bg-blue-50/70 border border-blue-200 space-y-1.5">
                      <label className="block text-xs font-semibold text-blue-950">
                        Produit associé à ce mode d’emploi
                      </label>
                      <ProductSearchSelect
                        products={products}
                        value={selectedProductId}
                        onChange={(nextId, prod) => {
                          setSelectedProductId(nextId);
                          if (prod) {
                            setTitle(`Mode d’emploi — ${prod.name}`);
                            const slug = slugifyFile(prod.name);
                            setPdfFileNames((prev) => {
                              const next = { ...prev };
                              activeLangs.forEach((l) => {
                                next[l.isoCode] = `${slug}-notice-${l.isoCode}.pdf`;
                              });
                              return next;
                            });
                          }
                        }}
                        freeOptionLabel="Sans produit (création libre)"
                        placeholder="Rechercher par SKU ou nom de produit..."
                      />
                      <p className="text-[11px] text-blue-800">
                        Laissez sur <strong>Sans produit (création libre)</strong> ou recherchez un produit par SKU/nom. Une fois finalisé et activé, il apparaîtra sur la fiche produit (ou dans <strong>Catalogue → Modes d’emploi actifs non associés</strong> si création libre).
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Titre interne du mode d’emploi</label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div className="flex flex-wrap items-end gap-4 pb-1">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={schematized}
                          onChange={(e) => setSchematized(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        Mode schématisé (étapes numérotées)
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        Notice active (en ligne)
                      </label>
                    </div>
                  </div>

                  {/* Thème visuel PDF & Table des matières */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1 mr-1">
                        <Palette className="w-3.5 h-3.5 text-blue-600" /> Thème PDF :
                      </span>
                      {MANUAL_THEMES.map((th) => (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => updateCurrentLang({ themeId: th.id })}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                            (currentLangContent.themeId || 'industrial_pro') === th.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {th.label}
                        </button>
                      ))}
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentLangContent.includeToc !== false}
                        onChange={(e) => updateCurrentLang({ includeToc: e.target.checked })}
                      />
                      <span>Table des matières auto</span>
                    </label>
                  </div>

                  {/* Per-language PDF filenames */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Nom du fichier PDF téléchargé par le client (par langue activée)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {activeLangs.map((lang) => (
                        <div key={lang.isoCode} className="flex items-center border border-slate-200 rounded overflow-hidden bg-slate-50">
                          <span className="px-2 py-1.5 text-[11px] font-bold uppercase bg-slate-200 text-slate-700">
                            {lang.isoCode}
                          </span>
                          <input
                            type="text"
                            value={pdfFileNames[lang.isoCode] || ''}
                            onChange={(e) => setPdfFileNames((prev) => ({ ...prev, [lang.isoCode]: e.target.value }))}
                            placeholder={`notice-${lang.isoCode}.pdf`}
                            className="w-full px-2 py-1.5 text-xs bg-white focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Expiration & Order Statuses */}
                <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Clock className="w-4 h-4 text-blue-600" />
                    Expiration & Statuts déclencheurs
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Expire après (jours)</label>
                      <input
                        type="number"
                        min={0}
                        max={3650}
                        value={expirationDays}
                        onChange={(e) => setExpirationDays(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                      <span className="text-[10px] text-slate-400">0 = sans expiration</span>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Ou date fixe</label>
                      <input
                        type="date"
                        value={expirationDate}
                        onChange={(e) => setExpirationDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Proposer en téléchargement dès le statut :
                    </label>
                    <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                      {orderStatuses.map((st) => (
                        <label key={st.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer py-0.5">
                          <input
                            type="checkbox"
                            checked={attachOnOrderStatusIds.includes(st.id)}
                            onChange={() => toggleStatusId(st.id)}
                            className="rounded border-slate-300 text-blue-600"
                          />
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                          <span className="truncate">{st.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Supplier Notice Images + AI Assistant PRO */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <FileImage className="w-4 h-4 text-blue-600" />
                      Images notice fournisseur (PDF multi-pages & OCR)
                    </div>
                    <label className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs rounded cursor-pointer inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      Importer images
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => handleUploadNoticeImages(e.target.files)}
                      />
                    </label>
                  </div>

                  {sourceImages.length === 0 ? (
                    <div className="p-4 border border-dashed border-slate-300 rounded text-center text-xs text-slate-500">
                      Importez 1 ou plusieurs pages scannées / photos de la notice fournisseur pour conversion PDF ou OCR IA.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {sourceImages.map((img, idx) => (
                          <div
                            key={idx}
                            onClick={() => setSelectedImageIdxForOcr(idx)}
                            className={`relative border rounded overflow-hidden cursor-pointer ${
                              selectedImageIdxForOcr === idx ? 'border-blue-600 ring-2 ring-blue-200' : 'border-slate-200'
                            }`}
                          >
                            <img src={img} alt={`Page ${idx + 1}`} className="w-full h-24 object-cover" />
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[10px] font-semibold bg-slate-900/80 text-white rounded">
                              P.{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSourceImages((prev) => prev.filter((_, i) => i !== idx));
                                setSelectedImageIdxForOcr(0);
                              }}
                              className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded hover:bg-red-700"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-slate-500">{sourceImages.length} page(s) scannée(s)</span>
                        <button
                          type="button"
                          onClick={() =>
                            downloadImagesAsMultiPagePdf(
                              sourceImages,
                              pdfFileNames[activeLang] || `${defaultSlug}-images.pdf`,
                              title
                            )
                          }
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Convertir images → PDF
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Ou coller le texte brut fournisseur à traduire :
                    </label>
                    <textarea
                      rows={2}
                      value={supplierRawText}
                      onChange={(e) => setSupplierRawText(e.target.value)}
                      placeholder="Collez ici les instructions fournisseur (anglais, chinois, allemand...)..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                  </div>
                </div>

                {/* AI Assistant Panel PRO */}
                <div className="bg-white border border-blue-200 rounded-md p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                    <Sparkles className="w-4 h-4 text-blue-600" />
                    Assistant IA PRO : Création, Traduction & Blocs Constructeur
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Langues cibles :</label>
                    <div className="flex flex-wrap gap-1.5">
                      {activeLangs.map((lang) => {
                        const checked = aiTargetLangs.includes(lang.isoCode);
                        return (
                          <button
                            key={lang.isoCode}
                            type="button"
                            onClick={() => toggleAiLang(lang.isoCode)}
                            className={`px-2.5 py-1 text-xs rounded border font-medium transition cursor-pointer ${
                              checked
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {lang.isoCode.toUpperCase()} — {lang.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Notes techniques / consignes (optionnel) :
                    </label>
                    <textarea
                      rows={2}
                      value={specsNotes}
                      onChange={(e) => setSpecsNotes(e.target.value)}
                      placeholder="Ex. Batterie 300 mAh, recharge USB-C 5V, étanche IP68, appairage Bluetooth..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={aiBusy !== null}
                      onClick={handleAiGenerate}
                      className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {aiBusy === 'generate' ? 'Génération IA...' : 'Créer notice A→Z via IA'}
                    </button>
                    <div className="flex gap-1.5">
                      <select
                        value={sourceLang}
                        onChange={(e) => setSourceLang(e.target.value)}
                        className="px-2 py-2 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="auto">Auto</option>
                        <option value="en">EN</option>
                        <option value="zh">CN</option>
                        <option value="de">DE</option>
                        <option value="es">ES</option>
                        <option value="it">IT</option>
                      </select>
                      <button
                        type="button"
                        disabled={aiBusy !== null}
                        onClick={handleAiTranslateSupplierDoc}
                        className="flex-1 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Languages className="w-3.5 h-3.5" />
                        {aiBusy === 'translate' ? 'Traduction IA...' : 'Traduire IA'}
                      </button>
                    </div>
                  </div>

                  {/* 3 Boutons PRO IA */}
                  <div className="pt-2 border-t border-blue-100 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={aiBusy !== null}
                      onClick={() => handleAiProEnhance('generate_pro_blocks')}
                      className="px-2.5 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3" />
                      {aiBusy === 'pro_blocks' ? 'Génération...' : 'Générer blocs PRO (Boîte, Specs, FAQ)'}
                    </button>
                    <button
                      type="button"
                      disabled={aiBusy !== null}
                      onClick={() => handleAiProEnhance('detect_pictograms')}
                      className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <ShieldAlert className="w-3 h-3" />
                      {aiBusy === 'pictograms' ? 'Analyse...' : 'Détecter pictogrammes sécurité'}
                    </button>
                    <button
                      type="button"
                      disabled={aiBusy !== null}
                      onClick={() => handleAiProEnhance('simplify')}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {aiBusy === 'simplify' ? 'Simplification...' : 'Simplifier grand public'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Multilingual PRO Block Editor */}
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {activeLangs.map((lang) => (
                      <button
                        key={lang.isoCode}
                        type="button"
                        onClick={() => setActiveLang(lang.isoCode)}
                        className={`px-3 py-1.5 text-xs font-medium rounded transition cursor-pointer ${
                          activeLang === lang.isoCode
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {lang.isoCode.toUpperCase()} ({lang.name})
                        {translations[lang.isoCode]?.sections?.length ? ' ✓' : ''}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadProductManualPdf({
                        manual: { title, schematized, pdfFileNames, sourceImages, translations },
                        langIso: activeLang,
                        companyName: company?.tradeName || company?.companyName,
                        productName,
                      })
                    }
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Télécharger PDF PRO ({activeLang.toUpperCase()})
                  </button>
                </div>

                <div className="p-4 space-y-5">
                  {/* Titre & Résumé */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Titre du manuel ({activeLang.toUpperCase()})
                      </label>
                      <input
                        type="text"
                        value={currentLangContent.title}
                        onChange={(e) => updateCurrentLang({ title: e.target.value })}
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Résumé introductif ({activeLang.toUpperCase()})
                      </label>
                      <input
                        type="text"
                        value={currentLangContent.summary}
                        onChange={(e) => updateCurrentLang({ summary: e.target.value })}
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded"
                      />
                    </div>
                  </div>

                  {/* Bloc PRO 1 : Contenu de la boîte + Pictogrammes Sécurité */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-3.5 border border-slate-200 rounded-md bg-slate-50/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <PackageCheck className="w-4 h-4 text-emerald-600" /> Contenu de la boîte
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCurrentLang({ boxContents: [...(currentLangContent.boxContents || []), '1 × Accessoire'] })}
                          className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          + Élément
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {(currentLangContent.boxContents || []).map((item, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={item}
                              onChange={(e) => {
                                const next = [...(currentLangContent.boxContents || [])];
                                next[idx] = e.target.value;
                                updateCurrentLang({ boxContents: next });
                              }}
                              className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateCurrentLang({
                                  boxContents: (currentLangContent.boxContents || []).filter((_, i) => i !== idx),
                                })
                              }
                              className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-3.5 border border-amber-200 rounded-md bg-amber-50/50 space-y-2">
                      <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-amber-700" /> Pictogrammes réglementaires & sécurité
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {SAFETY_PICTOGRAMS.map((pic) => {
                          const active = (currentLangContent.safetyPictograms || []).includes(pic.code);
                          return (
                            <button
                              key={pic.code}
                              type="button"
                              onClick={() => togglePictogram(pic.code)}
                              className={`px-2 py-1 text-[10px] font-bold rounded border cursor-pointer ${
                                active
                                  ? 'bg-amber-600 text-white border-amber-700'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-100'
                              }`}
                            >
                              {pic.label}
                            </button>
                          );
                        })}
                      </div>
                      <textarea
                        rows={2}
                        value={(currentLangContent.safetyNotes || []).join('\n')}
                        onChange={(e) =>
                          updateCurrentLang({
                            safetyNotes: e.target.value
                              .split('\n')
                              .map((l) => l.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="Consignes de sécurité (1 par ligne)..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-200 rounded"
                      />
                    </div>
                  </div>

                  {/* Bloc PRO 2 : Tableau caractéristiques techniques */}
                  <div className="p-3.5 border border-slate-200 rounded-md bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Wrench className="w-4 h-4 text-blue-600" /> Tableau Caractéristiques techniques
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateCurrentLang({
                            specsTable: [...(currentLangContent.specsTable || []), { label: 'Paramètre', value: 'Valeur' }],
                          })
                        }
                        className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        + Ligne technique
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {(currentLangContent.specsTable || []).map((row, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={row.label}
                            onChange={(e) => {
                              const next = [...(currentLangContent.specsTable || [])];
                              next[idx] = { ...next[idx], label: e.target.value };
                              updateCurrentLang({ specsTable: next });
                            }}
                            placeholder="Caractéristique"
                            className="col-span-5 px-2 py-1 text-xs bg-white border border-slate-300 rounded font-medium"
                          />
                          <input
                            type="text"
                            value={row.value}
                            onChange={(e) => {
                              const next = [...(currentLangContent.specsTable || [])];
                              next[idx] = { ...next[idx], value: e.target.value };
                              updateCurrentLang({ specsTable: next });
                            }}
                            placeholder="Valeur"
                            className="col-span-6 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateCurrentLang({
                                specsTable: (currentLangContent.specsTable || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="col-span-1 p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer justify-self-end"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bloc PRO 3 : Chapitres & Étapes schématisées réordonnables */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                        Chapitres & Étapes schématisées ({(currentLangContent.sections || []).length})
                      </h4>
                      <button
                        type="button"
                        onClick={addSection}
                        className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Ajouter un chapitre
                      </button>
                    </div>

                    {(currentLangContent.sections || []).map((sec, idx) => (
                      <div key={idx} className="p-3.5 border border-slate-200 rounded bg-slate-50 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 text-xs font-bold bg-blue-600 text-white rounded">{idx + 1}</span>
                          <input
                            type="text"
                            value={sec.heading}
                            onChange={(e) => updateSection(idx, { heading: e.target.value })}
                            placeholder="Titre du chapitre"
                            className="flex-1 px-2.5 py-1 text-sm font-medium bg-white border border-slate-300 rounded"
                          />
                          <button type="button" onClick={() => moveSection(idx, -1)} className="p-1 text-slate-500 hover:bg-white rounded cursor-pointer">
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => moveSection(idx, 1)} className="p-1 text-slate-500 hover:bg-white rounded cursor-pointer">
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSection(idx)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            title="Supprimer ce chapitre"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <textarea
                          rows={3}
                          value={sec.body}
                          onChange={(e) => updateSection(idx, { body: e.target.value })}
                          placeholder="Instructions détaillées de ce chapitre..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />

                        {schematized && (
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Étapes du schéma visuel (séparées par « | », max 4 boîtes par ligne) :
                            </label>
                            <input
                              type="text"
                              value={(sec.schematicSteps || []).join(' | ')}
                              onChange={(e) =>
                                updateSection(idx, {
                                  schematicSteps: e.target.value
                                    .split('|')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              placeholder="Ex. Charger 2h | Allumer 3s | Connecter Bluetooth | Prêt"
                              className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Bloc PRO 4 : Dépannage FAQ */}
                  <div className="p-3.5 border border-slate-200 rounded-md bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4 text-indigo-600" /> Dépannage & FAQ ({(currentLangContent.troubleshooting || []).length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateCurrentLang({
                            troubleshooting: [
                              ...(currentLangContent.troubleshooting || []),
                              { symptom: 'Problème constaté', cause: 'Cause probable', fix: 'Action corrective' },
                            ],
                          })
                        }
                        className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        + Cas de dépannage
                      </button>
                    </div>
                    <div className="space-y-2">
                      {(currentLangContent.troubleshooting || []).map((faq, idx) => (
                        <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-white border border-slate-200 p-2 rounded">
                          <input
                            type="text"
                            value={faq.symptom}
                            onChange={(e) => {
                              const next = [...(currentLangContent.troubleshooting || [])];
                              next[idx] = { ...next[idx], symptom: e.target.value };
                              updateCurrentLang({ troubleshooting: next });
                            }}
                            placeholder="Symptôme"
                            className="md:col-span-3 px-2 py-1 text-xs border border-slate-300 rounded font-medium"
                          />
                          <input
                            type="text"
                            value={faq.cause}
                            onChange={(e) => {
                              const next = [...(currentLangContent.troubleshooting || [])];
                              next[idx] = { ...next[idx], cause: e.target.value };
                              updateCurrentLang({ troubleshooting: next });
                            }}
                            placeholder="Cause probable"
                            className="md:col-span-3 px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                          <input
                            type="text"
                            value={faq.fix}
                            onChange={(e) => {
                              const next = [...(currentLangContent.troubleshooting || [])];
                              next[idx] = { ...next[idx], fix: e.target.value };
                              updateCurrentLang({ troubleshooting: next });
                            }}
                            placeholder="Solution"
                            className="md:col-span-5 px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateCurrentLang({
                                troubleshooting: (currentLangContent.troubleshooting || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="md:col-span-1 p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer justify-self-end"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bloc PRO 5 : Entretien, Garantie & QR Code SAV */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Entretien & Stockage</label>
                      <textarea
                        rows={2}
                        value={currentLangContent.maintenance || ''}
                        onChange={(e) => updateCurrentLang({ maintenance: e.target.value })}
                        placeholder="Consignes de nettoyage et conservation..."
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Garantie & Coordonnées SAV</label>
                      <textarea
                        rows={2}
                        value={currentLangContent.warrantyContact || ''}
                        onChange={(e) => updateCurrentLang({ warrantyContact: e.target.value })}
                        placeholder="Ex: Garantie 2 ans — sav@boutique.fr"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">URL Support / QR Code</label>
                      <input
                        type="text"
                        value={currentLangContent.qrCodeUrl || ''}
                        onChange={(e) => updateCurrentLang({ qrCodeUrl: e.target.value })}
                        placeholder="https://votre-boutique.fr/support"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono"
                      />
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Affiché dans l’encart SAV du PDF généré.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
          >
            Fermer sans enregistrer
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('en_preparation')}
              className="px-4 py-2 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Enregistrement...' : 'Enregistrer « En préparation »'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('finalise')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {saving ? 'Finalisation...' : 'Finaliser pour téléchargement client'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
