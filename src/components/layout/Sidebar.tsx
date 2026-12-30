import React, { useState, useMemo } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Wheat,
  HandCoins,
  Receipt,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  Package,
  PackagePlus,
  TrendingUp,
  Users,
  Building2,
  Briefcase,
  Boxes,
  FileText,
  History,
  Tv,
  Database,
  Cloud,
  Scale,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  Wallet,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Truck,
  LogOut,
  FileSpreadsheet,
  CreditCard,
  ClipboardCheck,
  CalendarClock,
  Archive,
  FolderOpen,
  BookOpen,
} from 'lucide-react';

export type ActiveTab =
  | 'dashboard'
  | 'billboard-monitor'
  | 'rekap-semua-transaksi'
  | 'pusat-kontrol-kasir'
  | 'kasir-uang-masuk'
  | 'kasir-brilink'
  | 'kasir-penjualan'
  | 'kasir-sewa-alat'
  | 'kasir-pembelian-barang'
  | 'kasir-pembelian'
  | 'kasir-cairkan-titipan'
  | 'kasir-bayar-gaji'
  | 'kasir-kasbon-uang'
  | 'kasir-nota-silang'
  | 'kasir-bayar-bon'
  | 'tagihan-piutang-mitra'
  | 'kasir-pengeluaran'
  | 'kasir-sewa-truck-mitra'
  | 'kasir-transfer'
  | 'master-produk'
  | 'master-mitra'
  | 'master-rekening'
  | 'master-inventaris'
  | 'master-profil'
  | 'master-karyawan'
  | 'menu-divisi'
  | 'stok-barang'
  | 'audit-stok'
  | 'stok-hasil-bumi'
  | 'invoice-surat-jalan'
  | 'laba-rugi-produk'
  | 'rekening-koran-mitra'
  | 'laporan-transaksi'
  | 'audit-log'
  | 'tutup-buku-bulanan'
  | 'google-sheets-sync'
  | 'backup-mingguan'
  | 'arsip-dokumen'
  | 'manual-book';

export type CashFlowDirection = 'MASUK' | 'KELUAR' | 'MUTASI' | null;

export const ACTIVE_TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'Dashboard Operasional',
  'billboard-monitor': 'Layar Monitor TV',
  'rekap-semua-transaksi': 'Rekap Arus Kas Kasir Harian',
  'pusat-kontrol-kasir': 'Kliring & Cash Opname',
  'kasir-uang-masuk': 'Uang Masuk & Pencairan Jual HB',
  'kasir-brilink': 'Agen BRILink (Adm Tarik Tunai & Tukar Cash)',
  'kasir-penjualan': 'Kasir Penjualan Toko',
  'kasir-sewa-alat': 'Sewa Alat & Armada',
  'kasir-pembelian-barang': 'Pembelian Stok Pemasok',
  'kasir-pembelian': 'Pembelian Hasil Bumi (Gudang Wijaya Agro)',
  'kasir-cairkan-titipan': 'Pembayaran PT ke Mitra (Titipan)',
  'kasir-bayar-gaji': 'Bayar Gaji Karyawan',
  'kasir-kasbon-uang': 'Kasbon Uang & Nota Lalu',
  'kasir-nota-silang': 'Pembukuan Nota Silang (DP Parabot)',
  'kasir-bayar-bon': 'Pelunasan Bon Mitra',
  'tagihan-piutang-mitra': 'Tagihan Piutang Mitra (Mingguan & Musiman)',
  'kasir-pengeluaran': 'Inventaris & Pengeluaran',
  'kasir-sewa-truck-mitra': 'Sewa Truck / Jasa Mitra',
  'kasir-transfer': 'Transfer Antar Rekening',
  'master-produk': 'Master Produk & Harga',
  'master-mitra': 'Master Mitra & Pelanggan',
  'master-rekening': 'Master Rekening & Kas',
  'master-inventaris': 'Inventaris & Pengeluaran',
  'master-profil': 'Profil Perusahaan',
  'master-karyawan': 'Rekap Karyawan & Upah',
  'menu-divisi': 'Divisi & Kas Operasional',
  'stok-barang': 'Stok Barang Toko',
  'audit-stok': 'Audit Stok & Cek Riil',
  'stok-hasil-bumi': 'Stok & Rekap Hasil Bumi',
  'invoice-surat-jalan': 'Invoice Surat Jalan Penjualan',
  'laba-rugi-produk': 'Laba & Rugi Per Divisi',
  'rekening-koran-mitra': 'Rekening Koran Mitra',
  'laporan-transaksi': 'Rekap Arus Kas Kasir Harian',
  'audit-log': 'Audit Log Transaksi',
  'tutup-buku-bulanan': 'Tutup Buku & Arsip Bulanan',
  'google-sheets-sync': 'Studio Database Master',
  'backup-mingguan': 'Backup Mingguan (DB Cadangan)',
  'arsip-dokumen': 'Arsip Berkas Perusahaan',
  'manual-book': 'Manual Book Sistem (Panduan)',
};

