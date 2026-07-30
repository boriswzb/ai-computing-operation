/**
 * OpenAI 兼容模型列表 API
 * GET /api/v1/models — 获取可用模型列表（OpenAI 格式）
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();

  const models = db.exec(`
    SELECT id, name, provider, model_type, context_length, parameter_count, status, created_at
    FROM models WHERE status = 'active'
    ORDER BY model_type, name
  `);

  const modelList = (models[0]?.values || []).map((m: any) => ({
    id: m[0],
    object: 'model',
    created: m[7] || Math.floor(Date.now() / 1000) - 86400,
    owned_by: m[2] || 'system',
    context_length: m[4] || 8192,
    parameter_count: m[5] || 'unknown',
    type: m[3] || 'llm',
  }));

  return NextResponse.json({
    object: 'list',
    data: modelList,
  });
}
