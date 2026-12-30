import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CalendarDays,
  CheckCircle2,
  Edit3,
  ExternalLink,
  HardHat,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  GajiHarianTambang,
  KaryawanTambang,
  Rekening,
  StokBarang,
} from '../../server/types.ts';
import { api } from '../../api/client.ts';
import { formatRupiah, getWIBTodayString } from '../../utils/format.ts';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import { ModalEditGajiTambang } from '../common/ModalEditGajiTambang.tsx';

interface Props {
  rekeningList: Rekening[];
  onRefreshGlobal?: () => void;
  onOpenRekeningKoranMitra?: (idMitra: string) => void;
  onWorkersChanged?: (workers: KaryawanTambang[]) => void;
}

const JABATAN_PRESETS: Array<{ label: string; tipeGaji: 'RIT' | 'HARIAN' }> = [
  { label: 'Sopir L300', tipeGaji: 'RIT' },
  { label: 'Sopir Dump', tipeGaji: 'RIT' },
  { label: 'Kuli Tambang', tipeGaji: 'HARIAN' },
  { label: 'Kuli Muat', tipeGaji: 'HARIAN' },
  { label: 'Operator Alat', tipeGaji: 'HARIAN' },
  { label: 'Mandor Tambang', tipeGaji: 'HARIAN' },
];
const getWorkerTipeGaji = (w?: Pick<KaryawanTambang, 'tipeGaji'> | null): 'RIT' | 'HARIAN' =>
  w?.tipeGaji === 'HARIAN' ? 'HARIAN' : 'RIT';

const MATERIAL_PKM_OPTIONS = [
  { jenis: 'KORAL' as const, label: 'Koral', kode: 'PRD-PKM-KORAL', namaProduk: 'KORAL PULAU KEMUNING' },
  { jenis: 'PASIR' as const, label: 'Pasir', kode: 'PRD-PKM-PASIR', namaProduk: 'PASIR PULAU KEMUNING' },
  { jenis: 'SPLIT' as const, label: 'Split', kode: 'PRD-PKM-SPLIT', namaProduk: 'SPLIT PULAU KEMUNING' },
  { jenis: 'BATU' as const, label: 'Batu', kode: 'PRD-PKM-BATU', namaProduk: 'BATU PULAU KEMUNING' },
];
type JenisMaterialPkm = 'KORAL' | 'PASIR' | 'SPLIT' | 'BATU';

