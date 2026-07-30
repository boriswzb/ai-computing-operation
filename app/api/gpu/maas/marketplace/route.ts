/**
 * MaaS 模型市场API
 * GET /api/gpu/maas/marketplace - 获取模型列表（含定价）
 * GET /api/gpu/maas/marketplace/[id] - 获取模型详情
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const modelType = searchParams.get('type');
  const provider = searchParams.get('provider');

  let sql = `
    SELECT m.*, p.input_price_per_1k, p.output_price_per_1k,
           e.id as endpoint_id, e.status as endpoint_status,
           e.avg_latency_ms, e.tokens_per_second
    FROM models m
    LEFT JOIN token_pricing p ON m.id = p.model_id AND p.effective_to IS NULL
    LEFT JOIN inference_endpoints e ON m.id = e.model_id AND e.status = 'active'
    WHERE m.status = 'active'
  `;
  const params: any[] = [];

  if (modelType) { sql += ` AND m.model_type = ?`; params.push(modelType); }
  if (provider) { sql += ` AND m.provider = ?`; params.push(provider); }

  sql += ` ORDER BY m.model_type, m.name`;

  const models = db.exec(sql, params);

  // 获取模型类型统计
  const typeStats = db.exec(`
    SELECT model_type, COUNT(*) as count
    FROM models WHERE status = 'active'
    GROUP BY model_type
  `);

  // 获取提供商统计
  const providerStats = db.exec(`
    SELECT provider, COUNT(*) as count
    FROM models WHERE status = 'active'
    GROUP BY provider
  `);

  return NextResponse.json({
    success: true,
    data: {
      models: models[0]?.values || [],
      typeStats: typeStats[0]?.values || [],
      providerStats: providerStats[0]?.values || [],
    },
  });
}
