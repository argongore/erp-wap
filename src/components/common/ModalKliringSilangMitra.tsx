import React, { useEffect, useMemo, useState } from 'react';
import { RekeningColorPicker } from './RekeningColorPicker.tsx';
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  HandCoins,
  Scale,
  Wallet,
  Wheat,
  X,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import { HasilKliringSilangResponse, Rekening } from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { ReceiptData } from './PrintReceiptModal.tsx';
import {
  CaraAlokasiKliring,
  KliringBonChecklistPanel,
  SelectableOpenBonNote,
  extractOpenBonNotesFromRekeningKoran,
  findSuggestedStayBonIds,
} from './KliringBonChecklistPanel.tsx';

export interface KliringSilangTargetMitra {
  id: string;
  kode: string;
  nama: string;
  totalBonMitra: number;
  nominalPiutangAktif?: number;
  nominalNotaNgunci?: number;
  totalHutangTitipPanen: number;
  totalTitipPanenMurni?: number;
  totalUpahBelumDibayar?: number;
}

export type KliringModalMode = 'KLIRING_SILANG' | 'AMBIL_UANG_DULU';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  mitra: KliringSilangTargetMitra | null;
  rekeningList?: Rekening[];
  initialMode?: KliringModalMode;
  onSuccess: (result: HasilKliringSilangResponse, receipt: ReceiptData) => void;
}

