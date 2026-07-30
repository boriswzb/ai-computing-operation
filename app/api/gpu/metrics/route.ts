/**
 * GPU资源管理系统 — 监控数据API
 * GET /api/gpu/metrics — 获取GPU监控指标
 * POST /api/gpu/metrics — 写入模拟监控数据
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const gpuId = searchParams.get('gpuId');
  const hours = parseInt(searchParams.get('hours') || '1');

  const since = Math.floor(Date.now() / 1000) - hours * 3600;

  let sql = `SELECT * FROM metrics WHERE timestamp > ?`;
  const params: any[] = [since];

  if (gpuId) {
    sql += ` AND gpu_id = ?`;
    params.push(gpuId);
  }

  sql += ` ORDER BY timestamp DESC LIMIT 1000`;

  const result = db.exec(sql, params);

  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}

// 生成模拟监控数据
export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  if (body.action === 'simulate') {
    const gpus = db.exec(`SELECT id, memory_gb FROM gpu_devices WHERE status = 'online'`);
    const now = Math.floor(Date.now() / 1000);

    for (const gpu of gpus[0]?.values || []) {
      const gpuId = gpu[0] as string;
      const memTotal = gpu[1] as number;
      
      // 生成模拟数据（每5分钟一个点）
      for (let i = 0; i < 12; i++) {
        const ts = now - i * 300;
        const utilization = 20 + Math.random() * 75; // 20-95%
        const memUsed = memTotal * (0.3 + Math.random() * 0.6); // 30-90%
        const temp = 45 + Math.random() * 40; // 45-85°C
        const power = 100 + Math.random() * 350; // 100-450W
        
        db.run(
          `INSERT OR IGNORE INTO metrics (id, gpu_id, timestamp, utilization, memory_used_gb, memory_total_gb, temperature, power_watt, fan_speed)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`metric-${gpuId}-${ts}`, gpuId, ts, utilization.toFixed(1), memUsed.toFixed(1), memTotal, temp.toFixed(1), power.toFixed(0), Math.floor(40 + Math.random() * 50)]
        );
      }
    }

    await saveDb();
    return NextResponse.json({ success: true, message: '模拟监控数据已生成' });
  }

  return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
}
