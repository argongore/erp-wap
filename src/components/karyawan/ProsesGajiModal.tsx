import React, { useState, useEffect } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import {
  X,
  CreditCard,
  Building2,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Calculator,
  Percent,
  Receipt,
  UserCheck,
  Calendar,
  Layers,
  Sparkles,
  Warehouse,
  Truck,
  Wrench,
  Store,
  PiggyBank,
} from 'lucide-react';
import { api, KaryawanWithBon } from '../../api/client.ts';
import {
  DAFTAR_DIVISI,
  NamaDivisi,
  Rekening,
  TransaksiPenggajian,
  TANPA_DIVISI_VALUE,
  isTanpaDivisi,
  isRekeningBolehMinus,
} from '../../server/types.ts';

interface ProsesGajiModalProps {
  karyawan: KaryawanWithBon | null;
  allKaryawan?: KaryawanWithBon[];
  rekeningList: Rekening[];
  initialDivisi?: NamaDivisi;
  onClose: () => void;
  onSuccess: (slip: TransaksiPenggajian) => void;
}

const DIVISI_OPTIONS: Array<{
  nama: NamaDivisi;
  kodeRekening: string;
  deskripsi: string;
}> = [
  { nama: 'Gudang Wijaya Agro', kodeRekening: 'REK-GWA', deskripsi: 'Sortasi, Gudang, & Stok Hasil Bumi' },
  { nama: 'Wijaya Karya', kodeRekening: 'REK-WK', deskripsi: 'Pabrik Dryer, Mesin Giling, & Teknik' },
  { nama: 'Wijaya Transport', kodeRekening: 'REK-WT', deskripsi: 'Armada Truk, Logistik & Pengiriman' },
  { nama: 'CV Wijaya Agro', kodeRekening: 'REK-CVA', deskripsi: 'Perdagangan Pupuk & Kios Saprotan' },
  { nama: 'PT Wijaya Agro Perkasa', kodeRekening: 'REK-WAP', deskripsi: 'Pabrik Beras Induk & Pengolahan' },
  { nama: 'Okussa', kodeRekening: 'REK-OKU', deskripsi: 'Beras Premium Kemasan & Retail' },
];

