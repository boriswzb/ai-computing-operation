import { NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  try {
    const db = await getGpuDb();
    const result = db.exec(`SELECT COUNT(*) as cnt FROM model_providers`);
    return NextResponse.json({ success: true, count: result[0]?.values?.[0]?.[0] || 0 });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message, stack: e.stack }, { status: 500 });
  }
}
