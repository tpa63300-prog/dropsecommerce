/**
 * Strict allowlist HTML sanitizer for CMS pages and rich text blocks.
 * Runs in the browser DOMParser and strips scripts, iframes, event handlers, and unsafe URLs.
 */
const ALLOWED_TAGS = new Set([
  'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'HR', 'DIV', 'SPAN',
  'A', 'IMG', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  A: new Set(['href', 'title', 'target', 'rel']),
  IMG: new Set(['src', 'alt', 'title', 'width', 'height']),
  DIV: new Set(['class']),
  SPAN: new Set(['class']),
  P: new Set(['class']),
  TABLE: new Set(['class']),
  TD: new Set(['colspan', 'rowspan']),
  TH: new Set(['colspan', 'rowspan']),
};

function isSafeUrl(url: string, allowDataImage = false): boolean {
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return false;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/') || trimmed.startsWith('#') || trimmed.startsWith('mailto:')) {
    return true;
  }
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/.test(trimmed)) {
    return true;
  }
  return false;
}

export function sanitizeCmsHtml(dirtyHtml: string): string {
  if (!dirtyHtml) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return dirtyHtml.replace(/<[^>]+>/g, '');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(dirtyHtml, 'text/html');

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tag = el.tagName.toUpperCase();
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'META', 'LINK'].includes(tag)) {
          el.remove();
          continue;
        }
        if (!ALLOWED_TAGS.has(tag)) {
          const text = doc.createTextNode(el.textContent || '');
          el.replaceWith(text);
          continue;
        }
        const allowedForTag = ALLOWED_ATTRS[tag] || new Set<string>();
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          if (name.startsWith('on') || !allowedForTag.has(name)) {
            el.removeAttribute(attr.name);
            continue;
          }
          if (name === 'href' && !isSafeUrl(attr.value, false)) {
            el.removeAttribute(attr.name);
          }
          if (name === 'src' && !isSafeUrl(attr.value, true)) {
            el.removeAttribute(attr.name);
          }
        }
        if (tag === 'A' && el.getAttribute('target') === '_blank') {
          el.setAttribute('rel', 'noopener noreferrer');
        }
        walk(el);
      } else if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
      }
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}
