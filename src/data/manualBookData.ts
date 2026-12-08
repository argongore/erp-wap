import type { ActiveTab } from '../components/layout/Sidebar.tsx';

export interface ManualSection {
  id: string;
  judul: string;
  targetTab?: ActiveTab;
  targetTabLabel?: string;
  ringkasan: string;
  langkah: string[];
  catatanPenting?: string[];
  contohKasus?: string;
}

export interface ManualChapter {
  id: string;
  nomor: string;
  judul: string;
  subjudul: string;
  kategori: 'DASAR' | 'KASIR' | 'GUDANG' | 'SDM' | 'LAPORAN' | 'SOP';
  ringkasanBab: string;
  sections: ManualSection[];
}

export interface ManualChecklistGroup {
  periode: 'HARIAN' | 'MINGGUAN' | 'BULANAN';
  judul: string;
  subjudul: string;
  items: {
    tugas: string;
    menu: string;
    targetTab?: ActiveTab;
    tujuan: string;
  }[];
}

export const MANUAL_BOOK_META = {
  judul: 'MANUAL BOOK OPERASIONAL SISTEM ERP',
  subjudul: 'Panduan Lengkap Kasir, Administrasi, Gudang, SDM & Keuangan',
  versi: 'Edisi Operasional Terbaru',
  perusahaanDefault: 'PT. WIJAYA AGRO PERKASA',
};

