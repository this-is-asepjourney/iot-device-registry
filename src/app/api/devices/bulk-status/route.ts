import { NextResponse } from 'next/server';
import { queryD1, executeD1Batch } from '@/lib/d1';
import { normalizeMcid } from '@/lib/utils';
import { BulkStatusPayload, DeviceStatus } from '@/types';

interface DeviceRow {
  mcid: string;
  mac_address: string;
  normalized_mac: string;
  machine_model: string;
  location: string;
  status: DeviceStatus;
  notes: string | null;
}

export async function POST(request: Request) {
  try {
    const payload: BulkStatusPayload = await request.json();
    const validStatuses: DeviceStatus[] = ['Installed', 'Maintenance', 'Removed'];

    if (!Array.isArray(payload.mcids) || payload.mcids.length === 0) {
      return NextResponse.json({ success: false, error: 'Pilih minimal 1 perangkat.' }, { status: 400 });
    }

    if (!validStatuses.includes(payload.newStatus)) {
      return NextResponse.json({ success: false, error: 'Status target tidak valid.' }, { status: 400 });
    }

    const uniqueMcids = Array.from(new Set(payload.mcids.map(normalizeMcid).filter(Boolean)));
    const now = new Date().toISOString();
    const technician = payload.technicianEmail || 'admin@plant.local';

    const placeholders = uniqueMcids.map(() => '?').join(', ');
    const { results: existingDevices } = await queryD1<DeviceRow>(
      `SELECT mcid, mac_address, normalized_mac, machine_model, location, status, notes
       FROM devices
       WHERE mcid IN (${placeholders})`,
      uniqueMcids
    );

    if (existingDevices.length === 0) {
      return NextResponse.json({ success: false, error: 'Tidak ada perangkat yang cocok ditemukan.' }, { status: 404 });
    }

    // If reactivating Removed devices to Installed/Maintenance, check MAC conflicts first
    if (payload.newStatus !== 'Removed') {
      for (const dev of existingDevices) {
        if (dev.status === 'Removed') {
          const macRes = await queryD1<{ mcid: string }>(
            'SELECT mcid FROM mac_index WHERE normalized_mac = ? LIMIT 1',
            [dev.normalized_mac]
          );
          if (macRes.results.length > 0 && macRes.results[0].mcid !== dev.mcid) {
            return NextResponse.json(
              {
                success: false,
                error: `Gagal bulk update: MAC [${dev.mac_address}] pada MCID [${dev.mcid}] sedang dipakai oleh MCID [${macRes.results[0].mcid}].`,
              },
              { status: 409 }
            );
          }
        }
      }
    }

    const statements: { sql: string; params?: (string | number | boolean | null)[] }[] = [];
    let updatedCount = 0;

    for (const dev of existingDevices) {
      if (dev.status === payload.newStatus) continue;
      updatedCount++;
      const historyId = `hist-bulk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const eventType = payload.newStatus === 'Removed' ? 'REMOVE' : 'STATUS_CHANGE';
      const noteText =
        payload.notes?.trim() ||
        `[Bulk Action] Status diubah dari ${dev.status} menjadi ${payload.newStatus}.`;

      if (payload.newStatus === 'Removed') {
        statements.push({
          sql: 'DELETE FROM mac_index WHERE normalized_mac = ?',
          params: [dev.normalized_mac],
        });
      } else if (dev.status === 'Removed') {
        statements.push({
          sql: `INSERT INTO mac_index (normalized_mac, mcid, mac_address, status, updated_at)
                VALUES (?, ?, ?, 'active', ?)
                ON CONFLICT (normalized_mac) DO UPDATE SET
                  mcid = EXCLUDED.mcid,
                  mac_address = EXCLUDED.mac_address,
                  status = EXCLUDED.status,
                  updated_at = EXCLUDED.updated_at`,
          params: [dev.normalized_mac, dev.mcid, dev.mac_address, now],
        });
      }

      statements.push({
        sql: 'UPDATE devices SET status = ?, updated_at = ?, notes = ?, last_technician = ? WHERE mcid = ?',
        params: [payload.newStatus, now, payload.notes?.trim() || dev.notes || '', technician, dev.mcid],
      });

      statements.push({
        sql: `INSERT INTO installation_history (id, event_type, mcid, mac_address, previous_status, new_status, machine_model, location, notes, timestamp, performed_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          historyId,
          eventType,
          dev.mcid,
          dev.mac_address,
          dev.status,
          payload.newStatus,
          dev.machine_model,
          dev.location,
          noteText,
          now,
          technician,
        ],
      });
    }

    if (statements.length === 0) {
      return NextResponse.json({
        success: true,
        updatedCount: 0,
        message: 'Semua perangkat yang dipilih sudah berada pada status tersebut.',
      });
    }

    await executeD1Batch(statements);

    return NextResponse.json({
      success: true,
      updatedCount,
      message: `Berhasil memperbarui status ${updatedCount} perangkat menjadi "${payload.newStatus}".`,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
