import { NextResponse } from 'next/server';
import { cachedQueryD1, isCloudflareD1Configured, isPostgresConfigured } from '@/lib/d1';
import { Device } from '@/types';

interface DeviceRow {
  mcid: string;
  mac_address: string;
  normalized_mac: string;
  machine_model: string;
  location: string;
  status: 'Installed' | 'Maintenance' | 'Removed';
  installed_at: string;
  updated_at: string;
  notes: string | null;
  last_technician: string | null;
  last_seen_at: string | null;
  ip_address: string | null;
  firmware_version: string | null;
}

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    // SWR in-memory cache: 25s TTL, auto-purged on any device mutation (saves up to 98% D1 rows read)
    let results: DeviceRow[] = [];
    let fromCache = false;

    try {
      const res = await cachedQueryD1<DeviceRow>(
        'devices_all',
        `SELECT mcid, mac_address, normalized_mac, machine_model, location, status, installed_at, updated_at, notes, last_technician, last_seen_at, ip_address, firmware_version
         FROM devices
         ORDER BY updated_at DESC`,
        [],
        25,
        ['devices']
      );
      results = res.results;
      fromCache = Boolean(res.fromCache);
    } catch (colErr: unknown) {
      const msg = colErr instanceof Error ? colErr.message : String(colErr);
      if (msg.includes('no such column') || msg.includes('does not exist')) {
        const fallback = await cachedQueryD1<DeviceRow>(
          'devices_all_compat',
          `SELECT mcid, mac_address, normalized_mac, machine_model, location, status, installed_at, updated_at, notes, last_technician, NULL as last_seen_at, NULL as ip_address, NULL as firmware_version
           FROM devices
           ORDER BY updated_at DESC`,
          [],
          25,
          ['devices']
        );
        results = fallback.results;
        fromCache = Boolean(fallback.fromCache);
      } else {
        throw colErr;
      }
    }

    const formattedDevices: Device[] = results.map((row) => ({
      mcid: row.mcid,
      macAddress: row.mac_address,
      normalizedMac: row.normalized_mac,
      machineModel: row.machine_model,
      location: row.location,
      status: row.status,
      installedAt: row.installed_at,
      updatedAt: row.updated_at,
      notes: row.notes || undefined,
      lastTechnician: row.last_technician || undefined,
      lastSeenAt: row.last_seen_at || undefined,
      ipAddress: row.ip_address || undefined,
      firmwareVersion: row.firmware_version || undefined,
    }));

    return NextResponse.json({
      success: true,
      data: formattedDevices,
      cached: Boolean(fromCache),
      engine: isPostgresConfigured
        ? 'postgres'
        : isCloudflareD1Configured
          ? 'cloud-remote'
          : 'local-engine',
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