export const ModalKliringSilangMitra: React.FC<Props> = ({
  isOpen,
  onClose,
  mitra,
  rekeningList = [],
  initialMode = 'KLIRING_SILANG',
  onSuccess,
}) => {
  const [activeMode, setActiveMode] = useState<KliringModalMode>('KLIRING_SILANG');
  const [caraAlokasi, setCaraAlokasi] = useState<CaraAlokasiKliring>('OTOMATIS_FIFO');
  const [openBonNotes, setOpenBonNotes] = useState<SelectableOpenBonNote[]>([]);
  const [loadingOpenNotes, setLoadingOpenNotes] = useState<boolean>(false);
  const [stayBonIds, setStayBonIds] = useState<string[]>([]);
  const [selectedBonIds, setSelectedBonIds] = useState<string[]>([]);
  const [nominalPotongInput, setNominalPotongInput] = useState<string>('');
  const [aksiSisa, setAksiSisa] = useState<
    'HANYA_POTONG_SILANG' | 'CAIRKAN_SISA_TITIPAN' | 'TERIMA_PELUNASAN_SISA_BON'
  >('HANYA_POTONG_SILANG');
  const [nominalFisikInput, setNominalFisikInput] = useState<string>('');
  const [nominalAmbilDuluInput, setNominalAmbilDuluInput] = useState<string>('');
  const [metodeFisik, setMetodeFisik] = useState<'TUNAI' | 'TRANSFER'>('TUNAI');
  const [rekeningFisik, setRekeningFisik] = useState<string>('');
  const [tanggalInput, setTanggalInput] = useState<string>(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
  );
  const [keterangan, setKeterangan] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const bankAccounts = useMemo(
    () =>
      (rekeningList || []).filter(
        (r) =>
          r.status === 'AKTIF' &&
          !r.isVirtual &&
          r.kode !== 'BON01' &&
          r.kode !== 'TIT01' &&
          r.kode !== 'KAS01'
      ),
    [rekeningList]
  );

  const kasirAccount = useMemo(
    () => (rekeningList || []).find((r) => r.kode === 'KAS01'),
    [rekeningList]
  );

  const totalPiutang = Math.max(0, Math.round(mitra?.totalBonMitra || 0));
  const nominalNgunci = Math.max(0, Math.round(mitra?.nominalNotaNgunci || 0));
  const piutangAktif = Math.max(
    0,
    Math.round(mitra?.nominalPiutangAktif ?? Math.max(0, totalPiutang - nominalNgunci))
  );
  const totalHutangPt = Math.max(0, Math.round(mitra?.totalHutangTitipPanen || 0));
  const maxPotongSilang = Math.min(totalPiutang, totalHutangPt);
  const selisihHutangAwal = Math.max(0, totalHutangPt - totalPiutang);
  const selisihPiutangAwal = Math.max(0, totalPiutang - totalHutangPt);

  useEffect(() => {
    if (isOpen && mitra) {
      const piutang = Math.max(0, Math.round(mitra.totalBonMitra || 0));
      const hutang = Math.max(0, Math.round(mitra.totalHutangTitipPanen || 0));
      const defaultMax = Math.min(piutang, hutang);
      const netHutang = Math.max(0, hutang - piutang);

      const resolvedMode: KliringModalMode =
        initialMode === 'AMBIL_UANG_DULU' || defaultMax <= 0
          ? 'AMBIL_UANG_DULU'
          : 'KLIRING_SILANG';

      setActiveMode(resolvedMode);
      setCaraAlokasi('OTOMATIS_FIFO');
      setStayBonIds([]);
      setSelectedBonIds([]);
      setNominalPotongInput(defaultMax > 0 ? defaultMax.toLocaleString('id-ID') : '');
      setAksiSisa('HANYA_POTONG_SILANG');
      setNominalFisikInput('');
      setNominalAmbilDuluInput(
        netHutang > 0
          ? netHutang.toLocaleString('id-ID')
          : hutang > 0
            ? hutang.toLocaleString('id-ID')
            : ''
      );
      setMetodeFisik('TUNAI');
      setRekeningFisik(bankAccounts[0]?.kode || '');
      setTanggalInput(
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
      );
      setKeterangan('');
      setErrorMsg('');
    }
  }, [isOpen, mitra, initialMode, bankAccounts]);

  // Muat daftar nota piutang yang masih belum lunas agar kasir bisa memilih bon yang tetap Stay atau bon yang dilunasi
  useEffect(() => {
    if (!isOpen || !mitra?.id) {
      setOpenBonNotes([]);
      setStayBonIds([]);
      return;
    }
    let cancelled = false;
    setLoadingOpenNotes(true);
    api
      .getRekeningKoranMitra(mitra.id)
      .then((stmt) => {
        if (cancelled) return;
        const list = extractOpenBonNotesFromRekeningKoran(stmt.history || []);
        setOpenBonNotes(list);

        const piutang = Math.max(0, Math.round(mitra.totalBonMitra || 0));
        const hutang = Math.max(0, Math.round(mitra.totalHutangTitipPanen || 0));
        const defaultPotong = Math.min(piutang, hutang);
        const defaultSisaStay = Math.max(0, piutang - defaultPotong);

        if (list.length >= 2) {
          setCaraAlokasi('PILIH_STAY');
          setStayBonIds(findSuggestedStayBonIds(list, defaultSisaStay));
        } else {
          setCaraAlokasi('OTOMATIS_FIFO');
          setStayBonIds([]);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOpenBonNotes([]);
          setStayBonIds([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOpenNotes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, mitra?.id, mitra?.totalBonMitra, mitra?.totalHutangTitipPanen]);

  const totalSelectedNotesSisa = useMemo(
    () =>
      openBonNotes
        .filter((n) => selectedBonIds.includes(n.refId))
        .reduce((sum, n) => sum + n.sisa, 0),
    [openBonNotes, selectedBonIds]
  );

  const totalStayNotesSisa = useMemo(
    () =>
      openBonNotes
        .filter((n) => stayBonIds.includes(n.refId))
        .reduce((sum, n) => sum + n.sisa, 0),
    [openBonNotes, stayBonIds]
  );

  if (!isOpen || !mitra) return null;

  const parseDigits = (raw: string): number => {
    const digits = raw.replace(/[^\d]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  };

  const isAmbilDuluMode = activeMode === 'AMBIL_UANG_DULU';

  const nominalPotong = isAmbilDuluMode ? 0 : parseDigits(nominalPotongInput);
  const sisaPiutangSetelahPotong = Math.max(0, totalPiutang - nominalPotong);
  const sisaHutangSetelahPotong = Math.max(0, totalHutangPt - nominalPotong);

  const nominalFisik = isAmbilDuluMode
    ? parseDigits(nominalAmbilDuluInput)
    : parseDigits(nominalFisikInput);

  const effectiveAksiSisa:
    | 'HANYA_POTONG_SILANG'
    | 'CAIRKAN_SISA_TITIPAN'
    | 'TERIMA_PELUNASAN_SISA_BON' = isAmbilDuluMode ? 'CAIRKAN_SISA_TITIPAN' : aksiSisa;

  const sisaPiutangAkhir =
    effectiveAksiSisa === 'TERIMA_PELUNASAN_SISA_BON'
      ? Math.max(0, sisaPiutangSetelahPotong - nominalFisik)
      : sisaPiutangSetelahPotong;
  const sisaHutangAkhir =
    effectiveAksiSisa === 'CAIRKAN_SISA_TITIPAN'
      ? Math.max(0, sisaHutangSetelahPotong - nominalFisik)
      : sisaHutangSetelahPotong;

  const selisihHutangAkhir = Math.max(0, sisaHutangAkhir - sisaPiutangAkhir);
  const selisihPiutangAkhir = Math.max(0, sisaPiutangAkhir - sisaHutangAkhir);

  const labelYangHarusDibayarAwal =
    selisihHutangAwal > 0
      ? `HUTANG ${formatRupiah(selisihHutangAwal)}`
      : selisihPiutangAwal > 0
        ? `PIUTANG ${formatRupiah(selisihPiutangAwal)}`
        : 'IMPAS (Rp 0)';

  const labelYangHarusDibayarAkhir =
    selisihHutangAkhir > 0
      ? `HUTANG ${formatRupiah(selisihHutangAkhir)}`
      : selisihPiutangAkhir > 0
        ? `PIUTANG ${formatRupiah(selisihPiutangAkhir)}`
        : 'LUNAS / IMPAS (Rp 0)';

  const applyNominalPotong = (
    rawPotong: number,
    overrideAksi?: 'HANYA_POTONG_SILANG' | 'CAIRKAN_SISA_TITIPAN' | 'TERIMA_PELUNASAN_SISA_BON'
  ) => {
    const cleanPotong = Math.max(0, Math.round(rawPotong || 0));
    setNominalPotongInput(cleanPotong > 0 ? cleanPotong.toLocaleString('id-ID') : '');
    const targetAksi = overrideAksi ?? aksiSisa;
    const nextSisaHutang = Math.max(0, totalHutangPt - cleanPotong);
    const nextSisaPiutang = Math.max(0, totalPiutang - cleanPotong);
    if (targetAksi === 'CAIRKAN_SISA_TITIPAN') {
      setNominalFisikInput(nextSisaHutang > 0 ? nextSisaHutang.toLocaleString('id-ID') : '');
    } else if (targetAksi === 'TERIMA_PELUNASAN_SISA_BON') {
      setNominalFisikInput(nextSisaPiutang > 0 ? nextSisaPiutang.toLocaleString('id-ID') : '');
    }
  };

  const handleSelectAksiSisa = (
    nextAksi: 'HANYA_POTONG_SILANG' | 'CAIRKAN_SISA_TITIPAN' | 'TERIMA_PELUNASAN_SISA_BON'
  ) => {
    setAksiSisa(nextAksi);
    if (nextAksi === 'CAIRKAN_SISA_TITIPAN') {
      setNominalFisikInput(
        sisaHutangSetelahPotong > 0 ? sisaHutangSetelahPotong.toLocaleString('id-ID') : ''
      );
    } else if (nextAksi === 'TERIMA_PELUNASAN_SISA_BON') {
      setNominalFisikInput(
        sisaPiutangSetelahPotong > 0 ? sisaPiutangSetelahPotong.toLocaleString('id-ID') : ''
      );
    } else {
      setNominalFisikInput('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (isAmbilDuluMode) {
      if (nominalFisik <= 0) {
        setErrorMsg('Masukkan nominal pengambilan uang titipan lebih dari Rp 0.');
        return;
      }
      if (nominalFisik > totalHutangPt) {
        setErrorMsg(
          `Nominal pengambilan uang (${formatRupiah(nominalFisik)}) melebihi total saldo titipan mitra (${formatRupiah(totalHutangPt)}).`
        );
        return;
      }
      if (metodeFisik === 'TRANSFER' && !rekeningFisik) {
        setErrorMsg('Pilih rekening bank sumber pembayaran.');
        return;
      }
    } else {
      const isPilihNotaMode = caraAlokasi === 'PILIH_NOTA';
      const isPilihStayMode = caraAlokasi === 'PILIH_STAY';
      if (isPilihNotaMode && selectedBonIds.length === 0) {
        setErrorMsg('Centang minimal 1 nota piutang yang ingin dilunasi dengan Kliring Silang.');
        return;
      }
      if (nominalPotong <= 0 && nominalFisik <= 0) {
        setErrorMsg('Masukkan nominal kliring potong bon lebih dari Rp 0.');
        return;
      }
      if (nominalPotong > maxPotongSilang) {
        setErrorMsg(
          `Nominal potong silang melebihi batas maksimal silang (${formatRupiah(maxPotongSilang)}).`
        );
        return;
      }
      if (
        isPilihStayMode &&
        nominalPotong > 0 &&
        sisaPiutangSetelahPotong > 0 &&
        openBonNotes.length >= 2 &&
        stayBonIds.length === 0
      ) {
        setErrorMsg(
          `Centang dulu transaksi mana saja yang tetap Stay (belum dibayar) hingga totalnya ${formatRupiah(sisaPiutangSetelahPotong)}, atau klik tab "Urut Terlama (FIFO)" jika tidak perlu pilih manual.`
        );
        return;
      }
      if (isPilihStayMode && stayBonIds.length > 0 && totalStayNotesSisa > sisaPiutangSetelahPotong) {
        setErrorMsg(
          `Total bon yang dipilih tetap Stay (${formatRupiah(totalStayNotesSisa)}) melebihi sisa piutang setelah kliring (${formatRupiah(sisaPiutangSetelahPotong)}). Kurangi pilihan bon Stay atau kecilkan nominal potong silang.`
        );
        return;
      }
      if (isPilihNotaMode && nominalPotong > totalSelectedNotesSisa) {
        setErrorMsg(
          `Nominal potong silang (${formatRupiah(nominalPotong)}) melebihi total nota yang dipilih (${formatRupiah(totalSelectedNotesSisa)}).`
        );
        return;
      }
      if (effectiveAksiSisa === 'CAIRKAN_SISA_TITIPAN') {
        if (nominalFisik <= 0 || nominalFisik > sisaHutangSetelahPotong) {
          setErrorMsg('Nominal pencairan sisa hutang/titipan tidak valid.');
          return;
        }
        if (metodeFisik === 'TRANSFER' && !rekeningFisik) {
          setErrorMsg('Pilih rekening bank sumber pencairan.');
          return;
        }
      }
      if (effectiveAksiSisa === 'TERIMA_PELUNASAN_SISA_BON') {
        if (nominalFisik <= 0 || nominalFisik > sisaPiutangSetelahPotong) {
          setErrorMsg('Nominal setoran pelunasan sisa piutang tidak valid.');
          return;
        }
        if (metodeFisik === 'TRANSFER' && !rekeningFisik) {
          setErrorMsg('Pilih rekening bank penerima setoran.');
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const stayIdsToSend =
        !isAmbilDuluMode && caraAlokasi === 'PILIH_STAY' && stayBonIds.length > 0
          ? stayBonIds
          : undefined;
      const targetIdsToSend =
        !isAmbilDuluMode && caraAlokasi === 'PILIH_NOTA' && selectedBonIds.length > 0
          ? selectedBonIds
          : undefined;
      const res = await api.processKliringSilang({
        idMitra: mitra.id,
        nominalPotongSilang: nominalPotong,
        aksiSisa: effectiveAksiSisa,
        nominalPenyelesaianFisik:
          effectiveAksiSisa === 'HANYA_POTONG_SILANG' ? 0 : nominalFisik,
        metodeFisik,
        rekeningFisik: metodeFisik === 'TUNAI' ? 'KAS01' : rekeningFisik,
        stayBonIds: stayIdsToSend,
        targetBonIds: targetIdsToSend,
        tanggal: tanggalInput || undefined,
        keterangan:
          keterangan.trim() ||
          (isAmbilDuluMode && totalPiutang > 0
            ? `Ambil Uang Titipan Tanpa Potong Bon (Piutang ${formatRupiah(totalPiutang)} Tetap)`
            : undefined),
      });

      const netAkhirHutang = Math.max(0, res.saldoTitipanAkhir - res.sisaKasbonAkhir);
      const netAkhirPiutang = Math.max(0, res.sisaKasbonAkhir - res.saldoTitipanAkhir);
      const ketAkhirLabel =
        netAkhirHutang > 0
          ? `HUTANG ${formatRupiah(netAkhirHutang)}`
          : netAkhirPiutang > 0
            ? `PIUTANG ${formatRupiah(netAkhirPiutang)}`
            : 'LUNAS / IMPAS (Rp 0)';

      const receipt: ReceiptData = {
        title: isAmbilDuluMode
          ? 'BUKTI PENGAMBILAN UANG TITIPAN MITRA'
          : 'BUKTI KLIRING SILANG REKENING MITRA',
        subtitle: isAmbilDuluMode
          ? 'Pengambilan Dana Titipan Tanpa Potong Bon (Piutang Tetap)'
          : 'Kompensasi Piutang Mitra vs Hutang / Titipan PT',
        nomorTransaksi: res.idReferensiKliring,
        tanggal: res.tanggal,
        jam: res.jam,
        namaMitra: res.namaMitra,
        rekening: res.rekeningFisik || 'KOMPENSASI NON-TUNAI',
        kategori: isAmbilDuluMode ? 'AMBIL UANG TITIPAN' : 'KLIRING SILANG MITRA',
        total:
          isAmbilDuluMode
            ? res.nominalPenyelesaianFisik || 0
            : res.nominalPotongSilang + (res.nominalPenyelesaianFisik || 0),
        detailRows: [
          { label: 'Total Piutang Awal Mitra', value: formatRupiah(res.totalKasbonAwal) },
          { label: 'Total Titipan / Hak Awal Mitra', value: formatRupiah(res.saldoTitipanAwal) },
          ...(res.nominalPotongSilang > 0
            ? [
                {
                  label: 'Potong / Angsur Bon (Kliring Silang)',
                  value: formatRupiah(res.nominalPotongSilang),
                  highlight: true,
                },
                ...(res.alokasiBonLunas && res.alokasiBonLunas.length > 0
                  ? [
                      {
                        label: 'Nota Piutang Dilunasi',
                        value: res.alokasiBonLunas
                          .map(
                            (a) =>
                              `${a.refId} (${
                                a.nominalSisa === 0
                                  ? 'LUNAS'
                                  : `Sisa ${formatRupiahSingkat(a.nominalSisa)}`
                              })`
                          )
                          .join(', '),
                      },
                    ]
                  : []),
              ]
            : []),
          ...(res.nominalPenyelesaianFisik > 0
            ? [
                {
                  label:
                    res.aksiSisa === 'CAIRKAN_SISA_TITIPAN'
                      ? isAmbilDuluMode
                        ? 'Uang Titipan Diambil Mitra (Tanpa Potong Bon)'
                        : 'Pencairan Sisa Titipan (Kas/Bank)'
                      : 'Setoran Pelunasan Sisa Piutang (Kas/Bank)',
                  value: formatRupiah(res.nominalPenyelesaianFisik),
                  highlight: isAmbilDuluMode,
                },
              ]
            : []),
          { label: 'Sisa Piutang Akhir Mitra', value: formatRupiah(res.sisaKasbonAkhir) },
          { label: 'Sisa Titipan Akhir Mitra', value: formatRupiah(res.saldoTitipanAkhir) },
          { label: 'Yang Harus Dibayar Sesudahnya', value: ketAkhirLabel, isTotal: true },
        ],
        catatan:
          keterangan.trim() ||
          `Transaksi berhasil diproses. Posisi Yang Harus Dibayar sekarang: ${ketAkhirLabel}.`,
      };

      onSuccess(res, receipt);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses transaksi rekening mitra.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl max-w-xl w-full border border-zinc-200 dark:border-slate-700/80 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-zinc-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
              {isAmbilDuluMode ? (
                <Wallet className="w-4 h-4 text-emerald-400" />
              ) : (
                <ArrowRightLeft className="w-4 h-4 text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                Pembayaran Titipan &amp; Kliring Silang Mitra
              </h3>
              <p className="text-[11px] text-zinc-300 truncate">
                {mitra.nama} ({mitra.kode}) · Yang Harus Dibayar: {labelYangHarusDibayarAwal}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-zinc-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Ringkasan Posisi Sebelum Pembayaran / Kliring */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/70 space-y-0.5">
                <div className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <HandCoins className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                  <span>Piutang Mitra (Bon)</span>
                </div>
                <div className="text-base font-black text-amber-950 dark:text-amber-200 font-mono tabular-nums">
                  {formatRupiah(totalPiutang)}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                  Aktif <span className="font-mono font-semibold text-zinc-700 dark:text-slate-200">{formatRupiahSingkat(piutangAktif)}</span>
                  {nominalNgunci > 0 && (
                    <span className="text-rose-700 dark:text-rose-300">
                      {' '}
                      · Ngunci <span className="font-mono font-semibold">{formatRupiahSingkat(nominalNgunci)}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 space-y-0.5">
                <div className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <Wheat className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                  <span>Titipan / Hak Mitra</span>
                </div>
                <div className="text-base font-black text-emerald-950 dark:text-emerald-200 font-mono tabular-nums">
                  {formatRupiah(totalHutangPt)}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                  {(mitra.totalUpahBelumDibayar || 0) > 0
                    ? `Titip ${formatRupiahSingkat(mitra.totalTitipPanenMurni || 0)} · Upah ${formatRupiahSingkat(
                        mitra.totalUpahBelumDibayar || 0
                      )}`
                    : 'Titip Hasil Panen & Uang Titip'}
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-zinc-200 dark:border-slate-700/80 flex items-center justify-between gap-2">
              <span className="text-zinc-600 dark:text-slate-300 font-semibold">
                Yang Harus Dibayar Saat Ini (Belum Kliring):
              </span>
              <span
                className={`font-mono tabular-nums font-black text-sm ${
                  selisihHutangAwal > 0
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : selisihPiutangAwal > 0
                      ? 'text-rose-800 dark:text-rose-300'
                      : 'text-zinc-800 dark:text-slate-100'
                }`}
              >
                {labelYangHarusDibayarAwal}
              </span>
            </div>
          </div>

          {/* Segmented Mode Selector: Kliring Silang vs Ambil Uang Dulu Tanpa Potong Bon */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 bg-zinc-100 dark:bg-slate-800 rounded-xl border border-zinc-200 dark:border-slate-700/80">
            <button
              type="button"
              disabled={maxPotongSilang <= 0}
              onClick={() => setActiveMode('KLIRING_SILANG')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                !isAmbilDuluMode
                  ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 shadow-2xs border border-zinc-200/80 dark:border-slate-700/80'
                  : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
              }`}
            >
              1. Kliring Silang (Potong / Angsur Bon)
            </button>
            <button
              type="button"
              disabled={totalHutangPt <= 0}
              onClick={() => setActiveMode('AMBIL_UANG_DULU')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isAmbilDuluMode
                  ? 'bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 shadow-2xs border border-emerald-200 dark:border-emerald-800/70'
                  : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
              }`}
            >
              2. Ambil Uang Dulu (Tanpa Potong Bon)
            </button>
          </div>

          {!isAmbilDuluMode ? (
            <>
              {/* MODE 1: KLIRING SILANG (POTONG / ANGSUR BON) */}
              {/* Checklist Pilihan Bon Stay (Tetap Belum Dibayar) / Bon Dilunasi / FIFO */}
              <KliringBonChecklistPanel
                openBonNotes={openBonNotes}
                loadingOpenNotes={loadingOpenNotes}
                caraAlokasi={caraAlokasi}
                onChangeCaraAlokasi={(nextMode) => {
                  setCaraAlokasi(nextMode);
                  setErrorMsg('');
                  if (nextMode === 'OTOMATIS_FIFO') {
                    setStayBonIds([]);
                    setSelectedBonIds([]);
                    applyNominalPotong(maxPotongSilang);
                  } else if (nextMode === 'PILIH_STAY') {
                    setSelectedBonIds([]);
                    const currentStaySum = openBonNotes
                      .filter((n) => stayBonIds.includes(n.refId))
                      .reduce((s, n) => s + n.sisa, 0);
                    const nextPotong =
                      stayBonIds.length > 0
                        ? Math.min(maxPotongSilang, Math.max(0, totalPiutang - currentStaySum))
                        : nominalPotong > 0
                          ? nominalPotong
                          : maxPotongSilang;
                    applyNominalPotong(nextPotong);
                    const targetStay = Math.max(0, totalPiutang - nextPotong);
                    if (stayBonIds.length === 0) {
                      setStayBonIds(findSuggestedStayBonIds(openBonNotes, targetStay));
                    }
                  } else if (nextMode === 'PILIH_NOTA') {
                    setStayBonIds([]);
                    if (selectedBonIds.length === 0) {
                      const exactMatch = openBonNotes.find(
                        (n) => n.sisa === totalHutangPt && n.sisa <= maxPotongSilang
                      );
                      if (exactMatch) {
                        setSelectedBonIds([exactMatch.refId]);
                        applyNominalPotong(exactMatch.sisa);
                      } else {
                        applyNominalPotong(0);
                      }
                    }
                  }
                }}
                stayBonIds={stayBonIds}
                onChangeStayBonIds={(nextIds, suggestedPotong) => {
                  setStayBonIds(nextIds);
                  setErrorMsg('');
                  applyNominalPotong(suggestedPotong);
                }}
                selectedTargetBonIds={selectedBonIds}
                onChangeSelectedTargetBonIds={(nextIds, suggestedPotong) => {
                  setSelectedBonIds(nextIds);
                  setErrorMsg('');
                  applyNominalPotong(suggestedPotong);
                }}
                totalPiutang={totalPiutang}
                nominalPotong={nominalPotong}
                maxPotongSilang={maxPotongSilang}
              />

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="font-bold text-zinc-800 dark:text-slate-100">
                    Nominal Potong / Angsur Bon dari Titipan (Rp)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {caraAlokasi !== 'PILIH_NOTA' &&
                      selisihHutangAwal > 0 &&
                      selisihHutangAwal < maxPotongSilang && (
                        <button
                          type="button"
                          onClick={() => applyNominalPotong(selisihHutangAwal)}
                          className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/80 text-[11px] font-bold cursor-pointer"
                          title="Gunakan nominal sebesar selisih hutang untuk mengangsur piutang bon"
                        >
                          Angsur Senilai Hutang ({formatRupiahSingkat(selisihHutangAwal)})
                        </button>
                      )}
                    {(() => {
                      const effectiveMax =
                        caraAlokasi === 'PILIH_NOTA'
                          ? Math.min(maxPotongSilang, totalSelectedNotesSisa)
                          : caraAlokasi === 'PILIH_STAY' && stayBonIds.length > 0
                            ? Math.min(maxPotongSilang, Math.max(0, totalPiutang - totalStayNotesSisa))
                            : maxPotongSilang;
                      return (
                        <>
                          <button
                            type="button"
                            disabled={effectiveMax <= 0}
                            onClick={() => applyNominalPotong(effectiveMax)}
                            className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {caraAlokasi === 'PILIH_NOTA'
                              ? `Sesuai Nota Dipilih (${formatRupiahSingkat(effectiveMax)})`
                              : caraAlokasi === 'PILIH_STAY' && stayBonIds.length > 0
                                ? `Sesuai Checklist (${formatRupiahSingkat(effectiveMax)})`
                                : totalHutangPt < totalPiutang
                                  ? `Pakai Semua Sisa Titip (${formatRupiahSingkat(effectiveMax)})`
                                  : `Lunasi Penuh Piutang (${formatRupiahSingkat(effectiveMax)})`}
                          </button>
                          {effectiveMax > 1 && (
                            <button
                              type="button"
                              onClick={() => applyNominalPotong(Math.round(effectiveMax / 2))}
                              className="px-2 py-1 rounded bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800/80 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              50%
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  value={nominalPotongInput}
                  onChange={(e) => {
                    const val = parseDigits(e.target.value);
                    applyNominalPotong(val);
                  }}
                  placeholder="0"
                  className="w-full px-3 py-2.5 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold text-sm text-zinc-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-zinc-900"
                />
                <p className="text-[11px] text-zinc-500 dark:text-slate-400">
                  Mengurangi Piutang Mitra sekaligus mengurangi Saldo Titipan tanpa mutasi kas fisik (Maksimal{' '}
                  {formatRupiah(
                    caraAlokasi === 'PILIH_NOTA'
                      ? Math.min(maxPotongSilang, totalSelectedNotesSisa)
                      : maxPotongSilang
                  )}
                  ).
                </p>
              </div>

              {/* Opsi Penyelesaian Sisa Saldo */}
              {(sisaHutangSetelahPotong > 0 || sisaPiutangSetelahPotong > 0) && (
                <div className="space-y-2 pt-1">
                  <label className="block font-bold text-zinc-800 dark:text-slate-100">
                    Tindak Lanjut Sisa Saldo Setelah Kliring Silang
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                        aksiSisa === 'HANYA_POTONG_SILANG'
                          ? 'bg-zinc-100 dark:bg-slate-800 border-zinc-500'
                          : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <input
                        type="radio"
                        name="aksiSisaKliring"
                        checked={aksiSisa === 'HANYA_POTONG_SILANG'}
                        onChange={() => handleSelectAksiSisa('HANYA_POTONG_SILANG')}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-bold text-zinc-900 dark:text-slate-100">
                          Hanya Potong / Angsur Bon Non-Tunai (Biarkan Sisa Tercatat)
                        </div>
                        <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                          Tidak ada uang keluar atau masuk rekening kas/bank saat ini.
                        </div>
                      </div>
                    </label>

                    {sisaHutangSetelahPotong > 0 && (
                      <label
                        className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                          aksiSisa === 'CAIRKAN_SISA_TITIPAN'
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-500'
                            : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <input
                          type="radio"
                          name="aksiSisaKliring"
                          checked={aksiSisa === 'CAIRKAN_SISA_TITIPAN'}
                          onChange={() => handleSelectAksiSisa('CAIRKAN_SISA_TITIPAN')}
                          className="mt-0.5"
                        />
                        <div>
                          <div className="font-bold text-emerald-950 dark:text-emerald-200">
                            Sekalian Bayarkan Sisa Hutang / Titipan ke Mitra (
                            {formatRupiah(sisaHutangSetelahPotong)})
                          </div>
                          <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                            Serahkan sisa hak mitra melalui Kas Kasir atau Transfer Bank PT.
                          </div>
                        </div>
                      </label>
                    )}

                    {sisaPiutangSetelahPotong > 0 && (
                      <label
                        className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                          aksiSisa === 'TERIMA_PELUNASAN_SISA_BON'
                            ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-500'
                            : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <input
                          type="radio"
                          name="aksiSisaKliring"
                          checked={aksiSisa === 'TERIMA_PELUNASAN_SISA_BON'}
                          onChange={() => handleSelectAksiSisa('TERIMA_PELUNASAN_SISA_BON')}
                          className="mt-0.5"
                        />
                        <div>
                          <div className="font-bold text-amber-950 dark:text-amber-200">
                            Sekalian Terima Setoran Sisa Piutang dari Mitra (
                            {formatRupiah(sisaPiutangSetelahPotong)})
                          </div>
                          <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                            Terima pembayaran sisa bon ke Kas Kasir atau Rekening Bank PT.
                          </div>
                        </div>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Form Penyelesaian Fisik bila dipilih pada Mode Kliring */}
              {aksiSisa !== 'HANYA_POTONG_SILANG' && (
                <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Nominal Penyelesaian Fisik (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={nominalFisikInput}
                        onChange={(e) => {
                          const val = parseDigits(e.target.value);
                          setNominalFisikInput(val > 0 ? val.toLocaleString('id-ID') : '');
                        }}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Metode Kas/Bank</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['TUNAI', 'TRANSFER'] as const).map((mtd) => (
                          <button
                            key={mtd}
                            type="button"
                            onClick={() => setMetodeFisik(mtd)}
                            className={`py-2 px-3 rounded-lg font-bold transition-colors cursor-pointer ${
                              metodeFisik === mtd
                                ? 'bg-zinc-900 text-white'
                                : 'bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {mtd}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {metodeFisik === 'TRANSFER' && (
                    <RekeningColorPicker
                      label="Pilih Rekening Bank / Berangkas PT"
                      value={rekeningFisik}
                      onChange={setRekeningFisik}
                      accounts={bankAccounts}
                      compact
                    />
                  )}
                </div>
              )}
            </>
          ) : (
            /* MODE 2: AMBIL UANG DULU (TANPA POTONG BON) */
            <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 space-y-3.5">
              <div className="space-y-1">
                <div className="font-bold text-emerald-950 dark:text-emerald-200">
                  Pengambilan Uang Titipan Tanpa Potong Bon
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-slate-300 leading-relaxed">
                  Gunakan opsi ini bila mitra membutuhkan dana titipannya untuk putar modal atau keperluan lain sehingga belum memotong bon.{' '}
                  <strong className="text-zinc-900 dark:text-slate-100">
                    Piutang {formatRupiah(totalPiutang)} tetap tercatat utuh.
                  </strong>
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="font-bold text-zinc-800 dark:text-slate-100">
                    Nominal Uang Diambil Mitra (Rp)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selisihHutangAwal > 0 && selisihHutangAwal < totalHutangPt && (
                      <button
                        type="button"
                        onClick={() =>
                          setNominalAmbilDuluInput(selisihHutangAwal.toLocaleString('id-ID'))
                        }
                        className="px-2 py-1 rounded bg-white dark:bg-slate-900 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/80 text-[11px] font-bold cursor-pointer"
                      >
                        Senilai Hutang ({formatRupiahSingkat(selisihHutangAwal)})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setNominalAmbilDuluInput(totalHutangPt.toLocaleString('id-ID'))
                      }
                      className="px-2 py-1 rounded bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Ambil Penuh Titip ({formatRupiahSingkat(totalHutangPt)})
                    </button>
                    {totalHutangPt > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setNominalAmbilDuluInput(
                            Math.round(totalHutangPt / 2).toLocaleString('id-ID')
                          )
                        }
                        className="px-2 py-1 rounded bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800/80 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        50%
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  value={nominalAmbilDuluInput}
                  onChange={(e) => {
                    const val = parseDigits(e.target.value);
                    setNominalAmbilDuluInput(val > 0 ? val.toLocaleString('id-ID') : '');
                  }}
                  placeholder="0"
                  className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-emerald-400 rounded-lg font-mono tabular-nums font-bold text-sm text-zinc-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-emerald-700"
                />
                <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                  Batas maksimal uang titipan yang bisa diambil:{' '}
                  <strong className="font-mono text-zinc-900 dark:text-slate-100">{formatRupiah(totalHutangPt)}</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Metode Penyerahan Uang
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['TUNAI', 'TRANSFER'] as const).map((mtd) => (
                      <button
                        key={mtd}
                        type="button"
                        onClick={() => setMetodeFisik(mtd)}
                        className={`py-2 px-3 rounded-lg font-bold transition-colors cursor-pointer ${
                          metodeFisik === mtd
                            ? 'bg-zinc-900 text-white'
                            : 'bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {mtd}
                      </button>
                    ))}
                  </div>
                  {metodeFisik === 'TUNAI' && kasirAccount && (
                    <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                      Kas Kasir (KAS01): {formatRupiah(kasirAccount.saldoSaatIni)}
                    </div>
                  )}
                </div>

                {metodeFisik === 'TRANSFER' && (
                  <RekeningColorPicker
                    label="Rekening Bank / Berangkas Sumber"
                    value={rekeningFisik}
                    onChange={setRekeningFisik}
                    accounts={bankAccounts}
                    compact
                  />
                )}
              </div>
            </div>
          )}

          {/* Simulasi Hasil Akhir */}
          <div className="p-3.5 rounded-xl bg-zinc-900 text-white space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold text-zinc-300">
                <Scale className="w-3.5 h-3.5 text-amber-400" />
                <span>Simulasi Posisi Rekening Setelah Diproses</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
              <div className="flex justify-between bg-zinc-800/90 px-2.5 py-2 rounded-lg border border-zinc-700">
                <span className="font-sans text-zinc-300">Sisa Piutang:</span>
                <strong className="text-amber-300">{formatRupiah(sisaPiutangAkhir)}</strong>
              </div>
              <div className="flex justify-between bg-zinc-800/90 px-2.5 py-2 rounded-lg border border-zinc-700">
                <span className="font-sans text-zinc-300">Sisa Titipan:</span>
                <strong className="text-emerald-300">{formatRupiah(sisaHutangAkhir)}</strong>
              </div>
            </div>
            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-2">
              <span className="text-zinc-300 font-semibold">
                Tampilan &ldquo;Yang Harus Dibayar&rdquo; Nanti:
              </span>
              <span
                className={`font-mono tabular-nums font-black text-sm ${
                  selisihHutangAkhir > 0
                    ? 'text-emerald-400'
                    : selisihPiutangAkhir > 0
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                {labelYangHarusDibayarAkhir}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Tanggal Transaksi
              </label>
              <input
                type="date"
                value={tanggalInput}
                onChange={(e) => setTanggalInput(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono text-xs bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Catatan / Keterangan Transaksi (Opsional)
              </label>
              <input
                type="text"
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder={
                  isAmbilDuluMode
                    ? 'Contoh: Ambil uang panen untuk modal kebun dulu (belum potong bon)'
                    : 'Contoh: Kliring silang & cairkan sisa titipan (racun rumput dipisah musiman)'
                }
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-zinc-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                (isAmbilDuluMode
                  ? nominalFisik <= 0 || nominalFisik > totalHutangPt
                  : (nominalPotong <= 0 && nominalFisik <= 0) ||
                    (caraAlokasi === 'PILIH_STAY' &&
                      stayBonIds.length > 0 &&
                      totalStayNotesSisa > sisaPiutangSetelahPotong))
              }
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-white rounded-lg font-bold shadow-xs cursor-pointer disabled:opacity-50 ${
                isAmbilDuluMode
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-zinc-900 hover:bg-zinc-800'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Memproses...'
                  : isAmbilDuluMode
                    ? `Serahkan Uang Titipan (${formatRupiah(nominalFisik)})`
                    : `Proses Kliring Silang (${formatRupiah(nominalPotong)})`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
