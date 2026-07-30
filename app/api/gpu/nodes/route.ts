/**
 * GPU算力运营系统 — 节点管理API
 * GET /api/gpu/nodes — 获取所有节点
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');

  let sql = `SELECT * FROM nodes WHERE 1=1`;
  const params: any[] = [];

  if (status) {
    sql += ` AND status = ?`;
    params.push(status);
  }

  sql += ` ORDER BY name`;

  const result = db.exec(sql, params);

  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}
