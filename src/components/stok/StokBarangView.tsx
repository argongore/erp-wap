import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  AlertCircle,
  Tag,
  Save,
  Search,
  ClipboardCheck,
  Layers,
  List,
  ChevronDown,
  ChevronRight,
  FolderOpen,
} from 'lucide-react';
import { StokBarang, Produk, isProdukTanpaStok } from '../../server/types.ts';
import { formatTanggalIndo, formatRupiah } from '../../utils/format.ts';
import { api } from '../../api/client.ts';

interface Props {
  stokList: StokBarang[];
  produkList?: Produk[];
  onRefresh: () => void;
  onNavigateToAuditStok?: () => void;
}

const getCategoryBadgeTone = (kat: string): string => {
  switch (kat.toUpperCase()) {
    case 'PUPUK':
      return 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'BERAS':
      return 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'MATERIAL':
      return 'bg-slate-200 dark:bg-slate-700/60 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600';
    case 'BBM':
      return 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    case 'ALAT':
      return 'bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'OKUSSA':
      return 'bg-violet-100 dark:bg-violet-900/40 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800';
    default:
      return 'bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-300 border-zinc-200 dark:border-slate-700';
  }
};

export const StokBarangView: React.FC<Props> = ({
  stokList,
  produkList = [],
  onRefresh,
  onNavigateToAuditStok,
}) => {
  const [selectedItem, setSelectedItem] = useState<StokBarang | null>(null);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustType, setAdjustType] = useState<'MASUK' | 'KELUAR'>('MASUK');

  // Flexible Price & Category Edit Modal State
  const [editingPriceItem, setEditingPriceItem] = useState<{
    kode: string;
    nama: string;
    kategori: string;
    satuan: string;
    hargaJual: number;
    hargaBeli: number;
    hargaKhususRekanan: number;
    minimum: number;
    isAlatJasa?: boolean;
  } | null>(null);
  const [formNama, setFormNama] = useState<string>('');
  const [formKategori, setFormKategori] = useState<string>('');
  const [formSatuan, setFormSatuan] = useState<string>('');
  const [formHargaJual, setFormHargaJual] = useState<string>('');
  const [formHargaBeli, setFormHargaBeli] = useState<string>('');
  const [formHargaRekanan, setFormHargaRekanan] = useState<string>('');
  const [formMinimum, setFormMinimum] = useState<string>('');
  const [savingPrice, setSavingPrice] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKategori, setSelectedKategori] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'GROUPED' | 'FLAT'>('GROUPED');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // Map product pricing for fast lookup
  const productMap = useMemo(() => {
    const map = new Map<string, Produk>();
    for (const p of produkList) {
      map.set(p.kode, p);
    }
    return map;
  }, [produkList]);

  const resolveKategori = (item: StokBarang): string => {
    const prod = productMap.get(item.kode);
    const raw = prod?.kategori || item.kategori || 'LAINNYA';
    return String(raw).trim().toUpperCase() || 'LAINNYA';
  };

  // Ringkasan klasifikasi kategori dari seluruh stok
  const categoryStats = useMemo(() => {
    const map = new Map<
      string,
      {
        kategori: string;
        count: number;
        minusCount: number;
        lowCount: number;
        tanpaStokCount: number;
        totalNilaiHpp: number;
      }
    >();

    for (const item of stokList) {
      const kat = resolveKategori(item);
      const prod = productMap.get(item.kode);
      const isAlatJasa = Boolean(item.tanpaStok || isProdukTanpaStok(prod || item));
      const isMinus = !isAlatJasa && item.stok < 0;
      const isLow = !isAlatJasa && !isMinus && item.stok <= item.minimum;
      const hb = prod?.hargaBeli || 0;
      const nilaiHpp = !isAlatJasa && item.stok > 0 ? Math.round(item.stok * hb) : 0;

      const cur = map.get(kat) || {
        kategori: kat,
        count: 0,
        minusCount: 0,
        lowCount: 0,
        tanpaStokCount: 0,
        totalNilaiHpp: 0,
      };
      cur.count += 1;
      if (isMinus) cur.minusCount += 1;
      if (isLow) cur.lowCount += 1;
      if (isAlatJasa) cur.tanpaStokCount += 1;
      cur.totalNilaiHpp += nilaiHpp;
      map.set(kat, cur);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.kategori === 'LAINNYA') return 1;
      if (b.kategori === 'LAINNYA') return -1;
      return a.kategori.localeCompare(b.kategori);
    });
  }, [stokList, productMap]);

  const allCategoryNames = useMemo(() => {
    const set = new Set<string>(categoryStats.map((c) => c.kategori));
    for (const p of produkList) {
      const k = String(p.kategori || '').trim().toUpperCase();
      if (k) set.add(k);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [categoryStats, produkList]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);

    const val = Number(adjustQty);
    if (!val || val <= 0) {
      setErrorMsg('Qty penyesuaian harus lebih dari 0');
      setSubmitting(false);
      return;
    }

    const delta = adjustType === 'MASUK' ? val : -val;

    try {
      await api.adjustStok({
        kode: selectedItem.kode,
        penyesuaianQty: delta,
        alasan: `${adjustType === 'MASUK' ? 'Stok Masuk Fisik' : 'Stok Keluar / Susut'} - ${adjustReason || 'Penyesuaian Opname'}`,
      });
      setSuccessMsg(`Stok ${selectedItem.namaProduk} berhasil disesuaikan (${delta > 0 ? '+' : ''}${delta})`);
      setSelectedItem(null);
      setAdjustQty('');
      setAdjustReason('');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyesuaikan stok');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenPriceModal = (item: StokBarang) => {
    const prod = productMap.get(item.kode);
    const isAlatJasa = Boolean(item.tanpaStok || isProdukTanpaStok(prod || item));
    const hargaJual = prod?.hargaJual || 0;
    const hargaBeli = prod?.hargaBeli || 0;
    const hargaKhususRekanan = prod?.hargaKhususRekanan || hargaJual;
    const minimum = isAlatJasa ? 0 : item.minimum || 5;
    const kategori = resolveKategori(item);

    setEditingPriceItem({
      kode: item.kode,
      nama: prod?.nama || item.namaProduk,
      kategori,
      satuan: prod?.satuan || item.satuan,
      hargaJual,
      hargaBeli,
      hargaKhususRekanan,
      minimum,
      isAlatJasa,
    });
    setFormNama(prod?.nama || item.namaProduk);
    setFormKategori(kategori);
    setFormSatuan(prod?.satuan || item.satuan);
    setFormHargaJual(String(hargaJual));
    setFormHargaBeli(String(hargaBeli));
    setFormHargaRekanan(String(hargaKhususRekanan));
    setFormMinimum(String(minimum));
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPriceItem) return;

    const namaClean = formNama.trim();
    if (!namaClean) {
      setErrorMsg('Nama produk tidak boleh kosong');
      return;
    }

    const hj = Number(formHargaJual);
    const hb = Number(formHargaBeli);
    const hr = Number(formHargaRekanan);
    const min = Number(formMinimum);
    const katClean = formKategori.trim().toUpperCase() || editingPriceItem.kategori || 'LAINNYA';

    if (isNaN(hj) || hj < 0) {
      setErrorMsg('Harga jual kasir harus angka valid (minimal Rp 0).');
      return;
    }

    setSavingPrice(true);
    setErrorMsg('');
    try {
      await api.updateProduk(editingPriceItem.kode, {
        nama: namaClean,
        kategori: katClean,
        satuan: formSatuan.trim() || editingPriceItem.satuan,
        hargaJual: hj,
        hargaBeli: hb >= 0 ? hb : 0,
        hargaKhususRekanan: hr >= 0 ? hr : hj,
        minimum: editingPriceItem.isAlatJasa ? 0 : min >= 0 ? min : 5,
      });

      setSuccessMsg(`Data produk "${namaClean}" [${katClean}] berhasil diperbarui!`);
      setEditingPriceItem(null);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memperbarui data produk');
    } finally {
      setSavingPrice(false);
    }
  };

  const filteredStok = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stokList.filter((s) => {
      const kat = resolveKategori(s);
      if (selectedKategori !== 'ALL' && kat !== selectedKategori) return false;
      if (!q) return true;
      return (
        s.namaProduk.toLowerCase().includes(q) ||
        s.kode.toLowerCase().includes(q) ||
        kat.toLowerCase().includes(q)
      );
    });
  }, [stokList, searchQuery, selectedKategori, productMap]);

  const groupedByKategori = useMemo(() => {
    const groups = new Map<string, StokBarang[]>();
    for (const item of filteredStok) {
      const kat = resolveKategori(item);
      const list = groups.get(kat) || [];
      list.push(item);
      groups.set(kat, list);
    }
    return Array.from(groups.entries())
      .map(([kategori, items]) => {
        let minusCount = 0;
        let lowCount = 0;
        let totalNilaiHpp = 0;
        let semuaTanpaStok = items.length > 0;
        for (const it of items) {
          const prod = productMap.get(it.kode);
          const isAlatJasa = Boolean(it.tanpaStok || isProdukTanpaStok(prod || it));
          if (!isAlatJasa) {
            semuaTanpaStok = false;
            if (it.stok < 0) minusCount += 1;
            else if (it.stok <= it.minimum) lowCount += 1;
            if (it.stok > 0) totalNilaiHpp += Math.round(it.stok * (prod?.hargaBeli || 0));
          }
        }
        return {
          kategori,
          items: items.sort((a, b) => a.namaProduk.localeCompare(b.namaProduk)),
          minusCount,
          lowCount,
          totalNilaiHpp,
          semuaTanpaStok,
        };
      })
      .sort((a, b) => {
        if (a.kategori === 'LAINNYA') return 1;
        if (b.kategori === 'LAINNYA') return -1;
        return a.kategori.localeCompare(b.kategori);
      });
  }, [filteredStok, productMap]);

  const toggleCollapseCategory = (kat: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [kat]: !prev[kat] }));
  };

  const renderStokRow = (item: StokBarang, showKategoriCol: boolean) => {
    const prod = productMap.get(item.kode);
    const kat = resolveKategori(item);
    const isAlatJasa = Boolean(item.tanpaStok || isProdukTanpaStok(prod || item));
    const isMinus = !isAlatJasa && item.stok < 0;
    const isLow = !isAlatJasa && !isMinus && item.stok <= item.minimum;
    const hj = prod?.hargaJual || 0;
    const hb = prod?.hargaBeli || 0;

    return (
      <tr
        key={item.kode}
        className={`hover:bg-zinc-50/80 dark:hover:bg-slate-800/80 transition-colors ${
          isMinus ? 'bg-rose-50/40 dark:bg-rose-950/40' : isLow ? 'bg-amber-50/30 dark:bg-amber-950/40' : ''
        }`}
      >
        <td className="py-3 px-4 font-mono font-bold text-zinc-900 dark:text-slate-100">{item.kode}</td>
        {showKategoriCol && (
          <td className="py-3 px-4">
            <span
              className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${getCategoryBadgeTone(
                kat
              )}`}
            >
              {kat}
            </span>
          </td>
        )}
        <td className="py-3 px-4 font-semibold text-zinc-900 dark:text-slate-100">{item.namaProduk}</td>
        <td className="py-3 px-4 text-center text-zinc-600 dark:text-slate-300">{item.satuan}</td>
        <td className="py-3 px-4 text-right font-bold text-sm">
          {isAlatJasa ? (
            <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">Tanpa Stok</span>
          ) : (
            <span
              className={
                isMinus
                  ? 'text-rose-700 dark:text-rose-300 font-mono tabular-nums'
                  : isLow
                  ? 'text-amber-700 dark:text-amber-300 font-mono tabular-nums'
                  : 'text-zinc-900 dark:text-slate-100 font-mono tabular-nums'
              }
            >
              {item.stok.toLocaleString('id-ID')}
            </span>
          )}
        </td>
        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
          {formatRupiah(hj)}
        </td>
        <td className="py-3 px-4 text-right font-mono text-zinc-500 dark:text-slate-400 whitespace-nowrap">
          {formatRupiah(hb)}
        </td>
        <td className="py-3 px-4 text-center">
          {isAlatJasa ? (
            <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap">
              TANPA STOK
            </span>
          ) : isMinus ? (
            <span className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700/80">
              <AlertTriangle className="w-3 h-3" />
              <span>MINUS (KURANG)</span>
            </span>
          ) : isLow ? (
            <span className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
              <AlertTriangle className="w-3 h-3" />
              <span>MENIPIS</span>
            </span>
          ) : (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300">
              AMAN
            </span>
          )}
        </td>
        <td className="py-3 px-4 text-center text-[11px] text-zinc-500 dark:text-slate-400 whitespace-nowrap">
          {formatTanggalIndo(item.updateTerakhir)}
        </td>
        <td className="py-3 px-4 text-center whitespace-nowrap">
          <div className="flex items-center justify-center space-x-1.5">
            <button
              type="button"
              onClick={() => handleOpenPriceModal(item)}
              className="flex items-center space-x-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded border border-emerald-200 dark:border-emerald-800/70 transition-colors cursor-pointer shadow-2xs"
              title="Edit nama, kategori, satuan, harga jual, harga rekanan, dan HPP produk ini"
            >
              <Tag className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>Edit Produk</span>
            </button>
            {!isAlatJasa && (
              <button
                type="button"
                onClick={() => {
                  setSelectedItem(item);
                  setErrorMsg('');
                  setSuccessMsg('');
                  setAdjustQty('');
                  setAdjustReason('');
                }}
                className="flex items-center space-x-1 px-2 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/60 rounded border border-teal-200 dark:border-teal-800/70 transition-colors cursor-pointer shadow-2xs"
                title="Koreksi jumlah stok fisik"
              >
                <ArrowUpDown className="w-3 h-3" />
                <span>Koreksi</span>
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">
              Stok Barang Toko &amp; Harga Fleksibel
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-700/80">
              {categoryStats.length} KATEGORI
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
            Klasifikasi stok fisik gudang berdasarkan kategori produk, batasan minimum, serta kontrol harga jual kasir
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onNavigateToAuditStok && (
            <button
              type="button"
              onClick={onNavigateToAuditStok}
              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800/70 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Audit Stok &amp; Cek Riil</span>
            </button>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Cari barang, kode, atau kategori..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-200 dark:border-slate-700/80 rounded-lg focus:ring-1 focus:ring-teal-500"
            />
          </div>
        </div>
      </div>

      {/* Bar Klasifikasi Kategori + Toggle Mode Tampilan */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-slate-200">
            <FolderOpen className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Klasifikasi Kategori Produk</span>
            <span className="text-[11px] font-normal text-zinc-500 dark:text-slate-400">
              ({filteredStok.length} dari {stokList.length} item tampil)
            </span>
          </div>

          <div className="inline-flex items-center bg-zinc-100 dark:bg-slate-800 p-0.5 rounded-lg border border-zinc-200 dark:border-slate-700 self-start sm:self-auto text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('GROUPED')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                viewMode === 'GROUPED'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-2xs'
                  : 'text-zinc-600 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Per Kategori</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('FLAT')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                viewMode === 'FLAT'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-2xs'
                  : 'text-zinc-600 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-slate-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Tabel Gabungan</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSelectedKategori('ALL')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer border ${
              selectedKategori === 'ALL'
                ? 'bg-zinc-900 dark:bg-teal-700 text-white border-zinc-900 dark:border-teal-700 shadow-2xs'
                : 'bg-zinc-50 dark:bg-slate-800 text-zinc-700 dark:text-slate-300 border-zinc-200 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-700'
            }`}
          >
            Semua Kategori ({stokList.length})
          </button>

          {categoryStats.map((cat) => {
            const active = selectedKategori === cat.kategori;
            return (
              <button
                key={cat.kategori}
                type="button"
                onClick={() => setSelectedKategori(cat.kategori)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer border ${
                  active
                    ? 'bg-teal-800 text-white border-teal-800 shadow-2xs'
                    : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border-zinc-200 dark:border-slate-700 hover:bg-zinc-50 dark:hover:bg-slate-800'
                }`}
              >
                <span>{cat.kategori}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300'
                  }`}
                >
                  {cat.count}
                </span>
                {cat.minusCount > 0 && (
                  <span
                    className="w-2 h-2 rounded-full bg-rose-500"
                    title={`${cat.minusCount} barang stok minus`}
                  />
                )}
                {cat.minusCount === 0 && cat.lowCount > 0 && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500"
                    title={`${cat.lowCount} barang stok menipis`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-xs text-emerald-800 dark:text-emerald-300 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tampilan 1: Dikelompokkan per Kategori */}
      {viewMode === 'GROUPED' ? (
        groupedByKategori.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 py-10 text-center text-xs text-zinc-400">
            Tidak ada produk ditemukan untuk pencarian / kategori ini
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByKategori.map((grp) => {
              const isCollapsed = Boolean(collapsedCategories[grp.kategori]);
              return (
                <div
                  key={grp.kategori}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleCollapseCategory(grp.kategori)}
                    className="w-full px-4 py-3 bg-zinc-50 dark:bg-slate-800/70 border-b border-zinc-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-zinc-100/80 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-zinc-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-zinc-500" />
                      )}
                      <span
                        className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded border ${getCategoryBadgeTone(
                          grp.kategori
                        )}`}
                      >
                        {grp.kategori}
                      </span>
                      <span className="text-xs font-bold text-zinc-700 dark:text-slate-200">
                        {grp.items.length} Produk
                      </span>
                      {grp.minusCount > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          {grp.minusCount} Minus
                        </span>
                      )}
                      {grp.lowCount > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          {grp.lowCount} Menipis
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-zinc-600 dark:text-slate-300 font-medium">
                      {grp.semuaTanpaStok ? (
                        <span className="text-sky-700 dark:text-sky-300 font-semibold">
                          Kategori Jasa / Sewa (Tanpa Stok Fisik)
                        </span>
                      ) : (
                        <span>
                          Estimasi Nilai Stok (HPP):{' '}
                          <strong className="font-mono text-zinc-900 dark:text-slate-100">
                            {formatRupiah(grp.totalNilaiHpp)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-zinc-50/60 dark:bg-slate-800/40 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                          <tr>
                            <th className="py-2.5 px-4">KODE</th>
                            <th className="py-2.5 px-4">NAMA PRODUK</th>
                            <th className="py-2.5 px-4 text-center">SATUAN</th>
                            <th className="py-2.5 px-4 text-right">STOK FISIK</th>
                            <th className="py-2.5 px-4 text-right">HARGA JUAL KASIR</th>
                            <th className="py-2.5 px-4 text-right">HARGA BELI (HPP)</th>
                            <th className="py-2.5 px-4 text-center">STATUS</th>
                            <th className="py-2.5 px-4 text-center">UPDATE TERAKHIR</th>
                            <th className="py-2.5 px-4 text-center">AKSI / KONTROL</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
                          {grp.items.map((item) => renderStokRow(item, false))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Tampilan 2: Tabel Gabungan dengan Kolom Kategori */
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">KODE</th>
                  <th className="py-3 px-4">KATEGORI</th>
                  <th className="py-3 px-4">NAMA PRODUK</th>
                  <th className="py-3 px-4 text-center">SATUAN</th>
                  <th className="py-3 px-4 text-right">STOK FISIK</th>
                  <th className="py-3 px-4 text-right">HARGA JUAL KASIR</th>
                  <th className="py-3 px-4 text-right">HARGA BELI (HPP)</th>
                  <th className="py-3 px-4 text-center">STATUS</th>
                  <th className="py-3 px-4 text-center">UPDATE TERAKHIR</th>
                  <th className="py-3 px-4 text-center">AKSI / KONTROL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
                {filteredStok.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-zinc-400">
                      Tidak ada produk ditemukan
                    </td>
                  </tr>
                ) : (
                  filteredStok.map((item) => renderStokRow(item, true))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Adjust Stock */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-teal-800 text-white font-bold text-sm flex justify-between items-center">
              <span>Koreksi / Penyesuaian Stok Gudang</span>
              <button onClick={() => setSelectedItem(null)} className="text-teal-200 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>
            <form onSubmit={handleAdjust} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-lg">
                <div className="font-semibold text-zinc-900 dark:text-slate-100 text-sm">{selectedItem.namaProduk}</div>
                <div className="text-zinc-500 dark:text-slate-400 font-mono text-[11px] mt-0.5">
                  Kode: {selectedItem.kode} · Kategori: {resolveKategori(selectedItem)}
                </div>
                <div className="text-zinc-700 dark:text-slate-200 mt-1">
                  Stok Fisik Saat Ini:{' '}
                  <strong className="font-mono text-zinc-900 dark:text-slate-100">
                    {selectedItem.stok} {selectedItem.satuan}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Arah Penyesuaian</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType('MASUK')}
                    className={`py-2 text-center rounded-lg font-bold border transition-colors cursor-pointer ${
                      adjustType === 'MASUK'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700'
                    }`}
                  >
                    + STOK MASUK
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType('KELUAR')}
                    className={`py-2 text-center rounded-lg font-bold border transition-colors cursor-pointer ${
                      adjustType === 'KELUAR'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700'
                    }`}
                  >
                    - STOK KELUAR / SUSUT
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Jumlah Satuan ({selectedItem.satuan}) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-teal-600 font-mono text-sm"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Alasan Penyesuaian</label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-teal-600"
                  placeholder="Cth: Opname bulanan, kemasan rusak, barang retur"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-teal-800 text-white font-semibold rounded-lg hover:bg-teal-900 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Flexible Price & Category Change */}
      {editingPriceItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-emerald-800 text-white font-bold text-sm flex justify-between items-center">
              <div className="flex items-center space-x-2">
                <Tag className="w-4 h-4 text-emerald-300" />
                <span>Edit Detail Produk, Kategori &amp; Harga</span>
              </div>
              <button
                onClick={() => setEditingPriceItem(null)}
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePrice} className="p-5 space-y-3.5 text-xs">
              <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60 rounded-lg flex items-center justify-between">
                <span className="text-[11px] text-zinc-600 dark:text-slate-300 font-semibold">Kode Produk:</span>
                <span className="font-mono font-bold text-zinc-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70">
                  {editingPriceItem.kode}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Nama Produk <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 font-bold text-zinc-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Kategori Produk <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  list="stok-kategori-suggestions"
                  required
                  value={formKategori}
                  onChange={(e) => setFormKategori(e.target.value.toUpperCase())}
                  placeholder="Cth: PUPUK, MATERIAL, BERAS, BBM, OKUSSA, ALAT"
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 font-bold text-zinc-900 dark:text-slate-100 uppercase"
                />
                <datalist id="stok-kategori-suggestions">
                  {allCategoryNames.map((k) => (
                    <option key={k} value={k} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Satuan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formSatuan}
                    onChange={(e) => setFormSatuan(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 font-semibold text-zinc-900 dark:text-slate-100 uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Minimum Stok
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={editingPriceItem.isAlatJasa}
                    value={formMinimum}
                    onChange={(e) => setFormMinimum(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Harga Jual Kasir (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 font-bold text-zinc-400">Rp</span>
                    <input
                      type="number"
                      required
                      min={0}
                      value={formHargaJual}
                      onChange={(e) => setFormHargaJual(e.target.value)}
                      className="w-full pl-8 pr-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 font-mono font-bold text-zinc-900 dark:text-slate-100"
                    />
                  </div>
                  {Number(formHargaJual) > 0 && (
                    <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium mt-0.5">
                      {formatRupiah(Number(formHargaJual))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Harga Khusus Rekanan (Rp)
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 font-bold text-zinc-400">Rp</span>
                    <input
                      type="number"
                      min={0}
                      value={formHargaRekanan}
                      onChange={(e) => setFormHargaRekanan(e.target.value)}
                      className="w-full pl-8 pr-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 font-mono font-bold text-amber-900 dark:text-amber-200"
                    />
                  </div>
                  {Number(formHargaRekanan) > 0 && (
                    <div className="text-[10px] text-amber-700 dark:text-amber-300 font-medium mt-0.5">
                      {formatRupiah(Number(formHargaRekanan))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Harga Beli / HPP Modal (Rp)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 font-bold text-zinc-400">Rp</span>
                  <input
                    type="number"
                    min={0}
                    value={formHargaBeli}
                    onChange={(e) => setFormHargaBeli(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-emerald-500 font-mono text-zinc-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {Number(formHargaJual) > 0 && Number(formHargaBeli) > 0 && (
                <div className="p-2.5 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-lg flex items-center justify-between text-[11px]">
                  <span className="text-zinc-600 dark:text-slate-300">Estimasi Margin Laba Kotor:</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    +{formatRupiah(Number(formHargaJual) - Number(formHargaBeli))} (
                    {(((Number(formHargaJual) - Number(formHargaBeli)) / Number(formHargaJual)) * 100).toFixed(1)}%)
                  </span>
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setEditingPriceItem(null)}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPrice || Number(formHargaJual) < 0}
                  className="px-5 py-2 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors shadow-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingPrice ? 'Menyimpan...' : 'Perbarui Data Produk'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

