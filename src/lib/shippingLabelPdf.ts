import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { CompanySettings, ShippingLabelRecord } from '../types/erp.ts';
import { formatDateFr, formatDateTimeFr } from './dateFormat.ts';

/**
 * Table officielle ISO/IEC 15417 Code 128 (valeurs 0..106)
 * Chaque motif encode 3 paires (barre, espace, barre, espace, barre, espace) sauf STOP (106 = 7 éléments).
 */
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function drawCode128Vector(doc: jsPDF, text: string, x: number, y: number, targetW: number, height: number): void {
  const clean = (text || '0000000000').replace(/[^\x20-\x7E]/g, '').slice(0, 32) || '000000';
  // Start B = 104
  const codes: number[] = [104];
  let checksum = 104;
  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // STOP

  const patternStr = codes.map((c) => CODE128_PATTERNS[c] || CODE128_PATTERNS[0]).join('');
  let totalUnits = 0;
  for (let i = 0; i < patternStr.length; i++) totalUnits += Number(patternStr[i]);

  const moduleW = targetW / Math.max(1, totalUnits);
  let cursorX = x;
  doc.setFillColor(15, 23, 42);
  for (let i = 0; i < patternStr.length; i++) {
    const w = Number(patternStr[i]) * moduleW;
    if (i % 2 === 0) {
      doc.rect(cursorX, y, w, height, 'F');
    }
    cursorX += w;
  }
}

function getCarrierTheme(serviceCode: string): {
  badge: string;
  brandTitle: string;
  accentRgb: [number, number, number];
  darkTextOnAccent: boolean;
} {
  if (serviceCode.startsWith('lettre')) {
    return {
      badge: serviceCode === 'lettre_plus_suivie' ? 'SERVICES PLUS' : 'LETTRE SUIVIE',
      brandTitle: 'LA POSTE',
      accentRgb: [250, 204, 21],
      darkTextOnAccent: true,
    };
  }
  if (serviceCode.startsWith('chronopost')) {
    return {
      badge: serviceCode === 'chronopost_relais' ? 'SHOP2SHOP' : serviceCode === 'chronopost_18' ? 'CHRONO 18' : 'CHRONO 13',
      brandTitle: 'CHRONOPOST',
      accentRgb: [29, 78, 216],
      darkTextOnAccent: false,
    };
  }
  if (serviceCode === 'mondial_relay') {
    return {
      badge: 'POINT RELAIS',
      brandTitle: 'MONDIAL RELAY',
      accentRgb: [159, 18, 57],
      darkTextOnAccent: false,
    };
  }
  return {
    badge: serviceCode === 'colissimo_relais' ? 'POINT RETRAIT' : serviceCode === 'colissimo_signature' ? 'AVEC SIGNATURE' : 'COLISSIMO',
    brandTitle: 'LA POSTE COLISSIMO',
    accentRgb: [234, 88, 12],
    darkTextOnAccent: false,
  };
}

function safeAscii(str: string): string {
  return String(str || '').replace(/[^\x20-\xFF]/g, ' ').trim();
}

