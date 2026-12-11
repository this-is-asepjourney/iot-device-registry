'use client';

import React, { useMemo } from 'react';
import {
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  Wrench,
  Clock,
  TrendingUp,
  Building2,
} from 'lucide-react';
import { Device, InstallationHistory, InstallationPlan, FACTORY_LIST } from '@/types';
import { extractFactory } from '@/lib/utils';

interface AnalyticsViewProps {
  devices: Device[];
  plans: InstallationPlan[];
  history: InstallationHistory[];
  onSelectFactory?: (factory: string) => void;
}

export function AnalyticsView({
  devices,
  plans,
  history,
  onSelectFactory,
}: AnalyticsViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const factoryStats = useMemo(() => {
    return FACTORY_LIST.map((factory) => {
      const fDevices = devices.filter((d) => extractFactory(d.location) === factory);
      const installed = fDevices.filter((d) => d.status === 'Installed').length;
      const maintenance = fDevices.filter((d) => d.status === 'Maintenance').length;
      const fPlans = plans.filter((p) => extractFactory(p.location || '') === factory);
      const planned = fPlans.filter((p) => p.status === 'Planned').length;
      const overdue = fPlans.filter(
        (p) => p.status === 'Planned' && p.targetDate && p.targetDate < todayStr
      ).length;
      const totalScope = installed + maintenance + planned;
      const pct = totalScope > 0 ? Math.round((installed / totalScope) * 100) : 0;

      return { factory, installed, maintenance, planned, overdue, totalScope, pct };
    });
  }, [devices, plans, todayStr]);

  const overduePlans = useMemo(() => {
    return plans
      .filter((p) => p.status === 'Planned' && p.targetDate && p.targetDate < todayStr)
      .sort((a, b) => (a.targetDate || '').localeCompare(b.targetDate || ''));
  }, [plans, todayStr]);

  const frequentIssues = useMemo(() => {
    const map = new Map<string, { mcid: string; replacements: number; maintenance: number; location: string }>();
    history.forEach((h) => {
      if (h.eventType === 'REPLACE_DEVICE' || (h.eventType === 'STATUS_CHANGE' && h.newStatus === 'Maintenance')) {
        const cur = map.get(h.mcid) || {
          mcid: h.mcid,
          replacements: 0,
          maintenance: 0,
          location: h.location,
        };
        if (h.eventType === 'REPLACE_DEVICE') cur.replacements++;
        else cur.maintenance++;
        map.set(h.mcid, cur);
      }
    });
    return Array.from(map.values())
      .sort((a, b) => b.replacements + b.maintenance - (a.replacements + a.maintenance))
      .slice(0, 6);
  }, [history]);

  const recentDailyActivity = useMemo(() => {
    const days: { date: string; label: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
      const count = history.filter((h) => h.timestamp.slice(0, 10) === iso).length;
      days.push({ date: iso, label, count });
    }
    const max = Math.max(1, ...days.map((d) => d.count));
    return { days, max };
  }, [history]);

  const overallProgress = useMemo(() => {
    const installedCount = devices.filter((d) => d.status === 'Installed').length;
    const maintenanceCount = devices.filter((d) => d.status === 'Maintenance').length;
    const plannedCount = plans.filter((p) => p.status === 'Planned').length;
    const totalScope = installedCount + maintenanceCount + plannedCount;
    const pct = totalScope > 0 ? Math.round((installedCount / totalScope) * 100) : 0;
    return { pct, plannedCount };
  }, [devices, plans]);

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Perangkat Aktif</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100 mt-1">
            {devices.filter((d) => d.status === 'Installed').length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Dari total {devices.length} mesin terdaftar
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Plan Terlambat (Overdue)</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-rose-400 mt-1">{overduePlans.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Melewati target tanggal pemasangan
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Sedang Maintenance</span>
            <Wrench className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400 mt-1">
            {devices.filter((d) => d.status === 'Maintenance').length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Memerlukan tindak lanjut teknisi</div>
        </div>

        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Progres Keseluruhan</span>
            <TrendingUp className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-cyan-400 mt-1">{overallProgress.pct}%</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Sisa {overallProgress.plannedCount} rencana berstatus Planned
          </div>
        </div>
      </div>

      {/* Factory Progress Heatmap */}
      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Progres Instalasi per Factory (A1 – D2)
              </h3>
              <p className="text-xs text-slate-400">
                Klik factory untuk langsung memfilter daftar perangkat
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {factoryStats.map((f) => (
            <button
              key={f.factory}
              onClick={() => onSelectFactory?.(f.factory)}
              className="text-left p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-cyan-500/40 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-100">Factory {f.factory}</span>
                <span className="text-xs font-mono font-semibold text-cyan-400">{f.pct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mt-2">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 transition-all"
                  style={{ width: `${f.pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
                <span>Installed: <b className="text-emerald-400">{f.installed}</b></span>
                <span>Plan: <b className="text-slate-200">{f.planned}</b></span>
                {f.overdue > 0 && (
                  <span className="text-rose-400 font-semibold">Overdue: {f.overdue}</span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Grid: 14-day Activity + Overdue & Top Issues */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 14-Day Activity Bar Chart */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">
              Aktivitas Registry 14 Hari Terakhir
            </h3>
          </div>
          <div className="flex items-end gap-1.5 h-36 pt-4">
            {recentDailyActivity.days.map((d) => {
              const heightPct = Math.max(4, Math.round((d.count / recentDailyActivity.max) * 100));
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group">
                  <span className="text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">
                    {d.count}
                  </span>
                  <div className="w-full flex items-end justify-center h-24">
                    <div
                      className="w-full max-w-[18px] rounded-t-md bg-gradient-to-t from-cyan-600 to-emerald-400/90 transition-all"
                      style={{ height: `${d.count === 0 ? 4 : heightPct}%`, opacity: d.count === 0 ? 0.25 : 1 }}
                      title={`${d.label}: ${d.count} event`}
                    />
                  </div>
                  <span className="text-[9px] text-slate-500 rotate-0 truncate w-full text-center">
                    {d.label.split(' ')[0]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Frequent Issues / Overdue Plans */}
        <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">
              Mesin Sering Ganti Modul / Maintenance & Plan Overdue
            </h3>
          </div>

          {frequentIssues.length === 0 && overduePlans.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Tidak ada mesin bermasalah berulang atau rencana instalasi yang terlambat.
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {overduePlans.slice(0, 4).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-rose-300">{p.mcid}</span>
                    <span className="text-slate-400 ml-2 truncate">{p.location || 'Lokasi belum diset'}</span>
                  </div>
                  <span className="text-[11px] font-mono text-rose-400 shrink-0">
                    Target: {p.targetDate}
                  </span>
                </div>
              ))}
              {frequentIssues.map((item) => (
                <div
                  key={item.mcid}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-200">{item.mcid}</span>
                    <span className="text-slate-500 ml-2 truncate">{item.location}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px]">
                    {item.replacements > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300">
                        {item.replacements}x Ganti
                      </span>
                    )}
                    {item.maintenance > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">
                        {item.maintenance}x Maint
                      </span>
                    )}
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
