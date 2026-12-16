/**
 * Assainisseur HTML strict (client + serveur) pour l'éditeur de descriptions produit PrestaShop.
 * Conserve uniquement les balises de mise en forme sûres et supprime scripts, iframes,
 * événements inline (on*) et schémas dangereux (javascript:, data:, vbscript:).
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
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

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
    if (match.startsWith('</')) return `</${tag}>`;

    // Balises auto-fermantes
    if (tag === 'br') return '<br />';
    if (tag === 'hr') return '<hr />';

    // Filtrage strict des attributs autorisés
    const safeAttrs: string[] = [];

    if (tag === 'a') {
      const hrefMatch = rawAttrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const hrefVal = sanitizeHref(hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || '');
      if (hrefVal) {
        safeAttrs.push(`href="${hrefVal.replace(/"/g, '&quot;')}"`);
        safeAttrs.push('target="_blank"');
        safeAttrs.push('rel="noopener noreferrer"');
      }
    }

    // Alignement texte sûr uniquement (style="text-align: left|center|right|justify")
    const alignMatch = rawAttrs.match(/text-align\s*:\s*(left|center|right|justify)/i);
    if (alignMatch && ['p', 'div', 'h2', 'h3', 'h4', 'td', 'th'].includes(tag)) {
      safeAttrs.push(`style="text-align:${alignMatch[1].toLowerCase()}"`);
    }

    return safeAttrs.length > 0 ? `<${tag} ${safeAttrs.join(' ')}>` : `<${tag}>`;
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
  if (/<(p|div|h[1-6]|ul|ol|li|br|table|blockquote)\b/i.test(raw)) {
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
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
