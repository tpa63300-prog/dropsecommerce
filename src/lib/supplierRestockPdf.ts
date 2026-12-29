import { jsPDF } from 'jspdf';

export interface RestockPdfItem {
  id?: number;
  productName: string;
  variantLabel?: string;
  imageUrl?: string;
  ourSku?: string;
  supplierSku?: string;
  manufacturerCode?: string;
  ean13?: string;
  quantityOrdered: number;
  quantityReceived: number;
  quantityAppliedToStock: number;
  vatRate: number;
  unitPriceHt: number;
  unitPriceTtc: number;
  lineTotalHt: number;
  lineTotalTtc: number;
  hasIssue?: boolean;
  issueType?: string;
  issueQuantity?: number;
  issueNote?: string;
}

export interface RestockPdfOrder {
  id: number;
  orderNumber: string;
  supplierName: string;
  supplierCode?: string;
  supplierOrderRef?: string;
  status: string;
  statusLabel?: string;
  priceMode: string;
  vatRate: number;
  shippingCostHt: number;
  shippingCostTtc: number;
  shippingVatRate: number;
  otherFeesHt: number;
  otherFeesTtc: number;
  otherFeesLabel?: string;
  itemsTotalHt: number;
  itemsTotalTtc: number;
  taxTotal: number;
  totalHt: number;
  totalTtc: number;
  orderedAt?: string | null;
  preparingAt?: string | null;
  shippedAt?: string | null;
  expectedDeliveryAt?: string | null;
  receivedAt?: string | null;
  carrierName?: string;
  trackingNumber?: string;
  stockApplied: boolean;
  stockAppliedAt?: string | null;
  stockAppliedBy?: string;
  receptionStatus: string;
  receptionValidatedAt?: string | null;
  receptionValidatedBy?: string;
  receptionNotes?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: string;
  items: RestockPdfItem[];
  supplierDetails?: {
    name: string;
    code?: string;
    email?: string;
    phone?: string;
    website?: string;
  } | null;
  companyDetails?: {
    companyName?: string;
    tradeName?: string;
    address?: string;
    postalCode?: string;
    city?: string;
    countryIso?: string;
    siret?: string;
    vatNumber?: string;
    email?: string;
    phone?: string;
    logoUrl?: string;
  } | null;
}

const fmtDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const fmtEur = (val: number) => `${(Number(val) || 0).toFixed(2).replace('.', ',')} €`;

const RECEPTION_LABELS: Record<string, string> = {
  en_attente: 'En attente de réception',
  en_cours: 'Contrôle / scan en cours',
  validee_ok: 'Validée 100 % sans problème',
  problemes_detectes: 'Problèmes / anomalies détectés',
};

async function loadImageAsDataUrl(url?: string): Promise<string | null> {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const maxSide = 96;
        const scale = Math.min(maxSide / (img.width || 1), maxSide / (img.height || 1), 1);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = trimmed;
  });
}

function pdfSafe(txt?: string | null): string {
  if (!txt) return '';
  return String(txt)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\xFF]/g, ' ');
}