export const MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: 'bab-1-pengenalan-keamanan',
    nomor: 'BAB 1',
    judul: 'Pengenalan Sistem, Akses & Pengamanan Data',
    subjudul: 'Cara login, peran pengguna, Password Input Bersama, proteksi anti-double, dan Cloud',
    kategori: 'DASAR',
    ringkasanBab:
      'Sistem ERP ini menyatukan seluruh pencatatan kasir harian, rekening bank, piutang/titipan mitra, nota silang anak perusahaan (DP Parabot), gudang hasil bumi & toko, penggajian karyawan (termasuk termin), arsip berkas, hingga tutup buku bulanan secara real-time.',
    sections: [
      {
        id: 'login-dan-peran',
        judul: '1.1 Akses Login (Kasir/Admin vs Pimpinan/BOS)',
        targetTab: 'dashboard',
        targetTabLabel: 'Dashboard Utama',
        ringkasan:
          'Sistem memiliki dua jalur tampilan utama yang dipisahkan dengan PIN akses agar informasi strategis pimpinan tetap rapi sementara kasir fokus pada input operasional.',
        langkah: [
          'Saat membuka aplikasi, masukkan PIN akses sesuai peran: PIN Kasir/Admin untuk operasional harian, atau PIN Pimpinan (BOS) untuk Portal Eksekutif pemantauan langsung.',
          'Gunakan kolom pencarian di bagian atas Sidebar kiri untuk melompat cepat ke menu mana saja (ketik misalnya "bon", "gaji", "nota silang", "arsip").',
          'Gunakan tombol filter cepat [Semua | +Masuk | −Keluar] di Sidebar untuk menyaring menu berdasarkan arah uang kas.',
          'Jika selesai bertugas di komputer bersama, klik tombol "Keluar Aplikasi" di pojok kiri bawah untuk mengunci sesi kembali ke layar PIN.',
        ],
        catatanPenting: [
          'Tanda warna di Sidebar membantu mencegah salah menu: Hijau (+MASUK) untuk uang masuk ke kas/bank, Merah (−KELUAR) untuk uang keluar, dan Biru (⇄MUTASI) untuk perpindahan internal / nota silang.',
        ],
      },
      {
        id: 'password-input-bersama',
        judul: '1.2 Password Input Bersama & Perlindungan Transaksi',
        ringkasan:
          'Setiap aksi yang mengubah data (menyimpan transaksi baru, mengedit item nota, menghapus/membatalkan transaksi, atau mengunggah dokumen) dilindungi oleh Password Input Bersama.',
        langkah: [
          'Saat pertama kali menyimpan atau mengedit data, jendela konfirmasi Password Input akan muncul di atas layar.',
          'Masukkan Password Input Bersama yang telah ditetapkan manajemen, lalu klik Konfirmasi.',
          'Setelah terbuka, sesi otorisasi input aktif sehingga Anda tidak perlu mengetik password berulang kali untuk transaksi berikutnya dalam sesi kerja yang sama.',
          'Password ini juga melindungi Arsip Berkas Perusahaan agar dokumen penting tidak terhapus atau diubah tanpa izin.',
        ],
        catatanPenting: [
          'Selalu pastikan jendela password muncul dan terisi sebelum menutup halaman. Jangan klik tombol Simpan berkali-kali saat proses penyimpanan berjalan.',
        ],
      },
      {
        id: 'anti-double-anti-hilang',
        judul: '1.3 Pengamanan Anti-Double, Anti-Hilang & Audit Log',
        targetTab: 'audit-log',
        targetTabLabel: 'Audit Log Transaksi',
        ringkasan:
          'Sistem dilengkapi tiga lapis pengamanan agar transaksi tidak pernah ganda (double) dan tidak hilang meski perangkat berganti atau internet sempat putus.',
        langkah: [
          'Deteksi Duplikat Otomatis: Jika Anda tidak sengaja menginput transaksi dengan mitra, nominal, dan tanggal yang sama persis, sistem akan memunculkan peringatan konfirmasi sebelum menyimpan.',
          'Sinkronisasi Cloud Supabase + Proteksi Anti-Wipe: Data tersimpan di server sekaligus disinkronkan ke Cloud Supabase. Data yang dihapus dicatat dengan penanda hapus (tombstone) dan salinan arsip sehingga tidak muncul kembali secara misterius maupun terhapus massal saat sinkronisasi.',
          'Audit Log Transaksi: Buka menu "Audit Log Transaksi" untuk melacak siapa/kapan transaksi dibuat, diubah, atau dibatalkan beserta nilai sebelum dan sesudahnya.',
        ],
        catatanPenting: [
          'Jika terjadi penginputan transaksi bertanggal mundur (backdated) yang tanggalnya sebelum tanggal audit saldo bank terakhir, periksa saldo rekening bank terlebih dahulu agar saldo teraudit tidak bergeser tanpa sengaja.',
        ],
      },
    ],
  },
  {
    id: 'bab-2-kontrol-harian',
    nomor: 'BAB 2',
    judul: 'Dashboard, Rekap Arus Kas, Kliring & Opname Kas',
    subjudul: 'Pusat pemantauan kasir harian, edit transaksi universal, dan cek laci fisik',
    kategori: 'DASAR',
    ringkasanBab:
      'Kelompok menu Utama & Kontrol adalah tempat kasir memeriksa seluruh aliran uang keluar-masuk harian, mencocokkan uang fisik di laci, melakukan kliring potong bon, dan mengoreksi rincian transaksi.',
    sections: [
      {
        id: 'dashboard-operasional',
        judul: '2.1 Dashboard Utama & Layar Monitor TV',
        targetTab: 'dashboard',
        targetTabLabel: 'Dashboard Utama',
        ringkasan:
          'Menampilkan ringkasan saldo kas & bank, total piutang bon mitra aktif, total uang titipan mitra, ringkasan stok, dan grafik arus kas secara langsung.',
        langkah: [
          'Buka "Dashboard Utama" setiap pagi sebelum mulai operasional untuk mengecek saldo awal KAS01 dan rekening bank (BNI, BRI, Mandiri).',
          'Klik kartu saldo atau pintasan menu di Dashboard untuk langsung masuk ke rincian transaksi terkait.',
          'Untuk tampilan ruang kantor/gudang di layar besar, buka menu "Layar Monitor TV" (mode layar penuh otomatis menyegarkan data).',
        ],
      },
      {
        id: 'rekap-arus-kas-kasir',
        judul: '2.2 Rekap Arus Kas Kasir & Edit Transaksi Universal',
        targetTab: 'rekap-semua-transaksi',
        targetTabLabel: 'Rekap Arus Kas Kasir',
        ringkasan:
          'Menampilkan seluruh mutasi uang masuk dan keluar harian (khususnya Kasir KAS01 dan rekening bank lainnya) lengkap dengan fitur pencarian, filter tanggal, cetak, dan edit rincian transaksi.',
        langkah: [
          'Pilih rentang tanggal atau ketik kata kunci (nama mitra, nomor nota, nominal, atau uraian barang) pada kolom pencarian.',
          'Untuk mencetak ulang struk thermal atau nota A4, klik tombol Cetak/Struk di baris transaksi.',
          'Untuk memperbaiki nama item/uraian barang, keterangan, tanggal, atau nominal, klik tombol Edit di baris transaksi → ubah isian yang perlu diperbaiki → klik Simpan Perubahan → masukkan Password Input jika diminta.',
          'Unduh laporan harian dalam format PDF atau Excel untuk arsip tutup shift sore.',
        ],
        catatanPenting: [
          'Perubahan item uraian barang pada nota silang atau transaksi pengembalian saldo otomatis ikut memperbarui tampilan pada Rekening Koran Mitra.',
        ],
      },
      {
        id: 'kliring-dan-opname',
        judul: '2.3 Kliring Silang, Merger Duplikat & Cash Opname Laci',
        targetTab: 'pusat-kontrol-kasir',
        targetTabLabel: 'Kliring & Opname Kas',
        ringkasan:
          'Menu khusus untuk memotong saldo titipan mitra langsung ke bon/piutangnya (Kliring Silang), menggabungkan nama mitra ganda, serta menghitung kecocokan uang fisik di laci kasir.',
        langkah: [
          'Kliring Silang: Pilih mitra yang memiliki Saldo Titip sekaligus Piutang Bon → tentukan nota bon mana yang akan dipotong (bisa pilih sebagian nota atau seluruhnya) → simpan. Saldo titip dan bon akan otomatis saling mengurangi tanpa uang fisik keluar dari laci.',
          'Cash Opname (Cek Laci): Setiap sore, hitung lembar uang tunai fisik di laci kasir lalu bandingkan dengan Saldo Sistem KAS01. Jika ada selisih, cek kembali Rekap Arus Kas hari itu sebelum tutup buku harian.',
          'Merger / Deteksi Kembar: Gunakan tab Deteksi Duplikat untuk mengecek jika ada nama mitra atau transaksi kembar agar buku piutang selalu bersih.',
        ],
        contohKasus:
          'Contoh: Mitra memiliki Uang Titip Rp 37.500.000 dan Piutang Bon Rp 18.365.000. Melalui Kliring Silang, bon Rp 18.365.000 dipotong dari titipan sehingga bon lunas dan sisa titipan menjadi Rp 19.135.000. Siklus nota yang sudah selesai otomatis masuk ke tab History Selesai pada Rekening Koran.',
      },
    ],
  },
  {
    id: 'bab-3-uang-masuk',
    nomor: 'BAB 3',
    judul: 'Jalan Uang Masuk (+)',
    subjudul: 'Pencairan jual hasil bumi, BRILink, penjualan toko, sewa alat, pelunasan bon & pinjaman mitra',
    kategori: 'KASIR',
    ringkasanBab:
      'Semua transaksi yang menambah saldo kas laci (KAS01) atau saldo rekening bank PT dicatat pada kelompok menu Jalan Uang Masuk (+).',
    sections: [
      {
        id: 'uang-masuk-hb',
        judul: '3.1 Uang Masuk & Pencairan Penjualan Hasil Bumi',
        targetTab: 'kasir-uang-masuk',
        targetTabLabel: 'Uang Masuk',
        ringkasan:
          'Digunakan untuk mencatat uang masuk dari pencairan penjualan hasil bumi (termasuk pengiriman muat yang sebelumnya belum putus harga) serta pemasukan kas operasional lainnya.',
        langkah: [
          'Buka menu "Uang Masuk", pilih jenis pemasukan (Pencairan Jual Hasil Bumi atau Kas Masuk Lainnya).',
          'Pilih rekening tujuan dana masuk (Tunai KAS01, BNI, BRI, Mandiri, atau rekening operasional terkait).',
          'Masukkan tanggal, nominal, sumber/mitra, dan keterangan jelas (misalnya nomor pengiriman atau jenis komoditas).',
          'Klik Simpan dan cetak tanda terima bila diperlukan.',
        ],
      },
      {
        id: 'agen-brilink',
        judul: '3.2 Agen BRILink (Admin Tarik Tunai & Tukar Cash)',
        targetTab: 'kasir-brilink',
        targetTabLabel: 'BRILink',
        ringkasan:
          'Mencatat transaksi jasa agen BRILink secara terpisah agar biaya admin tarik tunai (+) dan perputaran tukar cash (−) tidak mengacaukan pembukuan penjualan barang.',
        langkah: [
          'Pilih jenis transaksi BRILink: Tarik Tunai (menambah saldo rekening bank & pendapatan biaya admin, mengurangi uang tunai laci) atau Setor/Transfer/Tukar Cash sesuai kebutuhan.',
          'Isi nominal pokok transaksi dan nominal biaya admin (fee).',
          'Pastikan rekening bank EDC/BRILink dan Kas Laci KAS01 sudah tepat, lalu klik Simpan.',
        ],
      },
      {
        id: 'penjualan-toko',
        judul: '3.3 Kasir Penjualan Toko',
        targetTab: 'kasir-penjualan',
        targetTabLabel: 'Penjualan Toko',
        ringkasan:
          'Mencatat penjualan barang dagang toko (pupuk, obat pertanian, pakan, sembako, dll.) baik secara tunai, transfer, maupun bon mitra.',
        langkah: [
          'Pilih nama pelanggan/mitra (gunakan pencarian cepat) atau pilih Pelanggan Umum untuk transaksi tunai langsung.',
          'Tambahkan produk ke keranjang, atur jumlah (Qty), dan sesuaikan harga bila ada harga nego.',
          'Pilih metode pembayaran: Tunai (KAS01), Transfer Bank, atau Bon/Piutang Mitra (akan otomatis menambah piutang di Rekening Koran Mitra).',
          'Klik Proses & Simpan, lalu cetak Struk Thermal 58mm/80mm atau Invoice A4.',
        ],
      },
      {
        id: 'sewa-alat',
        judul: '3.4 Sewa Alat & Armada (Wijaya Transport)',
        targetTab: 'kasir-sewa-alat',
        targetTabLabel: 'Sewa Alat',
        ringkasan:
          'Mencatat pendapatan jasa sewa alat berat dan armada (Excavator, Dump Truck, Truck, Towing) sebagai pendapatan jasa non-stok di divisi Wijaya Transport.',
        langkah: [
          'Pilih penyewa/mitra dan jenis armada/alat berat yang disewa.',
          'Isi durasi/ritase/volume, tarif sewa, serta keterangan lokasi/proyek.',
          'Pilih metode bayar (Lunas Tunai/Transfer atau masuk Piutang Bon penyewa), lalu simpan.',
        ],
      },
      {
        id: 'pelunasan-bon-dan-tagihan',
        judul: '3.5 Pelunasan Bon Mitra & Tagihan Piutang (Jadwal Senin)',
        targetTab: 'kasir-bayar-bon',
        targetTabLabel: 'Pelunasan Bon Mitra',
        ringkasan:
          'Mencatat setoran cicilan atau pelunasan bon mitra serta memantau jadwal penagihan rutin setiap hari Senin.',
        langkah: [
          'Buka menu "Pelunasan Bon Mitra", ketik nama mitra pada kolom pencarian mitra (searchable dropdown) untuk menemukan mitra dengan cepat.',
          'Sistem langsung menampilkan total sisa bon mitra beserta rinciannya. Masukkan nominal uang yang disetorkan mitra dan pilih rekening penerima (KAS01 / Bank).',
          'Klik Simpan. Gunakan kotak pencarian di bagian "Riwayat Pelunasan Bon" di bawahnya untuk mengecek riwayat setoran mitra tertentu.',
          'Untuk jadwal penagihan rutin mingguan, buka menu "Tagihan Piutang Mitra" setiap hari Senin untuk melihat daftar mitra yang masih memiliki tunggakan dan menandai status tindak lanjut.',
        ],
      },
      {
        id: 'terima-pinjaman-mitra',
        judul: '3.6 Terima Pinjaman / Titipan Dana Mitra',
        ringkasan:
          'Digunakan apabila mitra menitipkan uang tunai/transfer ke kas PT (menambah saldo kas PT sekaligus menambah Saldo Uang Titip milik mitra di Rekening Korannya).',
        langkah: [
          'Klik menu "Terima Pinjaman Mitra" di Sidebar.',
          'Pilih mitra pemberi dana, rekening penerima di PT, tanggal, nominal, dan keterangan (misal: Titipan Uang / Dana Modal Sementara).',
          'Simpan transaksi. Saldo kas/bank PT otomatis bertambah dan Rekening Koran mitra menampilkan saldo titip tersebut.',
        ],
      },
    ],
  },
  {
    id: 'bab-4-uang-keluar',
    nomor: 'BAB 4',
    judul: 'Jalan Uang Keluar (−)',
    subjudul: 'Pembelian hasil bumi, pembayaran titipan, kasbon, kulakan stok & pengeluaran operasional',
    kategori: 'KASIR',
    ringkasanBab:
      'Setiap pengeluaran dana dari kasir (KAS01) atau rekening bank PT dicatat di kelompok Jalan Uang Keluar (−) agar arus kas dan perhitungan laba rugi tetap akurat.',
    sections: [
      {
        id: 'pembelian-hasil-bumi',
        judul: '4.1 Pembelian Hasil Bumi (Gudang Wijaya Agro)',
        targetTab: 'kasir-pembelian',
        targetTabLabel: 'Pembelian Hasil Bumi',
        ringkasan:
          'Mencatat pembelian panen dari petani/mitra (kopi, lada, jagung, dll.) yang otomatis menambah Stok Hasil Bumi di Gudang Wijaya Agro.',
        langkah: [
          'Pilih nama petani/mitra di kolom pencarian mitra.',
          'Masukkan item hasil bumi ke keranjang: komoditas, berat bersih (kg) setelah potongan kadar air/karung, dan harga beli per kg.',
          'Pilih mekanisme penyelesaian dana: Bayar Langsung (Cash/Transfer), Potong Bon otomatis jika mitra punya piutang, atau Simpan ke Saldo Titip Panen jika uangnya belum diambil petani.',
          'Simpan transaksi dan cetak nota timbangan/pembelian untuk petani.',
        ],
      },
      {
        id: 'pembayaran-pt-ke-mitra',
        judul: '4.2 Pembayaran PT ke Mitra (Pencairan Uang Titipan)',
        targetTab: 'kasir-cairkan-titipan',
        targetTabLabel: 'Pembayaran PT ke Mitra',
        ringkasan:
          'Digunakan saat mitra datang mengambil uang titipan hasil panen atau saldo titipannya dari PT, baik sebagian maupun seluruhnya.',
        langkah: [
          'Pilih nama mitra yang memiliki Saldo Titip aktif.',
          'Cek apakah mitra juga memiliki Piutang Bon: Anda dapat memilih mencairkan titipan sekaligus potong bon, atau mencairkan titipan tanpa potong bon (piutang bon tetap tercatat terpisah).',
          'Pilih sumber dana pencairan (KAS01 atau Transfer Bank), masukkan nominal cair, lalu klik Simpan.',
        ],
      },
      {
        id: 'kasbon-dan-nota-lalu',
        judul: '4.3 Kasbon Uang & Pencatatan Nota Lalu',
        targetTab: 'kasir-kasbon-uang',
        targetTabLabel: 'Kasbon & Nota Lalu',
        ringkasan:
          'Mencatat pinjaman uang tunai/transfer kepada mitra atau karyawan, serta input saldo awal Nota Lalu (bon lama atau titipan lama dari pembukuan manual sebelumnya).',
        langkah: [
          'Pilih mitra/karyawan penerima kasbon.',
          'Tentukan tipe transaksi: Kasbon Uang Baru (mengurangi saldo KAS01/Bank dan menambah Piutang Mitra) atau Nota Lalu (pencatatan saldo historis).',
          'Masukkan tanggal, nominal, rekening sumber, dan keterangan keperluan, lalu klik Simpan.',
        ],
      },
      {
        id: 'pembelian-stok-pemasok',
        judul: '4.4 Pembelian Stok Pemasok (Kulakan Barang Toko)',
        targetTab: 'kasir-pembelian-barang',
        targetTabLabel: 'Pembelian Stok Pemasok',
        ringkasan:
          'Mencatat kulakan barang dagangan dari distributor/supplier yang otomatis menambah Stok Barang Toko dan memperbarui HPP (Harga Pokok Pembelian).',
        langkah: [
          'Pilih pemasok/distributor dan rekening sumber pembayaran.',
          'Masukkan daftar barang yang dibeli, kuantitas, dan harga beli modal.',
          'Klik Simpan. Stok toko otomatis bertambah dan tercatat sebagai modal stok dagang di laporan Laba Rugi.',
        ],
      },
      {
        id: 'pengeluaran-dan-inventaris',
        judul: '4.5 Pengeluaran Operasional & Inventaris',
        targetTab: 'kasir-pengeluaran',
        targetTabLabel: 'Pengeluaran & Biaya',
        ringkasan:
          'Mencatat seluruh biaya operasional harian (solar, bensin, konsumsi, listrik, servis armada, pajak/STNK) serta daftar aset inventaris perusahaan.',
        langkah: [
          'Perhatikan kode warna tab: Oranye untuk Pengeluaran/Biaya Operasional, dan Hijau untuk Inventaris/Aset (mobil, truck, L300, peralatan, plat nomor, jadwal pajak/STNK).',
          'Pilih divisi penanggung beban (Gudang Wijaya Agro, Wijaya Transport, Wijaya Karya, dll.) agar laporan Laba Rugi Per Divisi tepat.',
          'Pilih item pengeluaran (atau tambah item baru bila belum tersedia), isi nominal, sumber rekening, dan keterangan, lalu simpan.',
        ],
      },
    ],
  },
  {
    id: 'bab-5-mutasi-nota-silang',
    nomor: 'BAB 5',
    judul: 'Mutasi Kas & Pembukuan Nota Silang (DP Parabot)',
    subjudul: 'Mencatat belanja mitra di anak perusahaan (DP Parabot) dan pindah buku antar rekening PT',
    kategori: 'KASIR',
    ringkasanBab:
      'Menu Mutasi menangani transaksi lintas unit (Nota Silang DP Parabot) dan pemindahan dana antar kas/bank internal PT tanpa menimbulkan selisih laba rugi.',
    sections: [
      {
        id: 'nota-silang-dp-parabot',
        judul: '5.1 Pembukuan Nota Silang (DP Parabot / Anak Perusahaan)',
        targetTab: 'kasir-nota-silang',
        targetTabLabel: 'Nota Silang (DP Parabot)',
        ringkasan:
          'Digunakan ketika mitra mengambil barang di anak perusahaan (misal DP Parabot: semen, perabot, material, obat/pupuk) yang tagihannya dibukukan lewat PT Wijaya Agro Perkasa.',
        langkah: [
          'Pilih nama mitra yang mengambil barang dan unit anak perusahaan (misal DP Parabot).',
          'Masukkan rincian item barang satu per satu ke keranjang (Nama Barang, Qty, Satuan, Harga Satuan) — seluruh item ini akan tampil rapi baris per baris di Rekening Koran Mitra.',
          'Jika ada foto nota fisik dari toko, unggah pada kolom lampiran bukti nota agar otomatis ikut tampil saat cetak Rekening Koran.',
          'Klik Simpan. Piutang mitra otomatis bertambah di Rekening Koran, sekaligus hak tagih anak perusahaan tercatat rapi.',
        ],
        catatanPenting: [
          'Jika di kemudian hari ada item nota silang yang dibatalkan/diganti barang setelah telanjur dipotongkan ke uang titip, pastikan pembatalan membalikkan nilainya menjadi Pengembalian Saldo Titip agar saldo mitra kembali akurat dan nota lama yang sudah dikliring tetap rapi di History Selesai.',
          'Uraian barang pada nota silang juga dapat diperbaiki langsung melalui tombol Edit pada transaksi di Rekening Koran atau Rekap Arus Kas.',
        ],
      },
      {
        id: 'transfer-antar-rekening',
        judul: '5.2 Transfer Antar Rekening (Pindah Buku Internal)',
        targetTab: 'kasir-transfer',
        targetTabLabel: 'Transfer Antar Rekening',
        ringkasan:
          'Mencatat pemindahan uang antar rekening milik perusahaan sendiri (misalnya setor tunai dari Laci KAS01 ke BNI, atau tarik tunai dari BRI ke KAS01 untuk modal kasir).',
        langkah: [
          'Pilih Rekening Asal (sumber dana keluar) dan Rekening Tujuan (penerima dana).',
          'Masukkan tanggal, nominal transfer, dan catatan (misal: "Setor tunai harian ke BNI" atau "Tarik kas operasional").',
          'Klik Simpan. Saldo rekening asal berkurang dan rekening tujuan bertambah dengan nominal sama persis tanpa dianggap biaya atau omzet.',
        ],
      },
    ],
  },
  {
    id: 'bab-6-gudang-persediaan',
    nomor: 'BAB 6',
    judul: 'Gudang, Persediaan, Audit Stok & Surat Jalan',
    subjudul: 'Stok barang toko, audit stok riil, rekap tonase hasil bumi & invoice surat jalan',
    kategori: 'GUDANG',
    ringkasanBab:
      'Memastikan fisik barang di toko dan tonase hasil bumi di gudang selalu cocok dengan catatan sistem dari hulu (kulakan/panen) sampai hilir (penjualan/surat jalan).',
    sections: [
      {
        id: 'stok-toko-dan-audit',
        judul: '6.1 Stok Barang Toko & Audit Stok Riil',
        targetTab: 'stok-barang',
        targetTabLabel: 'Stok Barang Toko',
        ringkasan:
          'Memantau sisa stok setiap barang toko lengkap dengan kartu stok (histori masuk/keluar) dan penyesuaian stok opname.',
        langkah: [
          'Buka "Stok Barang Toko" untuk melihat stok berjalan setiap produk serta riwayat mutasi masuk (dari kulakan) dan keluar (dari penjualan).',
          'Buka "Audit Stok & Riil" untuk melacak alur penuh dari pembelian pemasok → penjualan → sisa seharusnya, lalu masukkan hasil hitung fisik gudang untuk melihat selisih stok.',
        ],
      },
      {
        id: 'stok-hasil-bumi',
        judul: '6.2 Stok & Jual Hasil Bumi',
        targetTab: 'stok-hasil-bumi',
        targetTabLabel: 'Stok & Jual Hasil Bumi',
        ringkasan:
          'Merekap total tonase hasil bumi per bulan (stok masuk dari pembelian petani, ready stock di gudang, dan tonase terjual ke buyer/pabrik).',
        langkah: [
          'Buka menu "Stok & Jual Hasil Bumi" dan pilih periode bulan yang diinginkan.',
          'Pantau ketersediaan tonase per komoditas (kopi, lada, jagung, dll.) sebelum menjual ke pabrik/buyer.',
          'Catat penjualan gudang langsung dari menu ini agar tonase otomatis berkurang dan piutang/pencairan penjualan tercatat.',
        ],
      },
      {
        id: 'invoice-surat-jalan',
        judul: '6.3 Invoice Surat Jalan Penjualan (Titip Jual Mitra & BNI Direct)',
        targetTab: 'invoice-surat-jalan',
        targetTabLabel: 'Invoice Surat Jalan',
        ringkasan:
          'Mengelola pengiriman dan invoice surat jalan penjualan hasil bumi/barang milik mitra maupun PT, termasuk komisi, kasbon pending order, dan aliran dana BNI DIRECT.',
        langkah: [
          'Buat Surat Jalan / Invoice baru dengan mengisi pengirim/mitra, buyer/pabrik tujuan, armada/supir, tonase, dan harga.',
          'Pantau status pengiriman (Muat / Belum Putus Harga / Putus Harga / Cair) dan alur masuk pembayaran ke rekening BNI DIRECT.',
          'Cetak dokumen Surat Jalan & Invoice resmi langsung dari baris transaksi.',
        ],
      },
    ],
  },
  {
    id: 'bab-7-sdm-penggajian-termin',
    nomor: 'BAB 7',
    judul: 'SDM, Penggajian Karyawan, Termin & Unduh Rekap',
    subjudul: 'Input upah harian fleksibel, bayar gaji termin, potong bon, bonus & unduh rekap per karyawan',
    kategori: 'SDM',
    ringkasanBab:
      'Sistem penggajian dirancang fleksibel sesuai realita lapangan: upah dihitung murni dari input harian (tanpa input = tidak masuk), pencairan dapat dilakukan sekaligus atau bertahap (Termin 1, Termin 2, dst.), dan rekap dapat diunduh khusus termin maupun per karyawan.',
    sections: [
      {
        id: 'input-upah-harian',
        judul: '7.1 Master Karyawan & Input Upah Harian Fleksibel',
        targetTab: 'master-karyawan',
        targetTabLabel: 'Karyawan & Upah',
        ringkasan:
          'Setiap karyawan memiliki halaman buku mandiri (model tab horizontal seperti spreadsheet) yang menampilkan upah harian, bon uang, bon barang, titipan, dan posisi neraca.',
        langkah: [
          'Buka menu "Karyawan & Upah". Gunakan tab horizontal di atas untuk membuka buku mandiri satu karyawan atau klik "REKAP_TOTAL_KARYAWAN".',
          'Klik "+ Input Upah Harian" untuk mencatat kehadiran dan upah hari kerja karyawan (nominal bisa diketik bebas sesuai beban kerja/lembur/uang makan). Tanggal tanpa input otomatis dihitung Tidak Masuk.',
          'Klik baris karyawan pada tabel rekap bulanan untuk membuka 3 sub-tab detail: Rekap Harian, Detail Bon (Uang & Barang), serta Neraca & Settlement.',
        ],
      },
      {
        id: 'bayar-gaji-dan-termin',
        judul: '7.2 Pencairan Gaji, Penggajian Termin & Bonus Karyawan',
        targetTab: 'kasir-bayar-gaji',
        targetTabLabel: 'Bayar Gaji Karyawan',
        ringkasan:
          'Mencairkan gaji karyawan (bulan berjalan maupun bulan lalu) dengan opsi Cash, Transfer, Split (Cash + Transfer), potong bon fleksibel, titip sisa gaji, atau ambil secara bertahap (Termin).',
        langkah: [
          'Buka menu "Bayar Gaji Karyawan". Anda dapat langsung melihat kolom lengkap per karyawan: Gaji Kotor, Total Piutang, Total Uang Titip, Bon Dipotong, Uang Diterima (Cash | Transfer), dan Total Bon (Sisa Akhir).',
          'Klik "Cairkan" (atau "Bln Lalu" untuk gaji bulan sebelumnya) pada baris karyawan.',
          'Jika karyawan hanya mengambil sebagian gaji dulu (Termin 1), masukkan nominal yang dicairkan saat ini — sisanya otomatis tercatat sebagai "Sisa Gaji Termin (Belum Cair)" dan tombol berubah menjadi "Lanjut Sisa" untuk Termin 2, dst.',
          'Jika sebelumnya sisa gaji sempat dimasukkan ke "Titip Sisa Gaji" dan ingin dicairkan lagi sebagai termin, klik tombol "Kembalikan Titip" agar kembali menjadi Sisa Gaji Belum Cair.',
          'Untuk pencairan Bonus (kinerja, proyek, THR), gunakan tombol "+ Bonus Karyawan" agar tercatat terpisah dan tidak mencampur angka Gaji Kotor rutin.',
        ],
      },
      {
        id: 'unduh-rekap-termin-per-karyawan',
        judul: '7.3 Unduh Rekap Penggajian Termin & Rekap Per Karyawan',
        targetTab: 'master-karyawan',
        targetTabLabel: 'Rekap Penggajian',
        ringkasan:
          'Tersedia menu khusus untuk mengunduh rekap penggajian yang diambil secara termin serta mengunduh rekap penggajian milik masing-masing karyawan dalam format PDF A4, Excel (.xlsx), dan CSV.',
        langkah: [
          'Buka menu "Bayar Gaji Karyawan" atau tab "Rekap Penggajian" di dalam menu Karyawan & Upah.',
          'Unduh Khusus Penggajian Termin: Klik tombol ungu "Unduh Rekap Termin" di kanan atas → pilih tab "Rekap Semua Termin" → unduh PDF A4, Excel (.xlsx), atau CSV. Anda juga bisa memfilter tabel ke tab/opsi "Penggajian Termin".',
          'Unduh Rekap Setiap Karyawan: Klik tombol "Unduh Rekap" langsung di kolom Aksi pada baris karyawan mana saja (atau buka tab "Unduh Per Karyawan" di dalam jendela Unduh Rekap Termin).',
          'Pilih cakupan periode ("Periode Terpilih" atau "Semua Periode"), lalu pilih format PDF A4 (lengkap kartu identitas, rincian Termin 1..N, sisa termin, potongan bon, dan kolom tanda tangan penerima), Excel (.xlsx), atau CSV.',
          'Untuk mengunduh log pekerjaan harian lengkap (termasuk gambar JPG/PNG), klik tombol "History" pada baris karyawan.',
        ],
      },
      {
        id: 'divisi-dan-kas-unit',
        judul: '7.4 Divisi & Kas Operasional Unit',
        targetTab: 'menu-divisi',
        targetTabLabel: 'Divisi & Kas Unit',
        ringkasan:
          'Mengelola alokasi anggaran/dropping dana dan pemantauan kinerja 6 divisi operasional (Gudang Wijaya Agro, Wijaya Karya, Wijaya Transport, CV Wijaya Agro, PT Wijaya Agro Perkasa, Okussa) serta anak perusahaan (DP Parabot).',
        langkah: [
          'Buka menu "Divisi & Kas Unit" untuk memantau kas berjalan dan riwayat biaya/pendapatan tiap unit.',
          'Pastikan setiap transaksi pengeluaran, upah karyawan, dan pendapatan selalu dipilih divisinya agar analisa Laba Rugi Per Divisi akurat.',
        ],
      },
    ],
  },
  {
    id: 'bab-8-master-arsip-berkas',
    nomor: 'BAB 8',
    judul: 'Master Data & Arsip Berkas Perusahaan',
    subjudul: 'Pengelolaan produk, mitra, rekening, profil kop nota & brankas unggah/download dokumen PT',
    kategori: 'LAPORAN',
    ringkasanBab:
      'Data induk menjadi fondasi seluruh menu transaksi, sementara Arsip Berkas Perusahaan berfungsi sebagai brankas digital untuk menyimpan dan mengunduh dokumen resmi PT.',
    sections: [
      {
        id: 'master-produk-mitra-rekening',
        judul: '8.1 Master Produk, Mitra, Rekening & Profil Perusahaan',
        targetTab: 'master-mitra',
        targetTabLabel: 'Master Mitra & Pelanggan',
        ringkasan:
          'Pusat pengelolaan daftar produk & harga jual/beli, biodata mitra/petani/pelanggan, daftar kas & rekening bank, serta profil perusahaan untuk kop nota.',
        langkah: [
          'Master Produk & Harga: Tambah/ubah nama barang, satuan, harga beli, dan harga jual standar.',
          'Master Mitra & Pelanggan: Tambah mitra baru (petani, pelanggan toko, pemasok, karyawan-mitra), lengkapi nomor HP dan alamat agar tercetak rapi di Rekening Koran.',
          'Master Rekening & Kas: Kelola daftar kas laci (KAS01), rekening bank (BNI, BRI, Mandiri, BNI DIRECT), serta rekening anak perusahaan.',
          'Profil Perusahaan: Atur nama PT, alamat, telepon kasir/admin, email, dan logo resmi yang otomatis dipakai di seluruh struk thermal, invoice, Rekening Koran, dan PDF laporan.',
        ],
      },
      {
        id: 'arsip-berkas-perusahaan',
        judul: '8.2 Arsip Berkas Perusahaan (Unggah & Download Dokumen PT)',
        targetTab: 'arsip-dokumen',
        targetTabLabel: 'Arsip Berkas Perusahaan',
        ringkasan:
          'Brankas dokumen digital perusahaan untuk menyimpan, melihat pratinjau (preview), dan mengunduh berkas penting PT (PDF, Excel, Word, JPG/PNG, CSV, ZIP) hingga 15 MB per berkas.',
        langkah: [
          'Buka menu "Arsip Berkas Perusahaan" di kelompok Master Data.',
          'Klik tombol "+ Unggah Berkas" → pilih atau tarik (drag & drop) file dari komputer/HP Anda.',
          'Lengkapi Judul Berkas, Kategori (Legalitas & Perizinan, Kontrak & Perjanjian, Keuangan & Pajak, HRD & Karyawan, Operasional & Armada, Nota & Bukti Transaksi, Lainnya), Nomor Dokumen, Divisi terkait, dan Keterangan.',
          'Klik "Unggah & Simpan" (dilindungi Password Input Bersama). File tersimpan di penyimpanan ganda (lokal + Cloud) agar aman dari kehilangan.',
          'Untuk membuka atau mengambil kembali file kapan saja, gunakan pencarian/filter kategori lalu klik "Lihat" (preview langsung untuk PDF & gambar) atau "Unduh" untuk men-download file asli.',
        ],
      },
    ],
  },
  {
    id: 'bab-9-laporan-rekening-koran-tutup-buku',
    nomor: 'BAB 9',
    judul: 'Rekening Koran Mitra, Laba Rugi, Tutup Buku & Backup',
    subjudul: 'Buku mutasi mitra, pembatas bulan, lampiran bukti nota, tutup buku bulanan & backup ganda',
    kategori: 'LAPORAN',
    ringkasanBab:
      'Seluruh pencatatan harian bermuara pada laporan yang transparan bagi mitra dan manajemen, serta diarsipkan secara berkala melalui Tutup Buku Bulanan dan Backup.',
    sections: [
      {
        id: 'rekening-koran-mitra',
        judul: '9.1 Rekening Koran Mitra (Saldo Berjalan vs History Selesai)',
        targetTab: 'rekening-koran-mitra',
        targetTabLabel: 'Rekening Koran Mitra',
        ringkasan:
          'Menyajikan buku transaksi lengkap per mitra yang memisahkan transaksi aktif (Saldo Berjalan) dari transaksi lama yang sudah lunas/kliring (History Selesai), lengkap dengan lampiran foto nota fisik.',
        langkah: [
          'Buka "Rekening Koran Mitra" lalu cari nama mitra.',
          'Tab "Saldo Berjalan" menampilkan posisi piutang/titipan aktif saat ini secara bersih (dikelompokkan per pembatas bulan).',
          'Tab "History Selesai" menyimpan arsip siklus transaksi yang sudah dikliring/dilunasi agar nota berjalan tetap ringkas dan mudah dipahami oleh mitra.',
          'Anda dapat mengedit uraian item barang langsung dari baris transaksi jika ada penulisan yang kurang tepat.',
          'Klik "Unduh PDF / Gambar" untuk dikirim ke WhatsApp mitra, atau klik "Bagikan Link" untuk membuka tampilan publik khusus mitra tersebut.',
        ],
      },
      {
        id: 'laba-rugi-divisi',
        judul: '9.2 Laba & Rugi Per Divisi',
        targetTab: 'laba-rugi-produk',
        targetTabLabel: 'Laba & Rugi Divisi',
        ringkasan:
          'Menghitung pendapatan, harga pokok/modal pembelian, margin kotor, biaya operasional, hingga laba bersih untuk keseluruhan PT maupun per masing-masing divisi.',
        langkah: [
          'Pilih periode tanggal/bulan dan filter divisi yang ingin dievaluasi.',
          'Periksa perbandingan omzet, modal kulakan/panen, dan beban operasional untuk mengevaluasi kinerja setiap unit bisnis.',
        ],
      },
      {
        id: 'tutup-buku-bulanan',
        judul: '9.3 Tutup Buku & Arsip Bulanan',
        targetTab: 'tutup-buku-bulanan',
        targetTabLabel: 'Tutup Buku & Arsip Bulanan',
        ringkasan:
          'Membekukan ringkasan laporan akhir bulan (kas, bank, piutang, titipan, stok, dan laba rugi) sebagai dokumen cetak arsip resmi sekaligus patokan modal pembuka bulan berikutnya.',
        langkah: [
          'Setiap akhir bulan (atau tanggal 1 bulan berikutnya setelah semua transaksi bulan lalu masuk), buka menu "Tutup Buku & Arsip Bulanan".',
          'Periksa kecocokan saldo kas/bank, stok akhir, dan rekap piutang/titipan.',
          'Simpan snapshot tutup buku bulanan dan unduh arsip cetak PDF lengkap untuk laporan kepada Pimpinan.',
        ],
      },
      {
        id: 'backup-dan-cloud',
        judul: '9.4 Backup Mingguan, Backup Full Spreadsheet & Cloud Supabase',
        targetTab: 'backup-mingguan',
        targetTabLabel: 'Backup Mingguan',
        ringkasan:
          'Tiga jalur cadangan data (Cloud Supabase real-time, Snapshot Backup Mingguan, dan Ekspor Full Excel/Google Sheets/JSON) untuk menjamin keberlangsungan bisnis.',
        langkah: [
          'Pastikan indikator "Cloud Supabase (Aktif)" di Sidebar kiri bawah dalam keadaan terhubung.',
          'Buka "Backup Mingguan" setiap akhir pekan untuk memastikan snapshot mingguan tercatat aman (dapat di-restore bila sewaktu-waktu diperlukan).',
          'Klik "Backup Full & Spreadsheet" untuk mengunduh seluruh database ke file Excel/JSON sebagai salinan offline di komputer atau Google Drive perusahaan.',
        ],
      },
    ],
  },
  {
    id: 'bab-10-troubleshooting',
    nomor: 'BAB 10',
    judul: 'Pemecahan Masalah Cepat (FAQ Operasional)',
    subjudul: 'Solusi cepat untuk kendala yang paling sering ditemui di meja kasir',
    kategori: 'SOP',
    ringkasanBab:
      'Panduan cepat langkah yang harus dilakukan kasir/admin ketika menemui kesalahan input, perubahan nota, atau pertanyaan dari mitra.',
    sections: [
      {
        id: 'faq-kasir',
        judul: '10.1 Penanganan Kendala Umum Harian',
        ringkasan:
          'Ikuti langkah standar berikut sebelum menghapus transaksi agar jejak audit dan saldo kas tetap seimbang.',
        langkah: [
          'Salah ketik nama barang / keterangan pada Rekening Koran: Jangan hapus transaksi. Klik tombol Edit pada baris transaksi → perbaiki uraian barang → Simpan → masukkan Password Input jika diminta.',
          'Muncul peringatan "Transaksi Mirip / Duplikat": Berhenti sejenak dan cek Rekap Arus Kas hari itu. Jika memang sudah tercatat, klik Batal. Jika benar-benar 2 transaksi berbeda yang kebetulan nominalnya sama, baru klik Lanjutkan Simpan.',
          'Nota mitra terlihat terlalu panjang karena transaksi lama yang sudah lunas masih terlihat: Pastikan Anda membuka tab "Saldo Berjalan" (bukan "Semua"), dan pastikan siklus yang sudah lunas telah diproses melalui "Kliring Silang".',
          'Karyawan ambil gaji bertahap (Termin 1, Termin 2) dan minta bukti rekap: Buka "Bayar Gaji Karyawan" atau "Rekap Penggajian" → klik tombol "Unduh Rekap" di baris karyawan tersebut → pilih PDF A4.',
          'Ada transaksi bulan lalu yang lupa dicatat padahal saldo bank sudah diaudit: Catat dengan memperhatikan dampak ke saldo berjalan, lalu verifikasi ulang angka saldo akhir di Master Rekening agar tetap sesuai rekening koran bank riil.',
          'Layar terasa belum menampilkan data terbaru setelah perangkat lain input: Lakukan refresh halaman (F5) atau buka menu Cloud Supabase untuk memastikan sinkronisasi terbaru sudah tertarik.',
        ],
      },
    ],
  },
];

