type NumberedSong = { number?: number | string | null; prefix?: string | null; name?: string; id?: number };

const hasNumber = (s: NumberedSong) => s.number !== null && s.number !== undefined && `${s.number}` !== '';
const normPrefix = (p?: string | null) => (p ?? '').trim().toLowerCase();

/**
 * Number order of Werke: those without prefix first (1, 2, 3 …), then one
 * block per prefix in alphabetical order (E1, E2 …, P1, P2 …) and the Werke
 * without a number at the very end (by name). Prefixes are compared without
 * case and spaces.
 */
export function compareSongsByNumber(a: NumberedSong, b: NumberedSong): number {
  const ha = hasNumber(a);
  const hb = hasNumber(b);
  if (ha !== hb) { return ha ? -1 : 1; }
  if (!ha) {
    return (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' }) || (a.id ?? 0) - (b.id ?? 0);
  }
  const pa = normPrefix(a.prefix);
  const pb = normPrefix(b.prefix);
  if (pa !== pb) {
    if (!pa) { return -1; }
    if (!pb) { return 1; }
    return pa < pb ? -1 : 1;
  }
  return (Number(a.number) - Number(b.number)) || (a.id ?? 0) - (b.id ?? 0);
}

/** Descending number order; Werke without a number stay at the end. */
export function compareSongsByNumberDesc(a: NumberedSong, b: NumberedSong): number {
  const ha = hasNumber(a);
  const hb = hasNumber(b);
  if (ha !== hb || !ha) { return compareSongsByNumber(a, b); }
  return compareSongsByNumber(b, a);
}

/** "P3", "12" or '' when the Werk has no number. */
export function songNumberLabel(s: NumberedSong): string {
  return hasNumber(s) ? `${(s.prefix ?? '').trim()}${s.number}` : '';
}

/** "P3. Name" (with [sep]) or just the name when the Werk has no number. */
export function songTitle(s: NumberedSong, sep = ' '): string {
  const label = songNumberLabel(s);
  return label ? `${label}${sep}${s.name ?? ''}` : (s.name ?? '');
}
