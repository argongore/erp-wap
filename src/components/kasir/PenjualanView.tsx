import React, { useState, useEffect, useRef } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import {
  ShoppingCart,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Sparkles,
  Users,
  Handshake,
  Tag,
  DollarSign,
  Package,
  RotateCcw,
  Search,
  Phone,
  MapPin,
  Check,
  Building2,
  Info,
  Pencil,
  History,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  Mountain,
  Leaf,
  X,
  Truck,
} from 'lucide-react';
import {
  Mitra,
  Produk,
  Rekening,
  StokBarang,
  StokHasilBumi,
  TransaksiPenjualan,
  ItemInventaris,
  MasterItemPengeluaran,
  isKategoriAlatNonStok,
  isProdukTanpaStok,
  getLinkedHasilBumiKode,
  isTanpaDivisi,
} from '../../server/types.ts';
import { formatRupiah, dmyToIsoInput, normalizeDateToDmy } from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import { useFuzzyMitraMatches } from '../../utils/nameSimilarity.ts';
import { FuzzyNameWarningCard } from '../common/FuzzyNameWarningCard.tsx';
import {
  ArusKasDivisiSelectorCard,
  DoubleCheckVerifikasiPanel,
  isRealTransferBankAccount,
  useDivisiOptions,
} from '../common/DoubleCheckVerifikasiPanel.tsx';

interface Props {
  mode?: 'TOKO' | 'SEWA_ALAT';
  produkList: Produk[];
  stokList: StokBarang[];
  stokHasilBumiList?: StokHasilBumi[];
  mitraList: Mitra[];
  rekeningList: Rekening[];
  penjualanList?: TransaksiPenjualan[];
  inventarisList?: ItemInventaris[];
  onSuccess: (receipt: ReceiptData) => void;
  onRefresh: () => void;
  onOpenLabaRugi?: () => void;
  onNavigateToKulakan?: () => void;
  onNavigateToSewaAlat?: () => void;
  onNavigateToPenjualan?: () => void;
  onNavigateToMasterProduk?: () => void;
}

interface CartItem {
  kodeProduk: string;
  nama: string;
  satuan: string;
  qty: number;
  hargaBeli: number; // HPP Modal
  hargaSugesti: number; // Suggested Price
  harga: number; // Negotiated / Deal Price
  subtotal: number;
  labaKotor: number;
  stokTersedia: number;
  isNonStokAlat?: boolean;
}