export const ProsesGajiModal: React.FC<ProsesGajiModalProps> = ({
  karyawan: propKaryawan,
  allKaryawan = [],
  rekeningList,
  initialDivisi,
  onClose,
  onSuccess,
}) => {
  // If propKaryawan is null, pick the first active employee from allKaryawan
  const [selectedKaryawanId, setSelectedKaryawanId] = useState<string>(
    propKaryawan?.id || allKaryawan.find((k) => k.status === 'AKTIF')?.id || ''
  );

  const activeKaryawan =
    (allKaryawan.length > 0
      ? allKaryawan.find((k) => k.id === selectedKaryawanId)
      : propKaryawan) || propKaryawan;

  // Form states (Murni Harian per Hari Kerja — Hari Tanpa Input = Tidak Masuk)
  const todayStr = new Date().toISOString().split('T')[0];
  const [tanggalKerja, setTanggalKerja] = useState<string>(todayStr);
  const tipeGaji = 'HARIAN' as const;
  const [divisi, setDivisi] = useState<NamaDivisi | string>(initialDivisi || 'Gudang Wijaya Agro');

  // Nominal gaji harian manual
  const [gajiNominal, setGajiNominal] = useState<number>(120000);
  const [bonus, setBonus] = useState<number>(0);

  // Default month name in Indonesian
  const currentMonthYear = new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const [periodeBulan, setPeriodeBulan] = useState(currentMonthYear);
  const [persentasePilihan, setPersentasePilihan] = useState<number>(0); // Default 0 for daily, or user can choose to deduct
  const [nominalKustom, setNominalKustom] = useState<number>(0);
  const [metodePembayaran, setMetodePembayaran] = useState<'TUNAI' | 'TRANSFER' | 'SINKRON'>('TUNAI');

  const [rekeningSumber, setRekeningSumber] = useState<string>('KAS01');
  const [modeAlokasiGaji, setModeAlokasiGaji] = useState<'AMBIL_SEMUA' | 'SEBAGIAN_TITIP' | 'TITIP_SEMUA'>('AMBIL_SEMUA');
  const [nominalAmbilSebagian, setNominalAmbilSebagian] = useState<number>(0);
  const [keterangan, setKeterangan] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!activeKaryawan) return null;

  const validRekening = rekeningList.filter(
    (r) =>
      r.status === 'AKTIF' &&
      !r.isVirtual &&
      r.kategori !== 'VIRTUAL_SISTEM' &&
      r.kategori !== 'OPERASIONAL_DIVISI' &&
      r.kode !== 'BON01' &&
      r.kode !== 'TIT01' &&
      r.kode !== 'SINKRON' &&
      (!r.kode.startsWith('REK-') ||
        Boolean(r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN' || r.isRekeningTitip || r.kategori === 'REKENING_TITIP'))
  );

  const totalBon = activeKaryawan.totalKasbonAktif || 0;
  const tunjangan = 0;
  const upahPokok = Number(gajiNominal) || 0;
  const lemburBonus = Number(bonus) || 0;
  const gajiKotor = upahPokok + tunjangan + lemburBonus;

  // Calculate actual deduction
  let potonganKasbon = 0;
  if (totalBon > 0) {
    if (persentasePilihan === -1) {
      potonganKasbon = Math.min(Number(nominalKustom) || 0, totalBon, gajiKotor);
    } else if (persentasePilihan > 0) {
      const calc = Math.round((totalBon * persentasePilihan) / 100);
      potonganKasbon = Math.min(calc, totalBon, gajiKotor);
    }
  }

  const sisaKasbonAkhir = Math.max(0, totalBon - potonganKasbon);
  const hakGajiBersih = Math.max(0, gajiKotor - potonganKasbon);
  const nominalDititipkan =
    hakGajiBersih <= 0
      ? 0
      : modeAlokasiGaji === 'TITIP_SEMUA'
      ? hakGajiBersih
      : modeAlokasiGaji === 'SEBAGIAN_TITIP'
      ? Math.max(
          0,
          hakGajiBersih - Math.min(Math.max(0, Math.round(nominalAmbilSebagian || 0)), hakGajiBersih)
        )
      : 0;
  const gajiBersih = Math.max(0, hakGajiBersih - nominalDititipkan);

  const isSinkronMode = metodePembayaran === 'SINKRON' || rekeningSumber === 'SINKRON';
  const selectedRek = isSinkronMode
    ? undefined
    : rekeningList.find((r) => r.kode === rekeningSumber);
  const isRekBolehMinus = isRekeningBolehMinus(selectedRek);
  const saldoCukup =
    isSinkronMode || gajiBersih === 0
      ? true
      : selectedRek
      ? isRekBolehMinus || selectedRek.saldoSaatIni >= gajiBersih
      : false;

  const formatRupiah = (val: number) => {
    return 'Rp ' + Number(val || 0).toLocaleString('id-ID');
  };

  const handlePilihPersentase = (persen: number) => {
    setPersentasePilihan(persen);
    if (persen === 100) {
      setNominalKustom(Math.min(totalBon, gajiKotor));
    } else if (persen === 50) {
      setNominalKustom(Math.min(Math.round(totalBon * 0.5), gajiKotor));
    } else if (persen === 25) {
      setNominalKustom(Math.min(Math.round(totalBon * 0.25), gajiKotor));
    } else if (persen === 0) {
      setNominalKustom(0);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (upahPokok < 0 || lemburBonus < 0) {
      setErrorMsg('Nominal upah/gaji tidak boleh bernilai negatif');
      return;
    }

    if (!isSinkronMode) {
      if (!rekeningSumber) {
        setErrorMsg('Pilih rekening sumber pembayaran upah.');
        return;
      }

      if (!selectedRek) {
        setErrorMsg('Rekening pembayaran tidak valid.');
        return;
      }

      if (!saldoCukup) {
        setErrorMsg(
          `Saldo ${selectedRek.nama} (${formatRupiah(
            selectedRek.saldoSaatIni
          )}) tidak mencukupi untuk membayar gaji bersih ${formatRupiah(gajiBersih)}.`
        );
        return;
      }
    }

    // Convert YYYY-MM-DD to DD/MM/YYYY
    const [y, m, d] = tanggalKerja.split('-');
    const formattedTanggalKerja = `${d}/${m}/${y}`;
    const divLabel = isTanpaDivisi(divisi) ? 'Tanpa Divisi' : divisi;

    setSubmitting(true);
    try {
      const res = await api.processPenggajian({
        idKaryawan: activeKaryawan.id,
        divisi,
        tipeGaji,
        tanggalKerja: formattedTanggalKerja,
        periodeBulan:
          tipeGaji === 'HARIAN'
            ? `Harian - ${formattedTanggalKerja}`
            : periodeBulan || `Bulan ${m}/${y}`,
        gajiNominal: upahPokok,
        bonus: lemburBonus,
        persentasePotongKasbon:
          persentasePilihan === -1
            ? Math.round((potonganKasbon / (totalBon || 1)) * 100)
            : persentasePilihan,
        nominalPotongKustom: persentasePilihan === -1 ? nominalKustom : undefined,
        nominalDititipkan: nominalDititipkan > 0 ? nominalDititipkan : 0,
        metodePembayaran: isSinkronMode ? 'SINKRON' : metodePembayaran,
        rekeningSumber: isSinkronMode ? 'SINKRON' : rekeningSumber,
        keterangan:
          keterangan ||
          `Upah ${tipeGaji === 'HARIAN' ? 'Harian' : 'Bulanan'} [${divLabel}] ${activeKaryawan.nama} (${formattedTanggalKerja})${
            nominalDititipkan > 0 ? ` · Dititipkan ${formatRupiah(nominalDititipkan)}` : ''
          }`,
      });

      onSuccess(res);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses penggajian');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-zinc-900 border border-zinc-700 w-full max-w-2xl rounded-xl shadow-2xl overflow-hidden text-zinc-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 bg-zinc-800 border-b border-zinc-700 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-2 bg-emerald-950 border border-emerald-700 text-emerald-400 rounded-lg">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-zinc-100 flex items-center space-x-2">
                <span>Input Gaji per Hari Kerja Karyawan</span>
              </h2>
              <p className="text-[11px] text-zinc-400">
                Gaji dihitung per hari kerja yang di-input. Hari tanpa input gaji otomatis terhitung Tidak Masuk.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-1 rounded-md hover:bg-zinc-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-950/80 border border-rose-700 text-rose-300 rounded-lg flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Karyawan Selector */}
          <div>
            <label className="block text-[11px] font-medium text-zinc-300 mb-1">
              Pilih Karyawan Penerima Upah:
            </label>
            {allKaryawan && allKaryawan.length > 0 ? (
              <select
                value={selectedKaryawanId}
                onChange={(e) => setSelectedKaryawanId(e.target.value)}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 font-semibold focus:outline-hidden focus:border-emerald-500"
              >
                {allKaryawan
                  .filter((k) => k.status === 'AKTIF')
                  .map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama} ({k.nik}) - {k.jabatan} [{k.departemen}] {k.totalKasbonAktif > 0 ? `• Ada Bon: ${formatRupiah(k.totalKasbonAktif)}` : '• Bebas Bon'}
                    </option>
                  ))}
              </select>
            ) : (
              <div className="bg-zinc-800/80 p-3 rounded-lg border border-zinc-700 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-900/80 text-emerald-200 border border-emerald-600 flex items-center justify-center font-bold text-sm">
                    {activeKaryawan.nama.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <span className="font-bold text-sm text-zinc-100">{activeKaryawan.nama}</span>
                    <p className="text-[11px] text-zinc-400">
                      {activeKaryawan.nik} • {activeKaryawan.jabatan}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Penugasan Divisi Hari Ini & Tanggal Kerja */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-amber-400 mb-1 flex items-center space-x-1">
                <Building2 className="w-3.5 h-3.5 inline text-amber-400" />
                <span>Divisi Penugasan Hari Ini:</span>
              </label>
              <select
                value={divisi}
                onChange={(e) => setDivisi(e.target.value)}
                className="w-full bg-zinc-800 border border-amber-600/70 rounded-lg px-3 py-2 text-amber-200 font-bold focus:outline-hidden focus:border-amber-400"
              >
                {DIVISI_OPTIONS.map((d) => (
                  <option key={d.nama} value={d.nama}>
                    {d.nama} ({d.kodeRekening})
                  </option>
                ))}
                <option value={TANPA_DIVISI_VALUE}>
                  ⊘ Tanpa Divisi (Tidak Masuk Arus Kas Divisi)
                </option>
              </select>
              <span className="block text-[10px] text-zinc-400 mt-1">
                {isTanpaDivisi(divisi)
                  ? 'Tidak masuk arus kas divisi mana pun'
                  : DIVISI_OPTIONS.find((d) => d.nama === divisi)?.deskripsi}
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-300 mb-1 flex items-center space-x-1">
                <Calendar className="w-3.5 h-3.5 inline text-zinc-400" />
                <span>Tanggal Bekerja:</span>
              </label>
              <input
                type="date"
                value={tanggalKerja}
                onChange={(e) => setTanggalKerja(e.target.value)}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 font-mono focus:outline-hidden focus:border-emerald-500"
                required
              />
              <span className="block text-[10px] text-zinc-500 mt-1">
                Karyawan dapat dipindah ke divisi lain setiap harinya
              </span>
            </div>
          </div>

          {/* Input Nominal Upah Manual & Lembur */}
          <div className="bg-zinc-950/70 p-3.5 rounded-lg border border-zinc-800 space-y-3">
            <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block">
              1. Rincian Nominal Upah (Input Manual Kasir)
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                  Nominal {tipeGaji === 'HARIAN' ? 'Upah Harian' : 'Gaji Pokok'} (Rp):
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={gajiNominal}
                  onChange={(e) => setGajiNominal(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="Contoh: 120000 (atau 0 untuk Libur/Sakit)"
                  className="w-full bg-zinc-800 border border-emerald-600/70 rounded-md px-3 py-2 text-zinc-100 text-sm font-mono font-bold focus:outline-hidden focus:border-emerald-400"
                />
                {/* Preset tombol cepat upah harian */}
                {tipeGaji === 'HARIAN' && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {[0, 100000, 120000, 135000, 150000, 175000, 200000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGajiNominal(preset)}
                        className={`text-[9px] px-1.5 py-0.5 rounded border transition-colors ${
                          gajiNominal === preset
                            ? 'bg-emerald-900 text-emerald-200 border-emerald-500 font-bold'
                            : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      >
                        {preset === 0 ? 'Rp 0 (Libur/Sakit)' : formatRupiah(preset)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                  Bonus / Uang Makan / Lembur (Rp):
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={bonus || ''}
                  onChange={(e) => setBonus(Math.max(0, Number(e.target.value)))}
                  placeholder="0"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-2 text-zinc-100 text-sm font-mono focus:outline-hidden focus:border-emerald-500"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {[0, 15000, 25000, 50000, 75000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBonus(preset)}
                      className={`text-[9px] px-1.5 py-0.5 rounded border transition-colors ${
                        bonus === preset
                          ? 'bg-amber-900 text-amber-200 border-amber-500 font-bold'
                          : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
                      }`}
                    >
                      {preset === 0 ? 'Tanpa Lembur' : `+${formatRupiah(preset)}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-2 bg-zinc-900 rounded border border-zinc-800 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Total Upah Kotor Hari Ini:</span>
              <span className="font-mono font-bold text-emerald-400 text-sm">
                {formatRupiah(gajiKotor)}
              </span>
            </div>
          </div>

          {/* Section: Status Kasbon & Pilihan Pemotongan */}
          <div className="bg-zinc-950/60 p-3 rounded-lg border border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-400 uppercase tracking-wider">
                2. Pemotongan Kasbon Karyawan
              </span>
              <span className="text-[11px] font-mono text-zinc-300">
                Total Kasbon: <strong className={totalBon > 0 ? 'text-rose-400' : 'text-emerald-400'}>{formatRupiah(totalBon)}</strong>
              </span>
            </div>

            {totalBon > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center space-x-3 text-[10px] text-zinc-400 bg-zinc-900/90 px-2.5 py-1.5 rounded border border-zinc-800">
                  <span>• Kasbon Uang: <strong className="text-zinc-200">{formatRupiah(activeKaryawan.kasbonUang)}</strong></span>
                  <span>• Kasbon Barang: <strong className="text-zinc-200">{formatRupiah(activeKaryawan.kasbonBarang)}</strong></span>
                </div>

                <label className="block text-[11px] font-medium text-zinc-300">
                  Pilih Skema Potong Bon Hari Ini:
                </label>
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePilihPersentase(0)}
                    className={`py-1.5 px-2 rounded-md font-semibold text-center border transition-colors ${
                      persentasePilihan === 0
                        ? 'bg-emerald-900 text-white border-emerald-500 shadow-xs'
                        : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                    }`}
                  >
                    0% (Jangan Potong)
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePilihPersentase(25)}
                    className={`py-1.5 px-2 rounded-md font-semibold text-center border transition-colors ${
                      persentasePilihan === 25
                        ? 'bg-rose-900 text-white border-rose-500 shadow-xs'
                        : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                    }`}
                  >
                    25%
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePilihPersentase(50)}
                    className={`py-1.5 px-2 rounded-md font-semibold text-center border transition-colors ${
                      persentasePilihan === 50
                        ? 'bg-rose-900 text-white border-rose-500 shadow-xs'
                        : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                    }`}
                  >
                    50%
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePilihPersentase(100)}
                    className={`py-1.5 px-2 rounded-md font-semibold text-center border transition-colors ${
                      persentasePilihan === 100
                        ? 'bg-rose-900 text-white border-rose-500 shadow-xs'
                        : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                    }`}
                  >
                    100% (Lunas)
                  </button>
                </div>

                {/* Nominal Input Kustom */}
                <div className="pt-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-zinc-400">Atau tentukan nominal potong kustom:</span>
                    <button
                      type="button"
                      onClick={() => setPersentasePilihan(-1)}
                      className="text-[10px] text-sky-400 hover:underline font-medium"
                    >
                      Aktifkan Nominal Bebas
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={Math.min(totalBon, gajiKotor)}
                    value={persentasePilihan === -1 ? nominalKustom || '' : potonganKasbon}
                    onChange={(e) => {
                      setPersentasePilihan(-1);
                      setNominalKustom(Math.max(0, Number(e.target.value) || 0));
                    }}
                    placeholder="Nominal potong bon hari ini"
                    className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-1.5 text-zinc-100 font-mono focus:outline-hidden focus:border-rose-500"
                  />
                </div>

                <div className="p-2 bg-rose-950/30 border border-rose-900/50 rounded flex items-center justify-between text-[11px]">
                  <div>
                    <span className="text-zinc-400">Kasbon yang Dipotong:</span>
                    <span className="font-mono font-bold text-rose-400 ml-1">
                      -{formatRupiah(potonganKasbon)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400">Sisa Kasbon Setelah Gaji:</span>
                    <span className="font-mono font-bold text-zinc-200 ml-1">
                      {formatRupiah(sisaKasbonAkhir)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-2.5 bg-emerald-950/30 border border-emerald-900/50 rounded-lg flex items-center space-x-2 text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Karyawan ini bebas kasbon. Upah dibayarkan 100% tanpa potongan.</span>
              </div>
            )}
          </div>

          {/* Section 3: Opsi Pengambilan Cash / Transfer & Titipan Sisa Gaji */}
          <div className="bg-amber-950/30 p-3.5 rounded-lg border border-amber-700/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                <PiggyBank className="w-3.5 h-3.5 text-amber-400" />
                <span>3. Opsi Pengambilan &amp; Titip Gaji Karyawan</span>
              </span>
              <span className="text-[11px] font-mono text-zinc-200">
                Hak Gaji Bersih: <strong className="text-amber-300">{formatRupiah(hakGajiBersih)}</strong>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setModeAlokasiGaji('AMBIL_SEMUA');
                  setNominalAmbilSebagian(hakGajiBersih);
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                  modeAlokasiGaji === 'AMBIL_SEMUA'
                    ? 'bg-emerald-700 text-white border-emerald-500'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                }`}
              >
                Ambil Semua (100%)
              </button>
              <button
                type="button"
                onClick={() => {
                  setModeAlokasiGaji('SEBAGIAN_TITIP');
                  if (nominalAmbilSebagian <= 0 || nominalAmbilSebagian >= hakGajiBersih) {
                    setNominalAmbilSebagian(
                      hakGajiBersih >= 100000 ? 100000 : Math.floor(hakGajiBersih / 2)
                    );
                  }
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                  modeAlokasiGaji === 'SEBAGIAN_TITIP'
                    ? 'bg-amber-600 text-zinc-950 border-amber-400'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                }`}
              >
                Ambil + Titip Sisa
              </button>
              <button
                type="button"
                onClick={() => {
                  setModeAlokasiGaji('TITIP_SEMUA');
                  setNominalAmbilSebagian(0);
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                  modeAlokasiGaji === 'TITIP_SEMUA'
                    ? 'bg-amber-500 text-zinc-950 border-amber-300'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                }`}
              >
                Titipkan 100%
              </button>
            </div>

            {modeAlokasiGaji === 'SEBAGIAN_TITIP' && hakGajiBersih > 0 && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] text-zinc-300 mb-1">
                    Diambil Cash / Transfer Sekarang (Rp):
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={hakGajiBersih}
                    step="any"
                    value={gajiBersih}
                    onChange={(e) => {
                      const v = Math.min(Math.max(0, Math.round(Number(e.target.value) || 0)), hakGajiBersih);
                      setNominalAmbilSebagian(v);
                    }}
                    className="w-full bg-zinc-800 border border-emerald-600/80 rounded-md px-3 py-1.5 text-emerald-300 font-mono font-bold focus:outline-hidden focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-300 mb-1">
                    Dititipkan ke Saldo Titip Gaji (Rp):
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={hakGajiBersih}
                    step="any"
                    value={nominalDititipkan}
                    onChange={(e) => {
                      const t = Math.min(Math.max(0, Math.round(Number(e.target.value) || 0)), hakGajiBersih);
                      setNominalAmbilSebagian(Math.max(0, hakGajiBersih - t));
                    }}
                    className="w-full bg-zinc-800 border border-amber-500/80 rounded-md px-3 py-1.5 text-amber-300 font-mono font-bold focus:outline-hidden focus:border-amber-400"
                  />
                </div>
              </div>
            )}

            {nominalDititipkan > 0 && (
              <div className="p-2 bg-zinc-900/90 border border-amber-800/70 rounded flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-amber-300 font-semibold">
                  Masuk Saldo Titip Gaji (TIT01): <strong className="font-mono">{formatRupiah(nominalDititipkan)}</strong>
                </span>
                <span className="text-emerald-400 font-semibold">
                  Cash / TF Keluar: <strong className="font-mono">{formatRupiah(gajiBersih)}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Rekening Pembayaran Khusus Divisi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                Rekening Kas / Bank Pembayar:
              </label>
              <RekeningColorPicker
                value={rekeningSumber}
                onChange={setRekeningSumber}
                accounts={validRekening}
                extraOptions={[
                  {
                    value: 'SINKRON',
                    code: 'SINKRON',
                    label: 'SINKRON — Non-Kas',
                    subtitle: 'Rp 0 Uang Riil Keluar',
                  },
                ]}
                compact
              />
              {isSinkronMode ? (
                <span className="block text-[10px] mt-1 font-mono text-cyan-400 font-semibold">
                  Metode SINKRON: Rp 0 uang kas keluar (tidak menggerakkan uang riil)
                </span>
              ) : (
                selectedRek && (
                  <span
                    className={`block text-[10px] mt-1 font-mono ${
                      !saldoCukup
                        ? 'text-rose-400 font-bold'
                        : isRekBolehMinus && selectedRek.saldoSaatIni < gajiBersih
                        ? 'text-amber-300 font-bold'
                        : 'text-emerald-400'
                    }`}
                  >
                    Saldo kas: {formatRupiah(selectedRek.saldoSaatIni)}{' '}
                    {!saldoCukup
                      ? '(TIDAK MENCUKUPI)'
                      : isRekBolehMinus && selectedRek.saldoSaatIni < gajiBersih
                      ? '(Mode Audit: Boleh Minus)'
                      : '(Mencukupi)'}
                  </span>
                )
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                Metode Pembayaran:
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMetodePembayaran('TUNAI');
                    setRekeningSumber('KAS01');
                  }}
                  className={`py-2 rounded-md font-semibold text-xs border transition-colors ${
                    metodePembayaran === 'TUNAI' && !isSinkronMode
                      ? 'bg-emerald-800 text-white border-emerald-500'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
                  }`}
                >
                  Tunai
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMetodePembayaran('TRANSFER');
                    const firstBank = validRekening.find((r) => r.kode !== 'KAS01');
                    setRekeningSumber(firstBank?.kode || 'KAS01');
                  }}
                  className={`py-2 rounded-md font-semibold text-xs border transition-colors ${
                    metodePembayaran === 'TRANSFER' && !isSinkronMode
                      ? 'bg-emerald-800 text-white border-emerald-500'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
                  }`}
                >
                  Transfer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMetodePembayaran('SINKRON');
                    setRekeningSumber('SINKRON');
                  }}
                  className={`py-2 rounded-md font-semibold text-xs border transition-colors ${
                    isSinkronMode
                      ? 'bg-cyan-800 text-white border-cyan-500'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
                  }`}
                >
                  Sinkron (Non-Kas)
                </button>
              </div>
            </div>
          </div>

          {/* Catatan / Keterangan */}
          <div>
            <label className="block text-[11px] font-medium text-zinc-300 mb-1">
              Catatan Tugas / Keterangan (Opsional):
            </label>
            <input
              type="text"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder={`Contoh: Bongkar muat 2 truk jagung di ${isTanpaDivisi(divisi) ? 'Gudang' : divisi}`}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-md px-3 py-1.5 text-zinc-100 text-xs focus:outline-hidden focus:border-emerald-500"
            />
          </div>

          {/* Grand Summary Banner (Take Home Pay) */}
          <div className="bg-emerald-950 border border-emerald-600/80 p-4 rounded-xl flex items-center justify-between shadow-lg">
            <div>
              <span className="text-[10px] font-bold tracking-wider uppercase text-emerald-400 block">
                {nominalDititipkan > 0
                  ? 'UANG DIAMBIL CASH / TRANSFER SEKARANG'
                  : 'UPAH BERSIH YANG DIBAYARKAN (TAKE HOME PAY)'}
              </span>
              <p className="text-[11px] text-zinc-300 mt-0.5">
                Upah Kotor {formatRupiah(gajiKotor)}
                {potonganKasbon > 0 && ` - Potong Kasbon ${formatRupiah(potonganKasbon)}`}
                {nominalDititipkan > 0 && ` - Dititipkan ${formatRupiah(nominalDititipkan)}`}
              </p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black font-mono text-emerald-300 tracking-tight block">
                {formatRupiah(gajiBersih)}
              </span>
              <span className="text-[10px] text-emerald-400 font-semibold">
                {nominalDititipkan > 0
                  ? `Titip Gaji: ${formatRupiah(nominalDititipkan)} · ${isTanpaDivisi(divisi) ? 'Tanpa Divisi' : divisi}`
                  : `Divisi: ${isTanpaDivisi(divisi) ? 'Tanpa Divisi' : divisi}`}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end space-x-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg font-medium text-xs transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || !saldoCukup}
              className={`px-5 py-2 rounded-lg font-bold text-xs text-white shadow-md transition-colors flex items-center space-x-2 ${
                submitting || !saldoCukup
                  ? 'bg-zinc-700 text-zinc-400 cursor-not-allowed'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>{submitting ? 'Memproses Upah...' : 'Proses & Cetak Slip Upah'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
