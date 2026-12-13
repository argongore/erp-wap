import React, { useState, useEffect, useMemo } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import {
  X,
  Wallet,
  Building2,
  CheckCircle2,
  AlertCircle,
  Calendar,
  FileSpreadsheet,
  UserCheck,
  ArrowRight,
  BookOpen,
  Wheat,
  History,
  Printer,
  PiggyBank,
} from 'lucide-react';
import { api, KaryawanWithBon } from '../../api/client.ts';
import {
  CatatanUpahHarian,
  DetailHarianKaryawanResponse,
  NamaDivisi,
  ProfilPerusahaan,
  Rekening,
  TransaksiPenggajian,
  TANPA_DIVISI_VALUE,
  getAnakPerusahaanKaryawanOptions,
  isRekeningBolehMinus,
} from '../../server/types.ts';
import { dmyToIsoInput } from '../../utils/format.ts';
import { PrintReceiptModal, ReceiptData } from '../common/PrintReceiptModal.tsx';
import { buildThermalReceiptDraftPencairan } from '../../utils/thermalPayrollReceipt.ts';

export type ModeBayarGajiModal = 'AKUMULASI_HARIAN' | 'BULAN_SEBELUMNYA_LANGSUNG';

interface BayarGajiKaryawanModalProps {
  initialKaryawanId?: string;
  initialBulan?: number;
  initialTahun?: number;
  initialMode?: ModeBayarGajiModal;
  initialTanggalBayarIso?: string;
  allKaryawan: KaryawanWithBon[];
  rekeningList: Rekening[];
  onClose: () => void;
  onSuccess: (slip: TransaksiPenggajian) => void;
  onNavigateToRekeningMitra?: (idMitra: string) => void;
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

const DIVISI_LIST: string[] = [
  'Gudang Wijaya Agro',
  'Wijaya Karya',
  'Wijaya Transport',
  'CV Wijaya Agro',
  'PT Wijaya Agro Perkasa',
  'Okussa',
];

const formatRp = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val || 0);

const formatIsoToDmyDisplay = (iso: string): string => {
  if (!iso) return '-';
  const parts = iso.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return iso;
};

