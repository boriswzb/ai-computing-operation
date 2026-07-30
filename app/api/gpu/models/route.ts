/**
 * GPU算力运营系统 — 模型管理API
 * GET /api/gpu/models — 获取模型列表
 */
import { NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  const models = db.exec(`
    SELECT * FROM models ORDER BY model_type, name
  `);

  return NextResponse.json({
    success: true,
    data: models[0]?.values || [],
    columns: models[0]?.columns || [],
  });
}
