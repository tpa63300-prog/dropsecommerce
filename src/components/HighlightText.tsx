import React from 'react';

/**
 * Surligne toutes les occurrences d'une requête de recherche avec un fond jaune vif,
 * sans jamais utiliser dangerouslySetInnerHTML (rendu React pur et sûr).
 */
export function HighlightText({
  text,
  query,
  className,
}: {
  text?: string | number | null;
  query?: string | null;
  className?: string;
}): React.ReactElement | null {
  const raw = text == null ? '' : String(text);
  if (!raw) return null;
  const q = (query || '').trim();
  if (!q) {
    return className ? <span className={className}>{raw}</span> : <>{raw}</>;
  }

  const lowerRaw = raw.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let idx = lowerRaw.indexOf(lowerQ, cursor);
  let key = 0;

  while (idx !== -1) {
    if (idx > cursor) {
      parts.push(raw.slice(cursor, idx));
    }
    parts.push(
      <mark
        key={key++}
        className="bg-yellow-200 text-slate-900 rounded px-0.5 font-semibold"
      >
        {raw.slice(idx, idx + q.length)}
      </mark>
    );
    cursor = idx + q.length;
    idx = lowerRaw.indexOf(lowerQ, cursor);
  }
  if (cursor < raw.length) {
    parts.push(raw.slice(cursor));
  }

  return className ? <span className={className}>{parts}</span> : <>{parts}</>;
}

/**
 * Retourne vrai si une chaîne non vide contient la requête (insensible à la casse).
 */
export function includesNormalized(value: string | null | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return Boolean(value && value.toLowerCase().includes(q));
}
