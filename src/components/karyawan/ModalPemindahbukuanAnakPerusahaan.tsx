import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Calendar,
  FileText,
  Users,
} from 'lucide-react';
import { api, KaryawanWithBon } from '../../api/client.ts';
import {
  Rekening,
  getAnakPerusahaanKaryawanOptions,
} from '../../server/types.ts';
import {
  dmyToIsoInput,
  formatRupiah,
  getWIBTodayString,
} from '../../utils/format.ts';

interface ModalPemindahbukuanAnakPerusahaanProps {
  karyawanList: KaryawanWithBon[];
  rekeningList: Rekening[];
  onClose: () => void;
  onSuccess: (summary: {
    batchRef: string;
    targetMitraId: string;
    targetMitraNama: string;
    totalNominal: number;
    jumlahKaryawan: number;
  }) => void;
  onOpenStatement?: (mitraId: string) => void;
}

const NAMA_BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const ModalPemindahbukuanAnakPerusahaan: React.FC<
  ModalPemindahbukuanAnakPerusahaanProps
> = ({ karyawanList, rekeningList, onClose, onSuccess, onOpenStatement }) => {
  const anakOptions = useMemo(
    () => getAnakPerusahaanKaryawanOptions(rekeningList),
    [rekeningList]
  );

  const [selectedAnakNama, setSelectedAnakNama] = useState<string>(
    anakOptions[0]?.nama || 'DP Parabot'
  );
  const [tanggalIso, setTanggalIso] = useState<string>(() =>
    dmyToIsoInput(getWIBTodayString())
  );
  const [periodeLabel, setPeriodeLabel] = useState<string>(() => {
    const todayDmy = getWIBTodayString();
    const parts = todayDmy.split('/');
    if (parts.length === 3) {
      const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
      return `${NAMA_BULAN[mIdx]} ${parts[2]}`;
    }
    const now = new Date();
    return `${NAMA_BULAN[now.getMonth()]} ${now.getFullYear()}`;
  });
  const [keterangan, setKeterangan] = useState<string>('');
  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});
  const [nominalMap, setNominalMap] = useState<Record<string, number>>({});
  const [confirmStep, setConfirmStep] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [completedResult, setCompletedResult] = useState<{
    batchRef: string;
    targetMitraId: string;
    targetMitraNama: string;
    tanggal: string;
    totalNominal: number;
    jumlahKaryawan: number;
    rincian: Array<{
      idKaryawan: string;
      nik: string;
      namaKaryawan: string;
      nominalDipindahkan: number;
      sisaBonKaryawanSetelah: number;
    }>;
  } | null>(null);

  // Semua karyawan yang masuk klasifikasi anak perusahaan terpilih
  const karyawanAnakSemua = useMemo(() => {
    const targetLower = selectedAnakNama.trim().toLowerCase();
    return karyawanList.filter((k) => {
      const div = String(k.divisi || k.departemen || '').trim().toLowerCase();
      return div === targetLower;
    });
  }, [karyawanList, selectedAnakNama]);

  // Karyawan anak perusahaan yang punya bon/piutang aktif > 0
  const karyawanDenganBon = useMemo(
    () => karyawanAnakSemua.filter((k) => (k.totalKasbonAktif || 0) > 0),
    [karyawanAnakSemua]
  );

  // Inisialisasi pilihan default (semua karyawan anak perusahaan yang punya bon terpilih 100%)
  useEffect(() => {
    const nextSel: Record<string, boolean> = {};
    const nextNom: Record<string, number> = {};
    for (const k of karyawanDenganBon) {
      nextSel[k.id] = true;
      nextNom[k.id] = Math.round(k.totalKasbonAktif || 0);
    }
    setSelectedMap(nextSel);
    setNominalMap(nextNom);
    setConfirmStep(false);
    setErrorMsg('');
  }, [karyawanDenganBon, selectedAnakNama]);

  const activeItems = useMemo(() => {
    return karyawanDenganBon
      .filter((k) => selectedMap[k.id])
      .map((k) => {
        const maxBon = Math.round(k.totalKasbonAktif || 0);
        const val = Math.min(maxBon, Math.max(0, Math.round(Number(nominalMap[k.id]) || 0)));
        return {
          karyawan: k,
          nominal: val,
          maxBon,
        };
      })
      .filter((x) => x.nominal > 0);
  }, [karyawanDenganBon, selectedMap, nominalMap]);

  const totalNominalTransfer = useMemo(
    () => activeItems.reduce((sum, x) => sum + x.nominal, 0),
    [activeItems]
  );

  const allChecked =
    karyawanDenganBon.length > 0 &&
    karyawanDenganBon.every((k) => Boolean(selectedMap[k.id]));

  const toggleAll = () => {
    const nextVal = !allChecked;
    const nextSel: Record<string, boolean> = {};
    for (const k of karyawanDenganBon) {
      nextSel[k.id] = nextVal;
    }
    setSelectedMap(nextSel);
    setConfirmStep(false);
  };

  const handleExecute = async () => {
    setErrorMsg('');
    if (activeItems.length === 0 || totalNominalTransfer <= 0) {
      setErrorMsg('Pilih minimal 1 karyawan dengan nominal pemindahbukuan lebih dari Rp 0.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.pemindahbukuanBonAnakPerusahaan({
        namaAnakPerusahaan: selectedAnakNama,
        tanggal: tanggalIso,
        periodeLabel: periodeLabel.trim() || undefined,
        keterangan: keterangan.trim() || undefined,
        items: activeItems.map((x) => ({
          idKaryawan: x.karyawan.id,
          nominal: x.nominal,
        })),
      });
      setCompletedResult(res);
      setConfirmStep(false);
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      onSuccess({
        batchRef: res.batchRef,
        targetMitraId: res.targetMitraId,
        targetMitraNama: res.targetMitraNama,
        totalNominal: res.totalNominal,
        jumlahKaryawan: res.jumlahKaryawan,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses pemindahbukuan piutang ke anak perusahaan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] bg-black/75 p-3 sm:p-4 overflow-y-auto flex items-start sm:items-center justify-center">
      <div className="bg-zinc-900 border border-cyan-800/70 rounded-2xl shadow-2xl w-full max-w-3xl my-auto max-h-[92vh] flex flex-col text-zinc-100">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-cyan-950 via-zinc-900 to-zinc-900 border-b border-cyan-800/60 rounded-t-2xl flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Pemindahbukuan Piutang Karyawan → Rekening Koran Anak Perusahaan
              </h2>
              <p className="text-[11px] text-cyan-200/80 truncate">
                Alihkan bon/piutang karyawan {selectedAnakNama} menjadi piutang resmi di Rekening Koran {selectedAnakNama} (Non-Kas SINKRON)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {completedResult ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-700 text-emerald-200 space-y-2">
                <div className="flex items-center gap-2 font-bold text-sm text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>Pemindahbukuan Piutang Berhasil Dicatat ({completedResult.batchRef})</span>
                </div>
                <p className="text-xs leading-relaxed">
                  Total piutang/bon dari <strong>{completedResult.jumlahKaryawan} karyawan</strong> sebesar{' '}
                  <strong className="font-mono text-white">
                    {formatRupiah(completedResult.totalNominal)}
                  </strong>{' '}
                  telah dipindahbukukan ke Rekening Koran{' '}
                  <strong className="text-cyan-300">{completedResult.targetMitraNama}</strong> pada tanggal{' '}
                  <strong className="font-mono">{completedResult.tanggal}</strong> (Non-Kas / SINKRON, Kasir Utama &amp; Bank PT tetap utuh).
                </p>
              </div>

              <div className="border border-zinc-800 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-zinc-950 text-zinc-400 text-[10px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Karyawan</th>
                      <th className="py-2.5 px-3 text-right">Dipindahbukukan ke {completedResult.targetMitraNama}</th>
                      <th className="py-2.5 px-3 text-right">Sisa Bon Karyawan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {completedResult.rincian.map((r) => (
                      <tr key={r.idKaryawan} className="bg-zinc-900/60">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-zinc-100">{r.namaKaryawan}</div>
                          <div className="text-[10px] font-mono text-zinc-400">{r.nik}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-cyan-300">
                          {formatRupiah(r.nominalDipindahkan)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-400">
                          {formatRupiah(r.sisaBonKaryawanSetelah)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                {onOpenStatement && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStatement(completedResult.targetMitraId);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Buka Rekening Koran {completedResult.targetMitraNama}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold cursor-pointer"
                >
                  Selesai &amp; Tutup
                </button>
              </div>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-700 text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Parameter Pemindahbukuan */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-950/70 p-3.5 rounded-xl border border-zinc-800">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Anak Perusahaan Tujuan</span>
                  </label>
                  <select
                    value={selectedAnakNama}
                    onChange={(e) => setSelectedAnakNama(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-2 text-xs font-bold text-cyan-300 focus:outline-hidden focus:border-cyan-500"
                  >
                    {anakOptions.map((ap) => (
                      <option key={ap.nama} value={ap.nama}>
                        {ap.nama} ({ap.kodeRekening || 'Anak Perusahaan'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Tanggal Pemindahbukuan</span>
                  </label>
                  <input
                    type="date"
                    value={tanggalIso}
                    onChange={(e) => setTanggalIso(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-100 focus:outline-hidden focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Periode Rekap</span>
                  </label>
                  <input
                    type="text"
                    value={periodeLabel}
                    onChange={(e) => setPeriodeLabel(e.target.value)}
                    placeholder="Contoh: November 2026"
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-2 text-xs text-zinc-100 focus:outline-hidden focus:border-cyan-500"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={keterangan}
                    onChange={(e) => setKeterangan(e.target.value)}
                    placeholder={`Contoh: Tutup bon akhir bulan karyawan ${selectedAnakNama}`}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-hidden focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* Daftar Karyawan Anak Perusahaan dengan Bon Aktif */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-zinc-200">
                    <Users className="w-4 h-4 text-cyan-400" />
                    <span>
                      Daftar Bon Karyawan {selectedAnakNama} ({karyawanDenganBon.length} punya bon dari{' '}
                      {karyawanAnakSemua.length} karyawan)
                    </span>
                  </div>
                  {karyawanDenganBon.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleAll}
                      className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      {allChecked ? 'Batal Pilih Semua' : 'Pilih Semua Karyawan'}
                    </button>
                  )}
                </div>

                {karyawanAnakSemua.length === 0 ? (
                  <div className="p-6 rounded-xl bg-zinc-950/60 border border-zinc-800 text-center space-y-2">
                    <div className="font-bold text-zinc-200">
                      Belum ada karyawan yang diklasifikasikan ke {selectedAnakNama}
                    </div>
                    <p className="text-[11px] text-zinc-400 max-w-md mx-auto leading-relaxed">
                      Silakan atur divisi karyawan terkait menjadi{' '}
                      <strong className="text-cyan-300">{selectedAnakNama} (Anak Perusahaan)</strong> melalui
                      tombol <strong>Profil &amp; Divisi</strong> di tab Data Karyawan &amp; Mitra. Setelah itu,
                      daftar bon mereka otomatis muncul di sini.
                    </p>
                  </div>
                ) : karyawanDenganBon.length === 0 ? (
                  <div className="p-6 rounded-xl bg-emerald-950/30 border border-emerald-800/60 text-center space-y-1.5">
                    <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto" />
                    <div className="font-bold text-emerald-200">
                      Semua {karyawanAnakSemua.length} Karyawan {selectedAnakNama} Bebas Kasbon (Rp 0)
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Tidak ada saldo bon/piutang aktif yang perlu dipindahbukukan ke Rekening Koran {selectedAnakNama}.
                    </p>
                  </div>
                ) : (
                  <div className="border border-zinc-800 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-zinc-950 text-zinc-400 text-[10px] uppercase">
                          <tr>
                            <th className="py-2.5 px-3 w-10 text-center">
                              <input
                                type="checkbox"
                                checked={allChecked}
                                onChange={toggleAll}
                                className="accent-cyan-500 cursor-pointer"
                              />
                            </th>
                            <th className="py-2.5 px-3">Karyawan</th>
                            <th className="py-2.5 px-3 text-right">Bon Uang</th>
                            <th className="py-2.5 px-3 text-right">Bon Barang</th>
                            <th className="py-2.5 px-3 text-right">Total Bon Aktif</th>
                            <th className="py-2.5 px-3 text-right w-44">Nominal Dipindahkan (Rp)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800">
                          {karyawanDenganBon.map((k) => {
                            const checked = Boolean(selectedMap[k.id]);
                            const maxBon = Math.round(k.totalKasbonAktif || 0);
                            const currentVal = nominalMap[k.id] ?? maxBon;
                            return (
                              <tr
                                key={k.id}
                                className={`transition-colors ${
                                  checked ? 'bg-cyan-950/20' : 'bg-zinc-900/40 opacity-60'
                                }`}
                              >
                                <td className="py-2.5 px-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      setSelectedMap((prev) => ({
                                        ...prev,
                                        [k.id]: e.target.checked,
                                      }));
                                      setConfirmStep(false);
                                    }}
                                    className="accent-cyan-500 cursor-pointer"
                                  />
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-zinc-100">{k.nama}</div>
                                  <div className="text-[10px] text-zinc-400">
                                    <span className="font-mono">{k.nik}</span> · {k.jabatan}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-300">
                                  {formatRupiah(k.kasbonUang || 0)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-300">
                                  {formatRupiah(k.kasbonBarang || 0)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-rose-300">
                                  {formatRupiah(maxBon)}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    max={maxBon}
                                    disabled={!checked}
                                    value={currentVal}
                                    onChange={(e) => {
                                      const raw = Math.max(0, Math.min(maxBon, Math.round(Number(e.target.value) || 0)));
                                      setNominalMap((prev) => ({ ...prev, [k.id]: raw }));
                                      setConfirmStep(false);
                                    }}
                                    className="w-full bg-zinc-950 border border-cyan-700/70 disabled:border-zinc-800 rounded-lg px-2.5 py-1 text-right font-mono tabular-nums font-bold text-cyan-200 focus:outline-hidden focus:border-cyan-400"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Ringkasan Dampak Akuntansi Double-Entry */}
              {activeItems.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-800/60">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-rose-300">
                      Bon {activeItems.length} Karyawan
                    </div>
                    <div className="text-sm font-black font-mono tabular-nums text-rose-200 mt-0.5">
                      − {formatRupiah(totalNominalTransfer)}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      Dilunasi / dipindahkan (SINKRON)
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-cyan-950/45 border border-cyan-700/70">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-cyan-300">
                      Rekening Koran {selectedAnakNama}
                    </div>
                    <div className="text-sm font-black font-mono tabular-nums text-cyan-200 mt-0.5">
                      + {formatRupiah(totalNominalTransfer)}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      Tercatat sebagai Piutang {selectedAnakNama}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-400">
                      Kasir Utama &amp; Bank PT
                    </div>
                    <div className="text-sm font-black font-mono tabular-nums text-emerald-300 mt-0.5">
                      Rp 0 (Non-Kas)
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      Tidak mengubah saldo kas fisik &amp; 6 divisi
                    </div>
                  </div>
                </div>
              )}

              {/* Konfirmasi Inline */}
              {confirmStep && activeItems.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-600/80 text-amber-100 space-y-2">
                  <div className="font-bold text-xs flex items-center gap-1.5 text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Konfirmasi Pemindahbukuan Piutang</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Anda akan memindahbukukan total bon sebesar{' '}
                    <strong className="font-mono text-white">
                      {formatRupiah(totalNominalTransfer)}
                    </strong>{' '}
                    milik <strong>{activeItems.length} karyawan</strong> ke Rekening Koran{' '}
                    <strong className="text-cyan-300">{selectedAnakNama}</strong>. Pastikan nominal dan tanggal sudah benar sebelum melanjutkan.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!completedResult && (
          <div className="px-5 py-3.5 border-t border-zinc-800 flex items-center justify-between gap-3 shrink-0 bg-zinc-950/60 rounded-b-2xl">
            <div className="text-xs text-zinc-400">
              Total dipilih:{' '}
              <strong className="font-mono text-cyan-300">
                {formatRupiah(totalNominalTransfer)}
              </strong>{' '}
              ({activeItems.length} karyawan)
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-xl text-zinc-300 hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>

              {!confirmStep ? (
                <button
                  type="button"
                  disabled={activeItems.length === 0 || totalNominalTransfer <= 0}
                  onClick={() => setConfirmStep(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  <span>Lanjut Konfirmasi Pemindahbukuan</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleExecute}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Memproses Pemindahbukuan...'
                      : `Ya, Pindahbukukan ke ${selectedAnakNama}`}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
