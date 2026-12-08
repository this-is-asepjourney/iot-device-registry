'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Printer, QrCode, Cpu, MapPin } from 'lucide-react';
import { Device } from '@/types';

interface QrLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  devices: Device[];
}

interface GeneratedLabel {
  device: Device;
  qrDataUrl: string;
}

export function QrLabelModal({ isOpen, onClose, devices }: QrLabelModalProps) {
  const [labels, setLabels] = useState<GeneratedLabel[]>([]);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!isOpen || devices.length === 0) {
      setLabels([]);
      return;
    }

    let cancelled = false;
    setGenerating(true);

    Promise.all(
      devices.map(async (device) => {
        const qrPayload = JSON.stringify({
          mcid: device.mcid,
          mac: device.macAddress,
        });
        const qrDataUrl = await QRCode.toDataURL(qrPayload, {
          width: 240,
          margin: 1,
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
        });
        return { device, qrDataUrl };
      })
    )
      .then((res) => {
        if (!cancelled) {
          setLabels(res);
          setGenerating(false);
        }
      })
      .catch(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, devices]);

  if (!isOpen) return null;

  const handlePrint = () => {
    const printWin = window.open('', '_blank', 'width=900,height=700');
    if (!printWin) return;

    const cardsHtml = labels
      .map(
        ({ device, qrDataUrl }) => `
      <div class="label-card">
        <img src="${qrDataUrl}" alt="${device.mcid}" class="qr-img" />
        <div class="label-info">
          <div class="mcid">${device.mcid}</div>
          <div class="mac">MAC: ${device.macAddress}</div>
          <div class="meta">${device.machineModel}</div>
          <div class="meta">${device.location}</div>
        </div>
      </div>`
      )
      .join('');

    printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Cetak Label QR IoT Registry (${labels.length})</title>
  <style>
    * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; }
    body { margin: 16px; background: #fff; color: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    .label-card {
      border: 1.5px dashed #94a3b8;
      border-radius: 8px;
      padding: 10px;
      display: flex;
      align-items: center;
      gap: 12px;
      page-break-inside: avoid;
    }
    .qr-img { width: 92px; height: 92px; flex-shrink: 0; }
    .label-info { min-width: 0; }
    .mcid { font-size: 15px; font-weight: 800; letter-spacing: 0.03em; margin-bottom: 3px; }
    .mac { font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #0369a1; margin-bottom: 4px; }
    .meta { font-size: 10px; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px; }
    @media print {
      body { margin: 6mm; }
    }
  </style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    printWin.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100">
                Generator Label QR Mesin ({devices.length} Perangkat)
              </h2>
              <p className="text-xs text-slate-400">
                Siap cetak untuk ditempel pada panel mesin / modul IoT
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={generating || labels.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold transition-all shadow-lg shadow-cyan-950/50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Semua Label</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {generating ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Membuat QR Code...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {labels.map(({ device, qrDataUrl }) => (
                <div
                  key={device.mcid}
                  className="flex items-center gap-4 p-3.5 rounded-xl bg-white text-slate-900 border border-slate-200 shadow-sm"
                >
                  <img
                    src={qrDataUrl}
                    alt={`QR ${device.mcid}`}
                    className="w-24 h-24 shrink-0 rounded-md border border-slate-200"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-extrabold tracking-tight text-slate-900 truncate">
                      {device.mcid}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-cyan-700 mt-0.5">
                      <Cpu className="w-3.5 h-3.5 shrink-0" />
                      <span>{device.macAddress}</span>
                    </div>
                    <div className="text-[11px] font-medium text-slate-600 truncate mt-1">
                      {device.machineModel}
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-slate-500 truncate mt-0.5">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{device.location}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
