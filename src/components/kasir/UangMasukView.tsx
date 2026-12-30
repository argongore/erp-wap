import React, { useState, useEffect, useMemo } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import {
  ArrowDownLeft,
  CheckCircle2,
  AlertCircle,
  Printer,
  Trash2,
  Search,
  Wheat,
  Wallet,
  Building2,
  Truck,
  Pencil,
  Scale,
} from 'lucide-react';
import {
  InvoiceSuratJalanRecord,
  Mitra,
  Rekening,
  TransaksiBrilink,
  TransaksiPenjualanHasilBumi,
  TransaksiUangMasuk,
  isInternalMilikSendiriSuratJalan,
} from '../../server/types.ts';
import { api } from '../../api/client.ts';
import {
  formatRupiah,
  formatRupiahSingkat,
  parseRupiahInput,
} from '../../utils/format.ts';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';
import { ImageUploadZone } from '../common/ImageUploadZone.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import {
  ArusKasDivisiSelectorCard,
  DoubleCheckVerifikasiPanel,
  isRealTransferBankAccount,
  useDivisiOptions,
} from '../common/DoubleCheckVerifikasiPanel.tsx';

interface Props {
  rekeningList: Rekening[];
  mitraList: Mitra[];
  penjualanHasilBumiList: TransaksiPenjualanHasilBumi[];
  uangMasukList: TransaksiUangMasuk[];
  brilinkList?: TransaksiBrilink[];
  initialNoPenjualanHb?: string;
  onClearInitialNoPenjualanHb?: () => void;
  onSuccess: (receipt: ReceiptData) => void;
  onRefresh: () => void;
  onNavigateToStokHb?: () => void;
}

