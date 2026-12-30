import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ExternalLink,
  HardHat,
  Landmark,
  Mountain,
  PackagePlus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  KaryawanTambang,
  Mitra,
  NotaSilangRecordSummary,
  Produk,
  Rekening,
  RekeningKoranMitraSummary,
  TransaksiPembelianBarang,
} from '../../server/types.ts';
import { api } from '../../api/client.ts';
import { formatRupiah, getWIBTodayString } from '../../utils/format.ts';
import { SearchableMitraSelect } from '../common/SearchableMitraSelect.tsx';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import { ImageUploadZone } from '../common/ImageUploadZone.tsx';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';
import { PanelKaryawanTambang } from './PanelKaryawanTambang.tsx';

type TambangSection = 'MATERIAL' | 'KARYAWAN';
type SubModeTambang = 'STOK_PT_L300' | 'BON_MITRA' | 'BAYAR_LUNAS_PT';
type LogFilterTambang = 'ALL' | SubModeTambang;

interface CartTambangRow {
  id: string;
  kodeProduk?: string;
  namaBarang: string;
  qty: number;
  satuan: string;
  harga: number;
  markup: number;
}

interface UnifiedTambangLogRow {
  id: string;
  source: 'PEMBELIAN_BARANG' | 'NOTA_SILANG';
  alur: SubModeTambang;
  tanggal: string;
  jam: string;
  sortKey: number;
  namaPihak: string;
  idMitraPihak?: string;
  divisi?: string;
  itemsSummary: Array<{ nama: string; qty: number; satuan: string; harga: number }>;
  hakTambang: number;
  tagihanBuyer: number;
  rekeningInfo?: string;
  keterangan: string;
  statusLabel: string;
  statusTone: 'sky' | 'amber' | 'emerald';
}

interface Props {
  mitraList: Mitra[];
  rekeningList: Rekening[];
  produkList?: Produk[];
  onSuccess: (receipt: ReceiptData) => void;
  onRefresh: () => void;
  onHistoryChanged: () => void;
  onOpenRekeningKoranMitra?: (idMitra: string) => void;
}

const MATERIAL_QUICK_PRESETS = [
  { label: 'PASIR', satuan: 'METER KUBIK' },
  { label: 'KORAL', satuan: 'METER KUBIK' },
  { label: 'BATU', satuan: 'METER KUBIK' },
  { label: 'SPLIT', satuan: 'METER KUBIK' },
];

const PENGANGKUT_PRESETS = [
  'Ambil Sendiri di Lokasi',
  'JONI — Mobil L300',
];