export const ACTIVE_TAB_CASH_FLOW: Record<ActiveTab, CashFlowDirection> = {
  dashboard: null,
  'billboard-monitor': null,
  'rekap-semua-transaksi': null,
  'pusat-kontrol-kasir': null,
  'kasir-uang-masuk': 'MASUK',
  'kasir-brilink': null,
  'kasir-penjualan': 'MASUK',
  'kasir-sewa-alat': 'MASUK',
  'kasir-bayar-bon': 'MASUK',
  'tagihan-piutang-mitra': null,
  'kasir-pembelian-barang': 'KELUAR',
  'kasir-pembelian': 'KELUAR',
  'kasir-cairkan-titipan': 'KELUAR',
  'kasir-bayar-gaji': 'KELUAR',
  'kasir-kasbon-uang': 'KELUAR',
  'kasir-nota-silang': null,
  'kasir-pengeluaran': 'KELUAR',
  'kasir-sewa-truck-mitra': 'KELUAR',
  'kasir-transfer': 'MUTASI',
  'master-produk': null,
  'master-mitra': null,
  'master-rekening': null,
  'master-inventaris': null,
  'master-profil': null,
  'master-karyawan': null,
  'menu-divisi': null,
  'stok-barang': null,
  'audit-stok': null,
  'stok-hasil-bumi': null,
  'invoice-surat-jalan': null,
  'laba-rugi-produk': null,
  'rekening-koran-mitra': null,
  'laporan-transaksi': null,
  'audit-log': null,
  'tutup-buku-bulanan': null,
  'google-sheets-sync': null,
  'backup-mingguan': null,
  'arsip-dokumen': null,
  'manual-book': null,
};

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onOpenProfilModal?: () => void;
  onOpenPinjamUangModal?: () => void;
  onOpenSupabaseSync?: () => void;
  supabaseConfigured?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenFullLinkModal?: () => void;
  onOpenBackupSpreadsheet?: () => void;
  onLogout?: () => void;
}

interface NavItemConfig {
  id: string;
  label: string;
  sublabel?: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  flow?: CashFlowDirection;
  bothFlows?: boolean;
  tab?: ActiveTab;
  matchTabs?: ActiveTab[];
  action?: () => void;
}

interface NavGroupConfig {
  id: string;
  title: string;
  groupTone?: 'masuk' | 'keluar' | 'mutasi' | 'neutral';
  items: NavItemConfig[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  onOpenProfilModal,
  onOpenPinjamUangModal,
  onOpenSupabaseSync,
  supabaseConfigured,
  mobileOpen = false,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
  onOpenFullLinkModal,
  onOpenBackupSpreadsheet,
  onLogout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [flowFilter, setFlowFilter] = useState<'ALL' | 'MASUK' | 'KELUAR'>('ALL');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    onCloseMobile?.();
  };

