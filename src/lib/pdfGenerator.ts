import { jsPDF } from 'jspdf';
import { formatDateFr } from './dateFormat.ts';
import type { ManualLangContent, ProductManual } from '../types/erp.ts';

/**
 * Converts one or more uploaded notice images (data URLs or same-origin URLs)
 * into a genuine multi-page PDF file and triggers browser download.
 */
export async function downloadImagesAsMultiPagePdf(
  images: string[],
  fileName: string,
  title?: string
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  if (images.length === 0) {
    doc.setFontSize(14);
    doc.text(title || 'Document PDF', margin, 24);
    doc.setFontSize(10);
    doc.text('Aucune image de notice ajoutée.', margin, 34);
    doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
    return;
  }

  for (let i = 0; i < images.length; i++) {
    if (i > 0) doc.addPage();
    if (title && i === 0) {
      doc.setFontSize(11);
      doc.setTextColor(60, 60, 60);
      doc.text(title, margin, 10);
    }
    const imgData = images[i];
    try {
      const dims = await loadImageDimensions(imgData);
      const maxW = pageWidth - margin * 2;
      const topOffset = title && i === 0 ? 15 : margin;
      const maxH = pageHeight - topOffset - margin - 8;
      const ratio = Math.min(maxW / dims.w, maxH / dims.h);
      const drawW = dims.w * ratio;
      const drawH = dims.h * ratio;
      const x = (pageWidth - drawW) / 2;
      const format = imgData.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(imgData, format, x, topOffset, drawW, drawH);
    } catch {
      doc.setFontSize(10);
      doc.text(`Image page ${i + 1} non lisible directement.`, margin, 30);
    }
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text(`Page ${i + 1} / ${images.length}`, pageWidth - margin - 20, pageHeight - 6);
  }

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

function loadImageDimensions(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 1100 });
    img.onerror = reject;
    img.src = src;
  });
}

const MANUAL_PDF_THEMES: Record<
  string,
  { headerBg: [number, number, number]; accent: [number, number, number]; tint: [number, number, number] }
> = {
  industrial_pro: { headerBg: [22, 32, 50], accent: [29, 78, 216], tint: [241, 245, 249] },
  minimalist: { headerBg: [17, 24, 39], accent: [71, 85, 105], tint: [248, 250, 252] },
  tech_blue: { headerBg: [15, 23, 42], accent: [2, 132, 199], tint: [240, 249, 255] },
  eco_green: { headerBg: [6, 78, 59], accent: [5, 150, 105], tint: [236, 253, 245] },
};

const PICTOGRAM_PDF_LABELS: Record<string, string> = {
  CE: 'CE Conformité UE',
  RoHS: 'RoHS Sans plomb',
  WEEE: 'DEEE Tri séparé',
  VOLTAGE: 'Tension électrique',
  ATTENTION: 'Avertissement',
  HEAT: 'Surface chaude',
  WATER: 'Craint l’humidité',
  CHILDREN: 'Tenir hors enfants',
  RECYCLAGE: 'Emballage recyclable',
};

/**
 * Generates a structured PRO multi-page user manual PDF with theme styling,
 * optional TOC, box contents, safety pictograms, specs table, schematized steps,
 * troubleshooting FAQ, maintenance, and SAV/QR footer.
 */