function parseDateToSortKey(tanggal?: string, jam?: string, createdAt?: string): number {
  if (createdAt) {
    const ms = Date.parse(createdAt);
    if (Number.isFinite(ms)) return ms;
  }
  const parts = String(tanggal || '').split('/');
  if (parts.length === 3) {
    const [dd, mm, yyyy] = parts;
    const t = String(jam || '00:00:00').replace(/\./g, ':');
    const ms = Date.parse(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T${t}+07:00`);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

export const PanelNotaSilangTambang: React.FC<Props> = ({
  mitraList,
  rekeningList,
  produkList = [],
  onSuccess,
  onRefresh,
  onHistoryChanged,
  onOpenRekeningKoranMitra,
}) => {
  const activeMitras = useMemo(
    () => mitraList.filter((m) => m.status === 'AKTIF'),
    [mitraList]
  );

  // Auto-resolve TAMBANG PULAU KEMUNING (MTR-274657)
  const tambangMitra = useMemo(
    () =>
      activeMitras.find((m) => m.id === 'MTR-274657') ||
      activeMitras.find((m) => /TAMBANG\s+PULAU\s+KEMUNING/i.test(m.nama)) ||
      activeMitras.find((m) => /TAMBANG/i.test(m.nama)),
    [activeMitras]
  );

  const [activeSection, setActiveSection] = useState<TambangSection>('MATERIAL');
  const [subMode, setSubMode] = useState<SubModeTambang>('STOK_PT_L300');
  const [rkTambang, setRkTambang] = useState<RekeningKoranMitraSummary | null>(null);
  const [stokHistory, setStokHistory] = useState<TransaksiPembelianBarang[]>([]);
  const [notaSilangTambangList, setNotaSilangTambangList] = useState<NotaSilangRecordSummary[]>([]);
  const [karyawanTambangList, setKaryawanTambangList] = useState<KaryawanTambang[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Daftar Anggota Mitra Proyek Tambang (disimpan permanen di server DB)
  const [anggotaMitraIds, setAnggotaMitraIds] = useState<string[]>([]);
  const [namaProyekTambang, setNamaProyekTambang] = useState<string>('Proyek Bersama Tambang Pulau Kemuning');
  const [showManageAnggota, setShowManageAnggota] = useState<boolean>(false);
  const [candidateAnggotaId, setCandidateAnggotaId] = useState<string>('');
  const [savingAnggota, setSavingAnggota] = useState<boolean>(false);

  // Filter buku pengeluaran proyek tambang
  const [logFilter, setLogFilter] = useState<LogFilterTambang>('ALL');
  const [logSearch, setLogSearch] = useState<string>('');

  // Pembeli state (untuk BON_MITRA & BAYAR_LUNAS_PT)
  const pembeliOptions = useMemo(
    () => activeMitras.filter((m) => m.id !== tambangMitra?.id),
    [activeMitras, tambangMitra?.id]
  );

  const anggotaMitraObjects = useMemo(() => {
    const map = new Map(pembeliOptions.map((m) => [m.id, m]));
    return anggotaMitraIds
      .map((id) => map.get(id))
      .filter((m): m is Mitra => Boolean(m));
  }, [anggotaMitraIds, pembeliOptions]);

  const nonAnggotaMitraOptions = useMemo(() => {
    const set = new Set(anggotaMitraIds);
    return pembeliOptions.filter((m) => !set.has(m.id));
  }, [anggotaMitraIds, pembeliOptions]);

  const [idMitraPembeli, setIdMitraPembeli] = useState<string>('');
  const [pilihSemuaMitraDiBon, setPilihSemuaMitraDiBon] = useState<boolean>(false);
  const [tipePembeliLunas, setTipePembeliLunas] = useState<'UMUM' | 'MITRA'>('UMUM');
  const [namaPembeliUmum, setNamaPembeliUmum] = useState<string>('');

  // Pembayaran masuk Kas/Bank PT (khusus BAYAR_LUNAS_PT — mirip DP Parabot)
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

  const [metodeBayarKasPt, setMetodeBayarKasPt] = useState<'TUNAI' | 'TRANSFER'>('TUNAI');
  const [rekeningTujuanKasPt, setRekeningTujuanKasPt] = useState<string>('KAS01');

  // Produk material untuk mode STOK_PT_L300 (tambah stok Divisi Wijaya Karya)
  const materialProdukOptions = useMemo(() => {
    const active = produkList.filter((p) => p.status === 'AKTIF');
    const mats = active.filter(
      (p) =>
        /MATERIAL/i.test(p.kategori || '') ||
        /PASIR|KORAL|BATU|SPLIT|SIRTU/i.test(p.nama || '')
    );
    return mats.length > 0 ? mats : active;
  }, [produkList]);

  // Shared metadata
  const [tanggalInput, setTanggalInput] = useState<string>(getWIBTodayString());
  const [noNotaToko, setNoNotaToko] = useState<string>('');
  const [pengangkut, setPengangkut] = useState<string>('JONI — Mobil L300');
  const [divisiStokPt, setDivisiStokPt] = useState<string>('Wijaya Karya');
  const [keterangan, setKeterangan] = useState<string>('');
  const [fotoNota, setFotoNota] = useState<string>('');

  // Form item
  const [selectedKodeProduk, setSelectedKodeProduk] = useState<string>('');
  const [namaBarangInput, setNamaBarangInput] = useState<string>('');
  const [qtyInput, setQtyInput] = useState<string>('1');
  const [satuanInput, setSatuanInput] = useState<string>('METER KUBIK');
  const [hargaInput, setHargaInput] = useState<string>('');
  const [markupInput, setMarkupInput] = useState<string>('0');
  const [cart, setCart] = useState<CartTambangRow[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadTambangData = async () => {
    if (!tambangMitra?.id) return;
    setLoadingData(true);
    try {
      const [rk, pbList, nsList, cfg, ktList] = await Promise.all([
        api.getRekeningKoranMitra(tambangMitra.id).catch(() => null),
        api.getPembelianBarang().catch(() => [] as TransaksiPembelianBarang[]),
        api.getNotaSilangList().catch(() => [] as NotaSilangRecordSummary[]),
        api.getTambangProyekConfig().catch(() => null),
        api.getKaryawanTambangList().catch(() => [] as KaryawanTambang[]),
      ]);
      if (rk) setRkTambang(rk);
      setStokHistory((pbList || []).filter((p) => p.idMitra === tambangMitra.id));
      setNotaSilangTambangList(
        (nsList || []).filter((n) => n.idMitraAnakPerusahaan === tambangMitra.id)
      );
      setKaryawanTambangList(ktList || []);
      if (cfg) {
        setAnggotaMitraIds(Array.isArray(cfg.anggotaMitraIds) ? cfg.anggotaMitraIds : []);
        if (cfg.namaProyek) setNamaProyekTambang(cfg.namaProyek);
      }
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    loadTambangData();
  }, [tambangMitra?.id]);

  // Adjust default pengangkut & default product when switching modes
  useEffect(() => {
    if (subMode === 'STOK_PT_L300') {
      setPengangkut('JONI — Mobil L300');
      setDivisiStokPt('Wijaya Karya');
      if (materialProdukOptions.length > 0 && !selectedKodeProduk) {
        const first = materialProdukOptions[0];
        setSelectedKodeProduk(first.kode);
        setNamaBarangInput(first.nama);
        setSatuanInput(first.satuan || 'METER KUBIK');
        setHargaInput(String(first.hargaBeli || ''));
      }
      setCart((prev) => prev.filter((r) => Boolean(r.kodeProduk)));
    } else if (pengangkut === 'JONI — Mobil L300') {
      setPengangkut('Ambil Sendiri di Lokasi');
    }
  }, [subMode, materialProdukOptions]);

  // Default selected pembeli: utamakan anggota mitra proyek tambang
  useEffect(() => {
    if (subMode === 'BON_MITRA' && !pilihSemuaMitraDiBon && anggotaMitraObjects.length > 0) {
      if (!anggotaMitraObjects.some((m) => m.id === idMitraPembeli)) {
        setIdMitraPembeli(anggotaMitraObjects[0].id);
      }
    } else if (!idMitraPembeli && pembeliOptions.length > 0) {
      setIdMitraPembeli(pembeliOptions[0].id);
    }
  }, [subMode, pilihSemuaMitraDiBon, anggotaMitraObjects, pembeliOptions, idMitraPembeli]);

  const handleSaveAnggotaIds = async (nextIds: string[], infoText: string) => {
    if (!tambangMitra) return;
    setErrorMsg('');
    setSavingAnggota(true);
    try {
      const saved = await api.saveTambangProyekConfig({
        idMitraTambang: tambangMitra.id,
        namaProyek: namaProyekTambang,
        anggotaMitraIds: nextIds,
      });
      setAnggotaMitraIds(saved.anggotaMitraIds);
      setSuccessMsg(infoText);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan daftar anggota Mitra Proyek Tambang.');
    } finally {
      setSavingAnggota(false);
    }
  };

  const handleAddAnggota = async (mitraId: string) => {
    const cleanId = String(mitraId || '').trim();
    if (!cleanId || anggotaMitraIds.includes(cleanId)) return;
    const target = pembeliOptions.find((m) => m.id === cleanId);
    const nextIds = [...anggotaMitraIds, cleanId];
    await handleSaveAnggotaIds(
      nextIds,
      `Mitra "${target?.nama || cleanId}" ditambahkan ke Proyek Bersama Tambang Pulau Kemuning.`
    );
    setCandidateAnggotaId('');
  };

  const handleRemoveAnggota = async (mitraId: string) => {
    const target = pembeliOptions.find((m) => m.id === mitraId);
    const nextIds = anggotaMitraIds.filter((id) => id !== mitraId);
    await handleSaveAnggotaIds(
      nextIds,
      `Mitra "${target?.nama || mitraId}" dihapus dari daftar anggota Proyek Tambang (histori transaksi tetap aman).`
    );
  };

  const handleSelectProdukStok = (kode: string) => {
    setSelectedKodeProduk(kode);
    const prd = materialProdukOptions.find((p) => p.kode === kode);
    if (prd) {
      setNamaBarangInput(prd.nama);
      setSatuanInput(prd.satuan || 'METER KUBIK');
      setHargaInput(String(prd.hargaBeli || ''));
    }
  };

  const handleAddItem = () => {
    setErrorMsg('');
    const isStokPt = subMode === 'STOK_PT_L300';
    if (isStokPt && !selectedKodeProduk) {
      setErrorMsg('Pilih produk stok material Divisi Wijaya Karya terlebih dahulu.');
      return;
    }
    const nama = namaBarangInput.trim();
    const qty = Number(qtyInput) || 0;
    const harga = Number(hargaInput) || 0;
    const markup = isStokPt ? 0 : Math.max(0, Number(markupInput) || 0);

    if (!nama) {
      setErrorMsg('Nama material wajib diisi (contoh: PASIR / KORAL / BATU).');
      return;
    }
    if (qty <= 0) {
      setErrorMsg('Qty / volume harus lebih dari 0.');
      return;
    }
    if (harga <= 0) {
      setErrorMsg('Harga satuan Tambang harus lebih dari Rp 0.');
      return;
    }

    setCart((prev) => [
      ...prev,
      {
        id: `TMB-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kodeProduk: isStokPt ? selectedKodeProduk : undefined,
        namaBarang: nama,
        qty,
        satuan: satuanInput.trim().toUpperCase() || 'METER KUBIK',
        harga,
        markup,
      },
    ]);
    if (!isStokPt) setNamaBarangInput('');
    setQtyInput('1');
    if (!isStokPt) setHargaInput('');
    setMarkupInput('0');
  };

  const totalHppTambang = useMemo(
    () => cart.reduce((s, r) => s + Math.round(r.qty * r.harga), 0),
    [cart]
  );
  const totalMarkupPt = useMemo(
    () =>
      subMode === 'STOK_PT_L300'
        ? 0
        : cart.reduce((s, r) => s + Math.round(r.qty * Math.max(0, r.markup)), 0),
    [cart, subMode]
  );
  const totalTagihanPembeli = totalHppTambang + totalMarkupPt;

  const selectedPembeliObj = useMemo(
    () => pembeliOptions.find((m) => m.id === idMitraPembeli),
    [pembeliOptions, idMitraPembeli]
  );

  const selectedRekeningObj = useMemo(
    () => rekeningKasPtOptions.find((r) => r.kode === rekeningTujuanKasPt),
    [rekeningKasPtOptions, rekeningTujuanKasPt]
  );

  const displayPembeliNama =
    subMode === 'STOK_PT_L300'
      ? `Stok ${divisiStokPt}`
      : subMode === 'BAYAR_LUNAS_PT' && tipePembeliLunas === 'UMUM'
      ? namaPembeliUmum.trim() || 'Pembeli Langsung'
      : selectedPembeliObj?.nama || 'Anggota Mitra';

  // Build unified Buku Pencatatan Pengeluaran Material Proyek Tambang
  const unifiedLogs = useMemo<UnifiedTambangLogRow[]>(() => {
    const rows: UnifiedTambangLogRow[] = [];

    for (const pb of stokHistory) {
      rows.push({
        id: pb.noPembelian,
        source: 'PEMBELIAN_BARANG',
        alur: 'STOK_PT_L300',
        tanggal: pb.tanggal,
        jam: pb.jam || '00:00:00',
        sortKey: parseDateToSortKey(pb.tanggal, pb.jam, pb.createdAt),
        namaPihak: `Divisi ${pb.divisi || 'Wijaya Karya'}`,
        divisi: pb.divisi || 'Wijaya Karya',
        itemsSummary: (pb.items || []).map((it) => ({
          nama: it.namaProduk,
          qty: it.qty,
          satuan: it.satuan,
          harga: it.hargaBeliSatuan,
        })),
        hakTambang: Number(pb.totalNominal) || 0,
        tagihanBuyer: Number(pb.totalNominal) || 0,
        rekeningInfo: 'TIT01 (Stok Masuk · Rp 0 Kas)',
        keterangan: pb.keterangan || '',
        statusLabel: pb.status === 'LUNAS' ? 'STOK MASUK · LUNAS' : 'STOK MASUK · TITIP',
        statusTone: 'sky',
      });
    }

    for (const ns of notaSilangTambangList) {
      const isLunas = ns.modeNotaSilang === 'BAYAR_LUNAS_KAS_PT';
      const hppItems = (ns.items || []).reduce((s, it) => s + (Number(it.subtotal) || 0), 0);
      const hakTambang = hppItems > 0 ? hppItems : Number(ns.totalNominal) || 0;
      rows.push({
        id: ns.noNotaSilang,
        source: 'NOTA_SILANG',
        alur: isLunas ? 'BAYAR_LUNAS_PT' : 'BON_MITRA',
        tanggal: ns.tanggal,
        jam: ns.jam || '00:00:00',
        sortKey: parseDateToSortKey(ns.tanggal, ns.jam, ns.createdAt),
        namaPihak: ns.namaMitra,
        idMitraPihak: ns.idMitra,
        itemsSummary: (ns.items || []).map((it) => ({
          nama: it.namaBarang,
          qty: it.qty,
          satuan: it.satuan,
          harga: it.harga,
        })),
        hakTambang,
        tagihanBuyer: Number(ns.totalNominal) || hakTambang,
        rekeningInfo: isLunas
          ? `${ns.metodeBayarKasPt || 'TUNAI'} → ${ns.rekeningTujuanKasPt || 'KAS01'}`
          : 'BON01 (Tanpa Stok WK)',
        keterangan: ns.keterangan || '',
        statusLabel: isLunas
          ? 'LUNAS → KAS PT'
          : ns.statusPiutangMitra === 'LUNAS'
          ? 'MITRA · BON LUNAS'
          : 'MITRA · BON AKTIF',
        statusTone: isLunas ? 'emerald' : 'amber',
      });
    }

    return rows.sort((a, b) => b.sortKey - a.sortKey);
  }, [stokHistory, notaSilangTambangList]);

  const summaryStats = useMemo(() => {
    let totalHakTambang = 0;
    let totalWijayaKarya = 0;
    let countWijayaKarya = 0;
    let totalAnggotaMitra = 0;
    let countAnggotaMitra = 0;
    let totalLangsungKasPt = 0;
    let countLangsungKasPt = 0;

    const perPihakMap = new Map<
      string,
      { label: string; alur: SubModeTambang; count: number; totalHak: number; totalTagihan: number; idMitra?: string }
    >();

    for (const row of unifiedLogs) {
      totalHakTambang += row.hakTambang;
      if (row.alur === 'STOK_PT_L300') {
        totalWijayaKarya += row.hakTambang;
        countWijayaKarya += 1;
      } else if (row.alur === 'BON_MITRA') {
        totalAnggotaMitra += row.hakTambang;
        countAnggotaMitra += 1;
      } else {
        totalLangsungKasPt += row.hakTambang;
        countLangsungKasPt += 1;
      }

      const key = `${row.alur}__${row.idMitraPihak || row.namaPihak}`;
      const existing = perPihakMap.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalHak += row.hakTambang;
        existing.totalTagihan += row.tagihanBuyer;
      } else {
        perPihakMap.set(key, {
          label: row.namaPihak,
          alur: row.alur,
          count: 1,
          totalHak: row.hakTambang,
          totalTagihan: row.tagihanBuyer,
          idMitra: row.idMitraPihak,
        });
      }
    }

    return {
      totalHakTambang,
      totalWijayaKarya,
      countWijayaKarya,
      totalAnggotaMitra,
      countAnggotaMitra,
      totalLangsungKasPt,
      countLangsungKasPt,
      rekapPerPihak: Array.from(perPihakMap.values()).sort((a, b) => b.totalHak - a.totalHak),
    };
  }, [unifiedLogs]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return unifiedLogs.filter((row) => {
      if (logFilter !== 'ALL' && row.alur !== logFilter) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        row.namaPihak.toLowerCase().includes(q) ||
        row.keterangan.toLowerCase().includes(q) ||
        row.itemsSummary.some((i) => i.nama.toLowerCase().includes(q))
      );
    });
  }, [unifiedLogs, logFilter, logSearch]);

  const handleSubmit = async () => {
    setErrorMsg('');
    setSuccessMsg('');

    if (!tambangMitra) {
      setErrorMsg('Mitra TAMBANG PULAU KEMUNING tidak ditemukan di Master Mitra.');
      return;
    }

    const isStokPt = subMode === 'STOK_PT_L300';
    let itemsToSubmit = cart;

    if (itemsToSubmit.length === 0 && namaBarangInput.trim() && Number(hargaInput) > 0) {
      if (isStokPt && !selectedKodeProduk) {
        setErrorMsg('Pilih produk stok material Divisi Wijaya Karya terlebih dahulu.');
        return;
      }
      itemsToSubmit = [
        {
          id: 'AUTO-1',
          kodeProduk: isStokPt ? selectedKodeProduk : undefined,
          namaBarang: namaBarangInput.trim(),
          qty: Math.max(0.01, Number(qtyInput) || 1),
          satuan: satuanInput.trim().toUpperCase() || 'METER KUBIK',
          harga: Math.round(Number(hargaInput) || 0),
          markup: isStokPt ? 0 : Math.max(0, Math.round(Number(markupInput) || 0)),
        },
      ];
    }

    if (itemsToSubmit.length === 0) {
      setErrorMsg('Tambahkan minimal 1 item material ke keranjang terlebih dahulu.');
      return;
    }

    const cleanPengangkut =
      pengangkut.trim() || (isStokPt ? 'JONI — Mobil L300' : 'Ambil Sendiri di Lokasi');
    const ketParts = [
      `[Proyek Tambang Pulau Kemuning · ${
        isStokPt
          ? `Stok ${divisiStokPt}`
          : subMode === 'BAYAR_LUNAS_PT'
          ? 'Pembeli Langsung → Kas PT'
          : 'Anggota Mitra Proyek · Non-Stok WK'
      } · ${cleanPengangkut}]`,
      keterangan.trim(),
    ].filter(Boolean);
    const fullKeterangan = ketParts.join(' ');

    setSubmitting(true);
    try {
      if (isStokPt) {
        const pbRes = await api.processPembelianBarang({
          idMitra: tambangMitra.id,
          noFakturSupplier: noNotaToko.trim() || undefined,
          fotoNota: fotoNota || undefined,
          divisi: divisiStokPt,
          tanggal: tanggalInput,
          metodePembayaran: 'HUTANG',
          items: itemsToSubmit.map((it) => ({
            kodeProduk: it.kodeProduk!,
            qty: it.qty,
            hargaBeliSatuan: it.harga,
          })),
          keterangan: fullKeterangan,
        });

        const totalNom =
          Number(pbRes.totalNominal) ||
          itemsToSubmit.reduce((s, r) => s + Math.round(r.qty * r.harga), 0);
        setSuccessMsg(
          `Material untuk Divisi ${divisiStokPt} (${pbRes.noPembelian}) berhasil dicatat! Stok ${divisiStokPt} bertambah otomatis & hak ${tambangMitra.nama} sebesar ${formatRupiah(totalNom)} masuk Saldo Titip/Hutang RK Tambang (Kas PT Rp 0).`
        );
        setCart([]);
        setNoNotaToko('');
        setKeterangan('');
        setFotoNota('');
        await loadTambangData();
        onRefresh();

        onSuccess({
          title: `BUKTI MATERIAL MASUK STOK ${divisiStokPt.toUpperCase()} (PROYEK TAMBANG)`,
          subtitle: `${tambangMitra.nama} → Stok Divisi ${divisiStokPt} | ${cleanPengangkut}`,
          nomorTransaksi: pbRes.noPembelian,
          tanggal: pbRes.tanggal,
          jam: pbRes.jam,
          mitra: tambangMitra.nama,
          rekening: 'TIT01 — Saldo Titip/Hutang Tambang (Kas PT Rp 0)',
          kategori: 'NOTA_SILANG',
          fotoNota: pbRes.fotoNota,
          items: (pbRes.items || []).map((i) => ({
            nama: i.namaProduk,
            qty: i.qty,
            satuan: i.satuan,
            harga: i.hargaBeliSatuan,
            subtotal: i.subtotal,
          })),
          detailRows: [
            { label: 'Penyedia Material', value: tambangMitra.nama },
            { label: 'Divisi Penerima Stok', value: `${divisiStokPt} (+Stok bertambah otomatis)`, highlight: true },
            { label: 'Pengangkut / Armada', value: cleanPengangkut },
            { label: 'No. Nota / Ritase', value: noNotaToko.trim() || '-' },
            { label: 'Status Pembayaran', value: 'Saldo Titip / Hutang Tambang (Rp 0 Kas PT)' },
          ],
          total: totalNom,
        });
      } else {
        const isLunas = subMode === 'BAYAR_LUNAS_PT';
        const isUmum = isLunas && tipePembeliLunas === 'UMUM';
        if (!isUmum && !idMitraPembeli) {
          setErrorMsg('Pilih Mitra pengambil material terlebih dahulu.');
          setSubmitting(false);
          return;
        }
        if (isLunas && !rekeningTujuanKasPt) {
          setErrorMsg('Pilih rekening Kas / Bank PT penerima uang.');
          setSubmitting(false);
          return;
        }

        const res = await api.processNotaSilang({
          idMitraPengambil: isUmum ? 'UMUM' : idMitraPembeli,
          tipePembeli: isLunas ? tipePembeliLunas : 'MITRA',
          namaPembeliUmum: isUmum ? namaPembeliUmum.trim() || 'Pembeli Langsung Tambang' : undefined,
          idMitraAnakPerusahaan: tambangMitra.id,
          modeNotaSilang: isLunas ? 'BAYAR_LUNAS_KAS_PT' : 'SESAMA_MITRA',
          metodeBayarKasPt: isLunas ? metodeBayarKasPt : undefined,
          rekeningTujuanKasPt: isLunas ? rekeningTujuanKasPt : undefined,
          tanggal: tanggalInput,
          noNotaToko: noNotaToko.trim() || undefined,
          fotoNota: fotoNota || undefined,
          keterangan: fullKeterangan,
          items: itemsToSubmit.map((it) => ({
            namaBarang: it.namaBarang,
            qty: it.qty,
            satuan: it.satuan,
            harga: it.harga,
            markup: it.markup,
          })),
        });

        const totalHpp = res.bukuAnakPerusahaan
          ? Number(res.bukuAnakPerusahaan.totalNominal) || totalHppTambang
          : totalHppTambang;
        const totalTagih = Number(res.totalNominal) || totalTagihanPembeli;
        const labaPt = Math.max(0, totalTagih - totalHpp);
        const rekLabel = selectedRekeningObj?.nama || rekeningTujuanKasPt;

        setSuccessMsg(
          isLunas
            ? `Pembeli langsung ${res.mitraPengambilNama} (${res.noNotaSilang}) tersimpan! Uang ${metodeBayarKasPt} ${formatRupiah(totalTagih)} masuk ${rekLabel}, & hak milik ${tambangMitra.nama} (${formatRupiah(totalHpp)}) otomatis tercatat di RK Tambang (pola sama seperti DP Parabot)${labaPt > 0 ? ` [Margin/Ongkir PT: +${formatRupiah(labaPt)}]` : ''}.`
            : `Pengambilan anggota mitra ${res.mitraPengambilNama} (${res.noNotaSilang}) tersimpan! Tidak menambah stok Wijaya Karya. Bon ${res.mitraPengambilNama} +${formatRupiah(totalTagih)} & hak ${tambangMitra.nama} +${formatRupiah(totalHpp)} masuk RK Tambang${labaPt > 0 ? ` [Margin/Ongkir PT: +${formatRupiah(labaPt)}]` : ''}.`
        );

        setCart([]);
        setNamaBarangInput('');
        setQtyInput('1');
        setHargaInput('');
        setMarkupInput('0');
        setNoNotaToko('');
        setKeterangan('');
        setFotoNota('');
        setNamaPembeliUmum('');
        await loadTambangData();
        onHistoryChanged();
        onRefresh();

        onSuccess({
          title: isLunas
            ? 'BUKTI PEMBELI LANGSUNG TAMBANG (UANG MASUK PT · HAK TAMBANG)'
            : 'BUKTI MATERIAL ANGGOTA MITRA PROYEK TAMBANG (NON-STOK WK)',
          subtitle: `${displayPembeliNama} ⇄ ${tambangMitra.nama} | ${cleanPengangkut}`,
          nomorTransaksi: res.noNotaSilang,
          tanggal: res.penjualanMitra.tanggal,
          jam: res.penjualanMitra.jam,
          mitra: res.mitraPengambilNama,
          rekening: isLunas
            ? `LUNAS (${metodeBayarKasPt}) → ${rekLabel} (${rekeningTujuanKasPt})`
            : 'BON01 (Piutang Anggota Mitra) ⇄ TIT01 (Hak Tambang)',
          kategori: 'NOTA_SILANG',
          fotoNota: res.penjualanMitra.fotoNota,
          items: itemsToSubmit.map((it) => {
            const hJual = it.harga + it.markup;
            return {
              nama:
                it.markup > 0
                  ? `${it.namaBarang} (+Markup/Ongkir ${formatRupiah(it.markup)})`
                  : it.namaBarang,
              qty: it.qty,
              satuan: it.satuan,
              harga: hJual,
              subtotal: Math.round(it.qty * hJual),
            };
          }),
          detailRows: [
            { label: 'Penyedia Material', value: tambangMitra.nama },
            { label: 'Efek Stok Wijaya Karya', value: 'Tidak menambah stok (langsung keluar dari Tambang)' },
            { label: 'Pengangkut / Sopir', value: cleanPengangkut },
            { label: 'No. Nota / Ritase', value: noNotaToko.trim() || '-' },
            {
              label: `Hak Milik ${tambangMitra.nama} (RK TIT01)`,
              value: formatRupiah(totalHpp),
              highlight: true,
            },
            ...(labaPt > 0 ? [{ label: 'Margin / Ongkir PT', value: `+${formatRupiah(labaPt)}` }] : []),
          ],
          total: totalTagih,
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan transaksi Proyek Bersama Tambang Pulau Kemuning.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLog = async (row: UnifiedTambangLogRow) => {
    setErrorMsg('');
    setDeletingId(row.id);
    try {
      if (row.source === 'PEMBELIAN_BARANG') {
        await api.deletePembelianBarang(row.id);
        setSuccessMsg(
          `Transaksi stok ${row.id} dibatalkan. Stok ${row.divisi || 'Wijaya Karya'} & saldo Tambang dikembalikan.`
        );
      } else {
        await api.deleteNotaSilang(row.id);
        setSuccessMsg(
          `Nota proyek tambang ${row.id} dibatalkan. Kas/Bon & saldo hak Tambang otomatis dikembalikan.`
        );
        onHistoryChanged();
      }
      await loadTambangData();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membatalkan pencatatan Proyek Tambang.');
    } finally {
      setDeletingId(null);
    }
  };

  if (!tambangMitra) {
    return (
      <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
        Mitra <strong>TAMBANG PULAU KEMUNING</strong> belum ditemukan di Master Mitra. Pastikan mitra tersebut berstatus AKTIF.
      </div>
    );
  }

  const sisaBonTambang = Number(rkTambang?.sisaBonBersih) || 0;
  const sisaTitipTambang = Number(rkTambang?.sisaTitipanBersih) || 0;

  return (
    <div className="space-y-4">
      {/* Header Banner Proyek Bersama Tambang Pulau Kemuning */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/70 dark:bg-amber-950/40 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-amber-600 text-white shrink-0">
            <Mountain className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-black text-sm text-amber-950 dark:text-amber-100">
                {namaProyekTambang}
              </span>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/70 text-amber-950 dark:text-amber-100">
                {tambangMitra.kode}
              </span>
            </div>
            <p className="text-[11px] text-amber-900/85 dark:text-amber-200/90 mt-0.5 leading-relaxed">
              Satu buku pencatatan untuk semua material keluar dari <strong>{tambangMitra.nama}</strong>:
              ambil untuk stok <strong>Wijaya Karya</strong>, diambil <strong>Anggota Mitra Proyek</strong> (non-stok),
              maupun <strong>Pembeli Langsung</strong> yang bayar ke PT dulu seperti pola <strong>DP Parabot</strong>.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70">
            <div className="text-[10px] text-zinc-500 dark:text-slate-400">Bon Aktif Tambang ke PT</div>
            <div className="font-mono font-black text-rose-600 dark:text-rose-400 tabular-nums">
              {formatRupiah(sisaBonTambang)}
            </div>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70">
            <div className="text-[10px] text-zinc-500 dark:text-slate-400">Saldo Titip / Hak Tambang</div>
            <div className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatRupiah(sisaTitipTambang)}
            </div>
          </div>
          {onOpenRekeningKoranMitra && (
            <button
              type="button"
              onClick={() => onOpenRekeningKoranMitra(tambangMitra.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka RK Tambang</span>
            </button>
          )}
        </div>
      </div>

      {/* Switcher Sub-Menu Khusus Tambang: Material vs Karyawan & Gaji Harian */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-1.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setActiveSection('MATERIAL')}
          className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold text-xs transition-all cursor-pointer ${
            activeSection === 'MATERIAL'
              ? 'bg-amber-700 text-white'
              : 'text-zinc-700 dark:text-slate-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
          }`}
        >
          <Mountain className="w-4 h-4 shrink-0" />
          <span>Material &amp; Nota Silang Tambang</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('KARYAWAN')}
          className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold text-xs transition-all cursor-pointer ${
            activeSection === 'KARYAWAN'
              ? 'bg-sky-700 text-white'
              : 'text-zinc-700 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-sky-950/30'
          }`}
        >
          <HardHat className="w-4 h-4 shrink-0" />
          <span>
            Karyawan &amp; Gaji Harian Tambang ({karyawanTambangList.filter((w) => w.status === 'AKTIF').length})
          </span>
        </button>
      </div>

      {activeSection === 'KARYAWAN' ? (
        <PanelKaryawanTambang
          rekeningList={rekeningList}
          onRefreshGlobal={onRefresh}
          onOpenRekeningKoranMitra={onOpenRekeningKoranMitra}
          onWorkersChanged={(list) => setKaryawanTambangList(list)}
        />
      ) : (
        <>
      {/* Daftar Anggota Mitra Proyek Tambang (tersimpan permanen) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-slate-100">
            <Users className="w-4 h-4 text-amber-600" />
            <span>Anggota Mitra Proyek Tambang</span>
            <span className="text-[11px] font-mono text-zinc-500 dark:text-slate-400">
              ({anggotaMitraObjects.length} mitra + Divisi Wijaya Karya)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowManageAnggota((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-bold text-[11px] hover:bg-amber-100 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{showManageAnggota ? 'Tutup Kelola' : '+ Tambah / Kelola Anggota'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 font-bold">
            <PackagePlus className="w-3.5 h-3.5" />
            <span>Wijaya Karya (Internal · +Stok)</span>
          </div>
          {anggotaMitraObjects.map((m) => (
            <div
              key={m.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200 font-bold"
            >
              <span>{m.nama}</span>
              <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">({m.kode})</span>
              <button
                type="button"
                disabled={savingAnggota}
                onClick={() => handleRemoveAnggota(m.id)}
                title={`Hapus ${m.nama} dari proyek tambang`}
                className="p-0.5 text-rose-500 hover:text-rose-700 rounded cursor-pointer disabled:opacity-40"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          {anggotaMitraObjects.length === 0 && (
            <span className="text-[11px] text-zinc-500 dark:text-slate-400 italic">
              Belum ada mitra tambahan didaftarkan. Klik "+ Tambah / Kelola Anggota" untuk memasukkan nama seperti Mak Jumadi.
            </span>
          )}
        </div>

        {showManageAnggota && (
          <div className="pt-2.5 border-t border-zinc-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end gap-2.5">
            <div className="flex-1 text-xs">
              <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                Pilih Mitra dari Master Mitra untuk didaftarkan ke Proyek Tambang
              </label>
              <SearchableMitraSelect
                mitras={nonAnggotaMitraOptions}
                value={candidateAnggotaId}
                onChange={setCandidateAnggotaId}
                placeholder="Cari nama mitra (cth: MAK JUMADI)..."
                searchPlaceholder="Ketik nama mitra..."
                accent="amber"
              />
            </div>
            <button
              type="button"
              disabled={!candidateAnggotaId || savingAnggota}
              onClick={() => handleAddAnggota(candidateAnggotaId)}
              className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold text-xs cursor-pointer shrink-0"
            >
              {savingAnggota ? 'Menyimpan...' : 'Daftarkan ke Proyek'}
            </button>
          </div>
        )}
      </div>

      {/* Ringkasan 4 KPI Akumulasi Proyek Tambang */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-3">
          <div className="text-[11px] text-zinc-500 dark:text-slate-400 font-medium">
            Total Hak Tambang Tercatat
          </div>
          <div className="font-mono font-black text-base text-zinc-900 dark:text-slate-100 tabular-nums mt-0.5">
            {formatRupiah(summaryStats.totalHakTambang)}
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5">{unifiedLogs.length} pencatatan</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-sky-200 dark:border-sky-800/70 p-3">
          <div className="text-[11px] text-sky-700 dark:text-sky-400 font-semibold">
            1. Wijaya Karya (+Stok)
          </div>
          <div className="font-mono font-black text-base text-sky-800 dark:text-sky-300 tabular-nums mt-0.5">
            {formatRupiah(summaryStats.totalWijayaKarya)}
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5">{summaryStats.countWijayaKarya} ritase masuk stok</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-800/70 p-3">
          <div className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold">
            2. Anggota Mitra (Non-Stok)
          </div>
          <div className="font-mono font-black text-base text-amber-800 dark:text-amber-300 tabular-nums mt-0.5">
            {formatRupiah(summaryStats.totalAnggotaMitra)}
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5">{summaryStats.countAnggotaMitra} pengambilan</div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800/70 p-3">
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
            3. Pembeli Langsung (Kas PT)
          </div>
          <div className="font-mono font-black text-base text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
            {formatRupiah(summaryStats.totalLangsungKasPt)}
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5">{summaryStats.countLangsungKasPt} transaksi (≈ DP Parabot)</div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Input Form + Keranjang */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-4">
          {/* 3 Kartu Alur */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-4 space-y-3 text-xs">
            <div className="font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider text-[11px]">
              Pilih Siapa yang Mengambil Material dari Tambang Pulau Kemuning
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setSubMode('STOK_PT_L300')}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  subMode === 'STOK_PT_L300'
                    ? 'bg-sky-700 text-white border-sky-800'
                    : 'bg-sky-50/50 dark:bg-sky-950/30 text-sky-950 dark:text-sky-200 border-sky-200 dark:border-sky-800/70 hover:bg-sky-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-black text-xs">
                  <span>1. Wijaya Karya</span>
                  <Truck className="w-4 h-4 shrink-0" />
                </div>
                <p
                  className={`text-[10px] mt-1 leading-snug ${
                    subMode === 'STOK_PT_L300' ? 'text-sky-100' : 'text-zinc-600 dark:text-slate-300'
                  }`}
                >
                  Ambil pakai L300 (Joni) · <strong>+Stok Divisi Wijaya Karya</strong> &amp; +Titip Tambang
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSubMode('BON_MITRA')}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  subMode === 'BON_MITRA'
                    ? 'bg-amber-700 text-white border-amber-800'
                    : 'bg-amber-50/50 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 hover:bg-amber-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-black text-xs">
                  <span>2. Anggota Mitra</span>
                  <Users className="w-4 h-4 shrink-0" />
                </div>
                <p
                  className={`text-[10px] mt-1 leading-snug ${
                    subMode === 'BON_MITRA' ? 'text-amber-100' : 'text-zinc-600 dark:text-slate-300'
                  }`}
                >
                  Mitra proyek (cth: Mak Jumadi) · <strong>TIDAK tambah stok</strong> Wijaya Karya
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSubMode('BAYAR_LUNAS_PT')}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  subMode === 'BAYAR_LUNAS_PT'
                    ? 'bg-emerald-700 text-white border-emerald-800'
                    : 'bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-black text-xs">
                  <span>3. Pembeli Langsung</span>
                  <Banknote className="w-4 h-4 shrink-0" />
                </div>
                <p
                  className={`text-[10px] mt-1 leading-snug ${
                    subMode === 'BAYAR_LUNAS_PT'
                      ? 'text-emerald-100'
                      : 'text-zinc-600 dark:text-slate-300'
                  }`}
                >
                  Datang ke tambang (cth: Zul Padang) · Bayar ke PT, <strong>hak Tambang</strong> (≈ DP Parabot)
                </p>
              </button>
            </div>

            {/* Detail Pengambil sesuai Alur */}
            {subMode === 'STOK_PT_L300' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Divisi Tujuan Stok (+Stok Otomatis)
                  </label>
                  <select
                    value={divisiStokPt}
                    onChange={(e) => setDivisiStokPt(e.target.value)}
                    className="w-full px-3 py-2 border border-sky-300 dark:border-sky-700 rounded-lg font-bold bg-sky-50/40 dark:bg-sky-950/30"
                  >
                    <option value="Wijaya Karya">Wijaya Karya</option>
                    <option value="Gudang Wijaya Agro">Gudang Wijaya Agro</option>
                    <option value="Wijaya Transport">Wijaya Transport</option>
                    <option value="PT Wijaya Agro Perkasa">PT Wijaya Agro Perkasa</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Pengangkut / Armada
                  </label>
                  <input
                    type="text"
                    value={pengangkut}
                    onChange={(e) => setPengangkut(e.target.value)}
                    placeholder="JONI — Mobil L300"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-semibold bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3 pt-2 border-t border-zinc-100 dark:border-slate-800">
                {subMode === 'BON_MITRA' && (
                  <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-900 dark:text-amber-200">
                    Material langsung diterima mitra pengambil — <strong>TIDAK menambah stok material Divisi Wijaya Karya</strong>.
                  </div>
                )}

                {subMode === 'BON_MITRA' && anggotaMitraObjects.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-700 dark:text-slate-200 text-[11px]">
                        Pilih Cepat Anggota Mitra Proyek Tambang:
                      </span>
                      <button
                        type="button"
                        onClick={() => setPilihSemuaMitraDiBon((v) => !v)}
                        className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        {pilihSemuaMitraDiBon ? 'Filter Anggota Proyek' : 'Cari dari Semua Mitra'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {anggotaMitraObjects.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setIdMitraPembeli(m.id)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            idMitraPembeli === m.id
                              ? 'bg-amber-700 text-white border-amber-800'
                              : 'bg-white dark:bg-slate-800 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:bg-amber-50'
                          }`}
                        >
                          {m.nama}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    {subMode === 'BAYAR_LUNAS_PT' ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <label className="font-bold text-zinc-700 dark:text-slate-200">
                            Pembeli Langsung di Tambang
                          </label>
                          <div className="inline-flex rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-0.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setTipePembeliLunas('UMUM')}
                              className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                                tipePembeliLunas === 'UMUM'
                                  ? 'bg-emerald-700 text-white'
                                  : 'text-emerald-900 dark:text-emerald-200'
                              }`}
                            >
                              Umum
                            </button>
                            <button
                              type="button"
                              onClick={() => setTipePembeliLunas('MITRA')}
                              className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                                tipePembeliLunas === 'MITRA'
                                  ? 'bg-emerald-700 text-white'
                                  : 'text-emerald-900 dark:text-emerald-200'
                              }`}
                            >
                              Mitra
                            </button>
                          </div>
                        </div>
                        {tipePembeliLunas === 'UMUM' ? (
                          <div className="relative">
                            <User className="w-3.5 h-3.5 text-emerald-700 absolute left-3 top-2.5" />
                            <input
                              type="text"
                              value={namaPembeliUmum}
                              onChange={(e) => setNamaPembeliUmum(e.target.value)}
                              placeholder="Cth: ZUL PADANG"
                              className="w-full pl-8 pr-3 py-2 border border-emerald-300 dark:border-emerald-700 rounded-lg font-semibold bg-white dark:bg-slate-900"
                            />
                          </div>
                        ) : (
                          <SearchableMitraSelect
                            mitras={pembeliOptions}
                            value={idMitraPembeli}
                            onChange={setIdMitraPembeli}
                            placeholder="Cari & pilih mitra..."
                            searchPlaceholder="Ketik nama mitra..."
                            accent="emerald"
                          />
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <label className="font-bold text-zinc-700 dark:text-slate-200">
                            Mitra Pengambil <span className="text-rose-500">*</span>
                          </label>
                          {selectedPembeliObj && !anggotaMitraIds.includes(selectedPembeliObj.id) && (
                            <button
                              type="button"
                              disabled={savingAnggota}
                              onClick={() => handleAddAnggota(selectedPembeliObj.id)}
                              className="text-[10px] font-bold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                            >
                              + Simpan sbg Anggota Proyek
                            </button>
                          )}
                        </div>
                        <SearchableMitraSelect
                          mitras={
                            !pilihSemuaMitraDiBon && anggotaMitraObjects.length > 0
                              ? anggotaMitraObjects
                              : pembeliOptions
                          }
                          value={idMitraPembeli}
                          onChange={setIdMitraPembeli}
                          placeholder="Cari mitra (cth: MAK JUMADI)..."
                          searchPlaceholder="Ketik nama mitra..."
                          accent="amber"
                        />
                      </>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-bold text-zinc-700 dark:text-slate-200">
                      Pengangkut / Sopir
                    </label>
                    <input
                      type="text"
                      value={pengangkut}
                      onChange={(e) => setPengangkut(e.target.value)}
                      placeholder="Ambil Sendiri / JONI (L300)"
                      className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-semibold bg-white dark:bg-slate-900"
                    />
                    <div className="flex flex-wrap gap-1">
                      {Array.from(
                        new Set([
                          ...PENGANGKUT_PRESETS,
                          ...karyawanTambangList
                            .filter((w) => w.status === 'AKTIF')
                            .map((w) => `${w.nama} — ${w.jabatan}`),
                        ])
                      ).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setPengangkut(preset)}
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                            pengangkut === preset
                              ? 'bg-amber-600 text-white border-amber-700'
                              : 'bg-zinc-50 dark:bg-slate-800 text-zinc-700 dark:text-slate-300 border-zinc-200 dark:border-slate-700'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {subMode === 'BAYAR_LUNAS_PT' && (
                  <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 space-y-2.5">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                        <Landmark className="w-4 h-4" />
                        Uang Masuk Kas/Bank PT Dulu (Hak Tambang ≈ DP Parabot)
                      </span>
                      <div className="inline-flex rounded-lg border border-emerald-300 bg-white dark:bg-slate-900 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setMetodeBayarKasPt('TUNAI');
                            setRekeningTujuanKasPt('KAS01');
                          }}
                          className={`px-2.5 py-0.5 rounded font-bold cursor-pointer ${
                            metodeBayarKasPt === 'TUNAI'
                              ? 'bg-emerald-700 text-white'
                              : 'text-emerald-900 dark:text-emerald-200'
                          }`}
                        >
                          Tunai (KAS01)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMetodeBayarKasPt('TRANSFER');
                            const bank = rekeningKasPtOptions.find((r) => r.kode !== 'KAS01');
                            if (bank) setRekeningTujuanKasPt(bank.kode);
                          }}
                          className={`px-2.5 py-0.5 rounded font-bold cursor-pointer ${
                            metodeBayarKasPt === 'TRANSFER'
                              ? 'bg-emerald-700 text-white'
                              : 'text-emerald-900 dark:text-emerald-200'
                          }`}
                        >
                          Transfer Bank
                        </button>
                      </div>
                    </div>
                    <RekeningColorPicker
                      label="Pilih Rekening Penerima"
                      required
                      value={rekeningTujuanKasPt}
                      onChange={(val) => {
                        setRekeningTujuanKasPt(val);
                        setMetodeBayarKasPt(val === 'KAS01' ? 'TUNAI' : 'TRANSFER');
                      }}
                      accounts={rekeningKasPtOptions}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Tanggal, No Nota, Keterangan */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-100 dark:border-slate-800">
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Tanggal</label>
                <input
                  type="text"
                  value={tanggalInput}
                  onChange={(e) => setTanggalInput(e.target.value)}
                  placeholder="DD/MM/YYYY"
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  No. Nota / Ritase (Opsional)
                </label>
                <input
                  type="text"
                  value={noNotaToko}
                  onChange={(e) => setNoNotaToko(e.target.value)}
                  placeholder="Cth: RIT-01"
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Catatan Lokasi / Tujuan
                </label>
                <input
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Cth: Kirim ke lokasi proyek..."
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Input Material */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                {subMode === 'STOK_PT_L300' ? (
                  <PackagePlus className="w-4 h-4 text-sky-600" />
                ) : (
                  <ShoppingCart className="w-4 h-4 text-amber-600" />
                )}
                <span>
                  {subMode === 'STOK_PT_L300'
                    ? `Material Masuk Stok Divisi ${divisiStokPt}`
                    : 'Material Keluar dari Tambang Pulau Kemuning'}
                </span>
              </div>
              {subMode !== 'STOK_PT_L300' && (
                <div className="flex flex-wrap gap-1">
                  {MATERIAL_QUICK_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setNamaBarangInput(preset.label);
                        setSatuanInput(preset.satuan);
                      }}
                      className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-[10px] font-bold hover:bg-amber-200 cursor-pointer"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {subMode === 'STOK_PT_L300' ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-5">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Produk Stok Material <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedKodeProduk}
                    onChange={(e) => handleSelectProdukStok(e.target.value)}
                    className="w-full px-3 py-2 border border-sky-300 dark:border-sky-700 rounded-lg font-bold bg-white dark:bg-slate-900"
                  >
                    {materialProdukOptions.map((p) => (
                      <option key={p.kode} value={p.kode}>
                        {p.kode} — {p.nama} ({p.satuan})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Qty</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold text-center"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Satuan</label>
                  <input
                    type="text"
                    value={satuanInput}
                    readOnly
                    className="w-full px-2.5 py-2 border border-zinc-200 dark:border-slate-800 rounded-lg bg-zinc-50 dark:bg-slate-800/50 text-zinc-600 dark:text-slate-400 font-semibold text-center"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Harga Beli Tambang (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={hargaInput}
                    onChange={(e) => setHargaInput(e.target.value)}
                    placeholder="50000"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-4">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Material <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={namaBarangInput}
                    onChange={(e) => setNamaBarangInput(e.target.value)}
                    placeholder="PASIR / KORAL / BATU"
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Qty</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="w-full px-2 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold text-center"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">Satuan</label>
                  <select
                    value={satuanInput}
                    onChange={(e) => setSatuanInput(e.target.value)}
                    className="w-full px-2 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-semibold"
                  >
                    <option value="METER KUBIK">M³</option>
                    <option value="RIT">RIT</option>
                    <option value="MOBIL">MOBIL</option>
                    <option value="L300">L300</option>
                    <option value="DUMP">DUMP</option>
                    <option value="TON">TON</option>
                    <option value="KG">KG</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                    Harga Tambang *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={hargaInput}
                    onChange={(e) => setHargaInput(e.target.value)}
                    placeholder="50000"
                    className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                    +Ongkir/Margin
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={markupInput}
                    onChange={(e) => setMarkupInput(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 border border-emerald-300 dark:border-emerald-700 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-slate-800">
              <div className="text-xs text-zinc-600 dark:text-slate-300">
                Subtotal baris:{' '}
                <strong className="font-mono tabular-nums text-zinc-900 dark:text-slate-100">
                  {formatRupiah(
                    (Number(qtyInput) || 0) *
                      ((Number(hargaInput) || 0) +
                        (subMode === 'STOK_PT_L300' ? 0 : Math.max(0, Number(markupInput) || 0)))
                  )}
                </strong>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Item</span>
              </button>
            </div>

            <div className="pt-2 border-t border-zinc-100 dark:border-slate-800">
              <ImageUploadZone
                label="Upload Foto Surat Jalan / Nota Tambang (Opsional)"
                sublabel="Bukti muat dari Tambang Pulau Kemuning"
                value={fotoNota}
                onChange={setFotoNota}
              />
            </div>
          </div>
        </div>

        {/* Right: Keranjang + Ringkasan Dampak */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div
              className={`p-3.5 text-white flex items-center justify-between ${
                subMode === 'STOK_PT_L300'
                  ? 'bg-sky-800'
                  : subMode === 'BAYAR_LUNAS_PT'
                  ? 'bg-emerald-800'
                  : 'bg-amber-800'
              }`}
            >
              <span className="text-xs font-bold uppercase tracking-wider">
                Keranjang Material ({cart.length} Item)
              </span>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-[11px] text-rose-200 hover:text-white underline cursor-pointer"
                >
                  Kosongkan
                </button>
              )}
            </div>

            <div className="p-4 space-y-3 text-xs">
              {cart.length === 0 ? (
                <div className="py-6 text-center text-zinc-400 dark:text-slate-500">
                  Belum ada material di keranjang. Anda bisa langsung klik Simpan jika sudah mengisi 1 baris di sebelah kiri.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {cart.map((row) => (
                    <div
                      key={row.id}
                      className="p-2.5 rounded-lg border border-zinc-200 dark:border-slate-700 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-zinc-900 dark:text-slate-100 truncate">
                          {row.kodeProduk ? `${row.kodeProduk} — ` : ''}
                          {row.namaBarang}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500 dark:text-slate-400">
                          {row.qty} {row.satuan} × {formatRupiah(row.harga)}
                          {row.markup > 0 ? ` (+${formatRupiah(row.markup)} ongkir/margin)` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                          {formatRupiah(Math.round(row.qty * (row.harga + row.markup)))}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCart((p) => p.filter((x) => x.id !== row.id))}
                          className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Ringkasan Dampak Akuntansi */}
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-slate-800/70 border border-zinc-200 dark:border-slate-700 space-y-1.5 text-[11px]">
                <div className="font-bold text-zinc-700 dark:text-slate-200 uppercase tracking-wider text-[10px]">
                  Ringkasan Efek Pembukuan Otomatis
                </div>
                {subMode === 'STOK_PT_L300' ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">1. Stok Divisi {divisiStokPt}:</span>
                      <strong className="text-sky-700 dark:text-sky-400">
                        +{cart.reduce((s, r) => s + r.qty, 0)} unit
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">2. RK {tambangMitra.nama}:</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        +Titip {formatRupiah(totalHppTambang)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">3. Kas / Bank PT:</span>
                      <strong className="font-mono">Rp 0 (Non-Kas)</strong>
                    </div>
                  </>
                ) : subMode === 'BAYAR_LUNAS_PT' ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">
                        1. Masuk {selectedRekeningObj?.kode || rekeningTujuanKasPt}:
                      </span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        +{formatRupiah(totalTagihanPembeli)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">2. Hak {tambangMitra.nama} (RK):</span>
                      <strong className="font-mono text-amber-700 dark:text-amber-400">
                        +Titip {formatRupiah(totalHppTambang)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">3. Stok Wijaya Karya:</span>
                      <strong>Tidak berubah</strong>
                    </div>
                    {totalMarkupPt > 0 && (
                      <div className="flex justify-between">
                        <span className="text-zinc-600 dark:text-slate-300">4. Margin / Ongkir PT:</span>
                        <strong className="font-mono text-emerald-600">+{formatRupiah(totalMarkupPt)}</strong>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">1. Bon {displayPembeliNama}:</span>
                      <strong className="font-mono text-rose-600 dark:text-rose-400">
                        +{formatRupiah(totalTagihanPembeli)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">2. Hak {tambangMitra.nama} (RK):</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        +Titip {formatRupiah(totalHppTambang)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-600 dark:text-slate-300">3. Stok Wijaya Karya:</span>
                      <strong>Tidak berubah</strong>
                    </div>
                    {totalMarkupPt > 0 && (
                      <div className="flex justify-between">
                        <span className="text-zinc-600 dark:text-slate-300">4. Margin / Ongkir PT:</span>
                        <strong className="font-mono text-emerald-600">+{formatRupiah(totalMarkupPt)}</strong>
                      </div>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                disabled={
                  submitting ||
                  (cart.length === 0 && (!namaBarangInput.trim() || Number(hargaInput) <= 0))
                }
                onClick={handleSubmit}
                className={`w-full py-2.5 px-4 rounded-xl text-white font-bold text-sm disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 ${
                  subMode === 'STOK_PT_L300'
                    ? 'bg-sky-700 hover:bg-sky-800'
                    : subMode === 'BAYAR_LUNAS_PT'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                {subMode === 'STOK_PT_L300' ? (
                  <PackagePlus className="w-4 h-4" />
                ) : subMode === 'BAYAR_LUNAS_PT' ? (
                  <Banknote className="w-4 h-4" />
                ) : (
                  <Users className="w-4 h-4" />
                )}
                <span>
                  {submitting
                    ? 'Menyimpan...'
                    : subMode === 'STOK_PT_L300'
                    ? `Simpan → +Stok ${divisiStokPt}`
                    : subMode === 'BAYAR_LUNAS_PT'
                    ? `Simpan Lunas → Kas PT (${formatRupiah(totalTagihanPembeli)})`
                    : `Simpan Anggota Mitra (${formatRupiah(totalTagihanPembeli)})`}
                </span>
              </button>
            </div>
          </div>

          {/* Rekap Pengambilan Per Anggota / Pihak */}
          {summaryStats.rekapPerPihak.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-slate-800/70 border-b border-zinc-200 dark:border-slate-700 text-[11px] font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider">
                Rekap Per Pihak Pengambil
              </div>
              <div className="divide-y divide-zinc-100 dark:divide-slate-800 max-h-56 overflow-y-auto text-xs">
                {summaryStats.rekapPerPihak.map((item, idx) => (
                  <div key={idx} className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-900 dark:text-slate-100 truncate">
                        {item.label}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {item.alur === 'STOK_PT_L300'
                          ? 'Masuk Stok'
                          : item.alur === 'BAYAR_LUNAS_PT'
                          ? 'Pembeli Langsung (Kas PT)'
                          : 'Anggota Mitra (Non-Stok)'}{' '}
                        · {item.count} transaksi
                      </div>
                    </div>
                    <div className="text-right font-mono font-bold text-zinc-900 dark:text-slate-100 tabular-nums shrink-0">
                      {formatRupiah(item.totalHak)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Buku Lengkap Pencatatan Pengeluaran Material Proyek Tambang (Gabungan 3 Alur) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
        <div className="p-3.5 border-b border-zinc-200 dark:border-slate-700 flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-amber-50/40 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-slate-100">
            <Mountain className="w-4 h-4 text-amber-600" />
            <span>Buku Pengeluaran Material Proyek {tambangMitra.nama} ({filteredLogs.length})</span>
            {loadingData && <span className="text-[11px] font-normal text-zinc-500">Memuat...</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1 text-[11px]">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'STOK_PT_L300', label: 'Wijaya Karya (+Stok)' },
                  { id: 'BON_MITRA', label: 'Anggota Mitra' },
                  { id: 'BAYAR_LUNAS_PT', label: 'Pembeli Langsung' },
                ] as Array<{ id: LogFilterTambang; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLogFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md border font-bold cursor-pointer ${
                    logFilter === tab.id
                      ? 'bg-amber-700 text-white border-amber-800'
                      : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-300 border-zinc-200 dark:border-slate-700'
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
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Cari nama / material..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-44"
              />
            </div>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-400 dark:text-slate-500">
            Belum ada pencatatan material keluar dari Tambang Pulau Kemuning untuk filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 dark:bg-slate-800/60 text-zinc-600 dark:text-slate-300 border-b border-zinc-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3">No. / Tanggal</th>
                  <th className="py-2.5 px-3">Pengambil / Pembeli</th>
                  <th className="py-2.5 px-3">Material &amp; Qty</th>
                  <th className="py-2.5 px-3 text-right">Hak Tambang</th>
                  <th className="py-2.5 px-3 text-right">Tagihan / Kas</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                {filteredLogs.map((row) => (
                  <tr key={`${row.source}-${row.id}`} className="hover:bg-zinc-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                      <div className="font-bold text-zinc-900 dark:text-slate-100">{row.id}</div>
                      <div className="text-[10px] text-zinc-500">
                        {row.tanggal} · {row.jam}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-zinc-900 dark:text-slate-100">{row.namaPihak}</div>
                      {row.rekeningInfo && (
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          {row.rekeningInfo}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {row.itemsSummary.map((it, idx) => (
                        <div key={idx} className="font-semibold text-zinc-800 dark:text-slate-200">
                          {it.nama} — {it.qty} {it.satuan} @ {formatRupiah(it.harga)}
                        </div>
                      ))}
                      {row.keterangan && (
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                          {row.keterangan}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {formatRupiah(row.hakTambang)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {formatRupiah(row.tagihanBuyer)}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.statusTone === 'sky'
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                            : row.statusTone === 'emerald'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {row.statusLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <button
                        type="button"
                        disabled={deletingId === row.id}
                        onClick={() => handleDeleteLog(row)}
                        className="px-2 py-1 rounded text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === row.id ? 'Batal...' : 'Batal'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
};