function parseSortDate(tanggal?: string, createdAt?: string): number {
  const parts = String(tanggal || '').split('/');
  if (parts.length === 3) {
    const [dd, mm, yyyy] = parts;
    const ms = Date.parse(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T12:00:00+07:00`);
    if (Number.isFinite(ms)) return ms;
  }
  if (createdAt) {
    const ms = Date.parse(createdAt);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

export const PanelKaryawanTambang: React.FC<Props> = ({
  rekeningList,
  onRefreshGlobal,
  onOpenRekeningKoranMitra,
  onWorkersChanged,
}) => {
  const [workers, setWorkers] = useState<KaryawanTambang[]>([]);
  const [wages, setWages] = useState<GajiHarianTambang[]>([]);
  const [pkmStokList, setPkmStokList] = useState<StokBarang[]>([]);
  const [rkSaldoMap, setRkSaldoMap] = useState<Record<string, { sisaBon: number; sisaTitip: number }>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form Karyawan Tambang
  const [editingWorkerId, setEditingWorkerId] = useState<string | null>(null);
  const [namaInput, setNamaInput] = useState('');
  const [tipeGajiInput, setTipeGajiInput] = useState<'RIT' | 'HARIAN'>('RIT');
  const [jabatanInput, setJabatanInput] = useState('Sopir L300');
  const [tarifDefaultInput, setTarifDefaultInput] = useState('');
  const [noHpInput, setNoHpInput] = useState('');
  const [alamatInput, setAlamatInput] = useState('');
  const [ketWorkerInput, setKetWorkerInput] = useState('');
  const [savingWorker, setSavingWorker] = useState(false);

  // Form Gaji Harian Tambang
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [tanggalGaji, setTanggalGaji] = useState(getWIBTodayString());
  const [jumlahHariInput, setJumlahHariInput] = useState('1');
  const [tarifHarianInput, setTarifHarianInput] = useState('');
  const [bonusInput, setBonusInput] = useState('0');
  const [potonganInput, setPotonganInput] = useState('0');
  const [statusBayarInput, setStatusBayarInput] = useState<'BELUM_DIBAYAR' | 'SUDAH_DIBAYAR'>(
    'BELUM_DIBAYAR'
  );
  const [sumberBayarMode, setSumberBayarMode] = useState<'MANUAL_TAMBANG' | 'KAS_PT'>(
    'MANUAL_TAMBANG'
  );
  const [rekeningPtKode, setRekeningPtKode] = useState('KAS01');
  const [ketGajiInput, setKetGajiInput] = useState('');
  // Pengangkutan material Pulau Kemuning
  const [tujuanAntarInput, setTujuanAntarInput] = useState<'WIJAYA_KARYA' | 'TEMPAT_LAIN'>('WIJAYA_KARYA');
  const [jenisMaterialInput, setJenisMaterialInput] = useState<'' | JenisMaterialPkm>('');
  const [qtyMaterialInput, setQtyMaterialInput] = useState('1');
  const [namaTujuanLainInput, setNamaTujuanLainInput] = useState('');
  const [savingGaji, setSavingGaji] = useState(false);

  // Filter & Search riwayat gaji
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'BELUM_DIBAYAR' | 'SUDAH_DIBAYAR'>('ALL');
  const [workerFilterId, setWorkerFilterId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal bayar (single / batch per karyawan)
  const [payTarget, setPayTarget] = useState<{
    ids: string[];
    label: string;
    total: number;
  } | null>(null);
  const [payMode, setPayMode] = useState<'MANUAL_TAMBANG' | 'KAS_PT'>('MANUAL_TAMBANG');
  const [payRekeningKode, setPayRekeningKode] = useState('KAS01');
  const [payTanggal, setPayTanggal] = useState(getWIBTodayString());
  const [editWageTarget, setEditWageTarget] = useState<GajiHarianTambang | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GajiHarianTambang | null>(null);
  const [deleteErrorMsg, setDeleteErrorMsg] = useState('');
  const [processingAction, setProcessingAction] = useState<string | null>(null);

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

  const activeWorkers = useMemo(() => workers.filter((w) => w.status === 'AKTIF'), [workers]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [wList, gList, stokList] = await Promise.all([
        api.getKaryawanTambangList(),
        api.getGajiHarianTambangList(),
        api.getStok().catch(() => [] as StokBarang[]),
      ]);
      const safeWorkers = wList || [];
      setWorkers(safeWorkers);
      setWages(gList || []);
      setPkmStokList(stokList || []);
      onWorkersChanged?.(safeWorkers);

      // Ambil saldo live Kasbon & Titip langsung dari Rekening Koran Mitra utama
      const pairs = await Promise.all(
        safeWorkers
          .filter((w) => Boolean(w.idMitraLink))
          .map(async (w) => {
            const rk = await api.getRekeningKoranMitra(w.idMitraLink!).catch(() => null);
            return [
              w.id,
              {
                sisaBon: Number(rk?.sisaBonBersih) || 0,
                sisaTitip: Number(rk?.sisaTitipanBersih) || 0,
              },
            ] as const;
          })
      );
      const nextMap: Record<string, { sisaBon: number; sisaTitip: number }> = {};
      for (const [wid, val] of pairs) nextMap[wid] = val;
      setRkSaldoMap(nextMap);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat data karyawan tambang.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Auto-select first active worker & populate default daily wage
  useEffect(() => {
    if (!selectedWorkerId && activeWorkers.length > 0) {
      const first = activeWorkers[0];
      setSelectedWorkerId(first.id);
      setTarifHarianInput(String(first.upahHarianDefault || ''));
    }
  }, [activeWorkers, selectedWorkerId]);

  const handlePickWorkerForWage = (id: string) => {
    setSelectedWorkerId(id);
    const w = workers.find((x) => x.id === id);
    if (w) {
      setTarifHarianInput(String(w.upahHarianDefault || ''));
    }
  };

  const resetWorkerForm = () => {
    setEditingWorkerId(null);
    setNamaInput('');
    setTipeGajiInput('RIT');
    setJabatanInput('Sopir L300');
    setTarifDefaultInput('');
    setNoHpInput('');
    setAlamatInput('');
    setKetWorkerInput('');
  };

  const handleEditWorker = (w: KaryawanTambang) => {
    const scheme = getWorkerTipeGaji(w);
    setEditingWorkerId(w.id);
    setNamaInput(w.nama);
    setTipeGajiInput(scheme);
    setJabatanInput(w.jabatan || (scheme === 'HARIAN' ? 'Kuli Tambang' : 'Sopir L300'));
    setTarifDefaultInput(String(w.upahHarianDefault || 0));
    setNoHpInput(w.noHp || '');
    setAlamatInput(w.alamat || '');
    setKetWorkerInput(w.keterangan || '');
  };

  const handleSelectTipeGaji = (scheme: 'RIT' | 'HARIAN') => {
    setTipeGajiInput(scheme);
    const trimmed = jabatanInput.trim();
    if (!trimmed || JABATAN_PRESETS.some((p) => p.label === trimmed)) {
      setJabatanInput(scheme === 'HARIAN' ? 'Kuli Tambang' : 'Sopir L300');
    }
  };

  const handleSaveWorker = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const nama = namaInput.trim();
    if (!nama) {
      setErrorMsg('Nama karyawan tambang wajib diisi.');
      return;
    }
    const upahDefault = Math.max(0, Math.round(Number(tarifDefaultInput) || 0));
    const defaultJabatan = tipeGajiInput === 'HARIAN' ? 'Kuli Tambang' : 'Sopir L300';
    setSavingWorker(true);
    try {
      if (editingWorkerId) {
        const updated = await api.updateKaryawanTambang(editingWorkerId, {
          nama,
          jabatan: jabatanInput.trim() || defaultJabatan,
          tipeGaji: tipeGajiInput,
          upahHarianDefault: upahDefault,
          noHp: noHpInput.trim(),
          alamat: alamatInput.trim(),
          keterangan: ketWorkerInput.trim(),
        });
        setSuccessMsg(`Data karyawan tambang "${updated.nama}" berhasil diperbarui.`);
      } else {
        const created = await api.createKaryawanTambang({
          nama,
          jabatan: jabatanInput.trim() || defaultJabatan,
          tipeGaji: tipeGajiInput,
          upahHarianDefault: upahDefault,
          noHp: noHpInput.trim(),
          alamat: alamatInput.trim(),
          keterangan: ketWorkerInput.trim(),
        });
        setSuccessMsg(
          `Karyawan tambang "${created.nama}" (${created.tipeGaji === 'HARIAN' ? 'Kuli Harian' : 'Driver Per Rit'}) berhasil ditambahkan! Namanya otomatis muncul di menu Kasbon & Nota Lalu serta memiliki Rekening Koran (${created.kodeMitraLink || 'KARYAWAN'}).`
        );
        setSelectedWorkerId(created.id);
        setTarifHarianInput(String(created.upahHarianDefault || ''));
      }
      resetWorkerForm();
      await loadData();
      onRefreshGlobal?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan karyawan tambang.');
    } finally {
      setSavingWorker(false);
    }
  };

  const handleToggleWorkerStatus = async (w: KaryawanTambang) => {
    setErrorMsg('');
    setSuccessMsg('');
    setProcessingAction(w.id);
    try {
      const next = w.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
      await api.updateKaryawanTambang(w.id, { status: next });
      setSuccessMsg(`Status "${w.nama}" diubah menjadi ${next}.`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengubah status karyawan tambang.');
    } finally {
      setProcessingAction(null);
    }
  };

  const handleDeleteWorker = async (w: KaryawanTambang) => {
    setErrorMsg('');
    setSuccessMsg('');
    setProcessingAction(w.id);
    try {
      await api.deleteKaryawanTambang(w.id);
      setSuccessMsg(`Karyawan tambang "${w.nama}" dihapus.`);
      if (selectedWorkerId === w.id) setSelectedWorkerId('');
      if (editingWorkerId === w.id) resetWorkerForm();
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus karyawan tambang.');
    } finally {
      setProcessingAction(null);
    }
  };

  const normDateKey = (tgl?: string): string => {
    const s = String(tgl || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [y, m, d] = s.split('-');
      return `${d}/${m}/${y}`;
    }
    const parts = s.split('/');
    if (parts.length === 3) {
      return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
    }
    return s;
  };

  const selectedWorkerObj = useMemo(
    () => workers.find((x) => x.id === selectedWorkerId) || null,
    [workers, selectedWorkerId]
  );
  const isSelectedKuliHarian = getWorkerTipeGaji(selectedWorkerObj) === 'HARIAN';

  const sameDateExistingEntries = useMemo(() => {
    if (!selectedWorkerId || !tanggalGaji.trim()) return [];
    const dk = normDateKey(tanggalGaji);
    return wages.filter(
      (g) => g.idKaryawanTambang === selectedWorkerId && normDateKey(g.tanggal) === dk
    );
  }, [wages, selectedWorkerId, tanggalGaji]);

  const isDuplicateSameDateHarian = isSelectedKuliHarian && sameDateExistingEntries.length > 0;
  const isExtraDiffMaterialSameDay = !isSelectedKuliHarian && sameDateExistingEntries.length > 0;
  const isDuplicateSameDateMaterial = useMemo(() => {
    if (!isExtraDiffMaterialSameDay) return false;
    const matKey = String(jenisMaterialInput || '').trim().toUpperCase();
    return sameDateExistingEntries.some(
      (g) => String(g.jenisMaterial || '').trim().toUpperCase() === matKey
    );
  }, [isExtraDiffMaterialSameDay, sameDateExistingEntries, jenisMaterialInput]);

  // Saat pindah ke karyawan tambang, default tarif sesuai skema gajinya (per Rit L300 vs Harian)
  useEffect(() => {
    if (!selectedWorkerId) return;
    const w = workers.find((x) => x.id === selectedWorkerId);
    if (w) {
      setTarifHarianInput(String(w.upahHarianDefault || ''));
      if (getWorkerTipeGaji(w) === 'HARIAN') {
        setJenisMaterialInput('');
        setNamaTujuanLainInput('');
        setJumlahHariInput('1');
      }
    }
  }, [selectedWorkerId]);

  const parsedJumlahRit = useMemo(() => {
    const n = Number(qtyMaterialInput);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 10000) / 10000 : 0;
  }, [qtyMaterialInput]);

  const parsedJumlahHari = useMemo(() => {
    const n = Number(jumlahHariInput);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }, [jumlahHariInput]);

  const previewSubtotalPokok = useMemo(() => {
    const tarif = Math.max(0, Math.round(Number(tarifHarianInput) || 0));
    const qty = isSelectedKuliHarian ? parsedJumlahHari : parsedJumlahRit;
    return Math.round(qty * tarif);
  }, [isSelectedKuliHarian, parsedJumlahHari, parsedJumlahRit, tarifHarianInput]);

  const previewTotalUpah = useMemo(() => {
    const bonus = Math.max(0, Math.round(Number(bonusInput) || 0));
    const pot = Math.max(0, Math.round(Number(potonganInput) || 0));
    return Math.max(0, previewSubtotalPokok + bonus - pot);
  }, [previewSubtotalPokok, bonusInput, potonganInput]);

  const pkmStokMap = useMemo(() => {
    const map = new Map<JenisMaterialPkm, StokBarang | undefined>();
    for (const opt of MATERIAL_PKM_OPTIONS) {
      const found = pkmStokList.find(
        (s) =>
          String(s.kode || '').trim().toUpperCase() === opt.kode ||
          String(s.namaProduk || '').trim().toUpperCase() === opt.namaProduk
      );
      map.set(opt.jenis, found);
    }
    return map;
  }, [pkmStokList]);

  const selectedMaterialMeta = useMemo(() => {
    if (!jenisMaterialInput) return null;
    const def = MATERIAL_PKM_OPTIONS.find((m) => m.jenis === jenisMaterialInput);
    if (!def) return null;
    const stokObj = pkmStokMap.get(def.jenis);
    return {
      ...def,
      namaProduk: stokObj?.namaProduk || def.namaProduk,
      satuan: stokObj?.satuan || 'RIT L300',
      stokSaatIni: Number(stokObj?.stok) || 0,
    };
  }, [jenisMaterialInput, pkmStokMap]);

  const handleSaveGajiHarian = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    if (!selectedWorkerId) {
      setErrorMsg('Pilih atau tambahkan karyawan tambang terlebih dahulu.');
      return;
    }

    if (isSelectedKuliHarian) {
      if (isDuplicateSameDateHarian) {
        setErrorMsg(
          `Tanggal ${tanggalGaji} untuk ${selectedWorkerObj?.nama || 'karyawan ini'} sudah tercatat. Karyawan harian hanya 1x input per hari.`
        );
        return;
      }
      if (parsedJumlahHari <= 0) {
        setErrorMsg('Jumlah Hari kerja harus lebih dari 0.');
        return;
      }
      if (previewTotalUpah <= 0) {
        setErrorMsg('Total upah harian (Jumlah Hari × Upah per Hari) harus lebih dari Rp 0.');
        return;
      }
    } else {
      if (isDuplicateSameDateMaterial) {
        const matLabel = jenisMaterialInput ? `material ${jenisMaterialInput}` : 'tanpa material';
        setErrorMsg(
          `Tanggal ${tanggalGaji} untuk ${matLabel} sudah tercatat. Satu hari hanya 1x input kecuali beda material.`
        );
        return;
      }
      if (parsedJumlahRit <= 0) {
        setErrorMsg('Jumlah Rit (L300) harus lebih dari 0.');
        return;
      }
      if (!isExtraDiffMaterialSameDay && previewTotalUpah <= 0) {
        setErrorMsg('Total upah (Jumlah Rit × Tarif per Rit) harus lebih dari Rp 0.');
        return;
      }
    }

    const willAddStock =
      !isSelectedKuliHarian && Boolean(jenisMaterialInput) && tujuanAntarInput === 'WIJAYA_KARYA';
    const qtyMat = willAddStock ? parsedJumlahRit : 0;

    const isPaid = statusBayarInput === 'SUDAH_DIBAYAR';
    const useKasPt = isPaid && sumberBayarMode === 'KAS_PT' && previewTotalUpah > 0;

    setSavingGaji(true);
    try {
      const created = await api.createGajiHarianTambang({
        idKaryawanTambang: selectedWorkerId,
        tanggal: tanggalGaji.trim() || getWIBTodayString(),
        tipeGaji: isSelectedKuliHarian ? 'HARIAN' : 'RIT',
        jumlahHari: isSelectedKuliHarian
          ? parsedJumlahHari
          : isExtraDiffMaterialSameDay
          ? 0
          : 1,
        jumlahRit: isSelectedKuliHarian ? undefined : parsedJumlahRit,
        tarifHarian: Math.max(0, Math.round(Number(tarifHarianInput) || 0)),
        bonusLembur: Math.max(0, Math.round(Number(bonusInput) || 0)),
        potongan: Math.max(0, Math.round(Number(potonganInput) || 0)),
        statusBayar: statusBayarInput,
        tanggalBayar: isPaid ? tanggalGaji.trim() || getWIBTodayString() : undefined,
        dibayarDariKasPt: useKasPt,
        rekeningPembayaran: useKasPt ? rekeningPtKode : 'MANUAL_TAMBANG',
        keterangan: ketGajiInput.trim() || undefined,
        tujuanAntar: !isSelectedKuliHarian && jenisMaterialInput ? tujuanAntarInput : undefined,
        namaTujuanLain:
          !isSelectedKuliHarian && jenisMaterialInput && tujuanAntarInput === 'TEMPAT_LAIN'
            ? namaTujuanLainInput.trim() || undefined
            : undefined,
        jenisMaterial: !isSelectedKuliHarian ? jenisMaterialInput || undefined : undefined,
        qtyMaterial: willAddStock ? qtyMat : undefined,
      });

      const stokInfo = created.stokDitambahkan
        ? ` Stok "${created.namaProdukMaterial}" bertambah +${created.qtyMaterial} ${created.satuanMaterial || 'RIT L300'}.`
        : created.jenisMaterial && created.tujuanAntar === 'TEMPAT_LAIN'
        ? ` Diantar ke tempat lain (${created.namaTujuanLain || 'Pihak lain'}) — tidak menambah stok.`
        : '';

      const paySuffix = isPaid
        ? useKasPt
          ? ` & lunas dipotong dari ${rekeningPtKode}.`
          : ' & lunas dicatat di buku Tambang (terpisah dari Kas PT).'
        : ' sebagai akumulasi belum dibayar.';

      let wageInfo = '';
      if (created.tipeGaji === 'HARIAN') {
        wageInfo = `Gaji harian ${created.namaKaryawanTambang} tgl ${created.tanggal} (${created.jumlahHari} hari × ${formatRupiah(
          created.tarifHarian
        )} = ${formatRupiah(created.totalUpah)}) tersimpan${paySuffix}`;
      } else {
        const ritUsed = Number(created.jumlahRit) || parsedJumlahRit;
        wageInfo =
          created.rekeningPembayaran === 'TERMASUK_HARI_SAMA'
            ? `Tambahan beda material ${created.namaKaryawanTambang} tgl ${created.tanggal} tersimpan.`
            : `Gaji ${created.namaKaryawanTambang} tgl ${created.tanggal} (${ritUsed} rit × ${formatRupiah(
                created.tarifHarian
              )} = ${formatRupiah(created.totalUpah)}) tersimpan${paySuffix}`;
      }

      setSuccessMsg(`${wageInfo}${stokInfo}`);
      setBonusInput('0');
      setPotonganInput('0');
      setKetGajiInput('');
      setJenisMaterialInput('');
      setQtyMaterialInput('1');
      setJumlahHariInput('1');
      setNamaTujuanLainInput('');
      await loadData();
      if (useKasPt || created.stokDitambahkan) onRefreshGlobal?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan gaji harian tambang.');
    } finally {
      setSavingGaji(false);
    }
  };

  const handleConfirmPay = async () => {
    if (!payTarget) return;
    setErrorMsg('');
    setSuccessMsg('');
    setProcessingAction('PAY_MODAL');
    try {
      const useKasPt = payMode === 'KAS_PT';
      const res = await api.bayarGajiHarianTambang({
        ids: payTarget.ids,
        tanggalBayar: payTanggal.trim() || getWIBTodayString(),
        dibayarDariKasPt: useKasPt,
        rekeningPembayaran: useKasPt ? payRekeningKode : 'MANUAL_TAMBANG',
      });
      setSuccessMsg(
        `${res.countPaid} catatan gaji (${formatRupiah(res.totalPaid)}) ditandai SUDAH DIBAYAR${
          useKasPt
            ? ` dari ${payRekeningKode}.`
            : ' di buku kas Tambang (Kas PT tidak terpotong).'
        }`
      );
      setPayTarget(null);
      await loadData();
      if (useKasPt) onRefreshGlobal?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses pembayaran gaji harian.');
    } finally {
      setProcessingAction(null);
    }
  };

  const handleBatalBayar = async (g: GajiHarianTambang) => {
    setErrorMsg('');
    setSuccessMsg('');
    setProcessingAction(g.id);
    try {
      await api.batalBayarGajiHarianTambang(g.id);
      setSuccessMsg(
        `Status bayar gaji ${g.namaKaryawanTambang} (${g.tanggal}) dibatalkan${
          g.dibayarDariKasPt ? ` & saldo ${g.rekeningPembayaran} otomatis dikembalikan.` : '.'
        }`
      );
      await loadData();
      if (g.dibayarDariKasPt) onRefreshGlobal?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membatalkan pembayaran.');
    } finally {
      setProcessingAction(null);
    }
  };

  const handleConfirmDeleteWage = async () => {
    const g = deleteTarget;
    if (!g) return;
    setErrorMsg('');
    setDeleteErrorMsg('');
    setSuccessMsg('');
    setProcessingAction(g.id);
    try {
      await api.deleteGajiHarianTambang(g.id);
      const stokReverted = Boolean(g.stokDitambahkan && (Number(g.qtyMaterial) || 0) > 0);
      setSuccessMsg(
        `Catatan gaji ${g.namaKaryawanTambang} (${g.tanggal}) berhasil dihapus${
          g.statusBayar === 'SUDAH_DIBAYAR' && g.dibayarDariKasPt
            ? ` & saldo ${g.rekeningPembayaran} dikembalikan`
            : ''
        }${
          stokReverted
            ? ` & stok ${g.namaProdukMaterial || g.jenisMaterial} dikurangi −${g.qtyMaterial} ${g.satuanMaterial || 'RIT L300'}.`
            : '.'
        }`
      );
      setDeleteTarget(null);
      await loadData();
      if ((g.statusBayar === 'SUDAH_DIBAYAR' && g.dibayarDariKasPt) || stokReverted) {
        onRefreshGlobal?.();
      }
    } catch (err: any) {
      const msg = err.message || 'Gagal menghapus catatan gaji harian.';
      setDeleteErrorMsg(msg);
      setErrorMsg(msg);
    } finally {
      setProcessingAction(null);
    }
  };

  // KPI & Rekap per Karyawan
  const stats = useMemo(() => {
    let totalGaji = 0;
    let totalPaid = 0;
    let totalUnpaid = 0;
    let totalHari = 0;

    const perWorkerMap = new Map<
      string,
      {
        id: string;
        nama: string;
        totalHari: number;
        totalUpah: number;
        sudahBayar: number;
        belumBayar: number;
        unpaidIds: string[];
      }
    >();

    for (const g of wages) {
      const upah = Number(g.totalUpah) || 0;
      const hari = Number(g.jumlahHari) || 0;
      totalGaji += upah;
      totalHari += hari;
      if (g.statusBayar === 'SUDAH_DIBAYAR') totalPaid += upah;
      else totalUnpaid += upah;

      const cur = perWorkerMap.get(g.idKaryawanTambang) || {
        id: g.idKaryawanTambang,
        nama: g.namaKaryawanTambang,
        totalHari: 0,
        totalUpah: 0,
        sudahBayar: 0,
        belumBayar: 0,
        unpaidIds: [],
      };
      cur.totalHari += hari;
      cur.totalUpah += upah;
      if (g.statusBayar === 'SUDAH_DIBAYAR') cur.sudahBayar += upah;
      else {
        cur.belumBayar += upah;
        cur.unpaidIds.push(g.id);
      }
      perWorkerMap.set(g.idKaryawanTambang, cur);
    }

    return {
      totalGaji,
      totalPaid,
      totalUnpaid,
      totalHari,
      perWorker: Array.from(perWorkerMap.values()).sort((a, b) => b.belumBayar - a.belumBayar),
    };
  }, [wages]);

  const workerStatMap = useMemo(
    () => new Map(stats.perWorker.map((item) => [item.id, item])),
    [stats.perWorker]
  );

  const filteredWages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...wages]
      .filter((g) => {
        if (statusFilter !== 'ALL' && g.statusBayar !== statusFilter) return false;
        if (workerFilterId !== 'ALL' && g.idKaryawanTambang !== workerFilterId) return false;
        if (!q) return true;
        return (
          g.namaKaryawanTambang.toLowerCase().includes(q) ||
          (g.keterangan || '').toLowerCase().includes(q) ||
          (g.namaProdukMaterial || '').toLowerCase().includes(q) ||
          (g.jenisMaterial || '').toLowerCase().includes(q) ||
          (g.namaTujuanLain || '').toLowerCase().includes(q) ||
          g.tanggal.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          parseSortDate(b.tanggal, b.createdAt) - parseSortDate(a.tanggal, a.createdAt)
      );
  }, [wages, statusFilter, workerFilterId, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Banner Pemisahan */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/70 dark:bg-amber-950/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-amber-700 text-white shrink-0">
            <HardHat className="w-5 h-5" />
          </div>
          <div>
            <div className="font-black text-sm text-amber-950 dark:text-amber-100">
              Karyawan &amp; Gaji Harian Khusus Tambang Pulau Kemuning
            </div>
            <p className="text-[11px] text-amber-900/85 dark:text-amber-200/90 mt-0.5 leading-relaxed">
              Input <strong>gaji harian</strong> tetap khusus di sini (terpisah dari gaji karyawan PT).
              Untuk <strong>Kasbon, Nota Lalu &amp; Bayar Bon</strong>, langsung pakai menu <strong>Kasbon &amp; Nota Lalu</strong> yang sama — nama karyawan tambang otomatis terhubung ke Rekening Koran utama.
            </p>
          </div>
        </div>
        <div className="text-right shrink-0 text-[11px] font-bold text-amber-900 dark:text-amber-200">
          {activeWorkers.length} Aktif · {workers.length} Total
        </div>
      </div>

      {/* 4 KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-3">
          <div className="text-[11px] text-zinc-500 dark:text-slate-400">Karyawan Tambang Aktif</div>
          <div className="font-mono font-black text-lg text-zinc-900 dark:text-slate-100 tabular-nums mt-0.5">
            {activeWorkers.length}
          </div>
          <div className="text-[10px] text-zinc-500">{stats.totalHari} total hari tercatat</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-3">
          <div className="text-[11px] text-zinc-500 dark:text-slate-400">Total Upah Tercatat</div>
          <div className="font-mono font-black text-lg text-zinc-900 dark:text-slate-100 tabular-nums mt-0.5">
            {formatRupiah(stats.totalGaji)}
          </div>
          <div className="text-[10px] text-zinc-500">{wages.length} catatan harian</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800/70 p-3">
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
            Sudah Dibayar
          </div>
          <div className="font-mono font-black text-lg text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
            {formatRupiah(stats.totalPaid)}
          </div>
          <div className="text-[10px] text-zinc-500">Lunas (Tambang / Kas PT)</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-800/70 p-3">
          <div className="text-[11px] text-rose-700 dark:text-rose-400 font-semibold">
            Belum Dibayar
          </div>
          <div className="font-mono font-black text-lg text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
            {formatRupiah(stats.totalUnpaid)}
          </div>
          <div className="text-[10px] text-zinc-500">Akumulasi upah berjalan</div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Grid: Master Karyawan Tambang (Left) + Input Gaji Harian (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Input & Daftar Karyawan Khusus Tambang */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-zinc-900 dark:text-slate-100 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-amber-600" />
                <span>{editingWorkerId ? 'Edit Karyawan Tambang' : 'Input Karyawan Khusus Tambang'}</span>
              </div>
              {editingWorkerId && (
                <button
                  type="button"
                  onClick={resetWorkerForm}
                  className="text-[11px] text-zinc-500 hover:text-zinc-800 flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Batal</span>
                </button>
              )}
            </div>

            {/* Pilihan Jenis Karyawan / Skema Penggajian */}
            <div>
              <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1.5">
                Jenis Karyawan / Skema Gaji <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectTipeGaji('RIT')}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                    tipeGajiInput === 'RIT'
                      ? 'bg-sky-700 text-white border-sky-800'
                      : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200 border-zinc-300 dark:border-slate-700'
                  }`}
                >
                  <div className="font-bold text-[11px] flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5" />
                    <span>Driver / Sopir</span>
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      tipeGajiInput === 'RIT' ? 'text-sky-100' : 'text-zinc-500'
                    }`}
                  >
                    Gaji per Rit L300 + muatan
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTipeGaji('HARIAN')}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                    tipeGajiInput === 'HARIAN'
                      ? 'bg-amber-700 text-white border-amber-800'
                      : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200 border-zinc-300 dark:border-slate-700'
                  }`}
                >
                  <div className="font-bold text-[11px] flex items-center gap-1.5">
                    <HardHat className="w-3.5 h-3.5" />
                    <span>Kuli Tambang</span>
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      tipeGajiInput === 'HARIAN' ? 'text-amber-100' : 'text-zinc-500'
                    }`}
                  >
                    Gaji Harian (Rp/Hari)
                  </div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                  Nama Karyawan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={namaInput}
                  onChange={(e) => setNamaInput(e.target.value)}
                  placeholder={tipeGajiInput === 'HARIAN' ? 'Cth: BUDI' : 'Cth: JONI'}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-bold bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                  Jabatan / Peran
                </label>
                <input
                  type="text"
                  value={jabatanInput}
                  onChange={(e) => setJabatanInput(e.target.value)}
                  placeholder={tipeGajiInput === 'HARIAN' ? 'Cth: Kuli Tambang' : 'Cth: Sopir L300'}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-semibold bg-white dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {JABATAN_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setJabatanInput(p.label);
                    setTipeGajiInput(p.tipeGaji);
                  }}
                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                    jabatanInput === p.label
                      ? p.tipeGaji === 'HARIAN'
                        ? 'bg-amber-700 text-white border-amber-800'
                        : 'bg-sky-700 text-white border-sky-800'
                      : 'bg-zinc-50 dark:bg-slate-800 text-zinc-700 dark:text-slate-300 border-zinc-200 dark:border-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                  {tipeGajiInput === 'HARIAN'
                    ? 'Upah Harian (Rp/Hari)'
                    : 'Tarif Upah per Rit L300 (Rp/Rit)'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={tarifDefaultInput}
                  onChange={(e) => setTarifDefaultInput(e.target.value)}
                  placeholder={tipeGajiInput === 'HARIAN' ? '100000' : '50000'}
                  className="w-full px-3 py-2 border border-amber-300 dark:border-amber-700 rounded-lg font-mono font-bold bg-amber-50/40 dark:bg-amber-950/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  No. HP (Opsional)
                </label>
                <input
                  type="text"
                  value={noHpInput}
                  onChange={(e) => setNoHpInput(e.target.value)}
                  placeholder="08xx..."
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Alamat (Opsional)
                </label>
                <input
                  type="text"
                  value={alamatInput}
                  onChange={(e) => setAlamatInput(e.target.value)}
                  placeholder="Pulau Kemuning..."
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={ketWorkerInput}
                  onChange={(e) => setKetWorkerInput(e.target.value)}
                  placeholder="Bawa mobil L300..."
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={savingWorker || !namaInput.trim()}
              onClick={handleSaveWorker}
              className="w-full py-2 px-4 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>
                {savingWorker
                  ? 'Menyimpan...'
                  : editingWorkerId
                  ? 'Simpan Perubahan Karyawan'
                  : 'Tambahkan Karyawan Tambang'}
              </span>
            </button>
          </div>

          {/* Daftar Karyawan Tambang */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-slate-800/70 border-b border-zinc-200 dark:border-slate-700 flex items-center justify-between text-[11px] font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-amber-600" />
                Daftar Karyawan Tambang ({workers.length})
              </span>
              {loading && <span className="text-[10px] font-normal text-zinc-500">Memuat...</span>}
            </div>
            {workers.length === 0 ? (
              <div className="p-5 text-center text-xs text-zinc-400">
                Belum ada karyawan khusus tambang. Tambahkan di formulir di atas (contoh: JONI — Sopir L300).
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-slate-800 max-h-80 overflow-y-auto text-xs">
                {workers.map((w) => {
                  const st = workerStatMap.get(w.id);
                  return (
                    <div
                      key={w.id}
                      className={`p-3 space-y-1.5 ${
                        w.status === 'NONAKTIF' ? 'opacity-60 bg-zinc-50/60 dark:bg-slate-800/30' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-zinc-900 dark:text-slate-100">
                              {w.nama}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                getWorkerTipeGaji(w) === 'HARIAN'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                  : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                              }`}
                            >
                              {getWorkerTipeGaji(w) === 'HARIAN' ? 'HARIAN' : 'PER RIT'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                w.status === 'AKTIF'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-zinc-200 text-zinc-700 dark:bg-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {w.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                            {w.jabatan} · Tarif:{' '}
                            <span className="font-mono font-bold">
                              {formatRupiah(w.upahHarianDefault)}
                              {getWorkerTipeGaji(w) === 'HARIAN' ? '/hari' : '/rit'}
                            </span>
                            {w.kodeMitraLink && (
                              <span className="ml-1.5 font-mono text-[10px] text-indigo-700 dark:text-indigo-400">
                                · RK: {w.kodeMitraLink}
                              </span>
                            )}
                          </div>
                          {(st?.belumBayar || 0) > 0 && (
                            <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                              Gaji blm bayar: {formatRupiah(st!.belumBayar)} ({st!.totalHari} hr)
                            </div>
                          )}
                          {(rkSaldoMap[w.id]?.sisaBon || 0) > 0 && (
                            <div className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                              Sisa Kasbon (RK Utama): {formatRupiah(rkSaldoMap[w.id].sisaBon)}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                          {w.idMitraLink && onOpenRekeningKoranMitra && (
                            <button
                              type="button"
                              onClick={() => onOpenRekeningKoranMitra(w.idMitraLink!)}
                              title="Buka Rekening Koran utama (Kasbon & Nota Lalu)"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Buka RK</span>
                            </button>
                          )}
                          {(st?.belumBayar || 0) > 0 && st && st.unpaidIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayTarget({
                                  ids: st.unpaidIds,
                                  label: `Semua upah belum dibayar — ${w.nama} (${st.unpaidIds.length} catatan)`,
                                  total: st.belumBayar,
                                });
                                setPayMode('KAS_PT');
                                setPayTanggal(getWIBTodayString());
                              }}
                              title={`Bayar semua gaji belum lunas (${formatRupiah(st.belumBayar)})`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-bold cursor-pointer"
                            >
                              <Banknote className="w-3 h-3" />
                              <span>Bayar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePickWorkerForWage(w.id)}
                            className="px-2 py-1 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[10px] font-bold cursor-pointer"
                          >
                            + Gaji
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditWorker(w)}
                            title="Edit"
                            className="p-1 text-zinc-600 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={processingAction === w.id}
                            onClick={() => handleToggleWorkerStatus(w)}
                            title={w.status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'}
                            className="px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/50 rounded cursor-pointer"
                          >
                            {w.status === 'AKTIF' ? 'Off' : 'On'}
                          </button>
                          <button
                            type="button"
                            disabled={processingAction === w.id}
                            onClick={() => handleDeleteWorker(w)}
                            title="Hapus karyawan tambang"
                            className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Input Gaji Harian Tambang */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div
              className={`px-4 py-3 text-white flex items-center justify-between ${
                isSelectedKuliHarian ? 'bg-amber-800' : 'bg-sky-800'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                {isSelectedKuliHarian ? (
                  <HardHat className="w-4 h-4" />
                ) : (
                  <Truck className="w-4 h-4" />
                )}
                <span>
                  {isSelectedKuliHarian
                    ? 'Input Gaji Kuli Tambang (Harian)'
                    : 'Input Gaji Driver Tambang (Per Rit L300)'}
                </span>
              </div>
              <span
                className={`text-[11px] font-semibold ${
                  isSelectedKuliHarian ? 'text-amber-100' : 'text-sky-100'
                }`}
              >
                {isSelectedKuliHarian ? 'Satuan Harian (Non-Rit)' : 'Terpisah dari Payroll PT'}
              </span>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Pilih Karyawan Tambang <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedWorkerId}
                    onChange={(e) => handlePickWorkerForWage(e.target.value)}
                    className="w-full px-3 py-2 border border-sky-300 dark:border-sky-700 rounded-lg font-bold bg-white dark:bg-slate-900"
                  >
                    <option value="">-- Pilih Karyawan Tambang --</option>
                    {activeWorkers.map((w) => {
                      const isHarian = getWorkerTipeGaji(w) === 'HARIAN';
                      return (
                        <option key={w.id} value={w.id}>
                          {w.nama} — {w.jabatan} ({isHarian ? 'HARIAN' : 'PER RIT'} ·{' '}
                          {formatRupiah(w.upahHarianDefault)}
                          {isHarian ? '/hari' : '/rit'})
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Tanggal Kerja
                  </label>
                  <input
                    type="text"
                    value={tanggalGaji}
                    onChange={(e) => setTanggalGaji(e.target.value)}
                    placeholder="DD/MM/YYYY"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* Banner info jika tanggal ini sudah ada catatan gaji */}
              {isDuplicateSameDateHarian && (
                <div className="p-2.5 rounded-lg border text-[11px] flex items-start gap-2 bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    Gaji harian <strong>{selectedWorkerObj?.nama}</strong> untuk tanggal{' '}
                    <strong>{tanggalGaji}</strong> sudah tercatat. Karyawan harian hanya 1x input per hari.
                  </div>
                </div>
              )}

              {isExtraDiffMaterialSameDay && (
                <div
                  className={`p-2.5 rounded-lg border text-[11px] flex items-start gap-2 ${
                    isDuplicateSameDateMaterial
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                      : 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    {isDuplicateSameDateMaterial ? (
                      <>
                        Tanggal <strong>{tanggalGaji}</strong> untuk{' '}
                        <strong>
                          {jenisMaterialInput ? `material ${jenisMaterialInput}` : 'tanpa material'}
                        </strong>{' '}
                        sudah diinput. Pilih <strong>material yang berbeda</strong> jika ingin menambah input pada hari yang sama.
                      </>
                    ) : (
                      <>
                        Tanggal <strong>{tanggalGaji}</strong> sudah ada catatan gaji (
                        <strong>
                          {sameDateExistingEntries
                            .map((x) => x.jenisMaterial || 'Tanpa Material')
                            .join(', ')}
                        </strong>
                        ). Input tambahan beda material ini tetap dihitung per rit (<strong>Jumlah Rit × Tarif per Rit</strong>).
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    {isSelectedKuliHarian ? 'Upah / Hari (Rp)' : 'Upah / Rit (Rp)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={tarifHarianInput}
                    onChange={(e) => setTarifHarianInput(e.target.value)}
                    placeholder={isSelectedKuliHarian ? '100000' : '50000'}
                    className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold"
                  />
                </div>
                {isSelectedKuliHarian ? (
                  <div>
                    <label className="block font-bold text-amber-800 dark:text-amber-300 mb-1">
                      Jumlah Hari
                    </label>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={jumlahHariInput}
                      onChange={(e) => setJumlahHariInput(e.target.value)}
                      placeholder="1"
                      className="w-full px-2.5 py-2 border border-amber-400 dark:border-amber-600 rounded-lg font-mono font-bold text-amber-950 dark:text-amber-100 bg-amber-50/40 dark:bg-amber-950/30"
                    />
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
                      value={qtyMaterialInput}
                      onChange={(e) => setQtyMaterialInput(e.target.value)}
                      placeholder="1"
                      className="w-full px-2.5 py-2 border border-sky-400 dark:border-sky-600 rounded-lg font-mono font-bold text-sky-900 dark:text-sky-100 bg-sky-50/40 dark:bg-sky-950/30"
                    />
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
                    value={bonusInput}
                    onChange={(e) => setBonusInput(e.target.value)}
                    className="w-full px-2.5 py-2 border border-emerald-300 dark:border-emerald-700 rounded-lg font-mono font-bold"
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
                    value={potonganInput}
                    onChange={(e) => setPotonganInput(e.target.value)}
                    className="w-full px-2.5 py-2 border border-rose-300 dark:border-rose-700 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>

              {isSelectedKuliHarian ? (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] font-bold text-amber-900 dark:text-amber-300 mr-1">
                      Pilih Cepat Hari:
                    </span>
                    {['0.5', '1', '1.5', '2'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setJumlahHariInput(d)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold font-mono cursor-pointer ${
                          jumlahHariInput === d
                            ? 'bg-amber-700 text-white border-amber-800'
                            : 'bg-white dark:bg-slate-900 border-amber-200 dark:border-slate-700 text-zinc-700 dark:text-slate-300'
                        }`}
                      >
                        {d} Hari
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] font-mono font-bold text-amber-950 dark:text-amber-200">
                    {parsedJumlahHari} hari × {formatRupiah(Number(tarifHarianInput) || 0)} ={' '}
                    <span className="font-black">{formatRupiah(previewSubtotalPokok)}</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] font-bold text-sky-900 dark:text-sky-300 mr-1">
                      Pilih Cepat Rit:
                    </span>
                    {['1', '2', '3', '4', '5', '6'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQtyMaterialInput(q)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold font-mono cursor-pointer ${
                          qtyMaterialInput === q
                            ? 'bg-sky-700 text-white border-sky-800'
                            : 'bg-white dark:bg-slate-900 border-sky-200 dark:border-slate-700 text-zinc-700 dark:text-slate-300'
                        }`}
                      >
                        {q} Rit
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] font-mono font-bold text-sky-900 dark:text-sky-200">
                    {parsedJumlahRit} rit × {formatRupiah(Number(tarifHarianInput) || 0)} ={' '}
                    <span className="font-black">{formatRupiah(previewSubtotalPokok)}</span>
                  </div>
                </div>
              )}

              {/* Muatan / Pengangkutan Material Pulau Kemuning (Hanya untuk Driver Per Rit) */}
              {!isSelectedKuliHarian && (
                <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/25 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5 text-[11px] uppercase tracking-wider">
                      <Truck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                      <span>Muatan Material Pulau Kemuning</span>
                    </div>
                    <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                      Opsional (terhubung ke Master Produk)
                    </span>
                  </div>

                  {/* Pilihan Tujuan Pengantaran */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTujuanAntarInput('WIJAYA_KARYA')}
                      className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                        tujuanAntarInput === 'WIJAYA_KARYA'
                          ? 'bg-emerald-700 text-white border-emerald-800'
                          : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700 text-zinc-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="font-bold text-[11px] flex items-center gap-1.5">
                        <PackagePlus className="w-3.5 h-3.5" />
                        <span>Untuk Wijaya Karya</span>
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          tujuanAntarInput === 'WIJAYA_KARYA' ? 'text-emerald-100' : 'text-zinc-500'
                        }`}
                      >
                        Otomatis menambah stok Master Produk penjualan kita
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTujuanAntarInput('TEMPAT_LAIN')}
                      className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                        tujuanAntarInput === 'TEMPAT_LAIN'
                          ? 'bg-zinc-800 text-white border-zinc-900 dark:bg-slate-700 dark:border-slate-600'
                          : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700 text-zinc-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="font-bold text-[11px] flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5" />
                        <span>Diantar ke Orang / Tempat Lain</span>
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          tujuanAntarInput === 'TEMPAT_LAIN' ? 'text-zinc-200' : 'text-zinc-500'
                        }`}
                      >
                        Input stok dihilangkan (tidak masuk stok kita)
                      </div>
                    </button>
                  </div>

                  {/* Pilihan Jenis Material */}
                  <div>
                    <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1.5">
                      Material yang Diambil dari Tambang
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setJenisMaterialInput('')}
                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          jenisMaterialInput === ''
                            ? 'bg-zinc-800 text-white border-zinc-900'
                            : 'bg-white dark:bg-slate-900 text-zinc-600 dark:text-slate-300 border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        Tidak Ada
                      </button>
                      {MATERIAL_PKM_OPTIONS.map((m) => {
                        const st = pkmStokMap.get(m.jenis);
                        const isActive = jenisMaterialInput === m.jenis;
                        return (
                          <button
                            key={m.jenis}
                            type="button"
                            onClick={() => setJenisMaterialInput(m.jenis)}
                            className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer flex items-center gap-1.5 ${
                              isActive
                                ? tujuanAntarInput === 'WIJAYA_KARYA'
                                  ? 'bg-emerald-700 text-white border-emerald-800'
                                  : 'bg-amber-700 text-white border-amber-800'
                                : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:border-amber-400'
                            }`}
                          >
                            <span>{m.label}</span>
                            {tujuanAntarInput === 'WIJAYA_KARYA' && (
                              <span
                                className={`font-mono text-[10px] ${
                                  isActive ? 'text-emerald-100' : 'text-zinc-500 dark:text-slate-400'
                                }`}
                              >
                                (Stok: {Number(st?.stok) || 0})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Preview tambah stok otomatis mengikuti Jumlah Rit (HANYA jika tujuan WIJAYA_KARYA) */}
                  {selectedMaterialMeta && tujuanAntarInput === 'WIJAYA_KARYA' && (
                    <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 space-y-1.5">
                      <div className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300">
                        Masuk Stok Otomatis: +{parsedJumlahRit} {selectedMaterialMeta.satuan} (mengikuti Jumlah Rit di atas)
                      </div>
                      <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold">
                        Master Produk: <strong>{selectedMaterialMeta.namaProduk}</strong> · Stok{' '}
                        <span className="font-mono font-bold">
                          {selectedMaterialMeta.stokSaatIni}
                        </span>{' '}
                        →{' '}
                        <span className="font-mono font-black">
                          {Math.round(
                            (selectedMaterialMeta.stokSaatIni + parsedJumlahRit) * 10000
                          ) / 10000}
                        </span>{' '}
                        {selectedMaterialMeta.satuan}
                      </div>
                    </div>
                  )}

                  {/* Jika tujuan TEMPAT_LAIN: input stok DIHILANGKAN */}
                  {selectedMaterialMeta && tujuanAntarInput === 'TEMPAT_LAIN' && (
                    <div className="p-2.5 rounded-lg bg-zinc-100/80 dark:bg-slate-800/70 border border-zinc-300 dark:border-slate-700 space-y-2">
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          Diantar ke Siapa / Lokasi Tujuan (Opsional)
                        </label>
                        <input
                          type="text"
                          value={namaTujuanLainInput}
                          onChange={(e) => setNamaTujuanLainInput(e.target.value)}
                          placeholder="Cth: Mak Jumadi / Zul Padang / Proyek Desa"
                          className="w-full px-3 py-1.5 border border-zinc-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div className="text-[10px] font-semibold text-zinc-600 dark:text-slate-300">
                        Muatan <strong>{selectedMaterialMeta.namaProduk}</strong> ini diantar ke tempat lain — tidak menambah stok penjualan Wijaya Karya.
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  {isSelectedKuliHarian
                    ? 'Keterangan Kerja Harian (Opsional)'
                    : 'Keterangan Kerja / Ritase (Opsional)'}
                </label>
                <input
                  type="text"
                  value={ketGajiInput}
                  onChange={(e) => setKetGajiInput(e.target.value)}
                  placeholder={
                    isSelectedKuliHarian
                      ? 'Cth: Kerja bongkar / muat / galian di lokasi tambang'
                      : 'Cth: Angkut pasir 3 rit L300'
                  }
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              {/* Status Pembayaran */}
              <div className="p-3 rounded-xl border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/60 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-zinc-800 dark:text-slate-100">
                    Status Pembayaran Upah Hari Ini
                  </span>
                  <div className="inline-flex rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setStatusBayarInput('BELUM_DIBAYAR')}
                      className={`px-3 py-1 rounded font-bold cursor-pointer ${
                        statusBayarInput === 'BELUM_DIBAYAR'
                          ? 'bg-amber-700 text-white'
                          : 'text-zinc-700 dark:text-slate-300'
                      }`}
                    >
                      Belum Dibayar
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusBayarInput('SUDAH_DIBAYAR')}
                      className={`px-3 py-1 rounded font-bold cursor-pointer ${
                        statusBayarInput === 'SUDAH_DIBAYAR'
                          ? 'bg-emerald-700 text-white'
                          : 'text-zinc-700 dark:text-slate-300'
                      }`}
                    >
                      Sudah Dibayar
                    </button>
                  </div>
                </div>

                {statusBayarInput === 'SUDAH_DIBAYAR' && (
                  <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-slate-700">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSumberBayarMode('MANUAL_TAMBANG')}
                        className={`p-2 rounded-lg border text-left cursor-pointer ${
                          sumberBayarMode === 'MANUAL_TAMBANG'
                            ? 'bg-emerald-700 text-white border-emerald-800'
                            : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        <div className="font-bold text-[11px]">Buku Kas Tambang (Terpisah)</div>
                        <div
                          className={`text-[10px] ${
                            sumberBayarMode === 'MANUAL_TAMBANG'
                              ? 'text-emerald-100'
                              : 'text-zinc-500'
                          }`}
                        >
                          Tidak memotong Kas/Bank PT
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSumberBayarMode('KAS_PT')}
                        className={`p-2 rounded-lg border text-left cursor-pointer ${
                          sumberBayarMode === 'KAS_PT'
                            ? 'bg-sky-700 text-white border-sky-800'
                            : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                        }`}
                      >
                        <div className="font-bold text-[11px]">Potong Kas / Bank PT</div>
                        <div
                          className={`text-[10px] ${
                            sumberBayarMode === 'KAS_PT' ? 'text-sky-100' : 'text-zinc-500'
                          }`}
                        >
                          Otomatis kurangi saldo rekening PT
                        </div>
                      </button>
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
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                    {isSelectedKuliHarian
                      ? `Total Upah Harian (${parsedJumlahHari} hari × ${formatRupiah(Number(tarifHarianInput) || 0)})`
                      : `Total Upah Driver (${parsedJumlahRit} rit × ${formatRupiah(Number(tarifHarianInput) || 0)})`}
                  </div>
                  <div className="font-mono font-black text-xl text-zinc-900 dark:text-slate-100 tabular-nums">
                    {formatRupiah(previewTotalUpah)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={
                    savingGaji ||
                    !selectedWorkerId ||
                    (isSelectedKuliHarian
                      ? isDuplicateSameDateHarian || parsedJumlahHari <= 0 || previewTotalUpah <= 0
                      : isDuplicateSameDateMaterial ||
                        parsedJumlahRit <= 0 ||
                        (!isExtraDiffMaterialSameDay && previewTotalUpah <= 0))
                  }
                  onClick={handleSaveGajiHarian}
                  className={`px-5 py-2.5 rounded-xl disabled:opacity-50 text-white font-bold text-sm cursor-pointer inline-flex items-center justify-center gap-2 ${
                    isSelectedKuliHarian
                      ? 'bg-amber-700 hover:bg-amber-800'
                      : 'bg-sky-700 hover:bg-sky-800'
                  }`}
                >
                  <Wallet className="w-4 h-4" />
                  <span>
                    {savingGaji
                      ? 'Menyimpan...'
                      : isSelectedKuliHarian
                      ? 'Simpan Gaji Harian'
                      : 'Simpan Gaji Tambang'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Rekap Per Karyawan Tambang + Tombol Bayar Semua */}
          {stats.perWorker.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-slate-800/70 border-b border-zinc-200 dark:border-slate-700 text-[11px] font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider">
                Rekap Akumulasi Upah Per Karyawan Tambang
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-zinc-50/70 dark:bg-slate-800/40 text-zinc-600 dark:text-slate-300 border-b border-zinc-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-3">Nama</th>
                      <th className="py-2 px-3 text-center">Hari</th>
                      <th className="py-2 px-3 text-right">Total Upah</th>
                      <th className="py-2 px-3 text-right">Sudah Bayar</th>
                      <th className="py-2 px-3 text-right">Belum Bayar</th>
                      <th className="py-2 px-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                    {stats.perWorker.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 px-3 font-bold text-zinc-900 dark:text-slate-100">
                          {item.nama}
                        </td>
                        <td className="py-2 px-3 text-center font-mono">{item.totalHari}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                          {formatRupiah(item.totalUpah)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatRupiah(item.sudahBayar)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          {formatRupiah(item.belumBayar)}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {item.unpaidIds.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPayTarget({
                                  ids: item.unpaidIds,
                                  label: `Semua upah belum dibayar — ${item.nama} (${item.unpaidIds.length} catatan)`,
                                  total: item.belumBayar,
                                });
                                setPayMode('MANUAL_TAMBANG');
                                setPayTanggal(getWIBTodayString());
                              }}
                              className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Banknote className="w-3 h-3" />
                              <span>Bayar Semua</span>
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              Lunas
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Tabel Riwayat Gaji Harian Tambang */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
        <div className="p-3.5 border-b border-zinc-200 dark:border-slate-700 flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-zinc-50/70 dark:bg-slate-800/50">
          <div className="text-xs font-bold text-zinc-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-sky-600" />
            <span>Riwayat Gaji Harian Karyawan Tambang ({filteredWages.length})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <div className="flex gap-1">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'BELUM_DIBAYAR', label: 'Belum Dibayar' },
                  { id: 'SUDAH_DIBAYAR', label: 'Sudah Dibayar' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className={`px-2.5 py-1 rounded-md border font-bold cursor-pointer ${
                    statusFilter === t.id
                      ? 'bg-sky-700 text-white border-sky-800'
                      : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-300 border-zinc-200 dark:border-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <select
              value={workerFilterId}
              onChange={(e) => setWorkerFilterId(e.target.value)}
              className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
            >
              <option value="ALL">Semua Karyawan</option>
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.nama}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari catatan..."
                className="pl-7 pr-2.5 py-1 rounded-md border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 w-36"
              />
            </div>
          </div>
        </div>

        {filteredWages.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-400">
            Belum ada catatan gaji harian karyawan tambang untuk filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 dark:bg-slate-800/60 text-zinc-600 dark:text-slate-300 border-b border-zinc-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3">Tanggal</th>
                  <th className="py-2.5 px-3">Karyawan</th>
                  <th className="py-2.5 px-3 text-center">Rit / Hari</th>
                  <th className="py-2.5 px-3 text-right">Rincian Upah</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                {filteredWages.map((g) => {
                  const isHarianRow = g.tipeGaji === 'HARIAN';
                  const qtyRow = isHarianRow
                    ? Number(g.jumlahHari) > 0
                      ? Number(g.jumlahHari)
                      : 1
                    : Number(g.jumlahRit) || Number(g.qtyMaterial) || 1;
                  return (
                  <tr key={g.id} className="hover:bg-zinc-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                      <div className="font-bold text-zinc-900 dark:text-slate-100">{g.tanggal}</div>
                      {g.tanggalBayar && (
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                          Bayar: {g.tanggalBayar}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-zinc-900 dark:text-slate-100">
                          {g.namaKaryawanTambang}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            isHarianRow
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                          }`}
                        >
                          {isHarianRow ? 'HARIAN' : 'PER RIT'}
                        </span>
                      </div>
                      {!isHarianRow && g.jenisMaterial && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {g.tujuanAntar === 'TEMPAT_LAIN' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-slate-700 text-zinc-700 dark:text-slate-200 text-[10px] font-bold">
                              TEMPAT LAIN{g.namaTujuanLain ? ` (${g.namaTujuanLain})` : ''} · {g.jenisMaterial} (Non-Stok)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                              WIJAYA KARYA · {g.namaProdukMaterial || `${g.jenisMaterial} PULAU KEMUNING`}
                              {g.stokDitambahkan && g.qtyMaterial ? ` (+${g.qtyMaterial} ${g.satuanMaterial || 'RIT L300'})` : ''}
                            </span>
                          )}
                        </div>
                      )}
                      {g.keterangan && (
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5">
                          {g.keterangan}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold whitespace-nowrap">
                      <div>
                        {qtyRow} {isHarianRow ? 'Hari' : 'Rit'}
                      </div>
                      {!isHarianRow && g.jumlahHari === 0 && (
                        <span className="text-[10px] text-sky-600 dark:text-sky-400">Beda Mat.</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px] text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                      <div>
                        {qtyRow} × @{formatRupiah(g.tarifHarian)}
                        {isHarianRow ? '/hr' : '/rit'}
                      </div>
                      {(g.bonusLembur > 0 || g.potongan > 0) && (
                        <div className="text-[10px]">
                          {g.bonusLembur > 0 ? `+${formatRupiah(g.bonusLembur)}` : ''}
                          {g.bonusLembur > 0 && g.potongan > 0 ? ' · ' : ''}
                          {g.potongan > 0 ? `−${formatRupiah(g.potongan)}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-black text-zinc-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {formatRupiah(g.totalUpah)}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          g.rekeningPembayaran === 'TERMASUK_HARI_SAMA'
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                            : g.statusBayar === 'SUDAH_DIBAYAR'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {g.rekeningPembayaran === 'TERMASUK_HARI_SAMA'
                          ? 'IKUT HARI SAMA'
                          : g.statusBayar === 'SUDAH_DIBAYAR'
                          ? g.dibayarDariKasPt
                            ? `LUNAS · ${g.rekeningPembayaran}`
                            : 'LUNAS · TAMBANG'
                          : 'BELUM DIBAYAR'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {g.rekeningPembayaran === 'TERMASUK_HARI_SAMA' ? null : g.statusBayar === 'BELUM_DIBAYAR' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget({
                                ids: [g.id],
                                label: `${g.namaKaryawanTambang} (${g.tanggal})`,
                                total: g.totalUpah,
                              });
                              setPayMode('MANUAL_TAMBANG');
                              setPayTanggal(getWIBTodayString());
                            }}
                            className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Bayar
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={processingAction === g.id}
                            onClick={() => handleBatalBayar(g)}
                            title="Batalkan status bayar"
                            className="p-1 text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/50 rounded cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={processingAction === g.id}
                          onClick={() => setEditWageTarget(g)}
                          title="Edit catatan gaji tambang"
                          className="p-1 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 rounded cursor-pointer disabled:opacity-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={processingAction === g.id}
                          onClick={() => {
                            setDeleteErrorMsg('');
                            setDeleteTarget(g);
                          }}
                          title="Hapus catatan gaji"
                          className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded cursor-pointer disabled:opacity-50"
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
      </div>

      {/* Modal Konfirmasi Pembayaran Gaji Harian Tambang */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700 w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-black text-sm text-zinc-900 dark:text-slate-100">
                  Bayar Gaji Harian Tambang
                </h3>
                <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">
                  {payTarget.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
              <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                Total Dibayarkan
              </span>
              <span className="font-mono font-black text-base text-emerald-800 dark:text-emerald-300 tabular-nums">
                {formatRupiah(payTarget.total)}
              </span>
            </div>

            <div>
              <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                Tanggal Bayar
              </label>
              <input
                type="text"
                value={payTanggal}
                onChange={(e) => setPayTanggal(e.target.value)}
                placeholder="DD/MM/YYYY"
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayMode('MANUAL_TAMBANG')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  payMode === 'MANUAL_TAMBANG'
                    ? 'bg-emerald-700 text-white border-emerald-800'
                    : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                }`}
              >
                <div className="font-bold text-[11px]">Buku Kas Tambang</div>
                <div
                  className={`text-[10px] ${
                    payMode === 'MANUAL_TAMBANG' ? 'text-emerald-100' : 'text-zinc-500'
                  }`}
                >
                  Terpisah, Rp 0 Kas PT
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPayMode('KAS_PT')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  payMode === 'KAS_PT'
                    ? 'bg-sky-700 text-white border-sky-800'
                    : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700'
                }`}
              >
                <div className="font-bold text-[11px]">Potong Kas / Bank PT</div>
                <div
                  className={`text-[10px] ${
                    payMode === 'KAS_PT' ? 'text-sky-100' : 'text-zinc-500'
                  }`}
                >
                  Kurangi saldo rekening PT
                </div>
              </button>
            </div>

            {payMode === 'KAS_PT' && (
              <RekeningColorPicker
                label="Pilih Rekening PT"
                required
                value={payRekeningKode}
                onChange={setPayRekeningKode}
                accounts={rekeningKasPtOptions}
              />
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3.5 py-2 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={processingAction === 'PAY_MODAL'}
                onClick={handleConfirmPay}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                {processingAction === 'PAY_MODAL' ? 'Memproses...' : 'Konfirmasi Lunas'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Gaji Harian Tambang */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-800/80 w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-black text-sm text-rose-700 dark:text-rose-400">
                  Hapus Catatan Gaji Tambang?
                </h3>
                <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">
                  Tindakan ini akan menghapus catatan gaji dan dicatat otomatis di Log Aktivitas (VOID).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteErrorMsg('');
                }}
                className="p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-zinc-50 dark:bg-slate-800/70 border border-zinc-200 dark:border-slate-700 p-3 space-y-1.5 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 dark:text-slate-400">Karyawan</span>
                <span className="font-bold text-zinc-900 dark:text-slate-100">{deleteTarget.namaKaryawanTambang}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 dark:text-slate-400">Tanggal</span>
                <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">{deleteTarget.tanggal}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 dark:text-slate-400">Nominal Gaji</span>
                <span className="font-mono font-black text-rose-700 dark:text-rose-400">
                  {formatRupiah(deleteTarget.totalUpah)}
                </span>
              </div>
              {deleteTarget.stokDitambahkan && (Number(deleteTarget.qtyMaterial) || 0) > 0 && (
                <div className="pt-1.5 mt-1.5 border-t border-zinc-200 dark:border-slate-700 text-amber-800 dark:text-amber-300 font-semibold">
                  Stok {deleteTarget.namaProdukMaterial || deleteTarget.jenisMaterial} akan dikembalikan (−{deleteTarget.qtyMaterial}{' '}
                  {deleteTarget.satuanMaterial || 'RIT L300'}).
                </div>
              )}
              {deleteTarget.statusBayar === 'SUDAH_DIBAYAR' && deleteTarget.dibayarDariKasPt && (
                <div className="pt-1.5 mt-1.5 border-t border-zinc-200 dark:border-slate-700 text-sky-800 dark:text-sky-300 font-semibold">
                  Saldo rekening {deleteTarget.rekeningPembayaran} akan dikembalikan (+{formatRupiah(deleteTarget.totalUpah)}).
                </div>
              )}
            </div>

            {deleteErrorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteErrorMsg}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteErrorMsg('');
                }}
                className="px-3.5 py-2 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={processingAction === deleteTarget.id}
                onClick={handleConfirmDeleteWage}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{processingAction === deleteTarget.id ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Catatan Gaji Harian Tambang */}
      <ModalEditGajiTambang
        isOpen={Boolean(editWageTarget)}
        onClose={() => setEditWageTarget(null)}
        rekeningList={rekeningList}
        initialWage={editWageTarget}
        onSuccess={async (_updated, msg) => {
          setErrorMsg('');
          setSuccessMsg(msg);
          await loadData();
          onRefreshGlobal?.();
        }}
      />
    </div>
  );
};
