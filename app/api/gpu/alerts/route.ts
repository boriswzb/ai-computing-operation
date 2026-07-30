/**
 * GPU算力运营系统 — 告警管理API
 * GET /api/gpu/alerts — 获取告警列表
 * POST /api/gpu/alerts — 确认/解决告警
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status'); // all, unresolved, resolved
  const severity = searchParams.get('severity');

  let sql = `
    SELECT a.*, g.name as gpu_name, g.model as gpu_model, n.name as node_name
    FROM alerts a
    LEFT JOIN gpu_devices g ON a.gpu_id = g.id
    LEFT JOIN nodes n ON a.node_id = n.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (status === 'unresolved') {
    sql += ` AND a.resolved = 0`;
  } else if (status === 'resolved') {
    sql += ` AND a.resolved = 1`;
  }

  if (severity) {
    sql += ` AND a.severity = ?`;
    params.push(severity);
  }

  sql += ` ORDER BY a.created_at DESC LIMIT 100`;

  const alerts = db.exec(sql, params);

  return NextResponse.json({
    success: true,
    data: alerts[0]?.values || [],
    columns: alerts[0]?.columns || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { action, alertIds } = body;

  if (!alertIds || !Array.isArray(alertIds)) {
    return NextResponse.json({ success: false, error: '缺少告警ID' }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);
  const placeholders = alertIds.map(() => '?').join(',');

  if (action === 'acknowledge') {
    db.run(
      `UPDATE alerts SET acknowledged = 1 WHERE id IN (${placeholders})`,
      alertIds
    );
  } else if (action === 'resolve') {
    db.run(
      `UPDATE alerts SET resolved = 1, resolved_at = ? WHERE id IN (${placeholders})`,
      [now, ...alertIds]
    );
  } else {
    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 });
  }

  await saveDb();
  return NextResponse.json({ success: true, message: `已更新 ${alertIds.length} 条告警` });
}