export const isRealPayableRekening = (r: Rekening): boolean =>
  r.status === 'AKTIF' &&
  !r.isVirtual &&
  r.kategori !== 'VIRTUAL_SISTEM' &&
  r.kategori !== 'OPERASIONAL_DIVISI' &&
  r.kode !== 'BON01' &&
  r.kode !== 'TIT01' &&
  r.kode !== 'SINKRON' &&
  (!r.kode.startsWith('REK-') ||
    Boolean(r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN' || r.isRekeningTitip || r.kategori === 'REKENING_TITIP'));

export const BayarGajiKaryawanModal: React.FC<BayarGajiKaryawanModalProps> = ({
  initialKaryawanId,
  initialBulan,
  initialTahun,
  initialMode = 'AKUMULASI_HARIAN',
  initialTanggalBayarIso,
  allKaryawan,
  rekeningList,
  onClose,
  onSuccess,
  onNavigateToRekeningMitra,
}) => {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
  const prevMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear;
  const firstOfCurrentMonthIso = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;

  const activeEmployees = useMemo(
    () => allKaryawan.filter((k) => k.status === 'AKTIF' || k.id === initialKaryawanId),
    [allKaryawan, initialKaryawanId]
  );

  const [modePembayaranGaji, setModePembayaranGaji] = useState<ModeBayarGajiModal>(initialMode);

  const [selectedKaryawanId, setSelectedKaryawanId] = useState<string>(
    initialKaryawanId ||
      activeEmployees.find((k) => (k.totalUpahBelumDibayar || 0) > 0)?.id ||
      activeEmployees[0]?.id ||
      ''
  );

  const selectedKaryawan = useMemo(
    () => allKaryawan.find((k) => k.id === selectedKaryawanId) || null,
    [allKaryawan, selectedKaryawanId]
  );

  const [detailData, setDetailData] = useState<DetailHarianKaryawanResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Default ketat ke 'BULAN_INI' agar pencairan bulan sebelumnya (mis. November)
  // TIDAK pernah otomatis menyedot upah harian bulan berjalan/berikutnya (mis. Desember).
  const [filterScope, setFilterScope] = useState<'BULAN_INI' | 'SEMUA_BELUM_CAIR'>('BULAN_INI');
  const [bulan, setBulan] = useState<number>(
    initialBulan || (initialMode === 'BULAN_SEBELUMNYA_LANGSUNG' ? prevMonth : currentMonth)
  );
  const [tahun, setTahun] = useState<number>(
    initialTahun || (initialMode === 'BULAN_SEBELUMNYA_LANGSUNG' ? prevMonthYear : currentYear)
  );

  const [selectedUpahIds, setSelectedUpahIds] = useState<string[]>([]);
  const [gajiBulanLaluInput, setGajiBulanLaluInput] = useState<number>(0);
  const [ikutkanUpahBulanLalu, setIkutkanUpahBulanLalu] = useState<boolean>(true);
  const [bonusInput, setBonusInput] = useState<number>(0);

  const [persentasePotong, setPersentasePotong] = useState<number>(0);
  const [nominalPotongKustom, setNominalPotongKustom] = useState<number>(0);

  // Opsi Penggabungan / Penarikan Saldo Uang Titip Sebelumnya (TIT01) dalam 1 alur pencairan
  const [modePakaiTitipan, setModePakaiTitipan] = useState<'TIDAK_PAKAI' | 'PAKAI_SEMUA' | 'PAKAI_SEBAGIAN'>('TIDAK_PAKAI');
  const [nominalPakaiTitipanKustom, setNominalPakaiTitipanKustom] = useState<number>(0);

  // Opsi Alokasi Sisa Gaji: Ambil Semua, Ambil Bertahap (Sisa Tetap Belum Cair), Ambil Sebagian + Titip Sisa, atau Titip Semua (100%)
  const [modeAlokasiSisaGaji, setModeAlokasiSisaGaji] = useState<
    'AMBIL_SEMUA' | 'AMBIL_BERTAHAP' | 'SEBAGIAN_TITIP' | 'TITIP_SEMUA'
  >('AMBIL_SEMUA');
  const [nominalDiambilSebagian, setNominalDiambilSebagian] = useState<number>(0);

  const [divisi, setDivisi] = useState<NamaDivisi | string>('Gudang Wijaya Agro');
  const [metodePembayaran, setMetodePembayaran] = useState<'TUNAI' | 'TRANSFER' | 'SPLIT' | 'SINKRON'>('TUNAI');
  const [rekeningSumber, setRekeningSumber] = useState<string>('KAS01');
  const [rekeningSumberTransfer, setRekeningSumberTransfer] = useState<string>('');
  const [nominalCashSplit, setNominalCashSplit] = useState<number>(0);
  const [tanggalBayar, setTanggalBayar] = useState<string>(
    initialTanggalBayarIso ||
      (initialMode === 'BULAN_SEBELUMNYA_LANGSUNG' ? firstOfCurrentMonthIso : dmyToIsoInput())
  );
  const [keterangan, setKeterangan] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [profilPerusahaan, setProfilPerusahaan] = useState<ProfilPerusahaan | null>(null);
  const [thermalReceipt, setThermalReceipt] = useState<ReceiptData | null>(null);

  useEffect(() => {
    api
      .getProfilPerusahaan()
      .then((p) => {
        if (p) setProfilPerusahaan(p);
      })
      .catch(() => null);
  }, []);

  // Hanya rekening Kas Tunai & Bank PT riil (TIDAK termasuk Buku Operasional Divisi REK-* yang bersaldo Rp 0 di awal bulan)
  const realRekenings = useMemo(
    () => rekeningList.filter(isRealPayableRekening),
    [rekeningList]
  );

  const bankTransferRekenings = useMemo(
    () => realRekenings.filter((r) => r.kode !== 'KAS01'),
    [realRekenings]
  );

  const kasirUtamaRek = useMemo(
    () => realRekenings.find((r) => r.kode === 'KAS01') || realRekenings[0],
    [realRekenings]
  );

  const handleSwitchMode = (nextMode: ModeBayarGajiModal) => {
    setModePembayaranGaji(nextMode);
    setErrorMsg('');
    if (nextMode === 'BULAN_SEBELUMNYA_LANGSUNG') {
      // Otomatis arahkan ke Bulan Sebelumnya (misal Oktober) & Tanggal Pencairan 1 Bulan Ini (misal 1 Nov)
      setBulan(prevMonth);
      setTahun(prevMonthYear);
      setTanggalBayar(firstOfCurrentMonthIso);
      if (gajiBulanLaluInput <= 0 && selectedKaryawan?.gajiPokok && selectedKaryawan.gajiPokok > 0) {
        setGajiBulanLaluInput(selectedKaryawan.gajiPokok);
      }
    }
  };

  useEffect(() => {
    if (!selectedKaryawanId) {
      setDetailData(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoadingDetail(true);
      setErrorMsg('');
      try {
        const res = await api.getDetailHarianKaryawan(selectedKaryawanId);
        if (cancelled) return;
        setDetailData(res);
        setBonusInput(0);
        setModePakaiTitipan('TIDAK_PAKAI');
        setNominalPakaiTitipanKustom(0);
        setModeAlokasiSisaGaji('AMBIL_SEMUA');
        setNominalDiambilSebagian(0);

        const empDiv = (res.karyawan.divisi || res.karyawan.departemen || 'Gudang Wijaya Agro') as NamaDivisi;
        setDivisi(empDiv);

        // Jika dibuka tanpa initialBulan (mis. dari Menu Pencairan Gaji di awal Desember),
        // dan bulan aktif saat ini tidak punya upah belum cair (atau ada tunggakan bulan sebelumnya),
        // arahkan otomatis ke bulan paling awal yang memiliki upah belum cair agar bulan berjalan tidak ikut tersedot.
        if (!initialBulan && modePembayaranGaji === 'AKUMULASI_HARIAN') {
          const allUnpaidRes = (res.logHarian || []).filter((u) => u.status === 'TERCATAT');
          const parsedPeriods = allUnpaidRes
            .map((u) => {
              const p = (u.tanggalKerja || '').split('/');
              if (p.length < 3) return null;
              const m = Number(p[1]);
              const y = Number(p[2]);
              if (!m || !y) return null;
              return { m, y, key: y * 100 + m };
            })
            .filter((x): x is { m: number; y: number; key: number } => Boolean(x));
          if (parsedPeriods.length > 0) {
            parsedPeriods.sort((a, b) => a.key - b.key);
            const earliest = parsedPeriods[0];
            setBulan(earliest.m);
            setTahun(earliest.y);
            setFilterScope('BULAN_INI');
          }
        }

        if (modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG') {
          const std = res.karyawan.standarGajiPokok || selectedKaryawan?.gajiPokok || 0;
          if (std > 0) setGajiPokokIfZero(std);
        }

        if (metodePembayaran === 'TUNAI') {
          setRekeningSumber(kasirUtamaRek?.kode || 'KAS01');
        } else if (metodePembayaran === 'TRANSFER') {
          setRekeningSumber(bankTransferRekenings[0]?.kode || kasirUtamaRek?.kode || 'KAS01');
        } else if (metodePembayaran === 'SPLIT') {
          setRekeningSumber(kasirUtamaRek?.kode || 'KAS01');
          setRekeningSumberTransfer((prev) => prev || bankTransferRekenings[0]?.kode || '');
        }
      } catch (err: any) {
        if (!cancelled) setErrorMsg(err.message || 'Gagal memuat rincian upah karyawan');
      } finally {
        if (!cancelled) setLoadingDetail(false);
      }
    };
    const setGajiPokokIfZero = (val: number) => {
      setGajiBulanLaluInput((prev) => (prev > 0 ? prev : val));
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [selectedKaryawanId]);

  const unpaidRowsSelectedMonth = useMemo((): CatatanUpahHarian[] => {
    const allUnpaid = (detailData?.logHarian || []).filter((u) => u.status === 'TERCATAT');
    return allUnpaid.filter((u) => {
      const parts = (u.tanggalKerja || '').split('/');
      if (parts.length < 3) return false;
      return Number(parts[1]) === bulan && Number(parts[2]) === tahun;
    });
  }, [detailData, bulan, tahun]);

  const unpaidRowsFiltered = useMemo((): CatatanUpahHarian[] => {
    const allUnpaid = (detailData?.logHarian || []).filter((u) => u.status === 'TERCATAT');
    if (filterScope === 'SEMUA_BELUM_CAIR') return allUnpaid;
    return unpaidRowsSelectedMonth;
  }, [detailData, filterScope, unpaidRowsSelectedMonth]);

  useEffect(() => {
    setSelectedUpahIds(unpaidRowsFiltered.map((u) => u.id));
  }, [unpaidRowsFiltered]);

  const selectedUnpaidRows = useMemo(
    () => unpaidRowsFiltered.filter((u) => selectedUpahIds.includes(u.id)),
    [unpaidRowsFiltered, selectedUpahIds]
  );

  const crossMonthSelectedRows = useMemo(() => {
    return selectedUnpaidRows.filter((u) => {
      const parts = (u.tanggalKerja || '').split('/');
      if (parts.length < 3) return false;
      return Number(parts[1]) !== bulan || Number(parts[2]) !== tahun;
    });
  }, [selectedUnpaidRows, bulan, tahun]);

  const crossMonthLabels = useMemo(() => {
    const labels = new Set<string>();
    for (const u of crossMonthSelectedRows) {
      const parts = (u.tanggalKerja || '').split('/');
      if (parts.length >= 3) {
        const m = Number(parts[1]);
        const y = Number(parts[2]);
        if (m >= 1 && m <= 12 && y > 0) {
          labels.add(`${NAMA_BULAN[m - 1]} ${y}`);
        }
      }
    }
    return Array.from(labels);
  }, [crossMonthSelectedRows]);

  const totalUpahHarianTerpilih = useMemo(
    () => selectedUnpaidRows.reduce((s, u) => s + (u.totalUpahHarian || 0), 0),
    [selectedUnpaidRows]
  );

  const totalUpahBulanDipilihBelumCair = useMemo(
    () => unpaidRowsSelectedMonth.reduce((s, u) => s + (u.totalUpahHarian || 0), 0),
    [unpaidRowsSelectedMonth]
  );

  const hariDalamBulanTerpilih = useMemo(() => new Date(tahun, bulan, 0).getDate(), [tahun, bulan]);
  const hariMasukBulanTerpilih = useMemo(() => {
    const logs = (detailData?.logHarian || []).filter((u) => {
      if ((u.totalUpahHarian || 0) <= 0) return false;
      const parts = (u.tanggalKerja || '').split('/');
      if (parts.length < 3) return false;
      return Number(parts[1]) === bulan && Number(parts[2]) === tahun;
    });
    return new Set(logs.map((u) => u.tanggalKerja)).size;
  }, [detailData, bulan, tahun]);
  const hariTidakMasukBulanTerpilih = Math.max(0, hariDalamBulanTerpilih - hariMasukBulanTerpilih);

  const totalGajiKotor =
    modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
      ? Math.max(0, gajiBulanLaluInput) +
        (ikutkanUpahBulanLalu ? totalUpahBulanDipilihBelumCair : 0) +
        Math.max(0, bonusInput)
      : totalUpahHarianTerpilih + Math.max(0, bonusInput);

  const kasbonBarang = detailData?.karyawan.totalKasbonBarang ?? selectedKaryawan?.kasbonBarang ?? 0;
  const kasbonUang = detailData?.karyawan.totalKasbonUang ?? selectedKaryawan?.kasbonUang ?? 0;
  const totalKasbonAktif = kasbonBarang + kasbonUang;

  const saldoTitipPanenMitra =
    detailData?.ringkasanUangTitip?.saldoTitipAktif ??
    detailData?.karyawan.totalTitipHasilPanen ??
    selectedKaryawan?.totalTitipHasilPanen ??
    0;
  const prevMonthName = NAMA_BULAN[prevMonth - 1] || 'Bulan Lalu';
  const idMitraTerkait =
    detailData?.karyawan.idMitraTerkait ||
    selectedKaryawan?.idMitraTerkait ||
    (selectedKaryawan ? `MTR-${selectedKaryawan.id}` : '');

  const nominalPakaiTitipan = useMemo(() => {
    if (saldoTitipPanenMitra <= 0) return 0;
    if (modePakaiTitipan === 'PAKAI_SEMUA') return saldoTitipPanenMitra;
    if (modePakaiTitipan === 'PAKAI_SEBAGIAN') {
      return Math.min(Math.max(0, Math.round(nominalPakaiTitipanKustom || 0)), saldoTitipPanenMitra);
    }
    return 0;
  }, [saldoTitipPanenMitra, modePakaiTitipan, nominalPakaiTitipanKustom]);

  const totalHakTersedia = totalGajiKotor + nominalPakaiTitipan;

  let nominalPotonganKasbon = 0;
  if (totalKasbonAktif > 0 && totalHakTersedia > 0) {
    if (persentasePotong === -1) {
      nominalPotonganKasbon = Math.min(Math.max(0, nominalPotongKustom), totalKasbonAktif, totalHakTersedia);
    } else if (persentasePotong > 0) {
      const target = Math.round((totalKasbonAktif * persentasePotong) / 100);
      nominalPotonganKasbon = Math.min(target, totalKasbonAktif, totalHakTersedia);
    }
  }

  const hakGajiSetelahPotongBon = Math.max(0, totalHakTersedia - nominalPotonganKasbon);
  const sisaKasbonSetelahGaji = Math.max(0, totalKasbonAktif - nominalPotonganKasbon);

  const nominalSisaBelumCair = useMemo(() => {
    if (hakGajiSetelahPotongBon <= 0) return 0;
    if (modeAlokasiSisaGaji === 'AMBIL_BERTAHAP') {
      const ambil = Math.min(Math.max(0, Math.round(nominalDiambilSebagian || 0)), hakGajiSetelahPotongBon);
      return Math.max(0, hakGajiSetelahPotongBon - ambil);
    }
    return 0;
  }, [hakGajiSetelahPotongBon, modeAlokasiSisaGaji, nominalDiambilSebagian]);

  const nominalDititipkan = useMemo(() => {
    if (hakGajiSetelahPotongBon <= 0) return 0;
    if (modeAlokasiSisaGaji === 'TITIP_SEMUA') return hakGajiSetelahPotongBon;
    if (modeAlokasiSisaGaji === 'SEBAGIAN_TITIP') {
      const ambil = Math.min(Math.max(0, Math.round(nominalDiambilSebagian || 0)), hakGajiSetelahPotongBon);
      return Math.max(0, hakGajiSetelahPotongBon - ambil);
    }
    return 0;
  }, [hakGajiSetelahPotongBon, modeAlokasiSisaGaji, nominalDiambilSebagian]);

  // Uang riil yang keluar dari Kasir / Bank (setelah pakai titip, potong bon, titip sisa gaji, & sisa belum cair bertahap)
  const gajiBersihDiterima = Math.max(
    0,
    hakGajiSetelahPotongBon - nominalDititipkan - nominalSisaBelumCair
  );
  const saldoTitipSetelahGaji = Math.max(0, saldoTitipPanenMitra - nominalPakaiTitipan + nominalDititipkan);

  const isSinkronMode = metodePembayaran === 'SINKRON' || rekeningSumber === 'SINKRON';
  const isSplitMode = metodePembayaran === 'SPLIT' && !isSinkronMode;
  const effectiveRekeningKode = isSinkronMode
    ? 'SINKRON'
    : metodePembayaran === 'TUNAI'
    ? kasirUtamaRek?.kode || 'KAS01'
    : metodePembayaran === 'SPLIT'
    ? rekeningSumberTransfer || bankTransferRekenings[0]?.kode || ''
    : rekeningSumber;

  const cashDiterima = useMemo(() => {
    if (isSinkronMode || gajiBersihDiterima <= 0) return 0;
    if (metodePembayaran === 'TUNAI') return gajiBersihDiterima;
    if (metodePembayaran === 'SPLIT') {
      return Math.min(Math.max(0, Math.round(nominalCashSplit || 0)), gajiBersihDiterima);
    }
    return 0;
  }, [isSinkronMode, gajiBersihDiterima, metodePembayaran, nominalCashSplit]);

  const transferDiterima = useMemo(() => {
    if (isSinkronMode || gajiBersihDiterima <= 0) return 0;
    if (metodePembayaran === 'TRANSFER') return gajiBersihDiterima;
    if (metodePembayaran === 'SPLIT') {
      return Math.max(0, gajiBersihDiterima - cashDiterima);
    }
    return 0;
  }, [isSinkronMode, gajiBersihDiterima, metodePembayaran, cashDiterima]);

  const selectedRekObj = isSinkronMode
    ? undefined
    : realRekenings.find((r) => r.kode === effectiveRekeningKode);
  const selectedRekTransferObj = isSplitMode
    ? bankTransferRekenings.find((r) => r.kode === effectiveRekeningKode) || bankTransferRekenings[0]
    : undefined;

  const saldoCashTidakCukup =
    isSplitMode &&
    cashDiterima > 0 &&
    kasirUtamaRek &&
    !isRekeningBolehMinus(kasirUtamaRek)
      ? kasirUtamaRek.saldoSaatIni < cashDiterima
      : false;
  const saldoTransferTidakCukup =
    isSplitMode &&
    transferDiterima > 0 &&
    selectedRekTransferObj &&
    !isRekeningBolehMinus(selectedRekTransferObj)
      ? selectedRekTransferObj.saldoSaatIni < transferDiterima
      : false;
  const saldoTidakCukup = isSplitMode
    ? saldoCashTidakCukup || saldoTransferTidakCukup
    : !isSinkronMode &&
      gajiBersihDiterima > 0 &&
      selectedRekObj &&
      !isRekeningBolehMinus(selectedRekObj)
    ? selectedRekObj.saldoSaatIni < gajiBersihDiterima
    : false;

  const periodeLabel = `${NAMA_BULAN[bulan - 1]} ${tahun}`;
  const yearOptions = Array.from(new Set([currentYear - 2, currentYear - 1, currentYear, currentYear + 1])).sort();

  const toggleRow = (id: string) => {
    setSelectedUpahIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKaryawanId) {
      setErrorMsg('Pilih karyawan terlebih dahulu.');
      return;
    }
    if (totalGajiKotor < 0) {
      setErrorMsg('Total gaji kotor tidak boleh bernilai negatif.');
      return;
    }
    if (
      modeAlokasiSisaGaji === 'AMBIL_BERTAHAP' &&
      nominalSisaBelumCair > 0 &&
      gajiBersihDiterima <= 0 &&
      nominalPotonganKasbon <= 0 &&
      nominalPakaiTitipan <= 0
    ) {
      setErrorMsg('Isi nominal yang diambil sekarang (Cash/Transfer) atau potongan piutang terlebih dahulu untuk pencairan bertahap.');
      return;
    }
    if ((metodePembayaran === 'TRANSFER' || metodePembayaran === 'SPLIT') && !isSinkronMode && transferDiterima > 0 && bankTransferRekenings.length === 0) {
      setErrorMsg('Tidak ada rekening Bank aktif untuk metode TRANSFER. Pilih metode CASH (TUNAI) atau SINKRON.');
      return;
    }
    if (saldoTidakCukup) {
      if (isSplitMode) {
        if (saldoCashTidakCukup && kasirUtamaRek) {
          setErrorMsg(
            `Saldo ${kasirUtamaRek.nama} (${formatRp(kasirUtamaRek.saldoSaatIni)}) tidak mencukupi untuk porsi Cash ${formatRp(cashDiterima)}.`
          );
          return;
        }
        if (saldoTransferTidakCukup && selectedRekTransferObj) {
          setErrorMsg(
            `Saldo ${selectedRekTransferObj.nama} (${formatRp(selectedRekTransferObj.saldoSaatIni)}) tidak mencukupi untuk porsi Transfer ${formatRp(transferDiterima)}.`
          );
          return;
        }
      } else if (selectedRekObj) {
        setErrorMsg(
          `Saldo ${selectedRekObj.nama} (${formatRp(selectedRekObj.saldoSaatIni)}) tidak mencukupi untuk gaji bersih ${formatRp(gajiBersihDiterima)}.`
        );
        return;
      }
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const [yy, mm, dd] = (tanggalBayar || '').split('-');
      const formattedTanggalBayar =
        yy && mm && dd ? `${dd}/${mm}/${yy}` : tanggalBayar;

      const splitPaymentPayload = isSplitMode
        ? {
            metodePembayaran: 'SPLIT' as const,
            rekeningSumber: selectedRekTransferObj?.kode || kasirUtamaRek?.kode || 'KAS01',
            nominalTunai: cashDiterima,
            rekeningSumberTunai: kasirUtamaRek?.kode || 'KAS01',
            nominalTransfer: transferDiterima,
            rekeningSumberTransfer: selectedRekTransferObj?.kode || '',
          }
        : {
            metodePembayaran: isSinkronMode ? ('SINKRON' as const) : metodePembayaran,
            rekeningSumber: effectiveRekeningKode,
          };

      if (modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG') {
        const idsBulanLalu =
          ikutkanUpahBulanLalu && unpaidRowsSelectedMonth.length > 0
            ? unpaidRowsSelectedMonth.map((u) => u.id)
            : [];

        const slip: TransaksiPenggajian = await api.settleHakUpahKaryawan(selectedKaryawanId, {
          divisi,
          tanggalBayar: formattedTanggalBayar,
          tanggalKerja: formattedTanggalBayar,
          tipeGaji: 'BULANAN',
          periodeBulan: `Gaji Bulan ${periodeLabel}`,
          upahHarianIds: idsBulanLalu,
          abaikanUpahHarian: idsBulanLalu.length === 0,
          gajiPokokTambahan: Math.max(0, gajiBulanLaluInput),
          tunjangan: 0,
          bonus: bonusInput > 0 ? bonusInput : 0,
          ...splitPaymentPayload,
          persentasePotongKasbon: persentasePotong === -1 ? 0 : persentasePotong,
          nominalPotongKustom: persentasePotong === -1 ? nominalPotongKustom : undefined,
          nominalPakaiTitipan: nominalPakaiTitipan > 0 ? nominalPakaiTitipan : 0,
          nominalDititipkan: nominalDititipkan > 0 ? nominalDititipkan : 0,
          nominalSisaBelumCair: nominalSisaBelumCair > 0 ? nominalSisaBelumCair : 0,
          keterangan:
            keterangan.trim() ||
            `Pembayaran Gaji Bulan Sebelumnya (${periodeLabel}) - Dicairkan tgl ${formattedTanggalBayar}${
              nominalPakaiTitipan > 0 ? ` · Pakai Titip ${formatRp(nominalPakaiTitipan)}` : ''
            }${
              nominalSisaBelumCair > 0 ? ` · Sisa Belum Cair ${formatRp(nominalSisaBelumCair)}` : ''
            }${
              nominalDititipkan > 0 ? ` · Dititipkan ${formatRp(nominalDititipkan)}` : ''
            }`,
        });

        onSuccess(slip);
        return;
      }

      if (selectedUnpaidRows.length === 0) {
        throw new Error(
          'Belum ada input gaji per hari kerja yang belum dicairkan. Untuk membayar gaji bulan sebelumnya (misal Gaji Oktober dicairkan tgl 1 Nov) tanpa input harian, klik tab "Bayar Gaji Bulan Sebelumnya (Oktober / Langsung)" di atas.'
        );
      }

      const selectedMonthLabelList = Array.from(
        new Set(
          selectedUnpaidRows
            .map((u) => {
              const p = (u.tanggalKerja || '').split('/');
              if (p.length < 3) return null;
              const m = Number(p[1]);
              const y = Number(p[2]);
              return m >= 1 && m <= 12 && y > 0 ? { key: y * 100 + m, label: `${NAMA_BULAN[m - 1]} ${y}` } : null;
            })
            .filter((x): x is { key: number; label: string } => Boolean(x))
            .sort((a, b) => a.key - b.key)
            .map((x) => x.label)
        )
      );
      const resolvedPeriodeSubmit =
        selectedMonthLabelList.length === 1
          ? selectedMonthLabelList[0]
          : selectedMonthLabelList.length > 1
          ? selectedMonthLabelList.join(' + ')
          : periodeLabel;

      const slip: TransaksiPenggajian = await api.settleHakUpahKaryawan(selectedKaryawanId, {
        divisi,
        tanggalBayar: formattedTanggalBayar,
        tanggalKerja: formattedTanggalBayar,
        tipeGaji: 'HARIAN',
        periodeBulan: resolvedPeriodeSubmit,
        upahHarianIds: selectedUpahIds,
        abaikanUpahHarian: false,
        gajiPokokTambahan: 0,
        tunjangan: 0,
        bonus: bonusInput > 0 ? bonusInput : 0,
        ...splitPaymentPayload,
        persentasePotongKasbon: persentasePotong === -1 ? 0 : persentasePotong,
        nominalPotongKustom: persentasePotong === -1 ? nominalPotongKustom : undefined,
        nominalPakaiTitipan: nominalPakaiTitipan > 0 ? nominalPakaiTitipan : 0,
        nominalDititipkan: nominalDititipkan > 0 ? nominalDititipkan : 0,
        nominalSisaBelumCair: nominalSisaBelumCair > 0 ? nominalSisaBelumCair : 0,
        keterangan:
          keterangan.trim() ||
          `Pencairan Gaji Hari Kerja (${selectedUnpaidRows.length} item) - ${resolvedPeriodeSubmit}${
            nominalPakaiTitipan > 0 ? ` · Pakai Titip ${formatRp(nominalPakaiTitipan)}` : ''
          }${
            nominalSisaBelumCair > 0 ? ` · Sisa Belum Cair ${formatRp(nominalSisaBelumCair)}` : ''
          }${
            nominalDititipkan > 0 ? ` · Dititipkan ${formatRp(nominalDititipkan)}` : ''
          }`,
      });

      onSuccess(slip);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses pembayaran gaji karyawan.');
    } finally {
      setSubmitting(false);
    }
  };

  const unpaidAllCount = (detailData?.logHarian || []).filter((u) => u.status === 'TERCATAT').length;

  const handlePreviewThermalDraft = () => {
    if (!selectedKaryawan) return;
    const logsForThermal =
      modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
        ? ikutkanUpahBulanLalu
          ? unpaidRowsSelectedMonth
          : []
        : selectedUnpaidRows;

    const receipt = buildThermalReceiptDraftPencairan({
      namaKaryawan: selectedKaryawan.nama,
      nik: selectedKaryawan.nik,
      jabatan: selectedKaryawan.jabatan,
      divisi: String(divisi || selectedKaryawan.divisi || 'Gudang Wijaya Agro'),
      periodeLabel:
        modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
          ? `Gaji Bulan ${periodeLabel}`
          : filterScope === 'BULAN_INI'
          ? periodeLabel
          : `Akumulasi s/d ${periodeLabel}`,
      tanggalCetakDmy: formatIsoToDmyDisplay(tanggalBayar),
      dailyLogs: logsForThermal,
      includeStatusTag: false,
      title: 'RINCIAN PENCAIRAN GAJI',
      gajiPokokTambahan:
        modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG' ? Math.max(0, gajiBulanLaluInput) : 0,
      bonus: Math.max(0, bonusInput),
      totalGajiKotor,
      kasbonUang,
      kasbonBarang,
      totalKasbonAwal: totalKasbonAktif,
      potonganKasbon: nominalPotonganKasbon,
      persentasePotongKasbon: persentasePotong > 0 ? persentasePotong : undefined,
      sisaKasbonAkhir: sisaKasbonSetelahGaji,
      saldoTitipPanen: saldoTitipPanenMitra,
      hakGajiSetelahPotongBon,
      nominalDititipkan,
      gajiBersihDiterima,
      totalLabel: nominalDititipkan > 0 ? 'DIAMBIL TUNAI / TRANSFER' : 'GAJI BERSIH DITERIMA',
      metodePembayaran: isSinkronMode ? 'SINKRON' : metodePembayaran,
      rekeningSumber:
        nominalDititipkan > 0 && gajiBersihDiterima === 0 && !isSinkronMode
          ? 'TIT01'
          : effectiveRekeningKode,
      statusLabel: 'DRAFT PENCAIRAN (CEK KARYAWAN)',
      catatan:
        keterangan.trim() ||
        `Rincian pencairan gaji ${periodeLabel} (cair tgl ${formatIsoToDmyDisplay(tanggalBayar)})`,
    });
    setThermalReceipt(receipt);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700/80 w-full max-w-4xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="bg-slate-900 px-6 py-4 flex items-center justify-between text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base sm:text-lg leading-tight">
                {modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
                  ? `Pembayaran Gaji Bulan Sebelumnya (${periodeLabel})`
                  : 'Pencairan Gaji Karyawan (Per Hari Kerja)'}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
                  ? `Khusus bayar gaji bulan lalu (misal Oktober) tanpa perlu input absensi harian · Uang keluar tercatat di Arus Kas Harian pada tanggal pencairan`
                  : 'Cairkan akumulasi upah kerja harian karyawan · Otomatis tercatat ke Uang Keluar Arus Kas Harian'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="bg-slate-100 dark:bg-slate-800 px-5 py-3 border-b border-slate-200 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSwitchMode('AKUMULASI_HARIAN')}
            className={`px-3.5 py-2.5 rounded-xl text-left border transition-all flex items-center gap-2.5 cursor-pointer ${
              modePembayaranGaji === 'AKUMULASI_HARIAN'
                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/80'
            }`}
          >
            <FileSpreadsheet
              className={`w-4 h-4 shrink-0 ${
                modePembayaranGaji === 'AKUMULASI_HARIAN' ? 'text-emerald-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">1. Cairkan Akumulasi Hari Kerja</div>
              <div
                className={`text-[10px] truncate ${
                  modePembayaranGaji === 'AKUMULASI_HARIAN' ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Dari catatan upah harian yang belum cair ({unpaidAllCount} hari)
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchMode('BULAN_SEBELUMNYA_LANGSUNG')}
            className={`px-3.5 py-2.5 rounded-xl text-left border transition-all flex items-center gap-2.5 cursor-pointer ${
              modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
                ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                : 'bg-amber-50/80 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-700/80 hover:bg-amber-100/80 dark:hover:bg-amber-900/60'
            }`}
          >
            <History
              className={`w-4 h-4 shrink-0 ${
                modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG' ? 'text-amber-100' : 'text-amber-700 dark:text-amber-300'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5 truncate">
                <span>2. Bayar Gaji Bulan Sebelumnya ({prevMonthName})</span>
              </div>
              <div
                className={`text-[10px] truncate ${
                  modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG' ? 'text-amber-100' : 'text-amber-800 dark:text-amber-300'
                }`}
              >
                Input nominal langsung tanpa absen harian · Cair Tgl 1 {NAMA_BULAN[currentMonth - 1]}
              </div>
            </div>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {errorMsg && (
            <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl flex items-start gap-2.5 text-rose-700 dark:text-rose-300 text-xs font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 1. Pilih Karyawan & Periode Bulan Gaji */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80">
            <div className="md:col-span-6">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Pilih Karyawan Penerima Gaji
              </label>
              <select
                value={selectedKaryawanId}
                onChange={(e) => setSelectedKaryawanId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-bold border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.nama} ({emp.nik})
                    {(emp.totalUpahBelumDibayar || 0) > 0
                      ? ` · Upah Belum Cair: ${formatRp(emp.totalUpahBelumDibayar || 0)}`
                      : ''}
                    {emp.totalKasbonAktif > 0 ? ` · Kasbon: ${formatRp(emp.totalKasbonAktif)}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" /> Periode Bulan Gaji
              </label>
              <select
                value={bulan}
                onChange={(e) => setBulan(Number(e.target.value))}
                className="w-full px-3 py-2.5 text-sm font-semibold border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {NAMA_BULAN.map((nb, idx) => (
                  <option key={nb} value={idx + 1}>
                    {nb}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-1.5">
                Tahun Periode
              </label>
              <select
                value={tahun}
                onChange={(e) => setTahun(Number(e.target.value))}
                className="w-full px-3 py-2.5 text-sm font-semibold border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Info Terpadu Karyawan = Mitra */}
          {selectedKaryawan && (saldoTitipPanenMitra > 0 || (selectedKaryawan.totalGajiSudahDibayar || 0) > 0) && (
            <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Wheat className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                  Status Akun Terpadu: Karyawan &amp; Mitra ({selectedKaryawan.nama})
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  {saldoTitipPanenMitra > 0 ? (
                    <>
                      Memiliki <strong>Saldo Titip Hasil Panen</strong> di Rekening Mitra sebesar{' '}
                      <strong className="font-mono tabular-nums">{formatRp(saldoTitipPanenMitra)}</strong>. Pembayaran gaji di menu ini <strong>hanya mencairkan hak gaji/upah kerja</strong> dan tidak memotong uang titip hasil panen mitra.
                    </>
                  ) : (
                    <>
                      Total histori gaji yang sudah pernah dicairkan ke karyawan ini:{' '}
                      <strong className="font-mono tabular-nums">{formatRp(selectedKaryawan.totalGajiSudahDibayar || 0)}</strong>. Semua riwayat gaji tercatat otomatis di Rekening Mitra.
                    </>
                  )}
                </p>
              </div>
              {onNavigateToRekeningMitra && idMitraTerkait && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateToRekeningMitra(idMitraTerkait);
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 text-xs font-bold transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Buka Rekening Mitra
                </button>
              )}
            </div>
          )}

          {/* 2. MODE KHUSUS: BAYAR GAJI BULAN SEBELUMNYA (OKTOBER) LANGSUNG */}
          {modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG' ? (
            <div className="p-4 sm:p-5 rounded-xl border-2 border-amber-300 dark:border-amber-700/80 bg-amber-50/50 dark:bg-amber-950/40 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
                    <History className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                    <span>Input Nominal Gaji Bulan Sebelumnya ({periodeLabel})</span>
                  </h4>
                  <p className="text-xs text-amber-900/80 dark:text-amber-200 mt-0.5 leading-relaxed">
                    Gunakan menu ini untuk membayar gaji periode sebelum pemakaian sistem (misal <strong>Gaji Bulan Oktober</strong>) yang uang kasnya baru diambil/dicairkan pada <strong>1 November</strong>. Catatan absen harian bulan November tidak akan ikut terganggu.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBulan(10);
                    setTanggalBayar(`${tahun}-11-01`);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
                >
                  Set Gaji Oktober → Cair 1 Nov
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                    Nominal Gaji Pokok Bulan {periodeLabel} (Rp) <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={gajiBulanLaluInput}
                    onChange={(e) => setGajiBulanLaluInput(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="Contoh: 2500000 atau 0"
                    className="w-full px-3.5 py-2.5 text-base font-mono tabular-nums font-bold border border-amber-400 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[0, 1500000, 2000000, 2500000, 3000000, 3500000, 4000000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGajiBulanLaluInput(preset)}
                        className={`px-2 py-1 rounded-md text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                          gajiBulanLaluInput === preset
                            ? 'bg-amber-700 text-white border-amber-700'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                        }`}
                      >
                        {preset === 0 ? 'Rp 0' : `${(preset / 1000000).toLocaleString('id-ID')} Jt`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                    Tambahan Bonus / Lembur Bulan {periodeLabel} (Opsional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={bonusInput || ''}
                    onChange={(e) => setBonusInput(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 text-base font-mono tabular-nums font-bold border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5">
                    Total Gaji Kotor {periodeLabel}:{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">{formatRp(totalGajiKotor)}</strong>
                  </p>
                </div>
              </div>

              {unpaidRowsSelectedMonth.length > 0 && (
                <label className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 flex items-start gap-2.5 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={ikutkanUpahBulanLalu}
                    onChange={(e) => setIkutkanUpahBulanLalu(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-700 text-amber-600 dark:text-amber-400 focus:ring-amber-500"
                  />
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      Sekalian lunasi {unpaidRowsSelectedMonth.length} catatan upah di bulan {periodeLabel} ({formatRp(totalUpahBulanDipilihBelumCair)})
                    </span>
                    <span className="block text-slate-600 dark:text-slate-300 mt-0.5">
                      Ditemukan catatan upah tanggal {unpaidRowsSelectedMonth.map((u) => u.tanggalKerja).join(', ')} yang masih berstatus Belum Cair. Centang agar otomatis ditandai LUNAS (isi Rp 0 pada kolom Gaji Pokok di atas jika nominal sudah terwakili catatan tersebut).
                    </span>
                  </div>
                </label>
              )}
            </div>
          ) : (
            /* 2B. MODE REGULER: AKUMULASI HARI KERJA */
            <>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    Rekap Kehadiran Periode {periodeLabel}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Gaji dihitung per hari kerja karyawan. Untuk bayar gaji bulan lalu tanpa input harian, klik tab <strong>2. Bayar Gaji Bulan Sebelumnya ({prevMonthName})</strong> di atas.
                  </p>
                </div>
                <div className="flex items-center gap-4 font-mono tabular-nums">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 font-sans block text-[10px]">Hari Masuk</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 text-sm">{hariMasukBulanTerpilih} Hari</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 font-sans block text-[10px]">Tidak Masuk</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200 text-sm">{hariTidakMasukBulanTerpilih} Hari</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 font-sans block text-[10px]">Belum Cair</span>
                    <span className="font-bold text-amber-700 dark:text-amber-300 text-sm">{unpaidAllCount} Hari</span>
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-700/80 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
                      Daftar Input Gaji per Hari Kerja Belum Cair
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setFilterScope('BULAN_INI')}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        filterScope === 'BULAN_INI'
                          ? 'bg-emerald-700 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Hanya {periodeLabel} ({unpaidRowsSelectedMonth.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterScope('SEMUA_BELUM_CAIR')}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        filterScope === 'SEMUA_BELUM_CAIR'
                          ? 'bg-amber-600 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Semua Bulan ({unpaidAllCount})
                    </button>
                  </div>
                </div>

                {crossMonthSelectedRows.length > 0 && (
                  <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-300 dark:border-amber-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Perhatian Lintas Bulan:</strong> Ada{' '}
                        <strong>{crossMonthSelectedRows.length} catatan</strong> dari periode{' '}
                        <strong>{crossMonthLabels.join(', ')}</strong> ikut tercentang. Jika hanya ingin mencairkan{' '}
                        <strong>{periodeLabel}</strong>, klik tombol di kanan.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFilterScope('BULAN_INI')}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                    >
                      Pilih Hanya {periodeLabel}
                    </button>
                  </div>
                )}

                {loadingDetail ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">Memuat rincian hari kerja...</div>
                ) : unpaidRowsFiltered.length === 0 ? (
                  <div className="p-6 text-center space-y-2.5">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Belum ada input gaji per hari kerja yang belum cair{' '}
                      {filterScope === 'BULAN_INI' ? `pada periode ${periodeLabel}` : 'untuk karyawan ini'}.
                    </p>
                    {filterScope === 'BULAN_INI' && unpaidAllCount > 0 ? (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setFilterScope('SEMUA_BELUM_CAIR')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                        >
                          <span>Lihat {unpaidAllCount} Catatan Belum Cair di Bulan Lain →</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                          Ingin membayar <strong>Gaji Bulan Sebelumnya ({prevMonthName})</strong> yang dicairkan tanggal 1 {NAMA_BULAN[currentMonth - 1]} tanpa input absensi harian?
                        </p>
                        <button
                          type="button"
                          onClick={() => handleSwitchMode('BULAN_SEBELUMNYA_LANGSUNG')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Bayar Gaji Bulan Sebelumnya ({prevMonthName}) Langsung →</span>
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {unpaidRowsFiltered.map((u) => {
                      const checked = selectedUpahIds.includes(u.id);
                      const p = (u.tanggalKerja || '').split('/');
                      const rowMonth = p.length >= 3 ? Number(p[1]) : 0;
                      const rowYear = p.length >= 3 ? Number(p[2]) : 0;
                      const isOtherMonth = rowMonth > 0 && rowYear > 0 && (rowMonth !== bulan || rowYear !== tahun);
                      return (
                        <label
                          key={u.id}
                          className={`px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer text-xs ${
                            isOtherMonth
                              ? 'bg-amber-50/70 dark:bg-amber-950/25 hover:bg-amber-100/60 dark:hover:bg-amber-950/40'
                              : u.isSisaGajiTermin
                              ? 'bg-sky-50/70 dark:bg-sky-950/35 hover:bg-sky-100/70 dark:hover:bg-sky-950/55'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRow(u.id)}
                              className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500"
                            />
                            <div>
                              <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                                <span>{u.tanggalKerja} · {u.item || u.keterangan || 'Kerja Harian'}</span>
                                {isOtherMonth && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white text-[10px] font-extrabold tracking-wide">
                                    {(NAMA_BULAN[rowMonth - 1] || '').slice(0, 3).toUpperCase()} {rowYear}
                                  </span>
                                )}
                                {u.isSisaGajiTermin && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-extrabold tracking-wide">
                                    SISA GAJI TERMIN
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-500 dark:text-slate-400">
                                Divisi {u.divisi}
                                {u.isSisaGajiTermin && u.keterangan ? ` · ${u.keterangan}` : ''}
                                {u.uangMakanLembur > 0 ? ` · Termasuk Lembur/Makan ${formatRp(u.uangMakanLembur)}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className={`font-mono tabular-nums font-bold ${u.isSisaGajiTermin ? 'text-sky-700 dark:text-sky-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                            {formatRp(u.totalUpahHarian)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Total Upah Hari Kerja Terpilih ({selectedUnpaidRows.length} hari):{' '}
                    <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatRp(totalUpahHarianTerpilih)}</strong>
                  </div>
                  <div className="w-full sm:w-64">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Bonus / Lembur Tambahan (Opsional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={bonusInput || ''}
                      onChange={(e) => setBonusInput(Number(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 3B. Gabungkan Saldo Uang Titip Sebelumnya (Jika Ada) */}
          {saldoTitipPanenMitra > 0 && (
            <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/50 dark:bg-amber-950/35 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                    <PiggyBank className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Gabungkan Saldo Uang Titip Sebelumnya (Opsional)</span>
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Karyawan punya saldo uang titip sebelumnya{' '}
                    <strong className="font-mono text-amber-800 dark:text-amber-300">{formatRp(saldoTitipPanenMitra)}</strong>.
                    Anda bisa menggabungkannya ke pencairan gaji ini agar langsung dihitung satu neraca dengan gaji &amp; piutang.
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Saldo Titip Tersedia</span>
                  <span className="text-sm font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                    {formatRp(saldoTitipPanenMitra)}
                  </span>
                </div>
              </div>

              {totalKasbonAktif > totalGajiKotor && modePakaiTitipan === 'TIDAK_PAKAI' && (
                <div className="px-3 py-2 rounded-lg bg-amber-100/80 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 text-xs text-amber-950 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Tips Hitung Cepat:</strong> Piutang berjalan ({formatRp(totalKasbonAktif)}) lebih besar dari gaji periode ini ({formatRp(totalGajiKotor)}). Klik <strong>Pakai Semua Uang Titip</strong> agar otomatis digabung dulu baru potong piutang 100%, lalu sisanya tinggal diambil bertahap (Termin).
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setModePakaiTitipan('PAKAI_SEMUA');
                      setPersentasePotong(100);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] shrink-0 cursor-pointer transition-colors"
                  >
                    Gabung Titip + Potong Bon 100%
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setModePakaiTitipan('TIDAK_PAKAI')}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    modePakaiTitipan === 'TIDAK_PAKAI'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-xs font-bold">Tidak Pakai Uang Titip</div>
                  <div className={`text-[11px] font-mono mt-0.5 ${modePakaiTitipan === 'TIDAK_PAKAI' ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                    Saldo titip utuh {formatRp(saldoTitipPanenMitra)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setModePakaiTitipan('PAKAI_SEMUA')}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    modePakaiTitipan === 'PAKAI_SEMUA'
                      ? 'bg-amber-600 text-white border-amber-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-amber-300 dark:border-amber-700/80 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                  }`}
                >
                  <div className="text-xs font-bold">Pakai Semua Uang Titip</div>
                  <div className={`text-[11px] font-mono mt-0.5 ${modePakaiTitipan === 'PAKAI_SEMUA' ? 'text-amber-100' : 'text-amber-700 dark:text-amber-300'}`}>
                    +{formatRp(saldoTitipPanenMitra)} ke Total Hak
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setModePakaiTitipan('PAKAI_SEBAGIAN');
                    if (nominalPakaiTitipanKustom <= 0 || nominalPakaiTitipanKustom > saldoTitipPanenMitra) {
                      const shortfall = Math.max(0, totalKasbonAktif - totalGajiKotor);
                      setNominalPakaiTitipanKustom(
                        shortfall > 0 && shortfall < saldoTitipPanenMitra
                          ? shortfall
                          : Math.floor(saldoTitipPanenMitra / 2)
                      );
                    }
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    modePakaiTitipan === 'PAKAI_SEBAGIAN'
                      ? 'bg-amber-700 text-white border-amber-800'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                  }`}
                >
                  <div className="text-xs font-bold">Pakai Sebagian Titip</div>
                  <div className={`text-[11px] mt-0.5 ${modePakaiTitipan === 'PAKAI_SEBAGIAN' ? 'text-amber-100' : 'text-slate-500 dark:text-slate-400'}`}>
                    Tentukan nominal yang ditarik
                  </div>
                </button>
              </div>

              {modePakaiTitipan === 'PAKAI_SEBAGIAN' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Nominal Uang Titip yang Digabungkan (Maks {formatRp(saldoTitipPanenMitra)})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={saldoTitipPanenMitra}
                    step="any"
                    value={nominalPakaiTitipanKustom === 0 ? '' : nominalPakaiTitipanKustom}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setNominalPakaiTitipanKustom(0);
                        return;
                      }
                      const val = Math.min(Math.max(0, Math.round(Number(raw) || 0)), saldoTitipPanenMitra);
                      setNominalPakaiTitipanKustom(val);
                    }}
                    placeholder={`Contoh: ${saldoTitipPanenMitra}`}
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums font-bold border border-amber-400 rounded-lg bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200"
                  />
                </div>
              )}
            </div>
          )}

          {/* 4. Potong Piutang / Kasbon Fleksibel */}
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              totalKasbonAktif > 0
                ? 'border-rose-300 dark:border-rose-700/80 bg-rose-50/40 dark:bg-rose-950/40'
                : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                  <span>1. Opsi Potongan Piutang / Kasbon Karyawan</span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Piutang / Bon Uang:{' '}
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {formatRp(kasbonUang)}
                  </span>{' '}
                  · Bon Barang:{' '}
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {formatRp(kasbonBarang)}
                  </span>
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Total Piutang / Bon Aktif</span>
                <span
                  className={`text-sm font-mono tabular-nums font-bold ${
                    totalKasbonAktif > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {totalKasbonAktif > 0 ? formatRp(totalKasbonAktif) : 'Bebas Piutang (Rp 0)'}
                </span>
              </div>
            </div>

            {totalKasbonAktif > 0 && (
              <div className="space-y-2.5">
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-900 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Karyawan ini memiliki piutang aktif{' '}
                    <strong className="font-mono tabular-nums">{formatRp(totalKasbonAktif)}</strong>. Pilih apakah ingin memotong piutang langsung dari{' '}
                    {nominalPakaiTitipan > 0 ? (
                      <>
                        total hak (<strong className="font-mono">{formatRp(totalHakTersedia)}</strong>):
                      </>
                    ) : (
                      'gaji ini:'
                    )}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Sisa Piutang Akhir: {formatRp(sisaKasbonSetelahGaji)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { label: '0% (Tunda)', val: 0 },
                    { label: 'Potong 25%', val: 25 },
                    { label: 'Potong 50%', val: 50 },
                    { label: '100% Lunas', val: 100 },
                    { label: 'Nominal Lain', val: -1 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setPersentasePotong(opt.val)}
                      className={`py-2 px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        persentasePotong === opt.val
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {persentasePotong === -1 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Masukkan Nominal Potongan Piutang / Bon (Maks {formatRp(Math.min(totalKasbonAktif, totalHakTersedia))})
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={Math.min(totalKasbonAktif, totalHakTersedia)}
                      step="any"
                      value={nominalPotongKustom === 0 ? '' : nominalPotongKustom}
                      onChange={(e) => setNominalPotongKustom(Math.max(0, Number(e.target.value) || 0))}
                      placeholder="Contoh: 400000"
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums font-bold border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Rumus Ringkasan Hitungan Terpadu agar sangat transparan */}
            <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs bg-white/70 dark:bg-slate-900/60 p-2.5 rounded-lg">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Gaji Kotor</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                  {formatRp(totalGajiKotor)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-amber-700 dark:text-amber-400 block">+ Uang Titip Dipakai</span>
                <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                  +{formatRp(nominalPakaiTitipan)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">= Total Hak</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                  {formatRp(totalHakTersedia)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-rose-600 dark:text-rose-400 block">- Potong Piutang</span>
                <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-300">
                  -{formatRp(nominalPotonganKasbon)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 sm:text-right border-t sm:border-t-0 pt-1.5 sm:pt-0 border-slate-200 dark:border-slate-700">
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block font-bold">= Hak Bersih Siap Cair</span>
                <span className="font-mono tabular-nums text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                  {formatRp(hakGajiSetelahPotongBon)}
                </span>
              </div>
            </div>
          </div>

          {/* 4B. Opsi Pengambilan Penuh, Pencairan Bertahap (Sisa Tetap Belum Cair), & Titipan Sisa Gaji */}
          <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/40 dark:bg-amber-950/40 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                  <PiggyBank className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                  <span>2. Opsi Pengambilan Gaji (Penuh / Bertahap / Titip Sisa)</span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Pilih <strong>Ambil Bertahap</strong> jika karyawan baru ambil sebagian dulu (mis. Cash dulu lalu Transfer, atau ambil Rp 350 rb hari pertama) agar sisanya <strong>tetap jadi Sisa Gaji Belum Cair</strong> dan tidak masuk Uang Titip.
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Saldo Titipan Saat Ini</span>
                <span className="text-xs font-mono tabular-nums font-bold text-amber-800 dark:text-amber-300">
                  {formatRp(saldoTitipPanenMitra)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => {
                  setModeAlokasiSisaGaji('AMBIL_SEMUA');
                  setNominalDiambilSebagian(hakGajiSetelahPotongBon);
                }}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  modeAlokasiSisaGaji === 'AMBIL_SEMUA'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="text-xs font-bold">1. Ambil Semua (Lunas)</div>
                <div
                  className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                    modeAlokasiSisaGaji === 'AMBIL_SEMUA' ? 'text-emerald-300' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Cair {formatRp(hakGajiSetelahPotongBon)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModeAlokasiSisaGaji('AMBIL_BERTAHAP');
                  if (nominalDiambilSebagian <= 0 || nominalDiambilSebagian >= hakGajiSetelahPotongBon) {
                    const defaultAmbil =
                      hakGajiSetelahPotongBon >= 350000
                        ? 350000
                        : Math.floor(hakGajiSetelahPotongBon / 2);
                    setNominalDiambilSebagian(defaultAmbil);
                  }
                }}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  modeAlokasiSisaGaji === 'AMBIL_BERTAHAP'
                    ? 'bg-sky-600 text-white border-sky-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-sky-300 dark:border-sky-700/80 hover:bg-sky-50 dark:hover:bg-sky-950/60'
                }`}
              >
                <div className="text-xs font-bold">2. Ambil Bertahap (Termin)</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    modeAlokasiSisaGaji === 'AMBIL_BERTAHAP' ? 'text-sky-100' : 'text-sky-700 dark:text-sky-300'
                  }`}
                >
                  Sisa tetap Sisa Gaji (bukan Titip)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModeAlokasiSisaGaji('SEBAGIAN_TITIP');
                  if (nominalDiambilSebagian <= 0 || nominalDiambilSebagian >= hakGajiSetelahPotongBon) {
                    const defaultAmbil =
                      hakGajiSetelahPotongBon >= 100000
                        ? 100000
                        : Math.floor(hakGajiSetelahPotongBon / 2);
                    setNominalDiambilSebagian(defaultAmbil);
                  }
                }}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  modeAlokasiSisaGaji === 'SEBAGIAN_TITIP'
                    ? 'bg-amber-600 text-white border-amber-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                }`}
              >
                <div className="text-xs font-bold">3. Ambil + Titip Sisa</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    modeAlokasiSisaGaji === 'SEBAGIAN_TITIP' ? 'text-amber-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Sisa masuk Saldo Titip (TIT01)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModeAlokasiSisaGaji('TITIP_SEMUA');
                  setNominalDiambilSebagian(0);
                }}
                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  modeAlokasiSisaGaji === 'TITIP_SEMUA'
                    ? 'bg-amber-700 text-white border-amber-800'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                }`}
              >
                <div className="text-xs font-bold">4. Titipkan Semua</div>
                <div
                  className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                    modeAlokasiSisaGaji === 'TITIP_SEMUA' ? 'text-amber-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Cair Rp 0 · Titip {formatRp(hakGajiSetelahPotongBon)}
                </div>
              </button>
            </div>

            {modeAlokasiSisaGaji === 'AMBIL_BERTAHAP' && (
              hakGajiSetelahPotongBon > 0 ? (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-700/80 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                        Diambil Sekarang — Termin Ini (Rp)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={hakGajiSetelahPotongBon}
                        step="any"
                        value={gajiBersihDiterima === 0 ? '' : gajiBersihDiterima}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setNominalDiambilSebagian(0);
                            return;
                          }
                          const val = Math.min(
                            Math.max(0, Math.round(Number(raw) || 0)),
                            hakGajiSetelahPotongBon
                          );
                          setNominalDiambilSebagian(val);
                        }}
                        placeholder="Contoh: 230000 atau 350000"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold border border-emerald-400 rounded-lg bg-emerald-50/40 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {[100000, 200000, 350000, 500000, 1000000]
                          .filter((v) => v < hakGajiSetelahPotongBon)
                          .map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setNominalDiambilSebagian(preset)}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                                gajiBersihDiterima === preset
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-sky-950/60'
                              }`}
                            >
                              {preset >= 1000000
                                ? `${preset / 1000000} Jt`
                                : `${preset / 1000} rb`}
                            </button>
                          ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                        Sisa Gaji Tetap Belum Cair — Termin Berikutnya (Rp)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={hakGajiSetelahPotongBon}
                        step="any"
                        value={nominalSisaBelumCair === 0 ? '' : nominalSisaBelumCair}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setNominalDiambilSebagian(hakGajiSetelahPotongBon);
                            return;
                          }
                          const sisaVal = Math.min(
                            Math.max(0, Math.round(Number(raw) || 0)),
                            hakGajiSetelahPotongBon
                          );
                          setNominalDiambilSebagian(Math.max(0, hakGajiSetelahPotongBon - sisaVal));
                        }}
                        placeholder="Otomatis terhitung"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold border border-sky-400 rounded-lg bg-sky-50/50 dark:bg-sky-950/40 text-sky-950 dark:text-sky-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <p className="text-[11px] text-sky-900 dark:text-sky-200 mt-1.5">
                        Tidak masuk Saldo Titip (TIT01 menjadi <strong className="font-mono">{formatRp(saldoTitipSetelahGaji)}</strong>). Sisa bisa langsung dicairkan lagi via Transfer / Cash.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700/80 text-xs text-rose-900 dark:text-rose-200 space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>Belum bisa input nominal termin karena Hak Bersih Siap Cair saat ini Rp 0.</span>
                  </div>
                  <p>
                    {nominalPotonganKasbon > 0
                      ? `Potongan piutang (${formatRp(nominalPotonganKasbon)}) menghabiskan seluruh gaji kotor (${formatRp(totalGajiKotor)}).`
                      : `Total gaji kotor yang dipilih masih Rp 0.`}
                    {saldoTitipPanenMitra > nominalPakaiTitipan
                      ? ` Karyawan ini memiliki Saldo Uang Titip ${formatRp(saldoTitipPanenMitra)} — gabungkan saldo titip tersebut atau kurangi persentase potongan piutang agar ada sisa bersih yang bisa dicairkan bertahap.`
                      : ` Kurangi persentase potongan piutang di atas (mis. Potong 50% atau Nominal Lain) agar ada sisa bersih yang bisa diambil bertahap.`}
                  </p>
                  {saldoTitipPanenMitra > nominalPakaiTitipan && (
                    <button
                      type="button"
                      onClick={() => {
                        setModePakaiTitipan('PAKAI_SEMUA');
                        const nextNet = Math.max(0, totalGajiKotor + saldoTitipPanenMitra - Math.min(totalKasbonAktif, totalGajiKotor + saldoTitipPanenMitra));
                        setNominalDiambilSebagian(nextNet >= 350000 ? 350000 : Math.floor(nextNet / 2));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs cursor-pointer transition-colors"
                    >
                      <PiggyBank className="w-3.5 h-3.5" />
                      <span>Pakai Semua Uang Titip ({formatRp(saldoTitipPanenMitra)}) Sekarang</span>
                    </button>
                  )}
                </div>
              )
            )}

            {modeAlokasiSisaGaji === 'SEBAGIAN_TITIP' && (
              hakGajiSetelahPotongBon > 0 ? (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                        Diambil Cash / Transfer Sekarang (Rp)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={hakGajiSetelahPotongBon}
                        step="any"
                        value={gajiBersihDiterima === 0 ? '' : gajiBersihDiterima}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setNominalDiambilSebagian(0);
                            return;
                          }
                          const val = Math.min(
                            Math.max(0, Math.round(Number(raw) || 0)),
                            hakGajiSetelahPotongBon
                          );
                          setNominalDiambilSebagian(val);
                        }}
                        placeholder="Contoh: 100000"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold border border-emerald-400 rounded-lg bg-emerald-50/40 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {[100000, 200000, 500000, 1000000]
                          .filter((v) => v <= hakGajiSetelahPotongBon)
                          .map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setNominalDiambilSebagian(preset)}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                                gajiBersihDiterima === preset
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                              }`}
                            >
                              {preset >= 1000000
                                ? `${preset / 1000000} Jt`
                                : `${preset / 1000} rb`}
                            </button>
                          ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                        Sisa Gaji Dititipkan ke Saldo Titipan (Rp)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={hakGajiSetelahPotongBon}
                        step="any"
                        value={nominalDititipkan === 0 ? '' : nominalDititipkan}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setNominalDiambilSebagian(hakGajiSetelahPotongBon);
                            return;
                          }
                          const titipVal = Math.min(
                            Math.max(0, Math.round(Number(raw) || 0)),
                            hakGajiSetelahPotongBon
                          );
                          setNominalDiambilSebagian(Math.max(0, hakGajiSetelahPotongBon - titipVal));
                        }}
                        placeholder="Otomatis terhitung"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold border border-amber-400 rounded-lg bg-amber-50/50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <p className="text-[11px] text-amber-900 dark:text-amber-200 mt-1.5">
                        Saldo Titipan setelah transaksi:{' '}
                        <strong className="font-mono tabular-nums">{formatRp(saldoTitipSetelahGaji)}</strong>
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700/80 text-xs text-rose-900 dark:text-rose-200">
                  Hak Bersih Siap Cair saat ini Rp 0 karena potongan piutang menghabiskan seluruh hak tersedia. Kurangi potongan piutang atau gabungkan Saldo Uang Titip di atas terlebih dahulu.
                </div>
              )
            )}

            {(nominalDititipkan > 0 || nominalSisaBelumCair > 0 || nominalPakaiTitipan > 0) && (
              <div className="px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Gaji Kotor</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                    {formatRp(totalGajiKotor)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 block">Pakai Uang Titip</span>
                  <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                    +{formatRp(nominalPakaiTitipan)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Potong Piutang</span>
                  <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-300">
                    -{formatRp(nominalPotonganKasbon)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Diambil Sekarang</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                    {formatRp(gajiBersihDiterima)}
                  </span>
                </div>
                {nominalSisaBelumCair > 0 ? (
                  <div>
                    <span className="text-[10px] text-sky-600 dark:text-sky-400 block font-semibold">Sisa Belum Cair</span>
                    <span className="font-mono tabular-nums font-bold text-sky-700 dark:text-sky-300">
                      {formatRp(nominalSisaBelumCair)}
                    </span>
                  </div>
                ) : (
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Dititipkan (TIT01)</span>
                    <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                      +{formatRp(nominalDititipkan)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 5. Divisi Beban & Rekening Sumber Dana Riil */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> Beban Arus Kas Divisi
              </label>
              <select
                value={divisi}
                onChange={(e) => setDivisi(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-semibold border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900"
              >
                <optgroup label="Divisi Operasional Wijaya Agro">
                  {DIVISI_LIST.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Anak Perusahaan (Divisi Bayangan · Non-Divisi)">
                  {getAnakPerusahaanKaryawanOptions(rekeningList).map((ap) => (
                    <option key={ap.nama} value={ap.nama}>
                      {ap.nama} (Anak Perusahaan · Hanya Potong Kasir/Bank)
                    </option>
                  ))}
                </optgroup>
                <option value={TANPA_DIVISI_VALUE}>
                  ⊘ Tanpa Divisi (Hanya Potong Kasir/Bank)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-1.5">
                Ketentuan Uang Diterima (Cash / Transfer)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {([
                  { key: 'TUNAI', label: 'CASH' },
                  { key: 'TRANSFER', label: 'TRANSFER' },
                  { key: 'SPLIT', label: 'CASH + TF' },
                  { key: 'SINKRON', label: 'SINKRON' },
                ] as const).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setMetodePembayaran(m.key);
                      if (m.key === 'SINKRON') {
                        setRekeningSumber('SINKRON');
                      } else if (m.key === 'TUNAI') {
                        setRekeningSumber(kasirUtamaRek?.kode || 'KAS01');
                      } else if (m.key === 'TRANSFER') {
                        setRekeningSumber(bankTransferRekenings[0]?.kode || kasirUtamaRek?.kode || 'KAS01');
                      } else if (m.key === 'SPLIT') {
                        const defaultBank = rekeningSumberTransfer || bankTransferRekenings[0]?.kode || '';
                        setRekeningSumberTransfer(defaultBank);
                        setRekeningSumber(kasirUtamaRek?.kode || 'KAS01');
                        if (nominalCashSplit <= 0 || nominalCashSplit >= gajiBersihDiterima) {
                          setNominalCashSplit(Math.floor(gajiBersihDiterima / 2));
                        }
                      }
                    }}
                    className={`py-2.5 px-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                      metodePembayaran === m.key
                        ? m.key === 'SINKRON'
                          ? 'bg-cyan-700 text-white border-cyan-700'
                          : m.key === 'SPLIT'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-1.5">
                {isSplitMode ? 'Rekening Bank (Porsi Transfer)' : 'Rekening Kas / Bank Keluar'}
              </label>
              {isSinkronMode ? (
                <div className="w-full px-3 py-2.5 text-xs font-mono font-bold border border-cyan-300 dark:border-cyan-700/80 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 text-cyan-900 dark:text-cyan-200">
                  SINKRON — Non-Kas (Rp 0 Uang Riil)
                </div>
              ) : metodePembayaran === 'TUNAI' ? (
                <div className="w-full px-3 py-2.5 text-xs font-bold border border-emerald-300 dark:border-emerald-700/80 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200 flex items-center justify-between">
                  <span>{kasirUtamaRek?.nama || 'Kasir Utama'} (KAS01)</span>
                  <span className="font-mono">{formatRp(kasirUtamaRek?.saldoSaatIni || 0)}</span>
                </div>
              ) : (
                <RekeningColorPicker
                  value={isSplitMode ? selectedRekTransferObj?.kode || '' : effectiveRekeningKode}
                  onChange={(val) => {
                    if (isSplitMode) {
                      setRekeningSumberTransfer(val);
                    } else {
                      setRekeningSumber(val);
                    }
                  }}
                  accounts={bankTransferRekenings.length > 0 ? bankTransferRekenings : realRekenings}
                />
              )}
            </div>
          </div>

          {isSplitMode && gajiBersihDiterima > 0 && (
            <div className="p-4 rounded-xl border border-indigo-300 dark:border-indigo-700/80 bg-indigo-50/50 dark:bg-indigo-950/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-indigo-950 dark:text-indigo-200 uppercase tracking-wider">
                  Rincian Gabungan Uang Diterima (Cash + Transfer)
                </span>
                <span className="font-mono text-indigo-800 dark:text-indigo-300 font-bold">
                  Total Diterima: {formatRp(gajiBersihDiterima)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                    Porsi CASH / Tunai ({kasirUtamaRek?.kode || 'KAS01'}) — Saldo {formatRp(kasirUtamaRek?.saldoSaatIni || 0)}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={gajiBersihDiterima}
                    step="any"
                    value={cashDiterima === 0 ? '' : cashDiterima}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setNominalCashSplit(0);
                        return;
                      }
                      const v = Math.min(Math.max(0, Math.round(Number(raw) || 0)), gajiBersihDiterima);
                      setNominalCashSplit(v);
                    }}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold border border-emerald-400 rounded-lg bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                    Porsi TRANSFER ({selectedRekTransferObj?.nama || 'Bank'}) — Saldo {formatRp(selectedRekTransferObj?.saldoSaatIni || 0)}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={gajiBersihDiterima}
                    step="any"
                    value={transferDiterima === 0 ? '' : transferDiterima}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setNominalCashSplit(gajiBersihDiterima);
                        return;
                      }
                      const trf = Math.min(Math.max(0, Math.round(Number(raw) || 0)), gajiBersihDiterima);
                      setNominalCashSplit(Math.max(0, gajiBersihDiterima - trf));
                    }}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold border border-sky-400 rounded-lg bg-white dark:bg-slate-900 text-sky-800 dark:text-sky-300"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 6. Tanggal Uang Keluar di Arus Kas Harian & Catatan */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 bg-emerald-50/50 dark:bg-emerald-950/40 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70">
            <div className="sm:col-span-5">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Tanggal Pencairan (Uang Keluar di Arus Kas Harian)
              </label>
              <input
                type="date"
                value={tanggalBayar}
                onChange={(e) => setTanggalBayar(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono font-bold border border-emerald-400 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span className="text-[10px] text-slate-500 dark:text-slate-400">Pilih Cepat:</span>
                <button
                  type="button"
                  onClick={() => setTanggalBayar(firstOfCurrentMonthIso)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                    tanggalBayar === firstOfCurrentMonthIso
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/80 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                  }`}
                >
                  Tgl 1 {(NAMA_BULAN[currentMonth - 1] || '').slice(0, 3)}
                </button>
                <button
                  type="button"
                  onClick={() => setTanggalBayar(dmyToIsoInput())}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                    tanggalBayar === dmyToIsoInput()
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Hari Ini
                </button>
              </div>
            </div>

            <div className="sm:col-span-7 flex flex-col justify-between">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                  Catatan Slip Gaji (Opsional)
                </label>
                <input
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder={
                    modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
                      ? `Contoh: Pembayaran Gaji Bulan ${periodeLabel} (cair tgl ${formatIsoToDmyDisplay(tanggalBayar)})`
                      : `Contoh: Gaji Hari Kerja ${periodeLabel}`
                  }
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900"
                />
              </div>
              <p className="text-[11px] text-emerald-900 dark:text-emerald-200 mt-2 font-medium">
                {isSinkronMode ? (
                  <>Mode <strong>SINKRON</strong>: tercatat di buku gaji tanpa memotong saldo kas harian.</>
                ) : nominalDititipkan > 0 && gajiBersihDiterima === 0 ? (
                  <>
                    Seluruh sisa gaji sebesar <strong className="font-mono">{formatRp(nominalDititipkan)}</strong> masuk ke <strong>Saldo Titipan Karyawan/Mitra (TIT01)</strong>. Kas keluar hari ini <strong>Rp 0</strong>.
                  </>
                ) : (
                  <>
                    Uang keluar sebesar <strong className="font-mono">{formatRp(gajiBersihDiterima)}</strong> otomatis masuk ke <strong>Uang Keluar Arus Kas Harian tanggal {formatIsoToDmyDisplay(tanggalBayar)}</strong> ({selectedRekObj?.nama || effectiveRekeningKode})
                    {nominalSisaBelumCair > 0 && (
                      <>
                        {' '}dan sisa <strong className="font-mono text-sky-700 dark:text-sky-300">{formatRp(nominalSisaBelumCair)}</strong> tetap tersimpan sebagai <strong>Sisa Gaji Belum Cair (Termin Berikutnya)</strong>
                      </>
                    )}
                    {nominalDititipkan > 0 && (
                      <>
                        {' '}dan sisa <strong className="font-mono text-amber-800 dark:text-amber-300">{formatRp(nominalDititipkan)}</strong> masuk ke <strong>Saldo Titipan (TIT01)</strong>
                      </>
                    )}
                    .
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Ringkasan Tabel Pola Pencairan Gaji (7 Kolom) */}
          <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
            <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              <span>Ringkasan Pola Pencairan Gaji · {selectedKaryawan?.nama || '-'}</span>
              <span className="text-emerald-700 dark:text-emerald-300">{periodeLabel}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <tr>
                    <th rowSpan={2} className="py-2 px-3 text-right border-b border-r border-slate-200 dark:border-slate-700">Gaji Kotor</th>
                    <th rowSpan={2} className="py-2 px-3 text-right border-b border-r border-slate-200 dark:border-slate-700">Total Piutang</th>
                    <th rowSpan={2} className="py-2 px-3 text-right border-b border-r border-slate-200 dark:border-slate-700">Total Uang Titip</th>
                    <th rowSpan={2} className="py-2 px-3 text-right border-b border-r border-slate-200 dark:border-slate-700">Bon Dipotong</th>
                    <th colSpan={2} className="py-1.5 px-3 text-center border-b border-r border-slate-200 dark:border-slate-700 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300">
                      Uang Yang Diterima
                    </th>
                    <th rowSpan={2} className="py-2 px-3 text-right border-b border-slate-200 dark:border-slate-700 bg-rose-50/60 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300">
                      Total Bon (Sisa)
                    </th>
                  </tr>
                  <tr>
                    <th className="py-1 px-3 text-right border-b border-r border-slate-200 dark:border-slate-700 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">Cash</th>
                    <th className="py-1 px-3 text-right border-b border-r border-slate-200 dark:border-slate-700 bg-sky-50/40 dark:bg-sky-950/20 text-sky-700 dark:text-sky-300">Transfer</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums font-bold">
                  <tr>
                    <td className="py-2.5 px-3 text-right border-r border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                      {formatRp(totalGajiKotor)}
                    </td>
                    <td className="py-2.5 px-3 text-right border-r border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-300">
                      {formatRp(totalKasbonAktif)}
                    </td>
                    <td className="py-2.5 px-3 text-right border-r border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-300">
                      <div>{formatRp(saldoTitipSetelahGaji)}</div>
                      {nominalPakaiTitipan > 0 && (
                        <div className="text-[10px] font-sans font-semibold text-amber-600 dark:text-amber-400">
                          (-{formatRp(nominalPakaiTitipan)} dipakai)
                        </div>
                      )}
                      {nominalDititipkan > 0 && (
                        <div className="text-[10px] font-sans font-semibold text-amber-600 dark:text-amber-400">
                          (+{formatRp(nominalDititipkan)} titip baru)
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right border-r border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400">
                      {nominalPotonganKasbon > 0 ? `-${formatRp(nominalPotonganKasbon)}` : 'Rp 0'}
                    </td>
                    <td className="py-2.5 px-3 text-right border-r border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-300">
                      {cashDiterima > 0 ? formatRp(cashDiterima) : '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right border-r border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300">
                      {transferDiterima > 0 ? formatRp(transferDiterima) : '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-800 dark:text-rose-300 bg-rose-50/40 dark:bg-rose-950/20">
                      {formatRp(sisaKasbonSetelahGaji)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Ringkasan Final */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-xs">
              <div className="text-slate-400">
                Periode Gaji: <span className="text-amber-300 font-bold">{periodeLabel}</span> · Gaji Kotor:{' '}
                <span className="text-white font-mono tabular-nums font-bold">{formatRp(totalGajiKotor)}</span>
                {nominalPakaiTitipan > 0 && (
                  <>
                    {' '}
                    · Pakai Titip:{' '}
                    <span className="text-amber-300 font-mono tabular-nums font-bold">
                      +{formatRp(nominalPakaiTitipan)}
                    </span>
                  </>
                )}
                {nominalPotonganKasbon > 0 && (
                  <>
                    {' '}
                    · Potong Piutang:{' '}
                    <span className="text-rose-300 font-mono tabular-nums font-bold">
                      -{formatRp(nominalPotonganKasbon)}
                    </span>{' '}
                    (Sisa: {formatRp(sisaKasbonSetelahGaji)})
                  </>
                )}
                {nominalSisaBelumCair > 0 && (
                  <>
                    {' '}
                    · Sisa Belum Cair:{' '}
                    <span className="text-sky-300 font-mono tabular-nums font-bold">
                      {formatRp(nominalSisaBelumCair)}
                    </span>
                  </>
                )}
                {nominalDititipkan > 0 && (
                  <>
                    {' '}
                    · Dititipkan:{' '}
                    <span className="text-amber-300 font-mono tabular-nums font-bold">
                      {formatRp(nominalDititipkan)}
                    </span>
                  </>
                )}
              </div>
              <div className="text-base sm:text-lg font-bold flex flex-wrap items-center gap-2">
                <span>
                  {nominalSisaBelumCair > 0
                    ? `Cair Termin Ini (${formatIsoToDmyDisplay(tanggalBayar)}):`
                    : nominalDititipkan > 0
                    ? `Diambil Cash/TF (${formatIsoToDmyDisplay(tanggalBayar)}):`
                    : `Uang Gaji Bersih Keluar Kas (${formatIsoToDmyDisplay(tanggalBayar)}):`}
                </span>
                <span className="text-emerald-400 font-mono tabular-nums text-xl">
                  {formatRp(gajiBersihDiterima)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!selectedKaryawan || loadingDetail}
                onClick={handlePreviewThermalDraft}
                className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 dark:text-slate-50 flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                title="Cetak rincian gaji per hari ke printer thermal 80mm / 58mm untuk pengecekan sebelum atau saat pencairan"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Thermal</span>
              </button>
              <button
                type="submit"
                disabled={submitting || saldoTidakCukup}
                className="px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 flex items-center gap-2 transition-colors shadow-lg cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Memproses...'
                    : nominalSisaBelumCair > 0
                    ? 'Cairkan Termin Ini & Simpan Sisa Gaji'
                    : nominalDititipkan > 0 && gajiBersihDiterima === 0
                    ? `Titipkan Gaji ${NAMA_BULAN[bulan - 1]} & Cetak Slip`
                    : nominalDititipkan > 0
                    ? `Cairkan & Titip Sisa Gaji`
                    : modePembayaranGaji === 'BULAN_SEBELUMNYA_LANGSUNG'
                    ? `Bayar Gaji ${NAMA_BULAN[bulan - 1]} & Cetak Slip`
                    : 'Bayar Gaji & Cetak Slip'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      </div>

      <PrintReceiptModal
        receipt={thermalReceipt}
        onClose={() => setThermalReceipt(null)}
        profilPerusahaan={profilPerusahaan}
      />
    </div>
  );
};
