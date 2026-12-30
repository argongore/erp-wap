import React, { useMemo, useState } from 'react';
import {
  Tag,
  Plus,
  Search,
  FileDown,
  Printer,
  FileSpreadsheet,
  Pencil,
  Trash2,
  CheckSquare,
  Square,
  Eye,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ProfilPerusahaan,
  RekeningKoranHistoryItem,
  RekeningKoranMarkupEntry,
} from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';
import {
  downloadNotaMarkupBuyerPdf,
  downloadRekapMarkupInternalPdf,
  exportRekapMarkupInternalXlsx,
  printNotaMarkupBuyer,
} from '../../utils/exportNotaProyekMarkup.ts';

interface PanelNotaProyekMarkupProps {
  idMitra: string;
  namaMitra: string;
  kodeMitra?: string;
  profilPerusahaan?: ProfilPerusahaan | null;
  markupList: RekeningKoranMarkupEntry[];
  allCandidateRows: RekeningKoranHistoryItem[];
  onOpenMarkupEditor: (
    row: RekeningKoranHistoryItem | null,
    existing?: RekeningKoranMarkupEntry | null
  ) => void;
  onDeleteMarkup: (idTransaksi: string) => Promise<void>;
}

export const PanelNotaProyekMarkup: React.FC<PanelNotaProyekMarkupProps> = ({
  namaMitra,
  kodeMitra,
  profilPerusahaan,
  markupList,
  allCandidateRows,
  onOpenMarkupEditor,
  onDeleteMarkup,
}) => {
  const [viewSection, setViewSection] = useState<'DUAL_INTERNAL' | 'BUYER_ONLY'>('DUAL_INTERNAL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [buyerOverride, setBuyerOverride] = useState('');
  const [proyekOverride, setProyekOverride] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const markupByTxId = useMemo(() => {
    const m = new Map<string, RekeningKoranMarkupEntry>();
    for (const e of markupList) m.set(e.idTransaksi, e);
    return m;
  }, [markupList]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return markupList;
    return markupList.filter((e) =>
      `${e.noNota || ''} ${e.idTransaksi} ${e.namaProyek || ''} ${e.buyerProyek || ''} ${e.uraian || ''} ${e.tanggal}`
        .toLowerCase()
        .includes(q)
    );
  }, [markupList, searchQuery]);

  const totals = useMemo(() => {
    let asli = 0;
    let markup = 0;
    for (const e of filteredList) {
      asli += Math.round(Number(e.nominalAsli) || 0);
      markup += Math.round(Number(e.nominalMarkup) || 0);
    }
    return { asli, markup, selisih: markup - asli };
  }, [filteredList]);

  const selectedEntries = useMemo(() => {
    const picked = filteredList.filter((e) => selectedIds[e.idTransaksi]);
    return picked.length > 0 ? picked : filteredList;
  }, [filteredList, selectedIds]);

  const allChecked =
    filteredList.length > 0 && filteredList.every((e) => selectedIds[e.idTransaksi]);

  const toggleAll = () => {
    if (allChecked) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const e of filteredList) next[e.idTransaksi] = true;
      setSelectedIds(next);
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const candidateRows = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return allCandidateRows.filter((r) => {
      const hasAmount = (Number(r.debet) || 0) > 0 || (Number(r.nominalTransaksi) || 0) > 0;
      if (!hasAmount || r.isRekapKasbonBulanan) return false;
      if (!q) return true;
      const itemsText = (r.itemsDetail || []).map((it) => it.nama).join(' ');
      return `${r.id} ${r.noNotaLalu || ''} ${r.noNotaToko || ''} ${r.tanggal} ${r.jenis} ${r.keterangan} ${r.catatanTransaksi || ''} ${itemsText}`
        .toLowerCase()
        .includes(q);
    });
  }, [allCandidateRows, pickerSearch]);

  const exportMeta = {
    namaMitra,
    kodeMitra,
    profilPerusahaan,
    buyerOverride: buyerOverride.trim() || undefined,
    judulProyekOverride: proyekOverride.trim() || undefined,
  };

  const handleDelete = async (idTransaksi: string) => {
    setDeletingId(idTransaksi);
    try {
      await onDeleteMarkup(idTransaksi);
      setSelectedIds((prev) => {
        const next = { ...prev };
        delete next[idTransaksi];
        return next;
      });
    } finally {
      setDeletingId(null);
    }
  };

  const rowMapById = useMemo(() => {
    const m = new Map<string, RekeningKoranHistoryItem>();
    for (const r of allCandidateRows) m.set(r.id, r);
    return m;
  }, [allCandidateRows]);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-300 dark:border-slate-700 shadow-2xs overflow-hidden">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-amber-400 text-slate-950 shrink-0 mt-0.5">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-black uppercase tracking-wide">
              Nota Proyek — Dual Pencatatan (Harga Asli vs Harga Markup)
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Satu nama mitra (<strong className="text-white">{namaMitra}</strong>) · Harga{' '}
              <strong className="text-rose-300">Asli</strong> tetap masuk piutang yang ditagihkan, harga{' '}
              <strong className="text-amber-300">Markup</strong> khusus untuk cetak/kirim nota ke buyer proyek.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setPickerSearch('');
            setPickerOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-black transition-colors cursor-pointer shrink-0 shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Pilih Nota untuk di-Markup</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="p-4 bg-zinc-50 dark:bg-slate-800/50 border-b border-zinc-200 dark:border-slate-700 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Total Harga Asli (Masuk Piutang)</span>
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-rose-900 dark:text-rose-200 mt-1">
              {viewSection === 'BUYER_ONLY' ? '— (Disembunyikan)' : formatRupiah(totals.asli)}
            </div>
            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
              {filteredList.length} nota · Tercatat di buku piutang mitra
            </div>
          </div>

          <div className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-white dark:bg-slate-900 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Total Harga Markup (Tagihan Buyer)
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-amber-950 dark:text-amber-200 mt-1">
              {formatRupiah(totals.markup)}
            </div>
            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
              Total nota yang ditagihkan ke buyer proyek
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              Selisih Markup
            </div>
            <div
              className={`text-lg font-black font-mono tabular-nums mt-1 ${
                totals.selisih >= 0
                  ? 'text-emerald-800 dark:text-emerald-200'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {viewSection === 'BUYER_ONLY'
                ? '— (Disembunyikan)'
                : `${totals.selisih >= 0 ? '+' : ''}${formatRupiah(totals.selisih)}`}
            </div>
            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
              Selisih harga markup terhadap harga asli
            </div>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewSection('DUAL_INTERNAL')}
                className={`px-3 py-1.5 rounded-md font-bold cursor-pointer transition-colors ${
                  viewSection === 'DUAL_INTERNAL'
                    ? 'bg-slate-900 text-white'
                    : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900'
                }`}
              >
                Internal: Asli vs Markup
              </button>
              <button
                type="button"
                onClick={() => setViewSection('BUYER_ONLY')}
                className={`px-3 py-1.5 rounded-md font-bold cursor-pointer transition-colors flex items-center gap-1 ${
                  viewSection === 'BUYER_ONLY'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Versi Buyer (Markup Saja)</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari no nota / proyek / buyer..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 w-56"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {viewSection === 'DUAL_INTERNAL' && (
              <>
                <button
                  type="button"
                  disabled={filteredList.length === 0}
                  onClick={() => downloadRekapMarkupInternalPdf(selectedEntries, exportMeta)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-900 text-white disabled:opacity-40 cursor-pointer"
                  title="Unduh rekap perbandingan internal (Asli vs Markup)"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>PDF Rekap Asli vs Markup</span>
                </button>
                <button
                  type="button"
                  disabled={filteredList.length === 0}
                  onClick={() => exportRekapMarkupInternalXlsx(selectedEntries, exportMeta)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 cursor-pointer"
                  title="Unduh Excel perbandingan internal (2 sheet)"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel Internal</span>
                </button>
              </>
            )}

            <button
              type="button"
              disabled={selectedEntries.length === 0}
              onClick={() => downloadNotaMarkupBuyerPdf(selectedEntries, exportMeta)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 disabled:opacity-40 cursor-pointer"
              title="Unduh PDF nota tagihan BUYER PROYEK (hanya harga markup)"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>
                PDF Nota Buyer (
                {Object.values(selectedIds).some(Boolean)
                  ? `${selectedEntries.length} dipilih`
                  : 'Semua'}
                )
              </span>
            </button>
            <button
              type="button"
              disabled={selectedEntries.length === 0}
              onClick={() => printNotaMarkupBuyer(selectedEntries, exportMeta)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-sky-700 hover:bg-sky-800 text-white disabled:opacity-40 cursor-pointer"
              title="Cetak nota tagihan BUYER PROYEK (hanya harga markup)"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Nota Buyer</span>
            </button>
          </div>
        </div>

        {/* Optional buyer/project header override for combined invoice */}
        {markupList.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] pt-1">
            <span className="font-bold text-zinc-600 dark:text-slate-300">
              Header Nota Gabungan Buyer (Opsional):
            </span>
            <input
              type="text"
              value={buyerOverride}
              onChange={(e) => setBuyerOverride(e.target.value)}
              placeholder="Kepada / Buyer Proyek..."
              className="px-2.5 py-1 text-[11px] rounded-md border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 w-48"
            />
            <input
              type="text"
              value={proyekOverride}
              onChange={(e) => setProyekOverride(e.target.value)}
              placeholder="Judul / Nama Proyek..."
              className="px-2.5 py-1 text-[11px] rounded-md border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 w-52"
            />
          </div>
        )}
      </div>

      {/* Table */}
      {filteredList.length === 0 ? (
        <div className="p-10 text-center space-y-2.5">
          <Tag className="w-9 h-9 text-amber-500/70 mx-auto" />
          <div className="text-sm font-bold text-zinc-800 dark:text-slate-100">
            Belum ada nota proyek yang di-markup untuk {namaMitra}
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400 max-w-md mx-auto">
            Klik <strong>Pilih Nota untuk di-Markup</strong> di atas atau tombol <strong>Markup</strong> pada baris transaksi di tab Rekening Koran Aktif / History untuk mencatat harga markup terpisah dari piutang asli.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
              <tr>
                <th className="py-2.5 px-2.5 text-center w-9">
                  <button
                    type="button"
                    onClick={toggleAll}
                    className="cursor-pointer inline-flex items-center justify-center"
                    title="Pilih semua nota"
                  >
                    {allChecked ? (
                      <CheckSquare className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-2.5 text-left">Tanggal / Nota</th>
                <th className="py-2.5 px-2.5 text-left">Proyek &amp; Buyer</th>
                <th className="py-2.5 px-2.5 text-left">Uraian Barang</th>
                {viewSection === 'DUAL_INTERNAL' && (
                  <th className="py-2.5 px-3 text-right bg-rose-950/60">
                    Harga Asli (Piutang)
                  </th>
                )}
                <th className="py-2.5 px-3 text-right bg-amber-900/60">
                  Harga Markup (Buyer)
                </th>
                {viewSection === 'DUAL_INTERNAL' && (
                  <th className="py-2.5 px-3 text-right bg-emerald-950/60">Selisih</th>
                )}
                <th className="py-2.5 px-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80">
              {filteredList.map((e) => {
                const checked = Boolean(selectedIds[e.idTransaksi]);
                const origRow = rowMapById.get(e.idTransaksi) || null;
                return (
                  <tr
                    key={e.key}
                    className={`${
                      checked
                        ? 'bg-amber-50/70 dark:bg-amber-950/30'
                        : 'bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800/50'
                    } align-top`}
                  >
                    <td className="py-2.5 px-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => toggleOne(e.idTransaksi)}
                        className="cursor-pointer inline-flex items-center justify-center"
                      >
                        {checked ? (
                          <CheckSquare className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-zinc-400" />
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                        {e.tanggal}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400">
                        {e.noNota || e.idTransaksi}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold text-zinc-900 dark:text-slate-100">
                        {e.namaProyek || '-'}
                      </div>
                      <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                        Buyer: {e.buyerProyek || '-'}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 max-w-xs">
                      <div className="font-medium text-zinc-800 dark:text-slate-100 line-clamp-2">
                        {e.uraian}
                      </div>
                      {e.items && e.items.length > 0 && (
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5">
                          {e.items.length} item dirinci per satuan
                        </div>
                      )}
                      {e.catatan && (
                        <div className="text-[10px] text-amber-800 dark:text-amber-300 mt-0.5">
                          Ket: {e.catatan}
                        </div>
                      )}
                    </td>
                    {viewSection === 'DUAL_INTERNAL' && (
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-rose-800 dark:text-rose-300 bg-rose-50/30 dark:bg-rose-950/15 whitespace-nowrap">
                        {formatRupiah(e.nominalAsli)}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-black text-amber-950 dark:text-amber-100 bg-amber-50/40 dark:bg-amber-950/15 whitespace-nowrap">
                      {formatRupiah(e.nominalMarkup)}
                    </td>
                    {viewSection === 'DUAL_INTERNAL' && (
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap bg-emerald-50/30 dark:bg-emerald-950/15 ${
                          e.selisihMarkup >= 0
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {e.selisihMarkup >= 0 ? '+' : ''}
                        {formatRupiah(e.selisihMarkup)}
                      </td>
                    )}
                    <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => downloadNotaMarkupBuyerPdf([e], exportMeta)}
                          className="p-1.5 rounded border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-500 hover:text-slate-950 cursor-pointer"
                          title="Download PDF nota buyer (hanya harga markup)"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => printNotaMarkupBuyer([e], exportMeta)}
                          className="p-1.5 rounded border border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-600 hover:text-white cursor-pointer"
                          title="Cetak nota buyer (hanya harga markup)"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenMarkupEditor(origRow, e)}
                          className="p-1.5 rounded border border-zinc-300 dark:border-slate-600 text-zinc-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-900 hover:text-white cursor-pointer"
                          title="Edit harga markup nota ini"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === e.idTransaksi}
                          onClick={() => handleDelete(e.idTransaksi)}
                          className="p-1.5 rounded border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 hover:text-white cursor-pointer disabled:opacity-50"
                          title="Hapus tanda markup (transaksi asli tetap aman)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Picker Modal: Choose notes from mitra statement to mark up */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-3xl rounded-2xl border border-zinc-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black">Pilih Nota untuk Di-Markup — {namaMitra}</h4>
                <p className="text-[11px] text-slate-300">
                  Klik nota proyek di bawah untuk mengisi harga markup terpisah (piutang asli tidak berubah).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-zinc-200 dark:border-slate-700">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Cari tanggal, nomor nota, nama barang, atau keterangan..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-slate-600 bg-zinc-50 dark:bg-slate-800 text-zinc-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="overflow-y-auto divide-y divide-zinc-200 dark:divide-slate-700/80">
              {candidateRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-500">
                  Tidak ada nota yang cocok dengan pencarian.
                </div>
              ) : (
                candidateRows.map((r) => {
                  const existing = markupByTxId.get(r.id);
                  const nom = Math.round(Number(r.debet) || Number(r.nominalTransaksi) || 0);
                  const uraian =
                    r.itemsDetail && r.itemsDetail.length > 0
                      ? r.itemsDetail.map((it) => it.nama).join(', ')
                      : r.catatanTransaksi || r.keterangan || r.jenis;
                  return (
                    <div
                      key={r.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-amber-50/40 dark:hover:bg-amber-950/20"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-[11px] text-zinc-900 dark:text-slate-100">
                            {r.tanggal}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500">
                            {r.noNotaLalu || r.noNotaToko || r.id}
                          </span>
                          {existing && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-200 dark:bg-amber-900/70 text-amber-950 dark:text-amber-100 text-[9px] font-bold">
                              Sudah Markup: {formatRupiah(existing.nominalMarkup)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-700 dark:text-slate-200 truncate mt-0.5">
                          {uraian}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono font-bold text-xs text-rose-800 dark:text-rose-300">
                          {formatRupiah(nom)}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPickerOpen(false);
                            onOpenMarkupEditor(r, existing || null);
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                            existing
                              ? 'bg-amber-400 hover:bg-amber-500 text-slate-950'
                              : 'bg-slate-900 hover:bg-slate-800 text-white'
                          }`}
                        >
                          <Tag className="w-3 h-3" />
                          <span>{existing ? 'Edit' : 'Markup'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
