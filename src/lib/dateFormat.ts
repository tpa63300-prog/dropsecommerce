/**
 * Formatage strictement français des dates (jj/mm/aaaa et jj/mm/aaaa HH:mm).
 * Évite tout décalage UTC sur les chaînes YYYY-MM-DD (dates comptables, échéances, factures).
 */

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function formatDateFr(
  value?: string | Date | number | null,
  fallback = '—'
): string {
  if (value === null || value === undefined || value === '') return fallback;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return fallback;

    // Déjà au format jj/mm/aaaa
    const frMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (frMatch) return trimmed;

    // Date pure YYYY-MM-DD (ou YYYY-MM-DD HH:mm:ss / T00:00:00 sans heure réelle)
    const isoDateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoDateOnly) {
      return `${isoDateOnly[3]}/${isoDateOnly[2]}/${isoDateOnly[1]}`;
    }

    // Format compact YYYYMMDD (FEC / EBP)
    const compactMatch = trimmed.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (compactMatch) {
      return `${compactMatch[3]}/${compactMatch[2]}/${compactMatch[1]}`;
    }
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    return typeof value === 'string' ? value : fallback;
  }
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatDateTimeFr(
  value?: string | Date | number | null,
  fallback = '—',
  withSeconds = false
): string {
  if (value === null || value === undefined || value === '') return fallback;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    if (/^(\d{4})-(\d{2})-(\d{2})$/.test(trimmed)) {
      return formatDateFr(trimmed, fallback);
    }
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    return typeof value === 'string' ? value : fallback;
  }
  const datePart = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const timePart = withSeconds
    ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
    : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return `${datePart} ${timePart}`;
}
