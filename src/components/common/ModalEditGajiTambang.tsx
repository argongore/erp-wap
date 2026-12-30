import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  HardHat,
  PackagePlus,
  Save,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { GajiHarianTambang, Rekening, StokBarang } from '../../server/types.ts';
import { api } from '../../api/client.ts';
import { formatRupiah, getWIBTodayString } from '../../utils/format.ts';
import { RekeningColorPicker } from './RekeningColorPicker.tsx';

type JenisMaterialPkm = 'KORAL' | 'PASIR' | 'SPLIT' | 'BATU';

const MATERIAL_PKM_OPTIONS: Array<{
  jenis: JenisMaterialPkm;
  label: string;
  kode: string;
  namaProduk: string;
}> = [
  { jenis: 'KORAL', label: 'Koral', kode: 'PRD-PKM-KORAL', namaProduk: 'KORAL PULAU KEMUNING' },
  { jenis: 'PASIR', label: 'Pasir', kode: 'PRD-PKM-PASIR', namaProduk: 'PASIR PULAU KEMUNING' },
  { jenis: 'SPLIT', label: 'Split', kode: 'PRD-PKM-SPLIT', namaProduk: 'SPLIT PULAU KEMUNING' },
  { jenis: 'BATU', label: 'Batu', kode: 'PRD-PKM-BATU', namaProduk: 'BATU PULAU KEMUNING' },
];

export interface ModalEditGajiTambangProps {
  isOpen: boolean;
  onClose: () => void;
  rekeningList: Rekening[];
  /** Jika dibuka langsung dari tabel Proyek Tambang */
  initialWage?: GajiHarianTambang | null;
  /** Jika dibuka dari Rekening Koran Karyawan Tambang (mendukung 1 atau beberapa ID tergabung) */
  initialWageIds?: string[];
  onSuccess?: (updated: GajiHarianTambang, message: string) => void;
}

