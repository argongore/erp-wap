import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  FileDown,
  Printer,
  Trash2,
  Save,
  Tag,
  Percent,
  Plus,
  Building2,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import {
  ProfilPerusahaan,
  RekeningKoranHistoryItem,
  RekeningKoranMarkupEntry,
  RekeningKoranMarkupItem,
} from '../../server/types.ts';
import { formatRupiah, parseRupiahInput } from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import {
  downloadNotaMarkupBuyerPdf,
  printNotaMarkupBuyer,
} from '../../utils/exportNotaProyekMarkup.ts';

interface ModalMarkupNotaProyekProps {
  open: boolean;
  onClose: () => void;
  idMitra: string;
  namaMitra: string;
  kodeMitra?: string;
  profilPerusahaan?: ProfilPerusahaan | null;
  row: RekeningKoranHistoryItem | null;
  existing?: RekeningKoranMarkupEntry | null;
  onSaved: (entry: RekeningKoranMarkupEntry) => void;
  onDeleted: (idTransaksi: string) => void;
}

export const ModalMarkupNotaProyek: React.FC<ModalMarkupNotaProyekProps> = ({
  open,
  onClose,
  idMitra,
  namaMitra,
  kodeMitra,
  profilPerusahaan,
  row,
  existing,
  onSaved,
  onDeleted,
}) => {
  const [namaProyek, setNamaProyek] = useState('');
  const [buyerProyek, setBuyerProyek] = useState('');
  const [catatan, setCatatan] = useState('');
  const [items, setItems] = useState<RekeningKoranMarkupItem[]>([]);
  const [useTotalOverride, setUseTotalOverride] = useState(false);
  const [totalMarkupInput, setTotalMarkupInput] = useState('');
  const [bulkPercent, setBulkPercent] = useState('');
  const [bulkAddRp, setBulkAddRp] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const nominalAsli = useMemo(() => {
    if (row) {
      return Math.round(
        Number(row.debet) ||
          Number(row.nominalTransaksi) ||
          Number(existing?.nominalAsli) ||
          0
      );
    }
    return Math.round(Number(existing?.nominalAsli) || 0);
  }, [row, existing]);

  const txId = row?.id || existing?.idTransaksi || '';
  const txNoNota = row?.noNotaLalu || row?.noNotaToko || existing?.noNota || txId;
  const txTanggal = row?.tanggal || existing?.tanggal || '';
  const txJam = row?.jam || existing?.jam || '';
  const txJenis = row?.jenis || existing?.jenis || '';
  const txUraian = useMemo(() => {
    if (existing?.uraian) return existing.uraian;
    if (!row) return '-';
    if (row.itemsDetail && row.itemsDetail.length > 0) {
      return row.itemsDetail.map((it) => it.nama).join(', ');
    }
    return (row.catatanTransaksi || row.keterangan || row.jenis || '-').trim();
  }, [row, existing]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setBulkPercent('');
    setBulkAddRp('');

    if (existing) {
      setNamaProyek(existing.namaProyek || namaMitra);
      setBuyerProyek(existing.buyerProyek || '');
      setCatatan(existing.catatan || '');
      if (existing.items && existing.items.length > 0) {
        setItems(existing.items.map((it) => ({ ...it })));
        const sumItems = existing.items.reduce(
          (s, it) => s + Math.round(Number(it.subtotalMarkup) || 0),
          0
        );
        const diff = Math.abs(sumItems - Math.round(existing.nominalMarkup || 0));
        if (diff > 5) {
          setUseTotalOverride(true);
          setTotalMarkupInput(String(Math.round(existing.nominalMarkup || 0)));
        } else {
          setUseTotalOverride(false);
          setTotalMarkupInput(String(Math.round(existing.nominalMarkup || 0)));
        }
      } else {
        setItems([]);
        setUseTotalOverride(true);
        setTotalMarkupInput(String(Math.round(existing.nominalMarkup || existing.nominalAsli || 0)));
      }
      return;
    }

    setNamaProyek(namaMitra);
    setBuyerProyek('');
    setCatatan('');

    const sourceItems = row?.itemsDetail || [];
    if (sourceItems.length > 0) {
      const mapped: RekeningKoranMarkupItem[] = sourceItems.map((it) => {
        const qty = Number(it.qty) || 0;
        const hargaAsli = Math.round(Number(it.harga) || 0);
        const subtotalAsli = Math.round(Number(it.subtotal) || qty * hargaAsli);
        return {
          nama: it.nama || '-',
          qty,
          satuan: it.satuan || 'PCS',
          hargaAsli,
          hargaMarkup: hargaAsli,
          subtotalAsli,
          subtotalMarkup: Math.round(qty * hargaAsli),
        };
      });
      setItems(mapped);
      setUseTotalOverride(false);
      setTotalMarkupInput(String(nominalAsli));
    } else {
      setItems([]);
      setUseTotalOverride(true);
      setTotalMarkupInput(String(nominalAsli));
    }
  }, [open, row, existing, namaMitra, nominalAsli]);

  const computedItemsTotal = useMemo(
    () => items.reduce((s, it) => s + Math.round((Number(it.qty) || 0) * (Number(it.hargaMarkup) || 0)), 0),
    [items]
  );

  const nominalMarkup = useMemo(() => {
    if (useTotalOverride || items.length === 0) {
      const parsed = parseRupiahInput(totalMarkupInput);
      return Math.max(0, Math.round(Number.isFinite(parsed) ? parsed : 0));
    }
    return computedItemsTotal;
  }, [useTotalOverride, items.length, totalMarkupInput, computedItemsTotal]);

  const selisihMarkup = nominalMarkup - nominalAsli;
  const persenMarkup = nominalAsli > 0 ? (selisihMarkup / nominalAsli) * 100 : 0;

  if (!open || !txId) return null;

  const updateItemHargaMarkup = (idx: number, rawVal: string) => {
    const num = Math.max(0, Math.round(parseRupiahInput(rawVal) || 0));
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx
          ? {
              ...it,
              hargaMarkup: num,
              subtotalMarkup: Math.round((Number(it.qty) || 0) * num),
            }
          : it
      )
    );
    setUseTotalOverride(false);
  };

  const applyBulkPercent = () => {
    const pct = Number(String(bulkPercent).replace(',', '.'));
    if (!Number.isFinite(pct)) return;
    if (items.length > 0 && !useTotalOverride) {
      setItems((prev) =>
        prev.map((it) => {
          const nextHarga = Math.max(0, Math.round(it.hargaAsli * (1 + pct / 100)));
          return {
            ...it,
            hargaMarkup: nextHarga,
            subtotalMarkup: Math.round((Number(it.qty) || 0) * nextHarga),
          };
        })
      );
    } else {
      setTotalMarkupInput(String(Math.max(0, Math.round(nominalAsli * (1 + pct / 100)))));
    }
  };

  const applyBulkAddRp = () => {
    const addVal = Math.round(parseRupiahInput(bulkAddRp) || 0);
    if (!Number.isFinite(addVal)) return;
    if (items.length > 0 && !useTotalOverride) {
      setItems((prev) =>
        prev.map((it) => {
          const nextHarga = Math.max(0, Math.round(it.hargaAsli + addVal));
          return {
            ...it,
            hargaMarkup: nextHarga,
            subtotalMarkup: Math.round((Number(it.qty) || 0) * nextHarga),
          };
        })
      );
    } else {
      setTotalMarkupInput(String(Math.max(0, Math.round(nominalAsli + addVal))));
    }
  };

  const buildDraftEntry = (): RekeningKoranMarkupEntry => ({
    key: `${idMitra}__${txId}`,
    idTransaksi: txId,
    idMitra,
    namaMitra,
    tanggal: txTanggal,
    jam: txJam || undefined,
    noNota: txNoNota || undefined,
    jenis: txJenis || undefined,
    namaProyek: namaProyek.trim() || undefined,
    buyerProyek: buyerProyek.trim() || undefined,
    uraian: txUraian,
    nominalAsli,
    nominalMarkup,
    selisihMarkup,
    items: items.length > 0 && !useTotalOverride ? items : undefined,
    catatan: catatan.trim() || undefined,
    updatedAt: new Date().toISOString(),
  });

  const handleSave = async () => {
    setErrorMsg('');
    setSaving(true);
    try {
      const saved = await api.saveRekeningKoranMarkup({
        idMitra,
        idTransaksi: txId,
        namaMitra,
        tanggal: txTanggal,
        jam: txJam || undefined,
        noNota: txNoNota || undefined,
        jenis: txJenis || undefined,
        namaProyek: namaProyek.trim() || undefined,
        buyerProyek: buyerProyek.trim() || undefined,
        uraian: txUraian,
        nominalAsli,
        nominalMarkup,
        items: items.length > 0 && !useTotalOverride ? items : undefined,
        catatan: catatan.trim() || undefined,
      });
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan catatan markup nota proyek');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    setErrorMsg('');
    setDeleting(true);
    try {
      await api.deleteRekeningKoranMarkup(idMitra, txId);
      onDeleted(txId);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menghapus tanda markup');
    } finally {
      setDeleting(false);
    }
  };

  const handlePreviewBuyerPdf = () => {
    downloadNotaMarkupBuyerPdf([buildDraftEntry()], {
      namaMitra,
      kodeMitra,
      profilPerusahaan,
    });
  };

  const handlePrintBuyer = () => {
    printNotaMarkupBuyer([buildDraftEntry()], {
      namaMitra,
      kodeMitra,
      profilPerusahaan,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full max-w-4xl rounded-2xl border border-zinc-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-amber-400 text-slate-950 shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black tracking-wide truncate">
                Markup Nota Proyek — Dual Pencatatan (Asli vs Markup)
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                {namaMitra} · {txNoNota} · {txTanggal}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Clarification Banner */}
          <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2.5 text-[11px] text-emerald-950 dark:text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong>Pencatatan Piutang Tetap Aman:</strong> Nominal{' '}
              <strong className="font-mono">{formatRupiah(nominalAsli)}</strong> (Harga Asli) tetap menjadi saldo piutang yang ditagihkan ke{' '}
              <strong>{namaMitra}</strong>. Harga Markup hanya disimpan terpisah untuk cetak/kirim nota ke <strong>buyer proyek</strong>.
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Dual Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/60 dark:bg-rose-950/30 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                1. Harga Asli Nota (Piutang)
              </div>
              <div className="text-lg font-black font-mono tabular-nums text-rose-900 dark:text-rose-200 mt-0.5">
                {formatRupiah(nominalAsli)}
              </div>
              <div className="text-[10px] text-rose-700/80 dark:text-rose-300/80">
                Tetap masuk buku piutang mitra
              </div>
            </div>

            <div className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/35 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                2. Harga Markup (Tagihan Buyer)
              </div>
              <div className="text-lg font-black font-mono tabular-nums text-amber-950 dark:text-amber-100 mt-0.5">
                {formatRupiah(nominalMarkup)}
              </div>
              <div className="text-[10px] text-amber-800/80 dark:text-amber-300/80">
                Nominal pada nota untuk buyer proyek
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Selisih Markup
              </div>
              <div
                className={`text-lg font-black font-mono tabular-nums mt-0.5 ${
                  selisihMarkup >= 0
                    ? 'text-emerald-800 dark:text-emerald-200'
                    : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                {selisihMarkup >= 0 ? '+' : ''}
                {formatRupiah(selisihMarkup)}
              </div>
              <div className="text-[10px] text-emerald-800/80 dark:text-emerald-300/80 font-mono">
                {persenMarkup >= 0 ? '+' : ''}
                {persenMarkup.toFixed(1)}% dari harga asli
              </div>
            </div>
          </div>

          {/* Info Proyek & Buyer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 mb-1">
                <Building2 className="w-3.5 h-3.5 inline mr-1 -mt-0.5 text-zinc-500" />
                Nama Proyek (Opsional)
              </label>
              <input
                type="text"
                value={namaProyek}
                onChange={(e) => setNamaProyek(e.target.value)}
                placeholder="cth: PROYEK PAGAR TEBAT"
                className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 mb-1">
                Kepada / Buyer Proyek (Tampil di Nota Markup)
              </label>
              <input
                type="text"
                value={buyerProyek}
                onChange={(e) => setBuyerProyek(e.target.value)}
                placeholder="cth: Pak Ahmad / Dinas / Buyer Proyek"
                className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
          </div>

          {/* Quick Bulk Helper */}
          <div className="rounded-xl border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/60 p-3 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[10px] font-bold text-zinc-600 dark:text-slate-300 mb-1">
                  Hitung Cepat (+% dari Harga Asli)
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={bulkPercent}
                    onChange={(e) => setBulkPercent(e.target.value)}
                    placeholder="cth: 10"
                    className="w-20 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={applyBulkPercent}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Percent className="w-3 h-3" />
                    <span>Terapkan</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-600 dark:text-slate-300 mb-1">
                  Tambah Cepat (+Rp {items.length > 0 && !useTotalOverride ? 'per satuan' : 'total'})
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={bulkAddRp}
                    onChange={(e) => setBulkAddRp(e.target.value)}
                    placeholder="cth: 5000"
                    className="w-24 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={applyBulkAddRp}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Terapkan</span>
                  </button>
                </div>
              </div>
            </div>

            {items.length > 0 && (
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-zinc-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useTotalOverride}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseTotalOverride(checked);
                    if (checked) {
                      setTotalMarkupInput(String(computedItemsTotal || nominalAsli));
                    }
                  }}
                  className="rounded border-zinc-300"
                />
                <span>Input langsung total markup (global)</span>
              </label>
            )}
          </div>

          {/* Items Editor OR Total Override */}
          {items.length > 0 && !useTotalOverride ? (
            <div className="border border-zinc-200 dark:border-slate-700 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-zinc-100 dark:bg-slate-800 text-[10px] uppercase tracking-wider text-zinc-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-3 text-left">Barang / Uraian</th>
                      <th className="py-2 px-2 text-right w-20">Qty</th>
                      <th className="py-2 px-2.5 text-right bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200">
                        Harga Asli
                      </th>
                      <th className="py-2 px-2.5 text-right bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 w-36">
                        Harga Markup
                      </th>
                      <th className="py-2 px-2.5 text-right bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">
                        Subtotal Markup
                      </th>
                      <th className="py-2 px-2.5 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80">
                    {items.map((it, idx) => {
                      const diff = Math.round(it.subtotalMarkup - it.subtotalAsli);
                      return (
                        <tr key={`${it.nama}-${idx}`} className="bg-white dark:bg-slate-900">
                          <td className="py-2 px-3 font-semibold text-zinc-900 dark:text-slate-100">
                            {it.nama}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-zinc-700 dark:text-slate-300 whitespace-nowrap">
                            {it.qty.toLocaleString('id-ID', { maximumFractionDigits: 2 })}{' '}
                            <span className="text-[10px] text-zinc-400">{it.satuan}</span>
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-rose-800 dark:text-rose-300 bg-rose-50/30 dark:bg-rose-950/15 whitespace-nowrap">
                            <div>{formatRupiah(it.hargaAsli)}</div>
                            <div className="text-[9px] text-rose-700/70">
                              Sub: {formatRupiah(it.subtotalAsli)}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 bg-amber-50/40 dark:bg-amber-950/15">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={it.hargaMarkup ? it.hargaMarkup.toLocaleString('id-ID') : '0'}
                              onChange={(e) => updateItemHargaMarkup(idx, e.target.value)}
                              className="w-full px-2 py-1 text-right font-mono tabular-nums font-bold text-xs rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-950 dark:text-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
                            />
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-amber-950 dark:text-amber-100 bg-amber-50/40 dark:bg-amber-950/15 whitespace-nowrap">
                            {formatRupiah(it.subtotalMarkup)}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                              diff >= 0
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {diff >= 0 ? '+' : ''}
                            {formatRupiah(diff)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-2">
              <div className="text-xs font-bold text-zinc-800 dark:text-slate-100">
                Uraian Nota: <span className="font-normal">{txUraian}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-rose-800 dark:text-rose-300 mb-1">
                    Harga Asli Nota (Terkunci / Piutang)
                  </label>
                  <div className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 font-mono font-black text-sm text-rose-900 dark:text-rose-200">
                    {formatRupiah(nominalAsli)}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-200 mb-1">
                    Total Harga Markup (Untuk Buyer Proyek)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      totalMarkupInput
                        ? (parseRupiahInput(totalMarkupInput) || 0).toLocaleString('id-ID')
                        : ''
                    }
                    onChange={(e) => setTotalMarkupInput(e.target.value)}
                    placeholder="Masukkan total tagihan ke buyer..."
                    className="w-full px-3 py-2 rounded-lg border border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-800 font-mono font-black text-sm text-amber-950 dark:text-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Catatan */}
          <div>
            <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 mb-1">
              Catatan Tambahan (Opsional)
            </label>
            <input
              type="text"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="cth: Nota ditagihkan ke buyer proyek akhir bulan"
              className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-zinc-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 bg-zinc-50 dark:bg-slate-800/80 border-t border-zinc-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {existing && (
              <button
                type="button"
                disabled={deleting || saving}
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-600 hover:text-white border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'Menghapus...' : 'Hapus Markup'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePreviewBuyerPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 border border-zinc-300 dark:border-slate-600 cursor-pointer"
              title="Download PDF versi BUYER (hanya harga markup, harga asli tidak ditampilkan)"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>PDF Buyer</span>
            </button>
            <button
              type="button"
              onClick={handlePrintBuyer}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 border border-zinc-300 dark:border-slate-600 cursor-pointer"
              title="Cetak nota versi BUYER (hanya harga markup, harga asli tidak ditampilkan)"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Buyer</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-bold text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving || deleting}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-black text-slate-950 bg-amber-400 hover:bg-amber-500 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Markup'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