async function renderSingleLabelAtBox(
  doc: jsPDF,
  label: ShippingLabelRecord,
  company: CompanySettings | null | undefined,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  qrDataUrl: string | null
): Promise<void> {
  const s = boxW / 100; // Echelle relative par rapport à un gabarit natif 100 x 150 mm
  const pad = 3.5 * s;
  const theme = getCarrierTheme(label.serviceCode);

  // Cadre extérieur étiquette
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.rect(boxX, boxY, boxW, boxH);

  // En-tête Transporteur
  const headerH = 14 * s;
  doc.setFillColor(15, 23, 42);
  doc.rect(boxX, boxY, boxW, headerH, 'F');

  doc.setFillColor(...theme.accentRgb);
  doc.rect(boxX, boxY, 34 * s, headerH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5 * s);
  if (theme.darkTextOnAccent) doc.setTextColor(15, 23, 42);
  else doc.setTextColor(255, 255, 255);
  doc.text(theme.badge, boxX + 2.5 * s, boxY + 8.5 * s);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9.5 * s);
  doc.text(theme.brandTitle, boxX + 37 * s, boxY + 6.5 * s);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5 * s);
  doc.setTextColor(203, 213, 225);
  doc.text(safeAscii(label.serviceName).slice(0, 40), boxX + 37 * s, boxY + 11 * s);

  let curY = boxY + headerH + 2 * s;

  // Bandeau alerte Retour SAV si applicable
  if (label.isReturnLabel) {
    doc.setFillColor(220, 38, 38);
    doc.rect(boxX + pad, curY, boxW - pad * 2, 6 * s, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5 * s);
    doc.text('ETIQUETTE RETOUR SAV - NE PAS AFFRANCHIR', boxX + pad + 2 * s, curY + 4.2 * s);
    curY += 7.5 * s;
  }

  // Bloc Expéditeur (haut gauche) + Méta Colis / Date (haut droite)
  const senderW = (boxW - pad * 2) * 0.58;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(boxX + pad, curY, senderW, 21 * s, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6 * s);
  doc.text('EXPEDITEUR :', boxX + pad + 2 * s, curY + 4 * s);

  const senderTitle = safeAscii(company?.tradeName || company?.companyName || 'Entrepot E-Commerce');
  const senderAddr = safeAscii(company?.address || '');
  const senderCity = safeAscii(`${company?.postalCode || ''} ${company?.city || ''}`.trim());
  const senderCountry = 'FRANCE';

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7 * s);
  doc.text(senderTitle.slice(0, 30), boxX + pad + 2 * s, curY + 8 * s);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2 * s);
  if (senderAddr) doc.text(senderAddr.slice(0, 34), boxX + pad + 2 * s, curY + 12 * s);
  doc.text(senderCity.slice(0, 34), boxX + pad + 2 * s, curY + 15.8 * s);
  doc.text(senderCountry, boxX + pad + 2 * s, curY + 19.3 * s);

  // Carte Poids / Commande / Date à droite
  const metaX = boxX + pad + senderW + 2 * s;
  const metaW = boxW - pad * 2 - senderW - 2 * s;
  doc.setFillColor(255, 255, 255);
  doc.rect(metaX, curY, metaW, 21 * s, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2 * s);
  doc.setTextColor(100, 116, 139);
  doc.text('COMMANDE', metaX + 2 * s, curY + 4 * s);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(7.5 * s);
  doc.text(safeAscii(label.orderReference).slice(0, 18), metaX + 2 * s, curY + 8.2 * s);

  doc.setFontSize(6.2 * s);
  doc.setTextColor(100, 116, 139);
  doc.text(`DATE : ${formatDateFr(label.createdAt)}`, metaX + 2 * s, curY + 12.2 * s);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9 * s);
  doc.setTextColor(15, 23, 42);
  doc.text(`${Number(label.weightKg || 0).toFixed(2)} kg`, metaX + 2 * s, curY + 17.5 * s);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8 * s);
  doc.setTextColor(71, 85, 105);
  doc.text(`${Math.round(label.lengthCm)}x${Math.round(label.widthCm)}x${Math.round(label.heightCm)} cm`, metaX + 2 * s, curY + 20.2 * s);

  curY += 23 * s;

  // Bloc DESTINATAIRE (Grand, gras, contrasté façon étiquette transporteur réelle)
  const rec = label.recipientSnapshot || ({} as ShippingLabelRecord['recipientSnapshot']);
  const recH = label.pickupPointId ? 38 * s : 33 * s;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.setFillColor(255, 255, 255);
  doc.rect(boxX + pad, curY, boxW - pad * 2, recH, 'FD');
  doc.setLineWidth(0.35);

  doc.setFillColor(241, 245, 249);
  doc.rect(boxX + pad, curY, boxW - pad * 2, 5.5 * s, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5 * s);
  doc.setTextColor(51, 65, 85);
  doc.text('DESTINATAIRE / LIVRAISON', boxX + pad + 2 * s, curY + 3.9 * s);
  doc.text(safeAscii(rec.countryIso || 'FR').toUpperCase(), boxX + boxW - pad - 9 * s, curY + 3.9 * s);

  const fullName = safeAscii(`${rec.firstName || ''} ${rec.lastName || ''}`.trim() || rec.company || 'Client');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10 * s);
  doc.text(fullName.slice(0, 32), boxX + pad + 2.5 * s, curY + 10.5 * s);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8 * s);
  let lineOffset = 15 * s;
  if (rec.company && rec.company !== fullName) {
    doc.text(safeAscii(rec.company).slice(0, 38), boxX + pad + 2.5 * s, curY + lineOffset);
    lineOffset += 4 * s;
  }
  const addrLines = doc.splitTextToSize(
    safeAscii([rec.address1, rec.address2].filter(Boolean).join(' - ')),
    boxW - pad * 2 - 5 * s
  ) as string[];
  for (const al of addrLines.slice(0, 2)) {
    doc.text(al, boxX + pad + 2.5 * s, curY + lineOffset);
    lineOffset += 4 * s;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5 * s);
  doc.text(safeAscii(`${rec.postalCode || ''} ${rec.city || ''}`.toUpperCase()).slice(0, 30), boxX + pad + 2.5 * s, curY + lineOffset + 1 * s);

  if (rec.phone) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5 * s);
    doc.setTextColor(71, 85, 105);
    doc.text(`Tel : ${safeAscii(rec.phone)}`, boxX + pad + 2.5 * s, curY + recH - 2 * s);
  }

  if (label.pickupPointId) {
    doc.setFillColor(254, 243, 199);
    doc.rect(boxX + pad + 1.5 * s, curY + recH - 8.5 * s, boxW - pad * 2 - 3 * s, 6.5 * s, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5 * s);
    doc.setTextColor(146, 64, 14);
    doc.text(
      `RELAIS #${safeAscii(label.pickupPointId)} : ${safeAscii(label.pickupPointName || 'Point Retrait')}`.slice(0, 48),
      boxX + pad + 2.5 * s,
      curY + recH - 4.2 * s
    );
  }

  curY += recH + 2.5 * s;

  // Bloc Options / Douane CN23 si présent
  const extraBits: string[] = [];
  if (label.signatureRequired) extraBits.push('AVEC SIGNATURE');
  if (label.insuranceEur > 0) extraBits.push(`ASSURANCE ${Number(label.insuranceEur).toFixed(0)} EUR`);
  if (label.parcelsCount > 1) extraBits.push(`LOT ${label.parcelsCount} COLIS`);
  if (label.customsData?.enabled) {
    extraBits.push(`CN23: ${Number(label.customsData.declaredValueEur || 0).toFixed(2)} EUR`);
  }

  if (extraBits.length > 0) {
    doc.setFillColor(241, 245, 249);
    doc.rect(boxX + pad, curY, boxW - pad * 2, 6 * s, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2 * s);
    doc.setTextColor(30, 41, 59);
    doc.text(extraBits.join('  |  ').slice(0, 56), boxX + pad + 2 * s, curY + 4.1 * s);
    curY += 7.5 * s;
  }

  // Zone Code-barres Code128 + QR Code Tracking
  const barcodeZoneH = 34 * s;
  doc.setDrawColor(148, 163, 184);
  doc.setFillColor(255, 255, 255);
  doc.rect(boxX + pad, curY, boxW - pad * 2, barcodeZoneH, 'FD');

  const qrSize = qrDataUrl ? 22 * s : 0;
  const barW = boxW - pad * 2 - qrSize - (qrDataUrl ? 7 * s : 6 * s);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6 * s);
  doc.setTextColor(100, 116, 139);
  doc.text('N° DE SUIVI TRANSPORTEUR (CODE 128)', boxX + pad + 3 * s, curY + 4.5 * s);

  drawCode128Vector(
    doc,
    label.trackingNumber || label.labelNumber,
    boxX + pad + 3 * s,
    curY + 6.5 * s,
    barW,
    18 * s
  );

  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5 * s);
  doc.setTextColor(15, 23, 42);
  doc.text(safeAscii(label.trackingNumber || label.labelNumber), boxX + pad + 3 * s, curY + 29.5 * s);

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', boxX + boxW - pad - qrSize - 2 * s, curY + 4 * s, qrSize, qrSize);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5 * s);
    doc.setTextColor(100, 116, 139);
    doc.text('SUIVI LIVE', boxX + boxW - pad - qrSize - 0.5 * s, curY + 29.5 * s);
  }

  curY += barcodeZoneH + 2 * s;

  // Bandeau Picking / Contenu entrepôt en pied d'étiquette
  const footerTop = Math.min(curY, boxY + boxH - 17 * s);
  const footerH = boxY + boxH - footerTop - 2 * s;
  if (footerH >= 10 * s) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(boxX + pad, footerTop, boxW - pad * 2, footerH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8 * s);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `COLISAGE : ${safeAscii(label.packageName).slice(0, 38)} | REF ${safeAscii(label.labelNumber)}`,
      boxX + pad + 2 * s,
      footerTop + 3.8 * s
    );

    const items = label.itemsSummary || [];
    if (items.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5 * s);
      const summary = items
        .slice(0, 3)
        .map((it) => `${it.quantity}x ${safeAscii(it.sku || it.name).slice(0, 20)}`)
        .join(' · ');
      doc.text(
        `${summary}${items.length > 3 ? ` (+${items.length - 3})` : ''}`,
        boxX + pad + 2 * s,
        footerTop + 8 * s
      );
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.2 * s);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Edite le ${formatDateTimeFr(label.createdAt)} · Mode ${label.provider === 'native_sandbox' ? 'Simulation' : label.provider.toUpperCase()}`,
      boxX + pad + 2 * s,
      boxY + boxH - 3.5 * s
    );
  }
}

export async function downloadShippingLabelsPdf(
  labels: ShippingLabelRecord[],
  company: CompanySettings | null | undefined,
  format: '10x15' | 'a4_4up' = '10x15',
  fileName?: string
): Promise<void> {
  if (!labels || labels.length === 0) return;

  const qrCache = new Map<number, string | null>();
  for (const lbl of labels) {
    try {
      const url = lbl.trackingUrl || `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(lbl.trackingNumber)}`;
      const dataUrl = await QRCode.toDataURL(url, { width: 160, margin: 1 });
      qrCache.set(lbl.id, dataUrl);
    } catch {
      qrCache.set(lbl.id, null);
    }
  }

  if (format === '10x15') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [100, 150] });
    for (let i = 0; i < labels.length; i++) {
      if (i > 0) doc.addPage([100, 150], 'portrait');
      await renderSingleLabelAtBox(doc, labels[i], company, 2, 2, 96, 146, qrCache.get(labels[i].id) || null);
    }
    const outName =
      fileName ||
      (labels.length === 1
        ? `etiquette-${labels[0].orderReference}-${labels[0].trackingNumber}.pdf`
        : `lot-etiquettes-10x15-${labels.length}colis.pdf`);
    doc.save(outName);
    return;
  }

  // Format A4 4-en-1 (2 colonnes x 2 lignes par page A4 210x297 mm)
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const slots = [
    { x: 6, y: 6, w: 96, h: 140 },
    { x: 108, y: 6, w: 96, h: 140 },
    { x: 6, y: 151, w: 96, h: 140 },
    { x: 108, y: 151, w: 96, h: 140 },
  ];

  for (let i = 0; i < labels.length; i++) {
    const slotIdx = i % 4;
    if (i > 0 && slotIdx === 0) doc.addPage('a4', 'portrait');
    const sl = slots[slotIdx];
    await renderSingleLabelAtBox(doc, labels[i], company, sl.x, sl.y, sl.w, sl.h, qrCache.get(labels[i].id) || null);
  }

  const outName = fileName || `planche-a4-etiquettes-${labels.length}colis.pdf`;
  doc.save(outName);
}

export function downloadShippingManifestPdf(
  labels: ShippingLabelRecord[],
  company: CompanySettings | null | undefined,
  manifestRef: string
): void {
  if (!labels || labels.length === 0) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`BORDEREAU DE REMISE TRANSPORTEUR - ${manifestRef}`, margin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Expediteur : ${safeAscii(company?.tradeName || company?.companyName || 'Boutique')} · Date d'edition : ${formatDateTimeFr(new Date())}`,
    margin,
    18
  );

  // Totaux rapides
  const totalWeightKg = labels.reduce((s, l) => s + Number(l.weightKg || 0), 0);
  const totalParcels = labels.reduce((s, l) => s + Number(l.parcelsCount || 1), 0);

  let y = 32;
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, pageW - margin * 2, 12, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Nombre d'envois : ${labels.length}  (${totalParcels} colis)`, margin + 4, y + 7.5);
  doc.text(`Poids total remis : ${totalWeightKg.toFixed(2)} kg`, pageW - margin - 55, y + 7.5);

  y += 17;

  const drawHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, pageW - margin * 2, 7.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('N° Etiquette', margin + 2, y + 5);
    doc.text('Commande', margin + 32, y + 5);
    doc.text('Transporteur', margin + 58, y + 5);
    doc.text('N° Suivi', margin + 92, y + 5);
    doc.text('Destinataire', margin + 132, y + 5);
    doc.text('Poids', pageW - margin - 14, y + 5);
    y += 7.5;
  };

  drawHeader();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  for (let idx = 0; idx < labels.length; idx++) {
    const lbl = labels[idx];
    if (y > pageH - 42) {
      doc.addPage('a4', 'portrait');
      y = 14;
      drawHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, pageW - margin * 2, 6.8, 'F');
    }
    doc.setTextColor(15, 23, 42);
    doc.text(safeAscii(lbl.labelNumber).slice(0, 18), margin + 2, y + 4.7);
    doc.text(safeAscii(lbl.orderReference).slice(0, 15), margin + 32, y + 4.7);
    doc.text(safeAscii(lbl.carrierName).slice(0, 20), margin + 58, y + 4.7);
    doc.setFont('courier', 'bold');
    doc.text(safeAscii(lbl.trackingNumber).slice(0, 20), margin + 92, y + 4.7);
    doc.setFont('helvetica', 'normal');
    const dest = `${lbl.recipientSnapshot?.lastName || ''} ${lbl.recipientSnapshot?.postalCode || ''}`.trim();
    doc.text(safeAscii(dest).slice(0, 24), margin + 132, y + 4.7);
    doc.text(`${Number(lbl.weightKg || 0).toFixed(2)} kg`, pageW - margin - 15, y + 4.7);
    y += 6.8;
  }

  // Encart signature prise en charge chauffeur / guichet La Poste
  const sigY = Math.max(y + 10, pageH - 36);
  doc.setDrawColor(100, 116, 139);
  doc.rect(margin, sigY, (pageW - margin * 2) * 0.48, 22);
  doc.rect(margin + (pageW - margin * 2) * 0.52, sigY, (pageW - margin * 2) * 0.48, 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('VISA PREPARATEUR / ENTREPOT', margin + 3, sigY + 5);
  doc.text('VISA CHAUFFEUR / GUICHET LA POSTE', margin + (pageW - margin * 2) * 0.52 + 3, sigY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Date de remise : ${formatDateFr(new Date())}`, margin + 3, sigY + 11);
  doc.text('Cachet / Signature :', margin + (pageW - margin * 2) * 0.52 + 3, sigY + 11);

  doc.save(`bordereau-remise-${manifestRef}.pdf`);
}