export const ModalEditGajiTambang: React.FC<ModalEditGajiTambangProps> = ({
  isOpen,
  onClose,
  rekeningList,
  initialWage,
  initialWageIds,
  onSuccess,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [availableWages, setAvailableWages] = useState<GajiHarianTambang[]>([]);
  const [stokList, setStokList] = useState<StokBarang[]>([]);
  const [activeWageId, setActiveWageId] = useState<string>('');

  // Form states
  const [tanggal, setTanggal] = useState('');
  const [tarifHarian, setTarifHarian] = useState('');
  const [jumlahHari, setJumlahHari] = useState('1');
  const [jumlahRit, setJumlahRit] = useState('1');
  const [bonusLembur, setBonusLembur] = useState('0');
  const [potongan, setPotongan] = useState('0');
  const [keterangan, setKeterangan] = useState('');
  const [tujuanAntar, setTujuanAntar] = useState<'WIJAYA_KARYA' | 'TEMPAT_LAIN'>('WIJAYA_KARYA');
  const [jenisMaterial, setJenisMaterial] = useState<'' | JenisMaterialPkm>('');
  const [namaTujuanLain, setNamaTujuanLain] = useState('');
  // Payment edit (only when already SUDAH_DIBAYAR & not TERMASUK_HARI_SAMA)
  const [tanggalBayar, setTanggalBayar] = useState('');
  const [sumberBayarMode, setSumberBayarMode] = useState<'MANUAL_TAMBANG' | 'KAS_PT'>(
    'MANUAL_TAMBANG'
  );
  const [rekeningPtKode, setRekeningPtKode] = useState('KAS01');

  const rekeningKasPtOptions = useMemo(() => {
    const filtered = rekeningList.filter(
      (r) =>
        !r.isVirtual &&
        r.status === 'AKTIF' &&
        r.kode !== 'BON01' &&
        r.kode !== 'TIT01' &&
        r.kode !== 'SINKRON' &&
        r.kategori !== 'OPERASIONAL_DIVISI' &&
        !r.isAnakPerusahaan &&
        !r.isRekeningTitip &&
        !r.kode.startsWith('REK-')
    );
    return filtered.length > 0
      ? filtered
      : rekeningList.filter(
          (r) =>
            !r.isVirtual &&
            r.status === 'AKTIF' &&
            r.kode !== 'BON01' &&
            r.kode !== 'TIT01' &&
            r.kode !== 'SINKRON'
        );
  }, [rekeningList]);

  const populateFromWage = (w: GajiHarianTambang) => {
    setTanggal(w.tanggal || getWIBTodayString());
    setTarifHarian(String(Math.round(Number(w.tarifHarian) || 0)));
    setJumlahHari(String(Number(w.jumlahHari) > 0 ? Number(w.jumlahHari) : 1));
    const ritVal =
      Number(w.jumlahRit) > 0
        ? Number(w.jumlahRit)
        : Number(w.qtyMaterial) > 0
        ? Number(w.qtyMaterial)
        : 1;
    setJumlahRit(String(ritVal));
    setBonusLembur(String(Math.round(Number(w.bonusLembur) || 0)));
    setPotongan(String(Math.round(Number(w.potongan) || 0)));
    setKeterangan(w.keterangan || '');
    setTujuanAntar(w.tujuanAntar === 'TEMPAT_LAIN' ? 'TEMPAT_LAIN' : 'WIJAYA_KARYA');
    setJenisMaterial((w.jenisMaterial as JenisMaterialPkm) || '');
    setNamaTujuanLain(w.namaTujuanLain || '');
    setTanggalBayar(w.tanggalBayar || w.tanggal || getWIBTodayString());
    if (w.dibayarDariKasPt && w.rekeningPembayaran && w.rekeningPembayaran !== 'MANUAL_TAMBANG') {
      setSumberBayarMode('KAS_PT');
      setRekeningPtKode(w.rekeningPembayaran);
    } else {
      setSumberBayarMode('MANUAL_TAMBANG');
      setRekeningPtKode(rekeningKasPtOptions[0]?.kode || 'KAS01');
    }
    setErrorMsg('');
  };

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setErrorMsg('');

    if (initialWage) {
      setAvailableWages([initialWage]);
      setActiveWageId(initialWage.id);
      populateFromWage(initialWage);
      api
        .getStok()
        .then((s) => {
          if (!cancelled) setStokList(s || []);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    const ids = (initialWageIds || []).filter(Boolean);
    if (ids.length === 0) {
      setAvailableWages([]);
      setActiveWageId('');
      setErrorMsg('Catatan gaji tambang tidak ditemukan.');
      return;
    }

    setLoading(true);
    Promise.all([api.getGajiHarianTambangList(), api.getStok().catch(() => [] as StokBarang[])])
      .then(([allWages, sList]) => {
        if (cancelled) return;
        const idSet = new Set(ids);
        const matched = (allWages || []).filter((x) => idSet.has(x.id));
        setAvailableWages(matched);
        setStokList(sList || []);
        if (matched.length > 0) {
          setActiveWageId(matched[0].id);
          populateFromWage(matched[0]);
        } else {
          setErrorMsg('Catatan gaji tambang tidak ditemukan atau sudah dihapus.');
        }
      })
      .catch((err: any) => {
        if (!cancelled) setErrorMsg(err?.message || 'Gagal memuat catatan gaji tambang.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialWage, (initialWageIds || []).join('|')]);

  const activeWage = useMemo(
    () => availableWages.find((x) => x.id === activeWageId) || null,
    [availableWages, activeWageId]
  );

  const isHarianMode = activeWage?.tipeGaji === 'HARIAN';
  const canEditPaymentMeta = Boolean(
    activeWage &&
      activeWage.statusBayar === 'SUDAH_DIBAYAR' &&
      activeWage.rekeningPembayaran !== 'TERMASUK_HARI_SAMA'
  );

  const parsedHari = useMemo(() => {
    const n = Number(jumlahHari);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }, [jumlahHari]);

  const parsedRit = useMemo(() => {
    const n = Number(jumlahRit);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 10000) / 10000 : 0;
  }, [jumlahRit]);

  const parsedTarif = useMemo(() => Math.max(0, Math.round(Number(tarifHarian) || 0)), [tarifHarian]);
  const parsedBonus = useMemo(() => Math.max(0, Math.round(Number(bonusLembur) || 0)), [bonusLembur]);
  const parsedPotongan = useMemo(() => Math.max(0, Math.round(Number(potongan) || 0)), [potongan]);

  const subtotalPokok = useMemo(
    () => Math.round((isHarianMode ? parsedHari : parsedRit) * parsedTarif),
    [isHarianMode, parsedHari, parsedRit, parsedTarif]
  );

  const previewTotalUpah = useMemo(
    () => Math.max(0, subtotalPokok + parsedBonus - parsedPotongan),
    [subtotalPokok, parsedBonus, parsedPotongan]
  );

  const selectedMaterialMeta = useMemo(() => {
    if (!jenisMaterial) return null;
    const def = MATERIAL_PKM_OPTIONS.find((m) => m.jenis === jenisMaterial);
    if (!def) return null;
    const stokObj = stokList.find(
      (s) =>
        String(s.kode || '').trim().toUpperCase() === def.kode ||
        String(s.namaProduk || '').trim().toUpperCase() === def.namaProduk
    );
    return {
      ...def,
      namaProduk: stokObj?.namaProduk || def.namaProduk,
      satuan: stokObj?.satuan || 'RIT L300',
      stokSaatIni: Number(stokObj?.stok) || 0,
    };
  }, [jenisMaterial, stokList]);

  if (!isOpen) return null;

  const handleSwitchWage = (w: GajiHarianTambang) => {
    setActiveWageId(w.id);
    populateFromWage(w);
  };

  const handleSave = async () => {
    if (!activeWage) return;
    setErrorMsg('');

    if (!tanggal.trim()) {
      setErrorMsg('Tanggal kerja wajib diisi (DD/MM/YYYY).');
      return;
    }
    if (isHarianMode) {
      if (parsedHari <= 0) {
        setErrorMsg('Jumlah Hari kerja harus lebih dari 0.');
        return;
      }
      if (previewTotalUpah <= 0) {
        setErrorMsg('Total upah harian harus lebih dari Rp 0.');
        return;
      }
    } else {
      if (parsedRit <= 0) {
        setErrorMsg('Jumlah Rit (L300) harus lebih dari 0.');
        return;
      }
      if (activeWage.jumlahHari !== 0 && previewTotalUpah <= 0) {
        setErrorMsg('Total upah harus lebih dari Rp 0.');
        return;
      }
    }

    const willAddStock = !isHarianMode && Boolean(jenisMaterial) && tujuanAntar === 'WIJAYA_KARYA';
    const useKasPt = canEditPaymentMeta && sumberBayarMode === 'KAS_PT' && previewTotalUpah > 0;

    setSaving(true);
    try {
      const updated = await api.updateGajiHarianTambang(activeWage.id, {
        tanggal: tanggal.trim(),
        jumlahHari: isHarianMode ? parsedHari : activeWage.jumlahHari,
        jumlahRit: isHarianMode ? undefined : parsedRit,
        tarifHarian: parsedTarif,
        bonusLembur: parsedBonus,
        potongan: parsedPotongan,
        keterangan: keterangan.trim(),
        tujuanAntar: !isHarianMode && jenisMaterial ? tujuanAntar : '',
        namaTujuanLain:
          !isHarianMode && jenisMaterial && tujuanAntar === 'TEMPAT_LAIN'
            ? namaTujuanLain.trim()
            : '',
        jenisMaterial: !isHarianMode ? jenisMaterial : '',
        qtyMaterial: willAddStock ? parsedRit : undefined,
        ...(canEditPaymentMeta
          ? {
              tanggalBayar: tanggalBayar.trim() || tanggal.trim(),
              dibayarDariKasPt: useKasPt,
              rekeningPembayaran: useKasPt ? rekeningPtKode : 'MANUAL_TAMBANG',
            }
          : {}),
      });

      const qtyText =
        updated.tipeGaji === 'HARIAN'
          ? `${updated.jumlahHari} hari`
          : `${Number(updated.jumlahRit) || Number(updated.qtyMaterial) || 0} rit`;
      const msg = `Gaji ${updated.namaKaryawanTambang} tgl ${updated.tanggal} (${qtyText} × ${formatRupiah(
        updated.tarifHarian
      )} = ${formatRupiah(updated.totalUpah)}) berhasil diperbarui.`;
      onSuccess?.(updated, msg);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memperbarui catatan gaji tambang.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col text-xs">
        {/* Header */}
        <div
          className={`px-5 py-3.5 text-white flex items-center justify-between gap-3 ${
            isHarianMode ? 'bg-amber-800' : 'bg-sky-800'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isHarianMode ? (
              <HardHat className="w-5 h-5 shrink-0" />
            ) : (
              <Truck className="w-5 h-5 shrink-0" />
            )}
            <div className="min-w-0">
              <h3 className="font-black text-sm truncate">
                Edit Input Gaji {isHarianMode ? 'Kuli Tambang (Harian)' : 'Driver Tambang (Per Rit)'}
              </h3>
              {activeWage && (
                <p className="text-[11px] text-white/85 truncate">
                  {activeWage.namaKaryawanTambang} · ID: {activeWage.id}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Multi-entry selector (jika 1 baris Rekening Koran menggabungkan >1 catatan gaji) */}
        {availableWages.length > 1 && (
          <div className="px-4 py-2.5 bg-zinc-50 dark:bg-slate-800/70 border-b border-zinc-200 dark:border-slate-700 flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-bold text-zinc-600 dark:text-slate-300 mr-1">
              Pilih catatan yang diedit:
            </span>
            {availableWages.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => handleSwitchWage(w)}
                className={`px-2.5 py-1 rounded-md border text-[10px] font-bold cursor-pointer ${
                  activeWageId === w.id
                    ? 'bg-sky-700 text-white border-sky-800'
                    : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-300 border-zinc-300 dark:border-slate-600'
                }`}
              >
                {w.tanggal}
                {w.jenisMaterial ? ` · ${w.jenisMaterial}` : ''} ({formatRupiah(w.totalUpah)})
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {loading ? (
            <div className="py-10 text-center text-zinc-500">Memuat data gaji tambang...</div>
          ) : !activeWage ? (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg || 'Data catatan gaji tidak tersedia.'}</span>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-800 dark:text-rose-200 flex items-center gap-2 text-[11px]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {canEditPaymentMeta && (
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-[11px] text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    Catatan ini berstatus <strong>SUDAH DIBAYAR</strong>. Perubahan nominal,
                    tanggal bayar, atau rekening otomatis menyesuaikan saldo Kas/Bank PT dan piutang{' '}
                    <strong>TAMBANG PULAU KEMUNING</strong>.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Tanggal Kerja (DD/MM/YYYY)
                  </label>
                  <input
                    type="text"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    placeholder="DD/MM/YYYY"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    {isHarianMode ? 'Upah / Hari (Rp)' : 'Tarif / Rit L300 (Rp)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={tarifHarian}
                    onChange={(e) => setTarifHarian(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {isHarianMode ? (
                  <div>
                    <label className="block font-bold text-amber-800 dark:text-amber-300 mb-1">
                      Jumlah Hari
                    </label>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={jumlahHari}
                      onChange={(e) => setJumlahHari(e.target.value)}
                      className="w-full px-3 py-2 border border-amber-400 dark:border-amber-600 rounded-lg font-mono font-bold bg-amber-50/40 dark:bg-amber-950/30"
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {['0.5', '1', '1.5', '2'].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setJumlahHari(d)}
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold font-mono cursor-pointer ${
                            jumlahHari === d
                              ? 'bg-amber-700 text-white border-amber-800'
                              : 'bg-white dark:bg-slate-800 border-amber-200 dark:border-slate-700 text-zinc-700 dark:text-slate-300'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold text-sky-800 dark:text-sky-300 mb-1">
                      Jumlah Rit (L300)
                    </label>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={jumlahRit}
                      onChange={(e) => setJumlahRit(e.target.value)}
                      className="w-full px-3 py-2 border border-sky-400 dark:border-sky-600 rounded-lg font-mono font-bold bg-sky-50/40 dark:bg-sky-950/30"
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {['1', '2', '3', '4', '5', '6'].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setJumlahRit(q)}
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold font-mono cursor-pointer ${
                            jumlahRit === q
                              ? 'bg-sky-700 text-white border-sky-800'
                              : 'bg-white dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-zinc-700 dark:text-slate-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                    + Bonus / Lembur
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={bonusLembur}
                    onChange={(e) => setBonusLembur(e.target.value)}
                    className="w-full px-3 py-2 border border-emerald-300 dark:border-emerald-700 rounded-lg font-mono font-bold bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-rose-700 dark:text-rose-400 mb-1">
                    − Potongan
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={potongan}
                    onChange={(e) => setPotongan(e.target.value)}
                    className="w-full px-3 py-2 border border-rose-300 dark:border-rose-700 rounded-lg font-mono font-bold bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* Muatan Material (hanya Driver Per Rit) */}
              {!isHarianMode && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/25 space-y-2.5">
                  <div className="font-bold text-amber-950 dark:text-amber-200 text-[11px] flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>Muatan Material Pulau Kemuning</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTujuanAntar('WIJAYA_KARYA')}
                      className={`p-2 rounded-lg border text-left cursor-pointer text-[11px] font-bold flex items-center gap-1.5 ${
                        tujuanAntar === 'WIJAYA_KARYA'
                          ? 'bg-emerald-700 text-white border-emerald-800'
                          : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                      }`}
                    >
                      <PackagePlus className="w-3.5 h-3.5 shrink-0" />
                      <span>Wijaya Karya (Stok)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTujuanAntar('TEMPAT_LAIN')}
                      className={`p-2 rounded-lg border text-left cursor-pointer text-[11px] font-bold flex items-center gap-1.5 ${
                        tujuanAntar === 'TEMPAT_LAIN'
                          ? 'bg-zinc-800 text-white border-zinc-900 dark:bg-slate-700'
                          : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5 shrink-0" />
                      <span>Tempat Lain (Non-Stok)</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setJenisMaterial('')}
                      className={`px-2.5 py-1 rounded border text-[11px] font-bold cursor-pointer ${
                        jenisMaterial === ''
                          ? 'bg-zinc-800 text-white border-zinc-900'
                          : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                      }`}
                    >
                      Tidak Ada
                    </button>
                    {MATERIAL_PKM_OPTIONS.map((m) => (
                      <button
                        key={m.jenis}
                        type="button"
                        onClick={() => setJenisMaterial(m.jenis)}
                        className={`px-2.5 py-1 rounded border text-[11px] font-bold cursor-pointer ${
                          jenisMaterial === m.jenis
                            ? tujuanAntar === 'WIJAYA_KARYA'
                              ? 'bg-emerald-700 text-white border-emerald-800'
                              : 'bg-amber-700 text-white border-amber-800'
                            : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {selectedMaterialMeta && tujuanAntar === 'WIJAYA_KARYA' && (
                    <div className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                      Stok <strong>{selectedMaterialMeta.namaProduk}</strong> akan disesuaikan ke{' '}
                      <strong>
                        +{parsedRit} {selectedMaterialMeta.satuan}
                      </strong>{' '}
                      untuk catatan ini.
                    </div>
                  )}
                  {selectedMaterialMeta && tujuanAntar === 'TEMPAT_LAIN' && (
                    <input
                      type="text"
                      value={namaTujuanLain}
                      onChange={(e) => setNamaTujuanLain(e.target.value)}
                      placeholder="Diantar ke siapa / lokasi tujuan (opsional)"
                      className="w-full px-3 py-1.5 border border-zinc-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900"
                    />
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Keterangan
                </label>
                <input
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Keterangan kerja / catatan tambahan..."
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                />
              </div>

              {/* Pengaturan Pembayaran (hanya jika SUDAH_DIBAYAR) */}
              {canEditPaymentMeta && (
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/60 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                    <div>
                      <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                        Tanggal Bayar (DD/MM/YYYY)
                      </label>
                      <input
                        type="text"
                        value={tanggalBayar}
                        onChange={(e) => setTanggalBayar(e.target.value)}
                        placeholder="DD/MM/YYYY"
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSumberBayarMode('MANUAL_TAMBANG')}
                        className={`px-2.5 py-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                          sumberBayarMode === 'MANUAL_TAMBANG'
                            ? 'bg-emerald-700 text-white border-emerald-800'
                            : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        Buku Tambang
                      </button>
                      <button
                        type="button"
                        onClick={() => setSumberBayarMode('KAS_PT')}
                        className={`px-2.5 py-2 rounded-lg border text-[10px] font-bold cursor-pointer ${
                          sumberBayarMode === 'KAS_PT'
                            ? 'bg-sky-700 text-white border-sky-800'
                            : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        Kas / Bank PT
                      </button>
                    </div>
                  </div>
                  {sumberBayarMode === 'KAS_PT' && (
                    <RekeningColorPicker
                      label="Pilih Rekening PT"
                      required
                      value={rekeningPtKode}
                      onChange={setRekeningPtKode}
                      accounts={rekeningKasPtOptions}
                    />
                  )}
                </div>
              )}

              {/* Total Preview */}
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-slate-800 border border-zinc-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                  {isHarianMode
                    ? `${parsedHari} hari × ${formatRupiah(parsedTarif)}`
                    : `${parsedRit} rit × ${formatRupiah(parsedTarif)}`}
                  {parsedBonus > 0 ? ` + ${formatRupiah(parsedBonus)}` : ''}
                  {parsedPotongan > 0 ? ` − ${formatRupiah(parsedPotongan)}` : ''}
                  <div className="text-[10px] text-zinc-500">
                    Sebelum edit: <span className="font-mono">{formatRupiah(activeWage.totalUpah)}</span>
                  </div>
                </div>
                <div className="font-mono font-black text-xl text-zinc-900 dark:text-slate-100 tabular-nums">
                  {formatRupiah(previewTotalUpah)}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-zinc-50 dark:bg-slate-800/80 border-t border-zinc-200 dark:border-slate-700 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700 font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving || loading || !activeWage}
            onClick={handleSave}
            className={`px-4 py-2 rounded-lg disabled:opacity-50 text-white font-bold cursor-pointer inline-flex items-center gap-1.5 ${
              isHarianMode ? 'bg-amber-700 hover:bg-amber-800' : 'bg-sky-700 hover:bg-sky-800'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
