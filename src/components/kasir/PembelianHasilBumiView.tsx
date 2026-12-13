import React, { useState, useEffect } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import {
  Wheat,
  CheckCircle2,
  AlertCircle,
  Scale,
  Wallet,
  AlertTriangle,
  UserPlus,
  Coffee,
  Sparkles,
  Layers,
  History,
  Check,
  X,
  Search,
  Phone,
  MapPin,
  TrendingUp,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import {
  DAFTAR_ROLE_MITRA,
  Mitra,
  Rekening,
  RoleMitra,
  StokHasilBumi,
  TransaksiPembelianHasilBumi,
  isTanpaDivisi,
  isRekeningBolehMinus,
} from '../../server/types.ts';
import { dmyToIsoInput, formatRupiah, getWIBTodayString } from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';
import { ImageUploadZone } from '../common/ImageUploadZone.tsx';
import { ModalInputStokAwalHasilBumi } from '../stok/ModalInputStokAwalHasilBumi.tsx';
import { ModalTambahHasilBumi } from '../stok/ModalTambahHasilBumi.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import { findSimilarMitra, useFuzzyMitraMatches } from '../../utils/nameSimilarity.ts';
import { FuzzyNameWarningCard } from '../common/FuzzyNameWarningCard.tsx';
import {
  ArusKasDivisiSelectorCard,
  DoubleCheckVerifikasiPanel,
  isRealTransferBankAccount,
  useDivisiOptions,
} from '../common/DoubleCheckVerifikasiPanel.tsx';

interface Props {
  stokHasilBumiList: StokHasilBumi[];
  mitraList: Mitra[];
  rekeningList: Rekening[];
  onSuccess: (receipt: ReceiptData) => void;
  onRefresh: () => void;
}

export const PembelianHasilBumiView: React.FC<Props> = ({
  stokHasilBumiList,
  mitraList,
  rekeningList,
  onSuccess,
  onRefresh,
}) => {
  const activeMitras = React.useMemo(
    () => mitraList.filter((m) => m.status === 'AKTIF'),
    [mitraList]
  );
  const availableBanks = React.useMemo(
    () => rekeningList.filter(isRealTransferBankAccount),
    [rekeningList]
  );
  const divisiOptions = useDivisiOptions();
  const kas01 = rekeningList.find((r) => r.kode === 'KAS01');

  const [selectedMitraId, setSelectedMitraId] = useState<string>(activeMitras[0]?.id || '');
  // Mode Petani: 'UMUM' (Input nama manual untuk umum) vs 'TERDAFTAR' (Mitra terdaftar)
  const [tipePetani, setTipePetani] = useState<'UMUM' | 'TERDAFTAR'>('UMUM');
  const [namaPetaniManual, setNamaPetaniManual] = useState<string>('');
  const [teleponPetaniManual, setTeleponPetaniManual] = useState<string>('');
  const [alamatPetaniManual, setAlamatPetaniManual] = useState<string>('');

  const [selectedKomoditasKode, setSelectedKomoditasKode] = useState<string>(
    stokHasilBumiList[0]?.kode || 'HB-01'
  );

  const [beratKotorInput, setBeratKotorInput] = useState<string>('1000');
  const [rafaksiInput, setRafaksiInput] = useState<string>('3');
  const [hargaPerKgInput, setHargaPerKgInput] = useState<string>(
    stokHasilBumiList[0]?.hargaBeliStandar?.toString() || '42000'
  );

  // Belum Putus Harga state (Auto-active for HB-08 KOPI TITIP)
  const [isBelumPutusHarga, setIsBelumPutusHarga] = useState<boolean>(false);
  // Pembeda status fisik kopi titip: false = fisik barang ada di gudang, true = titip lama (fisik sudah tidak di gudang)
  const [isTitipNonFisik, setIsTitipNonFisik] = useState<boolean>(false);

  const [metode, setMetode] = useState<'TUNAI' | 'TRANSFER' | 'SPLIT' | 'TITIP' | 'SINKRON'>('TUNAI');
  const [nominalTunaiSplit, setNominalTunaiSplit] = useState<string>('');
  const [rekeningSumber, setRekeningSumber] = useState<string>(availableBanks[0]?.kode || 'BNI01');
  const [divisi, setDivisi] = useState<string>('Gudang Wijaya Agro');
  const [tanggalInput, setTanggalInput] = useState<string>(() => dmyToIsoInput(getWIBTodayString()));
  const [keterangan, setKeterangan] = useState<string>('');
  const [fotoNota, setFotoNota] = useState<string>('');
  const [isNotaLalu, setIsNotaLalu] = useState<boolean>(false);
  const [noNotaLalu, setNoNotaLalu] = useState<string>('');
  const [tanggalNotaLalu, setTanggalNotaLalu] = useState<string>(getWIBTodayString());

  // Keranjang Timbangan Multi-Komoditas untuk 1 Petani
  const [cartHb, setCartHb] = useState<
    Array<{
      id: string;
      komoditasKode: string;
      komoditasNama: string;
      beratKotor: number;
      potonganRafaksi: number;
      beratBersih: number;
      hargaPerKg: number;
      subtotal: number;
      isBelumPutusHarga: boolean;
      isTitipNonFisik?: boolean;
      keteranganItem?: string;
    }>
  >([]);

  // Quick Add Mitra Modal
  const [showQuickAddMitra, setShowQuickAddMitra] = useState<boolean>(false);
  const [newMitraNama, setNewMitraNama] = useState<string>('');
  const [newMitraTelepon, setNewMitraTelepon] = useState<string>('');
  const [newMitraAlamat, setNewMitraAlamat] = useState<string>('');
  const [newMitraRole, setNewMitraRole] = useState<RoleMitra>('SUPPLIER_CUSTOMER');
  const [isSavingMitra, setIsSavingMitra] = useState<boolean>(false);

  // Putus Harga Modal State
  const [allTransactions, setAllTransactions] = useState<TransaksiPembelianHasilBumi[]>([]);
  const [loadingTx, setLoadingTx] = useState<boolean>(false);
  const [putusHargaModal, setPutusHargaModal] = useState<{
    open: boolean;
    tx?: TransaksiPembelianHasilBumi;
    hargaDeal: string;
    metode: 'TUNAI' | 'TRANSFER' | 'SPLIT' | 'TITIP' | 'SINKRON';
    nominalTunaiSplit: string;
    rekening: string;
    divisi: string;
    tanggalPutus: string;
  }>({
    open: false,
    hargaDeal: '',
    metode: 'TUNAI',
    nominalTunaiSplit: '',
    rekening: availableBanks[0]?.kode || 'BNI01',
    divisi: 'Gudang Wijaya Agro',
    tanggalPutus: dmyToIsoInput(getWIBTodayString()),
  });
  const [verifiedPutusHarga, setVerifiedPutusHarga] = useState<boolean>(false);
  const [isSavingPutusHarga, setIsSavingPutusHarga] = useState<boolean>(false);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [verifiedDoubleCheck, setVerifiedDoubleCheck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [quickAddMitraError, setQuickAddMitraError] = useState('');
  const [dismissedQuickAddWarning, setDismissedQuickAddWarning] = useState<string>('');
  const [putusHargaError, setPutusHargaError] = useState('');

  // Saldo Awal / Rekap Manual & Tambah Barang Hasil Bumi Modal state
  const [showSaldoAwalModal, setShowSaldoAwalModal] = useState<boolean>(false);
  const [selectedSaldoAwalKode, setSelectedSaldoAwalKode] = useState<string | undefined>(undefined);
  const [showTambahBarangModal, setShowTambahBarangModal] = useState<boolean>(false);
  const [localAddedKomoditas, setLocalAddedKomoditas] = useState<StokHasilBumi[]>([]);
  const [editTxId, setEditTxId] = useState<string | null>(null);
  const [deleteTargetTx, setDeleteTargetTx] = useState<
    (TransaksiPembelianHasilBumi & { batchDeleteIds?: string[]; batchItemCount?: number }) | null
  >(null);
  const [deletingTx, setDeletingTx] = useState<boolean>(false);
  const [showResetKasirModal, setShowResetKasirModal] = useState<boolean>(false);
  const [resettingKasir, setResettingKasir] = useState<boolean>(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string>('');

  const mergedHasilBumiList = React.useMemo(() => {
    const map = new Map<string, StokHasilBumi>();
    stokHasilBumiList.forEach((h) => map.set(h.kode, h));
    localAddedKomoditas.forEach((h) => {
      if (!map.has(h.kode)) map.set(h.kode, h);
    });
    return Array.from(map.values());
  }, [stokHasilBumiList, localAddedKomoditas]);

  // Keep selectedMitraId synced when activeMitras changes
  useEffect(() => {
    if (!selectedMitraId && activeMitras.length > 0) {
      setSelectedMitraId(activeMitras[0].id);
    }
  }, [activeMitras, selectedMitraId]);

  // Load existing transactions to show pending Belum Putus Harga lots (exclude virtual Nota Silang rows)
  const loadTransactions = async (silent = false) => {
    if (!silent && allTransactions.length === 0) setLoadingTx(true);
    try {
      const data = await api.getPembelianHasilBumi();
      setAllTransactions((data || []).filter((t) => !t.isNotaSilang));
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingTx(false);
    }
  };

  useEffect(() => {
    loadTransactions(false);
    const onErpUpdated = () => loadTransactions(true);
    window.addEventListener('erp:data-updated', onErpUpdated);
    return () => window.removeEventListener('erp:data-updated', onErpUpdated);
  }, []);

  const selectedKomoditas = mergedHasilBumiList.find((k) => k.kode === selectedKomoditasKode);
  const selectedMitra = activeMitras.find((m) => m.id === selectedMitraId);

  const [dismissedPetaniWarning, setDismissedPetaniWarning] = useState<string>('');

  // Non-blocking fuzzy name matching & duplicate prevention (lag-free typing)
  const similarMitras = useFuzzyMitraMatches(namaPetaniManual, activeMitras);
  const quickAddSimilarMitras = useFuzzyMitraMatches(newMitraNama, activeMitras);

  const isCurrentPetaniWarningDismissed =
    dismissedPetaniWarning.length > 0 &&
    dismissedPetaniWarning.toLowerCase() === namaPetaniManual.trim().toLowerCase();

  // Ongoing purchases & balance for the selected commodity
  const pembelianBerjalanKomoditas = allTransactions.filter(
    (p) =>
      p.komoditasKode === selectedKomoditasKode ||
      p.komoditasNama.toUpperCase().trim() === selectedKomoditas?.nama?.toUpperCase()?.trim()
  );
  const pembelianBerjalanKomoditasKg = pembelianBerjalanKomoditas.reduce((s, p) => s + (p.beratBersih || 0), 0);
  const pembelianBerjalanKomoditasNominal = pembelianBerjalanKomoditas.reduce((s, p) => s + (p.totalNominal || 0), 0);

  const modalAwalKg = selectedKomoditas?.stokAwal || 0;
  const modalAwalRp = selectedKomoditas?.rataRataModalAwal || 0;
  const modalAwalNominal = selectedKomoditas?.modalAwalTotal || (modalAwalKg * modalAwalRp);

  const totalBalancedKg = modalAwalKg + pembelianBerjalanKomoditasKg;
  const totalBalancedNominal = modalAwalNominal + pembelianBerjalanKomoditasNominal;
  const rataRataModalBalanced =
    totalBalancedKg > 0 && totalBalancedNominal > 0
      ? Math.round(totalBalancedNominal / totalBalancedKg)
      : modalAwalRp || selectedKomoditas?.hargaBeliStandar || 0;

  // Calculations for current input form
  const beratKotor = Number(beratKotorInput) || 0;
  const rafaksi = Number(rafaksiInput) || 0;
  const beratBersih = Math.max(0, Math.round(beratKotor * (1 - rafaksi / 100) * 100) / 100);
  const hargaPerKg = Number(hargaPerKgInput) || 0;
  const totalTagihanInput = isBelumPutusHarga ? 0 : Math.round(beratBersih * hargaPerKg);

  // Totals (Cart if populated, otherwise current input)
  const isUsingCart = cartHb.length > 0;
  const totalNettoKeranjang = isUsingCart
    ? Math.round(cartHb.reduce((s, it) => s + it.beratBersih, 0) * 100) / 100
    : beratBersih;
  const totalTagihan = isUsingCart
    ? cartHb.reduce((s, it) => s + (it.isBelumPutusHarga ? 0 : it.subtotal), 0)
    : totalTagihanInput;
  const isEffectiveBelumPutus = isUsingCart
    ? cartHb.every((it) => it.isBelumPutusHarga)
    : isBelumPutusHarga;

  // Derived Split Payment (Cash KAS01 + Transfer Bank)
  const splitTunaiVal = Math.max(0, Math.min(totalTagihan, Math.round(Number(nominalTunaiSplit) || 0)));
  const splitTransferVal = Math.max(0, totalTagihan - splitTunaiVal);
  const selectedBankSumberObj = availableBanks.find((b) => b.kode === rekeningSumber) || availableBanks[0];
  const isSplitModeValid =
    metode !== 'SPLIT' ||
    isEffectiveBelumPutus ||
    (totalTagihan > 0 && splitTunaiVal > 0 && splitTransferVal > 0 && splitTunaiVal + splitTransferVal === totalTagihan);

  // Derived Putus Harga Split Payment
  const putusTotalVal = putusHargaModal.tx
    ? Math.round((Number(putusHargaModal.hargaDeal) || 0) * putusHargaModal.tx.beratBersih)
    : 0;
  const putusSplitTunaiVal = Math.max(
    0,
    Math.min(putusTotalVal, Math.round(Number(putusHargaModal.nominalTunaiSplit) || 0))
  );
  const putusSplitTransferVal = Math.max(0, putusTotalVal - putusSplitTunaiVal);
  const isPutusSplitValid =
    putusHargaModal.metode !== 'SPLIT' ||
    (putusTotalVal > 0 &&
      putusSplitTunaiVal > 0 &&
      putusSplitTransferVal > 0 &&
      putusSplitTunaiVal + putusSplitTransferVal === putusTotalVal);

  const handleAddToCartHb = () => {
    setErrorMsg('');
    if (beratKotor <= 0 || beratBersih <= 0) {
      setErrorMsg('Berat kotor timbangan harus lebih dari 0 Kg sebelum dimasukkan ke keranjang.');
      return;
    }
    if (!isBelumPutusHarga && hargaPerKg <= 0) {
      setErrorMsg('Harga per Kg harus lebih dari Rp 0 (atau centang Belum Putus Harga).');
      return;
    }
    const newItem = {
      id: `CHB-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      komoditasKode: selectedKomoditasKode,
      komoditasNama: selectedKomoditas?.nama || selectedKomoditasKode,
      beratKotor,
      potonganRafaksi: rafaksi,
      beratBersih,
      hargaPerKg: isBelumPutusHarga ? 0 : hargaPerKg,
      subtotal: isBelumPutusHarga ? 0 : Math.round(beratBersih * hargaPerKg),
      isBelumPutusHarga,
      isTitipNonFisik: isBelumPutusHarga ? isTitipNonFisik : false,
      keteranganItem: keterangan.trim() || undefined,
    };
    setCartHb((prev) => [...prev, newItem]);
    setBeratKotorInput('');
    setKeterangan('');
  };

  const handleRemoveCartHbItem = (id: string) => {
    setCartHb((prev) => prev.filter((it) => it.id !== id));
  };

  const handleKomoditasChange = (kode: string) => {
    if (kode === '__ADD_NEW__') {
      setShowTambahBarangModal(true);
      return;
    }
    setSelectedKomoditasKode(kode);
    const kom = mergedHasilBumiList.find((k) => k.kode === kode);
    if (kom) {
      const isKopiTitip = kom.kode === 'HB-08' || Boolean(kom.isBelumPutusHarga) || kom.nama.toUpperCase().includes('TITIP');
      setIsBelumPutusHarga(isKopiTitip);
      setIsTitipNonFisik(false);
      if (isKopiTitip) {
        setMetode('TITIP');
        setHargaPerKgInput(kom.hargaBeliStandar ? kom.hargaBeliStandar.toString() : '0');
      } else {
        setHargaPerKgInput(kom.hargaBeliStandar.toString());
      }
    }
  };

  const handleConfirmDeleteTx = async () => {
    if (!deleteTargetTx) return;
    setDeletingTx(true);
    setErrorMsg('');
    try {
      if (deleteTargetTx.batchDeleteIds && deleteTargetTx.batchDeleteIds.length > 1) {
        for (const childNo of deleteTargetTx.batchDeleteIds) {
          await api.deletePembelianHasilBumi(childNo);
        }
        const batchLabel = `${deleteTargetTx.noPembelian} (${deleteTargetTx.batchDeleteIds.length} komoditas)`;
        setDeleteTargetTx(null);
        setActionSuccessMsg(`Transaksi batch ${batchLabel} berhasil dihapus & stok/saldo dikembalikan.`);
      } else {
        const res = await api.deletePembelianHasilBumi(deleteTargetTx.noPembelian);
        setDeleteTargetTx(null);
        setActionSuccessMsg(res.message || `Transaksi ${deleteTargetTx.noPembelian} berhasil dihapus & stok/saldo dikembalikan.`);
      }
      setTimeout(() => setActionSuccessMsg(''), 6000);
      await loadTransactions(true);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menghapus transaksi pembelian hasil bumi');
    } finally {
      setDeletingTx(false);
    }
  };

  const handleConfirmResetKasir = async () => {
    setResettingKasir(true);
    setErrorMsg('');
    try {
      const res = await api.resetSaldoAwalKasir(true);
      setShowResetKasirModal(false);
      setActionSuccessMsg(res.message || 'Saldo Awal Kasir (KAS01) berhasil diset ke Rp 0 dan disinkronkan.');
      setTimeout(() => setActionSuccessMsg(''), 6000);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mereset Saldo Awal Kasir ke Rp 0');
    } finally {
      setResettingKasir(false);
    }
  };

  const handleQuickAddMitraSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickAddMitraError('');
    const trimmed = newMitraNama.trim();
    if (!trimmed) return;

    const similar = findSimilarMitra(trimmed, activeMitras);
    const highRisk = similar.find(
      (s) => s.isHighRiskDuplicate || s.matchType === 'PHONETIC' || s.similarity >= 80
    );

    const isDismissed =
      dismissedQuickAddWarning.length > 0 &&
      dismissedQuickAddWarning.toLowerCase() === trimmed.toLowerCase();

    if (highRisk && !isDismissed) {
      setQuickAddMitraError(
        `⚠️ Peringatan Duplikasi Nama: Di database sudah ada "${highRisk.mitra.nama}" (${highRisk.mitra.kode}). Jika orang ini sama, jangan buat akun baru! Klik 'Pakai Akun Resmi' atau klik 'Bukan, Ini Orang Berbeda' jika memang beda orang.`
      );
      return;
    }

    setIsSavingMitra(true);
    try {
      const created = await api.createMitra({
        nama: trimmed,
        role: newMitraRole,
        telepon: newMitraTelepon.trim() || '-',
        alamat: newMitraAlamat.trim() || '-',
        catatan: 'Dibuat saat timbang pembelian hasil bumi',
      });
      setShowQuickAddMitra(false);
      setNewMitraNama('');
      setNewMitraTelepon('');
      setNewMitraAlamat('');
      onRefresh();
      if (created?.id) {
        setSelectedMitraId(created.id);
      }
    } catch (err: any) {
      setQuickAddMitraError(err.message || 'Gagal menambah mitra');
    } finally {
      setIsSavingMitra(false);
    }
  };

  const handlePutusHargaSubmit = async () => {
    setPutusHargaError('');
    if (!putusHargaModal.tx) return;
    const dealPrice = Number(putusHargaModal.hargaDeal) || 0;
    if (dealPrice <= 0) {
      setPutusHargaError('Masukkan harga deal per Kg yang valid (> 0)');
      return;
    }
    if (putusHargaModal.metode === 'SPLIT' && !isPutusSplitValid) {
      setPutusHargaError(
        'Untuk metode Cash + Transfer, nominal Cash dan Transfer masing-masing harus lebih dari Rp 0 dan totalnya harus sesuai.'
      );
      return;
    }
    if (!verifiedPutusHarga) {
      setPutusHargaError('Harap centang verifikasi rekening uang riil & divisi terkait terlebih dahulu');
      return;
    }
    setIsSavingPutusHarga(true);
    try {
      await api.putusHargaHasilBumi({
        noPembelian: putusHargaModal.tx.noPembelian,
        hargaDealPerKg: dealPrice,
        tanggal: putusHargaModal.tanggalPutus || undefined,
        divisi: putusHargaModal.divisi,
        metodePembayaran: putusHargaModal.metode,
        rekeningSumber:
          putusHargaModal.metode === 'TRANSFER' || putusHargaModal.metode === 'SPLIT'
            ? putusHargaModal.rekening
            : undefined,
        ...(putusHargaModal.metode === 'SPLIT'
          ? {
              nominalTunai: putusSplitTunaiVal,
              rekeningSumberTunai: 'KAS01',
              nominalTransfer: putusSplitTransferVal,
              rekeningSumberTransfer: putusHargaModal.rekening,
            }
          : {}),
      });
      setVerifiedPutusHarga(false);
      setPutusHargaModal({
        open: false,
        hargaDeal: '',
        metode: 'TUNAI',
        nominalTunaiSplit: '',
        rekening: availableBanks[0]?.kode || 'BNI01',
        divisi: 'Gudang Wijaya Agro',
        tanggalPutus: dmyToIsoInput(getWIBTodayString()),
      });
      onRefresh();
      loadTransactions();
    } catch (err: any) {
      setPutusHargaError(err.message || 'Gagal memutus harga');
    } finally {
      setIsSavingPutusHarga(false);
    }
  };

  const handleProcessSubmit = async () => {
    setErrorMsg('');
    if (tipePetani === 'TERDAFTAR' && !selectedMitraId && activeMitras.length === 0) {
      setErrorMsg('Harap tambahkan data Petani / Mitra terlebih dahulu atau gunakan opsi Petani Umum');
      return;
    }
    if (tipePetani === 'TERDAFTAR' && !selectedMitraId) {
      setErrorMsg('Harap pilih Petani / Mitra terdaftar atau gunakan opsi Petani Umum');
      return;
    }

    if (!isUsingCart) {
      if (beratKotor <= 0) {
        setErrorMsg('Berat kotor timbangan harus lebih dari 0 kg');
        return;
      }
      if (!isBelumPutusHarga && hargaPerKg <= 0) {
        setErrorMsg('Harga per kg harus lebih dari Rp 0 (atau centang Belum Putus Harga)');
        return;
      }
    }

    if (!isEffectiveBelumPutus && metode === 'SPLIT' && !isSplitModeValid) {
      setErrorMsg(
        'Untuk pembayaran Cash + Transfer, nominal Cash dan Transfer masing-masing harus lebih dari Rp 0 dan totalnya harus sama dengan total tagihan.'
      );
      return;
    }

    if (!verifiedDoubleCheck) {
      setErrorMsg('Harap centang verifikasi rekening uang riil & divisi terkait terlebih dahulu');
      return;
    }

    setSubmitting(true);
    try {
      const farmerDisplayName =
        tipePetani === 'UMUM'
          ? namaPetaniManual.trim() || 'Petani Umum'
          : selectedMitra?.nama || 'Petani';

      const divisiLabel = isTanpaDivisi(divisi) ? 'Tanpa Arus Kas Divisi' : divisi;

      if (isUsingCart) {
        const isSplitBatch = !isEffectiveBelumPutus && metode === 'SPLIT';
        const batchRes = await api.processBatchPembelianHasilBumi({
          tanggal: tanggalInput || undefined,
          idMitra: tipePetani === 'UMUM' ? 'UMUM' : selectedMitraId,
          namaPetaniManual: tipePetani === 'UMUM' ? farmerDisplayName : undefined,
          teleponPetaniManual: tipePetani === 'UMUM' ? teleponPetaniManual.trim() || undefined : undefined,
          alamatPetaniManual: tipePetani === 'UMUM' ? alamatPetaniManual.trim() || undefined : undefined,
          fotoNota: fotoNota || undefined,
          isNotaLalu,
          noNotaLalu: isNotaLalu ? noNotaLalu.trim() || undefined : undefined,
          tanggalNotaLalu: isNotaLalu ? tanggalNotaLalu.trim() || undefined : undefined,
          divisi,
          metodePembayaran: isEffectiveBelumPutus ? 'TITIP' : metode,
          rekeningSumber: metode === 'TRANSFER' || metode === 'SPLIT' ? rekeningSumber : undefined,
          ...(isSplitBatch
            ? {
                nominalTunai: splitTunaiVal,
                rekeningSumberTunai: 'KAS01',
                nominalTransfer: splitTransferVal,
                rekeningSumberTransfer: rekeningSumber,
              }
            : {}),
          keterangan: keterangan.trim() || undefined,
          items: cartHb.map((it) => ({
            komoditasKode: it.komoditasKode,
            beratKotor: it.beratKotor,
            potonganRafaksi: it.potonganRafaksi,
            hargaPerKg: it.hargaPerKg,
            isBelumPutusHarga: it.isBelumPutusHarga,
            isTitipNonFisik: it.isBelumPutusHarga ? Boolean(it.isTitipNonFisik) : false,
            keteranganItem: it.keteranganItem,
          })),
        });

        const recordsSafe = Array.isArray(batchRes?.records) ? batchRes.records : [];
        const firstRec = recordsSafe[0];
        const totalNettoSafe =
          Number(batchRes?.totalNettoBatch ?? batchRes?.totalBeratBersih ?? totalNettoKeranjang) || 0;
        const totalBayarSafe =
          Number(batchRes?.totalBayarBatch ?? batchRes?.totalNominal ?? totalTagihan) || 0;

        setShowConfirmModal(false);
        setVerifiedDoubleCheck(false);
        setCartHb([]);
        setNominalTunaiSplit('');
        setFotoNota('');
        setIsNotaLalu(false);
        setNoNotaLalu('');
        setKeterangan('');
        if (tipePetani === 'UMUM') {
          setNamaPetaniManual('');
          setTeleponPetaniManual('');
          setAlamatPetaniManual('');
        }
        onRefresh();
        loadTransactions();

        const receipt: ReceiptData = {
          title: 'SLIP PEMBELIAN HASIL BUMI (GABUNGAN KERANJANG)',
          subtitle: `${recordsSafe.length} Komoditas | Metode: ${
            isEffectiveBelumPutus ? 'TITIP' : metode === 'SPLIT' ? 'CASH + TRANSFER' : metode
          } | Divisi: ${divisiLabel}`,
          nomorTransaksi: batchRes?.batchId || firstRec?.noPembelian || `BATCH-${Date.now().toString().slice(-5)}`,
          tanggal: firstRec?.tanggal || getWIBTodayString(),
          jam: firstRec?.jam || '00:00:00',
          mitra: firstRec?.namaMitra || farmerDisplayName,
          rekening: firstRec?.rekeningSumber,
          kategori: 'PEMBELIAN_HASIL_BUMI',
          fotoNota: firstRec?.fotoNota || fotoNota || undefined,
          items: recordsSafe.map((r) => ({
            nama: `${r.komoditasNama}${r.potonganRafaksi > 0 ? ` (Bruto ${r.beratKotor} Kg, Raf ${r.potonganRafaksi}%)` : ''}`,
            qty: r.beratBersih,
            satuan: 'Kg',
            harga: r.hargaPerKg,
            subtotal: r.totalNominal,
          })),
          detailRows: [
            { label: 'Divisi Terkait', value: divisiLabel },
            { label: 'Jumlah Komoditas', value: `${recordsSafe.length} Komoditas` },
            {
              label: 'Total Berat Bersih',
              value: `${totalNettoSafe.toLocaleString('id-ID')} Kg`,
              highlight: true,
            },
            {
              label: 'Metode Pembayaran',
              value: isEffectiveBelumPutus ? 'TITIP' : metode === 'SPLIT' ? 'CASH + TRANSFER (SPLIT)' : metode,
            },
            ...(isSplitBatch
              ? [
                  { label: 'Porsi Cash (KAS01)', value: formatRupiah(splitTunaiVal) },
                  { label: `Porsi Transfer (${rekeningSumber})`, value: formatRupiah(splitTransferVal) },
                ]
              : []),
            {
              label: 'Rekening Uang Riil',
              value: `${firstRec?.rekeningSumber || '-'} (${firstRec?.status || 'SELESAI'})`,
            },
            {
              label: 'Total Pembayaran Keranjang',
              value: totalBayarSafe,
              isTotal: true,
            },
          ],
          catatan: keterangan || `Pembelian gabungan ${recordsSafe.length} komoditas`,
          kasir: 'Kasir Wijaya Agro',
        };
        try {
          onSuccess(receipt);
        } catch (err) {
          console.warn('onSuccess callback error in PembelianHasilBumiView:', err);
        }
        return;
      }

      const finalKet =
        keterangan ||
        (isBelumPutusHarga
          ? `Pembelian ${selectedKomoditas?.nama || 'Hasil Bumi'} dari ${farmerDisplayName} - Belum Putus Harga (Titip Panen)`
          : isNotaLalu
          ? `Nota Lalu: Titipan ${selectedKomoditas?.nama || 'Hasil Panen'} dari ${farmerDisplayName}`
          : undefined);

      const isSplitSingle = !isBelumPutusHarga && metode === 'SPLIT';
      const result: TransaksiPembelianHasilBumi = await api.processPembelianHasilBumi({
        tanggal: tanggalInput || undefined,
        idMitra: tipePetani === 'UMUM' ? 'UMUM' : selectedMitraId,
        namaPetaniManual: tipePetani === 'UMUM' ? farmerDisplayName : undefined,
        teleponPetaniManual: tipePetani === 'UMUM' ? teleponPetaniManual.trim() || undefined : undefined,
        alamatPetaniManual: tipePetani === 'UMUM' ? alamatPetaniManual.trim() || undefined : undefined,
        komoditasKode: selectedKomoditasKode,
        beratKotor,
        potonganRafaksi: rafaksi,
        hargaPerKg: isBelumPutusHarga ? hargaPerKg : hargaPerKg,
        isBelumPutusHarga,
        isTitipNonFisik: isBelumPutusHarga ? isTitipNonFisik : false,
        fotoNota: fotoNota || undefined,
        isNotaLalu,
        noNotaLalu: isNotaLalu ? noNotaLalu.trim() || undefined : undefined,
        tanggalNotaLalu: isNotaLalu ? tanggalNotaLalu.trim() || undefined : undefined,
        divisi,
        metodePembayaran: isBelumPutusHarga ? 'TITIP' : metode,
        rekeningSumber: metode === 'TRANSFER' || metode === 'SPLIT' ? rekeningSumber : undefined,
        ...(isSplitSingle
          ? {
              nominalTunai: splitTunaiVal,
              rekeningSumberTunai: 'KAS01',
              nominalTransfer: splitTransferVal,
              rekeningSumberTransfer: rekeningSumber,
            }
          : {}),
        keterangan: finalKet,
      });

      setShowConfirmModal(false);
      setVerifiedDoubleCheck(false);
      setNominalTunaiSplit('');
      setFotoNota('');
      setIsNotaLalu(false);
      setNoNotaLalu('');
      setIsTitipNonFisik(false);
      if (tipePetani === 'UMUM') {
        setNamaPetaniManual('');
        setTeleponPetaniManual('');
        setAlamatPetaniManual('');
      }
      onRefresh();
      loadTransactions();

      const receipt: ReceiptData = {
        title: isBelumPutusHarga
          ? 'SLIP TITIP TIMBANG HASIL BUMI (BELUM PUTUS HARGA)'
          : 'SLIP PEMBELIAN HASIL BUMI',
        subtitle: isBelumPutusHarga
          ? `STATUS: ${isTitipNonFisik ? 'TITIP LAMA NON-FISIK' : 'TITIP FISIK GUDANG'} | Divisi: ${divisiLabel}`
          : `Metode: ${
              (result?.metodePembayaran || metode) === 'SPLIT'
                ? 'CASH + TRANSFER'
                : result?.metodePembayaran || metode
            } | Divisi: ${divisiLabel}`,
        nomorTransaksi: result?.noPembelian || `PHB-${Date.now().toString().slice(-4)}`,
        tanggal: result?.tanggal || getWIBTodayString(),
        jam: result?.jam || '00:00:00',
        mitra: result?.namaMitra || farmerDisplayName,
        rekening: result?.rekeningSumber,
        kategori: 'PEMBELIAN_HASIL_BUMI',
        fotoNota: result?.fotoNota || fotoNota || undefined,
        detailRows: [
          { label: 'Divisi Terkait', value: divisiLabel },
          { label: 'Komoditas', value: result?.komoditasNama || selectedKomoditas?.nama || 'Hasil Bumi' },
          ...(isBelumPutusHarga
            ? [
                {
                  label: 'Status Fisik Barang',
                  value: isTitipNonFisik
                    ? 'Titip Lama (Fisik Tidak di Gudang)'
                    : 'Fisik Ada di Gudang',
                },
              ]
            : []),
          { label: 'Berat Timbangan Kotor', value: `${(result?.beratKotor ?? beratKotor ?? 0).toLocaleString('id-ID')} Kg` },
          { label: 'Potongan Rafaksi / Kadar Air', value: `${result?.potonganRafaksi ?? rafaksi ?? 0}%` },
          { label: 'Berat Bersih Diterima', value: `${(result?.beratBersih ?? 0).toLocaleString('id-ID')} Kg`, highlight: true },
          {
            label: 'Harga Satuan / Kg',
            value: isBelumPutusHarga ? 'Belum Putus (Mengambang)' : formatRupiah(result?.hargaPerKg ?? hargaPerKg),
          },
          { label: 'Status Harga', value: result?.statusHarga || (isBelumPutusHarga ? 'BELUM_PUTUS_HARGA' : 'HARGA_PUTUS') },
          { label: 'Lampiran Foto Fisik', value: result?.fotoNota || fotoNota ? '✅ Tersimpan' : 'Tidak Ada' },
          {
            label: 'Metode Pembayaran',
            value:
              (result?.metodePembayaran || (isBelumPutusHarga ? 'TITIP' : metode)) === 'SPLIT'
                ? 'CASH + TRANSFER (SPLIT)'
                : result?.metodePembayaran || (isBelumPutusHarga ? 'TITIP' : metode),
          },
          ...(isSplitSingle
            ? [
                { label: 'Porsi Cash (KAS01)', value: formatRupiah(result?.nominalTunai ?? splitTunaiVal) },
                {
                  label: `Porsi Transfer (${result?.rekeningSumberTransfer || rekeningSumber})`,
                  value: formatRupiah(result?.nominalTransfer ?? splitTransferVal),
                },
              ]
            : []),
          { label: 'Rekening Uang Riil / Status', value: `${result?.rekeningSumber || '-'} (${result?.status || 'SELESAI'})` },
          {
            label: isBelumPutusHarga ? 'Total Tagihan Sementara' : 'Total Pembayaran',
            value: isBelumPutusHarga ? 'Rp 0 (Mengambang)' : result?.totalNominal ?? 0,
            isTotal: true,
          },
        ],
        catatan: result?.keterangan || finalKet,
        kasir: 'Kasir Wijaya Agro',
      };

      try {
        onSuccess(receipt);
      } catch (err) {
        console.warn('onSuccess callback error in PembelianHasilBumiView:', err);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses pembelian hasil bumi');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingBelumPutus = allTransactions.filter(
    (t) => t.isBelumPutusHarga || t.status === 'BELUM_PUTUS_HARGA' || t.statusHarga === 'BELUM_PUTUS_HARGA'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">Kasir Pembelian Hasil Bumi</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
              MODUL 2.B
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400">
            Penimbangan, pemotongan rafaksi, dan pembayaran hasil panen petani (Tunai, Transfer, Titip)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTambahBarangModal(true)}
            className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center space-x-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Barang Hasil Bumi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedSaldoAwalKode(selectedKomoditasKode);
              setShowSaldoAwalModal(true);
            }}
            className="px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center space-x-1.5 cursor-pointer shrink-0"
            title="Input stok yang sudah direkap manual sebelum aplikasi & rata-rata pembelian awal"
          >
            <Scale className="w-4 h-4 text-amber-200" />
            <span>Input Rekap Stok Lama &amp; Rata-rata Beli</span>
          </button>

          <button
            type="button"
            onClick={() => setShowResetKasirModal(true)}
            className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center space-x-1.5 cursor-pointer shrink-0"
            title="Set Saldo Awal Kasir (KAS01) menjadi Rp 0 dan sinkronkan saldo laci kasir sesuai mutasi riil"
          >
            <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
            <span>Set Saldo Awal Kasir = Rp 0</span>
          </button>
        </div>
      </div>

      {actionSuccessMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
            <span className="font-semibold">{actionSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccessMsg('')}
            className="text-emerald-800 dark:text-emerald-300 font-bold hover:underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form: Timbangan & Komoditas */}
        <div className="lg:col-span-7 space-y-4">
          {/* Mitra / Supplier Selector with Umum vs Terdaftar Options */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs space-y-3">
            {/* Tanggal Transaksi Fleksibel */}
            <div className="p-2.5 bg-amber-50/70 dark:bg-amber-950/40 rounded-lg border border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="block text-[11px] font-bold text-amber-950 dark:text-amber-200">
                  Tanggal Transaksi Pembelian HB (Fleksibel)
                </label>
                <span className="text-[10px] text-amber-800 dark:text-amber-300">
                  Bisa disesuaikan bebas (misal 1 Nov atau tanggal mundur/maju sesuai pembukuan)
                </span>
              </div>
              <input
                type="date"
                value={tanggalInput}
                onChange={(e) => setTanggalInput(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-zinc-900 dark:text-slate-100 focus:outline-none focus:border-amber-600"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-700 dark:text-slate-200 uppercase tracking-wider">
                1. Identitas Petani / Penjual Hasil Bumi <span className="text-rose-500">*</span>
              </label>

              {/* Toggle Opsi Umum vs Terdaftar */}
              <div className="flex items-center bg-zinc-100 dark:bg-slate-800 p-0.5 rounded-lg border border-zinc-200 dark:border-slate-700/80 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setTipePetani('UMUM')}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                    tipePetani === 'UMUM'
                      ? 'bg-amber-700 text-white shadow-xs'
                      : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                  }`}
                >
                  🌾 Petani Umum (Input Nama)
                </button>
                <button
                  type="button"
                  onClick={() => setTipePetani('TERDAFTAR')}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                    tipePetani === 'TERDAFTAR'
                      ? 'bg-amber-700 text-white shadow-xs'
                      : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                  }`}
                >
                  👥 Mitra Terdaftar
                </button>
              </div>
            </div>

            {tipePetani === 'UMUM' ? (
              <div className="space-y-2.5 p-3 bg-amber-50/50 dark:bg-amber-950/40 rounded-lg border border-amber-200 dark:border-amber-800/70">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200">
                      Nama Petani / Penjual Bebas (Umum) <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[10px] text-amber-900 dark:text-amber-200 font-semibold bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 rounded">
                      TIDAK HARUS MITRA TERDAFTAR
                    </span>
                  </div>
                  <input
                    type="text"
                    value={namaPetaniManual}
                    onChange={(e) => setNamaPetaniManual(e.target.value)}
                    placeholder="Contoh: Bpk. Mulyadi / Petani Desa Sukamaju / Pak Hasan (Kosongkan = Petani Umum)"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 focus:ring-1 focus:ring-amber-600 focus:border-amber-600"
                  />

                  {/* Advanced Fuzzy Name Suggestion & Anti-Duplicate Warning */}
                  <FuzzyNameWarningCard
                    inputName={namaPetaniManual}
                    matches={similarMitras}
                    contextLabel="Petani / Penjual"
                    theme="light"
                    isDismissed={isCurrentPetaniWarningDismissed}
                    onDismissDifferentPerson={() => setDismissedPetaniWarning(namaPetaniManual.trim())}
                    onSelectRegistered={(m) => {
                      setTipePetani('TERDAFTAR');
                      setSelectedMitraId(m.id);
                    }}
                    onApplyCorrectedName={(corrected) => {
                      setNamaPetaniManual(corrected);
                    }}
                  />

                  {/* Unregistered notification badge when truly no similar names exist */}
                  {namaPetaniManual.trim().length >= 2 && similarMitras.length === 0 && (
                    <div className="mt-1.5 p-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>
                          Nama <strong>"{namaPetaniManual}"</strong> belum ada yang serupa di database. Transaksi akan disimpan murni sebagai <strong>Petani Umum (Non-Terdaftar)</strong> tanpa menambah daftar Master Mitra.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setNewMitraNama(namaPetaniManual);
                          setNewMitraTelepon(teleponPetaniManual);
                          setNewMitraAlamat(alamatPetaniManual);
                          setShowQuickAddMitra(true);
                        }}
                        className="text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700/80 shrink-0 cursor-pointer"
                      >
                        + Daftarkan ke Mitra jika Mau
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-slate-400 mb-0.5">No. HP / WhatsApp (Opsional)</label>
                    <input
                      type="text"
                      value={teleponPetaniManual}
                      onChange={(e) => setTeleponPetaniManual(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      className="w-full px-2.5 py-1.5 border border-zinc-200 dark:border-slate-700/80 rounded-lg text-xs bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-slate-400 mb-0.5">Asal Desa / Lokasi Kebun (Opsional)</label>
                    <input
                      type="text"
                      value={alamatPetaniManual}
                      onChange={(e) => setAlamatPetaniManual(e.target.value)}
                      placeholder="Contoh: Dusun Karangrejo / Pagar Alam"
                      className="w-full px-2.5 py-1.5 border border-zinc-200 dark:border-slate-700/80 rounded-lg text-xs bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>

                <div className="text-[11px] text-amber-900 dark:text-amber-200 flex items-center space-x-1.5 pt-1">
                  <span className="font-bold">✓ Rekap Otomatis:</span>
                  <span>
                    Data timbangan ini otomatis masuk ke <strong>Rekapan Pembelian Hasil Bumi</strong> sesuai komoditas ({selectedKomoditas?.nama || 'Kopi/dll'}) atas nama penjual ini.
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-500 dark:text-slate-400">Pilih dari Database Mitra Terdaftar:</span>
                  <button
                    type="button"
                    onClick={() => setShowQuickAddMitra(true)}
                    className="text-[11px] flex items-center space-x-1 text-emerald-800 dark:text-emerald-300 font-bold hover:text-emerald-900 dark:hover:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-700/80 transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Daftarkan Mitra Baru</span>
                  </button>
                </div>

                {activeMitras.length === 0 ? (
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-lg border border-amber-300 dark:border-amber-700/80 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="font-bold">⚠️ Belum Ada Petani / Mitra Terdaftar di Database</span>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                        Anda dapat langsung gunakan opsi <strong>Petani Umum (Input Nama)</strong> di atas atau input data ke master.
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => setTipePetani('UMUM')}
                        className="px-2.5 py-1 bg-amber-700 text-white font-bold rounded-lg hover:bg-amber-800 text-xs shadow-xs shrink-0"
                      >
                        Pakai Opsi Umum
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowQuickAddMitra(true)}
                        className="px-2.5 py-1 bg-emerald-700 text-white font-bold rounded-lg hover:bg-emerald-800 text-xs shadow-xs shrink-0"
                      >
                        + Tambah Mitra
                      </button>
                    </div>
                  </div>
                ) : (
                  <select
                    value={selectedMitraId}
                    onChange={(e) => setSelectedMitraId(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-medium focus:ring-1 focus:ring-amber-600"
                  >
                    {activeMitras.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nama} ({m.kode}) - {m.role} - {m.telepon}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Commodity & Weighing Details */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-zinc-700 dark:text-slate-200 uppercase tracking-wider">
                2. Data Penimbangan &amp; Mutu Komoditas
              </label>
              {selectedKomoditasKode === 'HB-08' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/80 flex items-center space-x-1">
                  <Coffee className="w-3 h-3 text-amber-700 dark:text-amber-300" />
                  <span>NO 8: KOPI TITIP (BELUM PUTUS HARGA)</span>
                </span>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-zinc-800 dark:text-slate-100">
                  Pilih Jenis Barang / Komoditas Hasil Bumi ({mergedHasilBumiList.length} Komoditas — Klik Kotak Pilihan)
                </label>
                <button
                  type="button"
                  onClick={() => setShowTambahBarangModal(true)}
                  className="text-[11px] flex items-center space-x-1 text-emerald-800 dark:text-emerald-300 font-bold hover:text-emerald-900 dark:hover:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700/80 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Komoditas Baru</span>
                </button>
              </div>

              {/* Grid Kotak Pilihan Komoditas — Tanpa Dropdown Kecil */}
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {mergedHasilBumiList.map((hb, idx) => {
                  const isSelected = selectedKomoditasKode === hb.kode;
                  const isTitipType =
                    Boolean(hb.isBelumPutusHarga) ||
                    hb.kode === 'HB-08' ||
                    hb.nama.toUpperCase().includes('TITIP');

                  return (
                    <button
                      key={hb.kode}
                      type="button"
                      onClick={() => handleKomoditasChange(hb.kode)}
                      className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between min-h-[88px] ${
                        isSelected
                          ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-600 ring-2 ring-amber-500/25 shadow-xs'
                          : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:border-amber-400 hover:bg-amber-50/30 dark:hover:bg-amber-950/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span
                          className={`text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded ${
                            isSelected
                              ? 'bg-amber-700 text-white'
                              : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300'
                          }`}
                        >
                          #{idx + 1} · {hb.kode}
                        </span>
                        {isSelected ? (
                          <span className="w-4 h-4 rounded-full bg-amber-600 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        ) : isTitipType ? (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 shrink-0">
                            TITIP
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-2 font-extrabold text-xs sm:text-[13px] leading-snug text-zinc-900 dark:text-slate-100 uppercase tracking-tight">
                        {hb.nama}
                      </div>

                      <div className="mt-2 pt-1.5 border-t border-zinc-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
                        <span className="text-zinc-600 dark:text-slate-300 font-semibold">
                          Stok: <strong className="text-zinc-900 dark:text-slate-100">{hb.stok.toLocaleString('id-ID')}</strong> {hb.satuan}
                        </span>
                        <span
                          className={`font-bold ${
                            isTitipType ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {isTitipType
                            ? 'Belum Putus'
                            : hb.hargaBeliStandar > 0
                            ? `${formatRupiah(hb.hargaBeliStandar)}`
                            : '-'}
                        </span>
                      </div>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowTambahBarangModal(true)}
                  className="p-3 rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/40 dark:bg-emerald-950/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:border-emerald-500 text-emerald-900 dark:text-emerald-200 transition-all cursor-pointer flex flex-col items-center justify-center text-center min-h-[88px] gap-1"
                >
                  <Plus className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
                  <span className="text-xs font-bold leading-tight">+ Tambah Komoditas Baru</span>
                </button>
              </div>
            </div>

            {/* Live Balance & Rekap Lama Status for the Selected Commodity */}
            <div className="p-3 bg-gradient-to-r from-amber-50 dark:from-amber-950/50 to-orange-50 dark:to-orange-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center space-x-2">
                  <span className="font-bold text-zinc-900 dark:text-slate-100">
                    Status Stok &amp; Modal: {selectedKomoditas?.nama}
                  </span>
                  <span className="text-[10px] bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 font-extrabold px-2 py-0.5 rounded-full font-mono">
                    FISIK GUDANG: {selectedKomoditas?.stok.toLocaleString('id-ID')} Kg
                  </span>
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5">
                  <span>
                    • Saldo Rekap Lama: <strong>{modalAwalKg.toLocaleString('id-ID')} Kg</strong>
                    {modalAwalRp > 0 ? ` @ ${formatRupiah(modalAwalRp)}/Kg` : ''}
                  </span>
                  <span>
                    • Beli Berjalan Realtime: <strong>{pembelianBerjalanKomoditasKg.toLocaleString('id-ID')} Kg</strong> ({pembelianBerjalanKomoditas.length} Nota)
                  </span>
                  <span>
                    • Rata-rata Gabungan: <strong className="text-emerald-800 dark:text-emerald-300 font-mono">{rataRataModalBalanced > 0 ? `${formatRupiah(rataRataModalBalanced)}/Kg` : '-'}</strong>
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedSaldoAwalKode(selectedKomoditasKode);
                  setShowSaldoAwalModal(true);
                }}
                className="px-3 py-1.5 bg-amber-800 hover:bg-amber-900 text-white rounded-lg font-bold text-[11px] flex items-center space-x-1.5 shrink-0 cursor-pointer shadow-2xs transition-colors"
                title="Input atau ubah stok lama yang direkap manual sebelum aplikasi dan rata-rata pembelian awal"
              >
                <Scale className="w-3.5 h-3.5 text-amber-200" />
                <span>Input Rekap Stok Lama {selectedKomoditas?.nama}</span>
              </button>
            </div>

            {/* Banner & Pemilih Status Fisik Khusus Kopi Titip / Belum Putus Harga */}
            {isBelumPutusHarga && (
              <div className="p-3 bg-gradient-to-r from-amber-50 dark:from-amber-950/50 to-orange-50 dark:to-orange-950/50 border border-amber-300 dark:border-amber-700/80 rounded-xl text-xs text-amber-950 dark:text-amber-200 space-y-2.5">
                <div className="space-y-1">
                  <div className="font-bold flex items-center space-x-1.5 text-amber-900 dark:text-amber-200">
                    <Coffee className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                    <span>KOPI TITIP — BELUM PUTUS HARGA (TITIP PANEN PETANI)</span>
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                    Harga per Kg mengambang / menunggu putus harga dengan petani dan otomatis tercatat di{' '}
                    <strong>Rekening Koran Mitra</strong>. Pilih status fisik barang di bawah agar stok fisik gudang tidak tercampur:
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsTitipNonFisik(false)}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      !isTitipNonFisik
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-2 ring-emerald-500/30 text-emerald-950 dark:text-emerald-200'
                        : 'bg-white/80 dark:bg-slate-900/80 border-zinc-200 dark:border-slate-700/80 hover:border-emerald-300 dark:hover:border-emerald-700/80 text-zinc-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[11px]">Fisik Ada di Gudang</span>
                      <span
                        className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          !isTitipNonFisik ? 'border-emerald-600 bg-emerald-600' : 'border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        {!isTitipNonFisik && <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-slate-900" />}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-600 dark:text-slate-300 mt-1 leading-snug">
                      Barang fisik kopi ada di gudang kita. Menambah tonase <strong>Fisik di Gudang</strong>.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsTitipNonFisik(true)}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isTitipNonFisik
                        ? 'bg-amber-100/90 dark:bg-amber-900/40 border-amber-600 ring-2 ring-amber-500/30 text-amber-950 dark:text-amber-200'
                        : 'bg-white/80 dark:bg-slate-900/80 border-zinc-200 dark:border-slate-700/80 hover:border-amber-400 text-zinc-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[11px]">Titip Lama (Fisik Tidak di Gudang)</span>
                      <span
                        className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isTitipNonFisik ? 'border-amber-700 bg-amber-700' : 'border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        {isTitipNonFisik && <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-slate-900" />}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-600 dark:text-slate-300 mt-1 leading-snug">
                      Titipan lama yang fisiknya sudah tidak ada di gudang. Masuk kolom <strong>Titip Non-Fisik</strong> (tidak menambah stok fisik gudang).
                    </p>
                  </button>
                </div>
              </div>
            )}

            {/* Checkbox toggle manual Belum Putus Harga */}
            <div className="p-2.5 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80">
              <label className="flex items-center space-x-2 cursor-pointer text-xs font-semibold text-zinc-800 dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={isBelumPutusHarga}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsBelumPutusHarga(checked);
                    if (checked) {
                      setMetode('TITIP');
                    } else {
                      setIsTitipNonFisik(false);
                    }
                  }}
                  className="rounded text-amber-600 dark:text-amber-400 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                />
                <span>⚖ Tandai Transaksi Belum Putus Harga (Titip Panen / Harga Mengambang)</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Berat Kotor Timbang (Kg) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="1"
                    required
                    value={beratKotorInput}
                    onChange={(e) => setBeratKotorInput(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold focus:ring-1 focus:ring-amber-600"
                  />
                  <Scale className="w-4 h-4 text-zinc-400 absolute right-3 top-2.5" />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Potongan Rafaksi (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="99"
                  step="0.1"
                  value={rafaksiInput}
                  onChange={(e) => setRafaksiInput(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold focus:ring-1 focus:ring-amber-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Harga Beli / Kg (Rp) {isBelumPutusHarga ? '(Opsional/Rp 0)' : <span className="text-rose-500">*</span>}
                </label>
                <input
                  type="number"
                  min="0"
                  value={hargaPerKgInput}
                  onChange={(e) => setHargaPerKgInput(e.target.value)}
                  placeholder={isBelumPutusHarga ? '0 (Mengambang)' : 'Harga per kg'}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold focus:ring-1 focus:ring-amber-600"
                />
                {isBelumPutusHarga && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5 block font-medium">
                    *Bisa diisi Rp 0 (harga disepakati nanti)
                  </span>
                )}
              </div>
            </div>

            {/* Calculated Weight Result Card */}
            <div className="p-3 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg flex items-center justify-between text-xs">
              <div>
                <span className="text-zinc-600 dark:text-slate-300">Berat Bersih Dihitung:</span>
                <div className="text-base font-bold text-amber-900 dark:text-amber-200 font-mono">
                  {beratBersih.toLocaleString('id-ID')} Kg
                </div>
                <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                  Potongan susut/kotor: {((beratKotor * rafaksi) / 100).toFixed(1)} Kg
                </div>
              </div>
              <div className="text-right">
                <span className="text-zinc-600 dark:text-slate-300">Subtotal Item Ini:</span>
                <div className="text-lg font-bold text-zinc-900 dark:text-slate-100">
                  {isBelumPutusHarga && totalTagihanInput === 0 ? 'Rp 0 (Mengambang)' : formatRupiah(totalTagihanInput)}
                </div>
                {isBelumPutusHarga && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 font-medium">Status: Belum Putus Harga</span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="flex-1">
                <label className="block text-[11px] text-zinc-500 dark:text-slate-400 mb-1">Keterangan / Nomor Kendaraan</label>
                <input
                  type="text"
                  placeholder="Misal: Karung 1-4 / Truk Colt Diesel / Catatan Kualitas"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs"
                />
              </div>

              <button
                type="button"
                onClick={handleAddToCartHb}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-lg shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>+ Masukkan Keranjang Komoditas</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Form: Keranjang Multi-Komoditas + Payment Method & Source Account */}
        <div className="lg:col-span-5 space-y-4">
          {/* Keranjang Pembelian Multi-Komoditas */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800/70 shadow-2xs overflow-hidden">
            <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200 uppercase tracking-wider">
                  Keranjang Timbangan Petani ({cartHb.length} Komoditas)
                </span>
              </div>
              {cartHb.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCartHb([])}
                  className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Kosongkan
                </button>
              )}
            </div>

            <div className="p-3.5 text-xs space-y-2 max-h-64 overflow-y-auto divide-y divide-zinc-100 dark:divide-slate-800">
              {cartHb.length === 0 ? (
                <div className="py-3 text-center text-zinc-500 dark:text-slate-400 text-[11px]">
                  Jika 1 petani menjual beberapa komoditas sekaligus (misal KA + KB + Kopi), klik{' '}
                  <strong className="text-emerald-800 dark:text-emerald-300">+ Masukkan Keranjang Komoditas</strong> agar diproses dalam 1x pembayaran.
                </div>
              ) : (
                cartHb.map((it, idx) => (
                  <div key={it.id} className="pt-2 first:pt-0 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                        <span>{idx + 1}. {it.komoditasNama}</span>
                        {it.isBelumPutusHarga && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              it.isTitipNonFisik
                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80'
                                : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/80'
                            }`}
                          >
                            {it.isTitipNonFisik ? 'Titip Non-Fisik' : 'Fisik Gudang'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-600 dark:text-slate-300">
                        Netto <strong>{it.beratBersih.toLocaleString('id-ID')} Kg</strong> (Bruto {it.beratKotor} Kg · Raf {it.potonganRafaksi}%) ×{' '}
                        {it.isBelumPutusHarga ? 'Mengambang' : formatRupiah(it.hargaPerKg)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                        {it.isBelumPutusHarga ? 'Rp 0' : formatRupiah(it.subtotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCartHbItem(it.id)}
                        className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 rounded cursor-pointer"
                        title="Hapus komoditas dari keranjang"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cartHb.length > 0 && (
              <div className="px-4 py-2.5 bg-emerald-900 text-white flex items-center justify-between text-xs font-mono">
                <span>Total {cartHb.length} Komoditas ({totalNettoKeranjang.toLocaleString('id-ID')} Kg)</span>
                <span className="font-bold text-sm text-amber-300">{formatRupiah(totalTagihan)}</span>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs p-5 space-y-4">
            <label className="block text-xs font-bold text-zinc-700 dark:text-slate-200 uppercase tracking-wider">
              3. Metode Pembayaran Hasil Panen
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setMetode('TUNAI')}
                className={`py-2 px-2 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer whitespace-nowrap ${
                  metode === 'TUNAI'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                    : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                }`}
              >
                Tunai (KAS01)
              </button>

              <button
                type="button"
                onClick={() => setMetode('TRANSFER')}
                className={`py-2 px-2 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer whitespace-nowrap ${
                  metode === 'TRANSFER'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                    : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                }`}
              >
                Transfer Bank
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsBelumPutusHarga(false);
                  setMetode('SPLIT');
                  const cur = Number(nominalTunaiSplit) || 0;
                  if (totalTagihan > 1 && (cur <= 0 || cur >= totalTagihan)) {
                    setNominalTunaiSplit(String(Math.floor(totalTagihan / 2)));
                  }
                }}
                className={`py-2 px-2 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer whitespace-nowrap ${
                  metode === 'SPLIT'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700/80 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
                }`}
              >
                Cash + Transfer
              </button>

              <button
                type="button"
                onClick={() => setMetode('TITIP')}
                className={`py-2 px-2 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer whitespace-nowrap ${
                  metode === 'TITIP'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                }`}
              >
                Titip / Hutang
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsBelumPutusHarga(false);
                  setMetode('SINKRON');
                }}
                className={`py-2 px-2 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer whitespace-nowrap ${
                  metode === 'SINKRON'
                    ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                    : 'bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 border-teal-300 dark:border-teal-700/80 hover:bg-teal-100 dark:hover:bg-teal-900/60'
                }`}
              >
                Sinkron (Rp 0)
              </button>
            </div>

            {metode === 'SINKRON' && (
              <div className="p-3 bg-teal-50 dark:bg-teal-950/40 rounded-lg border border-teal-200 dark:border-teal-800/70 text-xs text-teal-950 dark:text-teal-200 space-y-1">
                <div className="font-bold">Metode SINKRON — Tanpa Menggerakkan Uang Riil</div>
                <p className="text-[11px] text-teal-900 dark:text-teal-200">
                  Stok hasil bumi bertambah di gudang dan nota terhitung <strong>SAH / LUNAS</strong>, tanpa mengurangi saldo uang fisik Kasir (KAS01) maupun Bank PT.
                </p>
              </div>
            )}

            {metode === 'TUNAI' && (
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-600 dark:text-slate-300">Rekening Sumber Kas:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">KAS01 (Kas Utama Kasir)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600 dark:text-slate-300">Saldo Kas Saat Ini:</span>
                  <span className="font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-300">{formatRupiah(kas01?.saldoSaatIni || 0)}</span>
                </div>
                {!isRekeningBolehMinus(kas01) && (kas01?.saldoSaatIni || 0) < totalTagihan && (
                  <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                    ⚠ Saldo KAS01 tidak mencukupi untuk pembayaran tunai ini!
                  </div>
                )}
              </div>
            )}

            {metode === 'TRANSFER' && (
              <div className="p-3 bg-sky-50/70 dark:bg-sky-950/30 rounded-lg border border-sky-200 dark:border-sky-800/70 text-xs space-y-2">
                <RekeningColorPicker
                  label="Pilih Rekening Bank / Berangkas Pengeluaran"
                  value={rekeningSumber}
                  onChange={setRekeningSumber}
                  accounts={availableBanks}
                  compact
                />
              </div>
            )}

            {metode === 'SPLIT' && !isEffectiveBelumPutus && (
              <div className="p-3.5 bg-indigo-50/70 dark:bg-indigo-950/30 rounded-xl border border-indigo-200 dark:border-indigo-800/70 text-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-indigo-950 dark:text-indigo-200">
                    Pembayaran Gabungan: Sebagian Cash + Sebagian Transfer
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (totalTagihan > 1) {
                        setNominalTunaiSplit(String(Math.floor(totalTagihan / 2)));
                      }
                    }}
                    className="px-2 py-0.5 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer whitespace-nowrap"
                  >
                    Bagi 50% / 50%
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 space-y-1.5">
                    <label className="block text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide">
                      Porsi Cash / Tunai (KAS01)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalTagihan}
                      value={nominalTunaiSplit}
                      onChange={(e) => setNominalTunaiSplit(e.target.value)}
                      placeholder="Nominal Cash (Rp)"
                      className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-md font-mono tabular-nums font-bold text-xs text-zinc-900 dark:text-slate-100 focus:ring-1 focus:ring-emerald-600"
                    />
                    <div className="flex justify-between text-[10px] font-mono tabular-nums">
                      <span className="font-sans text-zinc-500 dark:text-slate-400">Saldo KAS01:</span>
                      <span
                        className={`font-bold ${
                          (kas01?.saldoSaatIni || 0) < splitTunaiVal
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {formatRupiah(kas01?.saldoSaatIni || 0)}
                      </span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/70 space-y-1.5">
                    <label className="block text-[10px] font-bold text-indigo-800 dark:text-indigo-300 uppercase tracking-wide">
                      Porsi Transfer Bank (Otomatis Sisa)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalTagihan}
                      value={splitTransferVal > 0 ? String(splitTransferVal) : ''}
                      onChange={(e) => {
                        const trf = Math.max(0, Math.min(totalTagihan, Math.round(Number(e.target.value) || 0)));
                        setNominalTunaiSplit(String(Math.max(0, totalTagihan - trf)));
                      }}
                      placeholder="Nominal Transfer (Rp)"
                      className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-md font-mono tabular-nums font-bold text-xs text-zinc-900 dark:text-slate-100 focus:ring-1 focus:ring-indigo-600"
                    />
                    <div className="flex justify-between text-[10px] font-mono tabular-nums">
                      <span className="font-sans text-zinc-500 dark:text-slate-400">
                        Saldo {selectedBankSumberObj?.kode || rekeningSumber}:
                      </span>
                      <span
                        className={`font-bold ${
                          (selectedBankSumberObj?.saldoSaatIni || 0) < splitTransferVal
                            ? isRekeningBolehMinus(selectedBankSumberObj)
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-rose-600 dark:text-rose-400'
                            : 'text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {formatRupiah(selectedBankSumberObj?.saldoSaatIni || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                <RekeningColorPicker
                  label="Pilih Rekening Bank / Berangkas Sumber Transfer"
                  value={rekeningSumber}
                  onChange={setRekeningSumber}
                  accounts={availableBanks}
                  compact
                />

                {!isSplitModeValid && totalTagihan > 0 && (
                  <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                    ⚠ Isi porsi Cash &gt; Rp 0 dan lebih kecil dari {formatRupiah(totalTagihan)} agar porsi Transfer juga terisi.
                  </div>
                )}
                {((!isRekeningBolehMinus(kas01) && (kas01?.saldoSaatIni || 0) < splitTunaiVal) ||
                  (!isRekeningBolehMinus(selectedBankSumberObj) &&
                    (selectedBankSumberObj?.saldoSaatIni || 0) < splitTransferVal)) && (
                  <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                    ⚠ Saldo salah satu rekening (KAS01 atau {selectedBankSumberObj?.kode || rekeningSumber}) tidak mencukupi!
                  </div>
                )}
                {isRekeningBolehMinus(selectedBankSumberObj) &&
                  (selectedBankSumberObj?.saldoSaatIni || 0) < splitTransferVal && (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                      ℹ Mode Audit ({selectedBankSumberObj?.kode}): Porsi transfer diizinkan minus sementara.
                    </div>
                  )}
              </div>
            )}

            {metode === 'TITIP' && (
              <div className="p-3.5 bg-purple-50 dark:bg-purple-950/40 rounded-xl border border-purple-200 dark:border-purple-800/70 text-xs text-purple-950 dark:text-purple-200 space-y-2.5">
                <div>
                  <div className="font-bold flex items-center justify-between">
                    <span>Konsep Titip / Belum Diambil:</span>
                    <span className="px-1.5 py-0.2 bg-purple-200 dark:bg-purple-900/60 text-purple-900 dark:text-purple-200 rounded text-[10px] font-mono">
                      TIT01 (Hutang Supplier)
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-900 dark:text-purple-200 mt-0.5">
                    Hasil bumi masuk ke persediaan gudang, namun dana belum dibayarkan kepada petani (pembayaran ditangguhkan).
                    Tersinkronisasi ke rekening virtual <strong>TIT01</strong> dan dicatat di Rekening Koran Mitra.
                  </p>
                </div>

                {/* Checkbox Tandai Sebagai Titip Nota Lalu */}
                <div className="pt-2 border-t border-purple-200/80 dark:border-purple-800/70">
                  <label className="flex items-center space-x-2 cursor-pointer font-semibold text-purple-950 dark:text-purple-200">
                    <input
                      type="checkbox"
                      checked={isNotaLalu}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsNotaLalu(checked);
                        if (checked && !noNotaLalu) {
                          setNoNotaLalu(`NL-TTP-${Date.now().toString().slice(-4)}`);
                        }
                      }}
                      className="rounded text-purple-600 dark:text-purple-400 focus:ring-purple-500 w-4 h-4 cursor-pointer"
                    />
                    <span>📑 Tandai Sebagai Titip Uang / Panen Nota Lalu (Catatan Masa Lalu)</span>
                  </label>

                  {isNotaLalu && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 bg-white/80 dark:bg-slate-900/80 rounded-lg border border-purple-300 dark:border-purple-700/80">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-700 dark:text-slate-200 mb-0.5">
                          No. Nota / Faktur Fisik Manual:
                        </label>
                        <input
                          type="text"
                          value={noNotaLalu}
                          onChange={(e) => setNoNotaLalu(e.target.value)}
                          placeholder="Misal: NL-PANEN-2023-01"
                          className="w-full px-2 py-1 text-xs border border-zinc-300 dark:border-slate-700 rounded font-mono font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-700 dark:text-slate-200 mb-0.5">
                          Tanggal Nota Lalu (Bisa Mundur):
                        </label>
                        <input
                          type="text"
                          value={tanggalNotaLalu}
                          onChange={(e) => setTanggalNotaLalu(e.target.value)}
                          placeholder="DD/MM/YYYY"
                          className="w-full px-2 py-1 text-xs border border-zinc-300 dark:border-slate-700 rounded font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Arus Kas Divisi Terkait (Bisa Gudang Wijaya Agro, Divisi Lain, atau Tanpa Divisi) */}
            <div className="pt-2 border-t border-zinc-200 dark:border-slate-700/80">
              <ArusKasDivisiSelectorCard
                direction="KELUAR"
                transactionKind="MODAL_PEMBELIAN"
                metode={metode}
                nominal={totalTagihan}
                divisi={divisi}
                divisiOptions={divisiOptions}
                onChangeDivisi={(d) => {
                  setVerifiedDoubleCheck(false);
                  setDivisi(d);
                }}
                rekeningList={rekeningList}
                theme="light"
                isBelumPutusHarga={isEffectiveBelumPutus}
                lockedDivisi={false}
                onDivisiCreated={onRefresh}
              />
            </div>

            {/* Insert Image Nota Timbangan / Slip Panen */}
            <div className="pt-2 border-t border-zinc-200 dark:border-slate-700/80">
              <ImageUploadZone
                label="Sisipkan / Upload Foto Nota Timbangan / Slip Panen Fisik"
                sublabel="Lampirkan foto tiket jembatan timbang, surat jalan, atau nota fisik petani (tersimpan permanen di database)"
                value={fotoNota}
                onChange={setFotoNota}
              />
            </div>

            {/* Total Recap Card */}
            <div className="p-4 bg-zinc-50 dark:bg-slate-800/60 rounded-xl border border-zinc-200 dark:border-slate-700/80 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-500 dark:text-slate-400">Divisi Terkait:</span>
                <span className="font-bold text-emerald-800 dark:text-emerald-300">
                  {isTanpaDivisi(divisi) ? 'Tanpa Arus Kas Divisi' : divisi}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500 dark:text-slate-400">Komoditas:</span>
                <span className="font-semibold text-zinc-900 dark:text-slate-100 text-right">
                  {isUsingCart
                    ? `${cartHb.length} Komoditas (${cartHb.map((c) => c.komoditasNama).join(', ')})`
                    : selectedKomoditas?.nama}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500 dark:text-slate-400">Total Berat Bersih:</span>
                <span className="font-bold font-mono tabular-nums text-zinc-900 dark:text-slate-100">
                  {totalNettoKeranjang.toLocaleString('id-ID')} Kg
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-zinc-900 dark:text-slate-100 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <span>Total Biaya Pembelian:</span>
                <span className="text-amber-900 dark:text-amber-200 font-mono tabular-nums">{formatRupiah(totalTagihan)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={
                (!isEffectiveBelumPutus && metode === 'SPLIT' && !isSplitModeValid) ||
                (isUsingCart
                  ? false
                  : beratBersih <= 0 || (!isBelumPutusHarga && totalTagihan <= 0))
              }
              onClick={() => {
                setVerifiedDoubleCheck(false);
                setShowConfirmModal(true);
              }}
              className="w-full py-2.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all flex items-center justify-center space-x-2 cursor-pointer"
            >
              {isUsingCart ? (
                <>
                  <ShoppingCart className="w-4 h-4" />
                  <span>
                    Simpan &amp; Bayar Keranjang ({cartHb.length} Komoditas · {formatRupiah(totalTagihan)})
                  </span>
                </>
              ) : isBelumPutusHarga ? (
                <>
                  <Coffee className="w-4 h-4" />
                  <span>Simpan Titip Timbang ({beratBersih.toLocaleString('id-ID')} Kg - Belum Putus Harga)</span>
                </>
              ) : (
                <>
                  <Scale className="w-4 h-4" />
                  <span>Simpan &amp; Proses Timbangan ({formatRupiah(totalTagihan)})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Section: Daftar Lot Belum Putus Harga (Kopi Titip / Panen Mengambang) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200/80 dark:border-amber-800/70 shadow-2xs overflow-hidden">
        <div className="p-4 bg-gradient-to-r from-amber-50 dark:from-amber-950/50 to-orange-50 dark:to-orange-950/50 border-b border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Coffee className="w-5 h-5 text-amber-700 dark:text-amber-300" />
            <div>
              <h2 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                Daftar Titip Panen Belum Putus Harga (Kopi Titip / Harga Mengambang)
              </h2>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Stok fisik sudah ada di gudang. Lakukan kesepakatan harga dengan petani melalui tombol &quot;Putus Harga&quot;.
              </p>
            </div>
          </div>
          <span className="text-xs px-2.5 py-1 bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 font-bold rounded-full self-start sm:self-auto border border-amber-300 dark:border-amber-700/80">
            {pendingBelumPutus.length} Lot Menunggu Putus Harga
          </span>
        </div>

        {pendingBelumPutus.length === 0 ? (
          <div className="p-8 text-center text-zinc-400 text-xs">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2 opacity-80" />
            <span>Semua lot hasil bumi telah putus harga / belum ada titip timbang yang tertunda.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">No. Transaksi</th>
                  <th className="py-2.5 px-3">Tanggal</th>
                  <th className="py-2.5 px-3">Petani / Supplier</th>
                  <th className="py-2.5 px-3">Komoditas</th>
                  <th className="py-2.5 px-3 text-right">Berat Bersih (Kg)</th>
                  <th className="py-2.5 px-3">Status Harga</th>
                  <th className="py-2.5 px-3 text-center">Aksi Finalisasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80">
                {pendingBelumPutus.map((tx) => (
                  <tr key={tx.noPembelian} className="hover:bg-amber-50/40 dark:hover:bg-amber-950/60">
                    <td className="py-2.5 px-3 font-mono font-bold text-amber-900 dark:text-amber-200">{tx.noPembelian}</td>
                    <td className="py-2.5 px-3 text-zinc-600 dark:text-slate-300">{tx.tanggal} {tx.jam}</td>
                    <td className="py-2.5 px-3 font-medium text-zinc-900 dark:text-slate-100">{tx.namaMitra}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-zinc-800 dark:text-slate-100">{tx.komoditasNama}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-900 dark:text-slate-100">
                      {tx.beratBersih.toLocaleString('id-ID')} Kg
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/80">
                          BELUM PUTUS HARGA
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            tx.isTitipNonFisik
                              ? 'bg-orange-100 dark:bg-orange-900/40 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-700/80'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                          }`}
                        >
                          {tx.isTitipNonFisik ? 'Titip Lama · Non-Fisik' : 'Fisik Gudang'}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setVerifiedPutusHarga(false);
                            setPutusHargaError('');
                            setPutusHargaModal({
                              open: true,
                              tx,
                              hargaDeal: tx.hargaPerKg > 0 ? tx.hargaPerKg.toString() : '42000',
                              metode: 'TUNAI',
                              nominalTunaiSplit: '',
                              rekening: availableBanks[0]?.kode || 'BNI01',
                              divisi: tx.divisi || 'Gudang Wijaya Agro',
                              tanggalPutus: dmyToIsoInput(tx.tanggal || getWIBTodayString()),
                            });
                          }}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs shadow-2xs transition-colors flex items-center space-x-1 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Putus Harga</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditTxId(tx.noPembelian)}
                          className="px-2.5 py-1 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-700 dark:text-slate-200 hover:text-white border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1 cursor-pointer"
                          title="Edit tonase bruto, rafaksi, atau detail timbangan"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetTx(tx)}
                          className="px-2.5 py-1 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1 cursor-pointer"
                          title="Hapus transaksi hasil bumi ini & kembalikan stok gudang"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Section: Riwayat Transaksi Timbangan Pembelian Hasil Bumi Terbaru */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs overflow-hidden">
        <div className="p-4 bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <History className="w-4 h-4 text-zinc-700 dark:text-slate-200" />
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-slate-100">
                Riwayat Transaksi Pembelian Hasil Bumi Terbaru
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-slate-400">
                Klik tombol Edit Detail apabila terjadi kesalahan input tonase bruto, rafaksi, maupun harga per Kg.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-zinc-600 dark:text-slate-300">
            {allTransactions.length} Transaksi
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold text-[11px]">
              <tr>
                <th className="py-2.5 px-3">No. Nota</th>
                <th className="py-2.5 px-3">Waktu</th>
                <th className="py-2.5 px-3">Petani / Mitra</th>
                <th className="py-2.5 px-3">Komoditas</th>
                <th className="py-2.5 px-3 text-right">Bruto / Rafaksi</th>
                <th className="py-2.5 px-3 text-right">Netto (Kg)</th>
                <th className="py-2.5 px-3 text-right">Harga / Kg</th>
                <th className="py-2.5 px-3 text-right">Total Nominal</th>
                <th className="py-2.5 px-3 text-center">Metode</th>
                <th className="py-2.5 px-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80">
              {loadingTx ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-zinc-400">
                    Memuat riwayat timbangan...
                  </td>
                </tr>
              ) : allTransactions.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-zinc-400">
                    Belum ada transaksi timbangan hasil bumi yang tercatat.
                  </td>
                </tr>
              ) : (
                (() => {
                  const getPrefix = (t: TransaksiPembelianHasilBumi): string | null => {
                    if (t.isNotaSilang || t.komoditasKode === 'NOTA_SILANG' || t.komoditasKode === 'PINJAMAN_DANA') return null;
                    if (t.batchId && t.batchId.trim()) return t.batchId.trim();
                    const m = String(t.noPembelian || '').match(/^(BHB[A-Z0-9]+)-\d+$/i);
                    return m ? m[1] : null;
                  };
                  const batchMap = new Map<string, TransaksiPembelianHasilBumi[]>();
                  for (const t of allTransactions) {
                    const p = getPrefix(t);
                    if (p) {
                      const gk = `${p}|${t.idMitra || t.namaMitra}|${t.metodePembayaran}|${t.tanggal}`;
                      const arr = batchMap.get(gk) || [];
                      arr.push(t);
                      batchMap.set(gk, arr);
                    }
                  }
                  const seen = new Set<string>();
                  const groupedRows: Array<
                    | { kind: 'SINGLE'; tx: TransaksiPembelianHasilBumi }
                    | { kind: 'BATCH'; prefix: string; items: TransaksiPembelianHasilBumi[] }
                  > = [];
                  for (const t of allTransactions) {
                    const p = getPrefix(t);
                    if (p) {
                      const gk = `${p}|${t.idMitra || t.namaMitra}|${t.metodePembayaran}|${t.tanggal}`;
                      const grp = batchMap.get(gk);
                      if (grp && grp.length >= 2) {
                        if (!seen.has(gk)) {
                          seen.add(gk);
                          const sorted = [...grp].sort((a, b) =>
                            String(a.noPembelian || '').localeCompare(String(b.noPembelian || ''), undefined, { numeric: true })
                          );
                          groupedRows.push({ kind: 'BATCH', prefix: p, items: sorted });
                        }
                        continue;
                      }
                    }
                    groupedRows.push({ kind: 'SINGLE', tx: t });
                  }

                  return groupedRows.slice(0, 30).map((entry) => {
                    if (entry.kind === 'BATCH') {
                      const first = entry.items[0];
                      const totalKotor = Number(entry.items.reduce((s, i) => s + (Number(i.beratKotor) || 0), 0).toFixed(2));
                      const totalBersih = Number(entry.items.reduce((s, i) => s + (Number(i.beratBersih) || 0), 0).toFixed(2));
                      const totalNom = entry.items.reduce((s, i) => s + (Number(i.totalNominal) || 0), 0);
                      return (
                        <tr key={entry.prefix} className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/80 align-top">
                          <td className="py-2.5 px-3 font-mono font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap">
                            <div>{entry.prefix}</div>
                            <div className="font-sans text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 inline-block px-1.5 py-0.2 rounded mt-0.5">
                              {entry.items.length} Komoditas
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-zinc-600 dark:text-slate-300 font-mono whitespace-nowrap">
                            {first.tanggal} <span className="text-[10px] text-zinc-400">{first.jam}</span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-zinc-900 dark:text-slate-100">{first.namaMitra}</td>
                          <td className="py-2.5 px-3 min-w-[270px]">
                            <div className="rounded-lg border border-zinc-200 dark:border-slate-700/80 bg-zinc-50/75 dark:bg-slate-800/60 overflow-hidden">
                              <table className="w-full text-[11px] border-collapse">
                                <thead>
                                  <tr className="bg-zinc-100 dark:bg-slate-800 text-[9.5px] text-zinc-500 dark:text-slate-400 uppercase border-b border-zinc-200 dark:border-slate-700/80">
                                    <th className="py-1 px-2 text-left">Komoditas</th>
                                    <th className="py-1 px-1.5 text-right">Netto</th>
                                    <th className="py-1 px-1.5 text-right">Harga</th>
                                    <th className="py-1 px-2 text-right">Subtotal</th>
                                    <th className="py-1 px-1 text-center w-11">Item</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-200/60 dark:divide-slate-700/80 bg-white dark:bg-slate-900">
                                  {entry.items.map((sub) => (
                                    <tr key={sub.noPembelian} className="hover:bg-amber-50/35 dark:hover:bg-amber-950/60">
                                      <td className="py-1 px-2 font-semibold text-zinc-800 dark:text-slate-100">{sub.komoditasNama}</td>
                                      <td className="py-1 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                        {sub.beratBersih.toLocaleString('id-ID')} Kg
                                      </td>
                                      <td className="py-1 px-1.5 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                                        {sub.hargaPerKg > 0 ? formatRupiah(sub.hargaPerKg) : '-'}
                                      </td>
                                      <td className="py-1 px-2 text-right font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100 whitespace-nowrap">
                                        {formatRupiah(sub.totalNominal)}
                                      </td>
                                      <td className="py-1 px-1 text-center whitespace-nowrap">
                                        <div className="inline-flex items-center gap-0.5">
                                          <button
                                            type="button"
                                            onClick={() => setEditTxId(sub.noPembelian)}
                                            className="p-0.5 rounded text-zinc-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-slate-100 hover:bg-zinc-200 dark:hover:bg-slate-700 cursor-pointer"
                                            title={`Edit ${sub.komoditasNama} (${sub.noPembelian})`}
                                          >
                                            <Pencil className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setDeleteTargetTx(sub)}
                                            className="p-0.5 rounded text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer"
                                            title={`Hapus item ${sub.komoditasNama} (${sub.noPembelian})`}
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot>
                                  <tr className="bg-zinc-100 dark:bg-slate-800 border-t border-zinc-200 dark:border-slate-700/80 font-bold text-[10.5px] text-zinc-900 dark:text-slate-100">
                                    <td className="py-1 px-2">Total ({entry.items.length} Komoditas)</td>
                                    <td className="py-1 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                      {totalBersih.toLocaleString('id-ID')} Kg
                                    </td>
                                    <td className="py-1 px-1.5 text-right text-[9.5px] text-zinc-500 dark:text-slate-400 uppercase">Akhir</td>
                                    <td className="py-1 px-2 text-right font-mono tabular-nums font-extrabold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                      {formatRupiah(totalNom)}
                                    </td>
                                    <td />
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                            {totalKotor > 0 ? `${totalKotor.toLocaleString('id-ID')} Kg` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100 whitespace-nowrap">
                            {totalBersih > 0 ? `${totalBersih.toLocaleString('id-ID')} Kg` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500 dark:text-slate-400 italic whitespace-nowrap">
                            Terlampir
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-extrabold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                            {formatRupiah(totalNom)}
                          </td>
                          <td className="py-2.5 px-3 text-center text-[11px] font-semibold text-zinc-700 dark:text-slate-200">
                            <div>
                              {first.metodePembayaran === 'SPLIT' ? 'CASH+TF' : first.metodePembayaran} ({first.rekeningSumber})
                            </div>
                            {first.metodePembayaran === 'SPLIT' && (
                              <div className="text-[10px] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 mt-0.5">
                                Cash {formatRupiah(entry.items.reduce((s, i) => s + (Number(i.nominalTunai) || 0), 0))} · TF{' '}
                                {formatRupiah(entry.items.reduce((s, i) => s + (Number(i.nominalTransfer) || 0), 0))}
                              </div>
                            )}
                            {first.divisi && (
                              <div className="text-[10px] text-sky-800 dark:text-sky-300 font-medium mt-0.5">{first.divisi}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditTxId(first.noPembelian)}
                                className="inline-flex items-center space-x-1 px-2.5 py-1 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-800 dark:text-slate-100 hover:text-white border border-zinc-300 dark:border-slate-700 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                                title="Edit item pertama batch (atau klik ikon pensil di tiap baris komoditas)"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTargetTx({
                                    ...first,
                                    noPembelian: entry.prefix,
                                    komoditasNama: `${entry.items.length} Komoditas (${entry.items.map((i) => i.komoditasNama).join(', ')})`,
                                    beratBersih: totalBersih,
                                    totalNominal: totalNom,
                                    batchDeleteIds: entry.items.map((i) => i.noPembelian),
                                    batchItemCount: entry.items.length,
                                  })
                                }
                                className="inline-flex items-center space-x-1 px-2.5 py-1 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800/70 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                                title={`Hapus seluruh ${entry.items.length} komoditas dalam batch ini`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    const tx = entry.tx;
                    return (
                      <tr key={tx.noPembelian} className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/80">
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-900 dark:text-amber-200">{tx.noPembelian}</td>
                        <td className="py-2.5 px-3 text-zinc-600 dark:text-slate-300 font-mono whitespace-nowrap">
                          {tx.tanggal} <span className="text-[10px] text-zinc-400">{tx.jam}</span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-zinc-900 dark:text-slate-100">{tx.namaMitra}</td>
                        <td className="py-2.5 px-3 font-medium text-zinc-800 dark:text-slate-100">{tx.komoditasNama}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                          {tx.beratKotor > 0
                            ? `${tx.beratKotor.toLocaleString('id-ID')} Kg (${tx.potonganRafaksi}%)`
                            : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100">
                          {tx.beratBersih > 0 ? `${tx.beratBersih.toLocaleString('id-ID')} Kg` : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-slate-200">
                          {tx.hargaPerKg > 0 ? formatRupiah(tx.hargaPerKg) : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-800 dark:text-emerald-300">
                          {formatRupiah(tx.totalNominal)}
                        </td>
                        <td className="py-2.5 px-3 text-center text-[11px] font-semibold text-zinc-700 dark:text-slate-200">
                          <div>
                            {tx.metodePembayaran === 'SPLIT' ? 'CASH+TF' : tx.metodePembayaran} ({tx.rekeningSumber})
                          </div>
                          {tx.metodePembayaran === 'SPLIT' && (
                            <div className="text-[10px] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 mt-0.5">
                              Cash {formatRupiah(Number(tx.nominalTunai) || 0)} · TF {formatRupiah(Number(tx.nominalTransfer) || 0)}
                            </div>
                          )}
                          {tx.divisi && (
                            <div className="text-[10px] text-sky-800 dark:text-sky-300 font-medium mt-0.5">{tx.divisi}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditTxId(tx.noPembelian)}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-800 dark:text-slate-100 hover:text-white border border-zinc-300 dark:border-slate-700 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTargetTx(tx)}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800/70 rounded-md text-[11px] font-semibold transition-colors cursor-pointer"
                              title="Hapus transaksi pembelian hasil bumi ini & kembalikan stok/saldo"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })()
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal with Double-Check Verifikasi */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-amber-800 text-white font-bold text-sm flex justify-between items-center shrink-0">
              <span>
                {isBelumPutusHarga
                  ? 'Verifikasi & Konfirmasi Titip Timbang (Belum Putus)'
                  : 'Verifikasi & Konfirmasi Pembelian Hasil Bumi'}
              </span>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="text-amber-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200 overflow-y-auto">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Petani / Supplier:</span>
                  <span className="font-bold text-zinc-900 dark:text-slate-100">
                    {tipePetani === 'UMUM'
                      ? `${namaPetaniManual.trim() || 'Petani Umum'} (UMUM)`
                      : `${selectedMitra?.nama || 'Petani'} (TERDAFTAR)`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Komoditas:</span>
                  <span className="font-semibold text-zinc-900 dark:text-slate-100 text-right">
                    {isUsingCart
                      ? `${cartHb.length} Komoditas (${cartHb.map((c) => c.komoditasNama).join(', ')})`
                      : selectedKomoditas?.nama}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Berat Bersih:</span>
                  <span className="font-bold font-mono tabular-nums">
                    {totalNettoKeranjang.toLocaleString('id-ID')} Kg
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Status Harga:</span>
                  <span className="font-bold text-amber-800 dark:text-amber-300">
                    {isUsingCart
                      ? `${cartHb.length} Item Keranjang`
                      : isBelumPutusHarga
                      ? 'BELUM PUTUS HARGA (MENGAMBANG)'
                      : formatRupiah(hargaPerKg) + ' / Kg'}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                  <span className="text-zinc-500 dark:text-slate-400 font-bold">Total Nilai Tagihan:</span>
                  <span className="font-bold text-sm font-mono tabular-nums text-zinc-900 dark:text-slate-100">
                    {isEffectiveBelumPutus && totalTagihan === 0
                      ? 'Rp 0 (Mengambang)'
                      : formatRupiah(totalTagihan)}
                  </span>
                </div>
              </div>

              {/* Panel Double-Check Verifikasi Uang Riil & Divisi Terkait */}
              <DoubleCheckVerifikasiPanel
                direction="KELUAR"
                transactionKind="MODAL_PEMBELIAN"
                metode={isEffectiveBelumPutus ? 'TITIP' : metode}
                nominal={totalTagihan}
                splitNominalTunai={!isEffectiveBelumPutus && metode === 'SPLIT' ? splitTunaiVal : undefined}
                splitNominalTransfer={!isEffectiveBelumPutus && metode === 'SPLIT' ? splitTransferVal : undefined}
                rekeningList={rekeningList}
                selectedTransferKode={rekeningSumber}
                onChangeTransferKode={setRekeningSumber}
                divisi={divisi}
                divisiOptions={divisiOptions}
                onChangeDivisi={setDivisi}
                verified={verifiedDoubleCheck}
                onToggleVerified={setVerifiedDoubleCheck}
                theme="light"
                isBelumPutusHarga={isEffectiveBelumPutus}
                lockedDivisi={false}
              />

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
                  disabled={submitting || !verifiedDoubleCheck}
                  onClick={handleProcessSubmit}
                  className="px-4 py-1.5 bg-amber-700 text-white font-bold rounded-md hover:bg-amber-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {submitting ? 'Memproses...' : 'Konfirmasi & Simpan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Quick Add Mitra / Petani Baru (Scrollable Up/Down & Left/Right) */}
      {showQuickAddMitra && (
        <div className="fixed inset-0 z-50 bg-black/60 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto overflow-x-auto flex items-start sm:items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col border border-zinc-200 dark:border-slate-700/80">
            <div className="p-4 bg-emerald-800 text-white font-bold text-sm flex justify-between items-center rounded-t-xl shrink-0">
              <div className="flex items-center space-x-2">
                <UserPlus className="w-4 h-4 text-emerald-300" />
                <span>Tambah Petani / Mitra Baru (Real Data)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickAddMitra(false)}
                className="text-emerald-200 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleQuickAddMitraSubmit}
              className="p-5 space-y-3.5 text-xs flex-1 overflow-y-auto overflow-x-auto overscroll-contain"
            >
              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                  Nama Petani / Mitra <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Misal: Bapak Wayan Koster / H. Subandi"
                  value={newMitraNama}
                  onChange={(e) => setNewMitraNama(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-emerald-600"
                />

                {/* Advanced Fuzzy Name Suggestion & Anti-Duplicate Warning */}
                <FuzzyNameWarningCard
                  inputName={newMitraNama}
                  matches={quickAddSimilarMitras}
                  contextLabel="Petani / Mitra"
                  theme="light"
                  isDismissed={
                    dismissedQuickAddWarning.length > 0 &&
                    dismissedQuickAddWarning.toLowerCase() === newMitraNama.trim().toLowerCase()
                  }
                  onDismissDifferentPerson={() => setDismissedQuickAddWarning(newMitraNama.trim())}
                  onSelectRegistered={(m) => {
                    setSelectedMitraId(m.id);
                    setTipePetani('TERDAFTAR');
                    setShowQuickAddMitra(false);
                  }}
                  onApplyCorrectedName={(corrected) => {
                    setNewMitraNama(corrected);
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Role Mitra</label>
                  <select
                    value={newMitraRole}
                    onChange={(e) => setNewMitraRole(e.target.value as RoleMitra)}
                    className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                  >
                    {DAFTAR_ROLE_MITRA.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Nomor Telepon / WA</label>
                  <input
                    type="text"
                    placeholder="0812xxxx"
                    value={newMitraTelepon}
                    onChange={(e) => setNewMitraTelepon(e.target.value)}
                    className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Alamat / Desa</label>
                <input
                  type="text"
                  placeholder="Misal: Desa Belitang III / Kebun Kopi Sumber Jaya"
                  value={newMitraAlamat}
                  onChange={(e) => setNewMitraAlamat(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs"
                />
              </div>

              {quickAddMitraError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-xs">
                  {quickAddMitraError}
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setShowQuickAddMitra(false)}
                  className="px-3 py-1.5 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-md font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingMitra || !newMitraNama.trim()}
                  className="px-4 py-1.5 bg-emerald-700 text-white font-bold rounded-md hover:bg-emerald-800 disabled:opacity-50"
                >
                  {isSavingMitra ? 'Menyimpan...' : 'Simpan & Pilih Petani'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Putus Harga + Double-Check Verifikasi */}
      {putusHargaModal.open && putusHargaModal.tx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-gradient-to-r from-amber-700 to-amber-900 text-white font-bold text-sm flex justify-between items-center shrink-0">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>Putus Harga Lot #{putusHargaModal.tx.noPembelian}</span>
              </div>
              <button
                type="button"
                onClick={() => setPutusHargaModal({ ...putusHargaModal, open: false })}
                className="text-amber-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-zinc-700 dark:text-slate-200 overflow-y-auto">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-lg border border-amber-200 dark:border-amber-800/70 space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-600 dark:text-slate-300">Petani:</span>
                  <span className="font-bold text-zinc-900 dark:text-slate-100">{putusHargaModal.tx.namaMitra}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600 dark:text-slate-300">Komoditas:</span>
                  <span className="font-semibold text-zinc-900 dark:text-slate-100">{putusHargaModal.tx.komoditasNama}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600 dark:text-slate-300">Berat Bersih Lot:</span>
                  <span className="font-bold font-mono tabular-nums text-zinc-900 dark:text-slate-100">
                    {putusHargaModal.tx.beratBersih.toLocaleString('id-ID')} Kg
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                  Harga Deal per Kg yang Disepakati (Rp) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={putusHargaModal.hargaDeal}
                  onChange={(e) => {
                    setVerifiedPutusHarga(false);
                    setPutusHargaModal({ ...putusHargaModal, hargaDeal: e.target.value });
                  }}
                  placeholder="Misal: 43500"
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums font-bold focus:ring-1 focus:ring-emerald-600"
                />
                <div className="mt-1 text-right font-bold font-mono tabular-nums text-amber-900 dark:text-amber-200">
                  Total Nilai: {formatRupiah(Math.round((Number(putusHargaModal.hargaDeal) || 0) * putusHargaModal.tx.beratBersih))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Tanggal Putus Harga (Fleksibel)</label>
                <input
                  type="date"
                  value={putusHargaModal.tanggalPutus}
                  onChange={(e) =>
                    setPutusHargaModal({ ...putusHargaModal, tanggalPutus: e.target.value })
                  }
                  className="w-full px-3 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Metode Pembayaran Putus Harga</label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVerifiedPutusHarga(false);
                      setPutusHargaModal({ ...putusHargaModal, metode: 'TUNAI' });
                    }}
                    className={`py-1.5 px-2 text-center rounded-lg font-semibold text-xs border cursor-pointer whitespace-nowrap ${
                      putusHargaModal.metode === 'TUNAI'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-300 dark:border-slate-700'
                    }`}
                  >
                    Tunai KAS01
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVerifiedPutusHarga(false);
                      setPutusHargaModal({ ...putusHargaModal, metode: 'TRANSFER' });
                    }}
                    className={`py-1.5 px-2 text-center rounded-lg font-semibold text-xs border cursor-pointer whitespace-nowrap ${
                      putusHargaModal.metode === 'TRANSFER'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-300 dark:border-slate-700'
                    }`}
                  >
                    Transfer Bank
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVerifiedPutusHarga(false);
                      const cur = Number(putusHargaModal.nominalTunaiSplit) || 0;
                      const nextCash =
                        putusTotalVal > 1 && (cur <= 0 || cur >= putusTotalVal)
                          ? String(Math.floor(putusTotalVal / 2))
                          : putusHargaModal.nominalTunaiSplit;
                      setPutusHargaModal({
                        ...putusHargaModal,
                        metode: 'SPLIT',
                        nominalTunaiSplit: nextCash,
                      });
                    }}
                    className={`py-1.5 px-2 text-center rounded-lg font-semibold text-xs border cursor-pointer whitespace-nowrap ${
                      putusHargaModal.metode === 'SPLIT'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700/80'
                    }`}
                  >
                    Cash + TF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVerifiedPutusHarga(false);
                      setPutusHargaModal({ ...putusHargaModal, metode: 'TITIP' });
                    }}
                    className={`py-1.5 px-2 text-center rounded-lg font-semibold text-xs border cursor-pointer whitespace-nowrap ${
                      putusHargaModal.metode === 'TITIP'
                        ? 'bg-purple-600 text-white border-purple-600'
                        : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-300 dark:border-slate-700'
                    }`}
                  >
                    Titip TIT01
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVerifiedPutusHarga(false);
                      setPutusHargaModal({ ...putusHargaModal, metode: 'SINKRON' });
                    }}
                    className={`py-1.5 px-2 text-center rounded-lg font-semibold text-xs border cursor-pointer whitespace-nowrap ${
                      putusHargaModal.metode === 'SINKRON'
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 border-teal-300 dark:border-teal-700/80'
                    }`}
                  >
                    Sinkron (0)
                  </button>
                </div>

                {putusHargaModal.metode === 'SPLIT' && (
                  <div className="mt-2.5 p-3 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-indigo-950 dark:text-indigo-200">
                        Pembagian Cash (KAS01) + Transfer
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (putusTotalVal > 1) {
                            setVerifiedPutusHarga(false);
                            setPutusHargaModal({
                              ...putusHargaModal,
                              nominalTunaiSplit: String(Math.floor(putusTotalVal / 2)),
                            });
                          }
                        }}
                        className="px-2 py-0.5 rounded border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold cursor-pointer"
                      >
                        50% / 50%
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-emerald-800 dark:text-emerald-300 mb-0.5">
                          Porsi Cash (KAS01)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={putusTotalVal}
                          value={putusHargaModal.nominalTunaiSplit}
                          onChange={(e) => {
                            setVerifiedPutusHarga(false);
                            setPutusHargaModal({
                              ...putusHargaModal,
                              nominalTunaiSplit: e.target.value,
                            });
                          }}
                          className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md font-mono tabular-nums font-bold text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-indigo-800 dark:text-indigo-300 mb-0.5">
                          Porsi Transfer Bank
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={putusTotalVal}
                          value={putusSplitTransferVal > 0 ? String(putusSplitTransferVal) : ''}
                          onChange={(e) => {
                            const trf = Math.max(
                              0,
                              Math.min(putusTotalVal, Math.round(Number(e.target.value) || 0))
                            );
                            setVerifiedPutusHarga(false);
                            setPutusHargaModal({
                              ...putusHargaModal,
                              nominalTunaiSplit: String(Math.max(0, putusTotalVal - trf)),
                            });
                          }}
                          className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md font-mono tabular-nums font-bold text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Panel Double-Check Verifikasi Uang Riil & Divisi Terkait */}
              <DoubleCheckVerifikasiPanel
                direction="KELUAR"
                transactionKind="MODAL_PEMBELIAN"
                metode={putusHargaModal.metode}
                nominal={putusTotalVal}
                splitNominalTunai={putusHargaModal.metode === 'SPLIT' ? putusSplitTunaiVal : undefined}
                splitNominalTransfer={putusHargaModal.metode === 'SPLIT' ? putusSplitTransferVal : undefined}
                rekeningList={rekeningList}
                selectedTransferKode={putusHargaModal.rekening}
                onChangeTransferKode={(kode) =>
                  setPutusHargaModal({ ...putusHargaModal, rekening: kode })
                }
                divisi={putusHargaModal.divisi}
                divisiOptions={divisiOptions}
                onChangeDivisi={(d) => setPutusHargaModal({ ...putusHargaModal, divisi: d })}
                verified={verifiedPutusHarga}
                onToggleVerified={setVerifiedPutusHarga}
                theme="light"
              />

              {putusHargaError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-xs font-medium">
                  {putusHargaError}
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setPutusHargaModal({ ...putusHargaModal, open: false })}
                  className="px-3 py-1.5 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-md font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={
                    isSavingPutusHarga ||
                    (Number(putusHargaModal.hargaDeal) || 0) <= 0 ||
                    !isPutusSplitValid ||
                    !verifiedPutusHarga
                  }
                  onClick={handlePutusHargaSubmit}
                  className="px-4 py-1.5 bg-emerald-700 text-white font-bold rounded-md hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSavingPutusHarga ? 'Menyimpan...' : 'Konfirmasi & Putus Harga'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Input Stok Awal & Rata-rata Pembelian Lalu (Rekap Manual Gudang) */}
      {showSaldoAwalModal && (
        <ModalInputStokAwalHasilBumi
          isOpen={showSaldoAwalModal}
          onClose={() => setShowSaldoAwalModal(false)}
          stokList={stokHasilBumiList}
          pembelianList={allTransactions}
          onSuccess={() => {
            onRefresh();
            loadTransactions();
          }}
          initialSelectedKode={selectedSaldoAwalKode}
        />
      )}

      {/* Modal Tambah Barang / Komoditas Hasil Bumi Baru */}
      <ModalTambahHasilBumi
        isOpen={showTambahBarangModal}
        onClose={() => setShowTambahBarangModal(false)}
        existingCount={mergedHasilBumiList.length}
        onCreated={(created) => {
          setLocalAddedKomoditas((prev) => [...prev, created]);
          setSelectedKomoditasKode(created.kode);
          const isTitip = Boolean(created.isBelumPutusHarga) || created.nama.toUpperCase().includes('TITIP');
          setIsBelumPutusHarga(isTitip);
          if (isTitip) {
            setMetode('TITIP');
            setHargaPerKgInput('0');
          } else {
            setHargaPerKgInput(String(created.hargaBeliStandar || 0));
          }
          onRefresh();
        }}
      />

      {/* Modal Universal Edit Detail Pembelian Hasil Bumi */}
      <ModalEditTransaksiUniversal
        isOpen={Boolean(editTxId)}
        transactionId={editTxId}
        jenisHint="PEMBELIAN_HASIL_BUMI"
        onClose={() => setEditTxId(null)}
        onSuccess={() => {
          onRefresh();
          loadTransactions();
        }}
      />

      {/* Modal Konfirmasi Hapus Transaksi Pembelian Hasil Bumi */}
      {deleteTargetTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full overflow-hidden border border-zinc-200 dark:border-slate-700/80 shadow-2xl text-xs">
            <div className="p-4 bg-rose-700 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Trash2 className="w-4 h-4" />
                <span>Hapus Transaksi {deleteTargetTx.noPembelian}?</span>
              </div>
              <button
                type="button"
                disabled={deletingTx}
                onClick={() => setDeleteTargetTx(null)}
                className="text-rose-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-zinc-700 dark:text-slate-200">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Petani / Mitra:</span>
                  <strong className="text-zinc-900 dark:text-slate-100">{deleteTargetTx.namaMitra}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Komoditas &amp; Netto:</span>
                  <strong className="font-mono text-zinc-900 dark:text-slate-100">
                    {deleteTargetTx.komoditasNama} ({deleteTargetTx.beratBersih.toLocaleString('id-ID')} Kg)
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Total Nominal:</span>
                  <strong className="font-mono text-rose-800 dark:text-rose-300">{formatRupiah(deleteTargetTx.totalNominal)}</strong>
                </div>
              </div>
              <p className="leading-relaxed text-zinc-600 dark:text-slate-300">
                Menghapus transaksi ini akan otomatis <strong>mengurangi kembali stok fisik gudang</strong> serta{' '}
                <strong>mengembalikan saldo Kas/Bank atau saldo Titip Mitra</strong> seperti semula.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => setDeleteTargetTx(null)}
                  className="px-3.5 py-1.5 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={handleConfirmDeleteTx}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  {deletingTx ? 'Menghapus...' : 'Ya, Hapus Transaksi'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Set Saldo Awal Kasir = Rp 0 */}
      {showResetKasirModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full overflow-hidden border border-zinc-200 dark:border-slate-700/80 shadow-2xl text-xs">
            <div className="p-4 bg-zinc-900 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <RotateCcw className="w-4 h-4 text-emerald-400" />
                <span>Set Saldo Awal Kasir (KAS01) = Rp 0</span>
              </div>
              <button
                type="button"
                disabled={resettingKasir}
                onClick={() => setShowResetKasirModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-zinc-700 dark:text-slate-200">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1 font-mono">
                <div className="flex justify-between">
                  <span className="font-sans text-zinc-500 dark:text-slate-400">Saldo Awal KAS01 Saat Ini:</span>
                  <strong className="text-zinc-900 dark:text-slate-100">{formatRupiah(kas01?.saldoAwal || 0)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-zinc-500 dark:text-slate-400">Saldo Aktual KAS01 Saat Ini:</span>
                  <strong className="text-emerald-800 dark:text-emerald-300">{formatRupiah(kas01?.saldoSaatIni || 0)}</strong>
                </div>
              </div>
              <p className="leading-relaxed text-zinc-600 dark:text-slate-300">
                Saldo awal laci kasir (<strong>KAS01</strong>) akan diatur ke <strong>Rp 0</strong> dan saldo berjalan kasir otomatis dihitung ulang murni dari seluruh mutasi uang masuk &amp; keluar riil tanpa selisih.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  disabled={resettingKasir}
                  onClick={() => setShowResetKasirModal(false)}
                  className="px-3.5 py-1.5 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={resettingKasir}
                  onClick={handleConfirmResetKasir}
                  className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  {resettingKasir ? 'Menyinkronkan...' : 'Ya, Set Saldo Awal = Rp 0'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