export async function downloadProductManualPdf(params: {
  manual: Pick<ProductManual, 'title' | 'schematized' | 'pdfFileNames' | 'sourceImages' | 'translations'>;
  langIso: string;
  companyName?: string;
  productName?: string;
  customFileName?: string;
}): Promise<void> {
  const { manual, langIso, companyName, productName, customFileName } = params;
  const langContent: ManualLangContent | undefined =
    manual.translations?.[langIso] ||
    manual.translations?.fr ||
    Object.values(manual.translations || {})[0];

  const fileName =
    customFileName ||
    manual.pdfFileNames?.[langIso] ||
    manual.pdfFileNames?.fr ||
    `${(manual.title || 'notice-produit').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${langIso}.pdf`;

  const hasAnyStructuredContent = Boolean(
    langContent &&
      (langContent.sections?.length ||
        langContent.boxContents?.length ||
        langContent.specsTable?.length ||
        langContent.troubleshooting?.length)
  );

  // If no text sections exist and only source images exist, convert images directly
  if (!hasAnyStructuredContent && manual.sourceImages?.length > 0) {
    await downloadImagesAsMultiPagePdf(manual.sourceImages, fileName, manual.title);
    return;
  }

  const theme = MANUAL_PDF_THEMES[langContent?.themeId || 'industrial_pro'] || MANUAL_PDF_THEMES.industrial_pro;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 20;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 18) {
      doc.addPage();
      y = 20;
    }
  };

  const drawBlockHeading = (label: string) => {
    ensureSpace(14);
    doc.setFillColor(...theme.accent);
    doc.rect(margin, y - 4, 3, 6, 'F');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(label, margin + 6, y + 0.5);
    y += 8;
  };

  // Header band
  doc.setFillColor(...theme.headerBg);
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8.5);
  doc.text((companyName || 'Notice officielle produit').toUpperCase(), margin, 10.5);
  doc.setFontSize(15);
  const titleLines = doc.splitTextToSize(langContent?.title || manual.title || productName || 'Mode d’emploi', contentWidth - 26);
  doc.text(titleLines.slice(0, 2), margin, 19);
  doc.setFontSize(8);
  doc.text(`Langue : ${langIso.toUpperCase()}`, pageWidth - margin - 24, 10.5);

  y = 40;
  doc.setTextColor(30, 41, 59);

  if (langContent?.summary) {
    doc.setFillColor(...theme.tint);
    const summaryLines = doc.splitTextToSize(langContent.summary, contentWidth - 8);
    const boxH = summaryLines.length * 5 + 8;
    doc.roundedRect(margin, y - 4, contentWidth, boxH, 2, 2, 'F');
    doc.setFontSize(9.5);
    doc.text(summaryLines, margin + 4, y + 2);
    y += boxH + 6;
  }

  // Optional Table of Contents
  const sections = langContent?.sections || [];
  if (langContent?.includeToc && sections.length > 0) {
    const tocItems: string[] = [];
    if (langContent.boxContents?.length) tocItems.push('Contenu de la boîte');
    if (langContent.safetyPictograms?.length || langContent.safetyNotes?.length) tocItems.push('Sécurité & Normes');
    if (langContent.specsTable?.length) tocItems.push('Caractéristiques techniques');
    sections.forEach((s, i) => tocItems.push(`${i + 1}. ${s.heading}`));
    if (langContent.troubleshooting?.length) tocItems.push('Dépannage & FAQ');
    if (langContent.maintenance) tocItems.push('Entretien & Stockage');
    if (langContent.warrantyContact || langContent.qrCodeUrl) tocItems.push('Garantie & Contact SAV');

    ensureSpace(tocItems.length * 4.8 + 14);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    const tocH = tocItems.length * 4.8 + 10;
    doc.roundedRect(margin, y - 2, contentWidth, tocH, 2, 2, 'FD');
    doc.setFontSize(9.5);
    doc.setTextColor(...theme.accent);
    doc.text('SOMMAIRE', margin + 4, y + 3.5);
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    tocItems.forEach((item, i) => {
      doc.text(`• ${item}`, margin + 5, y + 9 + i * 4.8);
    });
    y += tocH + 6;
  }

  // Box contents
  if (langContent?.boxContents && langContent.boxContents.length > 0) {
    drawBlockHeading('Contenu de la boîte');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    langContent.boxContents.forEach((item) => {
      ensureSpace(6);
      doc.text(`[x] ${item}`, margin + 2, y);
      y += 5;
    });
    y += 4;
  }

  // Safety pictograms & notes
  if ((langContent?.safetyPictograms && langContent.safetyPictograms.length > 0) || (langContent?.safetyNotes && langContent.safetyNotes.length > 0)) {
    drawBlockHeading('Consignes de sécurité & Pictogrammes');
    if (langContent.safetyPictograms && langContent.safetyPictograms.length > 0) {
      let px = margin;
      ensureSpace(12);
      langContent.safetyPictograms.forEach((code) => {
        const label = PICTOGRAM_PDF_LABELS[code] || code;
        doc.setFontSize(7.5);
        const bw = doc.getTextWidth(label) + 6;
        if (px + bw > pageWidth - margin) {
          px = margin;
          y += 8;
          ensureSpace(10);
        }
        doc.setDrawColor(217, 119, 6);
        doc.setFillColor(254, 243, 199);
        doc.roundedRect(px, y - 4, bw, 6.5, 1.2, 1.2, 'FD');
        doc.setTextColor(146, 64, 14);
        doc.text(label, px + 3, y + 0.3);
        px += bw + 2.5;
      });
      y += 9;
    }
    if (langContent.safetyNotes && langContent.safetyNotes.length > 0) {
      doc.setFontSize(9);
      doc.setTextColor(127, 29, 29);
      for (const note of langContent.safetyNotes) {
        const lines = doc.splitTextToSize(`! ${note}`, contentWidth - 4);
        ensureSpace(lines.length * 4.8 + 2);
        doc.text(lines, margin + 2, y);
        y += lines.length * 4.8 + 1;
      }
      y += 3;
    }
  }

  // Technical specs table
  if (langContent?.specsTable && langContent.specsTable.length > 0) {
    drawBlockHeading('Caractéristiques techniques');
    const col1W = contentWidth * 0.4;
    for (const row of langContent.specsTable) {
      ensureSpace(8);
      doc.setFillColor(...theme.tint);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y - 4, col1W, 7, 'FD');
      doc.setFillColor(255, 255, 255);
      doc.rect(margin + col1W, y - 4, contentWidth - col1W, 7, 'FD');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(String(row.label || '').slice(0, 36), margin + 2.5, y + 0.5);
      doc.setTextColor(51, 65, 85);
      doc.text(String(row.value || '').slice(0, 56), margin + col1W + 2.5, y + 0.5);
      y += 7;
    }
    y += 6;
  }

  // Numbered chapters + schematic steps
  for (let idx = 0; idx < sections.length; idx++) {
    const sec = sections[idx];
    drawBlockHeading(`${idx + 1}. ${sec.heading}`);

    if (manual.schematized && Array.isArray(sec.schematicSteps) && sec.schematicSteps.length > 0) {
      const stepCount = Math.min(sec.schematicSteps.length, 4);
      const stepW = (contentWidth - (stepCount - 1) * 4) / stepCount;
      ensureSpace(24);
      for (let s = 0; s < stepCount; s++) {
        const sx = margin + s * (stepW + 4);
        doc.setDrawColor(148, 163, 184);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(sx, y, stepW, 18, 2, 2, 'FD');
        doc.setFontSize(7.5);
        doc.setTextColor(...theme.accent);
        doc.text(`ÉTAPE ${s + 1}`, sx + 2.5, y + 4.5);
        doc.setTextColor(30, 41, 59);
        const stepLines = doc.splitTextToSize(sec.schematicSteps[s], stepW - 5).slice(0, 3);
        doc.text(stepLines, sx + 2.5, y + 9);
      }
      y += 23;
    }

    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const bodyLines = doc.splitTextToSize(sec.body || '', contentWidth);
    for (const line of bodyLines) {
      ensureSpace(6);
      doc.text(line, margin, y);
      y += 5;
    }
    y += 5;
  }

  // Troubleshooting FAQ
  if (langContent?.troubleshooting && langContent.troubleshooting.length > 0) {
    drawBlockHeading('Dépannage & Questions fréquentes (FAQ)');
    for (const faq of langContent.troubleshooting) {
      const fixLines = doc.splitTextToSize(`Solution : ${faq.fix}`, contentWidth - 6);
      const boxH = 12 + fixLines.length * 4.5;
      ensureSpace(boxH + 3);
      doc.setDrawColor(226, 232, 240);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, y - 3, contentWidth, boxH, 1.5, 1.5, 'FD');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(`Symptôme : ${faq.symptom}`, margin + 3, y + 2);
      doc.setFontSize(8.2);
      doc.setTextColor(100, 116, 139);
      doc.text(`Cause probable : ${faq.cause}`, margin + 3, y + 6.5);
      doc.setTextColor(6, 95, 70);
      doc.text(fixLines, margin + 3, y + 11);
      y += boxH + 3;
    }
    y += 3;
  }

  // Maintenance
  if (langContent?.maintenance && langContent.maintenance.trim()) {
    drawBlockHeading('Entretien, Nettoyage & Stockage');
    doc.setFontSize(9.2);
    doc.setTextColor(51, 65, 85);
    const mLines = doc.splitTextToSize(langContent.maintenance, contentWidth);
    for (const line of mLines) {
      ensureSpace(6);
      doc.text(line, margin, y);
      y += 5;
    }
    y += 4;
  }

  // Warranty & QR Contact box
  if (langContent?.warrantyContact || langContent?.qrCodeUrl) {
    ensureSpace(22);
    doc.setDrawColor(...theme.accent);
    doc.setFillColor(...theme.tint);
    doc.roundedRect(margin, y, contentWidth, 18, 2, 2, 'FD');
    doc.setFontSize(9);
    doc.setTextColor(...theme.accent);
    doc.text('GARANTIE & SUPPORT CLIENT / SAV', margin + 4, y + 5.5);
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    if (langContent.warrantyContact) {
      doc.text(langContent.warrantyContact.slice(0, 95), margin + 4, y + 11);
    }
    if (langContent.qrCodeUrl) {
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      doc.text(`Support & notice en ligne : ${langContent.qrCodeUrl.slice(0, 88)}`, margin + 4, y + 15.5);
    }
    y += 22;
  }

  // Append uploaded supplier notice pages if any
  if (manual.sourceImages && manual.sourceImages.length > 0) {
    for (let i = 0; i < manual.sourceImages.length; i++) {
      doc.addPage();
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`Annexe visuelle — Page ${i + 1}`, margin, 12);
      try {
        const dims = await loadImageDimensions(manual.sourceImages[i]);
        const maxW = pageWidth - margin * 2;
        const maxH = pageHeight - 30;
        const ratio = Math.min(maxW / dims.w, maxH / dims.h);
        const drawW = dims.w * ratio;
        const drawH = dims.h * ratio;
        const format = manual.sourceImages[i].startsWith('data:image/png') ? 'PNG' : 'JPEG';
        doc.addImage(manual.sourceImages[i], format, (pageWidth - drawW) / 2, 18, drawW, drawH);
      } catch {
        doc.text('Image annexe non disponible.', margin, 26);
      }
    }
  }

  // Page numbering footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${companyName || 'Notice officielle'} · ${langIso.toUpperCase()}`, margin, pageHeight - 7);
    doc.text(`Page ${p} / ${totalPages}`, pageWidth - margin - 18, pageHeight - 7);
  }

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

