/**
 * Assainisseur HTML strict (client + serveur) pour l'éditeur de descriptions produit.
 * Conserve uniquement les balises de mise en forme sûres (incluant police & taille whitelistes)
 * et supprime scripts, iframes, événements inline (on*) et schémas dangereux.
 */
const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'a',
  'div',
  'span',
  'font',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

const ALLOWED_FONT_FAMILIES = new Map<string, string>([
  ['arial', 'Arial, Helvetica, sans-serif'],
  ['helvetica', 'Helvetica, Arial, sans-serif'],
  ['inter', 'Inter, system-ui, sans-serif'],
  ['verdana', 'Verdana, Geneva, sans-serif'],
  ['georgia', 'Georgia, serif'],
  ['times new roman', '"Times New Roman", Times, serif'],
  ['trebuchet ms', '"Trebuchet MS", sans-serif'],
  ['courier new', '"Courier New", Courier, monospace'],
  ['roboto', 'Roboto, Arial, sans-serif'],
  ['montserrat', 'Montserrat, Arial, sans-serif'],
  ['playfair display', '"Playfair Display", Georgia, serif'],
  ['tahoma', 'Tahoma, Geneva, sans-serif'],
]);

const LEGACY_FONT_SIZE_MAP: Record<string, string> = {
  '1': '10px',
  '2': '12px',
  '3': '14px',
  '4': '16px',
  '5': '20px',
  '6': '24px',
  '7': '32px',
};

export function sanitizeFontFamily(raw: string): string {
  const cleaned = (raw || '')
    .replace(/['"]/g, '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return ALLOWED_FONT_FAMILIES.get(cleaned) || '';
}

export function sanitizeFontSize(raw: string): string {
  const trimmed = (raw || '').trim().toLowerCase();
  if (!trimmed) return '';
  if (LEGACY_FONT_SIZE_MAP[trimmed]) return LEGACY_FONT_SIZE_MAP[trimmed];
  const pxMatch = trimmed.match(/^(\d{1,2}(?:\.\d+)?)px$/);
  if (pxMatch) {
    const n = Math.min(48, Math.max(9, Math.round(Number(pxMatch[1]))));
    return `${n}px`;
  }
  const remMatch = trimmed.match(/^(\d(?:\.\d{1,2})?)rem$/);
  if (remMatch) {
    const n = Math.min(3, Math.max(0.6, Number(remMatch[1])));
    return `${n}rem`;
  }
  return '';
}

export function sanitizeHref(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed, 'https://example.invalid');
    if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:') {
      return trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('mailto:')
        ? trimmed
        : '';
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeInlineStyle(rawAttrs: string, tag: string): string {
  const styles: string[] = [];
  const styleAttrMatch = rawAttrs.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const styleText = styleAttrMatch ? (styleAttrMatch[1] ?? styleAttrMatch[2] ?? '') : '';

  const alignMatch = styleText.match(/text-align\s*:\s*(left|center|right|justify)/i);
  if (alignMatch && ['p', 'div', 'h2', 'h3', 'h4', 'td', 'th', 'li'].includes(tag)) {
    styles.push(`text-align:${alignMatch[1].toLowerCase()}`);
  }

  const fontFamMatch = styleText.match(/font-family\s*:\s*([^;]+)/i);
  if (fontFamMatch) {
    const safeFam = sanitizeFontFamily(fontFamMatch[1]);
    if (safeFam) styles.push(`font-family:${safeFam}`);
  }

  const fontSizeMatch = styleText.match(/font-size\s*:\s*([^;]+)/i);
  if (fontSizeMatch) {
    const safeSize = sanitizeFontSize(fontSizeMatch[1]);
    if (safeSize) styles.push(`font-size:${safeSize}`);
  }

  // Fallback attributs legacy <font face="..." size="...">
  if (tag === 'font') {
    const faceMatch = rawAttrs.match(/\bface\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (faceMatch) {
      const safeFam = sanitizeFontFamily(faceMatch[1] || faceMatch[2] || faceMatch[3] || '');
      if (safeFam && !styles.some((s) => s.startsWith('font-family:'))) {
        styles.push(`font-family:${safeFam}`);
      }
    }
    const sizeMatch = rawAttrs.match(/\bsize\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (sizeMatch) {
      const safeSize = sanitizeFontSize(sizeMatch[1] || sizeMatch[2] || sizeMatch[3] || '');
      if (safeSize && !styles.some((s) => s.startsWith('font-size:'))) {
        styles.push(`font-size:${safeSize}`);
      }
    }
  }

  return styles.join(';');
}

export function sanitizeRichHtml(input: string): string {
  if (!input || typeof input !== 'string') return '';
  let html = input
    // Supprimer commentaires HTML et blocs dangereux avec contenu
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|button|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|button|meta|link|base)[^>]*\/?>/gi, '');

  // Filtrer chaque balise HTML restante
  html = html.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (match, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (match.startsWith('</')) {
      return tag === 'font' ? '</span>' : `</${tag}>`;
    }

    // Balises auto-fermantes
    if (tag === 'br') return '<br />';
    if (tag === 'hr') return '<hr />';

    const outTag = tag === 'font' ? 'span' : tag;
    const safeAttrs: string[] = [];

    if (outTag === 'a') {
      const hrefMatch = rawAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const hrefVal = sanitizeHref(hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '');
      if (hrefVal) {
        safeAttrs.push(`href="${hrefVal.replace(/"/g, '&quot;')}"`);
        safeAttrs.push('target="_blank"');
        safeAttrs.push('rel="noopener noreferrer"');
      }
    }

    const safeStyle = sanitizeInlineStyle(rawAttrs, tag);
    if (safeStyle) {
      safeAttrs.push(`style="${safeStyle.replace(/"/g, '&quot;')}"`);
    }

    return safeAttrs.length > 0 ? `<${outTag} ${safeAttrs.join(' ')}>` : `<${outTag}>`;
  });

  return html.trim();
}

/**
 * Convertit du texte brut (sans balise HTML) en paragraphes <p> propres
 * pour initialiser confortablement l'éditeur visuel.
 */
export function ensureHtmlParagraphs(value: string): string {
  const raw = (value || '').trim();
  if (!raw) return '';
  if (/<(p|div|h[1-6]|ul|ol|li|br|table|blockquote|span|strong|em|b|i|u|font)\b/i.test(raw)) {
    return sanitizeRichHtml(raw);
  }
  const escaped = raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, '<br />')}</p>`)
    .join('');
}

export function stripHtmlToText(html: string): string {
  return (html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
