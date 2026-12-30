import React from 'react';

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Surligne toutes les occurrences d'une requête de recherche avec un fond jaune vif,
 * sans jamais utiliser dangerouslySetInnerHTML (rendu React pur et sûr).
 * Prend en charge à la fois une phrase exacte et les requêtes multi-mots séparés par des espaces.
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

  // 1. Si l'expression complète correspond exactement, on la surligne en priorité
  if (lowerRaw.includes(lowerQ)) {
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let idx = lowerRaw.indexOf(lowerQ, cursor);
    let key = 0;
    while (idx !== -1) {
      if (idx > cursor) parts.push(raw.slice(cursor, idx));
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
    if (cursor < raw.length) parts.push(raw.slice(cursor));
    return className ? <span className={className}>{parts}</span> : <>{parts}</>;
  }

  // 2. Fallback multi-mots : surligner chaque terme présent individuellement
  const tokens = Array.from(
    new Set(
      q
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 1)
    )
  ).sort((a, b) => b.length - a.length);

  if (tokens.length <= 1) {
    return className ? <span className={className}>{raw}</span> : <>{raw}</>;
  }

  const matchingTokens = tokens.filter((t) => lowerRaw.includes(t.toLowerCase()));
  if (matchingTokens.length === 0) {
    return className ? <span className={className}>{raw}</span> : <>{raw}</>;
  }

  const re = new RegExp(`(${matchingTokens.map(escapeRegExp).join('|')})`, 'gi');
  const splitParts = raw.split(re);
  const rendered = splitParts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-yellow-200 text-slate-900 rounded px-0.5 font-semibold">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );

  return className ? <span className={className}>{rendered}</span> : <>{rendered}</>;
}

/**
 * Retourne vrai si une chaîne non vide contient la requête (insensible à la casse).
 */
export function includesNormalized(value: string | null | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return Boolean(value && value.toLowerCase().includes(q));
}

/**
 * Retourne vrai si tous les mots de la requête sont présents dans le texte concaténé.
 */
export function matchesSearchTokens(haystack: string, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const lower = (haystack || '').toLowerCase();
  if (lower.includes(q)) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return false;
  return tokens.every((t) => lower.includes(t));
}

/**
 * Extrait un court aperçu autour d'un terme recherché dans une longue description.
 */
export function getMatchedSnippet(text: string | null | undefined, rawQuery: string, maxLen = 90): string | null {
  const raw = (text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const q = rawQuery.trim();
  if (!raw || !q) return null;
  const lower = raw.toLowerCase();
  const firstToken = lower.includes(q.toLowerCase())
    ? q.toLowerCase()
    : q
        .toLowerCase()
        .split(/\s+/)
        .find((t) => t.length >= 2 && lower.includes(t));
  if (!firstToken) return null;
  const idx = lower.indexOf(firstToken);
  if (idx === -1) return null;
  const start = Math.max(0, idx - 25);
  const end = Math.min(raw.length, idx + firstToken.length + maxLen - 25);
  return `${start > 0 ? '…' : ''}${raw.slice(start, end)}${end < raw.length ? '…' : ''}`;
}
