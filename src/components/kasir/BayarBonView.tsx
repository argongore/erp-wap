import React, { useState, useEffect, useMemo } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  History,
  ArrowRight,
  Pencil,
  HandCoins,
  Wheat,
  RefreshCw,
  Lock,
  Printer,
  Search,
  X,
} from 'lucide-react';
import {
  Mitra,
  ProfilPerusahaan,
  RekapMitraItem,
  Rekening,
  RekeningKoranMitraSummary,
  TransaksiBayarBon,
} from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat, dmyToIsoInput, normalizeDateToDmy } from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { PrintReceiptModal, ReceiptData } from '../common/PrintReceiptModal.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import { SearchableMitraSelect } from '../common/SearchableMitraSelect.tsx';
import { buildThermalReceiptPiutangHutangMitra } from '../../utils/thermalPiutangHutangReceipt.ts';

interface Props {
  mitraList: Mitra[];
  rekeningList: Rekening[];
  bayarBonList: TransaksiBayarBon[];
  initialSelectedMitraId?: string;
  onNavigateToBayarTitipan?: (idMitra: string) => void;
  onSuccess: (receipt: ReceiptData) => void;
  onRefresh: () => void;
}

export const BayarBonView: React.FC<Props> = ({
  mitraList,
  rekeningList,
  bayarBonList,
  initialSelectedMitraId,
  onNavigateToBayarTitipan,
  onSuccess,
  onRefresh,
}) => {
  const activeMitras = useMemo(
    () => mitraList.filter((m) => m.status === 'AKTIF'),
    [mitraList]
  );
  const availableBanks = useMemo(
    () => rekeningList.filter((r) => !r.isVirtual && r.kode !== 'KAS01' && r.status === 'AKTIF'),
    [rekeningList]
  );
  const kas01 = rekeningList.find((r) => r.kode === 'KAS01');
  const sinkronRek = rekeningList.find((r) => r.kode === 'SINKRON');

  const [rekapItems, setRekapItems] = useState<RekapMitraItem[]>([]);
  const [selectedMitraId, setSelectedMitraId] = useState<string>(
    initialSelectedMitraId || activeMitras[0]?.id || ''
  );
  const [hasAutoPickedInitial, setHasAutoPickedInitial] = useState<boolean>(
    Boolean(initialSelectedMitraId)
  );
  const [statementData, setStatementData] = useState<RekeningKoranMitraSummary | null>(null);
  const [loadingStatement, setLoadingStatement] = useState<boolean>(false);

  const [metode, setMetode] = useState<'SINKRON' | 'TUNAI' | 'TRANSFER'>('TUNAI');
  const [sinkronSubMode, setSinkronSubMode] = useState<'POTONG_TITIPAN' | 'KOREKSI_LUNAS'>(
    'KOREKSI_LUNAS'
  );
  const [rekeningTujuan, setRekeningTujuan] = useState<string>(availableBanks[0]?.kode || 'BNI01');
  const [nominalBayarInput, setNominalBayarInput] = useState<string>('');
  const [tanggalBayar, setTanggalBayar] = useState<string>(dmyToIsoInput());
  const [keterangan, setKeterangan] = useState<string>('Pembayaran pelunasan bon mitra');

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [editTxId, setEditTxId] = useState<string | null>(null);
  const [thermalReceipt, setThermalReceipt] = useState<ReceiptData | null>(null);
  const [profilPerusahaan, setProfilPerusahaan] = useState<ProfilPerusahaan | null>(null);
  const [historySearch, setHistorySearch] = useState<string>('');

  const filteredBayarBonList = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return bayarBonList;
    return bayarBonList.filter((b) => {
      const hay = `${b.namaMitra || ''} ${b.idTransaksi || ''} ${b.rekeningTujuan || ''} ${b.metode || ''} ${b.keterangan || ''} ${b.tanggal || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [bayarBonList, historySearch]);

  useEffect(() => {
    api
      .getProfilPerusahaan()
      .then((p) => setProfilPerusahaan(p))
      .catch(() => {});
  }, []);

  // Sync external navigation target if provided
  useEffect(() => {
    if (initialSelectedMitraId) {
      setSelectedMitraId(initialSelectedMitraId);
      setHasAutoPickedInitial(true);
    }
  }, [initialSelectedMitraId]);

  const loadRekapMitra = async () => {
    try {
      const res = await api.getRekapMitra();
      const items = res.items || [];
      setRekapItems(items);
      if (!hasAutoPickedInitial && items.length > 0) {
        // Prioritaskan mitra aktif yang memiliki bon (baik yang siap SINKRON maupun bayar tunai/transfer)
        const firstReadySinkron = items.find(
          (it) => it.status === 'AKTIF' && it.totalBonMitra > 0 && (it.totalTitipPanenMurni ?? 0) > 0
        );
        const firstWithAnyBon = items.find(
          (it) => it.status === 'AKTIF' && it.totalBonMitra > 0
        );
        const picked = firstReadySinkron || firstWithAnyBon;
        if (picked) {
          setSelectedMitraId(picked.id);
        }
        setHasAutoPickedInitial(true);
      }
    } catch {
      // ignore fallback
    }
  };

  useEffect(() => {
    loadRekapMitra();
  }, [bayarBonList.length, mitraList.length]);

  const rekapMap = useMemo(() => {
    const m = new Map<string, RekapMitraItem>();
    for (const item of rekapItems) {
      m.set(item.id, item);
    }
    return m;
  }, [rekapItems]);

  // Urutkan mitra: yang memiliki Bon & Titipan (siap SINKRON) atau Bon aktif paling atas
  const sortedMitras = useMemo(() => {
    return [...activeMitras].sort((a, b) => {
      const ra = rekapMap.get(a.id);
      const rb = rekapMap.get(b.id);
      const bonA = ra?.totalBonMitra || 0;
      const bonB = rb?.totalBonMitra || 0;
      const hasBonA = bonA > 0 ? 1 : 0;
      const hasBonB = bonB > 0 ? 1 : 0;
      if (hasBonA !== hasBonB) return hasBonB - hasBonA;

      const sinkronA = bonA > 0 && (ra?.totalTitipPanenMurni ?? 0) > 0 ? 1 : 0;
      const sinkronB = bonB > 0 && (rb?.totalTitipPanenMurni ?? 0) > 0 ? 1 : 0;
      if (sinkronA !== sinkronB) return sinkronB - sinkronA;

      if (bonA !== bonB) return bonB - bonA;
      return a.nama.localeCompare(b.nama, 'id');
    });
  }, [activeMitras, rekapMap]);

  const applyDefaultModeForStatement = (data: RekeningKoranMitraSummary) => {
    const bonKotor = data.totalBonKeseluruhan || 0;
    const titipAktif = data.totalTitipPanenMurni ?? 0;
    const maksSinkron = Math.min(bonKotor, titipAktif);
    const netBonFisik = Math.max(0, bonKotor - titipAktif);

    if (bonKotor > 0 && titipAktif > 0 && maksSinkron > 0) {
      setMetode('SINKRON');
      setSinkronSubMode('POTONG_TITIPAN');
      setNominalBayarInput(String(maksSinkron));
      setKeterangan(
        'Pelunasan bon via SINKRON (potong langsung dari titipan / uang hasil bumi mitra)'
      );
    } else if (netBonFisik > 0) {
      setSinkronSubMode('KOREKSI_LUNAS');
      setMetode((prev) => (prev === 'SINKRON' ? 'TUNAI' : prev));
      setNominalBayarInput(String(netBonFisik));
      setKeterangan('Pembayaran pelunasan bon mitra');
    } else {
      setSinkronSubMode('KOREKSI_LUNAS');
      setMetode('TUNAI');
      setNominalBayarInput('0');
      setKeterangan('Pembayaran pelunasan bon mitra');
    }
  };

  const fetchSelectedStatement = async (id: string, silent = false) => {
    if (!id) return;
    if (!silent) setLoadingStatement(true);
    setErrorMsg('');
    try {
      const data = await api.getRekeningKoranMitra(id);
      setStatementData(data);
      applyDefaultModeForStatement(data);
    } catch (err: any) {
      if (!silent) setErrorMsg(err.message || 'Gagal memuat saldo bon mitra');
    } finally {
      setLoadingStatement(false);
    }
  };

  // Fetch statement data when selected Mitra changes
  useEffect(() => {
    if (!selectedMitraId) return;
    fetchSelectedStatement(selectedMitraId, false);
  }, [selectedMitraId]);

  // Auto-refresh statement & rekap silently whenever any transaction/edit/nota-lalu occurs
  useEffect(() => {
    const onErpUpdated = () => {
      loadRekapMitra();
      if (selectedMitraId) {
        fetchSelectedStatement(selectedMitraId, true);
      }
    };
    window.addEventListener('erp:data-updated', onErpUpdated);
    return () => window.removeEventListener('erp:data-updated', onErpUpdated);
  }, [selectedMitraId]);

  const bonKotorAwal = statementData?.totalBonKeseluruhan || 0;
  // Gunakan saldo titipan hasil bumi/pinjaman murni (tidak mencampur Hak Gaji Belum Cair karyawan)
  const saldoTitipHasilBumi = statementData?.totalTitipPanenMurni ?? 0;
  const hakGajiBelumCair = statementData?.totalUpahBelumDibayar ?? 0;
  const maksPotongSinkron = Math.min(bonKotorAwal, saldoTitipHasilBumi);
  const canUseSinkron = bonKotorAwal > 0;

  // Sisa bon bersih apabila dibandingkan dengan saldo titipan hasil bumi murni
  const sisaBonFisik = Math.max(0, bonKotorAwal - saldoTitipHasilBumi);
  const sisaBayarPtKeMitra = Math.max(0, saldoTitipHasilBumi - bonKotorAwal);

  const effectiveSinkronMode: 'POTONG_TITIPAN' | 'KOREKSI_LUNAS' =
    maksPotongSinkron > 0 && sinkronSubMode === 'POTONG_TITIPAN'
      ? 'POTONG_TITIPAN'
      : 'KOREKSI_LUNAS';

  // Target batas maksimal sesuai metode yang dipilih
  // Catatan: Metode TUNAI & TRANSFER tidak memotong saldo titipan secara paksa, sehingga batas maksimalnya adalah bonKotorAwal
  const targetMaksBayar =
    metode === 'SINKRON'
      ? effectiveSinkronMode === 'POTONG_TITIPAN'
        ? maksPotongSinkron
        : bonKotorAwal
      : bonKotorAwal;

  const nominalBayar = Number(nominalBayarInput) || 0;
  const isPartial = nominalBayar > 0 && nominalBayar < targetMaksBayar;
  const isFull = nominalBayar > 0 && nominalBayar === targetMaksBayar;
  const isOver = targetMaksBayar > 0 && nominalBayar > targetMaksBayar;

  const sisaBonSetelahTransaksi = Math.max(0, bonKotorAwal - nominalBayar);

  const sisaTitipanSetelahSinkron =
    metode === 'SINKRON' && effectiveSinkronMode === 'POTONG_TITIPAN'
      ? Math.max(0, saldoTitipHasilBumi - nominalBayar)
      : saldoTitipHasilBumi;

  // Kalkulasi otomatis pengurangan Status Nota Kunci (Nominal Uang Tidak Bisa Kembali)
  const nominalNotaNgunciAwal = statementData?.nominalNotaNgunci || 0;
  const totalAlokasiKeBonSaatIni = nominalBayar;
  const estimasiPengurangNotaNgunci =
    nominalBayar > 0 ? Math.min(nominalNotaNgunciAwal, totalAlokasiKeBonSaatIni) : 0;
  const estimasiSisaNotaNgunci = Math.max(0, nominalNotaNgunciAwal - estimasiPengurangNotaNgunci);

  const handleSelectMetode = (nextMetode: 'SINKRON' | 'TUNAI' | 'TRANSFER') => {
    setErrorMsg('');
    setMetode(nextMetode);
    if (nextMetode === 'SINKRON') {
      const nextSub = maksPotongSinkron > 0 ? sinkronSubMode : 'KOREKSI_LUNAS';
      setSinkronSubMode(nextSub);
      const targetVal =
        nextSub === 'POTONG_TITIPAN' && maksPotongSinkron > 0 ? maksPotongSinkron : bonKotorAwal;
      setNominalBayarInput(String(targetVal || 0));
      setKeterangan(
        nextSub === 'POTONG_TITIPAN' && maksPotongSinkron > 0
          ? 'Pelunasan bon via SINKRON (potong langsung dari titipan / uang hasil bumi mitra)'
          : 'Pelunasan bon via SINKRON — Koreksi pencatatan / nota sudah lunas sebelumnya (Rp 0 uang masuk)'
      );
    } else {
      setNominalBayarInput(bonKotorAwal > 0 ? String(bonKotorAwal) : '0');
      setKeterangan('Pembayaran pelunasan bon mitra');
    }
  };

  const handleProcessSubmit = async () => {
    setErrorMsg('');
    if (bonKotorAwal <= 0) {
      setErrorMsg('Mitra ini sudah tidak memiliki sisa bon aktif (Rp 0).');
      return;
    }
    if (metode === 'SINKRON' && !canUseSinkron) {
      setErrorMsg('Mitra ini tidak memiliki sisa bon aktif untuk disinkronkan.');
      return;
    }
    if (nominalBayar <= 0) {
      setErrorMsg('Nominal pelunasan bon harus lebih dari Rp 0');
      return;
    }
    if (nominalBayar > targetMaksBayar) {
      setErrorMsg(
        `Nominal (${formatRupiah(nominalBayar)}) melebihi batas maksimal ${
          metode === 'SINKRON' ? 'potong SINKRON' : 'sisa bon aktif'
        } (${formatRupiah(targetMaksBayar)})`
      );
      return;
    }

    setSubmitting(true);
    try {
      const result: TransaksiBayarBon = await api.processBayarBon({
        idMitra: selectedMitraId,
        nominalBayar,
        metode,
        rekeningTujuan:
          metode === 'SINKRON'
            ? 'SINKRON'
            : metode === 'TRANSFER'
            ? rekeningTujuan
            : 'KAS01',
        tanggal: tanggalBayar,
        keterangan,
        koreksiTanpaPotongTitipan:
          metode === 'SINKRON' && effectiveSinkronMode === 'KOREKSI_LUNAS',
      });

      setShowConfirmModal(false);
      onRefresh();
      loadRekapMitra();

      // Refresh statement data
      const updatedStatement = await api.getRekeningKoranMitra(selectedMitraId);
      setStatementData(updatedStatement);
      applyDefaultModeForStatement(updatedStatement);

      const isResultSinkron =
        result?.metode === 'SINKRON' || result?.rekeningTujuan === 'SINKRON' || metode === 'SINKRON';
      const isPotongTitipResult = (result?.nominalPotongTitipanOtomatis || 0) > 0;

      const detailRows: ReceiptData['detailRows'] = [
        { label: 'Nama Mitra', value: result?.namaMitra || 'Mitra' },
        {
          label: 'Metode Pelunasan',
          value: isResultSinkron
            ? isPotongTitipResult
              ? 'SINKRON (Potong Titipan / Uang Hasil Bumi)'
              : 'SINKRON (Koreksi Lunas Pencatatan · Rp 0 Uang Masuk)'
            : result?.metode || metode,
        },
        {
          label: 'Rekening Sistem / Tujuan',
          value: isResultSinkron
            ? 'SINKRON (Non-Tunai · Rp 0 Kas Keluar/Masuk)'
            : result?.rekeningTujuan || '-',
        },
      ];

      if (isResultSinkron) {
        detailRows.push({
          label: 'Total Bon Mitra Sebelum Sinkron',
          value: result?.totalBonSebelum ?? bonKotorAwal,
        });
        detailRows.push({
          label: 'Saldo Titipan / Uang Hasil Bumi Awal',
          value: saldoTitipHasilBumi,
        });
        detailRows.push({
          label: 'Nominal Bon Dipotong via SINKRON',
          value: result?.nominalBayar ?? nominalBayar,
          isTotal: true,
        });
        detailRows.push({
          label: 'Sisa Bon Mitra Setelah Sinkron',
          value: result?.sisaBonSetelah ?? 0,
          highlight: (result?.sisaBonSetelah ?? 0) > 0,
        });
        detailRows.push({
          label: 'Sisa Uang Titipan Mitra (Siap Dibayar PT)',
          value: Math.max(0, saldoTitipHasilBumi - (result?.nominalBayar ?? nominalBayar)),
        });
      } else {
        if ((result?.nominalPotongTitipanOtomatis || 0) > 0) {
          detailRows.push({
            label: 'Total Bon Awal (Kotor)',
            value: result.totalBonAwalKotor ?? bonKotorAwal,
          });
          detailRows.push({
            label: 'Dipotong Otomatis via SINKRON Titipan',
            value: `- ${formatRupiah(result.nominalPotongTitipanOtomatis || 0)}`,
          });
          detailRows.push({
            label: 'Sisa Bon Bersih Wajib Bayar',
            value: result?.totalBonSebelum ?? sisaBonFisik,
          });
        } else {
          detailRows.push({
            label: 'Total Bon Sebelum Bayar',
            value: result?.totalBonSebelum ?? bonKotorAwal,
          });
        }

        detailRows.push({
          label: 'Nominal Setoran Diterima',
          value: result?.nominalBayar ?? nominalBayar,
          isTotal: true,
        });
        detailRows.push({
          label: 'Sisa Bon Tersisa',
          value: result?.sisaBonSetelah ?? 0,
          highlight: (result?.sisaBonSetelah ?? 0) > 0,
        });
      }

      if ((result?.nominalPengurangNotaNgunci || 0) > 0) {
        detailRows.push({
          label: 'Nominal Nota Kunci Sebelum Bayar',
          value: result?.sisaNotaNgunciSebelum ?? nominalNotaNgunciAwal,
        });
        detailRows.push({
          label: 'Otomatis Mengurangi Uang Tidak Bisa Kembali',
          value: `- ${formatRupiah(result.nominalPengurangNotaNgunci || 0)}`,
        });
        detailRows.push({
          label: 'Sisa Nominal Nota Kunci Setelah Bayar',
          value: result?.sisaNotaNgunciSetelah ?? 0,
        });
      }

      const receipt: ReceiptData = {
        title: isResultSinkron
          ? 'BUKTI SINKRON PELUNASAN BON MITRA'
          : 'KUITANSI RESMI PELUNASAN BON',
        subtitle: isResultSinkron
          ? 'Potong Langsung dari Saldo Titipan / Uang Hasil Bumi (Tanpa Uang Kas Keluar)'
          : isFull
          ? 'Status: LUNAS PENUH'
          : 'Status: PEMBAYARAN SEBAGIAN (ANGSURAN)',
        nomorTransaksi: result?.idTransaksi || `BYR-${Date.now().toString().slice(-4)}`,
        tanggal: result?.tanggal || new Date().toISOString().split('T')[0],
        jam: result?.jam || '00:00:00',
        mitra: result?.namaMitra || 'Mitra',
        rekening: result?.rekeningTujuan || (isResultSinkron ? 'SINKRON' : 'KAS01'),
        kategori: 'BAYAR_BON',
        detailRows,
        catatan: result?.keterangan || keterangan,
        kasir: 'Kasir Wijaya Agro',
      };

      try {
        onSuccess(receipt);
      } catch (err) {
        console.warn('onSuccess callback error in BayarBonView:', err);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses pelunasan bon');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">
              Pelunasan Bon Mitra (Piutang ke PT)
            </h1>
            <span className="text-xs font-semibold text-cyan-900 dark:text-cyan-200">
              · Mendukung Rekening SINKRON (Potong Titipan Tanpa Uang Keluar)
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
            Pelunasan bon mitra melalui setoran Tunai, Transfer Bank, atau pilih <strong>SINKRON</strong> untuk memotong langsung dari uang hasil bumi / titipan mitra.
          </p>
        </div>
      </div>

      {/* Info Rules Box */}
      <div className="p-4 bg-cyan-50/70 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800/70 rounded-xl text-xs text-cyan-950 dark:text-cyan-200 space-y-1">
        <div className="flex items-center space-x-2 font-bold text-cyan-900 dark:text-cyan-200">
          <Info className="w-4 h-4 text-cyan-700 dark:text-cyan-300 shrink-0" />
          <span>Cara Kerja Rekening SINKRON pada Pelunasan Bon:</span>
        </div>
        <p className="text-[11px] leading-relaxed">
          Contoh: Mitra memiliki <strong>Bon Rp 45 Juta</strong> dan <strong>Uang Kopi / Titipan Hasil Bumi Rp 60 Juta</strong>. Pilih metode <strong>SINKRON</strong> lalu klik proses — maka <strong>Bon Rp 45 Juta langsung LUNAS (Rp 0)</strong> tanpa mengeluarkan atau memasukkan kas fisik, dan sisa uang hasil bumi mitra otomatis menjadi <strong>Rp 15 Juta</strong> di menu <strong>Pembayaran PT ke Mitra</strong>.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Form Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Input & Summary */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase tracking-wider">
                1. Pilih Mitra &amp; Cek Posisi Bon vs Titipan Hasil Bumi
              </h2>
              {statementData && !loadingStatement && (
                <button
                  type="button"
                  onClick={() =>
                    setThermalReceipt(
                      buildThermalReceiptPiutangHutangMitra(statementData, {
                        scope: 'SALDO_BERJALAN',
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 border border-amber-300 dark:border-amber-700/80 rounded-lg transition-colors cursor-pointer"
                  title="Cetak struk thermal rincian Piutang (Bon) & Hutang (Titip) mitra ini"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300" />
                  <span>Cetak Thermal Piutang/Hutang</span>
                </button>
              )}
            </div>

            {/* Select Mitra (Searchable) */}
            <div>
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Pilih Mitra <span className="text-rose-500">*</span>
              </label>
              <SearchableMitraSelect
                mitras={sortedMitras}
                value={selectedMitraId}
                onChange={(id) => setSelectedMitraId(id)}
                placeholder="Cari & pilih nama mitra..."
                searchPlaceholder="Ketik nama mitra, kode, atau no HP..."
                accent="emerald"
                showRolePrefix
                getSubLabel={(m) => {
                  const r = rekapMap.get(m.id);
                  const bonKotor = r?.totalBonMitra || 0;
                  const titip = r?.totalTitipPanenMurni ?? 0;
                  const ngunci = r?.nominalNotaNgunci || 0;
                  const ngunciTag = ngunci > 0 ? ` · NOTA KUNCI: ${formatRupiah(ngunci)}` : '';
                  if (bonKotor > 0 && titip >= bonKotor) {
                    return `Bon: ${formatRupiah(bonKotor)} · Titipan: ${formatRupiah(titip)} (Siap SINKRON)${ngunciTag}`;
                  }
                  if (bonKotor > 0 && titip > 0) {
                    return `Bon: ${formatRupiah(bonKotor)} · Titipan: ${formatRupiah(titip)} (Bisa SINKRON)${ngunciTag}`;
                  }
                  if (bonKotor > 0) {
                    return `Sisa Bon: ${formatRupiah(bonKotor)}${ngunciTag}`;
                  }
                  return 'Sisa Bon: Rp 0 (Lunas)';
                }}
              />
            </div>

            {/* Live Bon Breakdown Cards */}
            {loadingStatement ? (
              <div className="p-6 text-center text-xs text-zinc-400">Menghitung rincian bon &amp; titipan mitra...</div>
            ) : statementData ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 text-xs min-w-0 overflow-hidden">
                    <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-semibold uppercase block truncate">
                      Total Bon Mitra
                    </span>
                    <div
                      className="text-sm font-bold text-rose-700 dark:text-rose-300 mt-1 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(bonKotorAwal)}
                    >
                      {formatRupiahSingkat(bonKotorAwal)}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs min-w-0 overflow-hidden">
                    <span className="text-[10px] text-amber-800 dark:text-amber-300 font-semibold uppercase block truncate">
                      Uang Hasil Bumi / Titip
                    </span>
                    <div
                      className="text-sm font-bold text-amber-900 dark:text-amber-200 mt-1 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(saldoTitipHasilBumi)}
                    >
                      {formatRupiahSingkat(saldoTitipHasilBumi)}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-cyan-50/80 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800/70 text-xs min-w-0 overflow-hidden">
                    <span className="text-[10px] text-cyan-800 dark:text-cyan-300 font-semibold uppercase block truncate">
                      Bisa Dipotong SINKRON
                    </span>
                    <div
                      className="text-sm font-bold text-cyan-900 dark:text-cyan-200 mt-1 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(maksPotongSinkron)}
                    >
                      {maksPotongSinkron > 0 ? formatRupiahSingkat(maksPotongSinkron) : 'Rp 0'}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/80 text-xs min-w-0 overflow-hidden">
                    <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-bold uppercase block truncate">
                      SISA BON SETOR FISIK
                    </span>
                    <div
                      className="text-base font-extrabold text-emerald-950 dark:text-emerald-200 mt-1 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(sisaBonFisik)}
                    >
                      {formatRupiahSingkat(sisaBonFisik)}
                    </div>
                  </div>
                </div>

                {hakGajiBelumCair > 0 && (
                  <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                    <span>
                      Hak Gaji Karyawan Belum Cair (dicairkan terpisah di menu Penggajian, tetap utuh saat pelunasan bon ini):
                    </span>
                    <strong className="font-mono tabular-nums shrink-0">
                      {formatRupiah(hakGajiBelumCair)}
                    </strong>
                  </div>
                )}

                {/* Panel Pengurangan Otomatis Nominal Tidak Bisa Kembali (Mitra Berstatus Nota Kunci) */}
                {nominalNotaNgunciAwal > 0 && (
                  <div className="p-4 bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-xs space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <Lock className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" />
                      <div className="space-y-1 flex-1">
                        <div className="font-bold text-rose-950 dark:text-rose-200">
                          Mitra Berstatus Nota Kunci — Pembayaran Otomatis Mengurangi Uang Tidak Bisa Kembali
                        </div>
                        <p className="text-rose-900/90 dark:text-rose-200 text-[11px] leading-relaxed">
                          Sistem otomatis memprioritaskan pelunasan pada <strong>Nota Kunci</strong> terlebih dahulu sehingga total nominal uang yang tidak bisa kembali langsung berkurang saat transaksi disimpan.
                        </p>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 space-y-1 font-mono text-[11px] tabular-nums">
                      <div className="flex justify-between text-zinc-600 dark:text-slate-300">
                        <span className="font-sans">Nominal Nota Kunci (Tidak Bisa Kembali) Saat Ini:</span>
                        <span className="font-bold text-rose-800 dark:text-rose-300">{formatRupiah(nominalNotaNgunciAwal)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                        <span className="font-sans">Otomatis Berkurang dari Pembayaran Ini:</span>
                        <span className="font-bold">- {formatRupiah(estimasiPengurangNotaNgunci)}</span>
                      </div>
                      <div className="flex justify-between pt-1.5 border-t border-zinc-200 dark:border-slate-700/80 text-zinc-900 dark:text-slate-100">
                        <span className="font-sans font-bold">Sisa Nominal Tidak Bisa Kembali Setelah Bayar:</span>
                        <span className={`font-extrabold ${estimasiSisaNotaNgunci === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-800 dark:text-rose-300'}`}>
                          {formatRupiah(estimasiSisaNotaNgunci)}
                          {estimasiSisaNotaNgunci === 0 ? ' (Lunas & Pulih)' : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Banner SINKRON: Potong Titipan atau Koreksi Lunas Non-Kas */}
                {canUseSinkron && (
                  <div className="p-4 bg-cyan-50/80 dark:bg-cyan-950/40 border border-cyan-300 dark:border-cyan-700/80 rounded-xl text-xs space-y-2.5">
                    <div className="flex items-start space-x-2.5">
                      <RefreshCw className="w-4 h-4 text-cyan-700 dark:text-cyan-300 shrink-0 mt-0.5" />
                      <div className="space-y-1 flex-1">
                        <div className="font-bold text-cyan-950 dark:text-cyan-200">
                          {saldoTitipHasilBumi > 0
                            ? 'Tersedia Pelunasan Bon via Rekening SINKRON (Potong Titipan / Koreksi Lunas Non-Kas)'
                            : 'Tersedia Pelunasan Piutang via Rekening SINKRON (Koreksi Lunas Non-Kas · Rp 0 Uang Masuk)'}
                        </div>
                        <p className="text-cyan-900 dark:text-cyan-200 text-[11px] leading-relaxed">
                          {saldoTitipHasilBumi > 0 ? (
                            <>
                              <strong>{statementData.namaMitra}</strong> memiliki bon{' '}
                              <strong className="font-mono">{formatRupiah(bonKotorAwal)}</strong> dan saldo titipan / uang hasil bumi{' '}
                              <strong className="font-mono">{formatRupiah(saldoTitipHasilBumi)}</strong>. Pilih{' '}
                              <strong>SINKRON</strong> di bawah untuk memotong dari titipan atau melunaskan koreksi pencatatan tanpa uang masuk kas/bank.
                            </>
                          ) : (
                            <>
                              Jika <strong>{statementData.namaMitra}</strong> mampu membuktikan nota piutang senilai{' '}
                              <strong className="font-mono">{formatRupiah(bonKotorAwal)}</strong> sebenarnya sudah dibayar / lunas sebelumnya (kesalahan pencatatan), pilih metode{' '}
                              <strong>SINKRON</strong> di bawah agar piutang langsung <strong>LUNAS</strong> tanpa ada uang kas/bank yang masuk.
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {saldoTitipHasilBumi > 0 && (
                      <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-800/70 space-y-1 font-mono text-[11px]">
                        <div className="flex justify-between text-zinc-600 dark:text-slate-300">
                          <span className="font-sans">Saldo Titipan / Uang Hasil Bumi Saat Ini:</span>
                          <span className="font-bold text-zinc-900 dark:text-slate-100">{formatRupiah(saldoTitipHasilBumi)}</span>
                        </div>
                        <div className="flex justify-between text-rose-700 dark:text-rose-300">
                          <span className="font-sans">Bon Mitra yang Dapat Dipotong SINKRON:</span>
                          <span className="font-bold">- {formatRupiah(maksPotongSinkron)}</span>
                        </div>
                        <div className="flex justify-between pt-1.5 border-t border-zinc-200 dark:border-slate-700/80 text-cyan-900 dark:text-cyan-200">
                          <span className="font-sans font-bold">Sisa Bon Setelah SINKRON:</span>
                          <span className="font-extrabold">
                            {formatRupiah(Math.max(0, bonKotorAwal - maksPotongSinkron))}{' '}
                            {bonKotorAwal <= saldoTitipHasilBumi ? '(LUNAS)' : ''}
                          </span>
                        </div>
                        <div className="flex justify-between text-amber-900 dark:text-amber-200">
                          <span className="font-sans font-bold">Sisa Uang Hasil Bumi (PT Bayar ke Mitra):</span>
                          <span className="font-extrabold">{formatRupiah(sisaBayarPtKeMitra)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Mitra sudah tidak memiliki bon sama sekali (misal setelah selesai di-SINKRON) */}
                {bonKotorAwal === 0 && (
                  <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        <strong>{statementData.namaMitra}</strong> sudah bersih dari kewajiban bon (Sisa Bon: <strong>Rp 0</strong>).
                      </span>
                    </div>
                    {sisaBayarPtKeMitra > 0 && onNavigateToBayarTitipan && (
                      <button
                        type="button"
                        onClick={() => onNavigateToBayarTitipan(selectedMitraId)}
                        className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        <HandCoins className="w-3.5 h-3.5" />
                        <span>Lanjut Pembayaran PT ke Mitra ({formatRupiah(sisaBayarPtKeMitra)})</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : null}

            {/* Input Metode & Nominal Pelunasan */}
            <div className="pt-2 border-t border-zinc-100 dark:border-slate-800 space-y-3.5">
              <label className="block text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase tracking-wider">
                2. Pilih Metode Rekening &amp; Nominal Pelunasan Bon
              </label>

              {/* Payment Method (3 Options: SINKRON, TUNAI, TRANSFER) */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1.5">
                  Pilih Metode / Rekening Pelunasan <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={!canUseSinkron}
                    onClick={() => handleSelectMetode('SINKRON')}
                    className={`py-2.5 px-3 text-center rounded-lg font-bold text-xs border transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed ${
                      metode === 'SINKRON'
                        ? 'bg-cyan-700 text-white border-cyan-700 shadow-xs'
                        : 'bg-cyan-50/70 dark:bg-cyan-950/40 text-cyan-900 dark:text-cyan-200 border-cyan-300 dark:border-cyan-700/80 hover:bg-cyan-100 dark:hover:bg-cyan-900/60'
                    } disabled:opacity-45`}
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>Sinkron (Non-Kas / Koreksi)</span>
                  </button>

                  <button
                    type="button"
                    disabled={bonKotorAwal <= 0}
                    onClick={() => handleSelectMetode('TUNAI')}
                    className={`py-2.5 px-3 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer disabled:cursor-not-allowed ${
                      metode === 'TUNAI'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                    } disabled:opacity-45`}
                  >
                    Tunai (Masuk KAS01)
                  </button>

                  <button
                    type="button"
                    disabled={bonKotorAwal <= 0}
                    onClick={() => handleSelectMetode('TRANSFER')}
                    className={`py-2.5 px-3 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer disabled:cursor-not-allowed ${
                      metode === 'TRANSFER'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                    } disabled:opacity-45`}
                  >
                    Transfer Rekening Bank
                  </button>
                </div>
              </div>

              {/* Detail Rekening Sesuai Metode */}
              {metode === 'SINKRON' ? (
                <div className="p-3 bg-cyan-50/80 dark:bg-cyan-950/40 rounded-lg border border-cyan-200 dark:border-cyan-800/70 text-xs space-y-2">
                  {maksPotongSinkron > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSinkronSubMode('POTONG_TITIPAN');
                          setNominalBayarInput(String(maksPotongSinkron));
                          setKeterangan(
                            'Pelunasan bon via SINKRON (potong langsung dari titipan / uang hasil bumi mitra)'
                          );
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold text-left cursor-pointer ${
                          effectiveSinkronMode === 'POTONG_TITIPAN'
                            ? 'bg-cyan-700 text-white border-cyan-800'
                            : 'bg-white dark:bg-slate-900 text-cyan-900 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800/70 hover:bg-cyan-100/60 dark:hover:bg-cyan-900/60'
                        }`}
                      >
                        Potong Saldo Titipan ({formatRupiahSingkat(maksPotongSinkron)})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSinkronSubMode('KOREKSI_LUNAS');
                          setNominalBayarInput(String(bonKotorAwal));
                          setKeterangan(
                            'Pelunasan bon via SINKRON — Koreksi pencatatan / nota sudah lunas sebelumnya (Rp 0 uang masuk)'
                          );
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold text-left cursor-pointer ${
                          effectiveSinkronMode === 'KOREKSI_LUNAS'
                            ? 'bg-cyan-700 text-white border-cyan-800'
                            : 'bg-white dark:bg-slate-900 text-cyan-900 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800/70 hover:bg-cyan-100/60 dark:hover:bg-cyan-900/60'
                        }`}
                      >
                        Koreksi Lunas Pencatatan (Tanpa Potong Titipan)
                      </button>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                    <span className="text-cyan-900 dark:text-cyan-200">Rekening Kliring Sistem:</span>
                    <span className="font-mono font-bold text-cyan-950 dark:text-cyan-200">
                      SINKRON (
                      {effectiveSinkronMode === 'POTONG_TITIPAN'
                        ? sinkronRek?.nama || 'Potong Titipan / Uang Hasil Bumi'
                        : 'Koreksi Lunas Pencatatan'}
                      )
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-cyan-900 dark:text-cyan-200">Uang Kas Keluar / Masuk:</span>
                    <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                      Rp 0 (Tidak Menggerakkan Uang Fisik Kas/Bank)
                    </span>
                  </div>
                  <div className="text-[11px] text-cyan-800 dark:text-cyan-300 pt-0.5">
                    {effectiveSinkronMode === 'POTONG_TITIPAN' ? (
                      <>
                        Langsung memotong Saldo Titipan / Uang Hasil Bumi milik{' '}
                        <strong>{statementData?.namaMitra || 'Mitra'}</strong> sehingga bon berkurang permanen di buku mitra.
                      </>
                    ) : (
                      <>
                        Digunakan saat mitra membuktikan nota piutang sebenarnya sudah lunas/terbayar sebelumnya (kesalahan pencatatan). Piutang langsung dilunaskan via <strong>SINKRON</strong> tanpa uang masuk dan tanpa memotong saldo titipan.
                      </>
                    )}
                  </div>
                </div>
              ) : metode === 'TUNAI' ? (
                <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-zinc-600 dark:text-slate-300">Rekening Tujuan Penerima:</span>
                    <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">KAS01 (Kas Utama)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-600 dark:text-slate-300">Saldo KAS01 Saat Ini:</span>
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">{formatRupiah(kas01?.saldoSaatIni || 0)}</span>
                  </div>
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                    Kas fisik di kasir akan bertambah langsung sebesar nominal setoran bon
                    {saldoTitipHasilBumi > 0 ? ' (tanpa memotong Saldo Titipan / Uang Hasil Bumi mitra).' : '.'}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 p-3 bg-sky-50/70 dark:bg-sky-950/30 rounded-lg border border-sky-200 dark:border-sky-800/70 text-xs">
                  <RekeningColorPicker
                    label="Pilih Rekening Bank / Berangkas Penerima Dana"
                    required
                    value={rekeningTujuan}
                    onChange={setRekeningTujuan}
                    accounts={availableBanks}
                    compact
                  />
                  {saldoTitipHasilBumi > 0 && (
                    <div className="text-[10px] text-sky-800 dark:text-sky-300">
                      Dana transfer langsung masuk ke rekening bank terpilih tanpa memotong Saldo Titipan / Uang Hasil Bumi mitra.
                    </div>
                  )}
                </div>
              )}

              {/* Nominal Input */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  {metode === 'SINKRON'
                    ? effectiveSinkronMode === 'POTONG_TITIPAN'
                      ? 'Nominal Bon yang Dipotong dari Uang Hasil Bumi / Titipan (Rp)'
                      : 'Nominal Piutang yang Dilunaskan via SINKRON Koreksi (Rp)'
                    : 'Nominal Uang Setoran Diterima Kasir dari Mitra (Rp)'}{' '}
                  <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="number"
                    min="0"
                    max={targetMaksBayar || undefined}
                    disabled={targetMaksBayar <= 0}
                    value={nominalBayarInput}
                    onChange={(e) => setNominalBayarInput(e.target.value)}
                    className="flex-1 px-3 py-2.5 border border-zinc-300 dark:border-slate-700 rounded-lg text-sm font-mono font-bold focus:ring-1 focus:ring-emerald-600 disabled:bg-zinc-100 dark:disabled:bg-slate-800 disabled:text-zinc-400 dark:disabled:text-slate-500"
                  />
                  {targetMaksBayar > 0 && (
                    <button
                      type="button"
                      onClick={() => setNominalBayarInput(targetMaksBayar.toString())}
                      className={`px-3 py-2.5 text-xs font-bold rounded-lg transition-colors shrink-0 cursor-pointer ${
                        metode === 'SINKRON'
                          ? 'bg-cyan-100 dark:bg-cyan-900/40 hover:bg-cyan-200 dark:hover:bg-cyan-800/60 text-cyan-900 dark:text-cyan-200'
                          : 'bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 dark:hover:bg-emerald-800/60 text-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {metode === 'SINKRON'
                        ? `Sinkron Penuh (${formatRupiahSingkat(targetMaksBayar)})`
                        : `Bayar Lunas (${formatRupiahSingkat(targetMaksBayar)})`}
                    </button>
                  )}
                </div>
                <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 mt-1">{formatRupiah(nominalBayar)}</div>
              </div>

              {/* Status Indicator */}
              {isFull && (
                <div
                  className={`p-2.5 rounded-lg border text-xs font-medium ${
                    metode === 'SINKRON'
                      ? 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-900 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800/70'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                  }`}
                >
                  {metode === 'SINKRON' ? (
                    effectiveSinkronMode === 'POTONG_TITIPAN' ? (
                      <>
                        ✓ Sinkron Penuh — Bon sebesar <strong>{formatRupiah(nominalBayar)}</strong> langsung dipotong dari uang hasil bumi/titipan tanpa kas keluar. Sisa bon menjadi{' '}
                        <strong>{formatRupiah(sisaBonSetelahTransaksi)}</strong> dan sisa uang hasil bumi mitra menjadi{' '}
                        <strong>{formatRupiah(sisaTitipanSetelahSinkron)}</strong>.
                      </>
                    ) : (
                      <>
                        ✓ Sinkron Koreksi Penuh — Piutang sebesar <strong>{formatRupiah(nominalBayar)}</strong> dilunaskan menjadi <strong>Rp 0</strong> via SINKRON (Rp 0 uang masuk kas/bank, tanpa memotong titipan).
                      </>
                    )
                  ) : (
                    <>
                      ✓ Pembayaran Lunas Penuh — Seluruh sisa kewajiban bon mitra ({formatRupiah(targetMaksBayar)}) akan ditutup menjadi LUNAS.
                    </>
                  )}
                </div>
              )}
              {isPartial && (
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 rounded-lg border border-amber-200 dark:border-amber-800/70 text-xs font-medium">
                  ℹ Pelunasan Sebagian — Sisa bon mitra setelah transaksi ini:{' '}
                  <strong>{formatRupiah(sisaBonSetelahTransaksi)}</strong>.
                </div>
              )}
              {isOver && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 rounded-lg border border-rose-200 dark:border-rose-800/70 text-xs font-medium">
                  ⚠ Nominal melebihi batas maksimal ({formatRupiah(targetMaksBayar)})!
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Tanggal Pelunasan (Fleksibel)
                  </label>
                  <input
                    type="date"
                    value={tanggalBayar}
                    onChange={(e) => setTanggalBayar(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">Keterangan / Catatan</label>
                  <input
                    type="text"
                    disabled={targetMaksBayar <= 0}
                    placeholder="Misal: Sinkron potong bon dari uang kopi mitra"
                    value={keterangan}
                    onChange={(e) => setKeterangan(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs disabled:bg-zinc-100 dark:disabled:bg-slate-800"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={nominalBayar <= 0 || targetMaksBayar <= 0 || isOver}
                onClick={() => setShowConfirmModal(true)}
                className={`w-full py-2.5 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all cursor-pointer disabled:cursor-not-allowed ${
                  metode === 'SINKRON'
                    ? 'bg-cyan-700 hover:bg-cyan-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {bonKotorAwal <= 0
                  ? 'Mitra Tidak Memiliki Sisa Bon (Rp 0)'
                  : metode === 'SINKRON'
                  ? `Proses Pelunasan Bon via SINKRON (${formatRupiah(nominalBayar)})`
                  : `Proses Pelunasan Bon (${formatRupiah(nominalBayar)})`}
              </button>
            </div>
          </div>
        </div>

        {/* Right: History Bayar Bon */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-zinc-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <History className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                  <h2 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase">Riwayat Pelunasan Bon</h2>
                </div>
                <span className="text-xs text-zinc-500 dark:text-slate-400 tabular-nums">
                  {historySearch.trim()
                    ? `${filteredBayarBonList.length} / ${bayarBonList.length}`
                    : `${bayarBonList.length} Transaksi`}
                </span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Cari riwayat berdasarkan nama mitra, no. nota, atau rekening..."
                  className="w-full pl-8 pr-7 py-1.5 bg-zinc-50 dark:bg-slate-800/70 border border-zinc-200 dark:border-slate-700 rounded-lg text-xs text-zinc-900 dark:text-slate-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                {historySearch && (
                  <button
                    type="button"
                    onClick={() => setHistorySearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Hapus pencarian riwayat"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto text-xs">
              {filteredBayarBonList.length === 0 ? (
                <div className="py-12 text-center text-zinc-400">
                  {historySearch.trim()
                    ? `Tidak ada riwayat pelunasan untuk "${historySearch.trim()}"`
                    : 'Belum ada riwayat pembayaran bon'}
                </div>
              ) : (
                filteredBayarBonList.map((b) => {
                  const isRowSinkron =
                    b.metode === 'SINKRON' ||
                    b.metode === 'KOMPENSASI_TITIP' ||
                    b.rekeningTujuan === 'SINKRON' ||
                    Boolean(b.isKompensasiTitipan);
                  return (
                    <div key={b.idTransaksi} className="p-3.5 hover:bg-zinc-50/70 dark:hover:bg-slate-800/80 transition-colors space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">{b.idTransaksi}</span>
                        <span
                          className={`font-bold font-mono ${
                            isRowSinkron ? 'text-cyan-800 dark:text-cyan-300' : 'text-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          {formatRupiah(b.nominalBayar)}
                        </span>
                      </div>

                      <div className="flex justify-between text-[11px] text-zinc-600 dark:text-slate-300">
                        <span>
                          Mitra: <strong>{b.namaMitra}</strong>
                        </span>
                        <span>
                          Rekening:{' '}
                          <strong className={`font-mono ${isRowSinkron ? 'text-cyan-900 dark:text-cyan-200' : ''}`}>
                            {b.rekeningTujuan}
                          </strong>{' '}
                          ({isRowSinkron ? 'SINKRON Non-Tunai' : b.metode})
                        </span>
                      </div>

                      <div className="flex justify-between text-[10px] text-zinc-500 dark:text-slate-400 pt-0.5">
                        <span>Sebelum: {formatRupiah(b.totalBonSebelum)}</span>
                        <span>
                          Sisa Bon:{' '}
                          <strong className={b.sisaBonSetelah > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}>
                            {formatRupiah(b.sisaBonSetelah)}
                          </strong>
                        </span>
                      </div>
                      {(b.nominalPengurangNotaNgunci || 0) > 0 && (
                        <div className="flex justify-between text-[10px] text-rose-800 dark:text-rose-300 bg-rose-50/80 dark:bg-rose-950/40 px-2 py-1 rounded border border-rose-100 dark:border-rose-900/60 font-medium">
                          <span>Pengurang Nota Kunci:</span>
                          <span className="font-mono font-bold tabular-nums">
                            - {formatRupiah(b.nominalPengurangNotaNgunci || 0)}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-1">
                        <span className="truncate max-w-[180px]">{b.keterangan}</span>
                        <div className="flex items-center gap-2">
                          <span>
                            {b.tanggal} · {b.jam}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditTxId(b.idTransaksi)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-700 dark:text-slate-200 hover:text-white border border-zinc-200 dark:border-slate-700/80 font-semibold text-[10px] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div
              className={`p-4 text-white font-bold text-sm flex justify-between items-center ${
                metode === 'SINKRON' ? 'bg-cyan-800' : 'bg-emerald-800'
              }`}
            >
              <span>
                {metode === 'SINKRON'
                  ? 'Konfirmasi Pelunasan Bon via SINKRON'
                  : 'Konfirmasi Pelunasan Bon Mitra'}
              </span>
              <button
                onClick={() => setShowConfirmModal(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Tanggal Pelunasan:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                    {normalizeDateToDmy(tanggalBayar)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Nama Mitra:</span>
                  <span className="font-bold text-zinc-900 dark:text-slate-100">{statementData?.namaMitra}</span>
                </div>

                {metode === 'SINKRON' ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 dark:text-slate-400">Total Bon Mitra Saat Ini:</span>
                      <span className="font-mono font-semibold text-rose-700 dark:text-rose-300">
                        {formatRupiah(bonKotorAwal)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 dark:text-slate-400">Saldo Uang Hasil Bumi / Titipan:</span>
                      <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                        {formatRupiah(saldoTitipHasilBumi)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 dark:text-slate-400">Rekening Kliring:</span>
                      <span className="font-mono font-bold text-cyan-800 dark:text-cyan-300">
                        {effectiveSinkronMode === 'KOREKSI_LUNAS'
                          ? 'SINKRON Koreksi Lunas (Rp 0 Kas Masuk)'
                          : 'SINKRON (Rp 0 Kas Keluar/Masuk)'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-zinc-200 dark:border-slate-700/80">
                      <span className="text-zinc-700 dark:text-slate-200 font-bold">
                        {effectiveSinkronMode === 'KOREKSI_LUNAS'
                          ? 'Nominal Dilunaskan via SINKRON:'
                          : 'Nominal Dipotong via SINKRON:'}
                      </span>
                      <span className="font-bold text-sm text-cyan-800 dark:text-cyan-300 font-mono">
                        {formatRupiah(nominalBayar)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-zinc-600 dark:text-slate-300 pt-1">
                      <span>Sisa Bon Mitra Setelahnya:</span>
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                        {formatRupiah(sisaBonSetelahTransaksi)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-amber-900 dark:text-amber-200">
                      <span>Sisa Uang Hasil Bumi Mitra:</span>
                      <span className="font-mono font-bold">
                        {formatRupiah(sisaTitipanSetelahSinkron)}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 dark:text-slate-400">Total Bon Mitra Saat Ini:</span>
                      <span className="font-semibold text-zinc-800 dark:text-slate-100 font-mono">{formatRupiah(bonKotorAwal)}</span>
                    </div>
                    {saldoTitipHasilBumi > 0 && (
                      <div className="flex justify-between text-amber-800 dark:text-amber-300">
                        <span>Saldo Titipan / Hasil Bumi (Tetap Utuh):</span>
                        <span className="font-mono font-semibold">{formatRupiah(saldoTitipHasilBumi)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-zinc-500 dark:text-slate-400">Rekening Masuk Kas:</span>
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                        {metode === 'TUNAI' ? 'KAS01' : rekeningTujuan}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                      <span className="text-zinc-500 dark:text-slate-400 font-bold">Nominal Setoran Diterima:</span>
                      <span className="font-bold text-sm text-emerald-800 dark:text-emerald-300 font-mono">
                        {formatRupiah(nominalBayar)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-zinc-500 dark:text-slate-400 pt-1">
                      <span>Sisa Bon Mitra Setelahnya:</span>
                      <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                        {formatRupiah(sisaBonSetelahTransaksi)}
                      </span>
                    </div>
                  </>
                )}

                {estimasiPengurangNotaNgunci > 0 && (
                  <div className="pt-2 mt-2 border-t border-rose-200 dark:border-rose-800/70 space-y-1 text-[11px]">
                    <div className="flex justify-between text-emerald-800 dark:text-emerald-300 font-semibold">
                      <span>Otomatis Mengurangi Nota Kunci:</span>
                      <span className="font-mono font-bold tabular-nums">
                        - {formatRupiah(estimasiPengurangNotaNgunci)}
                      </span>
                    </div>
                    <div className="flex justify-between text-rose-900 dark:text-rose-200">
                      <span>Sisa Uang Tidak Bisa Kembali:</span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatRupiah(estimasiSisaNotaNgunci)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="px-3 py-1.5 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-md font-medium cursor-pointer"
                >
                  Batal / Cek Lagi
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleProcessSubmit}
                  className={`px-4 py-1.5 text-white font-bold rounded-md disabled:opacity-50 cursor-pointer ${
                    metode === 'SINKRON'
                      ? 'bg-cyan-700 hover:bg-cyan-800'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {submitting
                    ? 'Memproses...'
                    : metode === 'SINKRON'
                    ? 'Konfirmasi & Potong via SINKRON'
                    : 'Konfirmasi & Terima Pembayaran'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Universal Edit Detail Pembayaran Bon */}
      <ModalEditTransaksiUniversal
        isOpen={Boolean(editTxId)}
        transactionId={editTxId}
        jenisHint="BAYAR_BON"
        onClose={() => setEditTxId(null)}
        onSuccess={() => {
          onRefresh();
          loadRekapMitra();
          if (selectedMitraId) {
            api
              .getRekeningKoranMitra(selectedMitraId)
              .then((data) => {
                setStatementData(data);
                applyDefaultModeForStatement(data);
              })
              .catch(() => {});
          }
        }}
      />

      <PrintReceiptModal
        receipt={thermalReceipt}
        onClose={() => setThermalReceipt(null)}
        profilPerusahaan={profilPerusahaan}
      />
    </div>
  );
};