  const navGroups: NavGroupConfig[] = useMemo(
    () => [
      {
        id: 'utama',
        title: 'Utama & Kontrol',
        groupTone: 'neutral',
        items: [
          {
            id: 'dashboard',
            label: 'Dashboard Utama',
            sublabel: 'Ringkasan kas, bon & stok',
            keywords: 'dashboard beranda ringkasan kasir utama',
            icon: LayoutDashboard,
            tab: 'dashboard',
          },
          {
            id: 'rekap-harian',
            label: 'Rekap Arus Kas Kasir',
            sublabel: 'Uang keluar masuk kasir (KAS01)',
            keywords: 'rekap harian semua transaksi arus kas kasir kas01 jurnal laporan edit',
            icon: Receipt,
            tab: 'rekap-semua-transaksi',
            matchTabs: ['rekap-semua-transaksi', 'laporan-transaksi'],
          },
          {
            id: 'kontrol-kasir',
            label: 'Kliring & Opname Kas',
            sublabel: 'Potong bon, merger & laci',
            keywords: 'kliring silang cash opname laci duplikat kembar',
            icon: Scale,
            tab: 'pusat-kontrol-kasir',
          },
          {
            id: 'billboard',
            label: 'Layar Monitor TV',
            sublabel: 'Tampilan ruang pantau',
            keywords: 'billboard tv monitor layar penuh',
            icon: Tv,
            tab: 'billboard-monitor',
          },
          {
            id: 'manual-book',
            label: 'Manual Book Sistem',
            sublabel: 'Panduan lengkap & unduh PDF',
            keywords: 'manual book panduan buku petunjuk sop tutorial cara pakai bantuan help pdf checklist',
            icon: BookOpen,
            tab: 'manual-book',
          },
        ],
      },
      {
        id: 'kasir-masuk',
        title: 'Jalan Uang Masuk (+)',
        groupTone: 'masuk',
        items: [
          {
            id: 'kasir-uang-masuk',
            label: 'Uang Masuk',
            sublabel: 'Pencairan jual HB & kas masuk',
            keywords: 'uang masuk pencairan penjualan hasil bumi muat belum putus harga kas in pendapatan',
            icon: ArrowDownLeft,
            flow: 'MASUK',
            tab: 'kasir-uang-masuk',
          },
          {
            id: 'kasir-brilink',
            label: 'BRILink',
            sublabel: 'Adm tarik tunai (+) & tukar cash (−)',
            keywords: 'brilink agen edc adm admin tarik tunai tukar cash rupiah uang masuk keluar',
            icon: CreditCard,
            flow: 'MASUK',
            bothFlows: true,
            tab: 'kasir-brilink',
          },
          {
            id: 'kasir-penjualan',
            label: 'Penjualan Toko',
            sublabel: 'Uang masuk jual barang',
            keywords: 'kasir penjualan toko barang eceran nego struk uang masuk kas in',
            icon: ShoppingCart,
            flow: 'MASUK',
            tab: 'kasir-penjualan',
          },
          {
            id: 'kasir-sewa-alat',
            label: 'Sewa Alat',
            sublabel: 'Sewa Exca, Dump, Truck & Toing',
            keywords: 'sewa alat berat armada exca excavator dump truck truk toing towing jasa non stok wijaya transport uang masuk kas in',
            icon: Truck,
            flow: 'MASUK',
            tab: 'kasir-sewa-alat',
          },
          {
            id: 'kasir-bayar-bon',
            label: 'Pelunasan Bon Mitra',
            sublabel: 'Setor sisa bon bersih mitra',
            keywords: 'bayar bon cicilan pelunasan hutang piutang mitra uang masuk kas in',
            icon: Receipt,
            flow: 'MASUK',
            tab: 'kasir-bayar-bon',
          },
          {
            id: 'tagihan-piutang-mitra',
            label: 'Tagihan Piutang Mitra',
            sublabel: 'Jadwal rutin Senin · Pantau lunas',
            keywords: 'tagihan piutang mitra senin jadwal bon lunas daftar penagihan cicilan',
            icon: CalendarClock,
            flow: 'MASUK',
            tab: 'tagihan-piutang-mitra',
          },
          {
            id: 'pinjam-uang-pt',
            label: 'Terima Pinjaman Mitra',
            sublabel: 'Dana masuk kas PT (+Titip)',
            keywords: 'pinjam uang pt mitra tambah saldo titip modal uang masuk kas in',
            icon: Wallet,
            flow: 'MASUK',
            action: () => {
              if (onOpenPinjamUangModal) {
                onOpenPinjamUangModal();
              } else {
                setActiveTab('master-mitra');
              }
              onCloseMobile?.();
            },
          },
        ],
      },
      {
        id: 'kasir-keluar',
        title: 'Jalan Uang Keluar (−)',
        groupTone: 'keluar',
        items: [
          {
            id: 'kasir-pembelian',
            label: 'Pembelian Hasil Bumi',
            sublabel: 'Keranjang panen → Gudang Wijaya Agro',
            keywords: 'beli pembelian hasil bumi keranjang panen jagung kopi lada timbangan gudang wijaya agro modal uang keluar kas out',
            icon: Wheat,
            flow: 'KELUAR',
            tab: 'kasir-pembelian',
          },
          {
            id: 'kasir-cairkan-titipan',
            label: 'Pembayaran PT ke Mitra',
            sublabel: 'Bayar bersih titipan panen',
            keywords: 'pembayaran pt ke mitra bayar cairkan titipan hasil bumi saldo titip petani potong bon uang keluar kas out',
            icon: HandCoins,
            flow: 'KELUAR',
            tab: 'kasir-cairkan-titipan',
          },
          {
            id: 'kasir-bayar-gaji',
            label: 'Bayar Gaji Karyawan',
            sublabel: 'Gaji bulanan, upah & potong bon',
            keywords: 'bayar gaji karyawan bulanan harian slip upah potong kasbon sdm uang keluar kas out',
            icon: Briefcase,
            flow: 'KELUAR',
            tab: 'kasir-bayar-gaji',
          },
          {
            id: 'kasir-kasbon-uang',
            label: 'Kasbon & Nota Lalu',
            sublabel: 'Pinjaman tunai ke mitra',
            keywords: 'kasbon uang pinjaman bon piutang nota lalu uang keluar kas out',
            icon: HandCoins,
            flow: 'KELUAR',
            tab: 'kasir-kasbon-uang',
          },
          {
            id: 'kasir-pembelian-barang',
            label: 'Pembelian Stok Pemasok',
            sublabel: 'Modal stok dagang (potensi untung)',
            keywords: 'kulakan distributor pemasok beli stok barang beras modal hpp uang keluar kas out',
            icon: PackagePlus,
            flow: 'KELUAR',
            tab: 'kasir-pembelian-barang',
          },
          {
            id: 'kasir-pengeluaran',
            label: 'Pengeluaran & Biaya',
            sublabel: 'Item pengeluaran, Solar & koreksi +/−',
            keywords: 'pengeluaran biaya operasional solar bensin makan listrik divisi beban uang keluar kas out item baru',
            icon: FileText,
            flow: 'KELUAR',
            tab: 'kasir-pengeluaran',
          },
          {
            id: 'kasir-sewa-truck-mitra',
            label: 'Sewa Truck / Jasa Mitra',
            sublabel: 'Sewa armada mitra (Kasbon PT/Tunai/TF)',
            keywords: 'sewa truck truk dump armada jasa mitra ongkos angkut kasbon hutang pt tunai transfer uang keluar kas out',
            icon: Truck,
            flow: 'KELUAR',
            tab: 'kasir-sewa-truck-mitra',
          },
        ],
      },
      {
        id: 'kasir-mutasi',
        title: 'Mutasi Kas & Nota Silang (⇄)',
        groupTone: 'mutasi',
        items: [
          {
            id: 'kasir-nota-silang',
            label: 'Nota Silang (DP Parabot)',
            sublabel: 'Mitra ambil barang di anak PT',
            keywords: 'nota silang dp parabot devi perabot anak perusahaan piutang mitra perantara keranjang silang nota',
            icon: ArrowLeftRight,
            flow: 'MUTASI',
            bothFlows: true,
            tab: 'kasir-nota-silang',
          },
          {
            id: 'kasir-transfer',
            label: 'Transfer Antar Rekening',
            sublabel: 'Pindah buku kas & bank PT',
            keywords: 'transfer mutasi pindah buku rekening bank kas internal',
            icon: ArrowLeftRight,
            flow: 'MUTASI',
            tab: 'kasir-transfer',
          },
        ],
      },
      {
        id: 'stok',
        title: 'Gudang & Persediaan',
        groupTone: 'neutral',
        items: [
          {
            id: 'stok-barang',
            label: 'Stok Barang Toko',
            sublabel: 'Kartu stok & penyesuaian',
            keywords: 'stok barang toko gudang pupuk obat pakan',
            icon: Boxes,
            tab: 'stok-barang',
          },
          {
            id: 'audit-stok',
            label: 'Audit Stok & Riil',
            sublabel: 'Lacak kulakan → penjualan',
            keywords: 'audit stok barang riil opname kulakan penjualan selisih rekonsiliasi kartu stok',
            icon: ClipboardCheck,
            tab: 'audit-stok',
          },
          {
            id: 'stok-hasil-bumi',
            label: 'Stok & Jual Hasil Bumi',
            sublabel: 'Rekap bulanan & jual gudang',
            keywords: 'stok hasil bumi gudang bulanan terjual ready tonase uang masuk',
            icon: Wheat,
            tab: 'stok-hasil-bumi',
          },
          {
            id: 'invoice-surat-jalan',
            label: 'Invoice Surat Jalan',
            sublabel: 'Jual mitra & arus BNI DIRECT',
            keywords: 'invoice surat jalan sj titip jual barang mitra roni anggara basis buyer pt komisi kasbon pending order bni direct',
            icon: FileSpreadsheet,
            tab: 'invoice-surat-jalan',
          },
        ],
      },
      {
        id: 'sdm',
        title: 'SDM & Divisi Bisnis',
        groupTone: 'neutral',
        items: [
          {
            id: 'master-karyawan',
            label: 'Karyawan & Upah',
            sublabel: 'Absensi, bayar gaji & bon',
            keywords: 'karyawan sdm gaji upah bulanan harian bon pekerja mitra',
            icon: Briefcase,
            tab: 'master-karyawan',
          },
          {
            id: 'menu-divisi',
            label: 'Divisi & Kas Unit',
            sublabel: 'Alokasi 6 unit operasional',
            keywords: 'divisi unit bisnis operasional dropping anggaran',
            icon: Building2,
            tab: 'menu-divisi',
          },
        ],
      },
      {
        id: 'master',
        title: 'Master Data',
        groupTone: 'neutral',
        items: [
          {
            id: 'master-produk',
            label: 'Master Produk & Harga',
            keywords: 'master produk katalog harga jual beli kategori',
            icon: Package,
            tab: 'master-produk',
          },
          {
            id: 'master-mitra',
            label: 'Master Mitra & Pelanggan',
            keywords: 'master mitra petani pelanggan pemasok supplier',
            icon: Users,
            tab: 'master-mitra',
          },
          {
            id: 'master-rekening',
            label: 'Master Rekening & Kas',
            keywords: 'master rekening bank kas brankas saldo awal',
            icon: Building2,
            tab: 'master-rekening',
          },
          {
            id: 'master-inventaris',
            label: 'Inventaris & Pengeluaran',
            sublabel: 'Hijau: Inventaris · Oranye: Pengeluaran',
            keywords: 'inventaris pengeluaran solar armada mobil truck l300 plat polisi driver pajak stnk tahun biaya item baru',
            icon: Truck,
            tab: 'master-inventaris',
          },
          {
            id: 'master-profil',
            label: 'Profil Perusahaan',
            keywords: 'profil perusahaan pt wijaya agro alamat struk kop',
            icon: Building2,
            tab: 'master-profil',
            action: () => {
              if (onOpenProfilModal) onOpenProfilModal();
              else setActiveTab('master-profil');
              onCloseMobile?.();
            },
          },
          {
            id: 'arsip-dokumen',
            label: 'Arsip Berkas Perusahaan',
            sublabel: 'Unggah & download dokumen PT',
            keywords: 'arsip berkas dokumen file upload unggah download unduh pdf excel word surat kontrak legalitas izin stnk npwp akta',
            icon: FolderOpen,
            tab: 'arsip-dokumen',
          },
        ],
      },
      {
        id: 'laporan',
        title: 'Laporan & Cloud',
        groupTone: 'neutral',
        items: [
          {
            id: 'laba-rugi-produk',
            label: 'Laba & Rugi Divisi',
            sublabel: 'Untung rugi, modal & biaya divisi',
            keywords: 'laba rugi margin profit keuntungan per divisi modal pembelian pengeluaran',
            icon: TrendingUp,
            tab: 'laba-rugi-produk',
          },
          {
            id: 'rekening-koran-mitra',
            label: 'Rekening Koran Mitra',
            keywords: 'rekening koran mutasi riwayat mitra buku bon titip',
            icon: FileText,
            tab: 'rekening-koran-mitra',
          },
          {
            id: 'tutup-buku-bulanan',
            label: 'Tutup Buku & Arsip Bulanan',
            sublabel: 'Arsip cetak lengkap & modal bulan baru',
            keywords: 'tutup buku bulanan arsip november desember cetak pdf lengkap modal pembuka stok opname akhir bulan',
            icon: Archive,
            tab: 'tutup-buku-bulanan',
          },
          {
            id: 'audit-log',
            label: 'Audit Log Transaksi',
            keywords: 'audit log riwayat perubahan sistem keamanan',
            icon: History,
            tab: 'audit-log',
          },
          {
            id: 'google-sheets-sync',
            label: 'Studio Database Master',
            sublabel: 'Tabel master & integritas DB',
            keywords: 'database tabel ekspor impor backup excel json',
            icon: Database,
            tab: 'google-sheets-sync',
          },
          {
            id: 'backup-mingguan',
            label: 'Backup Mingguan',
            sublabel: 'Arsip mingguan DB cadangan & restore',
            keywords: 'backup mingguan database cadangan ganda snapshot otomatis restore arsip minggu',
            icon: CalendarClock,
            tab: 'backup-mingguan',
          },
          ...(onOpenBackupSpreadsheet
            ? [
                {
                  id: 'backup-full-spreadsheet',
                  label: 'Backup Full & Spreadsheet',
                  sublabel: 'Google Sheets, Excel & JSON',
                  keywords:
                    'backup full keseluruhan data larikan ke spreadsheet google sheets excel xlsx hang maintenance darurat restore',
                  icon: FileSpreadsheet,
                  action: () => {
                    onOpenBackupSpreadsheet();
                    onCloseMobile?.();
                  },
                },
              ]
            : []),
          ...(onOpenSupabaseSync
            ? [
                {
                  id: 'supabase-sync',
                  label: supabaseConfigured ? 'Cloud Supabase (Aktif)' : 'Hubungkan Cloud Supabase',
                  keywords: 'supabase cloud sinkronisasi backup online database',
                  icon: Cloud,
                  action: () => {
                    onOpenSupabaseSync();
                    onCloseMobile?.();
                  },
                },
              ]
            : []),
        ],
      },
    ],
    [
      onOpenPinjamUangModal,
      onOpenProfilModal,
      onOpenSupabaseSync,
      onOpenBackupSpreadsheet,
      supabaseConfigured,
      setActiveTab,
      onCloseMobile,
    ]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    return navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (flowFilter !== 'ALL' && !item.bothFlows && item.flow !== flowFilter) {
            return false;
          }
          if (!normalizedSearch) return true;
          return (
            item.label.toLowerCase().includes(normalizedSearch) ||
            (item.sublabel && item.sublabel.toLowerCase().includes(normalizedSearch)) ||
            item.keywords.toLowerCase().includes(normalizedSearch)
          );
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [navGroups, normalizedSearch, flowFilter]);