/**
 * Converts one or more raster images into a genuine multi-page PDF data URL
 * (used by the Company Document Vault & Accounting Document scanner).
 */
export async function imagesToPdfDataUrl(
  images: string[],
  title?: string
): Promise<{ dataUrl: string; pageCount: number; sizeBytes: number }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  for (let i = 0; i < images.length; i++) {
    if (i > 0) doc.addPage();
    if (title && i === 0) {
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text(title.slice(0, 90), margin, 9);
    }
    const imgData = images[i];
    try {
      const dims = await loadImageDimensions(imgData);
      const topOffset = title && i === 0 ? 14 : margin;
      const maxW = pageWidth - margin * 2;
      const maxH = pageHeight - topOffset - margin - 6;
      const ratio = Math.min(maxW / dims.w, maxH / dims.h);
      const drawW = dims.w * ratio;
      const drawH = dims.h * ratio;
      const x = (pageWidth - drawW) / 2;
      const format = imgData.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(imgData, format, x, topOffset, drawW, drawH);
    } catch {
      doc.setFontSize(10);
      doc.text(`Image page ${i + 1} convertie.`, margin, 26);
    }
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Page ${i + 1} / ${images.length}`, pageWidth - margin - 18, pageHeight - 6);
  }

  const dataUrl = doc.output('datauristring');
  const base64Part = dataUrl.split(',')[1] || '';
  const sizeBytes = Math.round((base64Part.length * 3) / 4);
  return { dataUrl, pageCount: Math.max(1, images.length), sizeBytes };
}

/**
 * Generates an official French CA3 VAT summary PDF.
 */
export function downloadVatCa3Pdf(params: {
  companyName: string;
  siret?: string;
  vatNumber?: string;
  periodLabel: string;
  totalSalesHt: number;
  totalPurchasesHt: number;
  vatCollected: number;
  vatDeductible: number;
  vatNetDue: number;
  vatByRate: Array<{ rate: number; baseHt: number; vatCollected: number; vatDeductible: number }>;
}): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const m = 14;
  const fmt = (v: number) => `${v.toFixed(2).replace('.', ',')} €`;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pw, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text('PRÉPARATION DÉCLARATION TVA — FORMULAIRE CA3 (FRANCE)', m, 10);
  doc.setFontSize(15);
  doc.text(`${params.companyName} — Période ${params.periodLabel}`, m, 20);

  let y = 38;
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9.5);
  doc.text(`SIRET : ${params.siret || 'Non renseigné'}   |   N° TVA Intracom. : ${params.vatNumber || 'Non renseigné'}`, m, y);
  doc.text(`Édité le : ${new Date().toLocaleDateString('fr-FR')}`, pw - m - 42, y);
  y += 10;

  // Summary boxes
  const rows: Array<[string, string, string]> = [
    ['01', 'Ventes, prestations de services (CA HT imposable)', fmt(params.totalSalesHt)],
    ['08', 'TVA brute collectée totale', fmt(params.vatCollected)],
    ['20', 'Achats de biens et services HT (indicatif)', fmt(params.totalPurchasesHt)],
    ['20B', 'TVA déductible sur autres biens et services', fmt(params.vatDeductible)],
    [params.vatNetDue >= 0 ? '32' : '25', params.vatNetDue >= 0 ? 'TVA NETTE À PAYER (Ligne 32)' : 'CRÉDIT DE TVA À REPORTER (Ligne 25)', fmt(Math.abs(params.vatNetDue))],
  ];

  doc.setFillColor(241, 245, 249);
  doc.rect(m, y, pw - m * 2, 8, 'F');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Case', m + 2, y + 5.5);
  doc.text('Libellé CA3', m + 18, y + 5.5);
  doc.text('Montant', pw - m - 26, y + 5.5);
  y += 8;

  rows.forEach(([code, label, val], i) => {
    const isLast = i === rows.length - 1;
    if (isLast) {
      doc.setFillColor(219, 234, 254);
      doc.rect(m, y, pw - m * 2, 9, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(m, y + 9, pw - m, y + 9);
    doc.setFontSize(isLast ? 9.5 : 8.5);
    doc.text(code, m + 2, y + 6);
    doc.text(label, m + 18, y + 6);
    doc.text(val, pw - m - 2, y + 6, { align: 'right' });
    y += 9;
  });

  y += 12;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Ventilation détaillée par taux de TVA', m, y);
  y += 6;

  doc.setFillColor(241, 245, 249);
  doc.rect(m, y, pw - m * 2, 8, 'F');
  doc.setFontSize(8.5);
  doc.text('Taux', m + 2, y + 5.5);
  doc.text('Base HT', m + 42, y + 5.5);
  doc.text('TVA Collectée', m + 92, y + 5.5);
  doc.text('TVA Déductible', pw - m - 2, y + 5.5, { align: 'right' });
  y += 8;

  for (const r of params.vatByRate) {
    doc.text(`${r.rate}%`, m + 2, y + 5.5);
    doc.text(fmt(r.baseHt), m + 42, y + 5.5);
    doc.text(fmt(r.vatCollected), m + 92, y + 5.5);
    doc.text(fmt(r.vatDeductible), pw - m - 2, y + 5.5, { align: 'right' });
    doc.line(m, y + 8, pw - m, y + 8);
    y += 8;
  }

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Document préparatoire interne — À vérifier avec votre expert-comptable avant télédéclaration sur impots.gouv.fr.', m, 284);

  const fileName = `tva-ca3-${params.periodLabel.replace(/[^a-z0-9-]+/gi, '_')}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * Generates an official Stock Inventory & Valuation PDF including exact warehouse rayon (depotLocation).
 */
export function downloadInventoryValuationPdf(params: {
  companyName: string;
  siret?: string;
  items: Array<{
    sku: string;
    ean13: string;
    name: string;
    rayon: string;
    stockInternal: number;
    unitCostHt: number;
    unitSaleTtc: number;
  }>;
}): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 10;
  const fmt = (v: number) => `${v.toFixed(2).replace('.', ',')} €`;

  const totalUnits = params.items.reduce((s, i) => s + i.stockInternal, 0);
  const totalCostHt = params.items.reduce((s, i) => s + i.stockInternal * i.unitCostHt, 0);
  const totalSaleTtc = params.items.reduce((s, i) => s + i.stockInternal * i.unitSaleTtc, 0);

  const drawHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pw, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.text(`INVENTAIRE & VALORISATION DE STOCK — ${params.companyName}`, m, 10);
    doc.setFontSize(8);
    doc.text(
      `Date : ${new Date().toLocaleDateString('fr-FR')}   |   SIRET : ${params.siret || '-'}   |   Réfs : ${params.items.length}   |   Unités réelles : ${totalUnits}   |   Valeur achat HT : ${fmt(totalCostHt)}   |   Valeur vente TTC : ${fmt(totalSaleTtc)}`,
      m,
      17
    );
    doc.setFillColor(241, 245, 249);
    doc.rect(m, 26, pw - m * 2, 7, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(7.5);
    doc.text('Rayon / Empl.', m + 2, 30.8);
    doc.text('SKU', m + 36, 30.8);
    doc.text('EAN-13', m + 66, 30.8);
    doc.text('Désignation produit / déclinaison', m + 96, 30.8);
    doc.text('Qté', m + 186, 30.8, { align: 'right' });
    doc.text('PAMP / Achat HT', m + 214, 30.8, { align: 'right' });
    doc.text('Total Achat HT', m + 244, 30.8, { align: 'right' });
    doc.text('Total Vente TTC', pw - m - 2, 30.8, { align: 'right' });
  };

  drawHeader();
  let y = 34;

  params.items.forEach((it) => {
    if (y > ph - 16) {
      doc.addPage();
      drawHeader();
      y = 34;
    }
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text((it.rayon || 'Non classé').slice(0, 18), m + 2, y + 4.5);
    doc.text((it.sku || '').slice(0, 16), m + 36, y + 4.5);
    doc.text((it.ean13 || '-').slice(0, 14), m + 66, y + 4.5);
    doc.text((it.name || '').slice(0, 48), m + 96, y + 4.5);
    doc.text(String(it.stockInternal), m + 186, y + 4.5, { align: 'right' });
    doc.text(fmt(it.unitCostHt), m + 214, y + 4.5, { align: 'right' });
    doc.text(fmt(it.stockInternal * it.unitCostHt), m + 244, y + 4.5, { align: 'right' });
    doc.text(fmt(it.stockInternal * it.unitSaleTtc), pw - m - 2, y + 4.5, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.line(m, y + 6.5, pw - m, y + 6.5);
    y += 6.5;
  });

  if (y > ph - 18) {
    doc.addPage();
    y = 20;
  }
  doc.setFillColor(219, 234, 254);
  doc.rect(m, y + 2, pw - m * 2, 8, 'F');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAUX INVENTAIRE STOCK RÉEL INTERNE', m + 2, y + 7.2);
  doc.text(String(totalUnits), m + 186, y + 7.2, { align: 'right' });
  doc.text(fmt(totalCostHt), m + 244, y + 7.2, { align: 'right' });
  doc.text(fmt(totalSaleTtc), pw - m - 2, y + 7.2, { align: 'right' });

  const fileName = `inventaire-stock-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
  return fileName;
}

export interface OfficialOrderDocumentPdfParams {
  docType: 'invoice' | 'purchase_order' | 'delivery_slip' | 'credit_slip';
  docNumber: string;
  issueDate: string;
  status?: string;
  notes?: string;
  company: {
    companyName: string;
    tradeName?: string;
    address?: string;
    postalCode?: string;
    city?: string;
    country?: string;
    siret?: string;
    vatNumber?: string;
    email?: string;
    phone?: string;
    website?: string;
  };
  order: {
    reference: string;
    createdAt: string;
    subtotalHt: number;
    shippingHt: number;
    taxTotal: number;
    discountTtc: number;
    promoCode?: string;
    totalTtc: number;
    paymentMethodName?: string;
    paymentStatus?: string;
    carrierName?: string;
    trackingNumber?: string;
    shippingAddress?: {
      firstName?: string;
      lastName?: string;
      company?: string;
      address1?: string;
      postalCode?: string;
      city?: string;
      countryIso?: string;
      phone?: string;
    } | null;
    billingAddress?: {
      firstName?: string;
      lastName?: string;
      company?: string;
      address1?: string;
      postalCode?: string;
      city?: string;
      countryIso?: string;
      phone?: string;
    } | null;
    items: Array<{
      sku: string;
      productName: string;
      variantLabel?: string;
      quantity: number;
      unitPriceHt?: number;
      unitPriceTtc: number;
      taxRate?: number;
    }>;
  };
  docTotalHt?: number;
  docTaxTotal?: number;
  docTotalTtc?: number;
}

const DOC_TYPE_META: Record<
  OfficialOrderDocumentPdfParams['docType'],
  { title: string; prefix: string; color: [number, number, number] }
> = {
  invoice: { title: 'FACTURE', prefix: 'facture', color: [29, 78, 216] },
  purchase_order: { title: 'BON DE COMMANDE', prefix: 'bon-de-commande', color: [15, 23, 42] },
  delivery_slip: { title: 'BON DE LIVRAISON', prefix: 'bon-de-livraison', color: [4, 120, 87] },
  credit_slip: { title: 'AVOIR / NOTE DE CRÉDIT', prefix: 'avoir', color: [185, 28, 28] },
};

/**
 * Génère et télécharge un vrai fichier PDF A4 officiel (Facture, Bon de commande,
 * Bon de livraison ou Avoir) pour le client connecté ou l'invité.
 */
export function downloadOfficialOrderDocumentPdf(params: OfficialOrderDocumentPdfParams): string {
  const meta = DOC_TYPE_META[params.docType] || DOC_TYPE_META.invoice;
  const isDeliverySlip = params.docType === 'delivery_slip';
  const isCreditSlip = params.docType === 'credit_slip';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 14;
  const cw = pw - m * 2;
  const fmt = (v: number) => `${(isCreditSlip ? -Math.abs(v) : v).toFixed(2).replace('.', ',')} €`;

  // Bandeau d'en-tête coloré
  doc.setFillColor(...meta.color);
  doc.rect(0, 0, pw, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(meta.title, m, 13);
  doc.setFontSize(9.5);
  doc.text(`N° ${params.docNumber}`, m, 20.5);
  doc.setFontSize(8.5);
  doc.text(
    `Date d’émission : ${formatDateFr(params.issueDate || params.order.createdAt)}   |   Commande : ${params.order.reference}`,
    m,
    26.5
  );

  // Nom commercial à droite
  const shopName = params.company.tradeName || params.company.companyName || 'Boutique';
  doc.setFontSize(12);
  doc.text(shopName.slice(0, 34), pw - m, 13, { align: 'right' });
  doc.setFontSize(8);
  if (params.company.email) doc.text(params.company.email, pw - m, 19.5, { align: 'right' });
  if (params.company.phone) doc.text(params.company.phone, pw - m, 24.5, { align: 'right' });

  let y = 38;

  // Bloc Émetteur + Adresses Client
  const drawAddressLines = (
    title: string,
    lines: string[],
    x: number,
    topY: number,
    width: number
  ) => {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, topY, width, 32, 2, 2, 'FD');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(title.toUpperCase(), x + 3, topY + 5);
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    let ly = topY + 10.5;
    for (const raw of lines.filter(Boolean).slice(0, 5)) {
      doc.text(String(raw).slice(0, 42), x + 3, ly);
      ly += 4.3;
    }
  };

  const colW = (cw - 8) / 3;
  const sellerLines = [
    params.company.companyName || shopName,
    params.company.address || '',
    [params.company.postalCode, params.company.city, params.company.country].filter(Boolean).join(' '),
    params.company.siret ? `SIRET : ${params.company.siret}` : '',
    params.company.vatNumber ? `TVA : ${params.company.vatNumber}` : '',
  ];

  const bill = params.order.billingAddress || params.order.shippingAddress;
  const ship = params.order.shippingAddress || params.order.billingAddress;

  const formatAddr = (a: typeof bill) =>
    a
      ? [
          a.company || '',
          `${a.firstName || ''} ${a.lastName || ''}`.trim(),
          a.address1 || '',
          [a.postalCode, a.city, a.countryIso].filter(Boolean).join(' '),
          a.phone && !a.phone.includes('@') ? `Tél. ${a.phone}` : '',
        ]
      : ['Client'];

  drawAddressLines('Émetteur', sellerLines, m, y, colW);
  drawAddressLines('Adresse de facturation', formatAddr(bill), m + colW + 4, y, colW);
  drawAddressLines('Adresse de livraison', formatAddr(ship), m + (colW + 4) * 2, y, colW);
  y += 38;

  // Bandeau infos paiement / livraison
  doc.setFillColor(241, 245, 249);
  doc.rect(m, y, cw, 11, 'F');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const payLabel = params.order.paymentMethodName || 'Paiement en ligne';
  const payStatus =
    params.order.paymentStatus === 'paye'
      ? 'Payé'
      : params.order.paymentStatus === 'rembourse'
        ? 'Remboursé'
        : params.order.paymentStatus === 'annule'
          ? 'Annulé'
          : 'En attente';
  doc.text(`Paiement : ${payLabel} (${payStatus})`, m + 3, y + 4.5);
  const shipLine = [
    params.order.carrierName ? `Transporteur : ${params.order.carrierName}` : '',
    params.order.trackingNumber ? `Suivi : ${params.order.trackingNumber}` : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  if (shipLine) {
    doc.text(shipLine.slice(0, 72), m + 3, y + 9);
  }
  y += 16;

  // Tableau des articles
  const drawTableHeader = () => {
    doc.setFillColor(...meta.color);
    doc.rect(m, y, cw, 7.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text('Réf. / SKU', m + 2, y + 5);
    doc.text('Désignation', m + 30, y + 5);
    if (isDeliverySlip) {
      doc.text('Qté commandée', pw - m - 38, y + 5, { align: 'right' });
      doc.text('Contrôle', pw - m - 2, y + 5, { align: 'right' });
    } else {
      doc.text('Qté', m + 114, y + 5, { align: 'right' });
      doc.text('PU HT', m + 137, y + 5, { align: 'right' });
      doc.text('TVA', m + 153, y + 5, { align: 'right' });
      doc.text('Total TTC', pw - m - 2, y + 5, { align: 'right' });
    }
    y += 8.5;
  };

  drawTableHeader();

  for (const item of params.order.items) {
    if (y > ph - 48) {
      doc.addPage();
      y = 18;
      drawTableHeader();
    }
    const taxRate = typeof item.taxRate === 'number' ? item.taxRate : 20;
    const unitHt =
      typeof item.unitPriceHt === 'number' && item.unitPriceHt > 0
        ? item.unitPriceHt
        : item.unitPriceTtc / (1 + taxRate / 100);
    const lineTtc = item.unitPriceTtc * item.quantity;
    const label = item.variantLabel ? `${item.productName} (${item.variantLabel})` : item.productName;
    const wrapped = doc.splitTextToSize(label, isDeliverySlip ? 102 : 76);
    const rowH = Math.max(7, wrapped.length * 4.2 + 2.5);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8);
    doc.text((item.sku || '-').slice(0, 14), m + 2, y + 4.5);
    doc.text(wrapped, m + 30, y + 4.5);

    if (isDeliverySlip) {
      doc.text(String(item.quantity), pw - m - 38, y + 4.5, { align: 'right' });
      doc.text('[   ] Reçu', pw - m - 2, y + 4.5, { align: 'right' });
    } else {
      doc.text(String(item.quantity), m + 114, y + 4.5, { align: 'right' });
      doc.text(`${unitHt.toFixed(2).replace('.', ',')} €`, m + 137, y + 4.5, { align: 'right' });
      doc.text(`${taxRate}%`, m + 153, y + 4.5, { align: 'right' });
      doc.text(fmt(lineTtc), pw - m - 2, y + 4.5, { align: 'right' });
    }

    doc.setDrawColor(226, 232, 240);
    doc.line(m, y + rowH, pw - m, y + rowH);
    y += rowH;
  }

  y += 6;
  if (y > ph - 52) {
    doc.addPage();
    y = 20;
  }

  if (isDeliverySlip) {
    const totalQty = params.order.items.reduce((s, i) => s + i.quantity, 0);
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(m, y, cw, 20, 2, 2, 'FD');
    doc.setFontSize(9);
    doc.setTextColor(22, 101, 52);
    doc.text(`Total articles expédiés : ${totalQty} unité(s)`, m + 4, y + 7);
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Merci de vérifier l’état de votre colis à la réception et d’émettre toute réserve auprès du transporteur.', m + 4, y + 14);
    y += 26;
  } else {
    const boxW = 78;
    const boxX = pw - m - boxW;
    const htVal = params.docTotalHt ?? params.order.subtotalHt + params.order.shippingHt;
    const taxVal = params.docTaxTotal ?? params.order.taxTotal;
    const ttcVal = params.docTotalTtc ?? params.order.totalTtc;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(boxX, y, boxW, params.order.discountTtc > 0 ? 34 : 29, 2, 2, 'FD');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    let ty = y + 6;
    doc.text('Total HT :', boxX + 3, ty);
    doc.text(fmt(htVal), boxX + boxW - 3, ty, { align: 'right' });
    ty += 5.5;

    if (!isCreditSlip && params.order.shippingHt > 0) {
      doc.text('Dont frais de port HT :', boxX + 3, ty);
      doc.text(`${params.order.shippingHt.toFixed(2).replace('.', ',')} €`, boxX + boxW - 3, ty, { align: 'right' });
      ty += 5.5;
    }

    if (!isCreditSlip && params.order.discountTtc > 0) {
      doc.text(`Remise${params.order.promoCode ? ` (${params.order.promoCode})` : ''} :`, boxX + 3, ty);
      doc.text(`-${params.order.discountTtc.toFixed(2).replace('.', ',')} €`, boxX + boxW - 3, ty, { align: 'right' });
      ty += 5.5;
    }

    doc.text('TVA :', boxX + 3, ty);
    doc.text(fmt(taxVal), boxX + boxW - 3, ty, { align: 'right' });
    ty += 6.5;

    doc.setFillColor(...meta.color);
    doc.rect(boxX, ty - 4.5, boxW, 8.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9.5);
    doc.text(isCreditSlip ? 'TOTAL AVOIR TTC :' : 'TOTAL TTC :', boxX + 3, ty + 1);
    doc.text(fmt(ttcVal), boxX + boxW - 3, ty + 1, { align: 'right' });

    if (params.notes) {
      doc.setTextColor(71, 85, 105);
      doc.setFontSize(7.8);
      const noteLines = doc.splitTextToSize(`Notes : ${params.notes}`, cw - boxW - 6);
      doc.text(noteLines, m, y + 6);
    }
  }

  // Pied de page légal
  doc.setDrawColor(226, 232, 240);
  doc.line(m, ph - 20, pw - m, ph - 20);
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  const legalFooter1 = [
    params.company.companyName || shopName,
    params.company.siret ? `SIRET ${params.company.siret}` : '',
    params.company.vatNumber ? `TVA ${params.company.vatNumber}` : '',
    params.company.email || '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(legalFooter1.slice(0, 120), m, ph - 15);
  doc.text(
    'Garantie légale de conformité 2 ans (Art. L217-3 Code de la consommation) · Droit de rétractation 14 jours (Art. L221-18).',
    m,
    ph - 10.5
  );

  const safeNum = (params.docNumber || params.order.reference).replace(/[^a-zA-Z0-9_-]+/g, '-');
  const fileName = `${meta.prefix}-${safeNum}.pdf`;
  doc.save(fileName);
  return fileName;
}

export interface ConvertedPdfFileResult {
  dataUrl: string;
  pdfFileName: string;
  originalFileName: string;
  sizeBytes: number;
  convertedFromOriginal: boolean;
}

function readBrowserFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier.'));
    reader.readAsDataURL(file);
  });
}

async function rasterizeImageDataUrlForPdf(dataUrl: string): Promise<string> {
  const dims = await loadImageDimensions(dataUrl);
  const maxDim = 2200;
  const scale = Math.min(1, maxDim / Math.max(dims.w || 1, dims.h || 1));
  const w = Math.max(1, Math.round((dims.w || 800) * scale));
  const h = Math.max(1, Math.round((dims.h || 1100) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Chargement image impossible.'));
    img.src = dataUrl;
  });
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.9);
}

/**
 * Convertit automatiquement n'importe quel fichier téléchargé (image, CSV, texte, HTML,
 * JSON, XML ou autre document) en un véritable fichier PDF A4 (data:application/pdf;base64,...).
 * Si le fichier est déjà un PDF valide, il est conservé tel quel sans altération.
 */
export async function convertFileToPdfDataUrl(
  file: File,
  titleHint?: string
): Promise<ConvertedPdfFileResult> {
  const origName = file.name || 'document';
  const baseName = origName.replace(/\.[^.]+$/, '') || 'document';
  const pdfFileName = `${baseName}.pdf`;
  const lowerName = origName.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  // 1. Déjà au format PDF
  if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const rawDataUrl = await readBrowserFileAsDataUrl(file);
    const normalized = rawDataUrl.startsWith('data:application/pdf')
      ? rawDataUrl
      : rawDataUrl.replace(/^data:[^;]*;base64,/, 'data:application/pdf;base64,');
    const b64 = normalized.split(',')[1] || '';
    return {
      dataUrl: normalized,
      pdfFileName,
      originalFileName: origName,
      sizeBytes: Math.round((b64.length * 3) / 4),
      convertedFromOriginal: false,
    };
  }

  // 2. Fichier Image (PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, TIFF...)
  const isImage =
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg|avif|tiff?|ico)$/i.test(lowerName);
  if (isImage) {
    const rawImgUrl = await readBrowserFileAsDataUrl(file);
    let safeImgUrl = rawImgUrl;
    try {
      safeImgUrl = await rasterizeImageDataUrlForPdf(rawImgUrl);
    } catch {
      safeImgUrl = rawImgUrl;
    }
    const res = await imagesToPdfDataUrl([safeImgUrl], titleHint || baseName);
    return {
      dataUrl: res.dataUrl,
      pdfFileName,
      originalFileName: origName,
      sizeBytes: res.sizeBytes,
      convertedFromOriginal: true,
    };
  }

  // 3. Fichiers texte / tabulaires / HTML / JSON / XML / CSV -> PDF multipages propre
  const isTextLike =
    mime.startsWith('text/') ||
    [
      'application/json',
      'application/xml',
      'application/csv',
      'application/vnd.ms-excel',
    ].includes(mime) ||
    /\.(txt|csv|tsv|json|xml|html?|md|log|ini|yml|yaml|rtf|eml)$/i.test(lowerName);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 14;
  const cw = pw - m * 2;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pw, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.text((titleHint || baseName).slice(0, 80), m, 10.5);
  doc.setFontSize(8);
  doc.text(
    `Fichier d'origine : ${origName}  ·  Converti automatiquement en PDF le ${new Date().toLocaleString('fr-FR')}`,
    m,
    17.5
  );

  let y = 30;
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8.5);

  if (isTextLike) {
    let rawText = '';
    try {
      rawText = await file.text();
    } catch {
      rawText = '';
    }
    if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || mime === 'text/html') {
      rawText = rawText
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    const cleanText = rawText
      .replace(/\r\n/g, '\n')
      .replace(/[^\x20-\x7E\xA0-\xFF\n\t€]/g, ' ')
      .slice(0, 80000);

    const paragraphs = cleanText ? cleanText.split('\n') : ['(Document vide)'];
    for (const para of paragraphs) {
      const wrapped = doc.splitTextToSize(para || ' ', cw);
      for (const line of wrapped) {
        if (y > ph - 16) {
          doc.addPage();
          y = 16;
        }
        doc.text(line, m, y);
        y += 4.5;
      }
    }
  } else {
    doc.setFontSize(10);
    doc.text('Pièce justificative archivée au format PDF', m, y);
    y += 8;
    doc.setFontSize(9);
    doc.text(`Nom du fichier original : ${origName}`, m, y);
    y += 6;
    doc.text(`Type MIME d'origine : ${mime || 'binaire / inconnu'}`, m, y);
    y += 6;
    doc.text(`Taille : ${Math.max(1, Math.round(file.size / 1024))} Ko`, m, y);
    y += 6;
    doc.text(`Date d'archivage : ${new Date().toLocaleString('fr-FR')}`, m, y);
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${origName.slice(0, 50)} · Page ${p} / ${totalPages}`, m, ph - 7);
  }

  const outDataUrl = doc.output('datauristring');
  const b64 = outDataUrl.split(',')[1] || '';
  return {
    dataUrl: outDataUrl,
    pdfFileName,
    originalFileName: origName,
    sizeBytes: Math.round((b64.length * 3) / 4),
    convertedFromOriginal: true,
  };
}