type UnifiedUangMasukItem = TransaksiUangMasuk & {
  isBrilinkAdmin?: boolean;
  nominalPokokBrilink?: number;
};

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayIndoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${d}/${m}/${y}`;
}

function formatKgSpreadsheet(val: number): string {
  return (Number(val) || 0).toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
}

const KATEGORI_UMUM_PRESETS = [
  'Pendapatan Operasional Lainnya',
  'Komisi / Jasa Timbang & Angkut',
  'Pengembalian Dana / Refund Operasional',
  'Tambahan Modal Kas Masuk',
];

export const UangMasukView: React.FC<Props> = ({
  rekeningList,
  mitraList,
  penjualanHasilBumiList,
  uangMasukList,
  brilinkList = [],
  initialNoPenjualanHb,
  onClearInitialNoPenjualanHb,
  onSuccess,
  onRefresh,
  onNavigateToStokHb,
}) => {
  const divisiOptions = useDivisiOptions();
  const bankAccounts = useMemo(
    () => rekeningList.filter(isRealTransferBankAccount),
    [rekeningList]
  );
  const activeMitra = useMemo(
    () => mitraList.filter((m) => m.status === 'AKTIF'),
    [mitraList]
  );

  const [suratJalanList, setSuratJalanList] = useState<InvoiceSuratJalanRecord[]>([]);
  const [selectedSjId, setSelectedSjId] = useState<string>('');
  const [sjTanggal, setSjTanggal] = useState<string>(getTodayIsoDate());
  const [sjRekeningKode, setSjRekeningKode] = useState<string>(bankAccounts[0]?.kode || 'BNI01');
  const [sjNominalDisplay, setSjNominalDisplay] = useState<string>('');
  const [sjCatatan, setSjCatatan] = useState<string>('');
  const [sjSubmitting, setSjSubmitting] = useState<boolean>(false);

  const loadSuratJalanData = () => {
    api
      .getInvoiceSuratJalan()
      .then((list) => setSuratJalanList(Array.isArray(list) ? list : []))
      .catch(() => {});
  };

  useEffect(() => {
    loadSuratJalanData();
    const handler = () => loadSuratJalanData();
    window.addEventListener('erp:data-updated', handler);
    return () => window.removeEventListener('erp:data-updated', handler);
  }, []);

  // Daftar Invoice Kontrak / Surat Jalan yang uang buyernya belum dikonfirmasi masuk
  const pendingSuratJalan = useMemo(
    () =>
      suratJalanList.filter(
        (inv) =>
          inv.statusUangBuyer !== 'DITERIMA' &&
          (inv.statusUangBuyer === 'BELUM_DITERIMA' || inv.statusPembayaranMitra === 'PENDING')
      ),
    [suratJalanList]
  );

  const pendingSjJhbSet = useMemo(
    () =>
      new Set(
        pendingSuratJalan
          .map((inv) => inv.noPenjualanHasilBumi)
          .filter((no): no is string => Boolean(no))
      ),
    [pendingSuratJalan]
  );

  const selectedSj = useMemo(
    () => pendingSuratJalan.find((inv) => inv.id === selectedSjId) || pendingSuratJalan[0] || null,
    [pendingSuratJalan, selectedSjId]
  );

  useEffect(() => {
    if (selectedSj) {
      if (selectedSjId !== selectedSj.id) setSelectedSjId(selectedSj.id);
      const tagihan = Math.round(
        Number(selectedSj.totalPenjualanBuyer || selectedSj.totalPenjualanMitra) || 0
      );
      setSjNominalDisplay(tagihan > 0 ? tagihan.toLocaleString('id-ID') : '');
      const defaultRek =
        selectedSj.rekeningPtKode && bankAccounts.some((b) => b.kode === selectedSj.rekeningPtKode)
          ? selectedSj.rekeningPtKode
          : bankAccounts[0]?.kode || 'BNI01';
      setSjRekeningKode(defaultRek);
      setSjCatatan('');
    }
  }, [selectedSj?.id]);

  // Daftar Nota Muat / Jual HB yang relevan untuk Uang Masuk (kecualikan yang sudah terhubung ke Kontrak / SJ agar tidak dobel)
  const pendingHbSales = useMemo(
    () =>
      penjualanHasilBumiList.filter(
        (j) =>
          !pendingSjJhbSet.has(j.noPenjualan) &&
          (j.isBelumPutusHargaJual ||
            j.metodePembayaran === 'BELUM_PUTUS_HARGA' ||
            j.statusPembayaran === 'MENUNGGU_UANG_MASUK') &&
          j.statusUangMasuk !== 'LUNAS'
      ),
    [penjualanHasilBumiList, pendingSjJhbSet]
  );

  const [jenisSumber, setJenisSumber] = useState<'PENJUALAN_HASIL_BUMI' | 'KONTRAK_SJ' | 'UMUM'>(
    'PENJUALAN_HASIL_BUMI'
  );
  const [modeProsesHb, setModeProsesHb] = useState<'DP' | 'PUTUS_HARGA'>('PUTUS_HARGA');
  const [showAllHbOptions, setShowAllHbOptions] = useState<boolean>(false);
  const [noPenjualanHb, setNoPenjualanHb] = useState<string>('');
  const [tandaiLunasHb, setTandaiLunasHb] = useState<boolean>(true);
  const [editTxId, setEditTxId] = useState<string | null>(null);
  const [editTxJenisHint, setEditTxJenisHint] = useState<string>('UANG_MASUK');

  const [tanggal, setTanggal] = useState<string>(getTodayIsoDate());
  const [tonaseAkhirStr, setTonaseAkhirStr] = useState<string>('');
  const [hargaPerKgDisplay, setHargaPerKgDisplay] = useState<string>('');
  const [nominalDisplay, setNominalDisplay] = useState<string>('');
  const [metode, setMetode] = useState<'TUNAI' | 'TRANSFER' | 'SINKRON' | 'PIUTANG'>(
    bankAccounts.length > 0 ? 'TRANSFER' : 'TUNAI'
  );
  const [rekeningTujuan, setRekeningTujuan] = useState<string>(bankAccounts[0]?.kode || '');
  const [modePengirim, setModePengirim] = useState<'MANUAL' | 'MITRA'>('MANUAL');
  const [idMitra, setIdMitra] = useState<string>(activeMitra[0]?.id || '');
  const [namaPengirim, setNamaPengirim] = useState<string>('');
  const [kategori, setKategori] = useState<string>('Penjualan Hasil Bumi');
  const [divisi, setDivisi] = useState<string>('PT Wijaya Agro Perkasa');
  const [keterangan, setKeterangan] = useState<string>('');
  const [fotoBukti, setFotoBukti] = useState<string>('');

  const [stepVerifikasi, setStepVerifikasi] = useState<boolean>(false);
  const [verifiedDoubleCheck, setVerifiedDoubleCheck] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successBanner, setSuccessBanner] = useState<string>('');

  // History filter & void state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterSumber, setFilterSumber] = useState<
    'ALL' | 'PENJUALAN_HASIL_BUMI' | 'KONTRAK_SJ' | 'UMUM' | 'BRILINK'
  >('ALL');
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidLoading, setVoidLoading] = useState<boolean>(false);

  const selectableHbList = useMemo(() => {
    if (showAllHbOptions) return penjualanHasilBumiList;
    if (pendingHbSales.length > 0) return pendingHbSales;
    return penjualanHasilBumiList.filter(
      (j) =>
        !pendingSjJhbSet.has(j.noPenjualan) &&
        (j.isBelumPutusHargaJual || j.metodePembayaran === 'BELUM_PUTUS_HARGA')
    );
  }, [showAllHbOptions, pendingHbSales, penjualanHasilBumiList, pendingSjJhbSet]);

  // Preselect initial nota HB (atau arahkan ke tab Kontrak / SJ jika sudah terhubung ke kontrak)
  useEffect(() => {
    if (initialNoPenjualanHb) {
      const linkedSj = pendingSuratJalan.find(
        (inv) => inv.noPenjualanHasilBumi === initialNoPenjualanHb
      );
      if (linkedSj) {
        setJenisSumber('KONTRAK_SJ');
        setSelectedSjId(linkedSj.id);
        onClearInitialNoPenjualanHb?.();
        return;
      }
      const found = penjualanHasilBumiList.find((j) => j.noPenjualan === initialNoPenjualanHb);
      if (found) {
        setJenisSumber('PENJUALAN_HASIL_BUMI');
        setNoPenjualanHb(found.noPenjualan);
        if (!pendingHbSales.some((p) => p.noPenjualan === found.noPenjualan)) {
          setShowAllHbOptions(true);
        }
      }
      onClearInitialNoPenjualanHb?.();
    }
  }, [
    initialNoPenjualanHb,
    penjualanHasilBumiList,
    pendingHbSales,
    pendingSuratJalan,
    onClearInitialNoPenjualanHb,
  ]);

  // Pastikan noPenjualanHb selalu sinkron dengan daftar opsi yang sedang tampil di dropdown
  useEffect(() => {
    if (initialNoPenjualanHb) return;
    if (jenisSumber !== 'PENJUALAN_HASIL_BUMI') return;
    if (selectableHbList.length === 0) {
      if (noPenjualanHb) setNoPenjualanHb('');
      return;
    }
    const stillInList = selectableHbList.some((j) => j.noPenjualan === noPenjualanHb);
    if (!noPenjualanHb || !stillInList) {
      setNoPenjualanHb(selectableHbList[0].noPenjualan);
    }
  }, [initialNoPenjualanHb, jenisSumber, noPenjualanHb, selectableHbList]);

  const selectedHb = useMemo(() => {
    if (selectableHbList.length === 0) return null;
    return (
      selectableHbList.find((j) => j.noPenjualan === noPenjualanHb) || selectableHbList[0] || null
    );
  }, [selectableHbList, noPenjualanHb]);

  // Helper cocokkan nama mitra otomatis (abaikan tanda baca/spasi, misal "CV GUMAY SAKTI SPICES" -> "CV. GUMAY SAKTI SPICES")
  const findMatchingMitraByName = (rawName?: string): Mitra | undefined => {
    const norm = String(rawName || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim();
    if (!norm) return undefined;
    return activeMitra.find(
      (m) =>
        String(m.nama || '')
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, ' ')
          .trim() === norm
    );
  };

  // Sync pengirim, divisi & tonase akhir when selectedHb changes
  useEffect(() => {
    if (jenisSumber === 'PENJUALAN_HASIL_BUMI' && selectedHb) {
      setKategori(
        modeProsesHb === 'DP'
          ? `DP Penjualan Hasil Bumi (${selectedHb.komoditasNama})`
          : `Penjualan Hasil Bumi (${selectedHb.komoditasNama})`
      );
      if (selectedHb.divisi) {
        setDivisi(selectedHb.divisi);
      }
      if (selectedHb.idMitra && selectedHb.idMitra !== 'UMUM') {
        setModePengirim('MITRA');
        setIdMitra(selectedHb.idMitra);
        setNamaPengirim(selectedHb.namaMitra);
      } else {
        const autoMatched = findMatchingMitraByName(selectedHb.namaMitra);
        if (autoMatched) {
          setModePengirim('MITRA');
          setIdMitra(autoMatched.id);
          setNamaPengirim(autoMatched.nama);
        } else {
          setModePengirim(modeProsesHb === 'DP' ? 'MITRA' : 'MANUAL');
          setNamaPengirim(selectedHb.namaMitra || '');
        }
      }
      setTonaseAkhirStr(
        selectedHb.tonaseAkhir && selectedHb.tonaseAkhir > 0
          ? String(selectedHb.tonaseAkhir)
          : ''
      );
      if (
        modeProsesHb !== 'DP' &&
        selectedHb.statusUangMasuk === 'SEBAGIAN' &&
        selectedHb.hargaJualPerKg > 0 &&
        selectedHb.hargaJualPerKg !== selectedHb.modalRataRataPerKg
      ) {
        setHargaPerKgDisplay(Math.round(selectedHb.hargaJualPerKg).toLocaleString('id-ID'));
      } else {
        setHargaPerKgDisplay('');
      }
      setNominalDisplay('');
    } else if (jenisSumber === 'UMUM') {
      if (
        kategori.startsWith('Penjualan Hasil Bumi') ||
        kategori.startsWith('DP Penjualan Hasil Bumi')
      ) {
        setKategori(KATEGORI_UMUM_PRESETS[0]);
      }
    }
  }, [jenisSumber, selectedHb?.noPenjualan]);

  const nominal = parseRupiahInput(nominalDisplay);
  const tonaseAkhirKg = Math.max(0, Math.round((parseFloat(tonaseAkhirStr) || 0) * 100) / 100);
  const hargaPerKg = parseRupiahInput(hargaPerKgDisplay);

  const handleTonaseAkhirChange = (rawVal: string) => {
    setTonaseAkhirStr(rawVal);
    setStepVerifikasi(false);
    const kg = Math.max(0, Math.round((parseFloat(rawVal) || 0) * 100) / 100);
    if (kg > 0 && hargaPerKg > 0) {
      const sudah = Number(selectedHb?.nominalUangMasukTerkumpul) || 0;
      const targetNom = Math.max(0, Math.round(kg * hargaPerKg) - sudah);
      setNominalDisplay(targetNom > 0 ? targetNom.toLocaleString('id-ID') : '');
    }
  };

  const handleHargaPerKgChange = (rawVal: string) => {
    const hrg = parseRupiahInput(rawVal);
    setHargaPerKgDisplay(hrg > 0 ? hrg.toLocaleString('id-ID') : '');
    setStepVerifikasi(false);
    const kg = tonaseAkhirKg > 0 ? tonaseAkhirKg : Number(selectedHb?.beratBersih) || 0;
    if (hrg > 0 && kg > 0) {
      const sudah = Number(selectedHb?.nominalUangMasukTerkumpul) || 0;
      const targetNom = Math.max(0, Math.round(kg * hrg) - sudah);
      setNominalDisplay(targetNom > 0 ? targetNom.toLocaleString('id-ID') : '');
    }
  };

  const handleNominalChange = (rawVal: string) => {
    const num = parseRupiahInput(rawVal);
    setNominalDisplay(num > 0 ? num.toLocaleString('id-ID') : '');
    setStepVerifikasi(false);
    if (jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb !== 'DP' && selectedHb) {
      const kg = tonaseAkhirKg > 0 ? tonaseAkhirKg : Number(selectedHb.beratBersih) || 0;
      const sudah = Number(selectedHb.nominalUangMasukTerkumpul) || 0;
      if (kg > 0 && num > 0) {
        const hrg = Math.round((sudah + num) / kg);
        setHargaPerKgDisplay(hrg > 0 ? hrg.toLocaleString('id-ID') : '');
      } else if (num === 0) {
        setHargaPerKgDisplay('');
      }
    }
  };

  // Kalkulasi perbandingan terhadap Nota Muat Hasil Bumi (menggunakan Tonase Akhir bila diisi)
  const hbCalc = useMemo(() => {
    if (!selectedHb) return null;
    const beratAwalMuat = Number(selectedHb.beratBersih) || 0;
    const modalPengurangStok =
      Number(selectedHb.nilaiModalPengurangStok) ||
      Math.round(beratAwalMuat * (Number(selectedHb.modalRataRataPerKg) || 0));
    const sudahTerkumpul = Number(selectedHb.nominalUangMasukTerkumpul) || 0;
    const totalSetelahInput = sudahTerkumpul + nominal;
    const selisihLabaRiil = totalSetelahInput - modalPengurangStok;
    const hasTonaseAkhir = tonaseAkhirKg > 0;
    const basisKgRealisasi = hasTonaseAkhir ? tonaseAkhirKg : beratAwalMuat;
    const susutKg =
      hasTonaseAkhir && beratAwalMuat > 0
        ? Math.round((beratAwalMuat - tonaseAkhirKg) * 100) / 100
        : null;
    const susutPersen =
      susutKg !== null && beratAwalMuat > 0
        ? Math.round((susutKg / beratAwalMuat) * 10000) / 100
        : null;
    const hargaRealisasiPerKg =
      basisKgRealisasi > 0 ? Math.round(totalSetelahInput / basisKgRealisasi) : 0;
    const totalNilaiDeal =
      hargaPerKg > 0 && basisKgRealisasi > 0 ? Math.round(basisKgRealisasi * hargaPerKg) : 0;
    const stokAwalSaatMuat = Number(selectedHb.stokGudangSebelum) || 0;
    const sisaStokSaatMuat =
      (Number(selectedHb.selisihTimbangMuatKg) || 0) > 0
        ? Number(selectedHb.selisihTimbangMuatKg)
        : Number(selectedHb.stokGudangSetelah) || 0;

    return {
      beratAwalMuat,
      hasTonaseAkhir,
      basisKgRealisasi,
      susutKg,
      susutPersen,
      totalNilaiDeal,
      modalPengurangStok,
      sudahTerkumpul,
      totalSetelahInput,
      selisihLabaRiil,
      hargaRealisasiPerKg,
      stokAwalSaatMuat,
      sisaStokSaatMuat,
      isLebihTimbang: (Number(selectedHb.selisihTimbangMuatKg) || 0) > 0,
    };
  }, [selectedHb, nominal, tonaseAkhirKg, hargaPerKg]);

  // Gabungkan Uang Masuk murni + Pendapatan Biaya Admin BRILink (Tunai KAS01 maupun Transfer BRI/Bank)
  const combinedUangMasukList = useMemo<UnifiedUangMasukItem[]>(() => {
    const brilinkAdminRows: UnifiedUangMasukItem[] = (brilinkList || [])
      .filter((b) => b.jenisBrilink === 'TARIK_TUNAI' && (Number(b.nominalAdmin) || 0) > 0)
      .map((b) => {
        const isCash = b.rekeningAdmin === 'KAS01';
        const rekTujuan = isCash ? 'KAS01' : b.rekeningAdmin || b.rekeningBank || 'BRI01';
        const pokokInfo =
          (Number(b.nominalPokok) || 0) > 0
            ? `Pokok Tarik Tunai ${formatRupiah(Number(b.nominalPokok) || 0)} · `
            : '';
        return {
          idTransaksi: b.idTransaksi,
          tanggal: b.tanggal,
          jam: b.jam,
          kategori: isCash
            ? 'Admin BRILink (Bayar Cash -> Kasir KAS01)'
            : `Admin BRILink (Ikut Transfer -> ${rekTujuan})`,
          idMitra: b.idMitra,
          namaPengirim: b.namaPelanggan || 'Pelanggan BRILink',
          pengirim: b.namaPelanggan || 'Pelanggan BRILink',
          nominal: Number(b.nominalAdmin) || 0,
          metode: isCash ? 'TUNAI' : 'TRANSFER',
          rekeningTujuan: rekTujuan,
          divisi: b.divisi || 'BRILink',
          keterangan: `${pokokInfo}${b.keterangan || ''}`.trim(),
          fotoBukti: b.fotoBukti,
          status: b.status || 'BERHASIL',
          createdAt: b.createdAt || '',
          isBrilinkAdmin: true,
          nominalPokokBrilink: Number(b.nominalPokok) || 0,
        };
      });

    const merged: UnifiedUangMasukItem[] = [...uangMasukList, ...brilinkAdminRows];
    merged.sort((a, b) => {
      const parseDmy = (d: string) => {
        const parts = (d || '').split(/[-/]/);
        if (parts.length === 3) {
          if (parts[0].length === 4) return `${parts[0]}${parts[1].padStart(2, '0')}${parts[2].padStart(2, '0')}`;
          return `${parts[2]}${parts[1].padStart(2, '0')}${parts[0].padStart(2, '0')}`;
        }
        return d || '';
      };
      const da = parseDmy(a.tanggal);
      const db = parseDmy(b.tanggal);
      if (db !== da) return db.localeCompare(da);
      return (b.jam || '').localeCompare(a.jam || '');
    });
    return merged;
  }, [uangMasukList, brilinkList]);

  // KPI Ringkasan (Termasuk Admin BRILink Cash & Transfer, tidak termasuk Piutang BON01 karena uang belum diterima)
  const kpi = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const todayIndo = getTodayIndoDate();
    const isPiutangItem = (u: { metode?: string; rekeningTujuan?: string }) =>
      u.metode === 'PIUTANG' || u.rekeningTujuan === 'BON01';
    const hariIniItems = combinedUangMasukList.filter(
      (u) => !isPiutangItem(u) && (u.tanggal === todayIndo || u.tanggal === todayIso)
    );
    const totalHariIni = hariIniItems.reduce((s, u) => s + (Number(u.nominal) || 0), 0);
    const totalDariHb = uangMasukList
      .filter((u) => Boolean(u.noPenjualanHasilBumi) && !isPiutangItem(u))
      .reduce((s, u) => s + (Number(u.nominal) || 0), 0);
    const totalAdminBrilink = combinedUangMasukList
      .filter((u) => Boolean(u.isBrilinkAdmin))
      .reduce((s, u) => s + (Number(u.nominal) || 0), 0);
    const nilaiPendingHb = pendingHbSales.reduce(
      (s, j) =>
        s +
        (Number(j.nilaiModalPengurangStok) ||
          Math.round((Number(j.beratBersih) || 0) * (Number(j.modalRataRataPerKg) || 0))),
      0
    );
    return {
      totalHariIni,
      countHariIni: hariIniItems.length,
      totalDariHb,
      totalAdminBrilink,
      pendingCount: pendingHbSales.length,
      nilaiPendingHb,
    };
  }, [combinedUangMasukList, uangMasukList, pendingHbSales]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedUangMasukList.filter((item) => {
      const isHb = Boolean(item.noPenjualanHasilBumi);
      const isKontrakSj = item.kategori === 'SETTLEMENT_BUYER_SJ';
      const isBri = Boolean(item.isBrilinkAdmin);
      if (filterSumber === 'PENJUALAN_HASIL_BUMI' && !isHb) return false;
      if (filterSumber === 'KONTRAK_SJ' && !isKontrakSj) return false;
      if (filterSumber === 'BRILINK' && !isBri) return false;
      if (filterSumber === 'UMUM' && (isHb || isBri || isKontrakSj)) return false;
      if (!q) return true;
      const pengirimLabel = item.namaPengirim || item.pengirim || '';
      return (
        item.idTransaksi.toLowerCase().includes(q) ||
        pengirimLabel.toLowerCase().includes(q) ||
        (item.kategori || '').toLowerCase().includes(q) ||
        (item.noPenjualanHasilBumi || '').toLowerCase().includes(q) ||
        (item.komoditasNama || '').toLowerCase().includes(q) ||
        (item.keterangan || '').toLowerCase().includes(q) ||
        (item.rekeningTujuan || '').toLowerCase().includes(q)
      );
    });
  }, [combinedUangMasukList, filterSumber, searchQuery]);

  const pengirimFinalLabel = useMemo(() => {
    if (modePengirim === 'MITRA') {
      return activeMitra.find((m) => m.id === idMitra)?.nama || 'Mitra';
    }
    return namaPengirim.trim() || selectedHb?.namaMitra || 'Umum / Pembeli';
  }, [modePengirim, activeMitra, idMitra, namaPengirim, selectedHb]);

  const validateForm = (): boolean => {
    setErrorMsg('');
    if (nominal <= 0) {
      setErrorMsg('Masukkan nominal nilai penjualan / uang masuk lebih dari Rp 0.');
      return false;
    }
    if (jenisSumber === 'PENJUALAN_HASIL_BUMI' && !selectedHb) {
      setErrorMsg(
        'Pilih Nota Muat / Penjualan Hasil Bumi terlebih dahulu, atau ubah ke tab "Uang Masuk Umum".'
      );
      return false;
    }
    if (jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP') {
      if (metode === 'PIUTANG') {
        setErrorMsg('Mode Pembayaran DP menerima dana riil (Transfer Bank / Tunai KAS01), bukan Piutang BON01.');
        return false;
      }
      if (modePengirim !== 'MITRA' || !idMitra) {
        setErrorMsg(
          'Untuk Pembayaran DP Penjualan Hasil Bumi, pilih Buyer / Mitra terdaftar agar DP & Tonase Awal otomatis masuk ke Rekening Koran Mitra.'
        );
        return false;
      }
    }
    if (metode === 'PIUTANG') {
      if (jenisSumber !== 'PENJUALAN_HASIL_BUMI' || !selectedHb) {
        setErrorMsg(
          'Opsi Piutang Buyer / Mitra hanya tersedia untuk Pencairan Nota Muat Hasil Bumi.'
        );
        return false;
      }
      if (modePengirim !== 'MITRA' || !idMitra) {
        setErrorMsg(
          'Untuk dijadikan Piutang Buyer / Mitra, wajib memilih Buyer / Mitra terdaftar (bukan ketik nama manual) agar masuk ke Rekening Koran Mitra & BON01.'
        );
        return false;
      }
    }
    if (metode === 'TRANSFER' && !rekeningTujuan) {
      setErrorMsg('Pilih rekening bank tujuan penerimaan transfer.');
      return false;
    }
    return true;
  };

  const handleOpenVerifikasi = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    setVerifiedDoubleCheck(false);
    setStepVerifikasi(true);
  };

  const buildReceiptFromRecord = (rec: TransaksiUangMasuk): ReceiptData => {
    const pengirimStr = rec.namaPengirim || rec.pengirim || 'Umum';
    const beratMuatKg = Number(rec.beratMuatKg) || 0;
    const tonaseAkhir = Number(rec.tonaseAkhirKg) || 0;
    const effectiveKg = tonaseAkhir > 0 ? tonaseAkhir : beratMuatKg;
    const hargaKg =
      Number(rec.hargaDealPerKg) ||
      Number(rec.hargaRealisasiPerKg) ||
      (effectiveKg > 0 ? Math.round(rec.nominal / effectiveKg) : rec.nominal);
    const isHb = Boolean(rec.noPenjualanHasilBumi);
    const isDpHb = Boolean(rec.isDpPenjualanHb);
    const isPiutang = rec.metode === 'PIUTANG' || rec.rekeningTujuan === 'BON01';
    return {
      title: isPiutang
        ? 'BUKTI PUTUS HARGA — PIUTANG BUYER / MITRA'
        : isDpHb
        ? 'BUKTI PENERIMAAN DP — PENJUALAN HASIL BUMI'
        : isHb
        ? 'BUKTI UANG MASUK — PENJUALAN HASIL BUMI'
        : 'BUKTI PENERIMAAN UANG MASUK',
      subtitle: isPiutang
        ? `Piutang Usaha / Tempo (BON01) | Divisi: ${rec.divisi}`
        : isDpHb
        ? `Uang Muka (DP) · Menunggu Tonase Akhir & Harga Deal | Divisi: ${rec.divisi}`
        : `Kas Masuk Perusahaan | Divisi: ${rec.divisi}`,
      nomorTransaksi: rec.idTransaksi,
      tanggal: rec.tanggal,
      jam: rec.jam,
      mitra: pengirimStr,
      rekening: isPiutang ? 'PIUTANG MITRA (BON01)' : `${rec.metode} (${rec.rekeningTujuan})`,
      kategori: rec.kategori,
      total: rec.nominal,
      items: [
        {
          nama:
            isHb && rec.noPenjualanHasilBumi
              ? `${isPiutang ? 'Putus Harga → Piutang' : isDpHb ? 'Pembayaran DP Nota' : 'Pencairan Nota'} ${
                  rec.noPenjualanHasilBumi
                }${rec.komoditasNama ? ` — ${rec.komoditasNama}` : ''}`
              : rec.kategori,
          qty: isDpHb ? 1 : effectiveKg > 0 ? effectiveKg : 1,
          satuan: isDpHb ? 'DP' : effectiveKg > 0 ? 'Kg' : 'Transaksi',
          harga: isDpHb ? rec.nominal : hargaKg,
          subtotal: rec.nominal,
        },
      ],
      detailRows: [
        { label: 'Divisi Terkait', value: rec.divisi },
        {
          label: isPiutang ? 'Dialokasikan Ke' : 'Rekening Tujuan',
          value: isPiutang ? 'PIUTANG MITRA (BON01 — Belum Bayar)' : `${rec.metode} (${rec.rekeningTujuan})`,
        },
        { label: 'Pengirim / Buyer', value: pengirimStr },
        ...(rec.noPenjualanHasilBumi
          ? [
              {
                label: 'Ref Nota Muat Hasil Bumi',
                value: `${rec.noPenjualanHasilBumi}${
                  beratMuatKg > 0 ? ` (Muat Awal: ${formatKgSpreadsheet(beratMuatKg)} Kg)` : ''
                }`,
                highlight: true,
              },
              ...(tonaseAkhir > 0
                ? [
                    {
                      label: 'Tonase Akhir (Pabrik / Pembeli)',
                      value: `${formatKgSpreadsheet(tonaseAkhir)} Kg`,
                    },
                  ]
                : []),
              ...(rec.susutKg !== undefined
                ? [
                    {
                      label: rec.susutKg < 0 ? 'Lebih Timbang' : 'Susut Perjalanan',
                      value: `${rec.susutKg < 0 ? '+' : '-'}${formatKgSpreadsheet(
                        Math.abs(rec.susutKg)
                      )} Kg (${Math.abs(Number(rec.susutPersen) || 0)}%)`,
                    },
                  ]
                : []),
              ...(hargaKg > 0
                ? [
                    {
                      label: 'Harga Deal / Realisasi per Kg',
                      value: `${formatRupiah(hargaKg)} / Kg`,
                    },
                  ]
                : []),
            ]
          : []),
        {
          label: isPiutang ? 'Total Dijadikan Piutang Mitra' : 'Total Uang Masuk',
          value: formatRupiah(rec.nominal),
          isTotal: true,
        },
      ],
      catatan: rec.keterangan,
    };
  };

  const handleKonfirmasiKontrakSj = async () => {
    if (!selectedSj) {
      setErrorMsg('Pilih invoice kontrak / surat jalan terlebih dahulu.');
      return;
    }
    const nominalAktual = parseRupiahInput(sjNominalDisplay);
    if (nominalAktual <= 0) {
      setErrorMsg('Nominal uang masuk buyer harus lebih dari Rp 0. Lengkapi dulu basis/harga di Kontrak CTR atau Edit Invoice jika masih Rp 0.');
      return;
    }
    setSjSubmitting(true);
    setErrorMsg('');
    setSuccessBanner('');
    try {
      const updated = await api.terimaUangBuyerSuratJalan({
        idInvoice: selectedSj.id,
        rekeningTujuan: sjRekeningKode || bankAccounts[0]?.kode || 'BNI01',
        tanggal: sjTanggal,
        nominalMasuk: nominalAktual,
        catatan: sjCatatan.trim() || undefined,
      });
      const isOwn = isInternalMilikSendiriSuratJalan(updated);
      setSuccessBanner(
        `Konfirmasi uang masuk buyer untuk ${updated.noInvoice} (${updated.namaMitra}) sebesar ${formatRupiah(nominalAktual)} berhasil dicatat ke ${updated.rekeningTerimaBuyerKode || sjRekeningKode}. ${
          isOwn
            ? 'Status Kontrak CTR & Penjualan Hasil Bumi otomatis LUNAS.'
            : 'Invoice kini Siap Bayar ke Mitra.'
        }`
      );
      setSjCatatan('');
      setSelectedSjId('');
      loadSuratJalanData();
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengonfirmasi uang masuk buyer kontrak.');
    } finally {
      setSjSubmitting(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (!validateForm()) return;
    if (!verifiedDoubleCheck) {
      setErrorMsg('Harap centang konfirmasi verifikasi rekening & divisi terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const isDpSubmit = jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP';
      const record = await api.processUangMasuk({
        tanggal,
        kategori: kategori.trim() || (isDpSubmit ? 'DP Penjualan Hasil Bumi' : 'Uang Masuk'),
        idMitra: modePengirim === 'MITRA' ? idMitra : undefined,
        namaPengirimManual: pengirimFinalLabel,
        noPenjualanHasilBumi:
          jenisSumber === 'PENJUALAN_HASIL_BUMI' ? selectedHb?.noPenjualan : undefined,
        tonaseAkhirKg:
          jenisSumber === 'PENJUALAN_HASIL_BUMI' && !isDpSubmit && tonaseAkhirKg > 0
            ? tonaseAkhirKg
            : undefined,
        hargaPerKg:
          jenisSumber === 'PENJUALAN_HASIL_BUMI' && !isDpSubmit && hargaPerKg > 0
            ? hargaPerKg
            : undefined,
        tandaiPutusLunas:
          jenisSumber === 'PENJUALAN_HASIL_BUMI'
            ? isDpSubmit
              ? false
              : metode === 'PIUTANG'
              ? true
              : tandaiLunasHb
            : undefined,
        isDpPenjualanHb: isDpSubmit ? true : undefined,
        nominal,
        metode,
        rekeningTujuan:
          metode === 'PIUTANG'
            ? 'BON01'
            : metode === 'SINKRON'
            ? 'SINKRON'
            : metode === 'TRANSFER'
            ? rekeningTujuan
            : 'KAS01',
        divisi,
        keterangan: keterangan.trim() || undefined,
        fotoBukti: fotoBukti || undefined,
      });

      const receipt = buildReceiptFromRecord(record);
      setTonaseAkhirStr('');
      setHargaPerKgDisplay('');
      setNominalDisplay('');
      setKeterangan('');
      setFotoBukti('');
      setStepVerifikasi(false);
      setVerifiedDoubleCheck(false);
      setSuccessBanner(
        record.metode === 'PIUTANG'
          ? `Nota ${record.noPenjualanHasilBumi || record.idTransaksi} berhasil dikunci harga & masuk ke Piutang Buyer / Mitra (${record.namaPengirim || pengirimFinalLabel}) sebesar ${formatRupiah(record.nominal)} (BON01).`
          : record.isDpPenjualanHb
          ? `DP Penjualan Hasil Bumi ${record.idTransaksi} sebesar ${formatRupiah(
              record.nominal
            )} masuk ke ${record.rekeningTujuan} & tercatat di Rekening Koran Mitra (${record.namaPengirim || pengirimFinalLabel}). Tonase Akhir & Harga Deal dapat diedit nanti di Rekening Koran Mitra.`
          : `Uang Masuk ${record.idTransaksi} sebesar ${formatRupiah(
              record.nominal
            )} berhasil disimpan ke ${record.rekeningTujuan}.`
      );
      onRefresh();
      onSuccess(receipt);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan transaksi uang masuk.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoid = async (item: UnifiedUangMasukItem) => {
    setVoidLoading(true);
    setErrorMsg('');
    try {
      if (item.isBrilinkAdmin) {
        await api.deleteBrilink(item.idTransaksi);
      } else {
        await api.deleteUangMasuk(item.idTransaksi);
      }
      setConfirmVoidId(null);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membatalkan transaksi uang masuk.');
    } finally {
      setVoidLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">
            Kasir Uang Masuk (+) &amp; Pencairan Hasil Bumi
          </h1>
          <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
            Catat penerimaan uang hasil penjualan komoditas yang sebelumnya muat belum putus harga maupun kas masuk umum PT
          </p>
        </div>
        {onNavigateToStokHb && (
          <button
            type="button"
            onClick={onNavigateToStokHb}
            className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800/80 text-zinc-800 dark:text-slate-100 text-xs font-semibold flex items-center space-x-1.5 cursor-pointer self-start sm:self-center"
          >
            <Truck className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
            <span>Lihat Stok &amp; Nota Muat Hasil Bumi</span>
          </button>
        )}
      </div>

      {/* 3 Kartu KPI Ringkasan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-4">
          <div className="flex items-center justify-between text-zinc-500 dark:text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
            <span>Uang Masuk Hari Ini</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
          </div>
          <div
            className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-300 truncate"
            title={formatRupiah(kpi.totalHariIni)}
          >
            +{formatRupiahSingkat(kpi.totalHariIni)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500 dark:text-slate-400 font-mono tabular-nums">
            {formatRupiah(kpi.totalHariIni)} · {kpi.countHariIni} transaksi
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-4">
          <div className="flex items-center justify-between text-zinc-500 dark:text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
            <span>Total Cair Penjualan HB</span>
            <Wheat className="w-4 h-4 text-sky-700 dark:text-sky-300" />
          </div>
          <div
            className="mt-1.5 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-slate-100 truncate"
            title={formatRupiah(kpi.totalDariHb)}
          >
            {formatRupiahSingkat(kpi.totalDariHb)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500 dark:text-slate-400 font-mono tabular-nums">
            Akumulasi realisasi nota muat HB
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-4">
          <div className="flex items-center justify-between text-zinc-500 dark:text-slate-400 text-[11px] font-semibold uppercase tracking-wider">
            <span>Nota Muat Menunggu Cair</span>
            <Wallet className="w-4 h-4 text-amber-700 dark:text-amber-300" />
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-amber-900 dark:text-amber-200 truncate">
            {kpi.pendingCount} Nota Muat
          </div>
          <div
            className="mt-1 text-[11px] text-zinc-500 dark:text-slate-400 font-mono tabular-nums truncate"
            title={formatRupiah(kpi.nilaiPendingHb)}
          >
            Nilai pengurang stok: {formatRupiahSingkat(kpi.nilaiPendingHb)}
          </div>
        </div>
      </div>

      {successBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
            <span className="font-medium">{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner('')}
            className="text-emerald-800 dark:text-emerald-300 font-semibold hover:underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="font-medium">{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-800 dark:text-rose-300 font-semibold hover:underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Form Input Uang Masuk */}
      <form
        onSubmit={handleOpenVerifikasi}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700/80 p-5 sm:p-6 space-y-5 text-xs"
      >
        {/* Pilih Sumber Uang Masuk */}
        <div className="space-y-2">
          <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider">
            1. Pilih Sumber Penerimaan Uang Masuk
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                setJenisSumber('KONTRAK_SJ');
                setStepVerifikasi(false);
                setErrorMsg('');
              }}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                jenisSumber === 'KONTRAK_SJ'
                  ? 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-600 ring-1 ring-sky-600'
                  : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-900 dark:text-slate-100 text-xs">
                  Konfirmasi Uang Masuk Kontrak / SJ
                </span>
                <span className="font-mono text-[10px] font-bold text-sky-800 dark:text-sky-300">
                  {pendingSuratJalan.length} MENUNGGU
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-1">
                Terima dana buyer untuk penjualan sistem kontrak (GUDANG WIJAYA AGRO &amp; titip mitra) agar selaras dengan Rekap CTR.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setJenisSumber('PENJUALAN_HASIL_BUMI');
                setStepVerifikasi(false);
              }}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                jenisSumber === 'PENJUALAN_HASIL_BUMI'
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-600 ring-1 ring-emerald-600'
                  : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-900 dark:text-slate-100 text-xs">
                  Pencairan Penjualan Hasil Bumi (Non-CTR)
                </span>
                <span className="font-mono text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                  {pendingHbSales.length} MENUNGGU
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-1">
                Untuk nota muat hasil bumi di luar kontrak surat jalan yang pembayarannya baru cair sekarang.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setJenisSumber('UMUM');
                if (metode === 'PIUTANG') {
                  setMetode(bankAccounts.length > 0 ? 'TRANSFER' : 'TUNAI');
                }
                setStepVerifikasi(false);
              }}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                jenisSumber === 'UMUM'
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-600 ring-1 ring-emerald-600'
                  : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-900 dark:text-slate-100 text-xs">
                  Uang Masuk Umum / Pendapatan Lainnya
                </span>
                <Building2 className="w-4 h-4 text-zinc-500 dark:text-slate-400" />
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-1">
                Untuk kas masuk operasional di luar penjualan toko &amp; hasil bumi (jasa angkut, komisi, pengembalian dana, dll).
              </p>
            </button>
          </div>
        </div>

        {/* Panel Khusus Konfirmasi Uang Masuk Kontrak / Surat Jalan */}
        {jenisSumber === 'KONTRAK_SJ' && (
          <div className="p-4 rounded-xl bg-sky-50/50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-sky-950 dark:text-sky-100">
                  Tagihan Kontrak / Invoice Surat Jalan Menunggu Uang Masuk Buyer ({pendingSuratJalan.length})
                </h3>
                <p className="text-[11px] text-sky-800 dark:text-sky-300">
                  Konfirmasi di sini akan otomatis mengupdate saldo rekening bank, status Invoice Surat Jalan, Rekap CTR, dan Penjualan Hasil Bumi (tanpa mengubah HPP rata-rata).
                </p>
              </div>
            </div>

            {pendingSuratJalan.length === 0 ? (
              <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-sky-200/70 dark:border-sky-800/50 text-zinc-600 dark:text-slate-300">
                Semua invoice kontrak / surat jalan saat ini sudah terkonfirmasi uang masuk buyer.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-lg border border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-900">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-sky-50 dark:bg-slate-800/80 text-sky-950 dark:text-slate-200 text-[10px] uppercase font-bold border-b border-sky-200 dark:border-slate-700/80">
                      <tr>
                        <th className="py-2.5 px-3 w-8"></th>
                        <th className="py-2.5 px-3">No Invoice</th>
                        <th className="py-2.5 px-3">Kontrak CTR</th>
                        <th className="py-2.5 px-3">Pemilik / Mitra</th>
                        <th className="py-2.5 px-3">Komoditas</th>
                        <th className="py-2.5 px-3 text-right">Tonase Akhir</th>
                        <th className="py-2.5 px-3 text-right">Tagihan Buyer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                      {pendingSuratJalan.map((inv) => {
                        const isSelected = selectedSj?.id === inv.id;
                        const isOwn = isInternalMilikSendiriSuratJalan(inv);
                        const tagihan = Math.round(
                          Number(inv.totalPenjualanBuyer || inv.totalPenjualanMitra) || 0
                        );
                        return (
                          <tr
                            key={inv.id}
                            onClick={() => setSelectedSjId(inv.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-sky-50/90 dark:bg-sky-950/50'
                                : 'hover:bg-zinc-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <td className="py-2.5 px-3">
                              <input
                                type="radio"
                                checked={isSelected}
                                onChange={() => setSelectedSjId(inv.id)}
                                className="accent-sky-700 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-sky-900 dark:text-sky-200 whitespace-nowrap">
                              {inv.noInvoice}
                              <div className="text-[10px] font-normal text-zinc-500 dark:text-slate-400">
                                {inv.tanggal}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {inv.rekapCtrNoUrut ? (
                                <span className="font-semibold text-indigo-800 dark:text-indigo-300">
                                  CTR #{inv.rekapCtrNoUrut} · {inv.rekapCtrNoKontrak || inv.kategoriKode}
                                </span>
                              ) : (
                                <span className="text-zinc-500 dark:text-slate-400">{inv.kategoriKode}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-zinc-900 dark:text-slate-100">
                                {inv.namaMitra}
                              </div>
                              <div
                                className={`text-[10px] font-semibold ${
                                  isOwn
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : 'text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {isOwn ? 'Milik Sendiri (Tanpa Bayar Mitra)' : 'Titip Jual Mitra'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-zinc-700 dark:text-slate-200">
                              {inv.komoditasNama}
                              {inv.platTruk && (
                                <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400">
                                  {inv.platTruk}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                              {formatKgSpreadsheet(inv.tonaseAkhirKg)} Kg
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-sky-900 dark:text-sky-200">
                              {tagihan > 0 ? (
                                formatRupiah(tagihan)
                              ) : (
                                <span className="text-amber-700 dark:text-amber-300 text-[10px]">
                                  Menunggu Basis
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {selectedSj && (
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 mb-1">
                          Tanggal Dana Masuk
                        </label>
                        <input
                          type="date"
                          value={sjTanggal}
                          onChange={(e) => setSjTanggal(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 mb-1">
                          Nominal Uang Masuk Buyer (Rp)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={sjNominalDisplay}
                          onChange={(e) => {
                            const raw = parseRupiahInput(e.target.value);
                            setSjNominalDisplay(raw > 0 ? raw.toLocaleString('id-ID') : '');
                          }}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-lg border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-right"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 mb-1">
                          Catatan Transfer (Opsional)
                        </label>
                        <input
                          type="text"
                          value={sjCatatan}
                          onChange={(e) => setSjCatatan(e.target.value)}
                          placeholder="Misal: Pelunasan dari buyer ASI"
                          className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 mb-1">
                        Rekening Bank Penerima
                      </label>
                      <RekeningColorPicker
                        accounts={bankAccounts}
                        value={sjRekeningKode}
                        onChange={setSjRekeningKode}
                      />
                    </div>

                    <div className="flex items-center justify-end pt-2 border-t border-zinc-100 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={sjSubmitting || parseRupiahInput(sjNominalDisplay) <= 0}
                        onClick={() => void handleKonfirmasiKontrakSj()}
                        className="px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:bg-zinc-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center space-x-2 cursor-pointer transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {sjSubmitting
                            ? 'Mengonfirmasi...'
                            : `Konfirmasi Uang Masuk (${selectedSj.noInvoice})`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Panel Khusus Pencairan Nota Muat Hasil Bumi */}
        {jenisSumber === 'PENJUALAN_HASIL_BUMI' && (
          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-zinc-800 dark:text-slate-100">
                Pilih Nota Muat / Penjualan Hasil Bumi (JHB-...)
              </label>
              <label className="inline-flex items-center space-x-1.5 text-[11px] text-zinc-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAllHbOptions}
                  onChange={(e) => setShowAllHbOptions(e.target.checked)}
                  className="rounded border-zinc-300 dark:border-slate-700 text-emerald-700 dark:text-emerald-300"
                />
                <span>Tampilkan juga nota yang sudah lunas</span>
              </label>
            </div>

            {selectableHbList.length === 0 ? (
              <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>
                  Belum ada Nota Muat Hasil Bumi berstatus <strong>Belum Putus Harga</strong>. Silakan buat nota muat terlebih dahulu di menu Stok Hasil Bumi atau pilih tab <strong>Uang Masuk Umum</strong>.
                </span>
                {onNavigateToStokHb && (
                  <button
                    type="button"
                    onClick={onNavigateToStokHb}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold shrink-0 cursor-pointer"
                  >
                    Buka Stok Hasil Bumi →
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Daftar Cepat Nota Belum Putus Harga / Menunggu DP atau Tonase Akhir */}
                {pendingHbSales.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {pendingHbSales.map((j) => {
                      const dpSudah = Number(j.nominalUangMasukTerkumpul) || 0;
                      const isSelectedCard = selectedHb?.noPenjualan === j.noPenjualan;
                      return (
                        <div
                          key={j.noPenjualan}
                          className={`p-3 rounded-xl border transition-all ${
                            isSelectedCard
                              ? 'bg-white dark:bg-slate-900 border-emerald-500 ring-1 ring-emerald-500'
                              : 'bg-white/80 dark:bg-slate-900/70 border-zinc-200 dark:border-slate-700/80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-zinc-900 dark:text-slate-100 truncate">
                                {j.namaMitra}
                              </div>
                              <div className="text-[11px] text-zinc-600 dark:text-slate-300 font-mono">
                                {j.noPenjualan} · {j.tanggal}
                                {j.noSuratJalan ? ` · ${j.noSuratJalan}` : ''}
                              </div>
                              <div className="text-[11px] font-semibold text-sky-900 dark:text-sky-200 mt-0.5">
                                {j.komoditasNama} · Tonase Awal:{' '}
                                <span className="font-mono font-bold">
                                  {formatKgSpreadsheet(j.beratBersih)} Kg
                                </span>
                              </div>
                              {dpSudah > 0 && (
                                <div className="mt-1 inline-block px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 font-mono">
                                  DP Masuk: {formatRupiah(dpSudah)} · Menunggu Tonase Akhir di Rekening Koran
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="mt-2.5 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setNoPenjualanHb(j.noPenjualan);
                                setModeProsesHb('DP');
                                setTandaiLunasHb(false);
                                setKategori(`DP Penjualan Hasil Bumi (${j.komoditasNama})`);
                                if (metode === 'PIUTANG') {
                                  setMetode(bankAccounts.length > 0 ? 'TRANSFER' : 'TUNAI');
                                }
                                setModePengirim('MITRA');
                                const matched =
                                  (j.idMitra && j.idMitra !== 'UMUM'
                                    ? activeMitra.find((m) => m.id === j.idMitra)
                                    : undefined) || findMatchingMitraByName(j.namaMitra);
                                if (matched) setIdMitra(matched.id);
                                setStepVerifikasi(false);
                              }}
                              className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                isSelectedCard && modeProsesHb === 'DP'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700/80 hover:bg-amber-100'
                              }`}
                            >
                              Input Pembayaran DP
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setNoPenjualanHb(j.noPenjualan);
                                setModeProsesHb('PUTUS_HARGA');
                                setTandaiLunasHb(true);
                                setKategori(`Penjualan Hasil Bumi (${j.komoditasNama})`);
                                setStepVerifikasi(false);
                              }}
                              className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                isSelectedCard && modeProsesHb === 'PUTUS_HARGA'
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700/80 hover:bg-emerald-100'
                              }`}
                            >
                              Putus Harga / Lunas
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <select
                  value={selectedHb?.noPenjualan || ''}
                  onChange={(e) => {
                    setNoPenjualanHb(e.target.value);
                    setStepVerifikasi(false);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 font-semibold focus:outline-none focus:border-emerald-600"
                >
                  {selectableHbList.map((j) => {
                    const modalStok =
                      Number(j.nilaiModalPengurangStok) ||
                      Math.round((Number(j.beratBersih) || 0) * (Number(j.modalRataRataPerKg) || 0));
                    const dpNote =
                      (Number(j.nominalUangMasukTerkumpul) || 0) > 0
                        ? ` · Sudah DP ${formatRupiah(Number(j.nominalUangMasukTerkumpul) || 0)}`
                        : '';
                    return (
                      <option key={j.noPenjualan} value={j.noPenjualan}>
                        {j.noPenjualan} · {j.tanggal} · MUAT {j.namaMitra.toUpperCase()} ·{' '}
                        {j.komoditasNama} ({j.beratBersih.toLocaleString('id-ID')} Kg · Modal:{' '}
                        {formatRupiah(modalStok)}
                        {dpNote})
                      </option>
                    );
                  })}
                </select>

                {/* Pilihan Mode: Input DP (Belum Ada Tonase Akhir) vs Putus Harga / Pelunasan */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModeProsesHb('DP');
                      setTandaiLunasHb(false);
                      setTonaseAkhirStr('');
                      setHargaPerKgDisplay('');
                      if (selectedHb) {
                        setKategori(`DP Penjualan Hasil Bumi (${selectedHb.komoditasNama})`);
                        const matched =
                          (selectedHb.idMitra && selectedHb.idMitra !== 'UMUM'
                            ? activeMitra.find((m) => m.id === selectedHb.idMitra)
                            : undefined) || findMatchingMitraByName(selectedHb.namaMitra);
                        setModePengirim('MITRA');
                        if (matched) setIdMitra(matched.id);
                      }
                      if (metode === 'PIUTANG') {
                        setMetode(bankAccounts.length > 0 ? 'TRANSFER' : 'TUNAI');
                      }
                      setStepVerifikasi(false);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      modeProsesHb === 'DP'
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-600 ring-1 ring-amber-600'
                        : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-amber-50/40'
                    }`}
                  >
                    <div className="font-bold text-amber-950 dark:text-amber-200 text-xs">
                      Pembayaran DP Dulu (Belum Ada Tonase Akhir)
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">
                      Uang DP langsung masuk Bank/KAS &amp; Rekening Koran Mitra. Tonase Akhir &amp; Harga Deal diedit nanti di Rekening Koran Mitra.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModeProsesHb('PUTUS_HARGA');
                      setTandaiLunasHb(true);
                      if (selectedHb) {
                        setKategori(`Penjualan Hasil Bumi (${selectedHb.komoditasNama})`);
                      }
                      setStepVerifikasi(false);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      modeProsesHb === 'PUTUS_HARGA'
                        ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-600 ring-1 ring-sky-600'
                        : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-sky-50/40'
                    }`}
                  >
                    <div className="font-bold text-sky-950 dark:text-sky-200 text-xs">
                      Putus Harga / Pelunasan (Sudah Ada Tonase Akhir)
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">
                      Input Tonase Akhir pabrik, Susut, &amp; Harga Deal/Kg untuk pelunasan tunai/transfer atau kunci Piutang (BON01).
                    </p>
                  </button>
                </div>

                {/* Tabel 3 Baris Referensi Nota Muat (STOK / MUAT / SISA STOK) + Simulasi Realisasi */}
                {selectedHb && hbCalc && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-zinc-300 dark:border-slate-700 overflow-hidden">
                      <table className="w-full text-xs border-collapse font-mono tabular-nums text-zinc-950 dark:text-slate-50">
                        <tbody>
                          <tr className="bg-[#92D050] border-b border-zinc-700/30 font-semibold">
                            <td className="py-1.5 px-3 font-sans font-bold border-r border-zinc-700/30">
                              STOK {selectedHb.komoditasNama.toUpperCase()} (SAAT MUAT)
                            </td>
                            <td className="py-1.5 px-3 text-right border-r border-zinc-700/30">
                              {formatKgSpreadsheet(hbCalc.stokAwalSaatMuat)}
                            </td>
                            <td className="py-1.5 px-3 text-right border-r border-zinc-700/30">
                              {formatRupiah(selectedHb.modalRataRataPerKg)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold border-r border-zinc-700/30">
                              {formatRupiah(
                                Math.round(hbCalc.stokAwalSaatMuat * selectedHb.modalRataRataPerKg)
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 text-center text-[10px] font-bold">
                              AWAL
                            </td>
                          </tr>
                          <tr className="bg-[#00B0F0] border-b border-zinc-700/30 font-bold">
                            <td className="py-1.5 px-3 font-sans font-extrabold border-r border-zinc-700/30">
                              MUAT {selectedHb.namaMitra.toUpperCase()}
                            </td>
                            <td className="py-1.5 px-3 text-right border-r border-zinc-700/30">
                              {formatKgSpreadsheet(selectedHb.beratBersih)}
                            </td>
                            <td className="py-1.5 px-3 text-right border-r border-zinc-700/30">
                              {formatRupiah(selectedHb.modalRataRataPerKg)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-extrabold border-r border-zinc-700/30">
                              {formatRupiah(hbCalc.modalPengurangStok)}
                            </td>
                            <td className="py-1.5 px-2.5 text-center font-extrabold bg-white dark:bg-slate-900">
                              JUAL
                            </td>
                          </tr>
                          <tr className="bg-[#FFFF00] font-bold">
                            <td className="py-1.5 px-3 font-sans font-bold border-r border-zinc-700/30">
                              SISA STOK {hbCalc.isLebihTimbang ? '(Lebih Timbang)' : ''}
                            </td>
                            <td className="py-1.5 px-3 text-right border-r border-zinc-700/30">
                              {formatKgSpreadsheet(hbCalc.sisaStokSaatMuat)}
                            </td>
                            <td className="py-1.5 px-3 text-right border-r border-zinc-700/30">
                              {formatRupiah(selectedHb.modalRataRataPerKg)}
                            </td>
                            <td className="py-1.5 px-3 text-right font-extrabold border-r border-zinc-700/30">
                              {formatRupiah(
                                Math.round(hbCalc.sisaStokSaatMuat * selectedHb.modalRataRataPerKg)
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 text-center text-[10px] font-bold">
                              {hbCalc.isLebihTimbang ? 'SELISIH +' : 'SISA'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Panel Khusus Mode DP vs Mode Putus Harga */}
                    {modeProsesHb === 'DP' ? (
                      <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 space-y-2 text-[11px] text-amber-950 dark:text-amber-200">
                        <div className="font-bold flex items-center justify-between gap-2">
                          <span>Mode Pembayaran DP — Belum Ada Nota Tonase Akhir</span>
                          <span className="font-mono">
                            Tonase Awal: {formatKgSpreadsheet(hbCalc.beratAwalMuat)} Kg
                          </span>
                        </div>
                        <p className="leading-relaxed">
                          Dana DP akan langsung masuk ke <strong>Rekening Bank / KAS01</strong> &amp;{' '}
                          <strong>Arus Kas Divisi</strong> agar kas tidak menggantung, serta otomatis tercatat di{' '}
                          <strong>Rekening Koran Mitra</strong> bersama <strong>Tonase Awal Gudang</strong>.
                          Saat nota Tonase Akhir &amp; Harga Deal sudah keluar, cukup klik tombol{' '}
                          <strong>Edit Tonase &amp; Harga</strong> di Rekening Koran Mitra untuk menentukan total tagihan &amp; sisa piutang pembeli.
                        </p>
                        {hbCalc.sudahTerkumpul > 0 && (
                          <div className="pt-1 font-mono font-bold text-emerald-800 dark:text-emerald-300">
                            DP Sudah Masuk Sebelumnya: {formatRupiah(hbCalc.sudahTerkumpul)}
                            {nominal > 0
                              ? ` → Total DP Setelah Input: ${formatRupiah(hbCalc.sudahTerkumpul + nominal)}`
                              : ''}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                    {/* Panel Input Tonase Akhir, Harga Deal/Kg & Susut Perjalanan */}
                    <div className="p-3.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-950 dark:text-sky-200">
                          <Scale className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300" />
                          <span>Input Tonase Akhir Pabrik &amp; Harga Putus / Kg (Hitung Susut &amp; Nominal)</span>
                        </div>
                        <span className="text-[10px] font-mono text-sky-800 dark:text-sky-300">
                          Muat Awal Gudang: <strong>{formatKgSpreadsheet(hbCalc.beratAwalMuat)} Kg</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-bold text-sky-950 dark:text-sky-200">
                              Tonase Akhir (Kg)
                            </label>
                            <button
                              type="button"
                              onClick={() => handleTonaseAkhirChange(String(hbCalc.beratAwalMuat))}
                              className="text-[10px] font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                            >
                              = Muat Awal
                            </button>
                          </div>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder={`Contoh: ${Math.max(1, Math.round(hbCalc.beratAwalMuat - 30))}`}
                            value={tonaseAkhirStr}
                            onChange={(e) => handleTonaseAkhirChange(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-sky-950 dark:text-sky-200 focus:outline-none focus:border-sky-600"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-bold text-sky-950 dark:text-sky-200">
                              Harga Deal / Kg (Rp)
                            </label>
                            {selectedHb.modalRataRataPerKg > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleHargaPerKgChange(
                                    Math.round(selectedHb.modalRataRataPerKg).toLocaleString('id-ID')
                                  )
                                }
                                className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                              >
                                = Modal ({formatRupiahSingkat(selectedHb.modalRataRataPerKg)})
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <span className="absolute left-2.5 top-2 text-zinc-400 font-mono font-bold">
                              Rp
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="Contoh: 56.000"
                              value={hargaPerKgDisplay}
                              onChange={(e) => handleHargaPerKgChange(e.target.value)}
                              className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-emerald-900 dark:text-emerald-200 focus:outline-none focus:border-sky-600"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-sky-950 dark:text-sky-200 mb-1">
                            Susut / Selisih Timbangan
                          </label>
                          <div
                            className={`px-3 py-2 rounded-lg border font-mono tabular-nums font-bold text-xs flex items-center justify-between ${
                              hbCalc.susutKg === null
                                ? 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 text-zinc-400'
                                : hbCalc.susutKg > 0
                                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/80 text-amber-900 dark:text-amber-200'
                                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80 text-emerald-900 dark:text-emerald-200'
                            }`}
                          >
                            {hbCalc.susutKg === null ? (
                              <span className="font-sans font-normal text-[11px]">
                                Isi Tonase Akhir...
                              </span>
                            ) : hbCalc.susutKg === 0 ? (
                              <span>Pas 0,0 Kg (0%)</span>
                            ) : hbCalc.susutKg > 0 ? (
                              <>
                                <span>Susut -{formatKgSpreadsheet(hbCalc.susutKg)} Kg</span>
                                <span className="text-[11px]">({hbCalc.susutPersen}%)</span>
                              </>
                            ) : (
                              <>
                                <span>
                                  Lebih +{formatKgSpreadsheet(Math.abs(hbCalc.susutKg))} Kg
                                </span>
                                <span className="text-[11px]">
                                  (+{Math.abs(hbCalc.susutPersen || 0)}%)
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {hbCalc.totalNilaiDeal > 0 && (
                        <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 text-[11px] text-zinc-700 dark:text-slate-200 flex flex-wrap items-center justify-between gap-2 font-mono">
                          <span>
                            {formatKgSpreadsheet(hbCalc.basisKgRealisasi)} Kg{' '}
                            {hbCalc.hasTonaseAkhir ? '(Tonase Akhir)' : '(Muat Awal)'} ×{' '}
                            {formatRupiah(hargaPerKg)}/Kg ={' '}
                            <strong className="text-zinc-950 dark:text-slate-50">
                              {formatRupiah(hbCalc.totalNilaiDeal)}
                            </strong>
                          </span>
                          {hbCalc.sudahTerkumpul > 0 && (
                            <span className="text-sky-800 dark:text-sky-300">
                              Dikurangi DP {formatRupiah(hbCalc.sudahTerkumpul)} → Sisa:{' '}
                              <strong className="text-emerald-800 dark:text-emerald-300">
                                {formatRupiah(
                                  Math.max(0, hbCalc.totalNilaiDeal - hbCalc.sudahTerkumpul)
                                )}
                              </strong>
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-white dark:bg-slate-900 p-3 rounded-lg border border-zinc-200 dark:border-slate-700/80">
                      <div>
                        <span className="text-[10px] text-zinc-500 dark:text-slate-400 block">
                          Muat Awal → Akhir
                        </span>
                        <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                          {formatKgSpreadsheet(hbCalc.beratAwalMuat)} →{' '}
                          {hbCalc.hasTonaseAkhir ? (
                            <span className="text-sky-800 dark:text-sky-300">
                              {formatKgSpreadsheet(tonaseAkhirKg)} Kg
                            </span>
                          ) : (
                            <span className="text-zinc-400 font-normal">Belum diisi</span>
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 dark:text-slate-400 block">
                          Nilai Pengurang Stok
                        </span>
                        <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                          {formatRupiah(hbCalc.modalPengurangStok)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 dark:text-slate-400 block">
                          Sudah Masuk Sebelumnya
                        </span>
                        <span className="font-mono font-bold text-sky-800 dark:text-sky-300">
                          {formatRupiah(hbCalc.sudahTerkumpul)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 dark:text-slate-400 block">
                          Harga Realisasi {hbCalc.hasTonaseAkhir ? '(Akhir)' : '(Awal)'}
                        </span>
                        <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                          {nominal > 0 || hargaPerKg > 0
                            ? `${formatRupiah(hargaPerKg > 0 ? hargaPerKg : hbCalc.hargaRealisasiPerKg)}/Kg`
                            : '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-500 dark:text-slate-400 block">
                          Selisih Laba / Rugi Riil
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            hbCalc.selisihLabaRiil >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {nominal > 0 || hbCalc.sudahTerkumpul > 0
                            ? `${hbCalc.selisihLabaRiil >= 0 ? '+' : ''}${formatRupiah(
                                hbCalc.selisihLabaRiil
                              )}`
                            : '-'}
                        </span>
                      </div>
                    </div>

                    {metode !== 'PIUTANG' && (
                      <label className="inline-flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tandaiLunasHb}
                          onChange={(e) => setTandaiLunasHb(e.target.checked)}
                          className="rounded border-zinc-300 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 focus:ring-emerald-600"
                        />
                        <span className="text-xs font-semibold text-zinc-800 dark:text-slate-100">
                          Tandai Nota Muat {selectedHb.noPenjualan} ini sudah{' '}
                          <strong>LUNAS / Selesai Putus Harga</strong> (matikan centang jika baru menerima DP / cicilan)
                        </span>
                      </label>
                    )}
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Detail Nominal & Tanggal (Khusus Non-Kontrak SJ) */}
        {jenisSumber !== 'KONTRAK_SJ' && (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-zinc-800 dark:text-slate-100">
                {jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP'
                  ? 'Nominal Pembayaran DP Masuk (Rp)'
                  : metode === 'PIUTANG'
                  ? 'Nominal Nilai Putus Harga → Piutang (Rp)'
                  : 'Nominal Uang Masuk (Rp)'}
              </label>
              {hbCalc && hbCalc.modalPengurangStok > 0 && modeProsesHb !== 'DP' && (
                <button
                  type="button"
                  onClick={() => {
                    const sisaModal = Math.max(
                      0,
                      hbCalc.modalPengurangStok - hbCalc.sudahTerkumpul
                    );
                    if (sisaModal > 0) {
                      handleNominalChange(sisaModal.toLocaleString('id-ID'));
                    }
                  }}
                  className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                >
                  Isi = Nilai Modal
                </button>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-zinc-400 font-mono font-bold">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder={
                  jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP'
                    ? 'Ketik nominal DP yang ditransfer buyer...'
                    : 'Otomatis dari Tonase × Harga atau ketik...'
                }
                value={nominalDisplay}
                onChange={(e) => handleNominalChange(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 font-mono tabular-nums text-sm font-bold text-emerald-900 dark:text-emerald-200 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100 mb-1">
              {jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP'
                ? 'Tanggal Terima DP'
                : metode === 'PIUTANG'
                ? 'Tanggal Putus Harga / Nota Piutang'
                : 'Tanggal Penerimaan Uang'}
            </label>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 font-mono tabular-nums text-zinc-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Metode Uang Masuk / Status Penyelesaian */}
        <div className="space-y-2">
          <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100">
            Metode Penerimaan / Penyelesaian
          </label>
          <div
            className={`grid gap-2 ${
              jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb !== 'DP'
                ? 'grid-cols-2 sm:grid-cols-4'
                : 'grid-cols-3'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setMetode('TUNAI');
                setStepVerifikasi(false);
              }}
              className={`py-2 px-3 rounded-lg border font-semibold transition-colors cursor-pointer ${
                metode === 'TUNAI'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
              }`}
            >
              Tunai (KAS01)
            </button>
            <button
              type="button"
              onClick={() => {
                setMetode('TRANSFER');
                setStepVerifikasi(false);
              }}
              className={`py-2 px-3 rounded-lg border font-semibold transition-colors cursor-pointer ${
                metode === 'TRANSFER'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
              }`}
            >
              Transfer Bank
            </button>
            <button
              type="button"
              onClick={() => {
                setMetode('SINKRON');
                setStepVerifikasi(false);
              }}
              className={`py-2 px-3 rounded-lg border font-semibold transition-colors cursor-pointer ${
                metode === 'SINKRON'
                  ? 'bg-cyan-700 text-white border-cyan-700'
                  : 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-900 dark:text-cyan-200 border-cyan-300 dark:border-cyan-700/80 hover:bg-cyan-100 dark:hover:bg-cyan-900/60'
              }`}
            >
              Sinkron (Non-Kas)
            </button>
            {jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb !== 'DP' && (
              <button
                type="button"
                onClick={() => {
                  setMetode('PIUTANG');
                  setModePengirim('MITRA');
                  if (!idMitra && activeMitra.length > 0) {
                    setIdMitra(activeMitra[0].id);
                  }
                  setStepVerifikasi(false);
                }}
                className={`py-2 px-3 rounded-lg border font-semibold transition-colors cursor-pointer ${
                  metode === 'PIUTANG'
                    ? 'bg-amber-600 text-white border-amber-700'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700/80 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                }`}
              >
                Piutang Buyer / Mitra (BON01)
              </button>
            )}
          </div>

          {metode === 'PIUTANG' && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-200 text-[11px] leading-relaxed">
              <strong>Mode Putus Harga → Piutang Buyer / Mitra (Tempo):</strong> Tonase Akhir, Susut, &amp; Harga Kesepakatan/Kg akan dikunci pada Nota Muat{' '}
              <strong>{selectedHb?.noPenjualan || 'JHB'}</strong>, sementara tagihan otomatis dicatat sebagai{' '}
              <strong>Piutang Mitra (BON01)</strong> dan muncul di <strong>Rekening Koran Mitra</strong>. Pembayarannya nanti dilunasi kapan saja lewat menu{' '}
              <strong>Bayar Bon Mitra</strong> atau <strong>Kliring Silang</strong>.
            </div>
          )}
        </div>

        {metode === 'TRANSFER' && (
          <RekeningColorPicker
            label="Pilih Rekening Bank / Berangkas Penerima Dana"
            value={rekeningTujuan}
            onChange={(val) => {
              setRekeningTujuan(val);
              setStepVerifikasi(false);
            }}
            accounts={bankAccounts}
          />
        )}

        {/* Pengirim, Kategori & Keterangan */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-zinc-800 dark:text-slate-100">
                {metode === 'PIUTANG'
                  ? 'Buyer / Mitra Penanggung Piutang *'
                  : jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP'
                  ? 'Buyer / Mitra (Rekening Koran) *'
                  : 'Pihak Pengirim / Pembayar'}
              </label>
              <div className="inline-flex rounded border border-zinc-200 dark:border-slate-700/80 bg-zinc-100 dark:bg-slate-800 p-0.5 text-[10px]">
                <button
                  type="button"
                  disabled={
                    metode === 'PIUTANG' ||
                    (jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP')
                  }
                  onClick={() => setModePengirim('MANUAL')}
                  className={`px-2 py-0.5 rounded font-semibold ${
                    metode === 'PIUTANG' ||
                    (jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP')
                      ? 'text-zinc-400 cursor-not-allowed'
                      : modePengirim === 'MANUAL'
                      ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 cursor-pointer'
                      : 'text-zinc-600 dark:text-slate-300 cursor-pointer'
                  }`}
                >
                  Ketik Nama
                </button>
                <button
                  type="button"
                  onClick={() => setModePengirim('MITRA')}
                  className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                    modePengirim === 'MITRA' ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100' : 'text-zinc-600 dark:text-slate-300'
                  }`}
                >
                  Mitra
                </button>
              </div>
            </div>
            {modePengirim === 'MANUAL' &&
            metode !== 'PIUTANG' &&
            !(jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP') ? (
              <input
                type="text"
                placeholder="Contoh: ARYA / PT Pabrik Kopi..."
                value={namaPengirim}
                onChange={(e) => setNamaPengirim(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 text-zinc-900 dark:text-slate-100 font-medium focus:outline-none focus:border-emerald-600"
              />
            ) : (
              <select
                value={idMitra}
                onChange={(e) => setIdMitra(e.target.value)}
                className={`w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 font-medium focus:outline-none ${
                  metode === 'PIUTANG' ||
                  (jenisSumber === 'PENJUALAN_HASIL_BUMI' && modeProsesHb === 'DP')
                    ? 'border-amber-400 focus:border-amber-600'
                    : 'border-zinc-300 dark:border-slate-700 focus:border-emerald-600'
                }`}
              >
                {activeMitra.length === 0 && (
                  <option value="">-- Belum ada Mitra aktif (buat di Master Mitra) --</option>
                )}
                {activeMitra.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nama} ({m.role})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100 mb-1">
              Kategori Uang Masuk
            </label>
            <input
              type="text"
              list="kategori-uang-masuk-list"
              placeholder="Ketik / pilih kategori..."
              value={kategori}
              onChange={(e) => setKategori(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 text-zinc-900 dark:text-slate-100 font-medium focus:outline-none focus:border-emerald-600"
            />
            <datalist id="kategori-uang-masuk-list">
              <option value="Penjualan Hasil Bumi" />
              {KATEGORI_UMUM_PRESETS.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100 mb-1">
              Catatan / Rincian Harga Putus (Opsional)
            </label>
            <input
              type="text"
              placeholder="Contoh: Putus harga @ Rp 54.500/Kg bersih pabrik..."
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 text-zinc-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Divisi Selector */}
        <ArusKasDivisiSelectorCard
          direction="MASUK"
          metode={metode}
          nominal={nominal}
          divisi={divisi}
          divisiOptions={divisiOptions}
          onChangeDivisi={(d) => {
            setVerifiedDoubleCheck(false);
            setDivisi(d);
          }}
          rekeningList={rekeningList}
          theme="light"
        />

        {/* Upload Foto Bukti Transfer / Nota */}
        <ImageUploadZone
          label="Foto Bukti Transfer / Nota Putus Harga Pabrik (Opsional)"
          sublabel="Lampirkan foto bukti transfer bank atau slip timbangan pabrik"
          value={fotoBukti}
          onChange={setFotoBukti}
        />

        {/* Step Verifikasi */}
        {stepVerifikasi && (
          <DoubleCheckVerifikasiPanel
            direction="MASUK"
            metode={metode}
            nominal={nominal}
            rekeningList={rekeningList}
            selectedTransferKode={rekeningTujuan}
            onChangeTransferKode={setRekeningTujuan}
            divisi={divisi}
            divisiOptions={divisiOptions}
            onChangeDivisi={setDivisi}
            verified={verifiedDoubleCheck}
            onToggleVerified={setVerifiedDoubleCheck}
            theme="light"
          />
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
          {stepVerifikasi ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setStepVerifikasi(false);
                  setVerifiedDoubleCheck(false);
                }}
                disabled={submitting}
                className="px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-slate-700 text-zinc-700 dark:text-slate-200 font-semibold hover:bg-zinc-50 dark:hover:bg-slate-800/80 cursor-pointer"
              >
                Cek Ulang Input
              </button>
              <button
                type="button"
                onClick={handleFinalSubmit}
                disabled={submitting || !verifiedDoubleCheck}
                className={`px-5 py-2.5 rounded-lg disabled:bg-zinc-300 dark:disabled:bg-slate-700 dark:disabled:text-slate-400 dark:disabled:text-slate-500 text-white font-semibold flex items-center space-x-2 cursor-pointer transition-colors ${
                  metode === 'PIUTANG'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Menyimpan...'
                    : metode === 'PIUTANG'
                    ? 'Ya, Kunci Harga & Jadikan Piutang Mitra'
                    : 'Ya, Konfirmasi & Simpan Uang Masuk'}
                </span>
              </button>
            </>
          ) : (
            <button
              type="submit"
              disabled={submitting || nominal <= 0}
              className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-zinc-300 dark:disabled:bg-slate-700 dark:disabled:text-slate-400 dark:disabled:text-slate-500 text-white font-semibold flex items-center space-x-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Lanjut Verifikasi Rekening &amp; Divisi →</span>
            </button>
          )}
        </div>
        </>
        )}
      </form>

      {/* Tabel Riwayat Uang Masuk */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-slate-100">
              Rekapan Transaksi Uang Masuk ({filteredHistory.length})
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-slate-400">
              Pencairan penjualan hasil bumi, biaya admin BRILink (Tunai KAS01 &amp; Transfer BRI), serta kas masuk umum PT
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-slate-700/80 bg-zinc-100 dark:bg-slate-800 p-0.5 text-xs">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'KONTRAK_SJ', label: 'Kontrak / SJ' },
                  { id: 'PENJUALAN_HASIL_BUMI', label: 'Hasil Bumi' },
                  { id: 'BRILINK', label: 'Admin BRILink' },
                  { id: 'UMUM', label: 'Umum' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterSumber(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    filterSumber === tab.id
                      ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 shadow-2xs'
                      : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
              <input
                type="text"
                placeholder="Cari nota, pengirim..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-slate-700/80 text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">No Transaksi</th>
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">Sumber &amp; Ref Nota HB</th>
                <th className="py-3 px-4">Pengirim / Pembayar</th>
                <th className="py-3 px-4">Divisi</th>
                <th className="py-3 px-4">Rekening Masuk</th>
                <th className="py-3 px-4 text-right">Nominal Masuk</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-zinc-400">
                    Belum ada catatan transaksi uang masuk pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((item) => (
                  <tr key={item.idTransaksi} className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/80">
                    <td className="py-3 px-4 font-mono font-bold text-zinc-900 dark:text-slate-100">
                      {item.idTransaksi}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                      {item.tanggal} <span className="text-[10px] text-zinc-400">{item.jam}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-zinc-900 dark:text-slate-100">
                          {item.kategori}
                        </span>
                        {item.isDpPenjualanHb && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700/80 text-amber-900 dark:text-amber-200 font-bold text-[9px] uppercase">
                            DP · Rekening Koran
                          </span>
                        )}
                      </div>
                      {item.noPenjualanHasilBumi && (
                        <div className="space-y-0.5 mt-0.5">
                          <div className="text-[11px] font-mono text-sky-800 dark:text-sky-300">
                            Ref: {item.noPenjualanHasilBumi}
                            {item.komoditasNama ? ` · ${item.komoditasNama}` : ''}
                            {item.beratMuatKg
                              ? ` · Awal: ${formatKgSpreadsheet(item.beratMuatKg)} Kg`
                              : ''}
                          </div>
                          {(Number(item.tonaseAkhirKg) > 0 ||
                            Number(item.hargaDealPerKg) > 0 ||
                            Number(item.hargaRealisasiPerKg) > 0) && (
                            <div className="text-[11px] font-mono text-zinc-700 dark:text-slate-200 flex flex-wrap items-center gap-x-2">
                              {Number(item.tonaseAkhirKg) > 0 && (
                                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                                  Akhir: {formatKgSpreadsheet(Number(item.tonaseAkhirKg))} Kg
                                </span>
                              )}
                              {item.susutKg !== undefined && (
                                <span
                                  className={`font-semibold ${
                                    item.susutKg > 0
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : item.susutKg < 0
                                        ? 'text-emerald-700 dark:text-emerald-300'
                                        : 'text-zinc-500 dark:text-slate-400'
                                  }`}
                                >
                                  ({item.susutKg > 0 ? 'Susut -' : item.susutKg < 0 ? 'Lebih +' : ''}
                                  {formatKgSpreadsheet(Math.abs(item.susutKg))} Kg /{' '}
                                  {Math.abs(Number(item.susutPersen) || 0)}%)
                                </span>
                              )}
                              {(Number(item.hargaDealPerKg) || Number(item.hargaRealisasiPerKg)) > 0 && (
                                <span className="font-bold text-zinc-900 dark:text-slate-100">
                                  @{' '}
                                  {formatRupiah(
                                    Number(item.hargaDealPerKg) || Number(item.hargaRealisasiPerKg)
                                  )}
                                  /Kg
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      {item.keterangan && (
                        <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate max-w-xs">
                          {item.keterangan}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-semibold text-zinc-800 dark:text-slate-100">
                      {item.namaPengirim || item.pengirim || 'Umum'}
                    </td>
                    <td className="py-3 px-4 text-zinc-700 dark:text-slate-200">{item.divisi}</td>
                    <td className="py-3 px-4 font-mono text-zinc-700 dark:text-slate-200">
                      {item.metode === 'PIUTANG' || item.rekeningTujuan === 'BON01' ? (
                        <span className="font-bold text-amber-800 dark:text-amber-300">PIUTANG · BON01</span>
                      ) : (
                        <>
                          {item.metode} · {item.rekeningTujuan}
                        </>
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                        item.metode === 'PIUTANG' || item.rekeningTujuan === 'BON01'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                      title={formatRupiah(item.nominal)}
                    >
                      {item.metode === 'PIUTANG' || item.rekeningTujuan === 'BON01' ? (
                        <div>
                          <div>{formatRupiah(item.nominal)}</div>
                          <div className="text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-300">
                            (Piutang BON01)
                          </div>
                        </div>
                      ) : (
                        <>+{formatRupiah(item.nominal)}</>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      {confirmVoidId === item.idTransaksi ? (
                        <div className="inline-flex items-center space-x-1">
                          <button
                            type="button"
                            disabled={voidLoading}
                            onClick={() => handleVoid(item)}
                            className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold cursor-pointer"
                          >
                            {voidLoading ? '...' : 'Ya, Batal'}
                          </button>
                          <button
                            type="button"
                            disabled={voidLoading}
                            onClick={() => setConfirmVoidId(null)}
                            className="px-2 py-1 rounded bg-zinc-200 dark:bg-slate-700/80 hover:bg-zinc-300 dark:hover:bg-slate-700 text-zinc-700 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                          >
                            Tidak
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditTxJenisHint(item.isBrilinkAdmin ? 'BRILINK' : 'UANG_MASUK');
                              setEditTxId(item.idTransaksi);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-700 dark:text-slate-200 hover:text-white border border-zinc-200 dark:border-slate-700/80 text-[10px] font-semibold cursor-pointer transition-colors"
                            title="Edit nama pengirim, kategori, nominal, rekening, atau tanggal"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSuccess(buildReceiptFromRecord(item))}
                            className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100 cursor-pointer"
                            title="Cetak Bukti Uang Masuk"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmVoidId(item.idTransaksi)}
                            className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/60 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                            title="Batalkan Transaksi & Kembalikan Saldo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ModalEditTransaksiUniversal
        isOpen={Boolean(editTxId)}
        transactionId={editTxId}
        jenisHint={editTxJenisHint}
        onClose={() => setEditTxId(null)}
        onSuccess={() => {
          onRefresh();
        }}
      />
    </div>
  );
};