export const MANUAL_CHECKLISTS: ManualChecklistGroup[] = [
  {
    periode: 'HARIAN',
    judul: 'Checklist Rutinitas Harian Kasir',
    subjudul: 'Dilakukan setiap hari kerja (Pagi buka kasir → Sore tutup shift)',
    items: [
      {
        tugas: 'Cek saldo awal Laci Kasir (KAS01) & saldo rekening bank',
        menu: 'Dashboard Utama',
        targetTab: 'dashboard',
        tujuan: 'Memastikan saldo pembuka hari sesuai dengan fisik uang di laci.',
      },
      {
        tugas: 'Catat seluruh uang masuk, penjualan, pembelian panen, bon, nota silang & biaya',
        menu: 'Menu Jalan Masuk / Keluar / Mutasi',
        targetTab: 'kasir-penjualan',
        tujuan: 'Setiap rupiah yang bergerak tercatat real-time beserta bukti struknya.',
      },
      {
        tugas: 'Catat kehadiran & upah harian karyawan yang bekerja hari ini',
        menu: 'Karyawan & Upah',
        targetTab: 'master-karyawan',
        tujuan: 'Akumulasi upah harian selalu rapi dan siap dicairkan kapan saja.',
      },
      {
        tugas: 'Hitung uang fisik laci & cocokkan dengan Rekap Arus Kas Kasir (Opname Sore)',
        menu: 'Kliring & Opname Kas',
        targetTab: 'pusat-kontrol-kasir',
        tujuan: 'Menjamin nol selisih antara kas fisik laci dan saldo sistem.',
      },
    ],
  },
  {
    periode: 'MINGGUAN',
    judul: 'Checklist Rutinitas Mingguan',
    subjudul: 'Dilakukan setiap awal minggu (Senin) dan akhir minggu (Sabtu)',
    items: [
      {
        tugas: 'Tinjau daftar piutang mitra jatuh tempo & kirim Rekening Koran ke mitra terkait',
        menu: 'Tagihan Piutang Mitra (Senin)',
        targetTab: 'tagihan-piutang-mitra',
        tujuan: 'Menjaga kelancaran penagihan piutang dan transparansi saldo mitra.',
      },
      {
        tugas: 'Lakukan Kliring Silang bagi mitra yang punya Saldo Titip sekaligus Bon aktif',
        menu: 'Kliring & Opname Kas',
        targetTab: 'pusat-kontrol-kasir',
        tujuan: 'Merapikan Rekening Koran agar transaksi selesai pindah ke History Selesai.',
      },
      {
        tugas: 'Verifikasi Backup Mingguan & unggah dokumen/nota fisik penting ke Arsip Berkas',
        menu: 'Backup Mingguan & Arsip Berkas',
        targetTab: 'backup-mingguan',
        tujuan: 'Menjamin cadangan data dan dokumen perusahaan selalu mutakhir.',
      },
    ],
  },
  {
    periode: 'BULANAN',
    judul: 'Checklist Rutinitas Bulanan',
    subjudul: 'Dilakukan setiap akhir bulan / tanggal 1 bulan berikutnya',
    items: [
      {
        tugas: 'Proses pencairan gaji karyawan (penuh maupun termin) & unduh Rekap Penggajian / Termin',
        menu: 'Bayar Gaji Karyawan',
        targetTab: 'kasir-bayar-gaji',
        tujuan: 'Seluruh hak karyawan, potongan bon, dan sisa termin terdokumentasi resmi.',
      },
      {
        tugas: 'Lakukan Audit Stok Barang Toko & Cek Tonase Hasil Bumi',
        menu: 'Audit Stok & Cek Riil',
        targetTab: 'audit-stok',
        tujuan: 'Memastikan stok barang dan hasil bumi cocok dengan fisik gudang.',
      },
      {
        tugas: 'Review Laba & Rugi Per Divisi lalu jalankan Tutup Buku & Arsip Bulanan',
        menu: 'Tutup Buku & Arsip Bulanan',
        targetTab: 'tutup-buku-bulanan',
        tujuan: 'Menghasilkan laporan manajemen bulanan resmi dan saldo pembuka bulan baru.',
      },
    ],
  },
];