function sanitizeDecimalTyping(raw: string): string {
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  let hasSep = false;
  let out = '';
  for (const ch of cleaned) {
    if (ch === ',' || ch === '.') {
      if (!hasSep) {
        out += ch;
        hasSep = true;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function parseDecimalId(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.round(raw * 10000) / 10000;
  }
  const normalized = String(raw || '')
    .trim()
    .replace(/,/g, '.');
  if (!normalized || normalized === '.') return 0;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 10000) / 10000;
}

interface CategoryVisualTheme {
  dot: string;
  leftBorder: string;
  headerBg: string;
  headerText: string;
  tagBg: string;
  tagText: string;
  tagBorder: string;
}

const CATEGORY_PALETTES: CategoryVisualTheme[] = [
  {
    dot: 'bg-amber-400',
    leftBorder: 'border-l-amber-400',
    headerBg: 'bg-amber-950/70 border-amber-800/70',
    headerText: 'text-amber-300',
    tagBg: 'bg-amber-950/80',
    tagText: 'text-amber-300',
    tagBorder: 'border-amber-700/80',
  },
  {
    dot: 'bg-emerald-400',
    leftBorder: 'border-l-emerald-400',
    headerBg: 'bg-emerald-950/70 border-emerald-800/70',
    headerText: 'text-emerald-300',
    tagBg: 'bg-emerald-950/80',
    tagText: 'text-emerald-300',
    tagBorder: 'border-emerald-700/80',
  },
  {
    dot: 'bg-cyan-400',
    leftBorder: 'border-l-cyan-400',
    headerBg: 'bg-cyan-950/70 border-cyan-800/70',
    headerText: 'text-cyan-300',
    tagBg: 'bg-cyan-950/80',
    tagText: 'text-cyan-300',
    tagBorder: 'border-cyan-700/80',
  },
  {
    dot: 'bg-sky-400',
    leftBorder: 'border-l-sky-400',
    headerBg: 'bg-sky-950/70 border-sky-800/70',
    headerText: 'text-sky-300',
    tagBg: 'bg-sky-950/80',
    tagText: 'text-sky-300',
    tagBorder: 'border-sky-700/80',
  },
  {
    dot: 'bg-violet-400',
    leftBorder: 'border-l-violet-400',
    headerBg: 'bg-violet-950/70 border-violet-800/70',
    headerText: 'text-violet-300',
    tagBg: 'bg-violet-950/80',
    tagText: 'text-violet-300',
    tagBorder: 'border-violet-700/80',
  },
  {
    dot: 'bg-lime-400',
    leftBorder: 'border-l-lime-400',
    headerBg: 'bg-lime-950/70 border-lime-800/70',
    headerText: 'text-lime-300',
    tagBg: 'bg-lime-950/80',
    tagText: 'text-lime-300',
    tagBorder: 'border-lime-700/80',
  },
  {
    dot: 'bg-orange-400',
    leftBorder: 'border-l-orange-400',
    headerBg: 'bg-orange-950/70 border-orange-800/70',
    headerText: 'text-orange-300',
    tagBg: 'bg-orange-950/80',
    tagText: 'text-orange-300',
    tagBorder: 'border-orange-700/80',
  },
  {
    dot: 'bg-fuchsia-400',
    leftBorder: 'border-l-fuchsia-400',
    headerBg: 'bg-fuchsia-950/70 border-fuchsia-800/70',
    headerText: 'text-fuchsia-300',
    tagBg: 'bg-fuchsia-950/80',
    tagText: 'text-fuchsia-300',
    tagBorder: 'border-fuchsia-700/80',
  },
];

function getCategoryVisualTheme(rawCategory?: string): CategoryVisualTheme {
  const norm = String(rawCategory || 'LAINNYA')
    .trim()
    .toUpperCase()
    .replace(/_/g, ' ');
  if (norm.includes('MATERIAL') || norm.includes('BANGUNAN')) return CATEGORY_PALETTES[0];
  if (norm.includes('PUPUK')) return CATEGORY_PALETTES[1];
  if (norm.includes('OBAT') || norm.includes('HERBISIDA') || norm.includes('PESTISIDA')) return CATEGORY_PALETTES[2];
  if (norm.includes('ALAT') || norm.includes('JASA') || norm.includes('SEWA')) return CATEGORY_PALETTES[3];
  if (norm.includes('SEMBAKO') || norm.includes('KONSUMSI')) return CATEGORY_PALETTES[4];
  if (norm.includes('BIBIT') || norm.includes('BENIH')) return CATEGORY_PALETTES[5];
  if (norm.includes('PAKAN') || norm.includes('TERNAK')) return CATEGORY_PALETTES[6];

  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_PALETTES[hash % CATEGORY_PALETTES.length];
}

export const PenjualanView: React.FC<Props> = ({
  mode = 'TOKO',
  produkList,
  stokList,
  stokHasilBumiList = [],
  mitraList,
  rekeningList,
  penjualanList = [],
  inventarisList = [],
  onSuccess,
  onRefresh,
  onOpenLabaRugi,
  onNavigateToKulakan,
  onNavigateToSewaAlat,
  onNavigateToPenjualan,
  onNavigateToMasterProduk,
}) => {
  const isSewaAlatMode = mode === 'SEWA_ALAT';
  const [editTxId, setEditTxId] = useState<string | null>(null);
  const [masterPengeluaranItems, setMasterPengeluaranItems] = useState<MasterItemPengeluaran[]>([]);
  const [kategoriPengeluaran, setKategoriPengeluaran] = useState<string>('SOLAR');
  const [selectedInventarisId, setSelectedInventarisId] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    api
      .getMasterItemPengeluaran()
      .then((items) => {
        if (!cancelled && Array.isArray(items) && items.length > 0) {
          setMasterPengeluaranItems(items);
          setKategoriPengeluaran((prev) =>
            items.some((x) => x.nama.toUpperCase() === prev.toUpperCase())
              ? prev
              : items[0].nama
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Normalized stock lookup map by uppercase trimmed kode
  const stokByKode = React.useMemo(() => {
    const map = new Map<string, StokBarang>();
    for (const s of stokList) {
      map.set(String(s.kode || '').trim().toUpperCase(), s);
    }
    return map;
  }, [stokList]);

  // Lookup komoditas Stok Hasil Bumi (mis. HB-01 KOPI untuk KOPI PREMIUM Okussa)
  const stokHbByKode = React.useMemo(() => {
    const map = new Map<string, StokHasilBumi>();
    for (const hb of stokHasilBumiList) {
      map.set(String(hb.kode || '').trim().toUpperCase(), hb);
    }
    return map;
  }, [stokHasilBumiList]);

  const getLinkedHbForProduct = React.useCallback(
    (p: Produk | undefined | null): StokHasilBumi | undefined => {
      if (!p) return undefined;
      const hbKode = getLinkedHasilBumiKode(p);
      if (!hbKode) return undefined;
      return stokHbByKode.get(hbKode);
    },
    [stokHbByKode]
  );

  const getStokQty = React.useCallback(
    (kode: string | undefined) => {
      if (!kode) return 0;
      return Math.round((Number(stokByKode.get(String(kode).trim().toUpperCase())?.stok) || 0) * 10000) / 10000;
    },
    [stokByKode]
  );

  const isItemTanpaStok = React.useCallback(
    (p: Produk | undefined | null) => {
      if (!p) return false;
      const st = stokByKode.get(String(p.kode || '').trim().toUpperCase());
      return Boolean(st?.tanpaStok || isProdukTanpaStok(p) || isKategoriAlatNonStok(p.kategori));
    },
    [stokByKode]
  );

  // Membedakan produk khusus menu "Sewa Alat & Armada" vs produk toko biasa yang tidak memakai stok (misal: TUKAR BUBUK OKUSSA)
  const isItemSewaAlat = React.useCallback((p: Produk | undefined | null) => {
    if (!p) return false;
    if (isKategoriAlatNonStok(p.kategori)) return true;
    const namaUp = String(p.nama || '').trim().toUpperCase();
    return (
      namaUp.startsWith('SEWA ') ||
      namaUp.includes('EXCA') ||
      namaUp.includes('DUMP') ||
      namaUp.includes('TOING') ||
      namaUp.includes('TOWING')
    );
  }, []);

  const produkByKode = React.useMemo(() => {
    const map = new Map<string, Produk>();
    for (const p of produkList) {
      map.set(String(p.kode || '').trim().toUpperCase(), p);
    }
    return map;
  }, [produkList]);

  const isSewaAlatTransaction = React.useCallback(
    (pj: TransaksiPenjualan) => {
      const items = pj.items || [];
      if (items.length === 0) return false;
      return items.every((it) => {
        const prod = produkByKode.get(String(it.kodeProduk || '').trim().toUpperCase());
        if (prod) return isItemSewaAlat(prod);
        const namaUp = String(it.namaProduk || '').trim().toUpperCase();
        return (
          namaUp.startsWith('SEWA ') ||
          namaUp.includes('EXCA') ||
          namaUp.includes('DUMP') ||
          namaUp.includes('TOING') ||
          namaUp.includes('TOWING')
        );
      });
    },
    [produkByKode, isItemSewaAlat]
  );

  const activeProducts = React.useMemo(() => {
    const list = produkList.filter((p) => {
      if (p.status !== 'AKTIF') return false;
      const isSewa = isItemSewaAlat(p);
      return isSewaAlatMode ? isSewa : !isSewa;
    });
    // Urutkan produk siap jual (stok > 0 atau produk Tanpa Stok) di bagian paling atas
    return [...list].sort((a, b) => {
      const readyA = getStokQty(a.kode) > 0 || isItemTanpaStok(a);
      const readyB = getStokQty(b.kode) > 0 || isItemTanpaStok(b);
      if (readyA && !readyB) return -1;
      if (!readyA && readyB) return 1;
      return a.nama.localeCompare(b.nama, 'id');
    });
  }, [produkList, getStokQty, isItemTanpaStok, isItemSewaAlat, isSewaAlatMode]);

  const inStockProducts = React.useMemo(
    () => activeProducts.filter((p) => getStokQty(p.kode) > 0 || isItemTanpaStok(p)),
    [activeProducts, getStokQty, isItemTanpaStok]
  );

  const filteredHistoryList = React.useMemo(
    () =>
      penjualanList.filter((pj) => {
        if (pj.isNotaSilang) return false;
        const isAlatTx = isSewaAlatTransaction(pj);
        return isSewaAlatMode ? isAlatTx : !isAlatTx;
      }),
    [penjualanList, isSewaAlatTransaction, isSewaAlatMode]
  );

  const availableBanks = React.useMemo(
    () => rekeningList.filter(isRealTransferBankAccount),
    [rekeningList]
  );
  const divisiOptions = useDivisiOptions();

  // Buyer type: 'UMUM' (Pelanggan umum/eceran) or 'REKANAN' (Mitra rekanan bisnis/grosir)
  const [tipePembeli, setTipePembeli] = useState<'UMUM' | 'REKANAN'>('UMUM');
  const [namaPembeliManual, setNamaPembeliManual] = useState<string>('');
  const [pelangganUmumMode, setPelangganUmumMode] = useState<'MANUAL' | 'TERDAFTAR'>('MANUAL');
  const [selectedMitraId, setSelectedMitraId] = useState<string>(mitraList[0]?.id || '');
  const [metode, setMetode] = useState<
    'TUNAI' | 'TRANSFER' | 'SPLIT' | 'KASBON' | 'SINKRON' | 'INTERNAL_PT' | 'PEMAKAIAN_PENGELUARAN'
  >('TUNAI');
  const [nominalTunaiSplit, setNominalTunaiSplit] = useState<string>('');
  const [rekeningTujuan, setRekeningTujuan] = useState<string>(availableBanks[0]?.kode || 'BNI01');
  const [dpNominalInput, setDpNominalInput] = useState<string>('');
  const [dpMetode, setDpMetode] = useState<'TUNAI' | 'TRANSFER'>('TUNAI');
  const [dpRekeningTujuan, setDpRekeningTujuan] = useState<string>(availableBanks[0]?.kode || 'BNI01');
  // Potongan Uang Jalan yang dibayar langsung customer ke sopir (khusus Sewa Alat & Armada)
  const [pakaiPotongUangJalan, setPakaiPotongUangJalan] = useState<boolean>(false);
  const [potonganUangJalanInput, setPotonganUangJalanInput] = useState<string>('');
  const [penerimaUangJalan, setPenerimaUangJalan] = useState<string>('');
  const [kategoriUangJalan, setKategoriUangJalan] = useState<string>('UANG JALAN');
  const [armadaUangJalanId, setArmadaUangJalanId] = useState<string>('');
  const [divisi, setDivisi] = useState<string>(isSewaAlatMode ? 'Wijaya Transport' : 'Wijaya Karya');
  const [tanggalInput, setTanggalInput] = useState<string>(dmyToIsoInput());
  const [keterangan, setKeterangan] = useState<string>('');

  useEffect(() => {
    if (availableBanks.length > 0 && !availableBanks.some((b) => b.kode === dpRekeningTujuan)) {
      setDpRekeningTujuan(availableBanks[0].kode);
    }
  }, [availableBanks, dpRekeningTujuan]);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedProductCode, setSelectedProductCode] = useState<string>(
    inStockProducts[0]?.kode || activeProducts[0]?.kode || ''
  );
  const [qtyInputText, setQtyInputText] = useState<string>('1');
  const qtyInput = parseDecimalId(qtyInputText);
  const [cartQtyDrafts, setCartQtyDrafts] = useState<Record<string, string>>({});

  // Negotiated Price Input (Initial suggestion strictly from purchase HPP / catalog, freely editable)
  const [hargaNegoInput, setHargaNegoInput] = useState<number>(0);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [verifiedDoubleCheck, setVerifiedDoubleCheck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [kasirKategoriFilter, setKasirKategoriFilter] = useState<string>('ALL');
  const [showTambangPkmSub, setShowTambangPkmSub] = useState<boolean>(false);
  const [dropdownTambangPkmOpen, setDropdownTambangPkmOpen] = useState<boolean>(false);
  const [showStokHbSub, setShowStokHbSub] = useState<boolean>(false);
  const [dropdownStokHbOpen, setDropdownStokHbOpen] = useState<boolean>(false);
  const [productDropdownOpen, setProductDropdownOpen] = useState<boolean>(false);
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const productDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!productDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (productDropdownRef.current && !productDropdownRef.current.contains(e.target as Node)) {
        setProductDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProductDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [productDropdownOpen]);

  const kasirCategories = React.useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProducts) {
      const cat = String(p.kategori || '')
        .trim()
        .toUpperCase();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [activeProducts]);

  const TAMBANG_PKM_KODES = React.useMemo(
    () =>
      new Set([
        'PRD-PKM-KORAL',
        'PRD-PKM-PASIR',
        'PRD-PKM-SPLIT',
        'PRD-PKM-BATU',
      ]),
    []
  );

  const isTambangPkmProduct = React.useCallback(
    (p: Produk | undefined | null): boolean => {
      if (!p) return false;
      const k = String(p.kode || '').trim().toUpperCase();
      const n = String(p.nama || '').trim().toUpperCase();
      return TAMBANG_PKM_KODES.has(k) || n.endsWith('PULAU KEMUNING');
    },
    [TAMBANG_PKM_KODES]
  );

  const filteredKasirProducts = React.useMemo(() => {
    if (kasirKategoriFilter === 'ALL') return activeProducts;
    return activeProducts.filter(
      (p) => String(p.kategori || '').trim().toUpperCase() === kasirKategoriFilter
    );
  }, [activeProducts, kasirKategoriFilter]);

  // 4 Produk material khusus Tambang Pulau Kemuning (tetap kategori MATERIAL, dikelompokkan sebagai sub-grup di Penjualan)
  const tambangPkmProducts = React.useMemo(
    () =>
      filteredKasirProducts
        .filter((p) => isTambangPkmProduct(p))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [filteredKasirProducts, isTambangPkmProduct]
  );

  const tambangPkmReadyCount = React.useMemo(
    () => tambangPkmProducts.filter((p) => getStokQty(p.kode) > 0).length,
    [tambangPkmProducts, getStokQty]
  );

  const isStokHbProduct = React.useCallback(
    (p: Produk | undefined | null): boolean => {
      if (!p) return false;
      const kat = String(p.kategori || '').trim().toUpperCase();
      return kat === 'HASIL BUMI' && Boolean(getLinkedHasilBumiKode(p));
    },
    []
  );

  // Produk eceran Stok Hasil Bumi (kategori HASIL BUMI yang terhubung ke stokHasilBumi)
  const stokHbProducts = React.useMemo(
    () =>
      filteredKasirProducts
        .filter((p) => isStokHbProduct(p))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [filteredKasirProducts, isStokHbProduct]
  );

  const stokHbReadyCount = React.useMemo(
    () =>
      stokHbProducts.filter((p) => {
        const hb = getLinkedHbForProduct(p);
        return (Number(hb?.stok) || 0) > 0;
      }).length,
    [stokHbProducts, getLinkedHbForProduct]
  );

  const quickPickRegularProducts = React.useMemo(
    () =>
      inStockProducts.filter((p) => {
        if (isTambangPkmProduct(p) || isStokHbProduct(p)) return false;
        return (
          kasirKategoriFilter === 'ALL' ||
          String(p.kategori || '').trim().toUpperCase() === kasirKategoriFilter
        );
      }),
    [inStockProducts, kasirKategoriFilter, isTambangPkmProduct, isStokHbProduct]
  );

  // Reset sub-grup bila pindah ke kategori selain ALL / MATERIAL / HASIL BUMI
  useEffect(() => {
    if (tambangPkmProducts.length === 0) {
      setShowTambangPkmSub(false);
      setDropdownTambangPkmOpen(false);
    }
  }, [tambangPkmProducts.length]);

  useEffect(() => {
    if (stokHbProducts.length === 0) {
      setShowStokHbSub(false);
      setDropdownStokHbOpen(false);
    } else if (kasirKategoriFilter === 'HASIL BUMI') {
      setShowStokHbSub(true);
    }
  }, [stokHbProducts.length, kasirKategoriFilter]);

  const groupedDropdownProducts = React.useMemo(() => {
    const q = productSearchQuery.trim().toLowerCase();
    const list = filteredKasirProducts.filter((p) => {
      if (!q) return true;
      const cleanKat = String(p.kategori || 'LAINNYA').replace(/_/g, ' ').toLowerCase();
      return (
        p.nama.toLowerCase().includes(q) ||
        cleanKat.includes(q) ||
        String(p.kode || '').toLowerCase().includes(q) ||
        (isTambangPkmProduct(p) && 'barang dari tambang pulau kemuning'.includes(q)) ||
        (isStokHbProduct(p) && 'stok hasil bumi eceran hb'.includes(q))
      );
    });

    const groupsMap = new Map<string, Produk[]>();
    const pkmCollapsedInCat = new Set<string>();
    const hbCollapsedInCat = new Set<string>();
    for (const p of list) {
      const catKey = String(p.kategori || 'LAINNYA').trim().toUpperCase() || 'LAINNYA';
      if (!groupsMap.has(catKey)) groupsMap.set(catKey, []);
      // Saat tidak sedang mencari & tidak sedang membuka sub-grup, sembunyikan item ke dalam 1 baris sub-grup
      if (!q && !dropdownTambangPkmOpen && isTambangPkmProduct(p)) {
        pkmCollapsedInCat.add(catKey);
        continue;
      }
      if (!q && !dropdownStokHbOpen && isStokHbProduct(p)) {
        hbCollapsedInCat.add(catKey);
        continue;
      }
      groupsMap.get(catKey)!.push(p);
    }

    return Array.from(groupsMap.entries()).map(([kategori, items]) => ({
      kategori,
      label: kategori.replace(/_/g, ' '),
      theme: getCategoryVisualTheme(kategori),
      items,
      hasTambangPkmSub: pkmCollapsedInCat.has(kategori),
      hasStokHbSub: hbCollapsedInCat.has(kategori),
    }));
  }, [
    filteredKasirProducts,
    productSearchQuery,
    dropdownTambangPkmOpen,
    isTambangPkmProduct,
    dropdownStokHbOpen,
    isStokHbProduct,
  ]);

  const activeMitras = React.useMemo(
    () => mitraList.filter((m) => m.status === 'AKTIF'),
    [mitraList]
  );
  const selectedMitraObj = activeMitras.find((m) => m.id === selectedMitraId);

  const okussaRoastingMitra = React.useMemo(
    () =>
      activeMitras.find((m) => {
        const n = String(m.nama || '').trim().toUpperCase();
        return n.includes('OKUSSA') && (n.includes('ROAST') || n.includes('GILING') || n.includes('GIILING'));
      }),
    [activeMitras]
  );

  const [dismissedCustomerWarning, setDismissedCustomerWarning] = useState<string>('');

  const similarCustomers = useFuzzyMitraMatches(namaPembeliManual, activeMitras);

  const isCurrentWarningDismissed =
    dismissedCustomerWarning.length > 0 &&
    dismissedCustomerWarning.toLowerCase() === namaPembeliManual.trim().toLowerCase();

  // Keep rekeningTujuan valid for TRANSFER
  useEffect(() => {
    if (availableBanks.length > 0 && !availableBanks.some((b) => b.kode === rekeningTujuan)) {
      setRekeningTujuan(availableBanks[0].kode);
    }
  }, [rekeningList, rekeningTujuan]);

  // Auto-select a ready product (in-stock or ALAT service) if current selection has 0 stock
  useEffect(() => {
    const currentCodeNorm = String(selectedProductCode || '').trim().toUpperCase();
    const currentObj = activeProducts.find(
      (p) => String(p.kode || '').trim().toUpperCase() === currentCodeNorm
    );
    const currentIsReady = currentObj
      ? getStokQty(currentObj.kode) > 0 || isItemTanpaStok(currentObj)
      : false;

    if (!currentObj && (inStockProducts[0] || activeProducts[0])) {
      setSelectedProductCode((inStockProducts[0] || activeProducts[0]).kode);
    } else if (!currentIsReady && inStockProducts.length > 0 && cart.length === 0) {
      const inCurrentFilter = inStockProducts.find(
        (p) =>
          kasirKategoriFilter === 'ALL' ||
          String(p.kategori || '').trim().toUpperCase() === kasirKategoriFilter
      );
      if (inCurrentFilter && inCurrentFilter.kode !== selectedProductCode) {
        setSelectedProductCode(inCurrentFilter.kode);
      }
    }
  }, [produkList, stokList]);

  // Find info for currently selected product
  const normSelected = String(selectedProductCode || '').trim().toUpperCase();
  const currentProduct =
    filteredKasirProducts.find((p) => String(p.kode || '').trim().toUpperCase() === normSelected) ||
    activeProducts.find((p) => String(p.kode || '').trim().toUpperCase() === normSelected) ||
    filteredKasirProducts[0] ||
    activeProducts[0];
  const currentStok = currentProduct
    ? stokByKode.get(String(currentProduct.kode || '').trim().toUpperCase())
    : undefined;
  const currentLinkedHb = getLinkedHbForProduct(currentProduct);
  const isCurrentAlatJasa = isItemTanpaStok(currentProduct) && !currentLinkedHb;
  const stokTersediaCurrent = currentLinkedHb
    ? Math.round((Number(currentLinkedHb.stok) || 0) * 100) / 100
    : Math.round((Number(currentStok?.stok) || 0) * 10000) / 10000;

  // Suggested price strictly from purchase capital (HPP) & catalog (zero invented numbers)
  const baseModalCurrent = currentLinkedHb
    ? Math.max(0, Math.round(Number(currentLinkedHb.hargaBeliStandar) || Number(currentProduct?.hargaBeli) || 0))
    : Math.max(0, Number(currentProduct?.hargaBeli) || 0);
  const baseUmumCurrent =
    currentProduct && currentProduct.hargaJual > 0 ? currentProduct.hargaJual : baseModalCurrent;
  const baseRekananCurrent =
    currentProduct && currentProduct.hargaKhususRekanan && currentProduct.hargaKhususRekanan > 0
      ? currentProduct.hargaKhususRekanan
      : baseUmumCurrent;

  const currentSugestiPrice = currentProduct
    ? tipePembeli === 'REKANAN'
      ? baseRekananCurrent
      : baseUmumCurrent
    : 0;

  // Whenever product, buyer type, or catalog HPP/suggested prices change (e.g. right after Pembelian), sync price!
  useEffect(() => {
    if (currentProduct) {
      setHargaNegoInput(currentSugestiPrice);
    }
  }, [
    selectedProductCode,
    tipePembeli,
    currentProduct?.kode,
    currentProduct?.hargaBeli,
    currentProduct?.hargaJual,
    currentProduct?.hargaKhususRekanan,
    currentLinkedHb?.hargaBeliStandar,
  ]);

  // When switching to REKANAN, ensure a partner is selected
  useEffect(() => {
    if (tipePembeli === 'REKANAN') {
      const partner = activeMitras.find((m) => m.role !== 'CUSTOMER') || activeMitras[0];
      if (partner && (!selectedMitraId || selectedMitraId === mitraList[0]?.id)) {
        setSelectedMitraId(partner.id);
      }
    }
  }, [tipePembeli]);

  // Auto-link khusus KOPI PIXEL (produk tanpa stok untuk roasting & giling) langsung ke Nota OKUSSA ROASTING & GIILING
  useEffect(() => {
    if (isSewaAlatMode || !currentProduct) return;
    const isKopiPixel = String(currentProduct.nama || '').trim().toUpperCase().includes('KOPI PIXEL');
    if (isKopiPixel && okussaRoastingMitra) {
      if (tipePembeli !== 'REKANAN') setTipePembeli('REKANAN');
      if (selectedMitraId !== okussaRoastingMitra.id) setSelectedMitraId(okussaRoastingMitra.id);
      if (divisi !== 'Okussa') setDivisi('Okussa');
      if (currentProduct.hargaJual === 0 && metode !== 'INTERNAL_PT') {
        setMetode('INTERNAL_PT');
      }
    }
  }, [isSewaAlatMode, currentProduct?.kode, currentProduct?.nama, okussaRoastingMitra?.id]);

  // Auto-switch to INTERNAL_PT when all items in cart are Rp 0 (khusus mode Toko; Sewa Alat tetap bebas metode bayar)
  useEffect(() => {
    if (isSewaAlatMode) return;
    if (cart.length > 0 && cart.every((it) => it.harga === 0)) {
      if (metode !== 'INTERNAL_PT') {
        setMetode('INTERNAL_PT');
      }
    }
  }, [cart, isSewaAlatMode]);

  // Auto-sync Divisi: OKUSSA -> Okussa, PUPUK/SAPROTAN -> CV Wijaya Agro, ALAT/Sewa Alat -> Wijaya Transport, lainnya -> Wijaya Karya
  useEffect(() => {
    if (metode === 'PEMAKAIAN_PENGELUARAN') return;
    if (metode === 'INTERNAL_PT') {
      const isOkussaOnly =
        cart.length > 0
          ? cart.every((it) => {
              const p = produkList.find((pr) => pr.kode === it.kodeProduk);
              return String(p?.kategori || '').toUpperCase().includes('OKUSSA');
            })
          : Boolean(currentProduct && String(currentProduct.kategori || '').toUpperCase().includes('OKUSSA'));
      if (isOkussaOnly && divisi !== 'Okussa') {
        setDivisi('Okussa');
      }
      return;
    }
    const isPupukKat = (kat?: string) => {
      const k = String(kat || '').trim().toUpperCase();
      return k === 'PUPUK' || k === 'SAPROTAN';
    };
    const isAlatWt = (kat?: string, nama?: string) => {
      const k = String(kat || '').trim().toUpperCase();
      if (k === 'ALAT') return true;
      const n = String(nama || '').trim().toUpperCase();
      return (
        n.includes('SEWA DUMP') ||
        n.includes('SEWA TRUCK') ||
        n.includes('SEWA TRUK') ||
        n.includes('SEWA L300') ||
        n.includes('SEWA TOWING') ||
        n.includes('SEWA TOING') ||
        n.includes('SEWA EXCA')
      );
    };
    if (cart.length > 0) {
      const allOkussa = cart.every((it) => {
        const p = produkList.find((pr) => pr.kode === it.kodeProduk);
        return String(p?.kategori || '').toUpperCase().includes('OKUSSA');
      });
      const allPupuk = cart.every((it) => {
        const p = produkList.find((pr) => pr.kode === it.kodeProduk);
        return isPupukKat(p?.kategori);
      });
      const allAlat = cart.every((it) => {
        const p = produkList.find((pr) => pr.kode === it.kodeProduk);
        return isAlatWt(p?.kategori, p?.nama);
      });
      const targetDiv = allOkussa
        ? 'Okussa'
        : allPupuk
        ? 'CV Wijaya Agro'
        : allAlat
        ? 'Wijaya Transport'
        : 'Wijaya Karya';
      if (divisi !== targetDiv) setDivisi(targetDiv);
    } else if (currentProduct) {
      const isOkussa = String(currentProduct.kategori || '').toUpperCase().includes('OKUSSA');
      const targetDiv = isOkussa
        ? 'Okussa'
        : isPupukKat(currentProduct.kategori)
        ? 'CV Wijaya Agro'
        : isAlatWt(currentProduct.kategori, currentProduct.nama)
        ? 'Wijaya Transport'
        : 'Wijaya Karya';
      if (divisi !== targetDiv) setDivisi(targetDiv);
    }
  }, [cart, currentProduct?.kode, currentProduct?.kategori, currentProduct?.nama, metode]);

  const handleResetToSuggestion = () => {
    setHargaNegoInput(currentSugestiPrice);
  };

  const handleSetHargaNol = () => {
    setHargaNegoInput(0);
    if (!isSewaAlatMode && !keterangan) {
      setKeterangan('Pemakaian sendiri untuk kebutuhan operasional PT');
    }
  };

  const handleSelectPemakaianInternalPT = () => {
    setTipePembeli('UMUM');
    setPelangganUmumMode('MANUAL');
    setNamaPembeliManual('Internal PT Wijaya Agro (Operasional)');
    setMetode('INTERNAL_PT');
    setDivisi('PT Wijaya Agro Perkasa');
    setHargaNegoInput(0);
    if (!keterangan) {
      setKeterangan('Pemakaian barang toko untuk kebutuhan operasional internal PT');
    }
  };

  const buildPendingSaleItem = (): CartItem | null => {
    if (!currentProduct || qtyInput <= 0 || hargaNegoInput < 0) return null;
    const isAlatJasa = isItemTanpaStok(currentProduct) && !currentLinkedHb;
    const modalHpp = baseModalCurrent;
    return {
      kodeProduk: currentProduct.kode,
      nama: currentProduct.nama,
      satuan: currentProduct.satuan,
      qty: qtyInput,
      hargaBeli: modalHpp,
      hargaSugesti: currentSugestiPrice,
      harga: hargaNegoInput,
      subtotal: Math.round(qtyInput * hargaNegoInput),
      labaKotor: Math.round((hargaNegoInput - modalHpp) * qtyInput),
      stokTersedia: stokTersediaCurrent,
      isNonStokAlat: isAlatJasa,
    };
  };

  const handleAddToCart = () => {
    setErrorMsg('');
    if (!currentProduct) return;
    if (qtyInput <= 0) {
      setErrorMsg('Jumlah qty harus lebih dari 0');
      return;
    }
    if (hargaNegoInput < 0) {
      setErrorMsg('Harga jual / tarif sewa tidak boleh bernilai negatif');
      return;
    }

    const isAlatJasa = isItemTanpaStok(currentProduct) && !currentLinkedHb;
    const stokTersedia = stokTersediaCurrent;
    const existingCartItem = cart.find(
      (i) => String(i.kodeProduk).trim().toUpperCase() === String(currentProduct.kode).trim().toUpperCase()
    );
    const existingQty = existingCartItem ? existingCartItem.qty : 0;
    const totalRequestedQty = Math.round((existingQty + qtyInput) * 10000) / 10000;

    const modalHpp = baseModalCurrent;
    const subtotal = Math.round(totalRequestedQty * hargaNegoInput);
    const labaKotor = Math.round((hargaNegoInput - modalHpp) * totalRequestedQty);

    if (existingCartItem) {
      setCart(
        cart.map((item) =>
          String(item.kodeProduk).trim().toUpperCase() === String(currentProduct.kode).trim().toUpperCase()
            ? {
                ...item,
                qty: totalRequestedQty,
                harga: hargaNegoInput,
                subtotal,
                labaKotor,
                stokTersedia,
                isNonStokAlat: isAlatJasa,
              }
            : item
        )
      );
      setCartQtyDrafts((prev) => {
        const next = { ...prev };
        delete next[existingCartItem.kodeProduk];
        return next;
      });
    } else {
      setCart([
        ...cart,
        {
          kodeProduk: currentProduct.kode,
          nama: currentProduct.nama,
          satuan: currentProduct.satuan,
          qty: qtyInput,
          hargaBeli: modalHpp,
          hargaSugesti: currentSugestiPrice,
          harga: hargaNegoInput,
          subtotal: Math.round(qtyInput * hargaNegoInput),
          labaKotor: Math.round((hargaNegoInput - modalHpp) * qtyInput),
          stokTersedia,
          isNonStokAlat: isAlatJasa,
        },
      ]);
    }

    setQtyInputText('1');
  };

  // Inline edit price in cart
  const handleUpdateCartPrice = (kode: string, newPrice: number) => {
    setCart(
      cart.map((item) => {
        if (item.kodeProduk === kode) {
          const price = Math.max(0, newPrice);
          const subtotal = Math.round(item.qty * price);
          const labaKotor = Math.round((price - item.hargaBeli) * item.qty);
          return {
            ...item,
            harga: price,
            subtotal,
            labaKotor,
          };
        }
        return item;
      })
    );
  };

  // Inline edit qty in cart
  const handleUpdateCartQty = (kode: string, newQty: number) => {
    const cleanQty = Math.round(newQty * 10000) / 10000;
    if (cleanQty <= 0) return;
    setCart(
      cart.map((item) => {
        if (item.kodeProduk === kode) {
          const subtotal = Math.round(cleanQty * item.harga);
          const labaKotor = Math.round((item.harga - item.hargaBeli) * cleanQty);
          return {
            ...item,
            qty: cleanQty,
            subtotal,
            labaKotor,
          };
        }
        return item;
      })
    );
  };

  const handleRemoveFromCart = (kode: string) => {
    setCart(cart.filter((item) => item.kodeProduk !== kode));
  };

  const pendingSalePreview = cart.length === 0 ? buildPendingSaleItem() : null;
  const effectiveSaleItems = cart.length > 0 ? cart : pendingSalePreview ? [pendingSalePreview] : [];

  // Summary calculations
  const totalOmzet = effectiveSaleItems.reduce((sum, item) => sum + item.subtotal, 0);
  const totalModalHpp = effectiveSaleItems.reduce((sum, item) => sum + item.hargaBeli * item.qty, 0);
  const totalLabaKotor = totalOmzet - totalModalHpp;
  const persentaseMargin = totalOmzet > 0 ? (totalLabaKotor / totalOmzet) * 100 : 0;

  // Potongan Uang Jalan langsung oleh customer ke sopir (khusus mode Sewa Alat)
  const effectivePotonganUangJalan =
    isSewaAlatMode &&
    pakaiPotongUangJalan &&
    (metode === 'TUNAI' || metode === 'TRANSFER' || metode === 'SPLIT' || metode === 'KASBON')
      ? Math.max(0, Math.round(Number(String(potonganUangJalanInput || '').replace(/[^0-9]/g, '')) || 0))
      : 0;
  const tagihanBersihKantor = Math.max(0, totalOmzet - effectivePotonganUangJalan);

  // Pembayaran Gabungan SPLIT (Cash KAS01 + Transfer Bank)
  const splitTunaiVal = Math.max(
    0,
    Math.min(tagihanBersihKantor, Math.round(Number(String(nominalTunaiSplit || '').replace(/[^0-9]/g, '')) || 0))
  );
  const splitTransferVal = Math.max(0, tagihanBersihKantor - splitTunaiVal);
  const isSplitModeValid =
    metode !== 'SPLIT' ||
    tagihanBersihKantor <= 0 ||
    (splitTunaiVal > 0 && splitTransferVal > 0 && splitTunaiVal + splitTransferVal === tagihanBersihKantor);

  // DP / Bayar Awal saat metode KASBON
  const effectiveDpNominal =
    metode === 'KASBON'
      ? Math.max(0, Math.round(Number(String(dpNominalInput || '').replace(/[^0-9]/g, '')) || 0))
      : 0;
  const sisaKasbonPreview = Math.max(0, tagihanBersihKantor - effectiveDpNominal);
  const dpBankObj = availableBanks.find((b) => b.kode === dpRekeningTujuan);

  const finalBuyerName =
    tipePembeli === 'UMUM'
      ? pelangganUmumMode === 'MANUAL'
        ? (namaPembeliManual.trim() || 'Pelanggan Umum')
        : (selectedMitraObj?.nama || 'Pelanggan Umum')
      : (selectedMitraObj?.nama || 'Mitra Rekanan');

  const handleOpenConfirmSale = () => {
    setErrorMsg('');
    if (cart.length === 0) {
      const autoSale = buildPendingSaleItem();
      if (!autoSale) {
        setErrorMsg('Masukkan item ke keranjang atau periksa jumlah Qty transaksi.');
        return;
      }
      setCart([autoSale]);
    }
    if (effectivePotonganUangJalan > totalOmzet) {
      setErrorMsg(
        `Nominal uang jalan langsung ke sopir (${formatRupiah(effectivePotonganUangJalan)}) melebihi total nilai sewa (${formatRupiah(totalOmzet)}).`
      );
      return;
    }
    if (metode === 'KASBON' && tipePembeli === 'UMUM' && pelangganUmumMode === 'MANUAL') {
      setErrorMsg('Metode KASBON piutang hanya berlaku untuk mitra/karyawan terdaftar');
      return;
    }
    if (metode === 'KASBON' && effectiveDpNominal > 0) {
      if (effectiveDpNominal >= tagihanBersihKantor) {
        setErrorMsg(
          `Nominal DP (${formatRupiah(effectiveDpNominal)}) sama dengan atau melebihi sisa tagihan ke kantor (${formatRupiah(tagihanBersihKantor)}). Gunakan metode TUNAI atau TRANSFER (Lunas) saja.`
        );
        return;
      }
      if (dpMetode === 'TRANSFER' && !dpRekeningTujuan) {
        setErrorMsg('Pilih rekening bank tujuan transfer untuk DP');
        return;
      }
    }
    if ((metode === 'TRANSFER' || metode === 'SPLIT') && tagihanBersihKantor > 0 && !rekeningTujuan) {
      setErrorMsg('Pilih rekening bank tujuan transfer');
      return;
    }
    if (metode === 'SPLIT') {
      if (tagihanBersihKantor <= 0) {
        setErrorMsg(
          'Untuk transaksi Rp 0, pilih metode Tunai, Transfer, Kasbon, atau Sinkron (metode Cash + Transfer hanya untuk tagihan > Rp 0).'
        );
        return;
      }
      if (!isSplitModeValid) {
        setErrorMsg(
          `Untuk pembayaran Cash + Transfer, isi nominal Cash dan Transfer masing-masing > Rp 0 dengan total sama dengan ${formatRupiah(tagihanBersihKantor)}.`
        );
        return;
      }
    }
    if (metode === 'PEMAKAIAN_PENGELUARAN' && !kategoriPengeluaran.trim()) {
      setErrorMsg('Pilih item pengeluaran tujuan (contoh: SOLAR)');
      return;
    }
    setVerifiedDoubleCheck(false);
    setShowConfirmModal(true);
  };

  const handleProcessSubmit = async () => {
    const itemsToSell = cart.length > 0 ? cart : buildPendingSaleItem() ? [buildPendingSaleItem()!] : [];
    if (itemsToSell.length === 0) {
      setErrorMsg('Keranjang penjualan masih kosong');
      return;
    }
    if (effectivePotonganUangJalan > totalOmzet) {
      setErrorMsg(
        `Nominal uang jalan langsung ke sopir (${formatRupiah(effectivePotonganUangJalan)}) melebihi total nilai sewa (${formatRupiah(totalOmzet)}).`
      );
      return;
    }
    if (metode === 'KASBON' && tipePembeli === 'UMUM' && pelangganUmumMode === 'MANUAL') {
      setErrorMsg('Metode KASBON piutang hanya berlaku untuk mitra/karyawan terdaftar');
      return;
    }
    if (metode === 'KASBON' && effectiveDpNominal > 0) {
      if (effectiveDpNominal >= tagihanBersihKantor) {
        setErrorMsg(
          `Nominal DP (${formatRupiah(effectiveDpNominal)}) sama dengan atau melebihi sisa tagihan ke kantor (${formatRupiah(tagihanBersihKantor)}). Gunakan metode TUNAI atau TRANSFER (Lunas) saja.`
        );
        return;
      }
      if (dpMetode === 'TRANSFER' && !dpRekeningTujuan) {
        setErrorMsg('Pilih rekening bank tujuan transfer untuk DP');
        return;
      }
    }
    if ((metode === 'TRANSFER' || metode === 'SPLIT') && tagihanBersihKantor > 0 && !rekeningTujuan) {
      setErrorMsg('Pilih rekening bank tujuan transfer');
      return;
    }
    if (metode === 'SPLIT') {
      if (tagihanBersihKantor <= 0) {
        setErrorMsg(
          'Untuk transaksi Rp 0, pilih metode Tunai, Transfer, Kasbon, atau Sinkron (metode Cash + Transfer hanya untuk tagihan > Rp 0).'
        );
        return;
      }
      if (!isSplitModeValid) {
        setErrorMsg(
          `Untuk pembayaran Cash + Transfer, isi nominal Cash dan Transfer masing-masing > Rp 0 dengan total sama dengan ${formatRupiah(tagihanBersihKantor)}.`
        );
        return;
      }
    }
    if (!verifiedDoubleCheck) {
      setErrorMsg('Harap centang verifikasi rekening uang riil & divisi terkait terlebih dahulu');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);

    try {
      const isManualUmum = tipePembeli === 'UMUM' && pelangganUmumMode === 'MANUAL';
      const selectedInv = inventarisList.find((inv) => inv.id === selectedInventarisId);
      const effectiveMetode =
        !isSewaAlatMode &&
        totalOmzet === 0 &&
        metode !== 'KASBON' &&
        metode !== 'SINKRON' &&
        metode !== 'PEMAKAIAN_PENGELUARAN'
          ? 'INTERNAL_PT'
          : metode;

      const buyerForExpense =
        effectiveMetode === 'PEMAKAIAN_PENGELUARAN' && selectedInv
          ? `${selectedInv.namaItem}${selectedInv.nomorPlat && selectedInv.nomorPlat !== '-' ? ` (${selectedInv.nomorPlat})` : ''}`
          : finalBuyerName;

      const result: TransaksiPenjualan = await api.processPenjualan({
        idMitra: isManualUmum ? 'UMUM' : selectedMitraId,
        namaPembeliManual:
          effectiveMetode === 'PEMAKAIAN_PENGELUARAN'
            ? buyerForExpense
            : isManualUmum
            ? finalBuyerName
            : undefined,
        tipePembeli,
        tanggal: tanggalInput,
        divisi,
        metode: effectiveMetode,
        rekeningTujuan:
          effectiveMetode === 'TRANSFER' || effectiveMetode === 'SPLIT' ? rekeningTujuan : undefined,
        ...(effectiveMetode === 'SPLIT' && tagihanBersihKantor > 0
          ? {
              nominalTunai: splitTunaiVal,
              rekeningTujuanTunai: 'KAS01',
              nominalTransfer: splitTransferVal,
              rekeningTujuanTransfer: rekeningTujuan,
            }
          : {}),
        dpNominal:
          effectiveMetode === 'KASBON' && effectiveDpNominal > 0
            ? effectiveDpNominal
            : undefined,
        dpMetode:
          effectiveMetode === 'KASBON' && effectiveDpNominal > 0 ? dpMetode : undefined,
        dpRekeningTujuan:
          effectiveMetode === 'KASBON' && effectiveDpNominal > 0
            ? dpMetode === 'TRANSFER'
              ? dpRekeningTujuan
              : 'KAS01'
            : undefined,
        kategoriPengeluaran:
          effectiveMetode === 'PEMAKAIAN_PENGELUARAN' ? kategoriPengeluaran : undefined,
        idInventaris:
          effectiveMetode === 'PEMAKAIAN_PENGELUARAN' && selectedInventarisId
            ? selectedInventarisId
            : effectivePotonganUangJalan > 0 && armadaUangJalanId
            ? armadaUangJalanId
            : undefined,
        potonganUangJalan:
          effectivePotonganUangJalan > 0 ? effectivePotonganUangJalan : undefined,
        penerimaUangJalan:
          effectivePotonganUangJalan > 0 && penerimaUangJalan.trim()
            ? penerimaUangJalan.trim()
            : undefined,
        kategoriUangJalan:
          effectivePotonganUangJalan > 0 ? kategoriUangJalan.trim() || 'UANG JALAN' : undefined,
        items: itemsToSell.map((i) => ({
          kodeProduk: i.kodeProduk,
          qty: i.qty,
          harga: i.harga,
          hargaSugesti: i.hargaSugesti,
        })),
        keterangan:
          keterangan ||
          (effectiveMetode === 'PEMAKAIAN_PENGELUARAN'
            ? `Pemakaian stok ke Pengeluaran ${kategoriPengeluaran}${selectedInv ? ` (${selectedInv.namaItem})` : ''}`
            : effectiveMetode === 'SINKRON'
            ? 'Penjualan metode SINKRON (Lunas tanpa uang fisik masuk)'
            : effectiveMetode === 'INTERNAL_PT'
            ? !isManualUmum && selectedMitraObj && itemsToSell.every((it) => it.isNonStokAlat)
              ? `Pengambilan bahan gudang: ${itemsToSell
                  .map((it) => `${it.nama} (${it.qty} ${it.satuan})`)
                  .join(', ')} — ${selectedMitraObj.nama}`
              : 'Pemakaian barang toko untuk operasional internal PT'
            : undefined),
      });

      setShowConfirmModal(false);
      setVerifiedDoubleCheck(false);
      setCart([]);
      setKeterangan('');
      setNominalTunaiSplit('');
      setDpNominalInput('');
      setDpMetode('TUNAI');
      setPakaiPotongUangJalan(false);
      setPotonganUangJalanInput('');
      setPenerimaUangJalan('');
      setArmadaUangJalanId('');
      if (isManualUmum) {
        setNamaPembeliManual('');
      }
      onRefresh();

      const isPemakaianPengeluaran = result?.metode === 'PEMAKAIAN_PENGELUARAN';
      const isSinkron = result?.metode === 'SINKRON';
      const isInternalPT =
        result?.metode === 'INTERNAL_PT' ||
        (!isSewaAlatMode &&
          (result?.totalNominal ?? 0) === 0 &&
          !isPemakaianPengeluaran &&
          !isSinkron);
      const hasDpKasbon = result?.metode === 'KASBON' && (Number(result?.dpNominal) || 0) > 0;
      const dpBankLabelReceipt =
        result?.dpMetode === 'TRANSFER'
          ? rekeningList.find((r) => r.kode === result?.dpRekeningTujuan)?.nama ||
            result?.dpRekeningTujuan ||
            'Bank'
          : 'Tunai KAS01';

      // Trigger print receipt
      const receipt: ReceiptData = {
        title: isPemakaianPengeluaran
          ? `BUKTI PEMAKAIAN STOK KE PENGELUARAN (${kategoriPengeluaran})`
          : isSinkron
          ? isSewaAlatMode
            ? 'NOTA SEWA ALAT SINKRON (LUNAS NON-KAS)'
            : 'NOTA PENJUALAN SINKRON (LUNAS NON-KAS)'
          : isInternalPT
          ? isSewaAlatMode
            ? 'BUKTI PEMAKAIAN ALAT INTERNAL PT'
            : 'BUKTI PENGELUARAN BARANG (KEBUTUHAN INTERNAL PT)'
          : isSewaAlatMode
          ? 'NOTA SEWA ALAT & ARMADA'
          : 'NOTA PENJUALAN KASIR',
        subtitle: isPemakaianPengeluaran
          ? `Otomatis Potong Stok & Catat Pengeluaran ${kategoriPengeluaran} | Divisi: ${isTanpaDivisi(result?.divisi || divisi) ? 'Tanpa Divisi' : result?.divisi || divisi}`
          : isSinkron
          ? `Metode SINKRON (Lunas Rp 0 Uang Masuk) | Divisi: ${isTanpaDivisi(result?.divisi || divisi) ? 'Tanpa Divisi' : result?.divisi || divisi}`
          : isInternalPT
          ? 'Pemakaian Sendiri / Operasional PT Wijaya Agro (Harga Rp 0)'
          : `Tipe: ${result?.tipePembeli || tipePembeli} | Divisi: ${isTanpaDivisi(result?.divisi || divisi) ? 'Tanpa Divisi' : result?.divisi || divisi}`,
        nomorTransaksi: result?.noPenjualan || `PJ-${Date.now().toString().slice(-4)}`,
        tanggal: result?.tanggal || normalizeDateToDmy(tanggalInput),
        jam: result?.jam || '00:00:00',
        mitra: result?.namaMitra || buyerForExpense,
        rekening: hasDpKasbon
          ? `${result?.dpRekeningTujuan || 'KAS01'} (DP) / BON01`
          : result?.rekeningTujuan || (isInternalPT ? 'INTERNAL_PT' : '-'),
        kategori: 'PENJUALAN',
        items: (result?.items || []).map((i) => ({
          nama: i?.namaProduk || '-',
          qty: i?.qty ?? 0,
          satuan: i?.satuan || 'Pcs',
          harga: i?.harga ?? 0,
          subtotal: i?.subtotal ?? 0,
        })),
        detailRows: [
          { label: 'Penerima / Pihak', value: result?.namaMitra || buyerForExpense },
          ...((result?.items || [])
            .filter((i) => Boolean(i?.sumberStokHasilBumiKode))
            .map((i) => {
              const hbObj = stokHbByKode.get(String(i.sumberStokHasilBumiKode || '').toUpperCase());
              return {
                label: 'Potong Stok Pembelian HB',
                value: `${hbObj?.nama || 'KOPI'} (${i.sumberStokHasilBumiKode}): -${i.qty.toLocaleString('id-ID')} ${i.satuan} otomatis`,
              };
            })),
          {
            label: 'Divisi Terkait',
            value: isTanpaDivisi(result?.divisi || divisi)
              ? 'Tanpa Divisi (Non-Divisi)'
              : result?.divisi || divisi,
          },
          {
            label: 'Jenis Transaksi',
            value: isPemakaianPengeluaran
              ? `⛽ PEMAKAIAN KE PENGELUARAN (${kategoriPengeluaran})`
              : isSinkron
              ? '🔄 PENJUALAN SINKRON (LUNAS NON-KAS)'
              : isInternalPT
              ? '🏢 PEMAKAIAN KEBUTUHAN INTERNAL PT'
              : result?.tipePembeli || tipePembeli,
          },
          {
            label: 'Metode Transaksi',
            value: isPemakaianPengeluaran
              ? `KE PENGELUARAN: ${kategoriPengeluaran}`
              : isSinkron
              ? 'SINKRON (LUNAS TANPA UANG MASUK)'
              : isInternalPT
              ? 'PEMAKAIAN SENDIRI (HARGA RP 0)'
              : hasDpKasbon
              ? `KASBON + DP (${result?.dpMetode === 'TRANSFER' ? `Transfer ${dpBankLabelReceipt}` : 'Tunai KAS01'})`
              : result?.metode === 'SPLIT'
              ? 'CASH + TRANSFER (SPLIT)'
              : result?.metode || effectiveMetode,
          },
          ...(result?.metode === 'SPLIT'
            ? [
                {
                  label: 'Porsi Cash (KAS01)',
                  value: formatRupiah(Number(result?.nominalTunai) || splitTunaiVal),
                },
                {
                  label: `Porsi Transfer (${result?.rekeningTujuanTransfer || rekeningTujuan})`,
                  value: formatRupiah(Number(result?.nominalTransfer) || splitTransferVal),
                },
              ]
            : []),
          {
            label: 'Rekening Uang Riil',
            value: isPemakaianPengeluaran
              ? `STOK GUDANG → PENGELUARAN ${kategoriPengeluaran} (RP 0 KAS)`
              : isSinkron
              ? 'SINKRON (RP 0 UANG FISIK MASUK)'
              : isInternalPT
              ? 'BIAYA OPERASIONAL INTERNAL PT'
              : hasDpKasbon
              ? `${result?.dpRekeningTujuan || 'KAS01'} (DP Masuk) · BON01 (Sisa)`
              : result?.rekeningTujuan || '-',
          },
          {
            label: 'Status Transaksi',
            value: isPemakaianPengeluaran
              ? `LUNAS & TERCATAT DI PENGELUARAN ${kategoriPengeluaran}`
              : isSinkron
              ? 'LUNAS SINKRON (TIDAK ADA UANG FISIK MASUK)'
              : isInternalPT
              ? 'SELESAI (STOK DIKELUARKAN UNTUK OPERASIONAL PT)'
              : hasDpKasbon
              ? 'KASBON DENGAN DP (SISA BELUM LUNAS)'
              : result?.statusPembayaran === 'LUNAS'
              ? (result?.totalNominal ?? 0) === 0
                ? 'TERCATAT (TARIF RP 0)'
                : 'LUNAS (UANG MASUK)'
              : 'BELUM BAYAR (PIUTANG KASBON)',
            highlight: true,
          },
          {
            label: isPemakaianPengeluaran
              ? `Nominal Masuk Pengeluaran ${kategoriPengeluaran}`
              : isInternalPT
              ? 'Total Biaya Modal HPP'
              : hasDpKasbon
              ? 'TOTAL'
              : isSewaAlatMode
              ? 'Total Nilai Sewa'
              : 'Total Tagihan Penjualan',
            value: isPemakaianPengeluaran
              ? (result?.totalNominal || 0) > 0
                ? result.totalNominal
                : result?.totalModalHpp ?? totalModalHpp
              : isInternalPT
              ? result?.totalModalHpp ?? totalModalHpp
              : result?.totalNominal ?? 0,
            isTotal: !(Number(result?.potonganUangJalan) > 0),
          },
          ...(Number(result?.potonganUangJalan) > 0
            ? [
                {
                  label: `Potong Uang Jalan Langsung ke ${result?.penerimaUangJalan || 'Sopir'} (Non-Kas)`,
                  value: `- ${formatRupiah(Number(result?.potonganUangJalan) || 0)}`,
                  highlight: true,
                },
                {
                  label:
                    result?.metode === 'KASBON'
                      ? 'Sisa Tagihan Bersih ke Kantor'
                      : `Uang Bersih Masuk Kantor (${result?.rekeningTujuan || 'KAS01'})`,
                  value: Math.max(
                    0,
                    (Number(result?.totalNominal) || 0) - (Number(result?.potonganUangJalan) || 0)
                  ),
                  isTotal: true,
                },
              ]
            : []),
          ...(hasDpKasbon
            ? [
                {
                  label: `BAYAR (DP ${result?.dpMetode === 'TRANSFER' ? `Transfer ${result?.dpRekeningTujuan}` : 'Tunai'})`,
                  value: Number(result?.dpNominal) || 0,
                  highlight: true,
                },
                {
                  label: 'SISA (KASBON)',
                  value: Number(result?.sisaPiutang) || 0,
                  highlight: true,
                },
              ]
            : []),
        ],
        catatan: result?.keterangan || keterangan,
        kasir: 'Kasir Wijaya Agro',
      };

      try {
        onSuccess(receipt);
      } catch (err) {
        console.warn('onSuccess callback error in PenjualanView:', err);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses penjualan');
    } finally {
      setSubmitting(false);
    }
  };

  const currentModalHpp = currentProduct?.hargaBeli || 0;
  const currentLabaPerUnit = hargaNegoInput - currentModalHpp;
  const isLoss = currentLabaPerUnit < 0;

  return (
    <div className="space-y-6">
      {/* Title & Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-zinc-900 p-5 rounded-xl border border-zinc-800">
        <div>
          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
            {isSewaAlatMode ? (
              <Truck className="w-6 h-6 text-sky-400" />
            ) : (
              <ShoppingCart className="w-6 h-6 text-emerald-400" />
            )}
            <h1 className="text-xl font-bold text-zinc-100">
              {isSewaAlatMode
                ? 'Kasir Sewa Alat & Armada'
                : 'Kasir Penjualan Toko (Harga Nego & Rekanan)'}
            </h1>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded border ${
                isSewaAlatMode
                  ? 'bg-sky-950 text-sky-300 border-sky-800'
                  : 'bg-emerald-950 text-emerald-300 border-emerald-800'
              }`}
            >
              {isSewaAlatMode ? 'TANPA STOK · JASA SEWA' : 'FLEKSIBEL NEGO'}
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {isSewaAlatMode
              ? 'Pencatatan khusus jasa sewa alat berat & armada (Exca, Dump, Truck, Toing) tanpa memotong stok gudang. Mendukung durasi desimal (Jam/Rit/Trip), tarif nego, tunai, transfer bank, maupun kasbon + DP.'
              : 'Khusus penjualan barang fisik toko dengan pemotongan stok gudang otomatis. Input harga bersifat sugesti/rekomendasi dan kasir leluasa menegosiasikan harga jual.'}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {!isSewaAlatMode && onNavigateToSewaAlat && (
            <button
              type="button"
              onClick={onNavigateToSewaAlat}
              className="flex items-center space-x-1.5 px-3 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              <Truck className="w-4 h-4" />
              <span>Menu Sewa Alat →</span>
            </button>
          )}
          {isSewaAlatMode && onNavigateToMasterProduk && (
            <button
              type="button"
              onClick={onNavigateToMasterProduk}
              className="flex items-center space-x-1.5 px-3 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Kelola Daftar Alat →</span>
            </button>
          )}
          {isSewaAlatMode && onNavigateToPenjualan && (
            <button
              type="button"
              onClick={onNavigateToPenjualan}
              className="flex items-center space-x-1.5 px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4 text-emerald-400" />
              <span>Penjualan Toko →</span>
            </button>
          )}
          {!isSewaAlatMode && onNavigateToKulakan && (
            <button
              type="button"
              onClick={onNavigateToKulakan}
              className="flex items-center space-x-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              <Package className="w-4 h-4" />
              <span>Pembelian Stok Pemasok →</span>
            </button>
          )}
          {onOpenLabaRugi && (
            <button
              type="button"
              onClick={onOpenLabaRugi}
              className="flex items-center space-x-1.5 px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-emerald-400 border border-emerald-700/60 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>Cek Analisis Laba-Rugi →</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-950/80 border border-rose-800 rounded-lg text-xs text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Grid: POS Left (Items) & Right (Cart & Checkout) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Product Selection & Pricing */}
        <div className="lg:col-span-7 space-y-4">
          {/* Section 1: Tipe Pembeli / Penyewa (Umum vs Rekanan) */}
          <div className="bg-zinc-900 p-4 rounded-xl border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center space-x-2">
                <Users className={`w-4 h-4 ${isSewaAlatMode ? 'text-sky-400' : 'text-emerald-400'}`} />
                <span>
                  {isSewaAlatMode
                    ? '1. Tipe Penyewa & Identitas Customer'
                    : '1. Tipe Pembeli & Identitas Pelanggan'}
                </span>
              </label>

              {/* Tipe Pembeli Switcher */}
              <div className="flex items-center bg-zinc-800 p-1 rounded-lg border border-zinc-700">
                <button
                  type="button"
                  onClick={() => setTipePembeli('UMUM')}
                  className={`flex items-center space-x-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                    tipePembeli === 'UMUM'
                      ? isSewaAlatMode
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-emerald-600 text-white shadow-xs'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{isSewaAlatMode ? 'Penyewa Umum' : 'Pelanggan Umum'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTipePembeli('REKANAN')}
                  className={`flex items-center space-x-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                    tipePembeli === 'REKANAN'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Handshake className="w-3.5 h-3.5" />
                  <span>Mitra / Rekanan</span>
                </button>
              </div>
            </div>

            {/* Notification Banner based on buyer type */}
            {tipePembeli === 'REKANAN' ? (
              <div className="p-2.5 bg-amber-950/60 border border-amber-800/80 rounded-lg text-xs text-amber-300 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Handshake className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    <strong>{isSewaAlatMode ? 'Mode Penyewa Mitra / Rekanan:' : 'Mode Pembeli Rekanan:'}</strong>{' '}
                    {isSewaAlatMode
                      ? 'Mendukung metode Tunai, Transfer Bank, maupun Kasbon + DP yang langsung masuk Rekening Koran Mitra.'
                      : 'Sistem otomatis menyugestikan harga khusus rekanan/grosir untuk setiap item.'}
                  </span>
                </div>
                <span className="text-[10px] bg-amber-900 text-amber-200 px-2 py-0.5 rounded font-mono">
                  {isSewaAlatMode ? 'MITRA' : 'HARGA MITRA'}
                </span>
              </div>
            ) : (
              <div className="p-2 bg-zinc-800/60 border border-zinc-700/60 rounded-lg text-[11px] text-zinc-400 flex items-center space-x-2">
                <Tag className="w-3.5 h-3.5 text-zinc-500" />
                <span>
                  <strong>{isSewaAlatMode ? 'Mode Penyewa Umum:' : 'Mode Pelanggan Umum:'}</strong>{' '}
                  {isSewaAlatMode
                    ? 'Ketik nama penyewa / lokasi proyek secara bebas, atau pilih dari daftar Mitra bila ingin mencatat kasbon.'
                    : 'Sugesti harga default adalah harga eceran toko. Kasir tetap bebas mengubah/nego harga jika ada diskon.'}
                </span>
              </div>
            )}

            {/* Sub-mode Pelanggan Umum: Manual input vs Terdaftar */}
            {tipePembeli === 'UMUM' ? (
              <div className="space-y-3 p-3 bg-zinc-800/60 rounded-xl border border-zinc-700/80">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                    Identitas Pelanggan Umum
                  </span>
                  <div className="flex items-center bg-zinc-900 p-0.5 rounded-lg border border-zinc-700">
                    <button
                      type="button"
                      onClick={() => setPelangganUmumMode('MANUAL')}
                      className={`px-2.5 py-0.5 text-[11px] font-semibold rounded transition-all ${
                        pelangganUmumMode === 'MANUAL'
                          ? 'bg-emerald-700 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Ketik Nama Bebas (Manual)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPelangganUmumMode('TERDAFTAR')}
                      className={`px-2.5 py-0.5 text-[11px] font-semibold rounded transition-all ${
                        pelangganUmumMode === 'TERDAFTAR'
                          ? 'bg-emerald-700 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Pilih dari Mitra
                    </button>
                  </div>
                </div>

                {pelangganUmumMode === 'MANUAL' ? (
                  <div className="space-y-2">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[11px] text-zinc-300 font-semibold">
                          Nama Pembeli / Pelanggan Umum <span className="text-emerald-400">*</span>
                        </label>
                        <span className="text-[10px] text-zinc-400 bg-zinc-800 px-2 py-0.5 rounded border border-zinc-700">
                          TIDAK MASUK MASTER MITRA
                        </span>
                      </div>
                      <input
                        type="text"
                        value={namaPembeliManual}
                        onChange={(e) => setNamaPembeliManual(e.target.value)}
                        placeholder="Contoh: Bpk. Bambang / Ibu Siti / Warung Barokah (Kosongkan = Pelanggan Umum)"
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-hidden focus:border-emerald-500"
                      />
                      <div className="flex items-center justify-between mt-1.5 flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={handleSelectPemakaianInternalPT}
                          className="px-2.5 py-1 rounded-lg bg-blue-950/80 hover:bg-blue-900 border border-blue-700/80 text-blue-200 text-[11px] font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
                        >
                          <Building2 className="w-3.5 h-3.5 text-blue-400" />
                          <span>🏢 Set Untuk Kebutuhan Internal PT (Operasional)</span>
                        </button>
                        {namaPembeliManual.includes('Internal PT') && (
                          <span className="text-[10px] text-blue-300 font-semibold bg-blue-900/60 px-2 py-0.5 rounded border border-blue-700">
                            Mode Pemakaian Sendiri
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Advanced Fuzzy Name Suggestion & Anti-Duplicate Warning */}
                    <FuzzyNameWarningCard
                      inputName={namaPembeliManual}
                      matches={similarCustomers}
                      contextLabel="Pembeli / Customer"
                      theme="dark"
                      isDismissed={isCurrentWarningDismissed}
                      onDismissDifferentPerson={() => setDismissedCustomerWarning(namaPembeliManual.trim())}
                      onSelectRegistered={(m) => {
                        setSelectedMitraId(m.id);
                        setTipePembeli('REKANAN');
                      }}
                      onApplyCorrectedName={(corrected) => {
                        setNamaPembeliManual(corrected);
                      }}
                    />

                    {/* Unregistered notification badge when truly no similar names exist */}
                    {namaPembeliManual.trim().length >= 2 && similarCustomers.length === 0 && (
                      <div className="p-2 bg-emerald-950/50 border border-emerald-800/80 rounded-lg text-[11px] text-emerald-300 flex items-center space-x-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          Nama <strong>"{namaPembeliManual}"</strong> belum ada yang mirip di database. Transaksi ini akan disimpan sebagai <strong>Pelanggan Umum</strong> tanpa menambah daftar Master Mitra.
                        </span>
                      </div>
                    )}

                    <p className="text-[10px] text-zinc-400">
                      💡 Nama pembeli manual ini langsung tercetak pada nota kasir &amp; tercatat pada riwayat penjualan tanpa menambah data ke Master Mitra.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="block text-[11px] text-zinc-300">Pilih Akun Mitra / Pelanggan Terdaftar:</label>
                    {activeMitras.length === 0 ? (
                      <p className="text-xs text-amber-400 bg-amber-950/40 p-2 rounded border border-amber-900">
                        Belum ada mitra terdaftar. Gunakan mode "Ketik Nama Bebas (Manual)" di samping.
                      </p>
                    ) : (
                      <select
                        value={selectedMitraId}
                        onChange={(e) => setSelectedMitraId(e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-hidden focus:border-emerald-500"
                      >
                        {activeMitras.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nama} ({m.kode}) - {m.role}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2 p-3 bg-amber-950/40 rounded-xl border border-amber-900/60">
                <div className="flex items-center justify-between text-xs text-amber-300">
                  <div className="flex items-center space-x-1.5 font-bold">
                    <Handshake className="w-4 h-4 text-amber-400" />
                    <span>Mode Rekanan Grosir (Harga Khusus Mitra)</span>
                  </div>
                </div>
                <label className="block text-[11px] text-zinc-300 font-semibold">
                  Pilih Mitra / Rekanan Terdaftar:
                </label>
                {activeMitras.length === 0 ? (
                  <p className="text-xs text-amber-400 bg-amber-950/60 p-2 rounded border border-amber-900">
                    Belum ada mitra terdaftar di database. Anda dapat beralih ke mode <strong>Pelanggan Umum</strong> atau input di Master Mitra.
                  </p>
                ) : (
                  <select
                    value={selectedMitraId}
                    onChange={(e) => setSelectedMitraId(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-hidden focus:border-amber-500"
                  >
                    {activeMitras.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.role === 'KARYAWAN' ? `[KARYAWAN] ${m.nama}` : m.nama} ({m.kode}) - {m.role} - {m.telepon}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Product / Equipment Picker with Negotiable Price */}
          <div className="bg-zinc-900 p-4 rounded-xl border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center space-x-2">
                {isSewaAlatMode ? (
                  <Truck className="w-4 h-4 text-sky-400" />
                ) : (
                  <Package className="w-4 h-4 text-emerald-400" />
                )}
                <span>
                  {isSewaAlatMode
                    ? '2. Pilih Unit Alat & Input Tarif Sewa'
                    : '2. Pilih Produk & Input Harga Nego'}
                </span>
              </label>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                  isSewaAlatMode
                    ? 'text-sky-300 bg-sky-950/80 border-sky-800'
                    : 'text-amber-400 bg-amber-950/80 border-amber-800'
                }`}
              >
                {isSewaAlatMode ? 'NON-STOK · TARIF FLEKSIBEL' : 'HARGA HANYA SUGESTI'}
              </span>
            </div>

            {/* Dynamic Category Filter + Product selection */}
            <div className="space-y-2.5">
              {kasirCategories.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <span className="text-[10px] text-zinc-400 shrink-0">Filter Kategori:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setKasirKategoriFilter('ALL');
                      if (activeProducts[0]) setSelectedProductCode(activeProducts[0].kode);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                      kasirKategoriFilter === 'ALL'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700'
                    }`}
                  >
                    Semua ({activeProducts.length})
                  </button>
                  {kasirCategories.map((cat) => {
                    const count = activeProducts.filter(
                      (p) => String(p.kategori || '').trim().toUpperCase() === cat
                    ).length;
                    const isSelected = kasirKategoriFilter === cat;
                    const catTheme = getCategoryVisualTheme(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setKasirKategoriFilter(cat);
                          const firstInCat = activeProducts.find(
                            (p) => String(p.kategori || '').trim().toUpperCase() === cat
                          );
                          if (firstInCat) setSelectedProductCode(firstInCat.kode);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer shrink-0 border ${
                          isSelected
                            ? `${catTheme.tagBg} ${catTheme.tagText} ${catTheme.tagBorder} ring-1 ring-white/20`
                            : 'bg-zinc-800 text-zinc-300 hover:text-white border-zinc-700'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${catTheme.dot}`} />
                        <span>
                          {cat.replace(/_/g, ' ')} ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick-pick Barang / Unit Sewa Alat */}
              {inStockProducts.length > 0 || tambangPkmProducts.length > 0 || stokHbProducts.length > 0 ? (
                <div className="p-2.5 bg-zinc-950/60 border border-zinc-800 rounded-lg space-y-2">
                  {showTambangPkmSub && tambangPkmProducts.length > 0 ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowTambangPkmSub(false)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 font-semibold cursor-pointer"
                          >
                            <ArrowLeft className="w-3 h-3" />
                            <span>Kembali</span>
                          </button>
                          <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                            <Mountain className="w-3.5 h-3.5" />
                            <span>
                              Barang dari Tambang Pulau Kemuning ({tambangPkmProducts.length} Material)
                            </span>
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-400">
                          Kategori: MATERIAL
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {tambangPkmProducts.map((p) => {
                          const sq = getStokQty(p.kode);
                          const isSel = currentProduct?.kode === p.kode;
                          return (
                            <button
                              key={p.kode}
                              type="button"
                              onClick={() => setSelectedProductCode(p.kode)}
                              className={`px-3 py-1.5 rounded-md text-xs border border-l-4 border-l-amber-500 transition-all cursor-pointer flex items-center gap-2 ${
                                isSel
                                  ? 'bg-amber-950 text-white border-amber-500 shadow-xs'
                                  : 'bg-zinc-900 text-zinc-100 border-zinc-700/80 hover:bg-zinc-800'
                              }`}
                            >
                              <span className="font-bold">{p.nama}</span>
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  sq > 0
                                    ? 'text-emerald-400'
                                    : sq < 0
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                • {sq > 0 ? `Sisa ${sq} ${p.satuan}` : `Stok: ${sq} ${p.satuan}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : showStokHbSub && stokHbProducts.length > 0 ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowStokHbSub(false);
                              if (kasirKategoriFilter === 'HASIL BUMI') setKasirKategoriFilter('ALL');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 font-semibold cursor-pointer"
                          >
                            <ArrowLeft className="w-3 h-3" />
                            <span>Kembali</span>
                          </button>
                          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                            <Leaf className="w-3.5 h-3.5" />
                            <span>
                              Stok Hasil Bumi — Eceran / Customer Umum ({stokHbProducts.length} Komoditas)
                            </span>
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-400">
                          Potong stok HB otomatis (Kg)
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {stokHbProducts.map((p) => {
                          const linkedHb = getLinkedHbForProduct(p);
                          const sq = Math.round((Number(linkedHb?.stok) || 0) * 100) / 100;
                          const isSel = currentProduct?.kode === p.kode;
                          return (
                            <button
                              key={p.kode}
                              type="button"
                              onClick={() => setSelectedProductCode(p.kode)}
                              className={`px-3 py-1.5 rounded-md text-xs border border-l-4 border-l-emerald-500 transition-all cursor-pointer flex items-center gap-2 ${
                                isSel
                                  ? 'bg-emerald-950 text-white border-emerald-500 shadow-xs'
                                  : 'bg-zinc-900 text-zinc-100 border-zinc-700/80 hover:bg-zinc-800'
                              }`}
                            >
                              <span className="font-bold">{p.nama}</span>
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  sq > 0
                                    ? 'text-emerald-400'
                                    : sq < 0
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                • {sq.toLocaleString('id-ID')} Kg
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold ${isSewaAlatMode ? 'text-sky-300' : 'text-emerald-300'}`}>
                          {isSewaAlatMode
                            ? `Pilih Cepat Unit Alat / Armada (${inStockProducts.length} Unit):`
                            : `Pilih Cepat Produk Siap Jual (${
                                quickPickRegularProducts.length +
                                (tambangPkmProducts.length > 0 ? 1 : 0) +
                                (stokHbProducts.length > 0 ? 1 : 0)
                              } Pilihan):`}
                        </span>
                        <span className="text-[10px] text-zinc-400">
                          {isSewaAlatMode ? 'Klik unit untuk langsung isi durasi & tarif' : 'Warna garis kiri = pembeda kategori'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickPickRegularProducts.map((p) => {
                          const sq = getStokQty(p.kode);
                          const linkedHb = getLinkedHbForProduct(p);
                          const isAlat = isItemTanpaStok(p) && !linkedHb;
                          const isSel = currentProduct?.kode === p.kode;
                          const catTheme = getCategoryVisualTheme(p.kategori);
                          return (
                            <button
                              key={p.kode}
                              type="button"
                              onClick={() => setSelectedProductCode(p.kode)}
                              className={`px-2.5 py-1.5 rounded-md text-xs border border-l-4 ${catTheme.leftBorder} transition-all cursor-pointer flex items-center gap-2 ${
                                isSel
                                  ? isSewaAlatMode
                                    ? 'bg-sky-950 text-white border-sky-500 shadow-xs'
                                    : 'bg-emerald-950 text-white border-emerald-500 shadow-xs'
                                  : 'bg-zinc-900 text-zinc-100 border-zinc-700/80 hover:bg-zinc-800'
                              }`}
                            >
                              <span className="font-bold">{p.nama}</span>
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  linkedHb
                                    ? 'text-amber-300'
                                    : isAlat
                                    ? 'text-sky-300'
                                    : 'text-emerald-400'
                                }`}
                              >
                                •{' '}
                                {linkedHb
                                  ? `Stok HB ${linkedHb.nama}: ${(Number(linkedHb.stok) || 0).toLocaleString('id-ID')} Kg`
                                  : isAlat
                                  ? isSewaAlatMode
                                    ? `Per ${p.satuan}`
                                    : 'Tanpa Stok'
                                  : `Sisa ${sq} ${p.satuan}`}
                              </span>
                            </button>
                          );
                        })}

                        {/* Sub-grup tunggal: Barang dari Tambang Pulau Kemuning */}
                        {!isSewaAlatMode && tambangPkmProducts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowTambangPkmSub(true)}
                            className={`px-2.5 py-1.5 rounded-md text-xs border border-l-4 border-l-amber-500 transition-all cursor-pointer flex items-center gap-2 ${
                              isTambangPkmProduct(currentProduct)
                                ? 'bg-amber-950/90 text-amber-100 border-amber-500 shadow-xs'
                                : 'bg-amber-950/40 text-amber-200 border-amber-700/80 hover:bg-amber-950/80'
                            }`}
                          >
                            <Mountain className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span className="font-bold">Barang dari Tambang Pulau Kemuning</span>
                            <span className="font-mono text-[10px] font-semibold text-amber-300">
                              • {tambangPkmProducts.length} Item
                              {tambangPkmReadyCount > 0 ? ` (${tambangPkmReadyCount} Ready)` : ''}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          </button>
                        )}

                        {/* Sub-grup tunggal: Stok Hasil Bumi (Eceran / Customer Umum) */}
                        {!isSewaAlatMode && stokHbProducts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowTambangPkmSub(false);
                              setShowStokHbSub(true);
                            }}
                            className={`px-2.5 py-1.5 rounded-md text-xs border border-l-4 border-l-emerald-500 transition-all cursor-pointer flex items-center gap-2 ${
                              isStokHbProduct(currentProduct)
                                ? 'bg-emerald-950/90 text-emerald-100 border-emerald-500 shadow-xs'
                                : 'bg-emerald-950/40 text-emerald-200 border-emerald-700/80 hover:bg-emerald-950/80'
                            }`}
                          >
                            <Leaf className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span className="font-bold">Stok Hasil Bumi</span>
                            <span className="font-mono text-[10px] font-semibold text-emerald-300">
                              • {stokHbProducts.length} Komoditas
                              {stokHbReadyCount > 0 ? ` (${stokHbReadyCount} Ready)` : ''}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="p-2.5 bg-amber-950/40 border border-amber-800/70 rounded-lg flex items-center justify-between gap-2 text-xs text-amber-200">
                  <span>
                    {isSewaAlatMode
                      ? 'Belum ada daftar unit Alat / Armada (Kategori ALAT). Silakan tambahkan di Master Produk.'
                      : 'Belum ada barang toko dengan stok > 0.'}
                  </span>
                  {isSewaAlatMode && onNavigateToMasterProduk ? (
                    <button
                      type="button"
                      onClick={onNavigateToMasterProduk}
                      className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded font-bold text-[11px] shrink-0 cursor-pointer"
                    >
                      Buka Master Produk →
                    </button>
                  ) : (
                    !isSewaAlatMode &&
                    onNavigateToKulakan && (
                      <button
                        type="button"
                        onClick={onNavigateToKulakan}
                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Input Pembelian →
                      </button>
                    )
                  )}
                </div>
              )}

              {/* Clean Product / Equipment Selector */}
              <div ref={productDropdownRef} className="relative">
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  {isSewaAlatMode
                    ? 'Daftar Unit Sewa Alat & Satuan Hitung'
                    : 'Daftar Produk & Sisa Stok (Dikelompokkan per Kategori)'}
                </label>

                {(() => {
                  const selTheme = getCategoryVisualTheme(currentProduct?.kategori);
                  const selKatLabel = String(currentProduct?.kategori || 'LAINNYA').replace(/_/g, ' ');
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setProductDropdownOpen((prev) => {
                          const next = !prev;
                          if (!next) setDropdownTambangPkmOpen(false);
                          return next;
                        });
                      }}
                      className={`w-full bg-zinc-800 hover:bg-zinc-800/90 border ${
                        productDropdownOpen ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-zinc-700'
                      } border-l-4 ${selTheme.leftBorder} rounded-lg px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-all cursor-pointer`}
                    >
                      {currentProduct ? (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border shrink-0 ${selTheme.tagBg} ${selTheme.tagText} ${selTheme.tagBorder}`}
                            >
                              {selKatLabel}
                            </span>
                            {isTambangPkmProduct(currentProduct) && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 bg-amber-950/80 text-amber-300 border-amber-700">
                                Pulau Kemuning
                              </span>
                            )}
                            <span className="text-sm font-bold text-white truncate">
                              {currentProduct.nama}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            {currentLinkedHb ? (
                              <span className="text-xs font-bold font-mono text-amber-300 bg-amber-950/80 border border-amber-700 px-2.5 py-0.5 rounded">
                                Stok HB {currentLinkedHb.nama}: {stokTersediaCurrent.toLocaleString('id-ID')} Kg
                              </span>
                            ) : isCurrentAlatJasa ? (
                              <span className="text-xs font-bold font-mono text-sky-300 bg-sky-950/80 border border-sky-800 px-2.5 py-0.5 rounded">
                                Tanpa Stok
                              </span>
                            ) : (
                              <span
                                className={`text-xs font-bold font-mono px-2.5 py-0.5 rounded border ${
                                  stokTersediaCurrent > 0
                                    ? 'text-emerald-300 bg-emerald-950/80 border-emerald-800'
                                    : 'text-rose-300 bg-rose-950/80 border-rose-800'
                                }`}
                              >
                                Sisa Stok: {stokTersediaCurrent} {currentProduct.satuan}
                              </span>
                            )}
                            <ChevronDown
                              className={`w-4 h-4 text-zinc-400 transition-transform ${
                                productDropdownOpen ? 'rotate-180 text-emerald-400' : ''
                              }`}
                            />
                          </div>
                        </>
                      ) : (
                        <span className="text-xs text-zinc-400">Pilih produk yang akan dijual...</span>
                      )}
                    </button>
                  );
                })()}

                {productDropdownOpen && (
                  <div className="absolute z-40 mt-1.5 w-full bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl overflow-hidden">
                    {/* Search input inside dropdown */}
                    <div className="p-2.5 bg-zinc-950 border-b border-zinc-800">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          autoFocus
                          value={productSearchQuery}
                          onChange={(e) => setProductSearchQuery(e.target.value)}
                          placeholder="Cari nama produk atau kategori..."
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg pl-8 pr-8 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-hidden focus:border-emerald-500"
                        />
                        {productSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setProductSearchQuery('')}
                            className="absolute right-2.5 top-2 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Categorized Product List: ONLY Nama Produk & Sisa Stok */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-zinc-800/80">
                      {!productSearchQuery.trim() && dropdownTambangPkmOpen && tambangPkmProducts.length > 0 ? (
                        <div className="bg-zinc-900">
                          <div className="px-3 py-2 border-b border-amber-700/60 bg-amber-950/60 flex items-center justify-between sticky top-0 z-10 backdrop-blur-xs">
                            <button
                              type="button"
                              onClick={() => setDropdownTambangPkmOpen(false)}
                              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200 hover:text-white cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              <span>Kembali ke Semua Barang</span>
                            </button>
                            <span className="text-[10px] font-bold text-amber-300 uppercase">
                              Tambang Pulau Kemuning ({tambangPkmProducts.length})
                            </span>
                          </div>
                          <div className="divide-y divide-zinc-800/60">
                            {tambangPkmProducts.map((p) => {
                              const stQty = getStokQty(p.kode);
                              const isSelected = currentProduct?.kode === p.kode;
                              return (
                                <button
                                  key={p.kode}
                                  type="button"
                                  onClick={() => {
                                    setSelectedProductCode(p.kode);
                                    setProductDropdownOpen(false);
                                    setProductSearchQuery('');
                                    setDropdownTambangPkmOpen(false);
                                    setShowTambangPkmSub(true);
                                  }}
                                  className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 border-l-4 border-l-amber-500 transition-colors cursor-pointer ${
                                    isSelected ? 'bg-amber-950/70' : 'hover:bg-zinc-800/90'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    {isSelected && (
                                      <Check className="w-4 h-4 text-amber-400 shrink-0" />
                                    )}
                                    <span
                                      className={`text-sm font-bold truncate ${
                                        isSelected ? 'text-amber-200' : 'text-zinc-100'
                                      }`}
                                    >
                                      {p.nama}
                                    </span>
                                  </div>
                                  <div className="shrink-0">
                                    {stQty > 0 ? (
                                      <span className="text-xs font-bold font-mono text-emerald-300 bg-emerald-950/70 border border-emerald-800/80 px-2 py-0.5 rounded">
                                        Sisa: {stQty} {p.satuan}
                                      </span>
                                    ) : stQty < 0 ? (
                                      <span className="text-xs font-bold font-mono text-rose-300 bg-rose-950/80 border border-rose-700/80 px-2 py-0.5 rounded">
                                        Stok Minus: {stQty} {p.satuan}
                                      </span>
                                    ) : (
                                      <span className="text-xs font-semibold font-mono text-amber-300 bg-amber-950/50 border border-amber-800/70 px-2 py-0.5 rounded">
                                        Stok: 0 {p.satuan}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : !productSearchQuery.trim() && dropdownStokHbOpen && stokHbProducts.length > 0 ? (
                        <div className="bg-zinc-900">
                          <div className="px-3 py-2 border-b border-emerald-700/60 bg-emerald-950/60 flex items-center justify-between sticky top-0 z-10 backdrop-blur-xs">
                            <button
                              type="button"
                              onClick={() => setDropdownStokHbOpen(false)}
                              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-200 hover:text-white cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              <span>Kembali ke Semua Barang</span>
                            </button>
                            <span className="text-[10px] font-bold text-emerald-300 uppercase">
                              Stok Hasil Bumi ({stokHbProducts.length})
                            </span>
                          </div>
                          <div className="divide-y divide-zinc-800/60">
                            {stokHbProducts.map((p) => {
                              const linkedHb = getLinkedHbForProduct(p);
                              const stQty = Math.round((Number(linkedHb?.stok) || 0) * 100) / 100;
                              const isSelected = currentProduct?.kode === p.kode;
                              return (
                                <button
                                  key={p.kode}
                                  type="button"
                                  onClick={() => {
                                    setSelectedProductCode(p.kode);
                                    setProductDropdownOpen(false);
                                    setProductSearchQuery('');
                                    setDropdownStokHbOpen(false);
                                    setShowTambangPkmSub(false);
                                    setShowStokHbSub(true);
                                  }}
                                  className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 border-l-4 border-l-emerald-500 transition-colors cursor-pointer ${
                                    isSelected ? 'bg-emerald-950/70' : 'hover:bg-zinc-800/90'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    {isSelected && (
                                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                                    )}
                                    <span
                                      className={`text-sm font-bold truncate ${
                                        isSelected ? 'text-emerald-200' : 'text-zinc-100'
                                      }`}
                                    >
                                      {p.nama}
                                    </span>
                                  </div>
                                  <div className="shrink-0">
                                    <span
                                      className={`text-xs font-bold font-mono px-2 py-0.5 rounded border ${
                                        stQty > 0
                                          ? 'text-emerald-300 bg-emerald-950/70 border-emerald-800/80'
                                          : stQty < 0
                                          ? 'text-rose-300 bg-rose-950/80 border-rose-700/80'
                                          : 'text-amber-300 bg-amber-950/50 border-amber-800/70'
                                      }`}
                                    >
                                      Stok HB: {stQty.toLocaleString('id-ID')} Kg
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : groupedDropdownProducts.length === 0 ? (
                        <div className="p-5 text-center text-xs text-zinc-400">
                          Produk tidak ditemukan untuk pencarian "{productSearchQuery}".
                        </div>
                      ) : (
                        groupedDropdownProducts.map((group) => (
                          <div key={group.kategori} className="bg-zinc-900">
                            {/* Category Header Separator */}
                            <div
                              className={`px-3 py-1.5 border-y ${group.theme.headerBg} flex items-center justify-between sticky top-0 z-10 backdrop-blur-xs`}
                            >
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full ${group.theme.dot}`} />
                                <span
                                  className={`text-[11px] font-extrabold uppercase tracking-wider ${group.theme.headerText}`}
                                >
                                  Kategori: {group.label}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-zinc-300">
                                {group.items.length + (group.hasTambangPkmSub ? 1 : 0) + (group.hasStokHbSub ? 1 : 0)} Pilihan
                              </span>
                            </div>

                            {/* Items in this category */}
                            <div className="divide-y divide-zinc-800/60">
                              {/* Sub-grup tunggal: Barang dari Tambang Pulau Kemuning */}
                              {group.hasTambangPkmSub && tambangPkmProducts.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setDropdownTambangPkmOpen(true)}
                                  className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 border-l-4 border-l-amber-500 bg-amber-950/30 hover:bg-amber-950/60 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Mountain className="w-4 h-4 text-amber-400 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-sm font-bold text-amber-200 truncate">
                                        Barang dari Tambang Pulau Kemuning
                                      </div>
                                      <div className="text-[10px] text-amber-300/80">
                                        Klik untuk memilih Koral, Pasir, Split, atau Batu
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-xs font-bold font-mono text-amber-200 bg-amber-950/80 border border-amber-700/80 px-2 py-0.5 rounded">
                                      {tambangPkmProducts.length} Material
                                      {tambangPkmReadyCount > 0 ? ` · ${tambangPkmReadyCount} Ready` : ''}
                                    </span>
                                    <ChevronRight className="w-4 h-4 text-amber-400" />
                                  </div>
                                </button>
                              )}

                              {/* Sub-grup tunggal: Stok Hasil Bumi (Eceran / Customer Umum) */}
                              {group.hasStokHbSub && stokHbProducts.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setDropdownStokHbOpen(true)}
                                  className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 border-l-4 border-l-emerald-500 bg-emerald-950/30 hover:bg-emerald-950/60 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Leaf className="w-4 h-4 text-emerald-400 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-sm font-bold text-emerald-200 truncate">
                                        Stok Hasil Bumi (Eceran)
                                      </div>
                                      <div className="text-[10px] text-emerald-300/80">
                                        Klik untuk memilih Kopi, Kayu Manis, Lada, dll.
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-xs font-bold font-mono text-emerald-200 bg-emerald-950/80 border border-emerald-700/80 px-2 py-0.5 rounded">
                                      {stokHbProducts.length} Komoditas
                                      {stokHbReadyCount > 0 ? ` · ${stokHbReadyCount} Ready` : ''}
                                    </span>
                                    <ChevronRight className="w-4 h-4 text-emerald-400" />
                                  </div>
                                </button>
                              )}

                              {group.items.map((p) => {
                                const stQty = getStokQty(p.kode);
                                const linkedHb = getLinkedHbForProduct(p);
                                const isAlat = isItemTanpaStok(p) && !linkedHb;
                                const isSelected = currentProduct?.kode === p.kode;
                                return (
                                  <button
                                    key={p.kode}
                                    type="button"
                                    onClick={() => {
                                      setSelectedProductCode(p.kode);
                                      setProductDropdownOpen(false);
                                      setProductSearchQuery('');
                                      setDropdownTambangPkmOpen(false);
                                      setDropdownStokHbOpen(false);
                                      if (!isTambangPkmProduct(p)) {
                                        setShowTambangPkmSub(false);
                                      }
                                      if (!isStokHbProduct(p)) {
                                        setShowStokHbSub(false);
                                      }
                                    }}
                                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 border-l-4 ${group.theme.leftBorder} transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-emerald-950/70'
                                        : 'hover:bg-zinc-800/90'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      {isSelected && (
                                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                                      )}
                                      <span
                                        className={`text-sm font-bold truncate ${
                                          isSelected
                                            ? 'text-emerald-300'
                                            : !isAlat && !linkedHb && stQty <= 0
                                            ? 'text-zinc-300'
                                            : 'text-zinc-100'
                                        }`}
                                      >
                                        {p.nama}
                                      </span>
                                    </div>

                                    <div className="shrink-0">
                                      {linkedHb ? (
                                        <span className="text-xs font-bold font-mono text-amber-300 bg-amber-950/80 border border-amber-700/80 px-2 py-0.5 rounded">
                                          Stok HB {linkedHb.nama}: {(Number(linkedHb.stok) || 0).toLocaleString('id-ID')} Kg
                                        </span>
                                      ) : isAlat ? (
                                        <span className="text-xs font-bold font-mono text-sky-300 bg-sky-950/70 border border-sky-800/80 px-2 py-0.5 rounded">
                                          Tanpa Stok
                                        </span>
                                      ) : stQty > 0 ? (
                                        <span className="text-xs font-bold font-mono text-emerald-300 bg-emerald-950/70 border border-emerald-800/80 px-2 py-0.5 rounded">
                                          Sisa: {stQty} {p.satuan}
                                        </span>
                                      ) : stQty < 0 ? (
                                        <span className="text-xs font-bold font-mono text-rose-300 bg-rose-950/80 border border-rose-700/80 px-2 py-0.5 rounded">
                                          Stok Minus: {stQty} {p.satuan}
                                        </span>
                                      ) : (
                                        <span className="text-xs font-semibold font-mono text-amber-300 bg-amber-950/50 border border-amber-800/70 px-2 py-0.5 rounded">
                                          Stok: 0 {p.satuan}
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Real-time Stock & Cost Information Card */}
            {currentProduct && (
              <div
                className={`border rounded-lg p-3 space-y-2 text-xs ${
                  currentLinkedHb
                    ? 'bg-amber-950/25 border-amber-700/70'
                    : 'bg-zinc-800/80 border-zinc-700/80'
                }`}
              >
                {currentLinkedHb && (
                  <div className="flex items-start gap-2 pb-2 border-b border-amber-800/50 text-[11px] text-amber-200 leading-relaxed">
                    <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-amber-300">
                        Terhubung ke Stok Pembelian Hasil Bumi ({currentLinkedHb.kode} — {currentLinkedHb.nama}):
                      </strong>{' '}
                      Setiap penjualan <strong>{currentProduct.nama}</strong> (untuk roasting / eceran) otomatis memotong stok{' '}
                      <strong>{currentLinkedHb.nama}</strong> di Gudang Hasil Bumi sesuai jumlah Kg terjual.
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <span className="text-zinc-500 text-[10px] block">
                      {currentLinkedHb
                        ? `Stok Ready HB (${currentLinkedHb.nama})`
                        : isCurrentAlatJasa
                        ? isSewaAlatMode
                          ? 'Jenis Layanan'
                          : 'Status Stok'
                        : 'Stok Tersedia (Dari Pembelian)'}
                    </span>
                    {currentLinkedHb ? (
                      <span className={`font-bold font-mono ${stokTersediaCurrent <= 0 ? 'text-rose-400' : 'text-amber-300'}`}>
                        {stokTersediaCurrent.toLocaleString('id-ID')} Kg
                      </span>
                    ) : isCurrentAlatJasa ? (
                      <span className="font-bold text-sky-400">
                        {isSewaAlatMode ? 'Tanpa Stok (Sewa Jasa)' : 'Tanpa Stok (Produk Non-Stok)'}
                      </span>
                    ) : (
                      <span className={`font-bold font-mono ${stokTersediaCurrent <= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {stokTersediaCurrent} {currentProduct.satuan}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-zinc-500 text-[10px] block">
                      {currentLinkedHb
                        ? `Modal Rata2 HB ${currentLinkedHb.nama}`
                        : isCurrentAlatJasa
                        ? 'Modal Dasar'
                        : 'Modal HPP Pembelian'}
                    </span>
                    <span className="font-semibold text-zinc-300 font-mono">
                      {baseModalCurrent > 0
                        ? formatRupiah(baseModalCurrent)
                        : isCurrentAlatJasa
                        ? isSewaAlatMode
                          ? 'Rp 0 (Jasa Sewa)'
                          : 'Rp 0 (Tanpa Stok)'
                        : 'Rp 0 (Belum Kulak)'}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-[10px] block">
                      {isSewaAlatMode ? 'Tarif Sewa Umum' : 'Sugesti Eceran'}
                    </span>
                    <span className="font-semibold text-zinc-300 font-mono">
                      {formatRupiah(baseUmumCurrent)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-[10px] block">Sugesti Rekanan</span>
                    <span className="font-semibold text-amber-400 font-mono">
                      {formatRupiah(baseRekananCurrent)}
                    </span>
                  </div>
                </div>
                {!isCurrentAlatJasa && qtyInput > 0 && (
                  <div className="pt-1.5 border-t border-zinc-700/70 text-[11px] flex flex-wrap items-center justify-between gap-1 text-zinc-300">
                    <span>
                      {currentLinkedHb
                        ? `Potong Stok Pembelian HB (${currentLinkedHb.nama}):`
                        : 'Mutasi Stok Penjualan Ini:'}
                    </span>
                    <span className="font-mono font-semibold">
                      Stok {stokTersediaCurrent.toLocaleString('id-ID')} − Jual {qtyInput.toLocaleString('id-ID')} ={' '}
                      <strong className={stokTersediaCurrent - qtyInput < 0 ? 'text-rose-400' : 'text-emerald-400'}>
                        {(Math.round((stokTersediaCurrent - qtyInput) * 10000) / 10000).toLocaleString('id-ID')}{' '}
                        {currentLinkedHb ? 'Kg' : currentProduct.satuan}
                      </strong>
                      {stokTersediaCurrent - qtyInput < 0 && (
                        <span className="ml-1.5 font-sans text-[10px] font-semibold text-amber-300">
                          (Stok minus — otomatis memotong stok masuk berikutnya)
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Pricing & Negotiation Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
              {/* Qty Input (4 cols) */}
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  {isSewaAlatMode
                    ? `Durasi / Jumlah (${currentProduct?.satuan || 'Unit'})`
                    : `Qty / Jumlah (${currentProduct?.satuan || 'Unit'})`}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={isSewaAlatMode ? 'Contoh: 7,8 atau 3.5' : 'Contoh: 2,5 atau 1.5'}
                  value={qtyInputText}
                  onChange={(e) => setQtyInputText(sanitizeDecimalTyping(e.target.value))}
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 font-mono font-bold focus:outline-hidden focus:border-emerald-500"
                />
                <span className="block text-[10px] text-zinc-400 mt-0.5">
                  Mendukung desimal (koma <code className="text-zinc-300">,</code> atau titik <code className="text-zinc-300">.</code>)
                </span>
              </div>

              {/* Editable Suggested / Negotiated Price (8 cols) */}
              <div className="sm:col-span-8">
                <div className="flex items-center justify-between mb-1 flex-wrap gap-1">
                  <label className="text-xs font-bold text-zinc-200 flex items-center space-x-1.5">
                    <span>
                      {isSewaAlatMode
                        ? `Tarif Sewa per ${currentProduct?.satuan || 'Unit'}`
                        : 'Harga Deal / Nego Satuan'}
                    </span>
                    <span className="text-[10px] text-zinc-400 font-normal">
                      (Sugesti: {formatRupiah(currentSugestiPrice)})
                    </span>
                  </label>
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={handleSetHargaNol}
                      className="text-[10px] font-semibold text-amber-300 hover:text-amber-200 bg-amber-950/80 hover:bg-amber-900 px-2 py-0.5 rounded border border-amber-800 flex items-center space-x-1 transition-colors cursor-pointer"
                      title={
                        isSewaAlatMode
                          ? 'Set tarif sewa Rp 0 agar transaksi tetap bisa dilanjutkan'
                          : 'Set harga Rp 0 untuk operasional PT sendiri'
                      }
                    >
                      <Building2 className="w-3 h-3 text-amber-400" />
                      <span>{isSewaAlatMode ? 'Set Rp 0' : 'Set Rp 0 (Internal PT)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetToSuggestion}
                      className="text-[10px] text-emerald-400 hover:underline flex items-center space-x-1 cursor-pointer"
                      title="Kembalikan ke harga sugesti rekomendasi"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-zinc-400 font-mono">Rp</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={hargaNegoInput}
                    onChange={(e) => setHargaNegoInput(Math.max(0, Number(e.target.value)))}
                    className="w-full bg-zinc-800 border border-amber-600/80 rounded-lg pl-9 pr-3 py-2 text-xs text-zinc-100 font-mono font-bold focus:outline-hidden focus:border-amber-400"
                  />
                </div>
                <div className="text-[10px] text-zinc-400 mt-1 flex items-center justify-between">
                  <span>
                    {isSewaAlatMode
                      ? '💡 Isi tarif per jam / rit / trip (boleh Rp 0 agar transaksi tetap bisa lanjut).'
                      : '💡 Bisa ketik 0 jika barang diambil untuk operasional PT sendiri.'}
                  </span>
                  {hargaNegoInput === 0 && (
                    <span className={isSewaAlatMode ? 'text-sky-400 font-bold font-mono' : 'text-blue-400 font-bold font-mono'}>
                      {isSewaAlatMode ? '(TARIF SEWA RP 0)' : '(OPERASIONAL INTERNAL PT - RP 0)'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Realtime Profit/Loss Margin Indicator for physical goods (hidden clutter in Sewa Alat) */}
            {!isSewaAlatMode && (
              <div className="pt-1">
                {hargaNegoInput === 0 ? (
                  isCurrentAlatJasa && tipePembeli === 'REKANAN' && selectedMitraObj ? (
                    <div className="p-2.5 bg-amber-950/70 border border-amber-700/80 rounded-lg text-amber-100 text-xs flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        <Package className="w-4 h-4 text-amber-400 shrink-0" />
                        <div>
                          <strong className="text-amber-100">
                            Catat Pengambilan Bahan ke Nota {selectedMitraObj.nama} (Tanpa Stok · Rp 0):
                          </strong>
                          <div className="text-[11px] text-amber-200/90 mt-0.5">
                            Pengambilan <strong>{qtyInput} {currentProduct?.satuan}</strong> otomatis tercatat &amp; terakumulasi di Nota / Rekening Koran <strong>{selectedMitraObj.nama}</strong> tanpa memotong stok gudang dan tanpa menambah kas/piutang rupiah.
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-amber-300 shrink-0 text-right ml-2">
                        {qtyInput} {currentProduct?.satuan}
                      </span>
                    </div>
                  ) : (
                    <div className="p-2.5 bg-blue-950/80 border border-blue-800 rounded-lg text-blue-200 text-xs flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Building2 className="w-4 h-4 text-blue-400 shrink-0" />
                        <div>
                          <strong className="text-blue-100">Pemakaian Kebutuhan Internal PT (Harga Rp 0):</strong>
                          <div className="text-[11px] text-blue-300 mt-0.5">
                            {isCurrentAlatJasa
                              ? `Produk tanpa stok (${qtyInput} ${currentProduct?.satuan}) dicatat sebagai pengambilan bahan tanpa memotong stok gudang.`
                              : `Stok gudang otomatis berkurang ${qtyInput} ${currentProduct?.satuan}. Modal HPP (${formatRupiah(currentModalHpp * qtyInput)}) dibukukan sebagai biaya operasional PT.`}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-blue-300 shrink-0 text-right ml-2">
                        Beban HPP: {formatRupiah(currentModalHpp * qtyInput)}
                      </span>
                    </div>
                  )
                ) : isLoss ? (
                  <div className="p-2 bg-rose-950/80 border border-rose-800 rounded-lg text-rose-300 text-xs flex items-center justify-between">
                    <div className="flex items-center space-x-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>
                        <strong>Peringatan Rugi:</strong> Harga nego di bawah modal HPP ({formatRupiah(currentModalHpp)})!
                      </span>
                    </div>
                    <span className="font-mono font-bold text-rose-400">
                      Rugi: {formatRupiah(currentLabaPerUnit)} / {currentProduct?.satuan}
                    </span>
                  </div>
                ) : (
                  <div className="p-2 bg-emerald-950/60 border border-emerald-800/80 rounded-lg text-emerald-300 text-xs flex items-center justify-between">
                    <div className="flex items-center space-x-1.5">
                      <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        <strong>Estimasi Laba Kotor:</strong> Modal HPP {formatRupiah(currentModalHpp)} → Jual {formatRupiah(hargaNegoInput)}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-400">
                      +{formatRupiah(currentLabaPerUnit)} / {currentProduct?.satuan} (
                      {hargaNegoInput > 0 ? Math.round((currentLabaPerUnit / hargaNegoInput) * 100) : 0}%)
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Subtotal & Add Button */}
            <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
              <div>
                <span className="text-xs text-zinc-400">
                  {isSewaAlatMode ? 'Subtotal Sewa:' : 'Subtotal Item:'}
                </span>
                <span className="ml-2 text-base font-bold text-zinc-100 font-mono">
                  {formatRupiah(Math.round(qtyInput * hargaNegoInput))}
                </span>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                className={`flex items-center space-x-2 px-4 py-2 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer ${
                  isSewaAlatMode
                    ? 'bg-sky-600 hover:bg-sky-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>{isSewaAlatMode ? '+ Tambah ke Daftar Sewa' : '+ Masukkan Keranjang'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Cart Table & Payment Method */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-zinc-900 rounded-xl border border-zinc-800 overflow-hidden flex flex-col justify-between">
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-800/60">
              <div className="flex items-center space-x-2">
                {isSewaAlatMode ? (
                  <Truck className="w-4 h-4 text-sky-400" />
                ) : (
                  <ShoppingCart className="w-4 h-4 text-emerald-400" />
                )}
                <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                  {isSewaAlatMode
                    ? `Rincian Sewa Alat (${cart.length} Unit)`
                    : `Keranjang Penjualan (${cart.length} Item)`}
                </span>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                >
                  Kosongkan
                </button>
              )}
            </div>

            {/* Cart Items List with Inline Nego Price Edit */}
            <div className="p-3 divide-y divide-zinc-800 max-h-72 overflow-y-auto text-xs space-y-2">
              {cart.length === 0 && pendingSalePreview ? (
                <div className="p-2.5 bg-emerald-950/35 border border-emerald-800/70 rounded-lg space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold text-emerald-400 uppercase">
                    <span>Siap Disimpan Langsung</span>
                    <span>
                      {pendingSalePreview.isNonStokAlat
                        ? 'Sewa Jasa (Tanpa Stok)'
                        : `Stok: ${pendingSalePreview.stokTersedia} → ${pendingSalePreview.stokTersedia - pendingSalePreview.qty} ${pendingSalePreview.satuan}`}
                    </span>
                  </div>
                  <div className="font-semibold text-zinc-100">{pendingSalePreview.nama}</div>
                  <div className="font-mono text-[11px] text-zinc-300">
                    {pendingSalePreview.qty} {pendingSalePreview.satuan} × {formatRupiah(pendingSalePreview.harga)} ={' '}
                    <strong className="text-amber-400">{formatRupiah(pendingSalePreview.subtotal)}</strong>
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {pendingSalePreview.isNonStokAlat ? 'Modal Dasar' : 'Modal HPP Pembelian'}:{' '}
                    {formatRupiah(pendingSalePreview.hargaBeli)} / {pendingSalePreview.satuan}
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-10 text-center text-zinc-500">Keranjang kasir masih kosong</div>
              ) : (
                cart.map((item) => {
                  const itemProfit = (item.harga - item.hargaBeli) * item.qty;
                  const itemIsLoss = itemProfit < 0;

                  return (
                    <div key={item.kodeProduk} className="pt-2 first:pt-0 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-zinc-200 truncate">{item.nama}</div>
                          <div className="text-[10px] text-zinc-400 flex items-center space-x-2 mt-0.5">
                            <span>HPP: {formatRupiah(item.hargaBeli)}</span>
                            <span>•</span>
                            <span>Sugesti: {formatRupiah(item.hargaSugesti)}</span>
                          </div>
                        </div>

                        <button
                          onClick={() => handleRemoveFromCart(item.kodeProduk)}
                          className="text-zinc-500 hover:text-rose-400 p-1 transition-colors"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Inline Qty and Negotiated Price adjustments */}
                      <div className="flex items-center justify-between gap-2 bg-zinc-800/80 p-2 rounded-lg text-[11px]">
                        <div className="flex items-center space-x-1.5">
                          <span className="text-zinc-400 text-[10px]">Qty:</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={
                              cartQtyDrafts[item.kodeProduk] !== undefined
                                ? cartQtyDrafts[item.kodeProduk]
                                : String(item.qty).replace('.', ',')
                            }
                            onChange={(e) => {
                              const cleaned = sanitizeDecimalTyping(e.target.value);
                              setCartQtyDrafts((prev) => ({ ...prev, [item.kodeProduk]: cleaned }));
                              const parsed = parseDecimalId(cleaned);
                              if (parsed > 0) {
                                handleUpdateCartQty(item.kodeProduk, parsed);
                              }
                            }}
                            onBlur={() => {
                              setCartQtyDrafts((prev) => {
                                const next = { ...prev };
                                delete next[item.kodeProduk];
                                return next;
                              });
                            }}
                            className="w-16 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-zinc-100 font-mono text-center"
                          />
                          <span className="text-zinc-400 text-[10px]">{item.satuan}</span>
                        </div>

                        <div className="flex items-center space-x-1.5">
                          <span className="text-zinc-400 text-[10px]">Harga Nego:</span>
                          <div className="relative">
                            <span className="absolute left-1.5 top-0.5 text-[10px] text-zinc-500 font-mono">Rp</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={item.harga}
                              onChange={(e) =>
                                handleUpdateCartPrice(item.kodeProduk, Math.max(0, Number(e.target.value)))
                              }
                              className="w-24 bg-zinc-900 border border-amber-600/60 rounded pl-6 pr-1.5 py-0.5 text-xs text-amber-300 font-mono text-right font-semibold"
                            />
                          </div>
                          {item.harga > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateCartPrice(item.kodeProduk, 0)}
                              className="text-[10px] text-blue-400 hover:text-blue-300 underline cursor-pointer"
                              title={
                                isSewaAlatMode
                                  ? 'Ubah tarif sewa menjadi Rp 0'
                                  : 'Ubah harga menjadi Rp 0 untuk pemakaian PT'
                              }
                            >
                              {isSewaAlatMode ? 'Rp 0' : 'Rp 0 (PT)'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleUpdateCartPrice(item.kodeProduk, item.hargaSugesti)}
                              className="text-[10px] text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
                              title="Reset kembali ke harga sugesti normal"
                            >
                              Normal
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Item Subtotal & Profit Indicator */}
                      <div className="flex items-center justify-between text-[11px] px-1 font-mono">
                        {item.harga === 0 ? (
                          <span className={`${isSewaAlatMode ? 'text-sky-400' : 'text-blue-400'} font-semibold flex items-center space-x-1`}>
                            <Building2 className={`w-3.5 h-3.5 ${isSewaAlatMode ? 'text-sky-400' : 'text-blue-400'} shrink-0`} />
                            <span>
                              {isSewaAlatMode && metode !== 'INTERNAL_PT'
                                ? 'Tarif Sewa Rp 0'
                                : '🏢 Pemakaian Internal PT (Rp 0)'}
                            </span>
                          </span>
                        ) : (
                          <span className={itemIsLoss ? 'text-rose-400' : 'text-emerald-400 font-medium'}>
                            {itemIsLoss ? '🔴 Rugi: ' : '🟢 Laba: '}
                            {formatRupiah(itemProfit)}
                          </span>
                        )}
                        <span className="font-bold text-zinc-100">
                          Subtotal: {formatRupiah(item.subtotal)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Total Summary with Profit/Loss Preview */}
            <div className="p-4 bg-zinc-800/80 border-t border-zinc-700/80 space-y-1.5 text-xs">
              <div className="flex justify-between items-center text-zinc-400">
                <span>{isSewaAlatMode ? 'Total Pendapatan Sewa:' : 'Total Omzet Penjualan:'}</span>
                <span className="font-mono text-zinc-200 font-semibold">{formatRupiah(totalOmzet)}</span>
              </div>
              {!isSewaAlatMode && (
                <>
                  <div className="flex justify-between items-center text-zinc-400">
                    <span>Total Modal HPP Barang:</span>
                    <span className="font-mono text-zinc-400">{formatRupiah(totalModalHpp)}</span>
                  </div>
                  {totalOmzet === 0 ? (
                    <div className="flex justify-between items-center pt-1 border-t border-zinc-700 text-blue-300">
                      <span className="font-semibold flex items-center space-x-1">
                        <Building2 className="w-3.5 h-3.5 text-blue-400" />
                        <span>Status Transaksi Internal PT:</span>
                      </span>
                      <span className="font-mono font-bold text-blue-300">
                        Beban Operasional PT ({formatRupiah(totalModalHpp)})
                      </span>
                    </div>
                  ) : (
                    <div className="flex justify-between items-center pt-1 border-t border-zinc-700">
                      <span className="font-semibold text-zinc-300 flex items-center space-x-1">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Estimasi Laba Kotor Transaksi:</span>
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          totalLabaKotor >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {totalLabaKotor >= 0 ? '+' : ''}
                        {formatRupiah(totalLabaKotor)} ({Math.round(persentaseMargin)}%)
                      </span>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between items-center text-base font-bold text-zinc-100 pt-1.5 border-t border-zinc-700">
                <span>{isSewaAlatMode ? 'Total Tagihan Sewa:' : 'Total Tagihan:'}</span>
                <span className={`font-mono text-lg font-bold ${totalOmzet === 0 ? (isSewaAlatMode && metode !== 'INTERNAL_PT' ? 'text-sky-400' : 'text-blue-400') : 'text-amber-400'}`}>
                  {totalOmzet === 0
                    ? isSewaAlatMode && metode !== 'INTERNAL_PT'
                      ? 'Rp 0'
                      : 'Rp 0 (Pemakaian Internal PT)'
                    : formatRupiah(totalOmzet)}
                </span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="p-4 space-y-3 border-t border-zinc-800 text-xs">
              <div className="flex items-center justify-between">
                <label className="block font-bold text-zinc-300 uppercase tracking-wider text-[11px]">
                  3. Metode Pembayaran <span className="text-rose-400">*</span>
                </label>
                {totalOmzet === 0 && (
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      isSewaAlatMode && metode !== 'INTERNAL_PT'
                        ? 'text-sky-300 bg-sky-950 border-sky-800'
                        : 'text-blue-300 bg-blue-950 border-blue-800'
                    }`}
                  >
                    {isSewaAlatMode && metode !== 'INTERNAL_PT'
                      ? 'Tarif Rp 0 — Boleh Lanjut'
                      : 'Tagihan Rp 0 (Internal PT)'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setMetode('TUNAI')}
                  className={`py-2 px-2 text-center rounded-lg font-semibold border transition-all cursor-pointer ${
                    metode === 'TUNAI'
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                      : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-750'
                  }`}
                >
                  Tunai (KAS01)
                </button>

                <button
                  type="button"
                  onClick={() => setMetode('TRANSFER')}
                  className={`py-2 px-2 text-center rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                    metode === 'TRANSFER'
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                      : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-750'
                  }`}
                >
                  Transfer Bank
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMetode('SPLIT');
                    const cur = Number(String(nominalTunaiSplit || '').replace(/[^0-9]/g, '')) || 0;
                    if (tagihanBersihKantor > 1 && (cur <= 0 || cur >= tagihanBersihKantor)) {
                      setNominalTunaiSplit(String(Math.floor(tagihanBersihKantor / 2)));
                    }
                  }}
                  className={`py-2 px-2 text-center rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                    metode === 'SPLIT'
                      ? 'bg-indigo-600 text-white border-indigo-400 shadow-xs'
                      : 'bg-indigo-950/60 text-indigo-200 border-indigo-700/80 hover:bg-indigo-900/60'
                  }`}
                >
                  Cash + Transfer
                </button>

                <button
                  type="button"
                  onClick={() => setMetode('KASBON')}
                  className={`py-2 px-2 text-center rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                    metode === 'KASBON'
                      ? 'bg-amber-600 text-white border-amber-500 shadow-xs'
                      : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-750'
                  }`}
                >
                  Kasbon (Bon)
                </button>

                <button
                  type="button"
                  onClick={() => setMetode('SINKRON')}
                  className={`py-2 px-2 text-center rounded-lg font-semibold border transition-all cursor-pointer ${
                    metode === 'SINKRON'
                      ? 'bg-teal-600 text-white border-teal-400 shadow-xs'
                      : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-750'
                  }`}
                >
                  Sinkron (Lunas Rp 0)
                </button>

                <button
                  type="button"
                  onClick={() => setMetode('INTERNAL_PT')}
                  className={`py-2 px-2 text-center rounded-lg font-semibold border transition-all cursor-pointer ${
                    metode === 'INTERNAL_PT'
                      ? 'bg-blue-600 text-white border-blue-500 shadow-xs'
                      : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-750'
                  }`}
                >
                  Ke Divisi PT
                </button>

                {!isSewaAlatMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setMetode('PEMAKAIAN_PENGELUARAN');
                      const hasSolar = effectiveSaleItems.some((it) =>
                        it.nama.toUpperCase().includes('SOLAR')
                      );
                      if (hasSolar) {
                        setKategoriPengeluaran('SOLAR');
                      }
                    }}
                    className={`py-2 px-2 text-center rounded-lg font-semibold border transition-all cursor-pointer ${
                      metode === 'PEMAKAIAN_PENGELUARAN'
                        ? 'bg-orange-600 text-white border-orange-400 shadow-xs'
                        : 'bg-zinc-800 text-orange-300 border-orange-800/70 hover:bg-zinc-750'
                    }`}
                  >
                    Ke Pengeluaran
                  </button>
                )}
              </div>

              {metode === 'SINKRON' && (
                <div className="p-2.5 bg-teal-950/70 rounded-lg border border-teal-700 text-[11px] text-teal-100 space-y-1">
                  <div className="font-bold flex items-center space-x-1.5 text-teal-200">
                    <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
                    <span>Metode SINKRON — Terhitung LUNAS Tanpa Uang Fisik Masuk</span>
                  </div>
                  <p className="text-[10px] text-teal-300 leading-relaxed">
                    Nota penjualan otomatis berstatus <strong>LUNAS</strong> (tidak menjadi piutang/bon) dan stok gudang tetap berkurang, namun <strong>tidak menambah saldo Kas Kasir (KAS01) maupun Bank</strong>.
                  </p>
                </div>
              )}

              {metode === 'PEMAKAIAN_PENGELUARAN' && (
                <div className="p-3 bg-orange-950/60 rounded-lg border border-orange-700/80 text-[11px] text-orange-100 space-y-2.5">
                  <div>
                    <div className="font-bold text-orange-200">
                      Aliran Barang ke Pencatatan PENGELUARAN (Contoh: Pemakaian SOLAR Inventaris Gudang)
                    </div>
                    <p className="text-[10px] text-orange-300/90 mt-0.5 leading-relaxed">
                      Otomatis mengurangi stok barang di gudang dan <strong>otomatis menambah nominal pencatatan Pengeluaran</strong> senilai{' '}
                      <strong className="font-mono">
                        {formatRupiah(totalOmzet > 0 ? totalOmzet : totalModalHpp)}
                      </strong>{' '}
                      tanpa mengurangi uang fisik Kas Kasir (KAS01).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-orange-200 mb-1">
                        Pilih Item Pengeluaran Tujuan <span className="text-rose-400">*</span>
                      </label>
                      <select
                        value={kategoriPengeluaran}
                        onChange={(e) => setKategoriPengeluaran(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-orange-700 text-zinc-100 text-xs font-semibold focus:outline-hidden focus:border-orange-400"
                      >
                        {(masterPengeluaranItems.length > 0
                          ? masterPengeluaranItems.map((m) => m.nama)
                          : ['SOLAR', 'BBM & TRANSPORTASI', 'PERAWATAN MESIN / KENDARAAN', 'OPERASIONAL GUDANG']
                        ).map((itemNama) => (
                          <option key={itemNama} value={itemNama}>
                            {itemNama}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-orange-200 mb-1">
                        Unit Inventaris / Armada Pemakai (Opsional)
                      </label>
                      <select
                        value={selectedInventarisId}
                        onChange={(e) => setSelectedInventarisId(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-orange-700/70 text-zinc-100 text-xs focus:outline-hidden focus:border-orange-400"
                      >
                        <option value="">— Gudang / Operasional Umum —</option>
                        {inventarisList.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.namaItem}
                            {inv.nomorPlat && inv.nomorPlat !== '-' ? ` (${inv.nomorPlat})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {metode === 'INTERNAL_PT' && (
                tipePembeli === 'REKANAN' && selectedMitraObj && effectiveSaleItems.length > 0 && effectiveSaleItems.every((it) => it.isNonStokAlat) ? (
                  <div className="p-2.5 bg-amber-950/70 rounded-lg border border-amber-700/80 text-[11px] text-amber-100 space-y-1">
                    <div className="font-bold flex items-center space-x-1.5 text-amber-200">
                      <Package className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Pengambilan Bahan ke Nota {selectedMitraObj.nama} (Catat Kg · Rp 0)</span>
                    </div>
                    <p className="text-[10px] text-amber-200/90 leading-relaxed">
                      Qty pengambilan bahan langsung masuk ke <strong>Nota / Rekening Koran {selectedMitraObj.nama}</strong> dan terakumulasi otomatis dalam Kg tanpa memotong stok gudang dan tanpa menambah kas maupun piutang rupiah.
                    </p>
                  </div>
                ) : (
                  <div className="p-2.5 bg-blue-950/70 rounded-lg border border-blue-800 text-[11px] text-blue-200 space-y-1">
                    <div className="font-bold flex items-center space-x-1.5 text-blue-100">
                      <Building2 className="w-4 h-4 text-blue-400 shrink-0" />
                      <span>Pemakaian Sendiri ke Divisi PT (Harga Rp 0)</span>
                    </div>
                    <p className="text-[10px] text-blue-300 leading-relaxed">
                      Barang toko dikeluarkan untuk operasional kebun / kantor PT Wijaya Agro tanpa penerimaan uang kas. Stok fisik gudang tetap dipotong secara akurat dan modal HPP barang ({formatRupiah(totalModalHpp)}) dibukukan sebagai beban operasional perusahaan.
                    </p>
                  </div>
                )
              )}

              {metode === 'TRANSFER' && (
                <div className="space-y-1.5 p-2.5 bg-zinc-800 rounded-lg border border-zinc-700 text-[11px]">
                  <label className="block font-semibold text-zinc-300">
                    Pilih Rekening Bank / Berangkas (Uang Riil Masuk):
                  </label>
                  <RekeningColorPicker
                    value={rekeningTujuan}
                    onChange={setRekeningTujuan}
                    accounts={availableBanks}
                    compact
                  />
                </div>
              )}

              {metode === 'SPLIT' && (
                <div className="p-3 bg-indigo-950/50 rounded-lg border border-indigo-700/80 text-[11px] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-indigo-200">
                      Pembayaran Gabungan: Sebagian Cash (KAS01) + Sebagian Transfer
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (tagihanBersihKantor > 1) {
                          setNominalTunaiSplit(String(Math.floor(tagihanBersihKantor / 2)));
                        }
                      }}
                      className="px-2 py-0.5 rounded border border-indigo-500/70 bg-zinc-900 text-indigo-200 text-[10px] font-bold hover:bg-indigo-900/60 cursor-pointer whitespace-nowrap"
                    >
                      Bagi 50% / 50%
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2 rounded-md bg-zinc-900/90 border border-emerald-700/70 space-y-1">
                      <label className="block text-[10px] font-bold text-emerald-300 uppercase">
                        Porsi Cash Masuk (KAS01)
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-400">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="Nominal Cash"
                          value={
                            nominalTunaiSplit
                              ? Number(nominalTunaiSplit.replace(/[^0-9]/g, '') || 0).toLocaleString('id-ID')
                              : ''
                          }
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, '');
                            setNominalTunaiSplit(digits);
                          }}
                          className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-zinc-950 border border-emerald-700/80 text-emerald-300 font-mono tabular-nums font-bold text-xs focus:outline-hidden focus:border-emerald-400"
                        />
                      </div>
                    </div>

                    <div className="p-2 rounded-md bg-zinc-900/90 border border-indigo-700/70 space-y-1">
                      <label className="block text-[10px] font-bold text-indigo-300 uppercase">
                        Porsi Transfer Bank (Sisa)
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-400">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="Nominal Transfer"
                          value={splitTransferVal > 0 ? splitTransferVal.toLocaleString('id-ID') : ''}
                          onChange={(e) => {
                            const trf = Math.max(
                              0,
                              Math.min(
                                tagihanBersihKantor,
                                Math.round(Number(e.target.value.replace(/[^0-9]/g, '')) || 0)
                              )
                            );
                            setNominalTunaiSplit(String(Math.max(0, tagihanBersihKantor - trf)));
                          }}
                          className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-zinc-950 border border-indigo-700/80 text-indigo-300 font-mono tabular-nums font-bold text-xs focus:outline-hidden focus:border-indigo-400"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold text-zinc-300">
                      Rekening Bank Tujuan Porsi Transfer:
                    </label>
                    <RekeningColorPicker
                      value={rekeningTujuan}
                      onChange={setRekeningTujuan}
                      accounts={availableBanks}
                      compact
                    />
                  </div>

                  {!isSplitModeValid && tagihanBersihKantor > 0 && (
                    <div className="text-[10px] text-rose-300 font-semibold">
                      ⚠ Isi porsi Cash &gt; Rp 0 dan lebih kecil dari {formatRupiah(tagihanBersihKantor)} agar kedua metode terisi.
                    </div>
                  )}
                </div>
              )}

              {metode === 'KASBON' && (
                <div className="p-3 bg-amber-950/60 rounded-lg border border-amber-800/80 text-[11px] text-amber-200 space-y-2.5">
                  <div>
                    <div className="font-bold flex items-center space-x-1 text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Penjualan Kasbon (Bisa Disertai DP / Bayar Sebagian)</span>
                    </div>
                    <p className="text-[10px] text-amber-200/80 mt-0.5 leading-relaxed">
                      Barang keluar dan stok berkurang. Jika mitra menitipkan uang DP di awal (Tunai/Transfer), isi nominal DP di bawah — uang DP langsung masuk ke Kas/Bank, dan sisanya otomatis menjadi piutang kasbon (BON01).
                    </p>
                  </div>

                  {/* Input DP / Bayar Awal Opsional */}
                  <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-amber-700/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold text-amber-200 text-[11px]">
                        DP / Bayar di Awal (Opsional)
                      </label>
                      {effectiveDpNominal > 0 && (
                        <button
                          type="button"
                          onClick={() => setDpNominalInput('')}
                          className="text-[10px] text-zinc-400 hover:text-rose-300 underline cursor-pointer"
                        >
                          Reset Rp 0 (Kasbon Penuh)
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Nominal DP / Bayar Awal (Rp)
                        </label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-400">
                            Rp
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="0 (kosongkan jika tanpa DP)"
                            value={
                              dpNominalInput
                                ? Number(dpNominalInput.replace(/[^0-9]/g, '') || 0).toLocaleString('id-ID')
                                : ''
                            }
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^0-9]/g, '');
                              setDpNominalInput(digits);
                            }}
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-700 text-emerald-300 font-mono font-bold text-xs focus:outline-hidden focus:border-emerald-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Metode Pembayaran DP
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDpMetode('TUNAI')}
                            className={`py-1.5 px-2 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                              dpMetode === 'TUNAI'
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-zinc-950 text-zinc-400 border-zinc-700 hover:text-zinc-200'
                            }`}
                          >
                            Tunai (KAS01)
                          </button>
                          <button
                            type="button"
                            onClick={() => setDpMetode('TRANSFER')}
                            className={`py-1.5 px-2 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                              dpMetode === 'TRANSFER'
                                ? 'bg-sky-600 text-white border-sky-500'
                                : 'bg-zinc-950 text-zinc-400 border-zinc-700 hover:text-zinc-200'
                            }`}
                          >
                            Transfer Bank
                          </button>
                        </div>
                      </div>
                    </div>

                    {dpMetode === 'TRANSFER' && (
                      <div className="pt-0.5">
                        <label className="block text-[10px] text-sky-300 font-semibold mb-1">
                          Rekening Bank / Berangkas Tujuan Transfer DP:
                        </label>
                        <RekeningColorPicker
                          value={dpRekeningTujuan}
                          onChange={setDpRekeningTujuan}
                          accounts={availableBanks}
                          compact
                        />
                      </div>
                    )}

                    {/* Ringkasan TOTAL / BAYAR (DP) / SISA KASBON */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800 text-center">
                      <div className="p-1.5 rounded bg-zinc-950/80 border border-zinc-800">
                        <div className="text-[9.5px] uppercase text-zinc-400 font-semibold">TOTAL</div>
                        <div className="font-mono font-bold text-xs text-zinc-100 tabular-nums">
                          {formatRupiah(totalOmzet)}
                        </div>
                      </div>
                      <div className="p-1.5 rounded bg-emerald-950/50 border border-emerald-800/60">
                        <div className="text-[9.5px] uppercase text-emerald-300 font-semibold">
                          BAYAR (DP)
                        </div>
                        <div className="font-mono font-bold text-xs text-emerald-400 tabular-nums">
                          {formatRupiah(effectiveDpNominal)}
                        </div>
                        {effectiveDpNominal > 0 && (
                          <div className="text-[9px] text-emerald-300/80 truncate">
                            {dpMetode === 'TRANSFER' ? dpRekeningTujuan : 'Tunai KAS01'}
                          </div>
                        )}
                      </div>
                      <div
                        className={`p-1.5 rounded border ${
                          effectiveDpNominal > 0 && effectiveDpNominal >= totalOmzet
                            ? 'bg-rose-950/60 border-rose-700'
                            : 'bg-amber-950/60 border-amber-700/70'
                        }`}
                      >
                        <div className="text-[9.5px] uppercase text-amber-300 font-semibold">
                          SISA KASBON
                        </div>
                        <div
                          className={`font-mono font-bold text-xs tabular-nums ${
                            effectiveDpNominal > 0 && effectiveDpNominal >= totalOmzet
                              ? 'text-rose-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {formatRupiah(sisaKasbonPreview)}
                        </div>
                      </div>
                    </div>

                    {effectiveDpNominal > 0 && effectiveDpNominal >= tagihanBersihKantor && (
                      <div className="text-[10px] text-rose-300 font-semibold">
                        Nominal DP sama dengan / melebihi sisa tagihan ke kantor ({formatRupiah(tagihanBersihKantor)}). Silakan pilih metode LUNAS (Tunai / Transfer Bank) saja.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Opsi Potong Uang Jalan Langsung ke Sopir (Khusus Sewa Alat & Armada) */}
              {isSewaAlatMode &&
                (metode === 'TUNAI' || metode === 'TRANSFER' || metode === 'SPLIT' || metode === 'KASBON') && (
                  <div className="p-3 rounded-lg bg-sky-950/40 border border-sky-800/80 text-[11px] space-y-2.5">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={pakaiPotongUangJalan}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setPakaiPotongUangJalan(checked);
                          if (!checked) {
                            setPotonganUangJalanInput('');
                            setPenerimaUangJalan('');
                            setArmadaUangJalanId('');
                          }
                        }}
                        className="mt-0.5 rounded border-sky-500 accent-sky-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sky-200">
                          Potong Uang Jalan Langsung ke Sopir (Dibayar Customer di Jalan)
                        </div>
                        <p className="text-[10px] text-sky-300/85 mt-0.5 leading-relaxed">
                          Aktifkan bila customer sudah bayar uang jalan langsung ke sopir. Uang masuk kantor otomatis dikurangi, dan biaya uang jalan tercatat otomatis di <strong>Pengeluaran (Non-Kas)</strong> tanpa memotong saldo rekening PT.
                        </p>
                      </div>
                    </label>

                    {pakaiPotongUangJalan && (
                      <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-sky-700/60 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-sky-200 font-semibold mb-1">
                              Nominal Uang Jalan ke Sopir (Rp) <span className="text-rose-400">*</span>
                            </label>
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-400">
                                Rp
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                placeholder="Contoh: 4.500.000"
                                value={
                                  potonganUangJalanInput
                                    ? Number(potonganUangJalanInput.replace(/[^0-9]/g, '') || 0).toLocaleString('id-ID')
                                    : ''
                                }
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/[^0-9]/g, '');
                                  setPotonganUangJalanInput(digits);
                                }}
                                className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-zinc-950 border border-sky-700 text-amber-300 font-mono font-bold text-xs focus:outline-hidden focus:border-sky-400"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] text-sky-200 font-semibold mb-1">
                              Nama Sopir / Operator (Opsional)
                            </label>
                            <input
                              type="text"
                              placeholder="Contoh: Sopir Truck / Pak Budi"
                              value={penerimaUangJalan}
                              onChange={(e) => setPenerimaUangJalan(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-700 text-zinc-100 text-xs focus:outline-hidden focus:border-sky-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-1">
                              Pos Pengeluaran Otomatis (Non-Kas)
                            </label>
                            <select
                              value={kategoriUangJalan}
                              onChange={(e) => setKategoriUangJalan(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-700 text-zinc-100 text-xs font-semibold focus:outline-hidden focus:border-sky-400"
                            >
                              {Array.from(
                                new Set([
                                  'UANG JALAN',
                                  ...masterPengeluaranItems.map((m) => m.nama),
                                ])
                              ).map((katNama) => (
                                <option key={katNama} value={katNama}>
                                  {katNama}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-1">
                              Unit Armada / Truck (Opsional)
                            </label>
                            <select
                              value={armadaUangJalanId}
                              onChange={(e) => {
                                const nextId = e.target.value;
                                setArmadaUangJalanId(nextId);
                                if (nextId && !penerimaUangJalan.trim()) {
                                  const foundInv = inventarisList.find((iv) => iv.id === nextId);
                                  if (foundInv?.driverPenanggungJawab) {
                                    setPenerimaUangJalan(foundInv.driverPenanggungJawab);
                                  }
                                }
                              }}
                              className="w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-700 text-zinc-100 text-xs focus:outline-hidden focus:border-sky-400"
                            >
                              <option value="">— Tanpa Unit Armada Spesifik —</option>
                              {inventarisList.map((inv) => (
                                <option key={inv.id} value={inv.id}>
                                  {inv.namaItem}
                                  {inv.nomorPlat && inv.nomorPlat !== '-' ? ` (${inv.nomorPlat})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Ringkasan 3 Kolom: Nilai Sewa / Potong Uang Jalan / Masuk Kantor */}
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800 text-center">
                          <div className="p-1.5 rounded bg-zinc-950/80 border border-zinc-800">
                            <div className="text-[9.5px] uppercase text-zinc-400 font-semibold">
                              NILAI SEWA
                            </div>
                            <div className="font-mono font-bold text-xs text-zinc-100 tabular-nums">
                              {formatRupiah(totalOmzet)}
                            </div>
                          </div>
                          <div className="p-1.5 rounded bg-amber-950/50 border border-amber-800/60">
                            <div className="text-[9.5px] uppercase text-amber-300 font-semibold">
                              UANG JALAN SOPIR
                            </div>
                            <div className="font-mono font-bold text-xs text-amber-400 tabular-nums">
                              -{formatRupiah(effectivePotonganUangJalan)}
                            </div>
                            <div className="text-[9px] text-amber-300/80 truncate">
                              Non-Kas ({kategoriUangJalan})
                            </div>
                          </div>
                          <div
                            className={`p-1.5 rounded border ${
                              effectivePotonganUangJalan > totalOmzet
                                ? 'bg-rose-950/60 border-rose-700'
                                : 'bg-emerald-950/50 border-emerald-800/60'
                            }`}
                          >
                            <div className="text-[9.5px] uppercase text-emerald-300 font-semibold">
                              {metode === 'KASBON' ? 'TAGIHAN KANTOR' : 'MASUK KANTOR'}
                            </div>
                            <div
                              className={`font-mono font-bold text-xs tabular-nums ${
                                effectivePotonganUangJalan > totalOmzet
                                  ? 'text-rose-400'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {formatRupiah(tagihanBersihKantor)}
                            </div>
                            <div className="text-[9px] text-emerald-300/80 truncate">
                              {metode === 'TRANSFER'
                                ? rekeningTujuan || 'Bank'
                                : metode === 'SPLIT'
                                ? `KAS01 + ${rekeningTujuan || 'Bank'}`
                                : metode === 'KASBON'
                                ? 'Sisa ke BON01'
                                : 'Tunai KAS01'}
                            </div>
                          </div>
                        </div>

                        {effectivePotonganUangJalan > totalOmzet && (
                          <div className="text-[10px] text-rose-300 font-semibold">
                            Nominal uang jalan langsung melebihi nilai sewa ({formatRupiah(totalOmzet)}).
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

              <div
                className={`p-2.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                  isSewaAlatMode
                    ? 'bg-sky-950/50 border-sky-800/80 text-sky-200'
                    : 'bg-emerald-950/50 border-emerald-800/80 text-emerald-200'
                }`}
              >
                <span>
                  {isSewaAlatMode ? (
                    <>
                      <strong>Aturan Otomatis Arus Kas Sewa Alat:</strong> Pendapatan jasa <strong>Sewa Alat &amp; Armada</strong> otomatis masuk ke divisi <strong>Wijaya Transport</strong> (tetap bisa diubah jika diperlukan).
                    </>
                  ) : (
                    <>
                      <strong>Aturan Otomatis Arus Kas Barang Toko:</strong> Kategori <strong>OKUSSA</strong> masuk ke <strong>Okussa</strong>, kategori <strong>PUPUK</strong> masuk ke <strong>CV Wijaya Agro</strong>, dan produk lainnya masuk ke <strong>Wijaya Karya</strong>.
                    </>
                  )}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-mono font-bold shrink-0 ${
                    isSewaAlatMode ? 'bg-sky-900 text-sky-100' : 'bg-emerald-900 text-emerald-100'
                  }`}
                >
                  {divisi}
                </span>
              </div>

              <ArusKasDivisiSelectorCard
                direction="MASUK"
                metode={
                  metode === 'KASBON' && effectiveDpNominal > 0
                    ? dpMetode
                    : !isSewaAlatMode && totalOmzet === 0 && metode !== 'KASBON'
                    ? 'INTERNAL_PT'
                    : metode
                }
                nominal={
                  metode === 'KASBON' && effectiveDpNominal > 0
                    ? effectiveDpNominal
                    : effectivePotonganUangJalan > 0
                    ? tagihanBersihKantor
                    : totalOmzet
                }
                divisi={divisi}
                divisiOptions={divisiOptions}
                onChangeDivisi={setDivisi}
                rekeningList={rekeningList}
                theme="dark"
                onDivisiCreated={onRefresh}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Tanggal Transaksi (Fleksibel)
                  </label>
                  <input
                    type="date"
                    value={tanggalInput}
                    onChange={(e) => setTanggalInput(e.target.value)}
                    className="w-full px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-xs font-mono text-zinc-200 focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {isSewaAlatMode ? 'Catatan Lokasi Proyek / Pekerjaan' : 'Catatan Nota / Transaksi'}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      isSewaAlatMode
                        ? 'Contoh: Lokasi kebun Tanjung Kari, operator, atau rincian pekerjaan...'
                        : 'Keterangan keperluan barang, lokasi kebun, atau kesepakatan nego...'
                    }
                    value={keterangan}
                    onChange={(e) => setKeterangan(e.target.value)}
                    className="w-full px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-xs text-zinc-200 focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={effectiveSaleItems.length === 0 || submitting}
                onClick={handleOpenConfirmSale}
                className={`w-full py-2.5 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer ${
                  metode === 'PEMAKAIAN_PENGELUARAN'
                    ? 'bg-orange-600 hover:bg-orange-500'
                    : metode === 'SINKRON'
                    ? 'bg-teal-600 hover:bg-teal-500'
                    : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0)
                    ? 'bg-blue-600 hover:bg-blue-500'
                    : metode === 'KASBON' && effectiveDpNominal > 0
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : isSewaAlatMode
                    ? 'bg-sky-600 hover:bg-sky-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {metode === 'PEMAKAIAN_PENGELUARAN'
                    ? `Simpan Pemakaian ke Pengeluaran ${kategoriPengeluaran}`
                    : metode === 'SINKRON'
                    ? `Simpan ${isSewaAlatMode ? 'Sewa Alat' : 'Penjualan'} Sinkron (${formatRupiah(totalOmzet)})`
                    : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0)
                    ? `Simpan ${isSewaAlatMode ? 'Pemakaian Alat' : 'Pengeluaran'} Internal PT (${effectiveSaleItems.length} Item)`
                    : metode === 'KASBON' && effectiveDpNominal > 0
                    ? `Simpan Kasbon + DP ${formatRupiah(effectiveDpNominal)} (Sisa ${formatRupiah(sisaKasbonPreview)})`
                    : effectivePotonganUangJalan > 0
                    ? `Simpan Sewa Alat (${metode === 'KASBON' ? 'Tagihan' : 'Masuk'} ${formatRupiah(tagihanBersihKantor)} · Uang Jalan ${formatRupiah(effectivePotonganUangJalan)})`
                    : `Simpan ${isSewaAlatMode ? 'Sewa Alat' : 'Transaksi'} (${formatRupiah(totalOmzet)})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Riwayat Transaksi Terbaru + Opsi Edit Detail */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <History className={`w-4 h-4 ${isSewaAlatMode ? 'text-sky-400' : 'text-emerald-400'}`} />
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                {isSewaAlatMode
                  ? 'Riwayat Transaksi Sewa Alat & Armada Terbaru'
                  : 'Riwayat Transaksi Penjualan Toko Terbaru'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isSewaAlatMode
                  ? 'Klik Edit Detail untuk mengoreksi durasi sewa (jam/rit/trip), tarif, metode bayar, atau nama penyewa.'
                  : 'Klik tombol Edit Detail untuk mengoreksi qty barang, harga jual satuan, metode bayar, atau pembeli.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            {isSewaAlatMode && filteredHistoryList.length > 0 && (
              <span className="text-sky-300 font-bold">
                Total: {formatRupiah(filteredHistoryList.reduce((s, r) => s + (r.totalNominal || 0), 0))}
              </span>
            )}
            <span className="text-zinc-400">
              {filteredHistoryList.length} Transaksi
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-300 border-collapse">
            <thead className="bg-zinc-950/70 border-b border-zinc-800 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              <tr>
                <th className="py-2.5 px-3">No. Nota</th>
                <th className="py-2.5 px-3">Waktu</th>
                <th className="py-2.5 px-3">{isSewaAlatMode ? 'Penyewa / Mitra' : 'Pembeli / Mitra'}</th>
                <th className="py-2.5 px-3">{isSewaAlatMode ? 'Unit Alat & Durasi' : 'Rincian Item'}</th>
                <th className="py-2.5 px-3 text-right">Total Nilai</th>
                <th className="py-2.5 px-3 text-center">Metode</th>
                <th className="py-2.5 px-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {filteredHistoryList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-zinc-500">
                    {isSewaAlatMode
                      ? 'Belum ada transaksi sewa alat tercatat.'
                      : 'Belum ada transaksi penjualan toko tercatat.'}
                  </td>
                </tr>
              ) : (
                filteredHistoryList
                  .slice(0, 30)
                  .map((pj) => (
                    <tr key={pj.noPenjualan} className="hover:bg-zinc-800/40">
                      <td
                        className={`py-2.5 px-3 font-mono font-bold whitespace-nowrap ${
                          isSewaAlatMode ? 'text-sky-400' : 'text-emerald-400'
                        }`}
                      >
                        {pj.noPenjualan}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-zinc-400 whitespace-nowrap">
                        {pj.tanggal} <span className="text-[10px] text-zinc-500">{pj.jam}</span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-zinc-100">{pj.namaMitra}</td>
                      <td className="py-2.5 px-3 text-zinc-300">
                        {(pj.items || [])
                          .map((it) => `${it.namaProduk} (${it.qty} ${it.satuan})`)
                          .join(', ')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-amber-400 whitespace-nowrap">
                        <div>{formatRupiah(pj.totalNominal)}</div>
                        {(pj.potonganUangJalan || 0) > 0 && (
                          <div className="text-[10px] font-medium text-emerald-400">
                            Masuk: {formatRupiah(Math.max(0, (pj.totalNominal || 0) - (pj.potonganUangJalan || 0)))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center text-[11px] font-semibold text-zinc-300 whitespace-nowrap">
                        <div>
                          {pj.metode === 'PEMAKAIAN_PENGELUARAN'
                            ? `KE PENGELUARAN (${pj.kategoriPengeluaran || 'BIAYA'})`
                            : pj.metode === 'SPLIT'
                            ? `CASH+TF (${pj.rekeningTujuan})`
                            : `${pj.metode} (${pj.rekeningTujuan})`}
                        </div>
                        {pj.metode === 'SPLIT' && (
                          <div className="text-[10px] text-indigo-300 font-mono tabular-nums mt-0.5">
                            Cash {formatRupiah(Number(pj.nominalTunai) || 0)} · TF {formatRupiah(Number(pj.nominalTransfer) || 0)}
                          </div>
                        )}
                        {(pj.potonganUangJalan || 0) > 0 && (
                          <div className="text-[10px] text-amber-300 font-mono mt-0.5">
                            Potong Uang Jalan: {formatRupiah(pj.potonganUangJalan || 0)} (Non-Kas)
                          </div>
                        )}
                        {pj.metode === 'KASBON' && (pj.dpNominal || 0) > 0 && (
                          <div className="text-[10px] text-emerald-400 font-mono mt-0.5">
                            DP {formatRupiah(pj.dpNominal || 0)} ({pj.dpMetode === 'TRANSFER' ? pj.dpRekeningTujuan : 'TUNAI'}) · Sisa {formatRupiah(pj.sisaPiutang || 0)}
                          </div>
                        )}
                        {pj.metode === 'KASBON' && (pj.dpNominal || 0) === 0 && (
                          <div
                            className={`text-[10px] font-mono mt-0.5 ${
                              (pj.sisaPiutang || 0) > 0 ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {(pj.sisaPiutang || 0) > 0
                              ? `Sisa Bon: ${formatRupiah(pj.sisaPiutang || 0)}`
                              : 'Lunas'}
                          </div>
                        )}
                        {pj.divisi && (
                          <div className="text-[10px] text-sky-400 font-medium mt-0.5">
                            {isTanpaDivisi(pj.divisi) ? 'Tanpa Divisi' : pj.divisi}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditTxId(pj.noPenjualan)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit Detail</span>
                        </button>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal with Profit Preview + Double-Check Verifikasi */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
          <div className="bg-zinc-900 rounded-xl shadow-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col overflow-hidden border border-zinc-800">
            <div
              className={`p-4 text-white font-bold text-sm flex justify-between items-center shrink-0 ${
                metode === 'PEMAKAIAN_PENGELUARAN'
                  ? 'bg-orange-700'
                  : metode === 'SINKRON'
                  ? 'bg-teal-700'
                  : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0)
                  ? 'bg-blue-700'
                  : 'bg-emerald-700'
              }`}
            >
              <span>
                {metode === 'PEMAKAIAN_PENGELUARAN'
                  ? `Verifikasi Pemakaian Stok ke Pengeluaran (${kategoriPengeluaran})`
                  : metode === 'SINKRON'
                  ? `Verifikasi ${isSewaAlatMode ? 'Sewa Alat' : 'Penjualan'} Metode SINKRON (Lunas Rp 0 Kas)`
                  : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0)
                  ? `Verifikasi & Konfirmasi ${isSewaAlatMode ? 'Pemakaian Alat' : 'Pengeluaran'} Internal PT`
                  : isSewaAlatMode
                  ? 'Verifikasi & Konfirmasi Sewa Alat & Armada'
                  : 'Verifikasi & Konfirmasi Penjualan Kasir'}
              </span>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-zinc-300 overflow-y-auto">
              <div className="p-3 bg-zinc-800/80 rounded-lg border border-zinc-700 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Tanggal Transaksi:</span>
                  <span className="font-mono font-bold text-zinc-100">
                    {normalizeDateToDmy(tanggalInput)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Tipe Pembeli:</span>
                  <span className="font-bold text-amber-400">{tipePembeli}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Penerima / Pemakai:</span>
                  <span className="font-bold text-zinc-100">{finalBuyerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Metode Transaksi:</span>
                  <span
                    className={`font-bold ${
                      metode === 'PEMAKAIAN_PENGELUARAN'
                        ? 'text-orange-400'
                        : metode === 'SINKRON'
                        ? 'text-teal-300'
                        : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0)
                        ? 'text-blue-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {metode === 'PEMAKAIAN_PENGELUARAN'
                      ? `KE PENGELUARAN: ${kategoriPengeluaran}`
                      : metode === 'SINKRON'
                      ? 'SINKRON (LUNAS TANPA UANG MASUK)'
                      : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0)
                      ? 'PEMAKAIAN KEBUTUHAN INTERNAL PT (RP 0)'
                      : metode === 'KASBON' && effectiveDpNominal > 0
                      ? `KASBON + DP (${dpMetode === 'TRANSFER' ? `Transfer ${dpBankObj?.nama || dpRekeningTujuan}` : 'Tunai KAS01'})`
                      : metode === 'SPLIT'
                      ? `CASH + TRANSFER (KAS01 + ${rekeningTujuan})`
                      : metode}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Total Modal HPP:</span>
                  <span className="font-mono tabular-nums text-zinc-300">{formatRupiah(totalModalHpp)}</span>
                </div>
                {metode === 'PEMAKAIAN_PENGELUARAN' ? (
                  <div className="flex justify-between pt-1 border-t border-zinc-700 text-orange-300">
                    <span className="font-semibold">Nominal Masuk Pengeluaran ({kategoriPengeluaran}):</span>
                    <span className="font-mono font-bold">
                      +{formatRupiah(totalOmzet > 0 ? totalOmzet : totalModalHpp)}
                    </span>
                  </div>
                ) : metode === 'SINKRON' ? (
                  <div className="flex justify-between pt-1 border-t border-zinc-700 text-teal-300">
                    <span className="font-semibold">Status Uang Kas/Bank:</span>
                    <span className="font-bold">Rp 0 (Lunas Non-Kas)</span>
                  </div>
                ) : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0) ? (
                  <div className="flex justify-between pt-1 border-t border-zinc-700 text-blue-300">
                    <span className="font-semibold">Alokasi Biaya:</span>
                    <span className="font-bold">Beban Operasional PT Wijaya Agro</span>
                  </div>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Estimasi Laba Kotor:</span>
                    <span className={`font-mono tabular-nums font-bold ${totalLabaKotor >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {totalLabaKotor >= 0 ? '+' : ''}
                      {formatRupiah(totalLabaKotor)} ({Math.round(persentaseMargin)}%)
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 border-t border-zinc-700">
                  <span className="text-zinc-300 font-bold">
                    {isSewaAlatMode ? 'Total Nilai Sewa (Omzet):' : 'Total Nilai Transaksi:'}
                  </span>
                  <span className={`font-bold text-sm font-mono tabular-nums ${totalOmzet === 0 ? (isSewaAlatMode && metode !== 'INTERNAL_PT' ? 'text-sky-400' : 'text-blue-400') : 'text-amber-400'}`}>
                    {metode === 'PEMAKAIAN_PENGELUARAN'
                      ? formatRupiah(totalOmzet > 0 ? totalOmzet : totalModalHpp)
                      : totalOmzet === 0 && metode !== 'SINKRON' && (!isSewaAlatMode || metode === 'INTERNAL_PT')
                      ? 'Rp 0 (Pemakaian Internal PT)'
                      : formatRupiah(totalOmzet)}
                  </span>
                </div>
                {effectivePotonganUangJalan > 0 && (
                  <div className="pt-1.5 border-t border-zinc-700/80 space-y-1">
                    <div className="flex justify-between text-amber-300">
                      <span className="font-semibold">
                        Potong Uang Jalan Langsung ke {penerimaUangJalan.trim() || 'Sopir'} (Non-Kas):
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        -{formatRupiah(effectivePotonganUangJalan)}
                      </span>
                    </div>
                    <div className="flex justify-between text-emerald-300">
                      <span className="font-bold">
                        {metode === 'KASBON' ? 'TAGIHAN BERSIH KE KANTOR:' : 'UANG FISIK MASUK KANTOR:'}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-sm">
                        {formatRupiah(tagihanBersihKantor)}
                      </span>
                    </div>
                  </div>
                )}
                {metode === 'KASBON' && effectiveDpNominal > 0 && (
                  <div className="pt-1.5 border-t border-zinc-700/80 space-y-1">
                    <div className="flex justify-between text-emerald-300">
                      <span className="font-semibold">
                        BAYAR / DP ({dpMetode === 'TRANSFER' ? `Transfer ${dpRekeningTujuan}` : 'Tunai KAS01'}):
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatRupiah(effectiveDpNominal)}
                      </span>
                    </div>
                    <div className="flex justify-between text-amber-300">
                      <span className="font-bold">SISA MASUK KASBON (BON01):</span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatRupiah(sisaKasbonPreview)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Panel Double-Check Verifikasi Uang Riil & Divisi Terkait */}
              <DoubleCheckVerifikasiPanel
                direction="MASUK"
                metode={
                  metode === 'KASBON' && effectiveDpNominal > 0
                    ? dpMetode
                    : !isSewaAlatMode &&
                      totalOmzet === 0 &&
                      metode !== 'KASBON' &&
                      metode !== 'SINKRON' &&
                      metode !== 'PEMAKAIAN_PENGELUARAN'
                    ? 'INTERNAL_PT'
                    : metode
                }
                nominal={
                  metode === 'KASBON' && effectiveDpNominal > 0
                    ? effectiveDpNominal
                    : metode === 'PEMAKAIAN_PENGELUARAN'
                    ? totalOmzet > 0
                      ? totalOmzet
                      : totalModalHpp
                    : effectivePotonganUangJalan > 0
                    ? tagihanBersihKantor
                    : totalOmzet
                }
                splitNominalTunai={metode === 'SPLIT' && tagihanBersihKantor > 0 ? splitTunaiVal : undefined}
                splitNominalTransfer={metode === 'SPLIT' && tagihanBersihKantor > 0 ? splitTransferVal : undefined}
                rekeningList={rekeningList}
                selectedTransferKode={
                  metode === 'KASBON' && effectiveDpNominal > 0 ? dpRekeningTujuan : rekeningTujuan
                }
                onChangeTransferKode={
                  metode === 'KASBON' && effectiveDpNominal > 0
                    ? setDpRekeningTujuan
                    : setRekeningTujuan
                }
                divisi={divisi}
                divisiOptions={divisiOptions}
                onChangeDivisi={setDivisi}
                verified={verifiedDoubleCheck}
                onToggleVerified={setVerifiedDoubleCheck}
                theme="dark"
              />

              <p className="text-[11px] text-zinc-400">
                {isSewaAlatMode
                  ? 'Transaksi sewa alat ini tidak memotong stok gudang (jasa non-stok). Pendapatan / piutang tercatat resmi di pembukuan, rekening koran mitra, dan audit log.'
                  : 'Stok barang akan otomatis berkurang secara realtime di gudang. Transaksi dicatat resmi di pembukuan dan audit log.'}
              </p>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="px-3 py-1.5 text-zinc-400 hover:bg-zinc-800 rounded-md font-medium cursor-pointer"
                >
                  Batal / Cek Lagi
                </button>
                <button
                  type="button"
                  disabled={submitting || !verifiedDoubleCheck}
                  onClick={handleProcessSubmit}
                  className={`px-4 py-1.5 text-white font-bold rounded-md shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                    metode === 'PEMAKAIAN_PENGELUARAN'
                      ? 'bg-orange-600 hover:bg-orange-500'
                      : metode === 'SINKRON'
                      ? 'bg-teal-600 hover:bg-teal-500'
                      : metode === 'INTERNAL_PT' || (!isSewaAlatMode && totalOmzet === 0)
                      ? 'bg-blue-600 hover:bg-blue-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {submitting ? 'Memproses...' : 'Ya, Simpan Transaksi'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Universal Edit Detail Penjualan */}
      <ModalEditTransaksiUniversal
        isOpen={Boolean(editTxId)}
        transactionId={editTxId}
        jenisHint="PENJUALAN"
        onClose={() => setEditTxId(null)}
        onSuccess={() => {
          onRefresh();
        }}
      />
    </div>
  );
};
