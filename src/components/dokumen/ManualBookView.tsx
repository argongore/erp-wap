import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  Info,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { ProfilPerusahaan } from '../../server/types.ts';
import type { ActiveTab } from '../layout/Sidebar.tsx';
import {
  MANUAL_BOOK_META,
  MANUAL_CHAPTERS,
  MANUAL_CHECKLISTS,
  ManualChapter,
} from '../../data/manualBookData.ts';
import {
  exportFullManualBookToPdf,
  exportSingleChapterManualPdf,
} from '../../utils/exportManualBookPdf.ts';

interface ManualBookViewProps {
  profilPerusahaan?: ProfilPerusahaan | null;
  onNavigateTab?: (tab: ActiveTab) => void;
}

const KATEGORI_BADGE: Record<ManualChapter['kategori'], string> = {
  DASAR: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  KASIR: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  GUDANG: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  SDM: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  LAPORAN: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  SOP: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
};

export const ManualBookView: React.FC<ManualBookViewProps> = ({
  profilPerusahaan,
  onNavigateTab,
}) => {
  const [selectedId, setSelectedId] = useState<string>(MANUAL_CHAPTERS[0].id);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>({});

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return null;
    return MANUAL_CHAPTERS.map((ch) => {
      const chapterMatches =
        `${ch.nomor} ${ch.judul} ${ch.subjudul} ${ch.ringkasanBab}`
          .toLowerCase()
          .includes(normalizedQuery);
      const matchingSections = ch.sections.filter((sec) => {
        const hay = [
          sec.judul,
          sec.ringkasan,
          sec.targetTabLabel || '',
          sec.contohKasus || '',
          ...sec.langkah,
          ...(sec.catatanPenting || []),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(normalizedQuery);
      });
      if (chapterMatches) return ch;
      if (matchingSections.length > 0) return { ...ch, sections: matchingSections };
      return null;
    }).filter((x): x is ManualChapter => Boolean(x));
  }, [normalizedQuery]);

  const activeChapter = useMemo(
    () => MANUAL_CHAPTERS.find((c) => c.id === selectedId) || MANUAL_CHAPTERS[0],
    [selectedId]
  );

  const isChecklistSelected = selectedId === 'lampiran-checklist';

  const handleDownloadFullPdf = () => {
    const res = exportFullManualBookToPdf(profilPerusahaan);
    setNotice(
      `Manual Book Lengkap (${res.totalPages} halaman A4) berhasil diunduh: ${res.fileName}`
    );
  };

  const handleDownloadChapterPdf = (ch: ManualChapter) => {
    const res = exportSingleChapterManualPdf(ch, profilPerusahaan);
    setNotice(
      `PDF ${ch.nomor} (${res.totalPages} halaman) berhasil diunduh: ${res.fileName}`
    );
  };

  const namaPt =
    profilPerusahaan?.namaPerusahaan?.trim() || MANUAL_BOOK_META.perusahaanDefault;

  const totalTopics = MANUAL_CHAPTERS.reduce((sum, ch) => sum + ch.sections.length, 0);

  const renderChapterCard = (chapter: ManualChapter, showChapterPdfBtn = true) => (
    <div
      key={chapter.id}
      className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg"
    >
      {/* Chapter Header */}
      <div className="px-5 py-4 bg-zinc-950 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-extrabold text-emerald-400">
              {chapter.nomor}
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${KATEGORI_BADGE[chapter.kategori]}`}
            >
              {chapter.kategori}
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-zinc-100 leading-snug">
            {chapter.judul}
          </h3>
          <p className="text-xs text-zinc-400">{chapter.subjudul}</p>
        </div>
        {showChapterPdfBtn && (
          <button
            type="button"
            onClick={() => handleDownloadChapterPdf(chapter)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sky-300 border border-zinc-700 text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            title={`Unduh PDF khusus ${chapter.nomor}`}
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Unduh {chapter.nomor} (PDF)</span>
          </button>
        )}
      </div>

      {/* Ringkasan Bab */}
      <div className="px-5 py-3.5 bg-zinc-950/50 border-b border-zinc-800/80 text-xs text-zinc-300 leading-relaxed flex items-start gap-2.5">
        <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <span>{chapter.ringkasanBab}</span>
      </div>

      {/* Sections */}
      <div className="p-5 space-y-5">
        {chapter.sections.map((sec) => (
          <div
            key={sec.id}
            className="bg-zinc-950/75 border border-zinc-800/90 rounded-xl p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-zinc-800/80">
              <h4 className="text-sm font-bold text-zinc-100">{sec.judul}</h4>
              {sec.targetTab && onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab(sec.targetTab!)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-zinc-950 border border-emerald-500/35 text-[11px] font-bold transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  <span>Buka {sec.targetTabLabel || 'Menu'}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">{sec.ringkasan}</p>

            {/* Numbered Steps */}
            <ol className="space-y-2 pt-1">
              {sec.langkah.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs text-zinc-200 leading-relaxed">
                  <span className="w-5 h-5 rounded-full bg-emerald-600/90 text-white font-mono text-[10px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            {/* Catatan Penting */}
            {sec.catatanPenting && sec.catatanPenting.length > 0 && (
              <div className="bg-amber-950/35 border border-amber-500/35 rounded-xl p-3 space-y-1.5">
                <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Catatan Penting / Aturan Emas</span>
                </div>
                <ul className="space-y-1 text-xs text-amber-100/90 leading-relaxed pl-5 list-disc">
                  {sec.catatanPenting.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Contoh Kasus */}
            {sec.contohKasus && (
              <div className="bg-sky-950/35 border border-sky-500/35 rounded-xl p-3 space-y-1">
                <div className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Contoh Kasus Lapangan</span>
                </div>
                <p className="text-xs text-sky-100/90 leading-relaxed">{sec.contohKasus}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Top Hero Header */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              <BookOpen className="w-4 h-4" />
              <span>{namaPt} · {MANUAL_BOOK_META.versi}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-zinc-100 tracking-tight">
              {MANUAL_BOOK_META.judul}
            </h2>
            <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
              {MANUAL_BOOK_META.subjudul}. Mencakup{' '}
              <strong className="text-zinc-200">{MANUAL_CHAPTERS.length} Bab</strong> (
              <strong className="text-zinc-200">{totalTopics} panduan langkah demi langkah</strong>)
              serta <strong className="text-zinc-200">Checklist Operasional Harian, Mingguan &amp; Bulanan</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadFullPdf}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer shadow-md whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              <span>Unduh Manual Book Lengkap (PDF A4)</span>
            </button>
          </div>
        </div>

        {/* Instant Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari panduan cepat... (misal: termin, nota silang, kliring, brilink, arsip, password, opname, tutup buku)"
            className="w-full bg-zinc-950 border border-zinc-700/90 rounded-xl pl-10 pr-9 py-2.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              title="Bersihkan pencarian"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {notice && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/80 border border-emerald-700/80 text-emerald-200 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{notice}</span>
            </span>
            <button
              type="button"
              onClick={() => setNotice('')}
              className="text-emerald-300 hover:text-white font-bold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main 2-Column Layout: Table of Contents + Content */}
      {searchResults ? (
        <div className="space-y-4">
          <div className="text-xs text-zinc-400 px-1">
            Menampilkan hasil pencarian untuk{' '}
            <strong className="text-emerald-300">&ldquo;{searchQuery}&rdquo;</strong>:{' '}
            <strong className="text-zinc-200">{searchResults.length} Bab</strong> ditemukan.
          </div>
          {searchResults.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-400">
              Tidak ditemukan topik yang cocok dengan kata kunci &ldquo;{searchQuery}&rdquo;. Coba kata lain seperti{' '}
              <strong>gaji</strong>, <strong>termin</strong>, <strong>bon</strong>,{' '}
              <strong>nota silang</strong>, atau <strong>arsip</strong>.
            </div>
          ) : (
            searchResults.map((ch) => renderChapterCard(ch, true))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Daftar Isi */}
          <aside className="lg:col-span-4 xl:col-span-3 bg-zinc-900 border border-zinc-800 rounded-2xl p-3 space-y-1.5 lg:sticky lg:top-4">
            <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400 border-b border-zinc-800 mb-1">
              Daftar Isi Manual Book
            </div>
            {MANUAL_CHAPTERS.map((ch) => {
              const active = selectedId === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setSelectedId(ch.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer border ${
                    active
                      ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
                      : 'bg-transparent border-transparent hover:bg-zinc-800/70 text-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[10px] font-extrabold ${
                        active ? 'text-emerald-400' : 'text-zinc-500'
                      }`}
                    >
                      {ch.nomor}
                    </span>
                    <span className="text-[10px] text-zinc-500">{ch.sections.length} topik</span>
                  </div>
                  <div className="text-xs font-bold mt-0.5 leading-snug">{ch.judul}</div>
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setSelectedId('lampiran-checklist')}
                className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer border flex items-center gap-2.5 ${
                  isChecklistSelected
                    ? 'bg-amber-950/60 border-amber-500/50 text-amber-200'
                    : 'bg-zinc-950/60 border-zinc-800 hover:bg-zinc-800/70 text-zinc-200'
                }`}
              >
                <ClipboardCheck
                  className={`w-4 h-4 shrink-0 ${
                    isChecklistSelected ? 'text-amber-400' : 'text-amber-500/80'
                  }`}
                />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-extrabold text-amber-400">
                    LAMPIRAN SOP
                  </div>
                  <div className="text-xs font-bold leading-snug">
                    Checklist Harian, Mingguan &amp; Bulanan
                  </div>
                </div>
              </button>
            </div>
          </aside>

          {/* Right: Active Chapter or Checklist */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-4">
            {isChecklistSelected ? (
              <div className="space-y-4">
                {MANUAL_CHECKLISTS.map((grp) => (
                  <div
                    key={grp.periode}
                    className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg"
                  >
                    <div className="px-5 py-3.5 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-[10px] font-extrabold text-amber-400 uppercase tracking-wider">
                          JADWAL {grp.periode}
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-zinc-100 mt-0.5">
                          {grp.judul}
                        </h3>
                        <p className="text-[11px] text-zinc-400">{grp.subjudul}</p>
                      </div>
                    </div>
                    <div className="divide-y divide-zinc-800/80">
                      {grp.items.map((item, idx) => {
                        const key = `${grp.periode}-${idx}`;
                        const checked = Boolean(checkedTasks[key]);
                        return (
                          <div
                            key={key}
                            className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-800/30 transition-colors"
                          >
                            <label className="flex items-start gap-3 cursor-pointer flex-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCheckedTasks((prev) => ({ ...prev, [key]: !prev[key] }))
                                }
                                className="mt-1 rounded border-zinc-600 accent-emerald-500 cursor-pointer"
                              />
                              <div className="space-y-0.5">
                                <div
                                  className={`text-xs font-bold ${
                                    checked ? 'line-through text-zinc-500' : 'text-zinc-100'
                                  }`}
                                >
                                  {item.tugas}
                                </div>
                                <div className="text-[11px] text-zinc-400">{item.tujuan}</div>
                              </div>
                            </label>
                            {item.targetTab && onNavigateTab ? (
                              <button
                                type="button"
                                onClick={() => onNavigateTab(item.targetTab!)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-zinc-700 text-[11px] font-semibold transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                              >
                                <span>{item.menu}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="text-[11px] font-semibold text-zinc-400 shrink-0">
                                {item.menu}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {renderChapterCard(activeChapter, true)}

                {/* Prev / Next Chapter Navigation */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  {(() => {
                    const idx = MANUAL_CHAPTERS.findIndex((c) => c.id === activeChapter.id);
                    const prev = idx > 0 ? MANUAL_CHAPTERS[idx - 1] : null;
                    const next =
                      idx >= 0 && idx < MANUAL_CHAPTERS.length - 1
                        ? MANUAL_CHAPTERS[idx + 1]
                        : null;
                    return (
                      <>
                        {prev ? (
                          <button
                            type="button"
                            onClick={() => setSelectedId(prev.id)}
                            className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-300 cursor-pointer"
                          >
                            ← {prev.nomor}: {prev.judul}
                          </button>
                        ) : (
                          <div />
                        )}
                        {next ? (
                          <button
                            type="button"
                            onClick={() => setSelectedId(next.id)}
                            className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-emerald-300 cursor-pointer ml-auto"
                          >
                            {next.nomor}: {next.judul} →
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedId('lampiran-checklist')}
                            className="px-3.5 py-2 rounded-xl bg-amber-950/60 hover:bg-amber-900/60 border border-amber-600/40 text-xs font-bold text-amber-300 cursor-pointer ml-auto"
                          >
                            Lampiran: Checklist Harian/Mingguan/Bulanan →
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