export async function downloadSupplierRestockPdf(order: RestockPdfOrder): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 14;

  // Preload thumbnails safely in parallel
  const thumbnails = await Promise.all(
    (order.items || []).map((it) => loadImageAsDataUrl(it.imageUrl))
  );

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(pdfSafe('BON DE COMMANDE FOURNISSEUR'), margin, 11.5);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    pdfSafe(`Ref. interne : ${order.orderNumber}   |   Statut : ${order.statusLabel || order.status}`),
    margin,
    18
  );
  doc.text(
    pdfSafe(`Stock affecte : ${order.stockApplied ? 'OUI' : 'NON'}   |   Reception : ${RECEPTION_LABELS[order.receptionStatus] || order.receptionStatus}`),
    margin,
    23.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfSafe(order.orderNumber), pageW - margin, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(pdfSafe(`Genere le ${fmtDate(new Date().toISOString())}`), pageW - margin, 18, { align: 'right' });
  if (order.supplierOrderRef) {
    doc.text(pdfSafe(`Ref. fourn. : ${order.supplierOrderRef}`), pageW - margin, 23.5, { align: 'right' });
  }

  y = 35;
  doc.setTextColor(15, 23, 42);

  // Company & Supplier boxes
  const boxW = (contentW - 6) / 2;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, boxW, 31, 2, 2, 'FD');
  doc.roundedRect(margin + boxW + 6, y, boxW, 31, 2, 2, 'FD');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('NOTRE SOCIETE (DESTINATAIRE)', margin + 3, y + 5.5);
  doc.text('FOURNISSEUR', margin + boxW + 9, y + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  const comp = order.companyDetails;
  doc.text(pdfSafe(comp?.companyName || comp?.tradeName || 'Notre Entreprise'), margin + 3, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const compLines = [
    comp?.address || '',
    [comp?.postalCode, comp?.city, comp?.countryIso].filter(Boolean).join(' '),
    [comp?.email, comp?.phone].filter(Boolean).join(' - '),
    [comp?.siret ? `SIRET: ${comp.siret}` : '', comp?.vatNumber ? `TVA: ${comp.vatNumber}` : ''].filter(Boolean).join(' | '),
  ].filter(Boolean);
  compLines.slice(0, 4).forEach((ln, i) => doc.text(pdfSafe(ln), margin + 3, y + 15.5 + i * 3.8));

  const sup = order.supplierDetails;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(pdfSafe(order.supplierName), margin + boxW + 9, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const supLines = [
    sup?.code || order.supplierCode ? `Code fournisseur : ${sup?.code || order.supplierCode}` : '',
    sup?.email ? `Email : ${sup.email}` : '',
    sup?.phone ? `Tel : ${sup.phone}` : '',
    sup?.website ? `Site : ${sup.website}` : '',
  ].filter(Boolean);
  supLines.slice(0, 4).forEach((ln, i) => doc.text(pdfSafe(ln), margin + boxW + 9, y + 15.5 + i * 3.8));

  y += 36;

  // Dates & tracking strip
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, y, contentW, 13, 1.5, 1.5, 'F');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  const dateCols = [
    ['Date commande', fmtDate(order.orderedAt || order.createdAt)],
    ['Preparation', fmtDate(order.preparingAt)],
    ['Expedition', fmtDate(order.shippedAt)],
    ['Livraison est.', fmtDate(order.expectedDeliveryAt)],
    ['Reception', fmtDate(order.receivedAt)],
    ['Transport / Suivi', [order.carrierName, order.trackingNumber].filter(Boolean).join(' - ') || '—'],
  ];
  const dcW = contentW / dateCols.length;
  dateCols.forEach(([label, value], i) => {
    const cx = margin + i * dcW + 2;
    doc.setFont('helvetica', 'normal');
    doc.text(pdfSafe(label), cx, y + 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(value).slice(0, 22), cx, y + 9.5);
    doc.setTextColor(51, 65, 85);
  });

  y += 18;

  // Table header
  const drawTableHeader = (topY: number) => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, topY, contentW, 7.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text('Photo', margin + 2, topY + 5);
    doc.text('Produit / Declinaison', margin + 15, topY + 5);
    doc.text('SKUs / EAN / MPN', margin + 78, topY + 5);
    doc.text('Qte', margin + 123, topY + 5, { align: 'right' });
    doc.text('Recu', margin + 134, topY + 5, { align: 'right' });
    doc.text('PU HT', margin + 150, topY + 5, { align: 'right' });
    doc.text('PU TTC', margin + 166, topY + 5, { align: 'right' });
    doc.text('Total HT', pageW - margin - 2, topY + 5, { align: 'right' });
    return topY + 7.5;
  };

  y = drawTableHeader(y);

  // Rows
  for (let i = 0; i < order.items.length; i++) {
    const it = order.items[i];
    const rowH = it.hasIssue ? 21 : 17;
    if (y + rowH > pageH - 42) {
      doc.addPage();
      y = 14;
      y = drawTableHeader(y);
    }

    if (i % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, rowH, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowH, pageW - margin, y + rowH);

    // Thumbnail
    const thumb = thumbnails[i];
    if (thumb) {
      try {
        doc.addImage(thumb, 'JPEG', margin + 1.5, y + 2, 11, 11);
      } catch {
        doc.rect(margin + 1.5, y + 2, 11, 11);
      }
    } else {
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin + 1.5, y + 2, 11, 11);
    }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    const titleLines = doc.splitTextToSize(pdfSafe(it.productName), 60).slice(0, 2);
    doc.text(titleLines, margin + 15, y + 5.2);
    if (it.variantLabel) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(79, 70, 229);
      doc.setFontSize(6.8);
      doc.text(pdfSafe(`Var: ${it.variantLabel}`).slice(0, 38), margin + 15, y + 12.6);
    }

    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    const refs = [
      it.ourSku ? `Notre SKU: ${it.ourSku}` : '',
      it.supplierSku ? `SKU Fourn.: ${it.supplierSku}` : '',
      it.ean13 ? `EAN: ${it.ean13}` : '',
      it.manufacturerCode ? `MPN: ${it.manufacturerCode}` : '',
    ].filter(Boolean);
    refs.slice(0, 4).forEach((r, ri) => doc.text(pdfSafe(r).slice(0, 32), margin + 78, y + 4.3 + ri * 3.1));

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(7.8);
    doc.setFont('helvetica', 'bold');
    doc.text(String(it.quantityOrdered), margin + 123, y + 7, { align: 'right' });
    doc.setTextColor(it.quantityReceived === it.quantityOrdered ? 22 : 180, it.quantityReceived === it.quantityOrdered ? 163 : 83, it.quantityReceived === it.quantityOrdered ? 74 : 9);
    doc.text(String(it.quantityReceived), margin + 134, y + 7, { align: 'right' });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.text(fmtEur(it.unitPriceHt), margin + 150, y + 7, { align: 'right' });
    doc.text(fmtEur(it.unitPriceTtc), margin + 166, y + 7, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(fmtEur(it.lineTotalHt), pageW - margin - 2, y + 7, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafe(`TTC ${fmtEur(it.lineTotalTtc)}`), pageW - margin - 2, y + 11, { align: 'right' });

    if (it.hasIssue) {
      doc.setTextColor(185, 28, 28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.text(
        pdfSafe(`ANOMALIE (${it.issueType || 'autre'}, qte ${it.issueQuantity || 0}) : ${it.issueNote || ''}`).slice(0, 115),
        margin + 15,
        y + 18.2
      );
    }

    y += rowH;
  }

  y += 6;
  if (y > pageH - 48) {
    doc.addPage();
    y = 14;
  }

  // Totals box on right + Notes on left
  const totalsW = 78;
  const totalsX = pageW - margin - totalsW;
  const notesW = contentW - totalsW - 6;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, notesW, 38, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('OBSERVATIONS & RECEPTION', margin + 3, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  const noteLines = doc.splitTextToSize(
    pdfSafe([order.notes ? `Note commande : ${order.notes}` : '', order.receptionNotes ? `Note reception : ${order.receptionNotes}` : '', order.stockApplied ? `Stock affecte le ${fmtDate(order.stockAppliedAt)} par ${order.stockAppliedBy || 'Admin'}.` : 'Stock pas encore affecte au depot interne.'].filter(Boolean).join('\n')),
    notesW - 6
  );
  doc.text(noteLines.slice(0, 8), margin + 3, y + 10.5);

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(totalsX, y, totalsW, 38, 2, 2, 'FD');
  const rows: Array<[string, string, boolean]> = [
    ['Sous-total produits HT', fmtEur(order.itemsTotalHt), false],
    ['Frais de transport HT', fmtEur(order.shippingCostHt), false],
    [order.otherFeesLabel || 'Frais divers HT', fmtEur(order.otherFeesHt), false],
    ['Total TVA', fmtEur(order.taxTotal), false],
    ['TOTAL HT', fmtEur(order.totalHt), true],
    ['TOTAL TTC', fmtEur(order.totalTtc), true],
  ];
  rows.forEach(([lbl, val, bold], idx) => {
    const ry = y + 6.5 + idx * 5.6;
    if (idx === 4) {
      doc.setDrawColor(148, 163, 184);
      doc.line(totalsX + 3, ry - 3.6, totalsX + totalsW - 3, ry - 3.6);
    }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? (idx === 5 ? 9.5 : 8.5) : 7.8);
    doc.setTextColor(idx === 5 ? 29 : 15, idx === 5 ? 78 : 23, idx === 5 ? 216 : 42);
    doc.text(pdfSafe(lbl), totalsX + 3, ry);
    doc.text(val, totalsX + totalsW - 3, ry, { align: 'right' });
  });

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    pdfSafe(`Document interne d'approvisionnement — ${order.orderNumber} — ${order.supplierName}`),
    pageW / 2,
    pageH - 7,
    { align: 'center' }
  );

  doc.save(`Commande_Fournisseur_${order.orderNumber}.pdf`);
}
