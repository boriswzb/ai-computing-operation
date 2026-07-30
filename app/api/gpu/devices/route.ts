/**
 * GPU资源管理系统 — GPU设备列表API
 * GET /api/gpu/devices — 获取所有GPU设备
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const model = searchParams.get('model');

  let sql = `
    SELECT g.*, n.name as node_name, n.rack_location as node_rack
    FROM gpu_devices g
    LEFT JOIN nodes n ON g.node_id = n.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (status) {
    sql += ` AND g.status = ?`;
    params.push(status);
  }
  if (model) {
    sql += ` AND g.model = ?`;
    params.push(model);
  }

  sql += ` ORDER BY g.node_id, g.name`;

  const result = db.exec(sql, params);
  
  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}
