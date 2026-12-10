/**
 * Shared deterministic A–Z alphabetical comparator for Mitra lists
 * (Master Mitra, Rekap Mitra, Nota Ngunci, and Rekening Koran Mitra).
 * Pure display-only helper — never modifies any transaction data.
 */
export function compareMitraByNameAsc(
  a: { nama?: string; kode?: string; id?: string },
  b: { nama?: string; kode?: string; id?: string }
): number {
  const nameA = String(a.nama || '').trim();
  const nameB = String(b.nama || '').trim();
  const cmp = nameA.localeCompare(nameB, 'id', { sensitivity: 'base', numeric: true });
  if (cmp !== 0) return cmp;
  const kodeA = String(a.kode || a.id || '').trim();
  const kodeB = String(b.kode || b.id || '').trim();
  return kodeA.localeCompare(kodeB, 'id', { sensitivity: 'base', numeric: true });
}

export function sortMitraAlphabetically<T extends { nama?: string; kode?: string; id?: string }>(
  list: T[]
): T[] {
  return [...list].sort(compareMitraByNameAsc);
}
