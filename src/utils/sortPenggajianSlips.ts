import { TransaksiPenggajian } from '../server/types.ts';

/** Parsing tanggal slip (`DD/MM/YYYY` atau `YYYY-MM-DD`) menjadi timestamp hari (ms). */
export function parseSlipDayMs(g: TransaksiPenggajian): number {
  const raw = String(g.tanggal || '').trim();
  if (!raw) return 0;
  if (raw.includes('/')) {
    const p = raw.split('/');
    if (p.length >= 3) {
      const d = Number(p[0]);
      const m = Number(p[1]);
      const y = Number(p[2]);
      if (Number.isFinite(d) && Number.isFinite(m) && Number.isFinite(y)) {
        return new Date(y, m - 1, d).getTime();
      }
    }
  }
  if (raw.includes('-')) {
    const p = raw.split('-');
    if (p.length >= 3 && p[0].length === 4) {
      const y = Number(p[0]);
      const m = Number(p[1]);
      const d = Number(p[2]);
      if (Number.isFinite(d) && Number.isFinite(m) && Number.isFinite(y)) {
        return new Date(y, m - 1, d).getTime();
      }
    }
  }
  return 0;
}

/** Parsing jam transaksi (`HH:mm:ss`, `HH:mm`, atau `HH.mm.ss`) ke detik sejak 00:00:00. */
export function parseSlipJamSeconds(jam?: string | null): number {
  const raw = String(jam || '').trim();
  if (!raw) return -1;
  const p = raw.split(/[:.]/);
  const h = Number(p[0]);
  const m = Number(p[1] ?? 0);
  const s = Number(p[2] ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return -1;
  return h * 3600 + m * 60 + s;
}

/**
 * Komparator kronologis ascending:
 * tanggal -> jam transaksi -> createdAt -> id (sebagai tiebreaker terakhir).
 */
export function comparePenggajianSlipsAsc(
  a: TransaksiPenggajian,
  b: TransaksiPenggajian
): number {
  const dayDiff = parseSlipDayMs(a) - parseSlipDayMs(b);
  if (dayDiff !== 0) return dayDiff;

  const jamA = parseSlipJamSeconds(a.jam);
  const jamB = parseSlipJamSeconds(b.jam);
  if (jamA !== jamB) return jamA - jamB;

  const createdA = String((a as { createdAt?: string }).createdAt || '');
  const createdB = String((b as { createdAt?: string }).createdAt || '');
  if (createdA && createdB && createdA !== createdB) {
    return createdA.localeCompare(createdB);
  }

  return String(a.id || '').localeCompare(String(b.id || ''));
}

/** Komparator kronologis descending (terbaru lebih dulu). */
export function comparePenggajianSlipsDesc(
  a: TransaksiPenggajian,
  b: TransaksiPenggajian
): number {
  return comparePenggajianSlipsAsc(b, a);
}

/**
 * Mengurutkan daftar slip secara kronologis (Termin 1 -> Termin N).
 * Selain tanggal & jam transaksi, juga memastikan rantai carry-over sisa termin
 * (`A.idUpahSisaTerkait` dipakai oleh `B.daftarUpahHarianIds`) selalu menempatkan A sebelum B.
 */
export function sortPenggajianSlipsAsc(
  slips: TransaksiPenggajian[]
): TransaksiPenggajian[] {
  if (!Array.isArray(slips) || slips.length <= 1) {
    return Array.isArray(slips) ? [...slips] : [];
  }

  const baseSorted = [...slips].sort(comparePenggajianSlipsAsc);
  const n = baseSorted.length;

  // Bangun graf arah: parent -> child jika child mencairkan upah sisa dari parent.
  const consumersByUpahId = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const ids = baseSorted[i].daftarUpahHarianIds;
    if (!Array.isArray(ids)) continue;
    for (const rawId of ids) {
      const uid = String(rawId || '').trim();
      if (!uid) continue;
      const list = consumersByUpahId.get(uid);
      if (list) list.push(i);
      else consumersByUpahId.set(uid, [i]);
    }
  }

  const adj: number[][] = Array.from({ length: n }, () => []);
  const inDegree = new Array<number>(n).fill(0);
  let hasEdge = false;

  for (let i = 0; i < n; i++) {
    const sisaId = String(baseSorted[i].idUpahSisaTerkait || '').trim();
    if (!sisaId) continue;
    const consumers = consumersByUpahId.get(sisaId);
    if (!consumers) continue;
    const seen = new Set<number>();
    for (const j of consumers) {
      if (j === i || seen.has(j)) continue;
      seen.add(j);
      adj[i].push(j);
      inDegree[j] += 1;
      hasEdge = true;
    }
  }

  if (!hasEdge) {
    return baseSorted;
  }

  // Topological sort (Kahn) dengan prioritas indeks kronologis terkecil.
  const ready: number[] = [];
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) ready.push(i);
  }

  const ordered: TransaksiPenggajian[] = [];
  const emitted = new Array<boolean>(n).fill(false);

  while (ready.length > 0) {
    ready.sort((x, y) => x - y);
    const u = ready.shift()!;
    emitted[u] = true;
    ordered.push(baseSorted[u]);
    for (const v of adj[u]) {
      inDegree[v] -= 1;
      if (inDegree[v] === 0) ready.push(v);
    }
  }

  // Fallback aman jika ada siklus tidak terduga pada data lama.
  if (ordered.length < n) {
    for (let i = 0; i < n; i++) {
      if (!emitted[i]) ordered.push(baseSorted[i]);
    }
  }

  return ordered;
}

/** Mengurutkan daftar slip secara kronologis terbalik (terbaru lebih dulu). */
export function sortPenggajianSlipsDesc(
  slips: TransaksiPenggajian[]
): TransaksiPenggajian[] {
  return sortPenggajianSlipsAsc(slips).reverse();
}
