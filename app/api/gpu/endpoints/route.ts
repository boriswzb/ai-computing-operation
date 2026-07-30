/**
 * GPU算力运营系统 — 推理端点API
 * GET /api/gpu/endpoints — 获取推理端点列表
 */
import { NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  const endpoints = db.exec(`
    SELECT e.*, m.name as m_name, m.model_type, g.name as gpu_name, g.model as gpu_model
    FROM inference_endpoints e
    LEFT JOIN models m ON e.model_id = m.id
    LEFT JOIN gpu_devices g ON e.gpu_id = g.id
    ORDER BY e.status, e.name
  `);

  return NextResponse.json({
    success: true,
    data: endpoints[0]?.values || [],
    columns: endpoints[0]?.columns || [],
  });
}
