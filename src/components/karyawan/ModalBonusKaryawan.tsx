import React, { useEffect, useMemo, useState } from 'react';
import {
  Gift,
  X,
  Search,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Banknote,
  ArrowRightLeft,
  Layers,
} from 'lucide-react';
import { api, KaryawanWithBon } from '../../api/client.ts';
import { Rekening, TransaksiPenggajian } from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';

interface ModalBonusKaryawanProps {
  isOpen: boolean;
  onClose: () => void;
  karyawanList: KaryawanWithBon[];
  rekeningList: Rekening[];
  defaultKaryawanId?: string;
  onSuccess: (slip: TransaksiPenggajian) => void;
}

const JENIS_BONUS_PRESETS = [
  'Bonus Kinerja',
  'Bonus Apps / Proyek',
  'Bonus Target',
  'THR / Insentif',
  'Bonus Lembur Khusus',
];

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

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isoToDmy(iso: string): string {
  const parts = String(iso || '').split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return iso;
}

export const ModalBonusKaryawan: React.FC<ModalBonusKaryawanProps> = ({
  isOpen,
  onClose,
  karyawanList,
  rekeningList,
  defaultKaryawanId,
  onSuccess,
}) => {
  const now = new Date();
  const defaultPeriode = `${NAMA_BULAN[now.getMonth()]} ${now.getFullYear()}`;

  const [searchKry, setSearchKry] = useState('');
  const [selectedKryId, setSelectedKryId] = useState('');
  const [tanggalIso, setTanggalIso] = useState(getTodayIso());
  const [periodeBulan, setPeriodeBulan] = useState(defaultPeriode);
  const [jenisBonus, setJenisBonus] = useState('Bonus Kinerja');
  const [nominalBonus, setNominalBonus] = useState<string>('');
  const [keterangan, setKeterangan] = useState('');

  // Mode pembayaran: SINGLE (Tunai / Transfer via RekeningColorPicker) atau SPLIT (Cash + Transfer)
  const [modeBayar, setModeBayar] = useState<'SINGLE' | 'SPLIT'>('SINGLE');
  const [rekeningSumber, setRekeningSumber] = useState('KAS01');
  const [nominalTunaiSplit, setNominalTunaiSplit] = useState<string>('');
  const [rekeningTransferSplit, setRekeningTransferSplit] = useState<string>('');

  // Opsional potong bon (default 0 / tidak dipotong)
  const [pakaiPotongBon, setPakaiPotongBon] = useState(false);
  const [nominalPotongBon, setNominalPotongBon] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const playableAccounts = useMemo(
    () =>
      rekeningList.filter(
        (r) =>
          !r.isVirtual &&
          r.kategori !== 'OPERASIONAL_DIVISI' &&
          r.kode !== 'BON01' &&
          r.kode !== 'TIT01' &&
          r.kode !== 'SINKRON'
      ),
    [rekeningList]
  );

  const bankOnlyAccounts = useMemo(
    () =>
      playableAccounts.filter((r) => {
        const k = r.kode.toUpperCase();
        const n = (r.nama || '').toUpperCase();
        return k !== 'KAS01' && k !== 'BRK01' && !n.includes('KAS UTAMA') && !n.includes('BERANGKAS');
      }),
    [playableAccounts]
  );

  const periodOptions = useMemo(() => {
    const opts: string[] = [];
    const baseYear = now.getFullYear();
    for (let offset = -3; offset <= 3; offset++) {
      const d = new Date(baseYear, now.getMonth() + offset, 1);
      opts.push(`${NAMA_BULAN[d.getMonth()]} ${d.getFullYear()}`);
    }
    return opts;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSearchKry('');
    setSelectedKryId(defaultKaryawanId || karyawanList[0]?.id || '');
    setTanggalIso(getTodayIso());
    setPeriodeBulan(defaultPeriode);
    setJenisBonus('Bonus Kinerja');
    setNominalBonus('');
    setKeterangan('');
    setModeBayar('SINGLE');
    setRekeningSumber('KAS01');
    setNominalTunaiSplit('');
    setRekeningTransferSplit(bankOnlyAccounts[0]?.kode || '');
    setPakaiPotongBon(false);
    setNominalPotongBon('');
    setErrorMsg('');
  }, [isOpen, defaultKaryawanId]);

  const filteredKaryawan = useMemo(() => {
    const q = searchKry.trim().toLowerCase();
    const activeList = karyawanList.filter((k) => k.status !== 'NONAKTIF');
    if (!q) return activeList;
    return activeList.filter((k) =>
      `${k.nama} ${k.nik} ${k.divisi || ''} ${k.jabatan || ''}`.toLowerCase().includes(q)
    );
  }, [karyawanList, searchKry]);

  const selectedKry = useMemo(
    () => karyawanList.find((k) => k.id === selectedKryId) || null,
    [karyawanList, selectedKryId]
  );

  const parsedBonus = Math.max(0, Math.round(Number(nominalBonus.replace(/[^\d]/g, '')) || 0));
  const activeBon = Math.max(0, Number(selectedKry?.totalKasbonAktif) || 0);
  const parsedPotongBon = pakaiPotongBon
    ? Math.min(
        Math.max(0, Math.round(Number(nominalPotongBon.replace(/[^\d]/g, '')) || 0)),
        activeBon,
        parsedBonus
      )
    : 0;
  const bonusBersih = Math.max(0, parsedBonus - parsedPotongBon);

  const parsedSplitTunai = Math.min(
    bonusBersih,
    Math.max(0, Math.round(Number(nominalTunaiSplit.replace(/[^\d]/g, '')) || 0))
  );
  const parsedSplitTransfer = Math.max(0, bonusBersih - parsedSplitTunai);

  if (!isOpen) return null;

  const selectedRekObj = playableAccounts.find((r) => r.kode === rekeningSumber);
  const selectedRekUpper = (rekeningSumber || '').toUpperCase();
  const selectedRekNameUpper = (selectedRekObj?.nama || '').toUpperCase();
  const resolvedSingleMetode: 'TUNAI' | 'TRANSFER' =
    selectedRekUpper === 'KAS01' ||
    selectedRekUpper === 'BRK01' ||
    selectedRekNameUpper.includes('KAS UTAMA') ||
    selectedRekNameUpper.includes('BERANGKAS')
      ? 'TUNAI'
      : 'TRANSFER';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedKry) {
      setErrorMsg('Pilih karyawan penerima bonus terlebih dahulu.');
      return;
    }
    if (parsedBonus <= 0) {
      setErrorMsg('Masukkan nominal bonus lebih dari Rp 0.');
      return;
    }
    if (!jenisBonus.trim()) {
      setErrorMsg('Jenis / nama bonus wajib diisi.');
      return;
    }
    if (modeBayar === 'SPLIT' && bonusBersih > 0) {
      if (parsedSplitTunai <= 0 || parsedSplitTransfer <= 0) {
        setErrorMsg('Untuk pembayaran Split, porsi Tunai dan Transfer masing-masing harus lebih dari Rp 0.');
        return;
      }
      if (!rekeningTransferSplit) {
        setErrorMsg('Pilih rekening bank untuk porsi Transfer.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const slip = await api.createBonusKaryawan({
        idKaryawan: selectedKry.id,
        divisi: selectedKry.divisi || selectedKry.departemen || 'Gudang Wijaya Agro',
        tanggalBayar: isoToDmy(tanggalIso),
        periodeBulan,
        jenisBonus: jenisBonus.trim(),
        nominalBonus: parsedBonus,
        nominalPotongKasbon: parsedPotongBon,
        metodePembayaran: modeBayar === 'SPLIT' ? 'SPLIT' : resolvedSingleMetode,
        rekeningSumber: modeBayar === 'SPLIT' ? 'KAS01' : rekeningSumber,
        ...(modeBayar === 'SPLIT'
          ? {
              nominalTunai: parsedSplitTunai,
              rekeningSumberTunai: 'KAS01',
              nominalTransfer: parsedSplitTransfer,
              rekeningSumberTransfer: rekeningTransferSplit,
            }
          : {}),
        keterangan: keterangan.trim() || undefined,
      });
      onSuccess(slip);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan bonus karyawan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-zinc-900 border border-zinc-700 w-full max-w-xl rounded-xl shadow-2xl overflow-hidden text-zinc-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gift className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-zinc-100">Catat &amp; Cairkan Bonus Karyawan</h2>
              <p className="text-[11px] text-zinc-400">
                Bonus kinerja, proyek/apps, THR, atau insentif khusus di luar gaji pokok bulanan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
            aria-label="Tutup modal bonus"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-950/70 border border-rose-700/70 text-rose-200 text-xs">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Pilih Karyawan */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-300">
              Karyawan Penerima Bonus
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchKry}
                onChange={(e) => setSearchKry(e.target.value)}
                placeholder="Cari nama atau NIK karyawan..."
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 mb-1.5"
              />
            </div>
            <select
              value={selectedKryId}
              onChange={(e) => {
                setSelectedKryId(e.target.value);
                setPakaiPotongBon(false);
                setNominalPotongBon('');
              }}
              className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
              required
            >
              <option value="">-- Pilih Karyawan --</option>
              {filteredKaryawan.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama} ({k.nik}) — {k.divisi || k.departemen || 'Gudang Wijaya Agro'}
                  {(k.totalKasbonAktif || 0) > 0 ? ` · Bon: ${formatRupiah(k.totalKasbonAktif || 0)}` : ''}
                </option>
              ))}
            </select>
            {selectedKry && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-400 pt-0.5">
                <span className="text-zinc-200 font-medium">{selectedKry.jabatan}</span>
                <span>·</span>
                <span>{selectedKry.divisi || selectedKry.departemen}</span>
                {activeBon > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-rose-400 font-mono tabular-nums">
                      Kasbon Aktif: {formatRupiah(activeBon)}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Jenis Bonus */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-300">Jenis / Kategori Bonus</label>
            <div className="flex flex-wrap gap-1.5">
              {JENIS_BONUS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setJenisBonus(preset)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    jenisBonus === preset
                      ? 'bg-amber-500 text-zinc-950 font-bold'
                      : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={jenisBonus}
              onChange={(e) => setJenisBonus(e.target.value)}
              placeholder="Atau ketik jenis bonus lain..."
              className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              required
            />
          </div>

          {/* Tanggal & Periode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-zinc-300">
                Tanggal Pencairan
              </label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={tanggalIso}
                  onChange={(e) => setTanggalIso(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg pl-8 pr-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-amber-500 font-mono"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-zinc-300">
                Periode Bulan Rekap
              </label>
              <select
                value={periodeBulan}
                onChange={(e) => setPeriodeBulan(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
              >
                {periodOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Nominal Bonus */}
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-zinc-300">Nominal Bonus (Rp)</label>
            <input
              type="text"
              inputMode="numeric"
              value={parsedBonus > 0 ? parsedBonus.toLocaleString('id-ID') : ''}
              onChange={(e) => setNominalBonus(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="Contoh: 500.000 atau 3.500.000"
              className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono font-bold tabular-nums text-amber-300 placeholder-zinc-600 focus:outline-none focus:border-amber-500"
              required
            />
          </div>

          {/* Opsional Potong Kasbon */}
          {activeBon > 0 && parsedBonus > 0 && (
            <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-medium text-zinc-300">
                  Potong Kasbon Karyawan dari Bonus? (Opsional)
                </span>
                <input
                  type="checkbox"
                  checked={pakaiPotongBon}
                  onChange={(e) => {
                    setPakaiPotongBon(e.target.checked);
                    if (!e.target.checked) setNominalPotongBon('');
                  }}
                  className="accent-amber-500 w-4 h-4 cursor-pointer"
                />
              </label>
              {pakaiPotongBon && (
                <div className="space-y-1.5 pt-1 border-t border-zinc-800">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Sisa Kasbon Aktif: {formatRupiah(activeBon)}</span>
                    <button
                      type="button"
                      onClick={() => setNominalPotongBon(String(Math.min(activeBon, parsedBonus)))}
                      className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                    >
                      Potong Maksimal
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={parsedPotongBon > 0 ? parsedPotongBon.toLocaleString('id-ID') : ''}
                    onChange={(e) => setNominalPotongBon(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="Nominal potong kasbon (Rp)"
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-mono tabular-nums text-rose-300 focus:outline-none focus:border-rose-500"
                  />
                </div>
              )}
            </div>
          )}

          {/* Metode & Sumber Dana */}
          <div className="space-y-2.5 pt-1 border-t border-zinc-800">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-zinc-300">
                Metode &amp; Rekening Sumber Dana
              </label>
              <div className="inline-flex rounded-lg bg-zinc-950 border border-zinc-800 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setModeBayar('SINGLE')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    modeBayar === 'SINGLE'
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Banknote className="w-3 h-3" />
                  <span>Tunai / Transfer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModeBayar('SPLIT')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    modeBayar === 'SPLIT'
                      ? 'bg-sky-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Split Cash + TF</span>
                </button>
              </div>
            </div>

            {modeBayar === 'SINGLE' ? (
              <RekeningColorPicker
                value={rekeningSumber}
                onChange={(kode) => setRekeningSumber(kode)}
                accounts={playableAccounts}
                placeholder="Pilih Kasir atau Bank Transfer..."
                quickPresetMode="PAYMENT"
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-emerald-300">
                    Porsi Cash / Tunai (KAS01)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={parsedSplitTunai > 0 ? parsedSplitTunai.toLocaleString('id-ID') : ''}
                    onChange={(e) => setNominalTunaiSplit(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="Nominal cash (Rp)"
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-emerald-300 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-sky-300">
                    Porsi Transfer Bank (Otomatis)
                  </label>
                  <div className="w-full bg-zinc-900/80 border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono font-bold tabular-nums text-sky-300">
                    {formatRupiah(parsedSplitTransfer)}
                  </div>
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-[11px] font-semibold text-zinc-400">
                    Rekening Bank Transfer
                  </label>
                  <RekeningColorPicker
                    value={rekeningTransferSplit}
                    onChange={(kode) => setRekeningTransferSplit(kode)}
                    accounts={bankOnlyAccounts}
                    placeholder="Pilih rekening bank..."
                    showQuickUtama={false}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Keterangan */}
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-zinc-300">
              Catatan / Keterangan Bonus (Opsional)
            </label>
            <input
              type="text"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="Contoh: Bonus pembuatan aplikasi ERP / target panen bulan ini"
              className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Ringkasan Cair */}
          <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[11px] text-zinc-400">Total Bonus Diterima Karyawan</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-amber-300">
                {formatRupiah(bonusBersih)}
              </div>
            </div>
            <div className="text-right text-[11px] text-zinc-400 space-y-0.5 font-mono tabular-nums">
              <div>Bonus Kotor: {formatRupiah(parsedBonus)}</div>
              {parsedPotongBon > 0 && (
                <div className="text-rose-400">Potong Bon: -{formatRupiah(parsedPotongBon)}</div>
              )}
              <div className="text-zinc-300 font-sans">
                {modeBayar === 'SPLIT'
                  ? `Cash ${formatRupiah(parsedSplitTunai)} + TF ${formatRupiah(parsedSplitTransfer)}`
                  : resolvedSingleMetode === 'TRANSFER'
                  ? `Transfer · ${selectedRekObj?.nama || rekeningSumber}`
                  : `Tunai · ${selectedRekObj?.nama || rekeningSumber}`}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || parsedBonus <= 0 || !selectedKry}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer shadow-sm whitespace-nowrap"
            >
              {submitting ? (
                <span>Menyimpan...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Simpan &amp; Cairkan Bonus</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
