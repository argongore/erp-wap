import React, { useState } from 'react';
import { X, RotateCcw, AlertCircle, CheckCircle2, ArrowRight, ShieldCheck } from 'lucide-react';
import { api } from '../../api/client.ts';
import { CatatanUpahHarian, TransaksiPenggajian } from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';

interface ModalKembalikanTitipGajiProps {
  slip: TransaksiPenggajian;
  saldoTitipAktif?: number;
  onClose: () => void;
  onSuccess: (result: {
    slip: TransaksiPenggajian;
    upahSisa: CatatanUpahHarian;
    nominalDikembalikan: number;
  }) => void;
}

export const ModalKembalikanTitipGaji: React.FC<ModalKembalikanTitipGajiProps> = ({
  slip,
  saldoTitipAktif,
  onClose,
  onSuccess,
}) => {
  const titipDiSlip = Math.max(0, Math.round(Number(slip.nominalDititipkan) || 0));
  const maxBisaDikembalikan =
    saldoTitipAktif !== undefined
      ? Math.min(titipDiSlip, Math.max(0, Math.round(saldoTitipAktif)))
      : titipDiSlip;

  const [nominalInput, setNominalInput] = useState<number>(maxBisaDikembalikan);
  const [keterangan, setKeterangan] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.round(Number(nominalInput) || 0);
    if (val <= 0) {
      setErrorMsg('Nominal yang dikembalikan harus lebih dari Rp 0.');
      return;
    }
    if (val > maxBisaDikembalikan) {
      setErrorMsg(
        `Maksimal nominal yang bisa dikembalikan adalah ${formatRupiah(maxBisaDikembalikan)}.`
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await api.kembalikanTitipGajiKeBelumCair(slip.id, {
        nominalDikembalikan: val,
        keterangan: keterangan.trim() || undefined,
      });
      onSuccess(res);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengembalikan Titip Sisa Gaji ke Sisa Gaji Belum Cair.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-sky-950/90 to-zinc-900 border-b border-zinc-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Kembalikan Titip Gaji → Sisa Gaji Belum Cair
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {slip.namaKaryawan} · <span className="font-mono text-zinc-300">{slip.slipNomor}</span> · {slip.tanggal}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700/80 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Reassurance Banner */}
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-200 text-xs flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            <div className="leading-relaxed">
              Pencairan yang sudah diproses sebelumnya (
              <strong className="font-mono text-emerald-300">
                {formatRupiah(slip.gajiBersihDibayar)}
              </strong>{' '}
              via <strong>{slip.metodePembayaran}</strong>) <strong>tetap utuh</strong> dan tidak mengubah saldo Arus Kas Harian. Hanya porsi <strong>Titip Sisa Gaji</strong> yang dipindahkan kembali ke <strong>Sisa Gaji Belum Cair</strong> agar bisa dicairkan via Transfer / Cash.
            </div>
          </div>

          {/* Info Ringkas Sebelum & Sesudah */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-800/50">
              <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                Titip Sisa Gaji di Slip Ini
              </div>
              <div className="mt-1 text-base font-mono font-extrabold text-amber-300">
                {formatRupiah(titipDiSlip)}
              </div>
              {saldoTitipAktif !== undefined && (
                <div className="mt-0.5 text-[11px] text-zinc-400">
                  Saldo Titip aktif saat ini:{' '}
                  <span className="font-mono text-amber-200">{formatRupiah(saldoTitipAktif)}</span>
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-sky-950/35 border border-sky-800/50">
              <div className="text-[10px] uppercase tracking-wider text-sky-300 font-bold">
                Akan Pindah ke Sisa Gaji Belum Cair
              </div>
              <div className="mt-1 text-base font-mono font-extrabold text-sky-300">
                +{formatRupiah(Math.max(0, Math.min(nominalInput || 0, maxBisaDikembalikan)))}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-400">
                Langsung bisa klik <strong className="text-sky-200">Lanjut Sisa</strong>
              </div>
            </div>
          </div>

          {/* Input Nominal */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-zinc-200">
                Nominal Dikembalikan ke Sisa Gaji Belum Cair (Rp)
              </label>
              <button
                type="button"
                onClick={() => setNominalInput(maxBisaDikembalikan)}
                className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                Kembalikan Penuh ({formatRupiah(maxBisaDikembalikan)})
              </button>
            </div>
            <input
              type="number"
              min={1}
              max={maxBisaDikembalikan}
              step="any"
              value={nominalInput || ''}
              onChange={(e) => {
                const raw = Math.round(Number(e.target.value) || 0);
                setNominalInput(Math.max(0, Math.min(raw, maxBisaDikembalikan)));
              }}
              className="w-full px-3.5 py-2.5 bg-zinc-950 border border-sky-600/70 rounded-xl text-sm font-mono font-bold text-sky-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Catatan Opsional */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder={`Contoh: Sisa gaji ${slip.namaKaryawan} akan dicairkan via Transfer`}
              className="w-full px-3.5 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Alur Visual */}
          <div className="px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between text-[11px] text-zinc-300">
            <span className="text-amber-300 font-semibold">Saldo Titip (-{formatRupiah(nominalInput || 0)})</span>
            <ArrowRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            <span className="text-sky-300 font-semibold">Sisa Gaji Belum Cair (+{formatRupiah(nominalInput || 0)})</span>
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || maxBisaDikembalikan <= 0 || (nominalInput || 0) <= 0}
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Memproses...' : 'Kembalikan ke Sisa Gaji Belum Cair'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
