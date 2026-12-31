import React, { useState } from 'react';
import {
  FileText,
  Plus,
  Printer,
  Edit3,
  Trash2,
  X,
  Search,
  CheckCircle2,
  Ban,
  MessageSquareText,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import { SortableTh, useTableSort } from './SortableTableHeader.tsx';
import { DEFAULT_PDF_BLOCKS, resolvePdfTheme, type PdfBlockConfig } from '../lib/pdfThemes.ts';
import type { BootstrapData, ErpDocument, Order } from '../types/erp.ts';
import { DOCUMENT_TYPE_LABELS, formatEur } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { SafeRichHtmlDisplay } from './RichHtmlEditor.tsx';

export function PrintableDocumentModal({
  doc,
  data,
  onClose,
}: {
  doc: ErpDocument | null;
  data: BootstrapData;
  onClose: () => void;
}) {
  if (!doc) return null;

  const order: Order | undefined = data.orders.find((o) => o.id === doc.orderId);
  const customer = data.customers.find((c) => c.id === (doc.customerId || order?.customerId));
  const template = data.pdfTemplates.find((t) => t.type === doc.type) || data.pdfTemplates[0];
  const company = data.company;
  const theme = resolvePdfTheme(template?.themeId, {
    ...(template?.styleConfig || {}),
    accentColor: template?.styleConfig?.accentColor || template?.accentColor,
  });
  const blocks: PdfBlockConfig[] = (
    Array.isArray(template?.blocksConfig) && template.blocksConfig.length > 0
      ? template.blocksConfig
      : DEFAULT_PDF_BLOCKS
  )
    .filter((b: PdfBlockConfig) => b.visible !== false)
    .sort((a: PdfBlockConfig, b: PdfBlockConfig) => (a.order ?? 0) - (b.order ?? 0));

  const discountTtc = Number(order?.discountTtc || 0);
  const grossTtc = Number((doc.totalTtc + discountTtc).toFixed(2));

  const renderBlock = (blk: PdfBlockConfig) => {
    const customStyle: React.CSSProperties = {
      ...(blk.textColor ? { color: blk.textColor } : {}),
      ...(blk.fontSizePx ? { fontSize: `${blk.fontSizePx}px` } : {}),
    };

    switch (blk.key) {
      case 'header':
        return (
          <div
            key="header"
            className={`rounded-md p-5 ${
              theme.headerLayout === 'centered'
                ? 'text-center space-y-2 border-b-2'
                : theme.headerLayout === 'sidebar_band'
                ? 'flex items-start justify-between border-l-8 pl-5'
                : 'flex items-start justify-between border-b-2'
            }`}
            style={{
              backgroundColor: theme.headerBg,
              color: theme.headerText,
              borderColor: theme.accentColor,
            }}
          >
            <div className="space-y-1">
              {template?.showLogo && company?.logoUrl && (
                <img
                  src={company.logoUrl}
                  alt={company.companyName}
                  className={`h-11 max-w-[190px] object-contain mb-2 ${
                    theme.headerLayout === 'centered' ? 'mx-auto' : ''
                  }`}
                />
              )}
              <h2 className="font-bold" style={{ fontSize: `${theme.titleSizePx}px` }}>
                {company?.companyName}
              </h2>
              <p className="text-xs opacity-85">{company?.address}</p>
              <p className="text-xs opacity-85">
                {company?.postalCode} {company?.city} ({company?.countryIso})
              </p>
              <p className="text-[11px] opacity-75">
                SIRET : {company?.siret || '—'} · TVA : {company?.vatNumber || '—'}
              </p>
              <p className="text-[11px] opacity-75">
                {company?.email} · {company?.phone}
              </p>
            </div>
            <div className={theme.headerLayout === 'centered' ? 'pt-2' : 'text-right space-y-1'}>
              <div
                className="inline-block px-3 py-1 rounded text-xs font-bold uppercase tracking-wider text-white"
                style={{ backgroundColor: theme.accentColor }}
              >
                {DOCUMENT_TYPE_LABELS[doc.type] || doc.type}
              </div>
              <p className="text-base font-mono font-bold mt-1">{doc.number}</p>
              <p className="text-xs opacity-80">Date : {formatDateFr(doc.issueDate)}</p>
              {order && (
                <p className="text-xs opacity-90">
                  Commande : <span className="font-mono font-semibold">{order.reference}</span>
                </p>
              )}
              <p className="text-xs opacity-75 capitalize">Statut : {doc.status}</p>
            </div>
          </div>
        );

      case 'header_note':
        if (!template?.headerText) return null;
        return (
          <p
            key="header_note"
            className="text-xs rounded p-3 border"
            style={{
              backgroundColor: theme.secondaryColor,
              borderColor: theme.borderColor,
              ...customStyle,
            }}
          >
            {template.headerText}
          </p>
        );

      case 'addresses': {
        const billAddr = order?.billingAddress
          ? {
              firstName: order.billingAddress.firstName,
              lastName: order.billingAddress.lastName,
              company: order.billingAddress.company || customer?.company || '',
              address: order.billingAddress.address1,
              postalCode: order.billingAddress.postalCode,
              city: order.billingAddress.city,
              countryIso: order.billingAddress.countryIso,
              phone: order.billingAddress.phone || customer?.phone || '',
            }
          : customer?.hasSeparateBillingAddress && customer.billingAddress?.address
          ? customer.billingAddress
          : customer
          ? {
              firstName: customer.firstName,
              lastName: customer.lastName,
              company: customer.company,
              address: customer.address,
              postalCode: customer.postalCode,
              city: customer.city,
              countryIso: customer.countryIso,
              phone: customer.phone,
            }
          : null;

        const shipAddr = order?.shippingAddress
          ? {
              firstName: order.shippingAddress.firstName,
              lastName: order.shippingAddress.lastName,
              company: order.shippingAddress.company || '',
              address: order.shippingAddress.address1,
              postalCode: order.shippingAddress.postalCode,
              city: order.shippingAddress.city,
              countryIso: order.shippingAddress.countryIso,
              phone: order.shippingAddress.phone || '',
            }
          : customer
          ? {
              firstName: customer.firstName,
              lastName: customer.lastName,
              company: customer.company,
              address: customer.address,
              postalCode: customer.postalCode,
              city: customer.city,
              countryIso: customer.countryIso,
              phone: customer.phone,
            }
          : null;

        const isSameAddr =
          billAddr &&
          shipAddr &&
          billAddr.address === shipAddr.address &&
          billAddr.postalCode === shipAddr.postalCode &&
          billAddr.city === shipAddr.city &&
          billAddr.firstName === shipAddr.firstName &&
          billAddr.lastName === shipAddr.lastName;

        return (
          <div key="addresses" className="grid grid-cols-2 gap-5" style={customStyle}>
            <div className="p-3.5 rounded border" style={{ borderColor: theme.borderColor }}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: theme.accentColor }}>
                  Adresse de facturation
                </p>
                {isSameAddr && (
                  <span className="text-[10px] opacity-65">(Identique à la livraison)</span>
                )}
              </div>
              {billAddr ? (
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold">
                    {billAddr.firstName} {billAddr.lastName}
                  </p>
                  {billAddr.company && <p>{billAddr.company}</p>}
                  <p>{billAddr.address}</p>
                  <p>
                    {billAddr.postalCode} {billAddr.city} ({billAddr.countryIso})
                  </p>
                  {billAddr.phone && <p className="opacity-70">Tél : {billAddr.phone}</p>}
                  {customer?.email && <p className="opacity-70">{customer.email}</p>}
                </div>
              ) : (
                <p className="text-xs opacity-60">Client non renseigné</p>
              )}
            </div>
            <div className="p-3.5 rounded border" style={{ borderColor: theme.borderColor }}>
              <p className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: theme.accentColor }}>
                Adresse de livraison & Transporteur
              </p>
              {shipAddr ? (
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold">
                    {shipAddr.firstName} {shipAddr.lastName}
                  </p>
                  {shipAddr.company && <p>{shipAddr.company}</p>}
                  <p>{shipAddr.address}</p>
                  <p>
                    {shipAddr.postalCode} {shipAddr.city} ({shipAddr.countryIso})
                  </p>
                  {shipAddr.phone && <p className="opacity-70">Tél : {shipAddr.phone}</p>}
                  {order && (
                    <p className="opacity-75 mt-1">
                      Transporteur : {order.carrier?.name || 'Standard'}
                      {order.trackingNumber ? ` · Suivi : ${order.trackingNumber}` : ''}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs opacity-60">Document manuel sans expédition associée</p>
              )}
            </div>
          </div>
        );
      }

      case 'promo_summary':
        if (discountTtc <= 0 && !order?.promoCode) return null;
        return (
          <div
            key="promo_summary"
            className="p-3 rounded border flex items-center justify-between text-xs"
            style={{
              backgroundColor: '#FEF2F2',
              borderColor: '#FECACA',
              color: '#991B1B',
              ...customStyle,
            }}
          >
            <div>
              <span className="font-bold uppercase">Réduction commerciale appliquée</span>
              {order?.promoCode && (
                <span className="ml-2 px-2 py-0.5 bg-red-700 text-white rounded font-mono text-[11px]">
                  CODE : {order.promoCode}
                </span>
              )}
            </div>
            <div className="font-mono font-semibold">
              Avant remise : <span className="line-through opacity-75">{formatEur(grossTtc)}</span> · Remise :{' '}
              <strong>-{formatEur(discountTtc)}</strong>
            </div>
          </div>
        );

      case 'items_table': {
        const sc = (template?.styleConfig || {}) as Record<string, any>;
        const showPhoto = Boolean(sc.showProductPhoto);
        const photoPos = (sc.productPhotoPosition || 'before_name') as
          | 'before_sku'
          | 'after_sku'
          | 'before_name'
          | 'after_name'
          | 'right_end';
        const photoSize = Math.max(24, Math.min(80, Number(sc.productPhotoSizePx || 40)));
        const showHtTtc = sc.showUnitAndLineHtTtc !== false;
        const highlightInternal = Boolean(sc.highlightInternalStock);
        const showDepot = Boolean(sc.showDepotLocation);
        const showCond = sc.showProductCondition !== false;
        const showWarr = sc.showProductWarranty !== false;

        const renderThumb = (imgUrl?: string, alt?: string) =>
          imgUrl ? (
            <img
              src={imgUrl}
              alt={alt || ''}
              style={{ width: `${photoSize}px`, height: `${photoSize}px` }}
              className="rounded object-cover border border-slate-200 shrink-0"
            />
          ) : null;

        return (
          <table
            key="items_table"
            className="w-full text-xs border"
            style={{ borderColor: theme.borderColor, ...customStyle }}
          >
            <thead
              style={{
                backgroundColor: theme.tableHeaderBg,
                color: theme.tableHeaderText,
                borderBottom: `1px solid ${theme.borderColor}`,
              }}
            >
              <tr>
                <th className="text-left px-3 py-2 font-semibold">Référence</th>
                <th className="text-left px-3 py-2 font-semibold">Désignation</th>
                <th className="text-right px-3 py-2 font-semibold">Qté</th>
                {doc.type !== 'delivery_slip' && (
                  <>
                    <th className="text-right px-3 py-2 font-semibold">
                      {showHtTtc ? 'PU HT / TTC' : 'PU HT'}
                    </th>
                    <th className="text-right px-3 py-2 font-semibold">
                      {showHtTtc ? 'Total HT / TTC' : 'Total TTC'}
                    </th>
                  </>
                )}
                {showPhoto && photoPos === 'right_end' && (
                  <th className="text-right px-2 py-2 font-semibold">Aperçu</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: theme.borderColor }}>
              {order && order.items.length > 0 ? (
                order.items.map((item) => {
                  const prod = (data.products || []).find((p) => p.id === item.productId);
                  const coverUrl =
                    prod?.images?.find((im) => im.isCover)?.url || prod?.images?.[0]?.url || '';
                  const isInternal = item.stockSource === 'internal';
                  const cond = prod?.conditionId
                    ? (data.productConditions || []).find((c) => c.id === prod.conditionId)
                    : (data.productConditions || []).find((c) => c.isDefault);
                  const warr = prod?.warrantyId
                    ? (data.productWarranties || []).find((w) => w.id === prod.warrantyId)
                    : (data.productWarranties || []).find((w) => w.isDefault);
                  const lineHt = Number((item.unitPriceHt * item.quantity).toFixed(2));
                  const lineTtc = Number((item.unitPriceTtc * item.quantity).toFixed(2));

                  return (
                    <tr
                      key={item.id}
                      style={
                        highlightInternal && isInternal
                          ? { backgroundColor: '#FEF9C3' }
                          : undefined
                      }
                    >
                      <td className="px-3 py-2 font-mono opacity-85 align-top">
                        <div className="flex items-center gap-2">
                          {showPhoto && photoPos === 'before_sku' && renderThumb(coverUrl, item.productName)}
                          <span>{item.sku}</span>
                          {showPhoto && photoPos === 'after_sku' && renderThumb(coverUrl, item.productName)}
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <div className="flex items-start gap-2.5">
                          {showPhoto && photoPos === 'before_name' && renderThumb(coverUrl, item.productName)}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-medium">
                              {item.productName}
                              {item.variantLabel ? ` (${item.variantLabel})` : ''}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] opacity-80">
                              {showCond && cond && cond.showOnPdf && (
                                <span>État : <strong>{cond.name}</strong></span>
                              )}
                              {showWarr && warr && warr.showOnPdf && (
                                <span>· Garantie : <strong>{warr.name}</strong></span>
                              )}
                              {highlightInternal && isInternal && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 font-bold">
                                  STOCK INTERNE
                                </span>
                              )}
                              {showDepot && isInternal && prod?.depotLocation && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-900 font-mono font-bold">
                                  Rayon : {prod.depotLocation}
                                </span>
                              )}
                            </div>
                          </div>
                          {showPhoto && photoPos === 'after_name' && renderThumb(coverUrl, item.productName)}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono align-top">{item.quantity}</td>
                      {doc.type !== 'delivery_slip' && (
                        <>
                          <td className="px-3 py-2 text-right font-mono align-top">
                            <div>{formatEur(item.unitPriceHt)} HT</div>
                            {showHtTtc && (
                              <div className="text-[10px] opacity-70">{formatEur(item.unitPriceTtc)} TTC</div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-medium align-top">
                            {showHtTtc && (
                              <div className="text-[10px] opacity-70 font-normal">{formatEur(lineHt)} HT</div>
                            )}
                            <div>{formatEur(lineTtc)} TTC</div>
                          </td>
                        </>
                      )}
                      {showPhoto && photoPos === 'right_end' && (
                        <td className="px-2 py-2 text-right align-top">
                          <div className="inline-flex justify-end">{renderThumb(coverUrl, item.productName)}</div>
                        </td>
                      )}
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={doc.type === 'delivery_slip' ? 3 : 5} className="px-3 py-3 opacity-70">
                    {doc.notes || 'Ligne forfaitaire associée au document.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        );
      }

      case 'totals': {
        if (doc.type === 'delivery_slip') return null;
        const sc = (template?.styleConfig || {}) as Record<string, any>;
        const showCarrierVat = sc.showCarrierVat !== false;
        const shippingHt = Number(order?.shippingHt || 0);
        const carrierAppliesTax = order?.carrier ? order.carrier.applyTax !== false : true;
        const carrierTaxRule = order?.carrier?.taxRuleId
          ? (data.taxRules || []).find((t) => t.id === order.carrier?.taxRuleId)
          : (data.taxRules || []).find((t) => t.isDefault);
        const carrierTaxRate = carrierAppliesTax ? Number(carrierTaxRule?.rate ?? 20) : 0;
        const carrierTaxAmount = Number(((shippingHt * carrierTaxRate) / 100).toFixed(2));

        return (
          <div key="totals" className="flex justify-end" style={customStyle}>
            <div
              className="w-80 space-y-1.5 text-xs border rounded p-3.5"
              style={{ backgroundColor: theme.secondaryColor, borderColor: theme.borderColor }}
            >
              {discountTtc > 0 && (
                <>
                  <div className="flex justify-between opacity-80">
                    <span>Montant avant réduction</span>
                    <span className="font-mono line-through">{formatEur(grossTtc)}</span>
                  </div>
                  <div className="flex justify-between text-red-700 font-semibold">
                    <span>Remise {order?.promoCode ? `(${order.promoCode})` : ''}</span>
                    <span className="font-mono">-{formatEur(discountTtc)}</span>
                  </div>
                </>
              )}
              {showCarrierVat && order && (
                <div className="flex justify-between opacity-85">
                  <span>
                    Port ({order.carrier?.name || 'Transport'}) — {carrierAppliesTax ? `TVA ${carrierTaxRate}%` : 'Exonéré TVA'}
                  </span>
                  <span className="font-mono">
                    {formatEur(shippingHt)} HT
                    {carrierAppliesTax && shippingHt > 0 ? ` (+${formatEur(carrierTaxAmount)})` : ''}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Total HT</span>
                <span className="font-mono font-medium">{formatEur(doc.totalHt)}</span>
              </div>
              {template?.showVatBreakdown !== false && (
                <div className="flex justify-between">
                  <span>TVA totale</span>
                  <span className="font-mono font-medium">{formatEur(doc.taxTotal)}</span>
                </div>
              )}
              <div
                className="flex justify-between pt-1.5 border-t text-sm font-bold"
                style={{ borderColor: theme.borderColor, color: theme.accentColor }}
              >
                <span>Net à payer TTC</span>
                <span className="font-mono">{formatEur(doc.totalTtc)}</span>
              </div>
            </div>
          </div>
        );
      }

      case 'notes':
        if (!doc.notes?.trim()) return null;
        return (
          <div
            key="notes"
            className="text-xs rounded border p-3 whitespace-pre-wrap"
            style={{
              backgroundColor: theme.secondaryColor,
              borderColor: theme.borderColor,
              ...customStyle,
            }}
          >
            <span className="font-bold uppercase tracking-wide text-[10px] block mb-1" style={{ color: theme.accentColor }}>
              Observations
            </span>
            <div>{doc.notes.trim()}</div>
          </div>
        );

      case 'legal_footer': {
        const sc = (template?.styleConfig || {}) as Record<string, any>;
        const showDivider = sc.showFooterDivider !== false;
        const dividerStyle = sc.footerDividerStyle || 'solid';
        const dividerColor = sc.footerDividerColor || theme.borderColor;
        return (
          <div
            key="legal_footer"
            className="pt-4 text-[11px] opacity-85 space-y-2"
            style={{
              borderTop: showDivider ? `2px ${dividerStyle} ${dividerColor}` : 'none',
              ...customStyle,
            }}
          >
            {template?.legalMentions && <p>{template.legalMentions}</p>}
            {template?.footerText && (
              <SafeRichHtmlDisplay
                html={template.footerText}
                className="prose prose-xs max-w-none text-[11px] leading-relaxed"
              />
            )}
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-md border border-slate-200 max-w-3xl w-full overflow-hidden my-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-700" />
            <span className="text-sm font-semibold text-slate-900">
              Aperçu PDF ({theme.name}) — {DOCUMENT_TYPE_LABELS[doc.type] || doc.type} {doc.number}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer / Enregistrer en PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className="p-7 space-y-5 bg-white"
          style={{
            fontFamily: theme.fontFamily,
            color: theme.textColor,
            fontSize: `${theme.bodySizePx}px`,
          }}
        >
          {blocks.map(renderBlock)}
          {doc.notes?.trim() && !blocks.some((b) => b.key === 'notes') && (
            <div
              className="text-xs rounded border p-3 whitespace-pre-wrap"
              style={{
                backgroundColor: theme.secondaryColor,
                borderColor: theme.borderColor,
              }}
            >
              <span
                className="font-bold uppercase tracking-wide text-[10px] block mb-1"
                style={{ color: theme.accentColor }}
              >
                Observations
              </span>
              <div>{doc.notes.trim()}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

export function DocumentsView({ data, onRefresh, notify, requestDelete, canWrite, canDelete }: Props) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [previewDoc, setPreviewDoc] = useState<ErpDocument | null>(null);
  const [editing, setEditing] = useState<Partial<ErpDocument> | null>(null);
  const [obsDoc, setObsDoc] = useState<ErpDocument | null>(null);
  const [obsText, setObsText] = useState('');
  const [savingObs, setSavingObs] = useState(false);
  const [saving, setSaving] = useState(false);

  const filtered = data.documents.filter((d) => {
    if (typeFilter !== 'all' && d.type !== typeFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const ord = data.orders.find((o) => o.id === d.orderId);
    const cust = data.customers.find((c) => c.id === d.customerId);
    return (
      d.number.toLowerCase().includes(q) ||
      (ord?.reference || '').toLowerCase().includes(q) ||
      `${cust?.firstName || ''} ${cust?.lastName || ''}`.toLowerCase().includes(q)
    );
  });

  const {
    sort: docSort,
    toggleSort: toggleDocSort,
    sortedItems: sortedFilteredDocs,
  } = useTableSort(
    filtered,
    React.useMemo(
      () => ({
        number: (d: ErpDocument) => d.number,
        type: (d: ErpDocument) => DOCUMENT_TYPE_LABELS[d.type] || d.type,
        order: (d: ErpDocument) => data.orders.find((o) => o.id === d.orderId)?.reference || '',
        customer: (d: ErpDocument) => {
          const ord = data.orders.find((o) => o.id === d.orderId);
          const cust = data.customers.find((c) => c.id === (d.customerId || ord?.customerId));
          return cust ? `${cust.firstName} ${cust.lastName}` : '';
        },
        issueDate: (d: ErpDocument) => d.issueDate,
        totalTtc: (d: ErpDocument) => d.totalTtc,
        status: (d: ErpDocument) => d.status,
        isActive: (d: ErpDocument) => (d.isActive ? 1 : 0),
      }),
      [data.orders, data.customers]
    )
  );

  const openNewDoc = () => {
    const nextNum = `FA-2026-${String(data.documents.length + 101).padStart(4, '0')}`;
    setEditing({
      type: 'invoice',
      number: nextNum,
      orderId: null,
      customerId: data.customers[0]?.id ?? null,
      status: 'emise',
      totalHt: 0,
      taxTotal: 0,
      totalTtc: 0,
      issueDate: new Date().toISOString().slice(0, 10),
      notes: '',
      isActive: true,
    });
  };

  const handleOrderSelect = (orderId: number | null) => {
    if (!editing) return;
    const ord = data.orders.find((o) => o.id === orderId);
    if (ord) {
      setEditing({
        ...editing,
        orderId,
        customerId: ord.customerId,
        totalHt: ord.subtotalHt,
        taxTotal: ord.taxTotal,
        totalTtc: ord.totalTtc,
      });
    } else {
      setEditing({ ...editing, orderId: null });
    }
  };

  const saveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload = {
        type: editing.type || 'invoice',
        number: editing.number || `DOC-${Date.now()}`,
        orderId: editing.orderId ?? null,
        customerId: editing.customerId ?? null,
        status: editing.status || 'emise',
        totalHt: Number(editing.totalHt || 0),
        taxTotal: Number(editing.taxTotal || 0),
        totalTtc: Number(editing.totalTtc || 0),
        issueDate: editing.issueDate || new Date().toISOString().slice(0, 10),
        notes: editing.notes || '',
        isActive: editing.isActive !== false,
      };
      if (editing.id) {
        await apiFetch(`/api/documents/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        notify('Document mis à jour.');
      } else {
        await apiFetch('/api/documents', { method: 'POST', body: JSON.stringify(payload) });
        notify('Document créé avec succès.');
      }
      setEditing(null);
      await onRefresh();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (doc: ErpDocument) => {
    try {
      await apiFetch(`/api/documents/${doc.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...doc, isActive: !doc.isActive }),
      });
      notify(`Document ${doc.number} ${!doc.isActive ? 'activé' : 'désactivé'}.`);
      await onRefresh();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const openObservationsModal = (doc: ErpDocument) => {
    setObsDoc(doc);
    setObsText(doc.notes || '');
  };

  const saveObservations = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!obsDoc) return;
    setSavingObs(true);
    try {
      await apiFetch(`/api/documents/${obsDoc.id}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ notes: obsText }),
      });
      notify(`Observations enregistrées sur ${obsDoc.number}.`);
      setObsDoc(null);
      await onRefresh();
    } catch (err: any) {
      notify(err?.message || 'Erreur lors de la sauvegarde des observations.', 'error');
    } finally {
      setSavingObs(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Documents PDF (Factures, BL, Avoirs)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestion centralisée de vos documents commerciaux reliés aux commandes et clients.
          </p>
        </div>
        <button
          type="button"
          disabled={!canWrite}
          onClick={openNewDoc}
          className="px-3.5 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          Nouveau document
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-md p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par numéro, commande ou client..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded focus:outline-none focus:border-blue-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'Tous' },
            { id: 'purchase_order', label: 'Bons de commande' },
            { id: 'invoice', label: 'Factures' },
            { id: 'delivery_slip', label: 'Bons de livraison' },
            { id: 'credit_slip', label: 'Avoirs' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded border ${
                typeFilter === tab.id
                  ? 'bg-blue-50 border-blue-200 text-blue-700'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <SortableTh label="Numéro" sortKey="number" sort={docSort} onSort={toggleDocSort} className="px-4 py-2.5" />
                <SortableTh label="Type" sortKey="type" sort={docSort} onSort={toggleDocSort} className="px-4 py-2.5" />
                <SortableTh label="Commande" sortKey="order" sort={docSort} onSort={toggleDocSort} className="px-4 py-2.5" />
                <SortableTh label="Client" sortKey="customer" sort={docSort} onSort={toggleDocSort} className="px-4 py-2.5" />
                <SortableTh label="Date" sortKey="issueDate" sort={docSort} onSort={toggleDocSort} className="px-4 py-2.5" />
                <SortableTh label="Total TTC" sortKey="totalTtc" sort={docSort} onSort={toggleDocSort} align="right" className="px-4 py-2.5" />
                <SortableTh label="Statut" sortKey="status" sort={docSort} onSort={toggleDocSort} className="px-4 py-2.5" />
                <SortableTh label="Actif" sortKey="isActive" sort={docSort} onSort={toggleDocSort} align="center" className="px-4 py-2.5" />
                <th className="text-right px-4 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedFilteredDocs.map((doc) => {
                const ord = data.orders.find((o) => o.id === doc.orderId);
                const cust = data.customers.find((c) => c.id === (doc.customerId || ord?.customerId));
                return (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{doc.number}</td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {DOCUMENT_TYPE_LABELS[doc.type] || doc.type}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-blue-700">
                      {ord ? ord.reference : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {cust ? `${cust.firstName} ${cust.lastName}` : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">{formatDateFr(doc.issueDate)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                      {formatEur(doc.totalTtc)}
                    </td>
                    <td className="px-4 py-2.5 capitalize text-slate-700">{doc.status}</td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => toggleActive(doc)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                          doc.isActive
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {doc.isActive ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                        {doc.isActive ? 'Actif' : 'Inactif'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1 flex-wrap justify-end">
                        {Boolean(doc.notes?.trim()) && (
                          <button
                            type="button"
                            onClick={() => openObservationsModal(doc)}
                            className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 border border-amber-300 text-amber-800 rounded inline-flex items-center gap-1 hover:bg-amber-100 cursor-pointer"
                            title={`Voir / modifier les observations : ${doc.notes}`}
                          >
                            <MessageSquareText className="w-2.5 h-2.5" />
                            <span>observations</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded inline-flex items-center gap-1 cursor-pointer"
                          title="Afficher / Imprimer PDF"
                        >
                          <Printer className="w-3 h-3" />
                          PDF
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => openObservationsModal(doc)}
                          className="p-1.5 text-amber-600 hover:text-amber-800 hover:bg-amber-50 rounded disabled:opacity-40 cursor-pointer"
                          title="Ajouter / modifier une observation en bas du PDF"
                        >
                          <MessageSquareText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => setEditing(doc)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-slate-100 rounded disabled:opacity-40"
                          title="Modifier"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer le document',
                              itemName: doc.number,
                              canDelete,
                              roleName: data.currentEmployee?.roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
                                notify(`Document ${doc.number} supprimé.`);
                                await onRefresh();
                              },
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Aucun document trouvé.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={saveDocument}
            className="bg-white rounded-md border border-slate-200 max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editing.id ? `Modifier le document ${editing.number}` : 'Créer un document PDF'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Type</label>
                <select
                  value={editing.type || 'purchase_order'}
                  onChange={(e) => setEditing({ ...editing, type: e.target.value as any })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                >
                  <option value="purchase_order">Bon de commande</option>
                  <option value="invoice">Facture</option>
                  <option value="delivery_slip">Bon de livraison</option>
                  <option value="credit_slip">Avoir</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Numéro</label>
                <input
                  required
                  value={editing.number || ''}
                  onChange={(e) => setEditing({ ...editing, number: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Commande liée</label>
                <select
                  value={editing.orderId ?? ''}
                  onChange={(e) => handleOrderSelect(e.target.value ? Number(e.target.value) : null)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                >
                  <option value="">— Aucune —</option>
                  {data.orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.reference} ({formatEur(o.totalTtc)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Client</label>
                <select
                  value={editing.customerId ?? ''}
                  onChange={(e) =>
                    setEditing({ ...editing, customerId: e.target.value ? Number(e.target.value) : null })
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                >
                  <option value="">— Aucun —</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Date d’émission</label>
                <input
                  type="date"
                  value={editing.issueDate || ''}
                  onChange={(e) => setEditing({ ...editing, issueDate: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Statut</label>
                <select
                  value={editing.status || 'emise'}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as any })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                >
                  <option value="brouillon">Brouillon</option>
                  <option value="emise">Émise</option>
                  <option value="payee">Payée</option>
                  <option value="annulee">Annulée</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Total HT (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.totalHt ?? 0}
                  onChange={(e) => {
                    const ht = Number(e.target.value || 0);
                    const tva = Number((ht * 0.2).toFixed(2));
                    setEditing({ ...editing, totalHt: ht, taxTotal: tva, totalTtc: Number((ht + tva).toFixed(2)) });
                  }}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Total TTC (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editing.totalTtc ?? 0}
                  onChange={(e) => setEditing({ ...editing, totalTtc: Number(e.target.value || 0) })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Observations (affichées en bas du PDF)
                </label>
                <textarea
                  rows={3}
                  value={editing.notes || ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  placeholder="Note personnalisée imprimée en bas de ce document PDF..."
                  className="w-full px-2.5 py-2 border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {obsDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={saveObservations}
            className="bg-white rounded-md border border-slate-200 max-w-md w-full overflow-hidden shadow-lg"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-amber-50/60">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <MessageSquareText className="w-4 h-4 text-amber-700" />
                  Observations PDF — {obsDoc.number}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {DOCUMENT_TYPE_LABELS[obsDoc.type] || obsDoc.type} · Affichées en bas du document imprimé
                </p>
              </div>
              <button
                type="button"
                onClick={() => setObsDoc(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2 text-xs">
              <label className="block font-medium text-slate-700">
                Observation / mention à imprimer en bas du PDF
              </label>
              <textarea
                rows={4}
                value={obsText}
                onChange={(e) => setObsText(e.target.value)}
                placeholder="Ex: Remise commerciale exceptionnelle accordée, colis fragile, livraison demandée après 14h..."
                className="w-full px-2.5 py-2 border border-slate-300 rounded focus:outline-none focus:border-amber-600"
                autoFocus
              />
              <p className="text-[11px] text-slate-400">
                Laissez vide pour retirer la mention « observations » de ce document.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setObsDoc(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingObs}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded disabled:opacity-50 cursor-pointer"
              >
                {savingObs ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      <PrintableDocumentModal doc={previewDoc} data={data} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
