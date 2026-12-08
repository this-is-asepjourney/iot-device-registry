'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Paperclip,
  Upload,
  Trash2,
  FileText,
  ExternalLink,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { Device, DeviceAttachment } from '@/types';
import {
  fetchDeviceAttachments,
  uploadDeviceAttachment,
  deleteDeviceAttachment,
} from '@/lib/device-service';
import { useAuth } from '@/context/AuthContext';
import { formatDate } from '@/lib/utils';

interface DeviceAttachmentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  device: Device | null;
}

export function DeviceAttachmentsModal({
  isOpen,
  onClose,
  device,
}: DeviceAttachmentsModalProps) {
  const { user, demoUser } = useAuth();
  const activeEmail = user?.email || demoUser?.email || 'admin@plant.local';

  const [attachments, setAttachments] = useState<DeviceAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState('');

  const loadAttachments = async (mcid: string) => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchDeviceAttachments(mcid);
      setAttachments(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat lampiran.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && device) {
      loadAttachments(device.mcid);
      setCaption('');
      setSelectedFile(null);
      setError('');
    }
  }, [isOpen, device]);

  if (!isOpen || !device) return null;

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Pilih file foto atau dokumen terlebih dahulu.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const created = await uploadDeviceAttachment({
        mcid: device.mcid,
        file: selectedFile,
        caption: caption.trim() || undefined,
        uploadedBy: activeEmail,
      });
      setAttachments((prev) => [created, ...prev]);
      setSelectedFile(null);
      setCaption('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah ke MinIO S3.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDeviceAttachment(id);
      setAttachments((prev) => prev.filter((a) => a.id !== id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus lampiran.');
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Paperclip className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-100 truncate">
                Bukti Foto & Lampiran — {device.mcid}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                MinIO S3 Storage • {device.macAddress} • {device.location}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Upload Form */}
        <form onSubmit={handleUpload} className="p-4 border-b border-slate-800 bg-slate-950/30 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-600 hover:border-cyan-500/60 bg-slate-900/70 text-xs text-slate-300 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="truncate">
                {selectedFile ? selectedFile.name : 'Pilih Foto / PDF (maks. 10MB)'}
              </span>
              <input
                type="file"
                accept="image/*,.pdf,.txt,.csv"
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </label>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Catatan foto (mis. Panel CNC sisi kanan)"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            {error ? (
              <div className="flex items-center gap-1.5 text-xs text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : (
              <span className="text-[11px] text-slate-500">
                Disimpan ke bucket MinIO <code className="text-slate-300">iot-registry-attachments</code>
              </span>
            )}
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-all cursor-pointer shrink-0"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{uploading ? 'Mengunggah...' : 'Upload ke MinIO'}</span>
            </button>
          </div>
        </form>

        {/* Attachment List */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">Memuat lampiran...</div>
          ) : attachments.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Belum ada foto bukti pemasangan atau dokumen untuk perangkat ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {attachments.map((att) => {
                const isImage = att.mimeType.startsWith('image/');
                const fileUrl = `/api/attachments/${encodeURIComponent(att.id)}`;
                return (
                  <div
                    key={att.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden flex flex-col"
                  >
                    {isImage ? (
                      <a href={fileUrl} target="_blank" rel="noreferrer" className="block h-36 bg-slate-950 overflow-hidden">
                        <img
                          src={fileUrl}
                          alt={att.fileName}
                          className="w-full h-full object-cover hover:scale-105 transition-transform"
                        />
                      </a>
                    ) : (
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="h-24 bg-slate-950 flex items-center justify-center text-slate-400 hover:text-cyan-400"
                      >
                        <FileText className="w-8 h-8" />
                      </a>
                    )}
                    <div className="p-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-200 truncate">
                          {att.fileName}
                        </div>
                        {att.caption && (
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {att.caption}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-1">
                          {formatBytes(att.fileSize)} • {formatDate(att.uploadedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800"
                          title="Buka file"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          onClick={() => handleDelete(att.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                          title="Hapus lampiran"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
