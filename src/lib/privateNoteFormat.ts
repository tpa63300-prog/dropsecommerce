/**
 * Normalise une note privée de commande afin d'insérer une ligne vide
 * entre chaque événement (automatique ou manuel), y compris sur les notes existantes.
 */
export function normalizePrivateNoteSpacing(raw: string | null | undefined): string {
  const input = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (!input) return '';
  const lines = input
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.join('\n\n');
}

/**
 * Ajoute un nouvel événement horodaté en haut de la note privée avec une ligne vide de séparation.
 */
export function prependPrivateNoteEntry(
  existing: string | null | undefined,
  entryLine: string
): string {
  const cleanLine = entryLine.replace(/\r?\n/g, ' ').trim();
  if (!cleanLine) return normalizePrivateNoteSpacing(existing);
  const prev = normalizePrivateNoteSpacing(existing);
  return prev ? `${cleanLine}\n\n${prev}` : cleanLine;
}
