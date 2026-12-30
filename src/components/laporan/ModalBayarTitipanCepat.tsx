import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Wallet,
  Banknote,
  ArrowRightLeft,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Scale,
} from 'lucide-react';
import {
  Rekening,
  RekeningKoranHistoryItem,
  RekeningKoranMitraSummary,
} from '../../server/types.ts';
import { formatRupiah, parseRupiahInput } from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';

interface ModalBayarTitipanCepatProps {
  open: boolean;
  onClose: () => void;
  statement: RekeningKoranMitraSummary;
  row: RekeningKoranHistoryItem | null;
  rekeningList: Rekening[];
  onSuccess: (msg: string, receipt?: ReceiptData) => void;
}

function getTodayIsoWib(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export const ModalBayarTitipanCepat: React.FC<ModalBayarTitipanCepatProps> = ({
  open,
  onClose,
  statement,
  row,
  rekeningList,
  onSuccess,
}) => {
  const [metode, setMetode] = useState<'TUNAI' | 'TRANSFER' | 'SINKRON'>('TUNAI');
  const [rekeningKode, setRekeningKode] = useState<string>('KAS01');
  const [nominalInput, setNominalInput] = useState<string>('');
  const [potongBonAktif, setPotongBonAktif] = useState<boolean>(false);
  const [nominalPotongInput, setNominalPotongInput] = useState<string>('0');
  const [tanggalInput, setTanggalInput] = useState<string>(getTodayIsoWib);
  const [keterangan, setKeterangan] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const availableBanks = useMemo(
    () => rekeningList.filter((r) => !r.isVirtual && r.kode !== 'KAS01' && r.status === 'AKTIF'),
    [rekeningList]
  );

  const totalTitipAktif = Math.max(0, Math.round(Number(statement.totalTitipPanenMurni) || 0));
  const totalBonAktif = Math.max(0, Math.round(Number(statement.totalBonKeseluruhan) || 0));
  const maxKliring = Math.min(totalBonAktif, totalTitipAktif);

  const notaAwal = Math.max(
    0,
    Math.round(Number(row?.nominalMutasiHak) || Number(row?.titipBerjalan) || 0)
  );
  const sisaNota = Math.max(
    0,
    Math.round(
      row?.sisaTitipNota !== undefined
        ? Number(row.sisaTitipNota)
        : Number(row?.titipBerjalan) || 0
    )
  );
  const targetNotaDefault = sisaNota > 0 ? Math.min(sisaNota, totalTitipAktif || sisaNota) : totalTitipAktif;

  useEffect(() => {
    if (!open || !row) return;
    setErrorMsg('');
    setMetode('TUNAI');
    setRekeningKode('KAS01');
    setPotongBonAktif(false);
    setNominalPotongInput('0');
    setTanggalInput(getTodayIsoWib());
    setNominalInput(targetNotaDefault > 0 ? String(targetNotaDefault) : '');

    const ringkasItem =
      row.itemsDetail && row.itemsDetail.length > 0
        ? row.itemsDetail
            .slice(0, 3)
            .map((it) => it.nama)
            .join(', ') + (row.itemsDetail.length > 3 ? `, +${row.itemsDetail.length - 3} item` : '')
        : row.keterangan || 'Titipan Hasil Bumi';
    setKeterangan(
      `Bayar titipan hasil bumi ${row.id} (${row.tanggal}) — ${ringkasItem}`
    );
  }, [open, row, targetNotaDefault]);

  const nominalPotong = useMemo(() => {
    if (!potongBonAktif || maxKliring <= 0) return 0;
    const parsed = Math.round(parseRupiahInput(nominalPotongInput) || 0);
    return Math.max(0, parsed);
  }, [potongBonAktif, maxKliring, nominalPotongInput]);

  const batasCairSetelahPotong = Math.max(0, totalTitipAktif - Math.min(nominalPotong, maxKliring));
  const nominalDiambil = Math.max(0, Math.round(parseRupiahInput(nominalInput) || 0));

  const selectedRekening = useMemo(
    () =>
      metode === 'SINKRON'
        ? undefined
        : rekeningList.find((r) => r.kode === (metode === 'TUNAI' ? 'KAS01' : rekeningKode)),
    [metode, rekeningKode, rekeningList]
  );

  const isOverPotong = potongBonAktif && nominalPotong > maxKliring;
  const isOverCair = nominalDiambil > batasCairSetelahPotong;
  const isZeroBoth = nominalDiambil <= 0 && nominalPotong <= 0;

  if (!open || !row) return null;

  const estSisaNota = Math.max(0, sisaNota - nominalDiambil - nominalPotong);
  const estSisaTitipMitra = Math.max(0, totalTitipAktif - nominalDiambil - nominalPotong);
  const estSisaBonMitra = Math.max(0, totalBonAktif - nominalPotong);

  const applyNominal = (val: number) => {
    const capped = Math.max(0, Math.min(Math.round(val), batasCairSetelahPotong));
    setNominalInput(String(capped));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (totalTitipAktif <= 0) {
      setErrorMsg('Mitra tidak memiliki saldo titipan hasil bumi aktif untuk dibayarkan.');
      return;
    }
    if (isOverPotong) {
      setErrorMsg(
        `Nominal potong bon melebihi batas kliring maksimal (${formatRupiah(maxKliring)}).`
      );
      return;
    }
    if (isZeroBoth) {
      setErrorMsg('Masukkan nominal uang yang diambil atau aktifkan potong bon terlebih dahulu.');
      return;
    }
    if (isOverCair) {
      setErrorMsg(
        `Nominal pengambilan melebihi sisa saldo titipan tersedia (${formatRupiah(batasCairSetelahPotong)}).`
      );
      return;
    }

    const effectiveMetode =
      nominalDiambil === 0 && nominalPotong > 0 ? 'SINKRON' : metode;
    const effectiveRekening =
      effectiveMetode === 'SINKRON'
        ? 'SINKRON'
        : effectiveMetode === 'TUNAI'
        ? 'KAS01'
        : rekeningKode;

    if (effectiveMetode === 'TRANSFER' && !effectiveRekening) {
      setErrorMsg('Pilih rekening bank tujuan pembayaran terlebih dahulu.');
      return;
    }

    setBusy(true);
    try {
      const record = await api.cairkanTitipan({
        idMitra: statement.idMitra,
        nominal: nominalDiambil,
        rekeningSumber: effectiveRekening,
        metode: effectiveMetode,
        keterangan: keterangan.trim() || undefined,
        tanggal: tanggalInput,
        potongBonOtomatis: potongBonAktif && nominalPotong > 0,
        nominalPotongBon: potongBonAktif && nominalPotong > 0 ? nominalPotong : 0,
        refTitipId: row.id,
      });

      const detailRows: ReceiptData['detailRows'] = [
        { label: 'No. Pencairan', value: record.idPencairan },
        { label: 'Ref Nota Titip', value: `${row.id} (${row.tanggal})` },
        { label: 'Mitra', value: `${statement.namaMitra} (${statement.kodeMitra})` },
        {
          label: 'Metode',
          value:
            effectiveMetode === 'SINKRON'
              ? nominalDiambil === 0
                ? 'KLIRING SILANG NON-KAS'
                : 'SINKRON (NON-KAS)'
              : `${effectiveMetode} via ${selectedRekening?.nama || effectiveRekening}`,
        },
        { label: 'Saldo Titip Sebelum', value: formatRupiah(totalTitipAktif) },
      ];

      if (nominalPotong > 0) {
        detailRows.push({
          label: 'Potong Bon / Kliring',
          value: `- ${formatRupiah(nominalPotong)}`,
          highlight: true,
        });
      }
      if (nominalDiambil > 0) {
        detailRows.push({
          label: 'Uang Dibayarkan ke Mitra',
          value: formatRupiah(nominalDiambil),
          isTotal: true,
          highlight: true,
        });
      }
      detailRows.push({
        label: 'Sisa Saldo Titip Mitra',
        value: formatRupiah(estSisaTitipMitra),
      });
      if (totalBonAktif > 0) {
        detailRows.push({
          label: 'Sisa Piutang Bon Mitra',
          value: formatRupiah(estSisaBonMitra),
        });
      }

      const receipt: ReceiptData = {
        title:
          nominalDiambil === 0 && nominalPotong > 0
            ? 'BUKTI KLIRING TITIPAN KE BON'
            : 'BUKTI PEMBAYARAN / PENCAIRAN TITIPAN',
        subtitle: `PT Wijaya Agro Perkasa`,
        nomorTransaksi: record.idPencairan,
        tanggal: record.tanggal,
        jam: record.jam,
        mitraLabel: 'Mitra Penerima',
        mitra: `${statement.namaMitra} (${statement.kodeMitra})`,
        namaMitra: statement.namaMitra,
        total: nominalDiambil > 0 ? nominalDiambil : nominalPotong,
        detailRows,
        catatan: keterangan.trim() || undefined,
      };

      const msgParts: string[] = [];
      if (nominalDiambil > 0) msgParts.push(`dibayarkan ${formatRupiah(nominalDiambil)}`);
      if (nominalPotong > 0) msgParts.push(`potong bon ${formatRupiah(nominalPotong)}`);
      onSuccess(
        `Berhasil! Titipan ${row.id} (${statement.namaMitra}) ${msgParts.join(' & ')}. Sisa nota: ${formatRupiah(estSisaNota)}.`,
        receipt
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses pembayaran titipan hasil bumi');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] p-3 sm:p-4 flex items-center justify-center">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg border border-zinc-200 dark:border-slate-700 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 bg-purple-900 text-white font-bold text-sm flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="w-4 h-4 text-purple-200 shrink-0" />
            <span className="truncate">
              Bayar / Cairkan Titipan — {statement.namaMitra}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="text-purple-100 hover:text-white cursor-pointer px-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200 overflow-y-auto"
        >
          {errorMsg && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-800 dark:text-rose-200 flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Ringkasan Nota Titipan */}
          <div className="p-3.5 bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/70 rounded-xl space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500 dark:text-slate-400">Nota Titipan:</span>
              <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                {row.id} · {row.tanggal}
              </span>
            </div>
            {row.itemsDetail && row.itemsDetail.length > 0 && (
              <div className="pt-1 border-t border-purple-200/70 dark:border-purple-800/60 space-y-0.5 max-h-24 overflow-y-auto">
                {row.itemsDetail.map((it, idx) => (
                  <div
                    key={`${it.nama}-${idx}`}
                    className="flex justify-between text-[10.5px] text-zinc-700 dark:text-slate-300"
                  >
                    <span className="truncate pr-2">
                      • {it.nama} ({it.qty} {it.satuan})
                    </span>
                    <span className="font-mono tabular-nums font-semibold shrink-0">
                      {formatRupiah(it.subtotal)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="pt-1 border-t border-purple-200/70 dark:border-purple-800/60 flex justify-between">
              <span className="text-zinc-600 dark:text-slate-300">Nominal Awal Nota:</span>
              <span className="font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100">
                {formatRupiah(notaAwal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold text-purple-900 dark:text-purple-200">
                Sisa Nota Titipan Ini:
              </span>
              <span className="font-mono tabular-nums font-black text-purple-950 dark:text-purple-100">
                {formatRupiah(sisaNota)}
              </span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-zinc-500 dark:text-slate-400">
                Total Saldo Titipan Aktif Mitra:
              </span>
              <span className="font-mono tabular-nums font-bold text-emerald-800 dark:text-emerald-300">
                {formatRupiah(totalTitipAktif)}
              </span>
            </div>
          </div>

          {/* Opsi Potong Bon Otomatis (Jika Mitra Juga Punya Bon) */}
          {totalBonAktif > 0 && maxKliring > 0 && (
            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                <span className="flex items-center gap-2 font-bold text-amber-950 dark:text-amber-200">
                  <input
                    type="checkbox"
                    checked={potongBonAktif}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setPotongBonAktif(checked);
                      if (checked) {
                        setNominalPotongInput(String(maxKliring));
                        const sisaAfter = Math.max(0, totalTitipAktif - maxKliring);
                        const suggested = Math.min(sisaNota, sisaAfter);
                        setNominalInput(String(suggested));
                      } else {
                        setNominalPotongInput('0');
                      }
                    }}
                    className="rounded border-amber-400"
                  />
                  <Scale className="w-3.5 h-3.5 text-amber-700" />
                  <span>Sekaligus Potong Bon / Piutang Mitra</span>
                </span>
                <span className="font-mono text-[10.5px] font-bold text-rose-700 dark:text-rose-300">
                  Bon: {formatRupiah(totalBonAktif)}
                </span>
              </label>

              {potongBonAktif && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-amber-800 dark:text-amber-300">
                    <span>Nominal Potong Bon (Maks. {formatRupiah(maxKliring)})</span>
                    <button
                      type="button"
                      onClick={() => setNominalPotongInput(String(maxKliring))}
                      className="underline font-bold cursor-pointer"
                    >
                      Pakai Maks
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      nominalPotong ? nominalPotong.toLocaleString('id-ID') : ''
                    }
                    onChange={(e) =>
                      setNominalPotongInput(
                        String(Math.max(0, Math.round(parseRupiahInput(e.target.value) || 0)))
                      )
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 font-mono font-bold text-xs text-zinc-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          )}

          {/* Nominal Diambil Sekarang */}
          <div className="space-y-1.5">
            <label className="block font-bold text-zinc-800 dark:text-slate-100">
              Nominal Diambil / Dibayar Sekarang (Rp)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={nominalDiambil ? nominalDiambil.toLocaleString('id-ID') : ''}
              onChange={(e) =>
                setNominalInput(
                  String(Math.max(0, Math.round(parseRupiahInput(e.target.value) || 0)))
                )
              }
              placeholder="cth: 5.000.000 (atau 0 jika hanya potong bon)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-800 font-mono tabular-nums font-black text-base text-purple-950 dark:text-purple-100 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {sisaNota > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => applyNominal(sisaNota * 0.25)}
                    className="px-2 py-1 rounded-md text-[10px] font-bold bg-zinc-100 dark:bg-slate-800 hover:bg-purple-100 dark:hover:bg-purple-900/60 border border-zinc-200 dark:border-slate-700 cursor-pointer"
                  >
                    25%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNominal(sisaNota * 0.5)}
                    className="px-2 py-1 rounded-md text-[10px] font-bold bg-zinc-100 dark:bg-slate-800 hover:bg-purple-100 dark:hover:bg-purple-900/60 border border-zinc-200 dark:border-slate-700 cursor-pointer"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNominal(sisaNota)}
                    className="px-2 py-1 rounded-md text-[10px] font-bold bg-purple-100 dark:bg-purple-900/60 hover:bg-purple-200 text-purple-900 dark:text-purple-100 border border-purple-300 dark:border-purple-700 cursor-pointer"
                  >
                    Penuh Sisa Nota ({formatRupiah(Math.min(sisaNota, batasCairSetelahPotong))})
                  </button>
                </>
              )}
              {totalTitipAktif > sisaNota && (
                <button
                  type="button"
                  onClick={() => applyNominal(batasCairSetelahPotong)}
                  className="px-2 py-1 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 cursor-pointer"
                >
                  Semua Titip ({formatRupiah(batasCairSetelahPotong)})
                </button>
              )}
            </div>
          </div>

          {/* Metode Pembayaran */}
          <div className="space-y-2">
            <label className="block font-bold text-zinc-800 dark:text-slate-100">
              Metode Pengeluaran Uang
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMetode('TUNAI');
                  setRekeningKode('KAS01');
                }}
                className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  metode === 'TUNAI'
                    ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-50'
                }`}
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>TUNAI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMetode('TRANSFER');
                  if (rekeningKode === 'KAS01' && availableBanks.length > 0) {
                    setRekeningKode(availableBanks[0].kode);
                  }
                }}
                className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  metode === 'TRANSFER'
                    ? 'bg-purple-900 text-white border-purple-900 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-50'
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>TRANSFER</span>
              </button>
              <button
                type="button"
                onClick={() => setMetode('SINKRON')}
                className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  metode === 'SINKRON'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-50'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>SINKRON</span>
              </button>
            </div>

            {metode === 'TRANSFER' && (
              <RekeningColorPicker
                label="Rekening Bank Sumber Pembayaran"
                required
                value={rekeningKode}
                onChange={setRekeningKode}
                accounts={availableBanks}
                compact
              />
            )}

            {metode === 'SINKRON' && (
              <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-[10.5px] text-slate-700 dark:text-slate-200">
                Mode <strong>SINKRON (Non-Kas)</strong> hanya mengurangi saldo titipan mitra tanpa memotong saldo kas/bank.
              </div>
            )}

            {selectedRekening && nominalDiambil > 0 && (
              <div className="text-[10.5px] text-zinc-500 dark:text-slate-400 flex justify-between px-1">
                <span>Saldo {selectedRekening.nama}:</span>
                <span className="font-mono font-bold text-zinc-800 dark:text-slate-200">
                  {formatRupiah(selectedRekening.saldoSaatIni)}
                </span>
              </div>
            )}
          </div>

          {/* Tanggal & Keterangan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                Tanggal
              </label>
              <input
                type="date"
                value={tanggalInput}
                onChange={(e) => setTanggalInput(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-zinc-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                Keterangan
              </label>
              <input
                type="text"
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Catatan pembayaran titipan..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-zinc-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Simulasi Sisa Setelah Bayar */}
          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-slate-800/70 border border-zinc-200 dark:border-slate-700 grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                Estimasi Sisa Nota Ini
              </div>
              <div className="font-mono font-black text-purple-900 dark:text-purple-200">
                {formatRupiah(estSisaNota)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                Sisa Total Titip Mitra
              </div>
              <div className="font-mono font-black text-emerald-800 dark:text-emerald-300">
                {formatRupiah(estSisaTitipMitra)}
              </div>
            </div>
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy || isZeroBoth || isOverCair || isOverPotong}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-800 hover:bg-purple-900 text-white text-xs font-bold cursor-pointer disabled:opacity-45 shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {busy
                  ? 'Memproses...'
                  : nominalDiambil === 0 && nominalPotong > 0
                  ? 'Proses Potong Bon'
                  : 'Bayar / Cairkan'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
