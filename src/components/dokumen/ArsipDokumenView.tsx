import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
  AlertCircle,
  CheckCircle2,
  File as FileIcon,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import {
  DAFTAR_DIVISI,
  type DokumenPerusahaan,
  type KategoriDokumenPerusahaan,
} from '../../server/types.ts';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const KATEGORI_OPTIONS: Array<{ value: KategoriDokumenPerusahaan; label: string }> = [
  { value: 'LEGALITAS', label: 'Legalitas & Izin' },
  { value: 'KONTRAK', label: 'Kontrak & MoU' },
  { value: 'KEUANGAN', label: 'Keuangan & Pajak' },
  { value: 'SDM', label: 'SDM & Karyawan' },
  { value: 'ARMADA_ASET', label: 'Armada & Aset' },
  { value: 'OPERASIONAL', label: 'Operasional' },
  { value: 'LAINNYA', label: 'Lainnya' },
];

const KATEGORI_LABEL_MAP: Record<KategoriDokumenPerusahaan, string> = {
  LEGALITAS: 'Legalitas & Izin',
  KONTRAK: 'Kontrak & MoU',
  KEUANGAN: 'Keuangan & Pajak',
  SDM: 'SDM & Karyawan',
  ARMADA_ASET: 'Armada & Aset',
  OPERASIONAL: 'Operasional',
  LAINNYA: 'Lainnya',
};

const DIVISI_OPTIONS: string[] = ['Umum / Perusahaan', ...DAFTAR_DIVISI.map((d) => d.nama)];

const ACCEPT_ATTR =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.zip,.rar';

const PREVIEWABLE_EXTS = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp']);

function formatFileSize(bytes: number): string {
  const num = Math.max(0, Number(bytes) || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileTypeIcon(ext: string) {
  const e = String(ext || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'webp'].includes(e)) return FileImage;
  if (['xls', 'xlsx', 'csv'].includes(e)) return FileSpreadsheet;
  if (['zip', 'rar'].includes(e)) return FileArchive;
  if (['pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt'].includes(e)) return FileText;
  return FileIcon;
}

function stripExtensionForTitle(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  const raw = idx > 0 ? fileName.slice(0, idx) : fileName;
  return raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('Gagal membaca isi file'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat'));
    reader.readAsDataURL(file);
  });
}

