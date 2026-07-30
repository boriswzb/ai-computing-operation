/**
 * VDC 管理 API
 * GET /api/gpu/vdc — 获取 VDC 列表
 * POST /api/gpu/vdc — 创建 VDC
 * PUT /api/gpu/vdc/[id] — 更新 VDC
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET() {
  const db = await getGpuDb();
  const result = db.exec(`
    SELECT v.*, o.name as org_name,
           (SELECT COUNT(*) FROM vdc_quotas WHERE vdc_id = v.id) as quota_count
    FROM vdcs v
    LEFT JOIN organizations o ON v.org_id = o.id
    WHERE v.status = 'active'
    ORDER BY v.created_at DESC
  `);

  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { orgId, name, description, region, az, gpuQuota } = body;

  if (!orgId || !name) {
    return NextResponse.json({ success: false, error: '缺少组织ID或VDC名称' }, { status: 400 });
  }

  const id = generateId('vdc');
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO vdcs (id, name, description, region, az, org_id, gpu_quota, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    [id, name, description, region || 'cn-north-1', az || 'az-1', orgId, gpuQuota || 0, now, now]
  );
  await saveDb();
  return NextResponse.json({ success: true, data: { id, message: 'VDC 已创建' } });
}
