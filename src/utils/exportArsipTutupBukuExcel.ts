import * as XLSX from 'xlsx';
import type { ArsipTutupBukuLengkapBundle } from '../server/types.ts';

/**
 * Mengekspor seluruh paket Arsip Tutup Buku Bulanan ke 1 file Excel (.xlsx)
 * berisi 10 worksheet lengkap (Modal Pembuka, Kas & Bank, Divisi, Stok HB,
 * Stok Barang Opname, Gaji, Pengeluaran, Piutang/Titipan Mitra, Jual HB & SJ,
 * serta 100% Jurnal Semua Transaksi bulan tersebut).
 */
export function exportArsipTutupBukuToExcel(bundle: ArsipTutupBukuLengkapBundle): {
  fileName: string;
  sheetCount: number;
  totalTransactions: number;
} {
  const { snapshot } = bundle;
  const wb = XLSX.utils.book_new();

  // 1. Sheet Ringkasan & Modal Pembuka
  const sheet1 = XLSX.utils.json_to_sheet([
    { Komponen: 'Periode Arsip', Keterangan: snapshot.periodeLabel, Nominal_Rp: 0 },
    { Komponen: 'Pembuka Buku Bulan Berikutnya', Keterangan: `${snapshot.tanggalPembukaBerikutnya} (${snapshot.periodeBerikutnyaLabel})`, Nominal_Rp: 0 },
    { Komponen: 'Status Arsip', Keterangan: bundle.statusArsip === 'RESMI_TERTUTUP' ? 'RESMI TUTUP BUKU' : 'PRATINJAU', Nominal_Rp: 0 },
    { Komponen: 'Total Kas & Bank Fisik Perusahaan', Keterangan: `Kas Tunai + Bank PT`, Nominal_Rp: snapshot.ringkasanModalBaru.totalKasPerusahaan },
    { Komponen: 'Stok & Modal Hasil Bumi (GWA)', Keterangan: `${snapshot.modalPembukaHasilBumi.totalStokReadyKg} Kg Ready`, Nominal_Rp: snapshot.ringkasanModalBaru.totalModalHasilBumi },
    { Komponen: 'Stok & Modal Barang Toko (Pasca Opname)', Keterangan: `${snapshot.modalPembukaStokBarang.totalItemAktif} SKU`, Nominal_Rp: snapshot.ringkasanModalBaru.totalModalStokBarang },
    { Komponen: 'Total Nilai Barang Keseluruhan', Keterangan: 'HB + Barang Toko', Nominal_Rp: snapshot.ringkasanModalBaru.totalNilaiBarangKeseluruhan },
    { Komponen: 'Nota Suplayer / Posisi Bersih Mitra', Keterangan: 'Piutang vs Titipan Mitra', Nominal_Rp: snapshot.ringkasanModalBaru.notaSuplayer },
    { Komponen: 'TOTAL MODAL KERJA PEMBUKA BULAN BARU', Keterangan: 'Kas + Barang + Nota Suplayer', Nominal_Rp: snapshot.ringkasanModalBaru.totalModalKerjaPembuka },
    { Komponen: 'Total Piutang Mitra Buyer', Keterangan: 'Penjualan Hasil Bumi', Nominal_Rp: snapshot.modalPembukaPiutangHutang.totalPiutangBuyer },
    { Komponen: 'Total Piutang Non-Buyer (Tani/Pelanggan)', Keterangan: 'Kasbon Barang & Uang', Nominal_Rp: snapshot.modalPembukaPiutangHutang.totalPiutangNonBuyer },
    { Komponen: 'Total Saldo Titipan Mitra (TIT01)', Keterangan: 'Hutang Titipan Hasil Bumi', Nominal_Rp: snapshot.modalPembukaPiutangHutang.totalHutangTitipanMitra },
  ]);
  XLSX.utils.book_append_sheet(wb, sheet1, '1_Ringkasan_Modal');

  // 2. Sheet Kas & Bank
  const sheet2 = XLSX.utils.json_to_sheet(
    snapshot.modalPembukaKas.rincianRekening.map((r) => ({
      Kode: r.kode,
      Nama_Rekening: r.nama,
      No_Rekening: r.nomorRekening,
      Kategori: r.kategori,
      Saldo_Akhir_Rp: r.saldoAkhir,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet2, '2_Kas_Bank');

  // 3. Sheet Performa Divisi
  const sheet3 = XLSX.utils.json_to_sheet(
    snapshot.rekapDivisi.items.map((d) => ({
      Kode: d.kodeSingkat,
      Divisi: d.nama,
      Uang_Masuk_IN: d.inNominal,
      Uang_Keluar_OUT: d.outNominal,
      Nilai_Barang_Akhir: d.barangNominal,
      Laba_Rugi: d.labaRugi,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet3, '3_Performa_Divisi');

  // 4. Sheet Stok & Modal Hasil Bumi
  const sheet4 = XLSX.utils.json_to_sheet(
    snapshot.modalPembukaHasilBumi.rincianKomoditas.map((k) => ({
      Kode: k.kode,
      Komoditas: k.nama,
      Satuan: k.satuan,
      Stok_Awal_Bulan_Kg: k.stokAwalBulanKg,
      Masuk_Beli_Kg: k.masukBulanIniKg,
      Nominal_Beli_Rp: k.masukBulanIniNominal,
      Terjual_Kg: k.terjualBulanIniKg,
      Omzet_Jual_Rp: k.terjualBulanIniOmzet,
      Laba_Bulan_Ini_Rp: k.labaBulanIni,
      Stok_Akhir_Ready_Kg: k.stokAkhirReadyKg,
      Rata_Modal_Per_Kg: k.rataRataModalPerKg,
      Nilai_Modal_Akhir_Rp: k.nilaiModalAkhir,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet4, '4_Stok_Modal_HB');

  // 5. Sheet Stok Barang Opname
  const sheet5 = XLSX.utils.json_to_sheet(
    snapshot.modalPembukaStokBarang.rincianProduk.map((p) => ({
      Kode: p.kode,
      Nama_Produk: p.nama,
      Kategori: p.kategori,
      Divisi: p.divisi,
      Satuan: p.satuan,
      Stok_Akhir_Opname: p.stokAkhir,
      Harga_Modal_Beli: p.hargaBeli,
      Harga_Jual: p.hargaJual,
      Total_Nilai_Modal: p.nilaiModal,
      Total_Nilai_Jual: p.nilaiJual,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet5, '5_Stok_Barang');

  // 6. Sheet Gaji Karyawan
  const sheet6 = XLSX.utils.json_to_sheet(
    snapshot.rekapGaji.items.map((g) => ({
      Nama_Karyawan: g.nama,
      Jabatan: g.jabatan,
      Gaji_Harian: g.gajiHarian,
      Gaji_Bulanan: g.gajiBulanan,
      Total_Hak_Upah: g.total,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet6, '6_Gaji_Karyawan');

  // 7. Sheet Pengeluaran
  const sheet7 = XLSX.utils.json_to_sheet(
    snapshot.rekapPengeluaran.items.map((p) => ({
      No: p.no,
      Kode: p.kode,
      Item_Pengeluaran: p.nama,
      Kelompok: p.kelompok,
      Jumlah_Trx: p.jumlahTrx,
      Total_Nominal: p.nominal,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet7, '7_Pengeluaran');

  // 8. Sheet Piutang & Titipan Mitra
  const sheet8 = XLSX.utils.json_to_sheet(
    snapshot.modalPembukaPiutangHutang.rincianMitra.map((m) => ({
      Kode: m.kode,
      Nama_Mitra: m.nama,
      Role: m.isBuyer ? 'MITRA_BUYER' : m.role,
      Piutang_Kotor: m.piutangKotor,
      Saldo_Titipan: m.saldoTitipan,
      Piutang_Bersih: m.piutangBersih,
      Titipan_Bersih: m.titipanBersih,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet8, '8_Piutang_Mitra');

  // 9. Sheet Penjualan Hasil Bumi & Opname Logs
  const sheet9 = XLSX.utils.json_to_sheet(
    bundle.penjualanHasilBumiBulanIni.map((j) => ({
      Tanggal: j.tanggal,
      No_Nota: j.noPenjualan,
      Buyer: j.namaMitra,
      Komoditas: j.komoditasNama,
      Berat_Bersih_Kg: j.beratBersih,
      Harga_Per_Kg: j.hargaJualPerKg,
      Total_Nominal: j.totalNominal,
      Uang_Masuk_Terkumpul: j.nominalUangMasukTerkumpul || 0,
      Metode: j.metodePembayaran,
      Status: j.statusPembayaran,
      Rekening: j.rekeningTujuan,
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet9, '9_Jual_HB');

  // 10. Sheet Jurnal Lengkap 100% Transaksi Bulan Ini
  const sheet10 = XLSX.utils.json_to_sheet(
    bundle.semuaTransaksiBulanIni.map((tx, idx) => ({
      No: idx + 1,
      Tanggal: tx.tanggal,
      Jam: tx.jam || '',
      No_Ref: tx.id,
      Kategori: tx.jenisLabel || tx.jenis,
      Arus_Uang: tx.arusUang,
      Pihak_Terkait: tx.pihakTerkait || '',
      Divisi: tx.divisi || '',
      Rekening: tx.rekening || '',
      Masuk_Rp: tx.arusUang === 'MASUK' ? tx.nominal : 0,
      Keluar_Rp: tx.arusUang === 'KELUAR' ? tx.nominal : 0,
      Nominal_Rp: tx.nominal,
      Status: tx.status || '',
      Keterangan: tx.deskripsi || '',
    }))
  );
  XLSX.utils.book_append_sheet(wb, sheet10, '10_Jurnal_Lengkap');

  const safeSlug = snapshot.periodeLabel.replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '');
  const fileName = `ARSIP_TUTUP_BUKU_${safeSlug}_${snapshot.periodeKey}.xlsx`;
  XLSX.writeFile(wb, fileName);

  return {
    fileName,
    sheetCount: 10,
    totalTransactions: bundle.semuaTransaksiBulanIni.length,
  };
}
