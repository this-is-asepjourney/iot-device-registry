import { NextResponse } from 'next/server';
import { queryD1 } from '@/lib/d1';
import { getFromMinio, deleteFromMinio } from '@/lib/minio';

interface AttachmentMeta {
  id: string;
  file_name: string;
  mime_type: string;
  object_key: string;
}

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { results } = await queryD1<AttachmentMeta>(
      'SELECT id, file_name, mime_type, object_key FROM device_attachments WHERE id = ? LIMIT 1',
      [id]
    );

    if (results.length === 0) {
      return NextResponse.json({ success: false, error: 'Lampiran tidak ditemukan.' }, { status: 404 });
    }

    const meta = results[0];
    const { bytes, contentType } = await getFromMinio(meta.object_key);

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': contentType || meta.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${encodeURIComponent(meta.file_name)}"`,
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { results } = await queryD1<AttachmentMeta>(
      'SELECT id, file_name, mime_type, object_key FROM device_attachments WHERE id = ? LIMIT 1',
      [id]
    );

    if (results.length === 0) {
      return NextResponse.json({ success: false, error: 'Lampiran tidak ditemukan.' }, { status: 404 });
    }

    const meta = results[0];
    try {
      await deleteFromMinio(meta.object_key);
    } catch (s3Err) {
      console.warn('MinIO delete warning:', s3Err);
    }

    await queryD1('DELETE FROM device_attachments WHERE id = ?', [id]);
    return NextResponse.json({ success: true, message: 'Lampiran berhasil dihapus.' });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