  const isItemActive = (item: NavItemConfig) => {
    if (item.matchTabs) return item.matchTabs.includes(activeTab);
    if (item.tab) return activeTab === item.tab;
    return false;
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isNarrow = !isMobileDrawer && collapsed;

    return (
      <div className="flex flex-col h-full bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 select-none">
        {/* Top Search & Cash-Flow Quick Filter */}
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 shrink-0">
          {isMobileDrawer ? (
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tracking-tight">Navigasi Menu ERP</span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Tutup menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : null}

          {!isNarrow ? (
            <>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari menu kasir / laporan..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/80 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title="Bersihkan pencarian"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {!isMobileDrawer && onToggleCollapse && (
                  <button
                    type="button"
                    onClick={onToggleCollapse}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                    title="Kecilkan sidebar untuk memperluas area kerja"
                  >
                    <PanelLeftClose className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Interactive Cash-Flow Segmented Filter */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFlowFilter('ALL')}
                  className={`py-1 px-1.5 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                    flowFilter === 'ALL'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setFlowFilter(flowFilter === 'MASUK' ? 'ALL' : 'MASUK')}
                  className={`flex items-center justify-center space-x-1 py-1 px-1.5 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                    flowFilter === 'MASUK'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                  }`}
                  title="Tampilkan khusus menu Jalan Uang Masuk"
                >
                  <ArrowDownLeft className="w-3 h-3 shrink-0" />
                  <span>Masuk</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlowFilter(flowFilter === 'KELUAR' ? 'ALL' : 'KELUAR')}
                  className={`flex items-center justify-center space-x-1 py-1 px-1.5 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                    flowFilter === 'KELUAR'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60'
                  }`}
                  title="Tampilkan khusus menu Jalan Uang Keluar"
                >
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                  <span>Keluar</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={onToggleCollapse}
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Perluas menu sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4 overscroll-contain">
          {filteredGroups.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-slate-400">
              Menu tidak ditemukan.
            </div>
          ) : (
            filteredGroups.map((group) => {
              const isGroupCollapsed =
                !normalizedSearch && flowFilter === 'ALL' && Boolean(collapsedGroups[group.id]);

              const headerColorClass =
                group.groupTone === 'masuk'
                  ? 'text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-300'
                  : group.groupTone === 'keluar'
                  ? 'text-rose-700 dark:text-rose-300 hover:text-rose-800 dark:hover:text-rose-300'
                  : group.groupTone === 'mutasi'
                  ? 'text-sky-700 dark:text-sky-300 hover:text-sky-800 dark:hover:text-sky-300'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200';

              return (
                <div key={group.id} className="space-y-1">
                  {!isNarrow && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase transition-colors cursor-pointer ${headerColorClass}`}
                    >
                      <span className="flex items-center space-x-1.5">
                        {group.groupTone === 'masuk' && <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                        {group.groupTone === 'keluar' && <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />}
                        {group.groupTone === 'mutasi' && <ArrowLeftRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
                        <span>{group.title}</span>
                      </span>
                      {isGroupCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                      )}
                    </button>
                  )}

                  {(!isGroupCollapsed || isNarrow) && (
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = isItemActive(item);

                        // Distinct visual treatment per cash-flow direction
                        const activeItemStyle =
                          item.flow === 'MASUK'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-200 font-semibold ring-1 ring-emerald-300/90 dark:ring-emerald-700/70 shadow-2xs'
                            : item.flow === 'KELUAR'
                            ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-950 dark:text-rose-200 font-semibold ring-1 ring-rose-300/90 dark:ring-rose-700/70 shadow-2xs'
                            : item.flow === 'MUTASI'
                            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-950 dark:text-sky-200 font-semibold ring-1 ring-sky-300/90 dark:ring-sky-700/70 shadow-2xs'
                            : 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-200 font-semibold ring-1 ring-emerald-200/80 dark:ring-emerald-700/70 shadow-2xs';

                        const idleItemStyle =
                          item.flow === 'MASUK'
                            ? 'text-slate-700 dark:text-slate-200 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/60 hover:text-emerald-950 dark:hover:text-emerald-300 font-medium'
                            : item.flow === 'KELUAR'
                            ? 'text-slate-700 dark:text-slate-200 hover:bg-rose-50/50 dark:hover:bg-rose-950/60 hover:text-rose-950 dark:hover:text-rose-300 font-medium'
                            : item.flow === 'MUTASI'
                            ? 'text-slate-700 dark:text-slate-200 hover:bg-sky-50/50 dark:hover:bg-sky-950/60 hover:text-sky-950 dark:hover:text-sky-300 font-medium'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 font-medium';

                        const iconBoxStyle = active
                          ? item.flow === 'KELUAR'
                            ? 'bg-rose-600 text-white shadow-2xs'
                            : item.flow === 'MUTASI'
                            ? 'bg-sky-600 text-white shadow-2xs'
                            : 'bg-emerald-600 text-white shadow-2xs'
                          : item.flow === 'MASUK'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/80 dark:ring-emerald-800/70 group-hover:bg-emerald-600 group-hover:text-white'
                          : item.flow === 'KELUAR'
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 ring-1 ring-rose-200/80 dark:ring-rose-800/70 group-hover:bg-rose-600 group-hover:text-white'
                          : item.flow === 'MUTASI'
                          ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 ring-1 ring-sky-200/80 dark:ring-sky-800/70 group-hover:bg-sky-600 group-hover:text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-white dark:group-hover:bg-slate-700 group-hover:text-emerald-700 dark:group-hover:text-emerald-300';

                        const flowPrefixTooltip =
                          item.flow === 'MASUK'
                            ? '[+ UANG MASUK] '
                            : item.flow === 'KELUAR'
                            ? '[− UANG KELUAR] '
                            : item.flow === 'MUTASI'
                            ? '[⇄ MUTASI KAS] '
                            : '';

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (item.action) {
                                item.action();
                              } else if (item.tab) {
                                handleSelectTab(item.tab);
                              }
                            }}
                            title={
                              isNarrow
                                ? `${flowPrefixTooltip}${item.label}${item.sublabel ? ` — ${item.sublabel}` : ''}`
                                : undefined
                            }
                            className={`w-full flex items-center ${
                              isNarrow ? 'justify-center px-2 py-2.5' : 'space-x-2.5 px-2.5 py-2'
                            } rounded-xl text-left transition-all cursor-pointer group ${
                              active ? activeItemStyle : idleItemStyle
                            }`}
                          >
                            <div
                              className={`relative w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${iconBoxStyle}`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            {!isNarrow && (
                              <div className="min-w-0 flex-1 flex items-center justify-between gap-1.5">
                                <div className="min-w-0">
                                  <div className="text-xs leading-snug truncate">{item.label}</div>
                                  {item.sublabel && (
                                    <div
                                      className={`text-[10px] leading-tight truncate mt-0.5 ${
                                        active
                                          ? item.flow === 'KELUAR'
                                            ? 'text-rose-800/80 dark:text-rose-300 font-normal'
                                            : item.flow === 'MUTASI'
                                            ? 'text-sky-800/80 dark:text-sky-300 font-normal'
                                            : 'text-emerald-800/80 dark:text-emerald-300 font-normal'
                                          : 'text-slate-400 font-normal'
                                      }`}
                                    >
                                      {item.sublabel}
                                    </div>
                                  )}
                                </div>

                                {/* Unmistakable Cash-Flow Directional Signifier */}
                                {item.flow === 'MASUK' && (
                                  <span className="shrink-0 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 tracking-tight">
                                    +MASUK
                                  </span>
                                )}
                                {item.flow === 'KELUAR' && (
                                  <span className="shrink-0 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300 tracking-tight">
                                    −KELUAR
                                  </span>
                                )}
                                {item.flow === 'MUTASI' && (
                                  <span className="shrink-0 font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300 tracking-tight">
                                    ⇄MUTASI
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {/* Bottom Quick Full-Screen Link & Logout Footer */}
        {(onOpenFullLinkModal || onLogout) && (
          <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 shrink-0 space-y-1.5">
            {!isNarrow && onOpenFullLinkModal && (
              <button
                type="button"
                onClick={() => {
                  onOpenFullLinkModal();
                  onCloseMobile?.();
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/60 border border-slate-200/90 dark:border-slate-700/80 hover:border-emerald-300 dark:hover:border-emerald-700/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-900 dark:hover:text-emerald-300 transition-all shadow-2xs cursor-pointer"
              >
                <span className="flex items-center space-x-2 truncate">
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">Link Akses Full Tampilan</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            )}

            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  onLogout();
                }}
                title="Keluar Aplikasi & Kembali ke Layar Sandi"
                className={`w-full flex items-center ${
                  isNarrow ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
                } rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 border border-rose-200 dark:border-rose-800/70 hover:border-rose-600 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:text-white transition-colors cursor-pointer`}
              >
                <span className={`flex items-center ${isNarrow ? '' : 'space-x-2 truncate'}`}>
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  {!isNarrow && <span className="truncate">Keluar Aplikasi</span>}
                </span>
                {!isNarrow && <span className="text-[10px] opacity-80 whitespace-nowrap">Tutup Sesi</span>}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col h-full shrink-0 border-r border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 transition-all duration-200 overflow-hidden ${
          collapsed ? 'w-16' : 'w-68'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-slate-900 shadow-xl border-r border-slate-200 dark:border-slate-700/80 z-10 overflow-hidden">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
