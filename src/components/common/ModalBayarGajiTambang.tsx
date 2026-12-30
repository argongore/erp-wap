import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  HardHat,
  Truck,
  X,
} from 'lucide-react';
import { GajiHarianTambang, KaryawanTambang, Rekening } from '../../server/types.ts';
import { api } from '../../api/client.ts';
import { formatRupiah, getWIBTodayString } from '../../utils/format.ts';
import { RekeningColorPicker } from './RekeningColorPicker.tsx';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  rekeningList: Rekening[];
  defaultRekeningKode?: string;
  initialWorkerId?: string;
  initialWageIds?: string[];
  onSuccess?: (message: string) => void;
}

export const ModalBayarGajiTambang: React.FC<Props> = ({
  isOpen,
  onClose,
  rekeningList,
  defaultRekeningKode,
  initialWorkerId,
  initialWageIds,
  onSuccess,
}) => {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [workers, setWorkers] = useState<KaryawanTambang[]>([]);
  const [unpaidWages, setUnpaidWages] = useState<GajiHarianTambang[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filterWorkerId, setFilterWorkerId] = useState<string>('ALL');

  const [payMode, setPayMode] = useState<'KAS_PT' | 'MANUAL_TAMBANG'>('KAS_PT');
  const [rekeningKode, setRekeningKode] = useState<string>('KAS01');
  const [tanggalBayar, setTanggalBayar] = useState<string>(getWIBTodayString());

  const rekeningKasPtOptions = useMemo(
    () =>
      rekeningList.filter(
        (r) =>
          !r.isVirtual &&
          r.status === 'AKTIF' &&
          r.kode !== 'BON01' &&
          r.kode !== 'TIT01' &&
          r.kode !== 'SINKRON' &&
          r.kode !== 'SINKRON01' &&
          r.kategori !== 'ANAK_PERUSAHAAN' &&
          r.kategori !== 'OPERASIONAL_DIVISI' &&
          r.kategori !== 'REKENING_TITIP' &&
          !r.isAnakPerusahaan &&
          !r.isRekeningTitip &&
          !r.kode.startsWith('REK-')
      ),
    [rekeningList]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setTanggalBayar(getWIBTodayString());

    const fallbackRek =
      defaultRekeningKode &&
      rekeningKasPtOptions.some(
        (r) => r.kode.toUpperCase() === defaultRekeningKode.toUpperCase()
      )
        ? rekeningKasPtOptions.find(
            (r) => r.kode.toUpperCase() === defaultRekeningKode.toUpperCase()
          )!.kode
        : rekeningKasPtOptions[0]?.kode || 'KAS01';
    setRekeningKode(fallbackRek);
    setPayMode('KAS_PT');
    setFilterWorkerId(initialWorkerId || 'ALL');

    let cancelled = false;
    setLoading(true);
    Promise.all([api.getKaryawanTambangList(), api.getGajiHarianTambangList()])
      .then(([wList, gList]) => {
        if (cancelled) return;
        const safeWorkers = Array.isArray(wList) ? wList : [];
        const safeUnpaid = (Array.isArray(gList) ? gList : []).filter(
          (g) =>
            g.statusBayar !== 'SUDAH_DIBAYAR' &&
            g.rekeningPembayaran !== 'TERMASUK_HARI_SAMA' &&
            (Number(g.totalUpah) || 0) > 0
        );
        setWorkers(safeWorkers);
        setUnpaidWages(safeUnpaid);

        if (initialWageIds && initialWageIds.length > 0) {
          const idSet = new Set(initialWageIds);
          setSelectedIds(new Set(safeUnpaid.filter((g) => idSet.has(g.id)).map((g) => g.id)));
        } else if (initialWorkerId) {
          setSelectedIds(
            new Set(
              safeUnpaid
                .filter((g) => g.idKaryawanTambang === initialWorkerId)
                .map((g) => g.id)
            )
          );
        } else {
          setSelectedIds(new Set(safeUnpaid.map((g) => g.id)));
        }
      })
      .catch((err: any) => {
        if (!cancelled) setErrorMsg(err?.message || 'Gagal memuat data gaji karyawan tambang.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, defaultRekeningKode, initialWorkerId, initialWageIds, rekeningKasPtOptions]);

  const workerMap = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);

  const groupedByWorker = useMemo(() => {
    const map = new Map<
      string,
      {
        idKaryawanTambang: string;
        nama: string;
        jabatan: string;
        tipeGaji: 'RIT' | 'HARIAN';
        items: GajiHarianTambang[];
        totalUnpaid: number;
      }
    >();
    for (const g of unpaidWages) {
      if (filterWorkerId !== 'ALL' && g.idKaryawanTambang !== filterWorkerId) continue;
      const w = workerMap.get(g.idKaryawanTambang);
      const cur = map.get(g.idKaryawanTambang) || {
        idKaryawanTambang: g.idKaryawanTambang,
        nama: w?.nama || g.namaKaryawanTambang,
        jabatan: w?.jabatan || 'Karyawan Tambang',
        tipeGaji: (w?.tipeGaji === 'HARIAN' || g.tipeGaji === 'HARIAN' ? 'HARIAN' : 'RIT') as
          | 'RIT'
          | 'HARIAN',
        items: [],
        totalUnpaid: 0,
      };
      cur.items.push(g);
      cur.totalUnpaid += Number(g.totalUpah) || 0;
      map.set(g.idKaryawanTambang, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.totalUnpaid - a.totalUnpaid);
  }, [unpaidWages, filterWorkerId, workerMap]);

  const selectedList = useMemo(
    () => unpaidWages.filter((g) => selectedIds.has(g.id)),
    [unpaidWages, selectedIds]
  );

  const selectedTotal = useMemo(
    () => selectedList.reduce((acc, g) => acc + (Number(g.totalUpah) || 0), 0),
    [selectedList]
  );

  if (!isOpen) return null;

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleWorkerGroup = (items: GajiHarianTambang[]) => {
    const allSelected = items.every((g) => selectedIds.has(g.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const g of items) {
        if (allSelected) next.delete(g.id);
        else next.add(g.id);
      }
      return next;
    });
  };

  const handleConfirm = async () => {
    if (selectedList.length === 0) {
      setErrorMsg('Pilih minimal 1 catatan gaji belum dibayar.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const useKasPt = payMode === 'KAS_PT';
      const res = await api.bayarGajiHarianTambang({
        ids: selectedList.map((g) => g.id),
        tanggalBayar: tanggalBayar.trim() || getWIBTodayString(),
        dibayarDariKasPt: useKasPt,
        rekeningPembayaran: useKasPt ? rekeningKode : 'MANUAL_TAMBANG',
      });
      const msg = `${res.countPaid} catatan gaji karyawan tambang (${formatRupiah(
        res.totalPaid
      )}) berhasil dibayar${
        useKasPt
          ? ` dari rekening ${rekeningKode}.`
          : ' melalui buku kas Tambang (saldo Kas PT tidak terpotong).'
      }`;
      onSuccess?.(msg);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses pembayaran gaji karyawan tambang.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-700/80 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden text-xs shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 bg-amber-800 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardHat className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-black text-sm truncate">Bayar Gaji Karyawan Tambang</h3>
              <p className="text-[11px] text-amber-100 truncate">
                Pilih catatan gaji belum dibayar (Driver Per Rit / Kuli Harian) &amp; sumber rekening
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-amber-700/80 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Filter & Tanggal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                Filter Karyawan Tambang
              </label>
              <select
                value={filterWorkerId}
                onChange={(e) => setFilterWorkerId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
              >
                <option value="ALL">Semua Karyawan Tambang</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.nama} — {w.tipeGaji === 'HARIAN' ? 'HARIAN' : 'PER RIT'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                Tanggal Bayar
              </label>
              <input
                type="text"
                value={tanggalBayar}
                onChange={(e) => setTanggalBayar(e.target.value)}
                placeholder="DD/MM/YYYY"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
            </div>
          </div>

          {/* Sumber Dana */}
          <div className="space-y-2.5 p-3.5 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700">
            <div className="font-bold text-zinc-800 dark:text-slate-100">Sumber Pembayaran</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayMode('KAS_PT')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  payMode === 'KAS_PT'
                    ? 'bg-sky-700 text-white border-sky-800'
                    : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700 text-zinc-800 dark:text-slate-200'
                }`}
              >
                <div className="font-bold">Potong Kas / Bank PT</div>
                <div
                  className={`text-[10px] ${
                    payMode === 'KAS_PT' ? 'text-sky-100' : 'text-zinc-500'
                  }`}
                >
                  Masuk Arus Kas &amp; Piutang RK Tambang Pulau Kemuning
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPayMode('MANUAL_TAMBANG')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  payMode === 'MANUAL_TAMBANG'
                    ? 'bg-amber-700 text-white border-amber-800'
                    : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700 text-zinc-800 dark:text-slate-200'
                }`}
              >
                <div className="font-bold">Buku Kas Tambang</div>
                <div
                  className={`text-[10px] ${
                    payMode === 'MANUAL_TAMBANG' ? 'text-amber-100' : 'text-zinc-500'
                  }`}
                >
                  Terpisah dari saldo rekening PT
                </div>
              </button>
            </div>

            {payMode === 'KAS_PT' && (
              <RekeningColorPicker
                label="Pilih Rekening Kas / Bank PT"
                required
                value={rekeningKode}
                onChange={setRekeningKode}
                accounts={rekeningKasPtOptions}
              />
            )}
          </div>

          {/* List Unpaid Wages */}
          {loading ? (
            <div className="py-8 text-center text-zinc-500">Memuat daftar gaji belum dibayar...</div>
          ) : groupedByWorker.length === 0 ? (
            <div className="py-8 px-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/30 text-center space-y-1">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
              <div className="font-bold text-emerald-900 dark:text-emerald-200">
                Tidak ada gaji karyawan tambang yang belum dibayar
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                Semua catatan gaji pada filter ini sudah lunas.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedByWorker.map((grp) => {
                const allChecked = grp.items.every((g) => selectedIds.has(g.id));
                const isHarian = grp.tipeGaji === 'HARIAN';
                return (
                  <div
                    key={grp.idKaryawanTambang}
                    className="rounded-xl border border-zinc-200 dark:border-slate-700 overflow-hidden"
                  >
                    <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-slate-800/70 border-b border-zinc-200 dark:border-slate-700 flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={allChecked}
                          onChange={() => toggleWorkerGroup(grp.items)}
                          className="w-4 h-4 rounded accent-amber-700 cursor-pointer"
                        />
                        {isHarian ? (
                          <HardHat className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        ) : (
                          <Truck className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                        )}
                        <span className="font-black text-zinc-900 dark:text-slate-100 truncate">
                          {grp.nama}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                            isHarian
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                          }`}
                        >
                          {isHarian ? 'HARIAN' : 'PER RIT'}
                        </span>
                      </label>
                      <span className="font-mono font-bold text-rose-700 dark:text-rose-400 shrink-0">
                        {formatRupiah(grp.totalUnpaid)}
                      </span>
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-slate-800">
                      {grp.items.map((g) => {
                        const rowHarian = g.tipeGaji === 'HARIAN';
                        const qty = rowHarian
                          ? Number(g.jumlahHari) > 0
                            ? Number(g.jumlahHari)
                            : 1
                          : Number(g.jumlahRit) || Number(g.qtyMaterial) || 1;
                        return (
                          <label
                            key={g.id}
                            className="px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-slate-800/40 cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(g.id)}
                                onChange={() => toggleItem(g.id)}
                                className="w-3.5 h-3.5 rounded accent-amber-700 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                                    {g.tanggal}
                                  </span>
                                  <span className="text-[11px] text-zinc-600 dark:text-slate-300">
                                    {qty} {rowHarian ? 'hari' : 'rit'} ×{' '}
                                    {formatRupiah(g.tarifHarian)}
                                  </span>
                                  {!rowHarian && g.jenisMaterial && (
                                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                      · {g.jenisMaterial}
                                    </span>
                                  )}
                                </div>
                                {g.keterangan && (
                                  <div className="text-[10px] text-zinc-500 dark:text-slate-400 truncate">
                                    {g.keterangan}
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className="font-mono font-bold text-zinc-900 dark:text-slate-100 shrink-0 tabular-nums">
                              {formatRupiah(g.totalUpah)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-zinc-50 dark:bg-slate-800/70 border-t border-zinc-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
          <div>
            <div className="text-[11px] text-zinc-500 dark:text-slate-400">
              Total Dipilih ({selectedList.length} catatan gaji)
            </div>
            <div className="font-mono font-black text-lg text-zinc-900 dark:text-slate-100 tabular-nums">
              {formatRupiah(selectedTotal)}
            </div>
          </div>
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-slate-600 text-zinc-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={submitting || selectedList.length === 0 || loading}
              onClick={handleConfirm}
              className="px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
            >
              <Banknote className="w-4 h-4" />
              <span>{submitting ? 'Memproses...' : 'Konfirmasi Bayar Gaji'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
