import React, { useEffect, useState } from 'react';
import { ShieldCheck, Search, Archive, History } from 'lucide-react';
import { AuditLog, DeletedTransactionArchiveEntry } from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';
import { api } from '../../api/client.ts';

interface Props {
  logs: AuditLog[];
  onRefresh: () => void;
}

export const AuditLogView: React.FC<Props> = ({ logs, onRefresh }) => {
  const [activeTab, setActiveTab] = useState<'logs' | 'deleted'>('logs');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deletedArchive, setDeletedArchive] = useState<DeletedTransactionArchiveEntry[]>([]);
  const [loadingArchive, setLoadingArchive] = useState(false);

  const loadArchive = async () => {
    setLoadingArchive(true);
    try {
      const items = await api.getDeletedTransactionsArchive();
      setDeletedArchive(items);
    } catch {
      // Non-blocking
    } finally {
      setLoadingArchive(false);
    }
  };

  useEffect(() => {
    void loadArchive();
  }, [logs.length]);

  const handleRefreshAll = () => {
    onRefresh();
    void loadArchive();
  };

  const q = searchQuery.toLowerCase();

  const filteredLogs = logs.filter((log) => {
    return (
      String(log.jenisTransaksi || '').toLowerCase().includes(q) ||
      String(log.idTransaksi || '').toLowerCase().includes(q) ||
      String(log.user || '').toLowerCase().includes(q) ||
      String(log.detail || '').toLowerCase().includes(q) ||
      (log.rekeningTerkait && log.rekeningTerkait.toLowerCase().includes(q))
    );
  });

  const filteredDeleted = deletedArchive.filter((item) => {
    return (
      String(item.idTransaksi || '').toLowerCase().includes(q) ||
      String(item.labelJenis || '').toLowerCase().includes(q) ||
      String(item.pihakTerkait || '').toLowerCase().includes(q) ||
      String(item.rekening || '').toLowerCase().includes(q) ||
      String(item.keterangan || '').toLowerCase().includes(q) ||
      String(item.tanggalAsli || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">
              Audit Trail &amp; Log Keamanan Transaksi
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300">
              MODUL 10
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400">
            Jejak audit otomatis (hingga 500 log cloud) &amp; arsip permanen setiap transaksi yang pernah dihapus
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          className="px-3.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded-lg hover:bg-zinc-50 dark:hover:bg-slate-800/80 shadow-2xs cursor-pointer"
        >
          Segarkan Log &amp; Arsip
        </button>
      </div>

      {/* Security Note */}
      <div className="p-3.5 bg-zinc-900 text-zinc-300 rounded-xl text-xs flex items-start space-x-3">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <span className="font-bold text-white">Proteksi Anti-Hilang &amp; Anti-Double Aktif:</span> Setiap transaksi yang dihapus otomatis disalin permanen ke tab{' '}
          <strong className="text-amber-300">Arsip Transaksi Dihapus</strong> (lengkap dengan tanggal, nominal, pihak, dan rekening), dan sistem menolak input ganda maupun pengiriman ulang akibat gangguan jaringan.
        </div>
      </div>

      {/* Mode Switcher + Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'logs'
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Log Aktivitas ({logs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deleted')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'deleted'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/70'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Arsip Transaksi Dihapus ({deletedArchive.length})</span>
          </button>
        </div>

        <div className="relative w-full sm:max-w-xs">
          <input
            type="text"
            placeholder="Cari ID transaksi, mitra, bank, atau keterangan..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-zinc-300 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 rounded-lg text-xs"
          />
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
        </div>
      </div>

      {/* Tab 1: Audit Logs Table */}
      {activeTab === 'logs' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">WAKTU (WIB)</th>
                  <th className="py-3 px-4">JENIS AKSI</th>
                  <th className="py-3 px-4">ID TRANSAKSI</th>
                  <th className="py-3 px-4">OPERATOR</th>
                  <th className="py-3 px-4">RINCIAN DATA LOG</th>
                  <th className="py-3 px-4 text-right">NOMINAL (RP)</th>
                  <th className="py-3 px-4 text-center">REKENING</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-zinc-400">
                      Tidak ada log audit ditemukan
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/80 transition-colors">
                      <td className="py-3 px-4 text-zinc-500 dark:text-slate-400 whitespace-nowrap">
                        {log.tanggal} · {log.jam}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-100 dark:bg-slate-800 text-zinc-800 dark:text-slate-100 border border-zinc-200 dark:border-slate-700/80">
                          {log.jenisTransaksi}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-medium text-zinc-900 dark:text-slate-100">
                        {log.idTransaksi}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-slate-300">{log.user}</td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-slate-200 max-w-md">{log.detail}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-zinc-900 dark:text-slate-100">
                        {log.nominal > 0 ? formatRupiah(log.nominal) : '-'}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[11px] text-zinc-600 dark:text-slate-300">
                        {log.rekeningTerkait || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Permanent Deleted Transactions Archive */}
      {activeTab === 'deleted' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-200/80 dark:border-rose-900/60 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-200/80 dark:border-rose-900/60 text-rose-900 dark:text-rose-200 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">WAKTU DIHAPUS (WIB)</th>
                  <th className="py-3 px-4">JENIS &amp; ID</th>
                  <th className="py-3 px-4">TGL ASLI</th>
                  <th className="py-3 px-4">PIHAK / MITRA</th>
                  <th className="py-3 px-4">KETERANGAN</th>
                  <th className="py-3 px-4 text-right">NOMINAL (RP)</th>
                  <th className="py-3 px-4 text-center">REKENING</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
                {loadingArchive ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-zinc-400">
                      Memuat arsip transaksi dihapus...
                    </td>
                  </tr>
                ) : filteredDeleted.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-zinc-400">
                      Belum ada transaksi yang dihapus sejak proteksi arsip permanen diaktifkan.
                    </td>
                  </tr>
                ) : (
                  filteredDeleted.map((item) => (
                    <tr key={item.archiveId} className="hover:bg-rose-50/40 dark:hover:bg-slate-800/80 transition-colors">
                      <td className="py-3 px-4 text-zinc-500 dark:text-slate-400 whitespace-nowrap">
                        <div>{item.deletedTanggal} · {item.deletedJam}</div>
                        <div className="text-[10px] text-zinc-400">{item.deletedBy}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-rose-700 dark:text-rose-300">{item.idTransaksi}</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">{item.labelJenis}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-zinc-600 dark:text-slate-300">
                        {item.tanggalAsli}
                      </td>
                      <td className="py-3 px-4 font-semibold text-zinc-900 dark:text-slate-100">
                        {item.pihakTerkait}
                      </td>
                      <td className="py-3 px-4 text-zinc-700 dark:text-slate-200 max-w-sm">
                        {item.keterangan}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                        {item.nominal > 0 ? formatRupiah(item.nominal) : '-'}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[11px] text-zinc-600 dark:text-slate-300">
                        {item.rekening || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
