import type { ProductSupplierDoc } from '../types/erp.ts';

export interface DetectedSupplierMediaItem {
  id: string;
  kind: 'manual' | 'video';
  source: 'image' | 'doc' | 'video';
  title: string;
  url: string;
  previewType: 'image' | 'pdf' | 'video' | 'link';
  reason: string;
  originalId?: string;
}

const MANUAL_KEYWORDS_RE =
  /(manual|manuel|notice|mode[-_\s]?d[-_\s]?emploi|user[-_\s]?guide|instruction|guide[-_\s]?utilisation|datasheet|fiche[-_\s]?technique|spec[-_\s]?sheet|wiring|schema|diagram|brochure|handbook)/i;

const VIDEO_URL_RE =
  /(\.(mp4|webm|ogg|mov)(\?|$)|youtube\.com\/watch|youtu\.be\/|youtube\.com\/shorts|vimeo\.com\/|\/video\/|demo[-_\s]?video|product[-_\s]?video)/i;

export function detectSupplierManualsAndVideos(input: {
  images?: Array<{ id?: string | number; url: string; metaTitle?: string; altText?: string; legend?: string }>;
  supplierDocs?: ProductSupplierDoc[];
  videos?: Array<{ id?: string | number; title?: string; url: string; sourceType?: string }>;
  alreadyHandledUrls?: string[];
}): DetectedSupplierMediaItem[] {
  const handled = new Set((input.alreadyHandledUrls || []).map((u) => u.trim().toLowerCase()));
  const results: DetectedSupplierMediaItem[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (item: DetectedSupplierMediaItem) => {
    const norm = (item.url || '').trim().toLowerCase();
    if (!norm || handled.has(norm) || seenUrls.has(norm)) return;
    seenUrls.add(norm);
    results.push(item);
  };

  // 1. Documents fournisseur (PDF / notices / manuels)
  for (const doc of input.supplierDocs || []) {
    const docUrl = (doc.url || '').trim();
    const text = `${doc.title || ''} ${docUrl} ${doc.docType || ''} ${doc.contentText || ''}`;
    const isManualDoc = doc.docType === 'manual' || doc.docType === 'datasheet' || MANUAL_KEYWORDS_RE.test(text);
    const effectiveUrl = docUrl || (doc.contentText ? `doc-text://${doc.id}` : '');
    if (!effectiveUrl || !isManualDoc) continue;
    const isPdf = /\.pdf(\?|$)/i.test(docUrl) || docUrl.startsWith('data:application/pdf');
    pushUnique({
      id: `doc-${doc.id || effectiveUrl}`,
      kind: 'manual',
      source: 'doc',
      title: doc.title || 'Notice / Mode d’emploi fournisseur détecté',
      url: effectiveUrl,
      previewType: isPdf ? 'pdf' : /\.(png|jpe?g|webp|gif)(\?|$)/i.test(docUrl) ? 'image' : 'link',
      reason: 'Document fournisseur identifié comme mode d’emploi / notice produit',
      originalId: doc.id,
    });
  }

  // 2. Images fournisseur contenant une notice / manuel / schéma d'utilisation
  for (const img of input.images || []) {
    if (!img.url) continue;
    const text = `${img.metaTitle || ''} ${img.altText || ''} ${img.legend || ''} ${img.url}`;
    if (MANUAL_KEYWORDS_RE.test(text)) {
      pushUnique({
        id: `img-${img.id ?? img.url}`,
        kind: 'manual',
        source: 'image',
        title: img.metaTitle || img.altText || 'Image de notice / mode d’emploi détectée',
        url: img.url,
        previewType: /\.pdf(\?|$)/i.test(img.url) ? 'pdf' : 'image',
        reason: 'Image fournisseur détectée comme page de notice / mode d’emploi',
        originalId: img.id != null ? String(img.id) : undefined,
      });
    } else if (VIDEO_URL_RE.test(img.url)) {
      pushUnique({
        id: `imgvid-${img.id ?? img.url}`,
        kind: 'video',
        source: 'image',
        title: img.metaTitle || 'Vidéo de démonstration fournisseur détectée',
        url: img.url,
        previewType: 'video',
        reason: 'Lien vidéo de démonstration détecté dans les médias fournisseur',
        originalId: img.id != null ? String(img.id) : undefined,
      });
    }
  }

  // 3. Vidéos de démonstration fournisseur
  for (const vid of input.videos || []) {
    if (!vid.url || vid.url.startsWith('ai_studio_project:')) continue;
    pushUnique({
      id: `vid-${vid.id ?? vid.url}`,
      kind: 'video',
      source: 'video',
      title: vid.title || 'Vidéo de démonstration fournisseur',
      url: vid.url,
      previewType: 'video',
      reason: 'Vidéo de démonstration fournie par le fournisseur dropshipping',
      originalId: vid.id != null ? String(vid.id) : undefined,
    });
  }

  return results;
}
