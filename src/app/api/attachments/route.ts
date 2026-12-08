import { NextResponse } from 'next/server';
import { queryD1 } from '@/lib/d1';
import { normalizeMcid } from '@/lib/utils';
import { uploadToMinio, isMinioConfigured } from '@/lib/minio';
import { DeviceAttachment } from '@/types';

interface AttachmentRow {
  id: string;
  mcid: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  object_key: string;
  caption: string | null;
  uploaded_by: string | null;
  uploaded_at: string;
}

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawMcid = searchParams.get('mcid');
    const normMcid = rawMcid ? normalizeMcid(rawMcid) : '';

    if (!normMcid) {
      return NextResponse.json(
        { success: false, error: 'Parameter mcid wajib diisi.' },
        { status: 400 }
      );
    }

    const { results } = await queryD1<AttachmentRow>(
      `SELECT id, mcid, file_name, mime_type, file_size, object_key, caption, uploaded_by, uploaded_at
       FROM device_attachments
       WHERE mcid = ?
       ORDER BY uploaded_at DESC`,
      [normMcid]
    );

    const data: DeviceAttachment[] = results.map((r) => ({
      id: r.id,
      mcid: r.mcid,
      fileName: r.file_name,
      mimeType: r.mime_type,
      fileSize: Number(r.file_size),
      objectKey: r.object_key,
      caption: r.caption || undefined,
      uploadedBy: r.uploaded_by || undefined,
      uploadedAt: r.uploaded_at,
    }));

    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!isMinioConfigured) {
      return NextResponse.json(
        { success: false, error: 'MinIO S3 belum dikonfigurasi di .env.local.' },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const rawMcid = String(formData.get('mcid') || '');
    const caption = String(formData.get('caption') || '').trim();
    const uploadedBy = String(formData.get('uploadedBy') || 'admin@plant.local').trim();

    const normMcid = normalizeMcid(rawMcid);
    if (!normMcid) {
      return NextResponse.json({ success: false, error: 'MCID tidak valid.' }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: 'File wajib diunggah.' }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: 'Ukuran file maksimal 10 MB.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const objectKey = `devices/${normMcid}/${id}-${safeName}`;
    const mimeType = file.type || 'application/octet-stream';
    const now = new Date().toISOString();

    await uploadToMinio(objectKey, buffer, mimeType);

    await queryD1(
      `INSERT INTO device_attachments (id, mcid, file_name, mime_type, file_size, object_key, caption, uploaded_by, uploaded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, normMcid, file.name, mimeType, file.size, objectKey, caption || null, uploadedBy, now]
    );

    const attachment: DeviceAttachment = {
      id,
      mcid: normMcid,
      fileName: file.name,
      mimeType,
      fileSize: file.size,
      objectKey,
      caption: caption || undefined,
      uploadedBy,
      uploadedAt: now,
    };

    return NextResponse.json({ success: true, data: attachment });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