export const ArsipDokumenView: React.FC = () => {
  const [documents, setDocuments] = useState<DokumenPerusahaan[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKategori, setSelectedKategori] = useState<'ALL' | KategoriDokumenPerusahaan>('ALL');
  const [selectedDivisi, setSelectedDivisi] = useState<string>('ALL');

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [judulInput, setJudulInput] = useState('');
  const [kategoriInput, setKategoriInput] = useState<KategoriDokumenPerusahaan>('LEGALITAS');
  const [divisiInput, setDivisiInput] = useState('Umum / Perusahaan');
  const [catatanInput, setCatatanInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Edit metadata modal state
  const [editingDoc, setEditingDoc] = useState<DokumenPerusahaan | null>(null);
  const [editJudul, setEditJudul] = useState('');
  const [editKategori, setEditKategori] = useState<KategoriDokumenPerusahaan>('LAINNYA');
  const [editDivisi, setEditDivisi] = useState('Umum / Perusahaan');
  const [editCatatan, setEditCatatan] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Preview modal state
  const [previewDoc, setPreviewDoc] = useState<DokumenPerusahaan | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Delete confirmation modal state
  const [deletingDoc, setDeletingDoc] = useState<DokumenPerusahaan | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Per-row download busy state
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await api.getDokumenPerusahaan();
      setDocuments(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memuat daftar berkas perusahaan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  // Revoke object URL on preview close/unmount
  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  const showToastSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => {
      setSuccessMsg((prev) => (prev === msg ? '' : prev));
    }, 4500);
  };

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (selectedKategori !== 'ALL' && doc.kategori !== selectedKategori) return false;
      if (selectedDivisi !== 'ALL' && doc.divisi !== selectedDivisi) return false;
      if (!q) return true;
      return (
        doc.judul.toLowerCase().includes(q) ||
        doc.namaFileAsli.toLowerCase().includes(q) ||
        (doc.catatan || '').toLowerCase().includes(q) ||
        doc.divisi.toLowerCase().includes(q) ||
        doc.ekstensi.toLowerCase().includes(q) ||
        (KATEGORI_LABEL_MAP[doc.kategori] || '').toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, selectedKategori, selectedDivisi]);

  const stats = useMemo(() => {
    const totalBytes = documents.reduce((s, d) => s + (Number(d.ukuranByte) || 0), 0);
    const cloudSynced = documents.filter(
      (d) => d.storageMode === 'SUPABASE_STORAGE' || d.storageMode === 'SUPABASE_CLOUD'
    ).length;
    const latest = documents[0];
    return {
      totalCount: documents.length,
      totalSizeLabel: formatFileSize(totalBytes),
      cloudSynced,
      latestDate: latest ? `${latest.tanggalUnggah} · ${latest.jamUnggah.slice(0, 5)}` : 'Belum ada',
    };
  }, [documents]);

  const resetUploadForm = () => {
    setSelectedFile(null);
    setJudulInput('');
    setKategoriInput('LEGALITAS');
    setDivisiInput('Umum / Perusahaan');
    setCatatanInput('');
    setUploadError('');
    setIsDragging(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const openUploadModal = () => {
    resetUploadForm();
    setUploadOpen(true);
  };

  const handlePickFile = (file: File | null) => {
    setUploadError('');
    if (!file) return;
    if (file.size <= 0) {
      setUploadError('File yang dipilih kosong.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError(
        `Ukuran file (${formatFileSize(file.size)}) melebihi batas maksimal 15 MB per berkas.`
      );
      return;
    }
    setSelectedFile(file);
    if (!judulInput.trim()) {
      setJudulInput(stripExtensionForTitle(file.name));
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');
    if (!selectedFile) {
      setUploadError('Silakan pilih file yang ingin diunggah terlebih dahulu.');
      return;
    }
    const cleanJudul = judulInput.trim();
    if (!cleanJudul) {
      setUploadError('Judul berkas wajib diisi.');
      return;
    }

    setUploading(true);
    try {
      const dataBase64 = await readFileAsBase64(selectedFile);
      const created = await api.uploadDokumenPerusahaan({
        judul: cleanJudul,
        kategori: kategoriInput,
        divisi: divisiInput,
        catatan: catatanInput.trim() || undefined,
        namaFileAsli: selectedFile.name,
        dataBase64,
        diunggahOleh: 'Admin',
      });
      setDocuments((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
      setUploadOpen(false);
      resetUploadForm();
      showToastSuccess(`Berkas "${created.judul}" berhasil diunggah dan tersimpan.`);
    } catch (err: any) {
      setUploadError(err?.message || 'Gagal mengunggah berkas.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc: DokumenPerusahaan) => {
    setDownloadingId(doc.id);
    setErrorMsg('');
    try {
      const url = api.getDokumenDownloadUrl(doc.id, false);
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        let msg = 'Gagal mengunduh berkas.';
        try {
          const j = await res.json();
          if (j?.message) msg = j.message;
        } catch {
          // Non-JSON response
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = doc.namaFileAsli || `${doc.judul}.${doc.ekstensi}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengunduh file berkas.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenPreview = async (doc: DokumenPerusahaan) => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewDoc(doc);
    setPreviewError('');
    setPreviewLoading(true);
    try {
      const url = api.getDokumenDownloadUrl(doc.id, true);
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        let msg = 'Gagal memuat pratinjau berkas.';
        try {
          const j = await res.json();
          if (j?.message) msg = j.message;
        } catch {
          // Ignore
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      setPreviewBlobUrl(URL.createObjectURL(blob));
    } catch (err: any) {
      setPreviewError(err?.message || 'Pratinjau berkas gagal dimuat.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleClosePreview = () => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewDoc(null);
    setPreviewError('');
  };

  const openEditModal = (doc: DokumenPerusahaan) => {
    setEditingDoc(doc);
    setEditJudul(doc.judul);
    setEditKategori(doc.kategori);
    setEditDivisi(doc.divisi || 'Umum / Perusahaan');
    setEditCatatan(doc.catatan || '');
    setEditError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setEditError('');
    if (!editJudul.trim()) {
      setEditError('Judul berkas wajib diisi.');
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await api.updateDokumenPerusahaan(editingDoc.id, {
        judul: editJudul.trim(),
        kategori: editKategori,
        divisi: editDivisi,
        catatan: editCatatan.trim(),
      });
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setEditingDoc(null);
      showToastSuccess(`Informasi berkas "${updated.judul}" berhasil diperbarui.`);
    } catch (err: any) {
      setEditError(err?.message || 'Gagal memperbarui berkas.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingDoc) return;
    setDeletingBusy(true);
    setErrorMsg('');
    try {
      await api.deleteDokumenPerusahaan(deletingDoc.id);
      const removedTitle = deletingDoc.judul;
      setDocuments((prev) => prev.filter((d) => d.id !== deletingDoc.id));
      setDeletingDoc(null);
      showToastSuccess(`Berkas "${removedTitle}" berhasil dihapus.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menghapus berkas.');
      setDeletingDoc(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Arsip Berkas Perusahaan
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Unggah, simpan, cari, dan unduh dokumen penting perusahaan seperti legalitas, kontrak, pajak, berkas armada, dan dokumen SDM.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadDocuments()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={openUploadModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Unggah Berkas</span>
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="p-1 text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-800 dark:text-rose-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="p-1 text-rose-600 hover:text-rose-800 dark:text-rose-400 cursor-pointer"
            aria-label="Tutup peringatan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Single-Elevation Summary Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Berkas Tersimpan</p>
          <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {stats.totalCount}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Ukuran Arsip</p>
          <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {stats.totalSizeLabel}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tersinkron ke Cloud</p>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
            {stats.cloudSynced} / {stats.totalCount}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Unggahan Terakhir</p>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
            {stats.latestDate}
          </p>
        </div>
      </div>

      {/* Main Archive Surface: Toolbar + High-Density Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Filter & Search Toolbar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul berkas, nama file, catatan, atau format (PDF, XLSX, JPG)..."
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="arsip-divisi-filter" className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Divisi:
              </label>
              <select
                id="arsip-divisi-filter"
                value={selectedDivisi}
                onChange={(e) => setSelectedDivisi(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="ALL">Semua Divisi</option>
                {DIVISI_OPTIONS.map((div) => (
                  <option key={div} value={div}>
                    {div}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Interactive Category Filter Bar */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedKategori('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedKategori === 'ALL'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Semua Kategori ({documents.length})
            </button>
            {KATEGORI_OPTIONS.map((opt) => {
              const count = documents.filter((d) => d.kategori === opt.value).length;
              const isActive = selectedKategori === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSelectedKategori(opt.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                  {count > 0 ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>
        </div>

        {/* Table Content / Loading / Empty */}
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="px-4 py-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-56 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-80 rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
                <div className="h-8 w-36 rounded bg-slate-100 dark:bg-slate-800/70" />
              </div>
            ))}
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <FolderOpen className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-3">
              {documents.length === 0
                ? 'Belum ada berkas perusahaan yang diunggah'
                : 'Tidak ada berkas yang cocok dengan filter'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              {documents.length === 0
                ? 'Simpan dokumen PDF, Word, Excel, foto STNK/akta, kontrak kerja, atau arsip lainnya agar mudah diakses dan diunduh kapan saja.'
                : 'Coba ubah kata kunci pencarian, kategori, atau divisi untuk menampilkan berkas lainnya.'}
            </p>
            <div className="mt-5">
              {documents.length === 0 ? (
                <button
                  type="button"
                  onClick={openUploadModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Unggah Berkas Pertama</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedKategori('ALL');
                    setSelectedDivisi('ALL');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Dokumen &amp; Nama File</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kategori &amp; Divisi</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Ukuran</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tanggal Unggah</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs sm:text-sm">
                {filteredDocuments.map((doc) => {
                  const IconComp = getFileTypeIcon(doc.ekstensi);
                  const canPreview = PREVIEWABLE_EXTS.has(String(doc.ekstensi || '').toLowerCase());
                  const isDownloading = downloadingId === doc.id;
                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 min-w-[260px]">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-300 mt-0.5">
                            <IconComp className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                              {doc.judul}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              <span className="truncate max-w-[240px]" title={doc.namaFileAsli}>
                                {doc.namaFileAsli}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{doc.ekstensi.toUpperCase()}</span>
                              <span aria-hidden="true">·</span>
                              <span>{doc.diunggahOleh || 'Admin'}</span>
                            </div>
                            {doc.catatan && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                                {doc.catatan}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap align-top">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {KATEGORI_LABEL_MAP[doc.kategori] || doc.kategori}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {doc.divisi || 'Umum / Perusahaan'}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {formatFileSize(doc.ukuranByte)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap align-top">
                        <p className="font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                          {doc.tanggalUnggah}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {doc.jamUnggah?.slice(0, 5)} WIB
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canPreview && (
                            <button
                              type="button"
                              onClick={() => void handleOpenPreview(doc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Lihat pratinjau berkas"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Lihat</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDownload(doc)}
                            disabled={isDownloading}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
                            title="Download berkas ke perangkat"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{isDownloading ? 'Mengunduh...' : 'Download'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(doc)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Edit informasi berkas"
                            aria-label={`Edit ${doc.judul}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingDoc(doc)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                            title="Hapus berkas"
                            aria-label={`Hapus ${doc.judul}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* UPLOAD MODAL */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-doc-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2
                  id="upload-doc-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Unggah Berkas Perusahaan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Mendukung PDF, Word, Excel, CSV, PowerPoint, Gambar (PNG/JPG/WEBP), TXT, ZIP, RAR · Maks. 15 MB
                </p>
              </div>
              <button
                type="button"
                onClick={() => !uploading && setUploadOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup modal unggah"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="p-5 space-y-4">
              {uploadError && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {/* Drag-and-drop File Dropzone */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Pilih File *
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    handlePickFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/70 dark:bg-slate-950/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPT_ATTR}
                    onChange={(e) => handlePickFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  {selectedFile ? (
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 break-all">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {formatFileSize(selectedFile.size)} · Klik untuk mengganti file
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Klik untuk memilih file atau seret file ke sini
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Ukuran maksimal 15 MB per file
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="upload-judul"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Judul Berkas *
                </label>
                <input
                  id="upload-judul"
                  type="text"
                  value={judulInput}
                  onChange={(e) => setJudulInput(e.target.value)}
                  placeholder="Contoh: NPWP PT Wijaya Agro Perkasa, STNK Truk BG 8123 XX"
                  maxLength={140}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="upload-kategori"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Kategori
                  </label>
                  <select
                    id="upload-kategori"
                    value={kategoriInput}
                    onChange={(e) => setKategoriInput(e.target.value as KategoriDokumenPerusahaan)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  >
                    {KATEGORI_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="upload-divisi"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Divisi / Unit Terkait
                  </label>
                  <select
                    id="upload-divisi"
                    value={divisiInput}
                    onChange={(e) => setDivisiInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  >
                    {DIVISI_OPTIONS.map((div) => (
                      <option key={div} value={div}>
                        {div}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="upload-catatan"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Catatan / Keterangan (Opsional)
                </label>
                <textarea
                  id="upload-catatan"
                  rows={2}
                  value={catatanInput}
                  onChange={(e) => setCatatanInput(e.target.value)}
                  maxLength={500}
                  placeholder="Contoh: Berlaku sampai Desember 2027, dokumen asli disimpan di brankas kantor"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  disabled={uploading}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Mengunggah...' : 'Simpan & Unggah'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT INFO MODAL */}
      {editingDoc && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-doc-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="edit-doc-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Edit Informasi Berkas
              </h2>
              <button
                type="button"
                onClick={() => !savingEdit && setEditingDoc(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Tutup modal edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              {editError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
                  {editError}
                </div>
              )}

              <div className="text-xs text-slate-500 dark:text-slate-400">
                File asli: <span className="font-mono text-slate-700 dark:text-slate-300">{editingDoc.namaFileAsli}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Judul Berkas *
                </label>
                <input
                  type="text"
                  value={editJudul}
                  onChange={(e) => setEditJudul(e.target.value)}
                  maxLength={140}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={editKategori}
                    onChange={(e) => setEditKategori(e.target.value as KategoriDokumenPerusahaan)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {KATEGORI_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Divisi
                  </label>
                  <select
                    value={editDivisi}
                    onChange={(e) => setEditDivisi(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {DIVISI_OPTIONS.map((div) => (
                      <option key={div} value={div}>
                        {div}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Catatan
                </label>
                <textarea
                  rows={2}
                  value={editCatatan}
                  onChange={(e) => setEditCatatan(e.target.value)}
                  maxLength={500}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingDoc(null)}
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PREVIEW MODAL (PDF & IMAGE) */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-doc-title"
        >
          <div className="w-full max-w-4xl h-[85vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="preview-doc-title"
                  className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate"
                >
                  {previewDoc.judul}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {previewDoc.namaFileAsli} · {formatFileSize(previewDoc.ukuranByte)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownload(previewDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 dark:bg-slate-950 overflow-auto flex items-center justify-center p-4">
              {previewLoading ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Memuat pratinjau berkas...</p>
              ) : previewError ? (
                <div className="text-center space-y-2 max-w-sm">
                  <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
                  <p className="text-xs text-rose-600 dark:text-rose-400">{previewError}</p>
                </div>
              ) : previewBlobUrl ? (
                previewDoc.ekstensi.toLowerCase() === 'pdf' ? (
                  <iframe
                    src={previewBlobUrl}
                    title={previewDoc.judul}
                    className="w-full h-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                  />
                ) : (
                  <img
                    src={previewBlobUrl}
                    alt={previewDoc.judul}
                    className="max-w-full max-h-full object-contain rounded-lg shadow-sm"
                  />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingDoc && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-doc-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <div>
              <h2
                id="delete-doc-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Hapus Berkas Perusahaan?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                Berkas <span className="font-semibold text-slate-900 dark:text-slate-100">&ldquo;{deletingDoc.judul}&rdquo;</span> ({deletingDoc.namaFileAsli}) akan dihapus dari arsip lokal dan Cloud. Tindakan ini tidak dapat dibatalkan.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeletingDoc(null)}
                disabled={deletingBusy}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deletingBusy}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deletingBusy ? 'Menghapus...' : 'Ya, Hapus Berkas'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
