import { NextResponse } from 'next/server';
import { queryD1 } from '@/lib/d1';
import { normalizeMcid, normalizeMacAddress } from '@/lib/utils';
import { HeartbeatPayload } from '@/types';

export async function POST(request: Request) {
  try {
    const payload: HeartbeatPayload = await request.json();
    const normMcid = payload.mcid ? normalizeMcid(payload.mcid) : '';
    const normMac = payload.macAddress ? normalizeMacAddress(payload.macAddress) : '';

    if (!normMcid && !normMac) {
      return NextResponse.json(
        { success: false, error: 'Sertakan mcid atau macAddress untuk heartbeat.' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const whereClause = normMcid ? 'mcid = ?' : 'normalized_mac = ?';
    const identifier = normMcid || normMac;

    const { results } = await queryD1<{ mcid: string }>(
      `SELECT mcid FROM devices WHERE ${whereClause} LIMIT 1`,
      [identifier]
    );

    if (results.length === 0) {
      return NextResponse.json(
        { success: false, error: `Perangkat [${identifier}] tidak ditemukan.` },
        { status: 404 }
      );
    }

    const targetMcid = results[0].mcid;

    await queryD1(
      `UPDATE devices
       SET last_seen_at = ?,
           ip_address = COALESCE(?, ip_address),
           firmware_version = COALESCE(?, firmware_version)
       WHERE mcid = ?`,
      [
        now,
        payload.ipAddress?.trim() || null,
        payload.firmwareVersion?.trim() || null,
        targetMcid,
      ]
    );

    return NextResponse.json({
      success: true,
      mcid: targetMcid,
      lastSeenAt: now,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
