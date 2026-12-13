import React, { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  AlertCircle,
  Info,
  History,
  AlertTriangle,
  Pencil,
} from 'lucide-react';
import {
  Rekening,
  TransaksiTransferRekening,
  isRekeningBolehMinus,
} from '../../server/types.ts';
import { formatRupiah, dmyToIsoInput, normalizeDateToDmy } from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import {
  RekeningColorPicker,
  getRekeningTheme,
  isAnakPerusahaanAcc,
  isRekeningTitipAcc,
} from '../common/RekeningColorPicker.tsx';

interface Props {
  rekeningList: Rekening[];
  transferList: TransaksiTransferRekening[];
  onSuccess: (receipt: ReceiptData) => void;
  onRefresh: () => void;
}

export const TransferRekeningView: React.FC<Props> = ({
  rekeningList,
  transferList,
  onSuccess,
  onRefresh,
}) => {
  // Only real active accounts, exclude virtual accounts BON01 and TIT01
  const validAccounts = rekeningList.filter((r) => !r.isVirtual && r.status === 'AKTIF');

  const defaultSumberKode =
    validAccounts.find((r) => r.kode === 'BRK01')?.kode || validAccounts[0]?.kode || 'KAS01';
  const defaultTujuanKode =
    validAccounts.find((r) => r.kode === 'KAS01' && r.kode !== defaultSumberKode)?.kode ||
    validAccounts.find((r) => r.kode !== defaultSumberKode)?.kode ||
    'BNI01';

  const [rekeningSumber, setRekeningSumber] = useState<string>(defaultSumberKode);
  const [rekeningTujuan, setRekeningTujuan] = useState<string>(defaultTujuanKode);
  const [openPicker, setOpenPicker] = useState<'sumber' | 'tujuan' | null>(null);
  const [nominalInput, setNominalInput] = useState<string>('');
  const [tanggalTransfer, setTanggalTransfer] = useState<string>(dmyToIsoInput());
  const [keterangan, setKeterangan] = useState<string>('');

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [editTxId, setEditTxId] = useState<string | null>(null);

  const nominal = Number(nominalInput) || 0;

  const isAnakPerusahaanAccount = isAnakPerusahaanAcc;
  const isRekeningTitipAccount = isRekeningTitipAcc;

  const sourceObj = validAccounts.find((r) => r.kode === rekeningSumber);
  const destObj = validAccounts.find((r) => r.kode === rekeningTujuan);

  const handleSwapAccounts = () => {
    setOpenPicker(null);
    setRekeningSumber(rekeningTujuan);
    setRekeningTujuan(rekeningSumber);
  };

  const isSourceAnakPerusahaan = isAnakPerusahaanAccount(sourceObj);
  const isDestAnakPerusahaan = isAnakPerusahaanAccount(destObj);
  const isTouchAnakPerusahaan = isSourceAnakPerusahaan || isDestAnakPerusahaan;

  const isSourceTitip = isRekeningTitipAccount(sourceObj);
  const isDestTitip = isRekeningTitipAccount(destObj);
  const isTouchTitip = !isTouchAnakPerusahaan && (isSourceTitip || isDestTitip);

  const isSameAccount = rekeningSumber === rekeningTujuan;
  const isSourceBolehMinus = isRekeningBolehMinus(sourceObj);
  const isBalanceSufficient = sourceObj
    ? isSourceBolehMinus
      ? true
      : sourceObj.saldoSaatIni >= nominal
    : false;

  const handleProcessSubmit = async () => {
    setErrorMsg('');
    if (nominal <= 0) {
      setErrorMsg('Nominal transfer harus lebih dari Rp 0');
      return;
    }
    if (isSameAccount) {
      setErrorMsg('Rekening sumber dan rekening tujuan tidak boleh sama!');
      return;
    }
    if (!sourceObj || !destObj) {
      setErrorMsg('Rekening tidak valid');
      return;
    }
    if (!isBalanceSufficient) {
      setErrorMsg(
        `Saldo ${sourceObj.nama} (${sourceObj.kode}) tidak mencukupi! Saldo: ${formatRupiah(
          sourceObj.saldoSaatIni
        )}, Nominal: ${formatRupiah(nominal)}`
      );
      return;
    }

    setSubmitting(true);
    try {
      const result: TransaksiTransferRekening = await api.processTransferRekening({
        rekeningSumber,
        rekeningTujuan,
        nominal,
        tanggal: tanggalTransfer,
        keterangan,
      });

      setShowConfirmModal(false);
      setNominalInput('');
      setKeterangan('');
      onRefresh();

      const receipt: ReceiptData = {
        title: isTouchAnakPerusahaan
          ? 'BUKTI TRANSAKSI TERPADU ANAK PERUSAHAAN'
          : isTouchTitip
          ? isDestTitip
            ? 'BUKTI PENITIPAN DANA KE REKENING TITIP'
            : 'BUKTI PENGEMBALIAN DANA REKENING TITIP'
          : 'BUKTI TRANSFER ANTAR REKENING',
        subtitle: isTouchAnakPerusahaan
          ? '1 Transaksi Otomatis di Master Rekening & Mitra Anak Perusahaan'
          : isTouchTitip
          ? `Terhubung Otomatis ke Rekening Koran ${
              result.namaKaryawanTerkait || result.namaMitraTerkait || 'Karyawan Pemegang Amanah'
            }`
          : 'Mutasi Dana Internal PT Wijaya Agro',
        nomorTransaksi: result.noTransfer,
        tanggal: result.tanggal,
        jam: result.jam,
        mitra: result.namaKaryawanTerkait || result.namaMitraTerkait || undefined,
        rekening: `${result.rekeningSumber} -> ${result.rekeningTujuan}`,
        kategori: 'TRANSFER_REKENING',
        detailRows: [
          {
            label: 'Jenis Mutasi',
            value: isTouchAnakPerusahaan
              ? '1 TRANSAKSI TERPADU (REKENING & MITRA ANAK PERUSAHAAN)'
              : isTouchTitip
              ? isDestTitip
                ? 'TITIP DANA PERUSAHAAN KE KARYAWAN AMANAH'
                : 'PENGEMBALIAN SISA DANA TITIP KE PERUSAHAAN'
              : 'TRANSFER INTERNAL PERUSAHAAN',
          },
          { label: 'Dari Rekening (Pengirim)', value: `${result.rekeningSumber} (${sourceObj?.nama})` },
          { label: 'Ke Rekening (Penerima)', value: `${result.rekeningTujuan} (${destObj?.nama})` },
          ...(result.namaKaryawanTerkait
            ? [
                {
                  label: 'Tautan Rekening Koran Karyawan',
                  value: `${result.namaKaryawanTerkait} (Audit Terpisah dari Kasbon Pribadi)`,
                },
              ]
            : result.namaMitraTerkait
            ? [{ label: 'Sinkron Buku Mitra', value: `${result.namaMitraTerkait} (Otomatis 1 Transaksi)` }]
            : []),
          { label: 'Status Transaksi', value: result.status, highlight: true },
          { label: 'Nominal Perpindahan Dana', value: result.nominal, isTotal: true },
        ],
        catatan: result.keterangan,
        kasir: 'Otorisasi Kasir / Keuangan',
      };

      onSuccess(receipt);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses transfer rekening');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">Transfer Antar Rekening Perusahaan</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300">
              FITUR BARU E
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400">
            Perpindahan dana kas/bank internal perusahaan secara aman, tercatat di audit log, dan tanpa distorsi laba rugi
          </p>
        </div>
      </div>

      {/* Info Rules Box */}
      <div className="p-4 bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 rounded-xl text-xs text-sky-950 dark:text-sky-200 space-y-1">
        <div className="flex items-center space-x-2 font-bold text-sky-900 dark:text-sky-200">
          <Info className="w-4 h-4 text-sky-700 dark:text-sky-300" />
          <span>Aturan Transfer Antar Rekening &amp; Rekening Anak Perusahaan (DP Parabot):</span>
        </div>
        <ul className="list-disc list-inside space-y-0.5 text-[11px] text-sky-900 dark:text-sky-200 pl-1">
          <li>
            Transfer antar Bank/Kas PT murni pergerakan uang internal tanpa mempengaruhi laba rugi.
          </li>
          <li>
            <strong>Rekening Anak Perusahaan (DP Parabot / REK-DPPARABO):</strong> Jika Bank/Kas Perusahaan melakukan transfer ke <strong>DP Parabot</strong> (misal payment barang toko DP Parabot), otomatis tercatat sebagai <strong>Piutang Anak Perusahaan ke Perusahaan</strong> di Rekening Koran DP Parabot.
          </li>
          <li>
            <strong>Rekening Titip Uang Karyawan (Backup Transaksi PT):</strong> Jika Rekening Perusahaan (misal BCA) menitipkan dana ke Rekening Titip yang terhubung ke Karyawan amanah, dana otomatis teraudit pada Rekening Koran karyawan tersebut (total dititipkan vs sudah dibelanjakan apa saja) tanpa mencampur Kasbon/Upah pribadinya.
          </li>
          <li>
            <strong>DILARANG</strong> melibatkan rekening virtual BON01 dan TIT01 secara langsung.
          </li>
        </ul>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Form Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Input Form */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs p-5 space-y-4">
            <h2 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase tracking-wider">
              Formulir Transfer Dana Internal
            </h2>

            {/* Rekening Sumber (Berwarna & Dikelompokkan) */}
            <RekeningColorPicker
              label="Rekening Sumber (Pengirim Dana)"
              value={rekeningSumber}
              onChange={setRekeningSumber}
              accounts={validAccounts}
              oppositeKode={rekeningTujuan}
              oppositeLabel="Rekening Tujuan"
              quickPresetMode="INTERNAL"
              isOpen={openPicker === 'sumber'}
              onToggle={() => setOpenPicker((prev) => (prev === 'sumber' ? null : 'sumber'))}
              onClose={() => setOpenPicker((prev) => (prev === 'sumber' ? null : prev))}
            />

            {/* Tombol Tukar Arah Sumber <-> Tujuan */}
            <div className="flex items-center justify-center -my-1">
              <button
                type="button"
                onClick={handleSwapAccounts}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/80 hover:bg-zinc-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-zinc-600 dark:text-slate-300 transition-colors cursor-pointer"
                title="Tukar Rekening Sumber dan Rekening Tujuan"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>Tukar Sumber &amp; Tujuan</span>
              </button>
            </div>

            {/* Rekening Tujuan (Berwarna & Dikelompokkan) */}
            <RekeningColorPicker
              label="Rekening Tujuan (Penerima Dana)"
              value={rekeningTujuan}
              onChange={setRekeningTujuan}
              accounts={validAccounts}
              oppositeKode={rekeningSumber}
              oppositeLabel="Rekening Sumber"
              quickPresetMode="INTERNAL"
              isOpen={openPicker === 'tujuan'}
              onToggle={() => setOpenPicker((prev) => (prev === 'tujuan' ? null : 'tujuan'))}
              onClose={() => setOpenPicker((prev) => (prev === 'tujuan' ? null : prev))}
            />

            {/* Banner Mode Piutang Anak Perusahaan (DP Parabot) */}
            {isTouchAnakPerusahaan && !isSameAccount && (
              <div className="p-3.5 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-lg text-xs text-amber-950 dark:text-amber-200 space-y-1">
                <div className="font-bold text-amber-900 dark:text-amber-200">
                  {isDestAnakPerusahaan
                    ? `Pencatatan Otomatis: Piutang Anak Perusahaan (${destObj?.nama}) ke Perusahaan`
                    : `Pelunasan Piutang / Dana Masuk dari Anak Perusahaan (${sourceObj?.nama})`}
                </div>
                <p className="text-[11px] text-zinc-700 dark:text-slate-200 leading-relaxed">
                  {isDestAnakPerusahaan
                    ? `Transfer dari ${sourceObj?.nama} (${sourceObj?.kode}) ke rekening Anak Perusahaan ${destObj?.nama} (${destObj?.kode}) — misalnya untuk payment barang toko DP Parabot — otomatis mengurangi saldo ${sourceObj?.kode} dan dicatat sebagai PIUTANG ANAK PERUSAHAAN KE PERUSAHAAN pada Rekening Koran ${destObj?.nama}.`
                    : `Transfer dari ${sourceObj?.nama} (${sourceObj?.kode}) ke ${destObj?.nama} (${destObj?.kode}) otomatis mengurangi Piutang Anak Perusahaan ke Perusahaan (atau menjadi saldo Titipan/Talangan Anak Perusahaan jika melebihi piutang berjalan).`}
                </p>
              </div>
            )}

            {/* Banner Mode Rekening Titip Uang Karyawan */}
            {isTouchTitip && !isSameAccount && (
              <div className="p-3.5 bg-sky-50/90 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-700/80 rounded-lg text-xs text-sky-950 dark:text-sky-200 space-y-1">
                <div className="font-bold text-sky-900 dark:text-sky-200">
                  {isDestTitip
                    ? `Penitipan Dana Amanah ke Karyawan: ${
                        destObj?.namaKaryawanTerkait || destObj?.atasNama || destObj?.nama
                      }`
                    : `Pengembalian Sisa Dana Titip dari: ${
                        sourceObj?.namaKaryawanTerkait || sourceObj?.atasNama || sourceObj?.nama
                      }`}
                </div>
                <p className="text-[11px] text-zinc-700 dark:text-slate-200 leading-relaxed">
                  {isDestTitip
                    ? `Dana ${formatRupiah(nominal)} dari ${sourceObj?.nama} (${sourceObj?.kode}) dititipkan ke ${destObj?.nama} (${destObj?.kode}). Mutasi ini otomatis tampil di Panel Audit Rekening Titip pada Rekening Koran karyawan terkait sehingga seluruh pembelanjaan backup transaksi mudah diaudit tanpa mencampur kasbon pribadinya.`
                    : `Sisa dana amanah dari ${sourceObj?.nama} (${sourceObj?.kode}) dikembalikan ke rekening perusahaan ${destObj?.nama} (${destObj?.kode}) dan tercatat di Panel Audit Rekening Titip pada Rekening Koran karyawan terkait.`}
                </p>
              </div>
            )}

            {/* Same Account Warning */}
            {isSameAccount && (
              <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700/80 rounded-lg text-xs text-rose-800 dark:text-rose-300">
                ⚠ Rekening sumber dan tujuan tidak boleh sama!
              </div>
            )}

            {/* Nominal */}
            <div>
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Nominal Transfer (Rp) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                placeholder="Masukkan nominal transfer..."
                value={nominalInput}
                onChange={(e) => setNominalInput(e.target.value)}
                className="w-full px-3 py-2.5 border border-zinc-300 dark:border-slate-700 rounded-lg text-sm font-mono font-bold focus:ring-1 focus:ring-sky-600"
              />
              <div className="text-xs font-semibold text-sky-800 dark:text-sky-300 mt-1">{formatRupiah(nominal)}</div>
            </div>

            {/* Balance check warning / Mode Audit notice */}
            {!isBalanceSufficient && !isSameAccount && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700/80 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-start space-x-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <strong>Saldo Sumber Tidak Cukup!</strong>
                  <p className="text-[11px] mt-0.5">
                    Saldo {sourceObj?.kode} ({formatRupiah(sourceObj?.saldoSaatIni || 0)}) tidak cukup untuk transfer{' '}
                    {formatRupiah(nominal)}.
                  </p>
                </div>
              </div>
            )}
            {isBalanceSufficient && isSourceBolehMinus && !isSourceAnakPerusahaan && sourceObj && sourceObj.saldoSaatIni - nominal < 0 && !isSameAccount && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-lg text-xs text-amber-900 dark:text-amber-200 flex items-start space-x-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong>Mode Audit Aktif ({sourceObj.kode}): Boleh Saldo Minus</strong>
                  <p className="text-[11px] mt-0.5">
                    Setelah transfer, saldo {sourceObj.kode} menjadi{' '}
                    <span className="font-mono font-bold">{formatRupiah(sourceObj.saldoSaatIni - nominal)}</span>{' '}
                    (tetap diizinkan selama proses audit).
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Tanggal Transfer (Fleksibel)
                </label>
                <input
                  type="date"
                  value={tanggalTransfer}
                  onChange={(e) => setTanggalTransfer(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Keterangan / Alasan Mutasi
                </label>
                <input
                  type="text"
                  placeholder="Misal: Penarikan tunai dari bank / Setoran harian"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={nominal <= 0 || isSameAccount || !isBalanceSufficient}
              onClick={() => setShowConfirmModal(true)}
              className="w-full py-2.5 bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white font-bold text-sm rounded-lg shadow-sm transition-all"
            >
              Eksekusi Transfer Antar Rekening ({formatRupiah(nominal)})
            </button>
          </div>
        </div>

        {/* Right: History Transfer List */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-zinc-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <History className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase">
                  Riwayat Mutasi (DB_TRANSFER_REKENING)
                </h2>
              </div>
              <span className="text-xs text-zinc-500 dark:text-slate-400">{transferList.length} Transaksi</span>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto text-xs">
              {transferList.length === 0 ? (
                <div className="py-12 text-center text-zinc-400">Belum ada mutasi antar rekening tercatat</div>
              ) : (
                transferList.map((t) => (
                  <div key={t.noTransfer} className="p-3.5 hover:bg-zinc-50/70 dark:hover:bg-slate-800/80 transition-colors space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">{t.noTransfer}</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300">
                          {t.status}
                        </span>
                      </div>
                      <span className="font-bold text-sky-700 dark:text-sky-300 font-mono">{formatRupiah(t.nominal)}</span>
                    </div>

                    <div className="flex items-center space-x-2 text-[11px] font-medium text-zinc-700 dark:text-slate-200">
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                          getRekeningTheme(
                            rekeningList.find((r) => r.kode === t.rekeningSumber),
                            t.rekeningSumber
                          ).historyCodeClass
                        }`}
                      >
                        {t.rekeningSumber}
                      </span>
                      <ArrowLeftRight className="w-3.5 h-3.5 text-zinc-400" />
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                          getRekeningTheme(
                            rekeningList.find((r) => r.kode === t.rekeningTujuan),
                            t.rekeningTujuan
                          ).historyCodeClass
                        }`}
                      >
                        {t.rekeningTujuan}
                      </span>
                      {t.namaKaryawanTerkait ? (
                        <span className="text-[10px] text-sky-800 dark:text-sky-300 font-semibold">
                          · Rekening Titip ({t.namaKaryawanTerkait})
                        </span>
                      ) : t.namaMitraTerkait ? (
                        <span className="text-[10px] text-teal-800 dark:text-teal-300 font-semibold">
                          · 1 Transaksi Mitra: {t.namaMitraTerkait}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-1">
                      <span className="truncate max-w-[200px]">{t.keterangan}</span>
                      <div className="flex items-center gap-2">
                        <span>
                          {t.tanggal} · {t.jam}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditTxId(t.noTransfer)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-700 dark:text-slate-200 hover:text-white border border-zinc-200 dark:border-slate-700/80 font-semibold text-[10px] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-sky-800 text-white font-bold text-sm flex justify-between items-center">
              <span>Konfirmasi Transfer Antar Rekening</span>
              <button onClick={() => setShowConfirmModal(false)} className="text-sky-200 hover:text-white">
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Tanggal Transfer:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                    {normalizeDateToDmy(tanggalTransfer)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Dari Rekening:</span>
                  <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                    {sourceObj?.kode} ({sourceObj?.nama})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Ke Rekening:</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    {destObj?.kode} ({destObj?.nama})
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                  <span className="text-zinc-500 dark:text-slate-400 font-bold">Nominal Transfer:</span>
                  <span className="font-bold text-sm text-sky-800 dark:text-sky-300">{formatRupiah(nominal)}</span>
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-slate-400 space-y-0.5 pt-1">
                  <div className="flex justify-between">
                    <span>Sisa Saldo {sourceObj?.kode}:</span>
                    <span className="font-mono">{formatRupiah((sourceObj?.saldoSaatIni || 0) - nominal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Saldo Baru {destObj?.kode}:</span>
                    <span className="font-mono">{formatRupiah((destObj?.saldoSaatIni || 0) + nominal)}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="px-3 py-1.5 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-md font-medium"
                >
                  Batal / Cek Lagi
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleProcessSubmit}
                  className="px-4 py-1.5 bg-sky-700 text-white font-bold rounded-md hover:bg-sky-800 disabled:opacity-50"
                >
                  {submitting ? 'Memproses...' : 'Konfirmasi & Pindahkan Dana'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Universal Edit Detail Transfer Rekening */}
      <ModalEditTransaksiUniversal
        isOpen={Boolean(editTxId)}
        transactionId={editTxId}
        jenisHint="TRANSFER_REKENING"
        onClose={() => setEditTxId(null)}
        onSuccess={() => {
          onRefresh();
        }}
      />
    </div>
  );
};
