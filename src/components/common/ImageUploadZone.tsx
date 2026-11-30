import React, { useState, useRef } from 'react';
import {
  Camera,
  UploadCloud,
  X,
  Eye,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Plus,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
} from 'lucide-react';
import { api } from '../../api/client';

interface ImageUploadZoneProps {
  label?: string;
  sublabel?: string;
  value?: string; // base64 or URL or joined with '|||'
  values?: string[]; // array of base64/URL images
  onChange?: (base64: string) => void;
  onValuesChange?: (images: string[]) => void;
  multiple?: boolean;
  required?: boolean;
}

export const ImageUploadZone: React.FC<ImageUploadZoneProps> = ({
  label = 'Sisipkan Foto Nota / Bukti Fisik',
  sublabel = 'Lampirkan foto nota, surat jalan, atau faktur fisik asli',
  value,
  values,
  onChange,
  onValuesChange,
  multiple = false,
  required = false,
}) => {
  const [previewModalImg, setPreviewModalImg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [processing, setProcessing] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string>('');
  const [cloudWarning, setCloudWarning] = useState<string>('');
  const [cloudSuccessMsg, setCloudSuccessMsg] = useState<string>('');
  const [brokenIndices, setBrokenIndices] = useState<Record<number, boolean>>({});

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Compute current list of images
  const currentImages: string[] = React.useMemo(() => {
    if (values && values.length > 0) return values;
    if (value) {
      return value.split('|||').map((s) => s.trim()).filter(Boolean);
    }
    return [];
  }, [value, values]);

  React.useEffect(() => {
    setBrokenIndices({});
  }, [value, values]);

  // Fast & lightweight image compressor using Canvas (~55-75 KB crisp JPEG)
  const compressFile = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      const safetyTimer = setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Waktu kompresi gambar habis (timeout)'));
      }, 4500);

      img.onload = () => {
        clearTimeout(safetyTimer);
        try {
          const canvas = document.createElement('canvas');
          const MAX_DIMENSION = 840;
          const maxSide = Math.max(img.width || 1, img.height || 1);
          const scale = Math.min(1, MAX_DIMENSION / maxSide);
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const compressed = canvas.toDataURL('image/jpeg', 0.68);
            URL.revokeObjectURL(objectUrl);
            resolve(compressed);
          } else {
            const reader = new FileReader();
            reader.onload = (re) => {
              URL.revokeObjectURL(objectUrl);
              resolve(re.target?.result as string);
            };
            reader.readAsDataURL(file);
          }
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };

      img.onerror = () => {
        clearTimeout(safetyTimer);
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Gagal memuat file gambar'));
      };

      img.src = objectUrl;
    });
  };

  const offloadToCloudOrFallback = async (
    compressedDataUrl: string
  ): Promise<{ url: string; storage: string }> => {
    try {
      const res = await Promise.race([
        api.uploadBuktiImage(compressedDataUrl, 'nota'),
        new Promise<{ url: string; storage: string }>((resolve) =>
          setTimeout(() => resolve({ url: compressedDataUrl, storage: 'INLINE_COMPRESSED' }), 15000)
        ),
      ]);
      return {
        url: res?.url || compressedDataUrl,
        storage: res?.storage || 'INLINE_COMPRESSED',
      };
    } catch {
      return { url: compressedDataUrl, storage: 'INLINE_COMPRESSED' };
    }
  };

  const processFiles = async (files: FileList | File[]) => {
    setUploadError('');
    const validFiles: File[] = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f.type.startsWith('image/')) {
        validFiles.push(f);
      }
    }

    if (validFiles.length === 0) {
      setUploadError('Pilih file gambar valid (JPG, PNG, WEBP).');
      return;
    }

    setProcessing(true);
    setCloudWarning('');
    setCloudSuccessMsg('');
    try {
      const finalResults: string[] = [];
      let anyNonCloud = false;
      let anyCloudSaved = false;
      for (const file of validFiles) {
        try {
          const compressed = await compressFile(file);
          const stored = await offloadToCloudOrFallback(compressed);
          finalResults.push(stored.url);
          const isCloudPersisted =
            stored.storage === 'SUPABASE_STORAGE' || stored.storage === 'SUPABASE_CLOUD';
          if (isCloudPersisted) {
            anyCloudSaved = true;
          } else {
            anyNonCloud = true;
          }
        } catch (err: any) {
          console.warn('Compress error on file:', file.name, err);
        }
      }

      if (anyNonCloud) {
        setCloudWarning(
          'Peringatan: Koneksi Cloud Supabase belum terhubung. Foto sementara tersimpan lokal — pastikan Pengaturan Supabase tersambung agar aman saat server restart.'
        );
      } else if (anyCloudSaved) {
        setCloudSuccessMsg(
          'Foto capture berhasil diunggah & tersimpan permanen di Cloud Supabase (aman meski di-refresh atau server restart).'
        );
      }

      if (finalResults.length === 0) {
        throw new Error('Semua gambar gagal diproses.');
      }

      if (multiple) {
        const nextList = [...currentImages, ...finalResults];
        if (onValuesChange) onValuesChange(nextList);
        if (onChange) onChange(nextList.join('|||'));
      } else {
        const single = finalResults[0];
        if (onChange) onChange(single);
        if (onValuesChange) onValuesChange([single]);
      }
    } catch (err: any) {
      setUploadError(err.message || 'Gagal memproses gambar');
    } finally {
      setProcessing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleMove = (index: number, direction: 'LEFT' | 'RIGHT') => {
    const targetIndex = direction === 'LEFT' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= currentImages.length) return;
    const next = [...currentImages];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    if (onValuesChange) onValuesChange(next);
    if (onChange) onChange(next.join('|||'));
  };

  const handleRemoveSingle = (indexToRemove: number) => {
    const updated = currentImages.filter((_, idx) => idx !== indexToRemove);
    if (onValuesChange) onValuesChange(updated);
    if (onChange) onChange(updated.join('|||'));
  };

  const handleClearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onChange) onChange('');
    if (onValuesChange) onValuesChange([]);
    setUploadError('');
    setCloudWarning('');
    setCloudSuccessMsg('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold text-zinc-800 dark:text-slate-100">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        {currentImages.length > 0 && (
          <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold flex items-center space-x-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>
              {currentImages.length} Lembar Capture Siap {multiple ? 'Disimpan (Terurut)' : ''}
            </span>
          </span>
        )}
      </div>

      {/* Hidden Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple={multiple}
        onChange={handleFileChange}
        className="hidden"
      />

      {uploadError && (
        <div className="p-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-rose-800 dark:text-rose-300 text-[11px] flex items-center space-x-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {cloudSuccessMsg && (
        <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-emerald-900 dark:text-emerald-200 text-[11px] font-medium flex items-start space-x-2 leading-relaxed">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>{cloudSuccessMsg}</span>
        </div>
      )}

      {cloudWarning && (
        <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-lg text-amber-900 dark:text-amber-200 text-[11px] font-medium flex items-start space-x-2 leading-relaxed">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{cloudWarning}</span>
        </div>
      )}

      {/* Dropzone when empty */}
      {currentImages.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-xl p-3.5 text-center transition-all ${
            isDragging
              ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/40'
              : 'border-zinc-300 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/60 hover:bg-zinc-100 dark:hover:bg-slate-800 hover:border-zinc-400'
          }`}
        >
          {processing ? (
            <div className="py-2.5 text-xs text-amber-800 dark:text-amber-300 font-semibold flex items-center justify-center space-x-2">
              <RefreshCw className="w-4 h-4 animate-spin text-amber-600 dark:text-amber-400" />
              <span>Memproses &amp; mengompresi gambar bukti...</span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-center space-x-2 text-zinc-500 dark:text-slate-400">
                <Camera className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <UploadCloud className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              </div>
              <div>
                <p className="text-xs font-bold text-zinc-800 dark:text-slate-100">
                  Ambil Foto Nota Fisik {multiple ? '(Bisa Multi-Capture: Lembar 1 s/d 8+)' : ''}
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-slate-400 mt-0.5">{sublabel}</p>
              </div>

              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Kamera HP (Capture 1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-zinc-200 dark:bg-slate-700/80 hover:bg-zinc-300 dark:hover:bg-slate-700 text-zinc-800 dark:text-slate-100 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  <UploadCloud className="w-3.5 h-3.5 text-zinc-600 dark:text-slate-300" />
                  <span>Pilih File Galeri</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Attached Images View (Multi or Single with Sorting Controls) */
        <div className="space-y-2">
          {multiple && (
            <div className="flex items-center justify-between bg-amber-50/80 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-950 dark:text-amber-200">
              <span className="font-semibold flex items-center gap-1">
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                Urutan Lembar: Gunakan panah ◄ ► pada setiap foto untuk menyusun halaman 1, 2, dst.
              </span>
              <span className="font-bold font-mono bg-amber-200/80 dark:bg-amber-900/60 px-1.5 py-0.5 rounded text-[10px]">
                {currentImages.length} Lembar
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {currentImages.map((img, idx) => (
              <div
                key={idx}
                className="relative rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-1.5 shadow-2xs group flex flex-col items-center"
              >
                <div
                  onClick={() => !brokenIndices[idx] && setPreviewModalImg(img)}
                  className={`relative w-full h-24 rounded-lg overflow-hidden border border-zinc-200 dark:border-slate-700/80 ${
                    brokenIndices[idx] ? 'bg-rose-50 dark:bg-rose-950/40 flex flex-col items-center justify-center p-2 text-center' : 'cursor-pointer bg-zinc-950'
                  }`}
                >
                  {brokenIndices[idx] ? (
                    <>
                      <ImageIcon className="w-5 h-5 text-rose-400 mb-1" />
                      <span className="text-[9px] font-bold text-rose-800 dark:text-rose-300 leading-tight">
                        Foto lama hilang · Klik × &amp; upload ulang
                      </span>
                    </>
                  ) : (
                    <>
                      <img
                        src={img}
                        alt={`Nota Lembar ${idx + 1}`}
                        onError={() => setBrokenIndices((prev) => ({ ...prev, [idx]: true }))}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Eye className="w-4 h-4 text-white" />
                      </div>
                    </>
                  )}
                  <span className="absolute top-1 left-1 bg-amber-600 text-[9px] font-black text-white px-1.5 py-0.5 rounded shadow-xs">
                    Hal {idx + 1}
                  </span>
                </div>

                <div className="w-full flex items-center justify-between pt-1.5 px-0.5 text-[10px] text-zinc-600 dark:text-slate-300">
                  <div className="flex items-center space-x-0.5">
                    {multiple && currentImages.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleMove(idx, 'LEFT')}
                          disabled={idx === 0}
                          className="p-1 rounded bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-200 dark:hover:bg-slate-700 text-zinc-700 dark:text-slate-200 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                          title="Geser halaman ke kiri"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(idx, 'RIGHT')}
                          disabled={idx === currentImages.length - 1}
                          className="p-1 rounded bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-200 dark:hover:bg-slate-700 text-zinc-700 dark:text-slate-200 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                          title="Geser halaman ke kanan"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    <span className="font-bold text-zinc-800 dark:text-slate-100 text-[10px] ml-1">
                      Lembar {idx + 1}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSingle(idx)}
                    className="text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                    title="Hapus foto lembar ini"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {/* Add More Button if multiple */}
            {multiple && (
              <div className="rounded-xl border-2 border-dashed border-amber-300 dark:border-amber-700/80 bg-amber-50/50 dark:bg-amber-950/40 hover:bg-amber-100/70 dark:hover:bg-amber-900/60 flex flex-col items-center justify-center p-3 text-center gap-1.5 transition-colors min-h-[120px]">
                <span className="text-[11px] font-black text-amber-900 dark:text-amber-200">
                  + Capture Lembar {currentImages.length + 1}
                </span>
                <span className="text-[9px] text-zinc-500 dark:text-slate-400">Ambil lembar selanjutnya</span>
                <div className="flex gap-1.5 mt-1">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-md text-[10px] font-bold flex items-center gap-1 shadow-2xs cursor-pointer"
                    title="Buka Kamera HP untuk foto lembar berikutnya"
                  >
                    <Camera className="w-3 h-3" />
                    <span>Kamera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2 py-1 bg-zinc-200 dark:bg-slate-700/80 hover:bg-zinc-300 dark:hover:bg-slate-700 text-zinc-800 dark:text-slate-100 rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Pilih file dari galeri"
                  >
                    <UploadCloud className="w-3 h-3" />
                    <span>Galeri</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-between items-center text-[10px] text-zinc-500 dark:text-slate-400 px-0.5 pt-1">
            <span>
              {currentImages.length} lembar bukti nota tersusun rapi.{' '}
              {multiple ? 'Klik thumbnail untuk pratinjau zoom.' : ''}
            </span>
            <button
              type="button"
              onClick={handleClearAll}
              className="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 font-semibold cursor-pointer"
            >
              Hapus Semua Foto
            </button>
          </div>
        </div>
      )}

      {/* Lightbox Modal */}
      {previewModalImg && (
        <div
          onClick={() => setPreviewModalImg(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 cursor-zoom-out animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl max-h-[85vh] bg-zinc-900 rounded-xl overflow-hidden border border-zinc-700 p-2 shadow-2xl"
          >
            <button
              onClick={() => setPreviewModalImg(null)}
              className="absolute top-3 right-3 text-white bg-black/60 rounded-full p-1.5 hover:bg-black/90 cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={previewModalImg}
              alt="Pratinjau Penuh"
              className="max-h-[80vh] w-auto max-w-full rounded object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
