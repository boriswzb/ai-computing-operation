/**
 * GPU 热力图 API
 * GET /api/gpu/heatmap — 获取所有GPU的实时状态数据（含指标）
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  try {
    const db = await getGpuDb();

    // 获取所有GPU及其最新指标
    const result = db.exec(`
      SELECT
        g.id,
        g.name,
        g.model,
        g.status,
        g.memory_gb,
        g.node_id,
        n.name as node_name,
        g.rack_location,
        m.utilization,
        m.memory_used_gb,
        m.temperature,
        m.power_watt,
        m.ecc_errors,
        m.xid_errors
      FROM gpu_devices g
      LEFT JOIN nodes n ON g.node_id = n.id
      LEFT JOIN (
        SELECT gpu_id, utilization, memory_used_gb, temperature, power_watt, ecc_errors, xid_errors
        FROM metrics
        WHERE (gpu_id, timestamp) IN (
          SELECT gpu_id, MAX(timestamp)
          FROM metrics
          GROUP BY gpu_id
        )
      ) m ON g.id = m.gpu_id
      ORDER BY n.name, g.name
    `);

    const gpus = (result[0]?.values || []).map((row: any[]) => ({
      id: row[0],
      name: row[1],
      model: row[2],
      status: row[3],
      memory_gb: row[4],
      node_id: row[5],
      node_name: row[6] || row[5],
      rack_location: row[7],
      utilization: row[8],
      memory_used_gb: row[9],
      temperature: row[10],
      power_watt: row[11],
      ecc_errors: row[12] || 0,
      xid_errors: row[13] || 0,
    }));

    // 如果没有GPU数据，返回空数组（前端会显示初始化按钮）
    return NextResponse.json({
      success: true,
      data: gpus,
      total: gpus.length,
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message, stack: e.stack }, { status: 500 });
  }
}

/**
 * POST /api/gpu/heatmap — 生成模拟指标数据（用于演示）
 */
export async function POST(req: NextRequest) {
  try {
    const db = await getGpuDb();
    const body = await req.json();

    if (body.action === 'generate-metrics') {
      // 为所有在线GPU生成模拟指标
      const gpus = db.exec(`SELECT id, model, status FROM gpu_devices WHERE status = 'online'`);
      const now = Math.floor(Date.now() / 1000);

      for (const gpu of (gpus[0]?.values || [])) {
        const gpuId = gpu[0];
        const model = gpu[1];

        // 基于型号生成合理的模拟数据
        const baseUtil = 20 + Math.random() * 70;
        const baseMem = model === 'H100' ? 80 : model === 'A100' ? 80 : model === 'MI300X' ? 192 : 24;
        const baseTemp = 35 + Math.random() * 45;
        const basePower = model === 'H100' ? 700 : model === 'A100' ? 400 : model === 'MI300X' ? 750 : 450;

        db.run(
          `INSERT INTO metrics (id, gpu_id, timestamp, utilization, memory_used_gb, memory_total_gb, temperature, power_watt, fan_speed)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `metric_${gpuId}_${now}`,
            gpuId,
            now,
            Math.min(100, baseUtil + (Math.random() - 0.5) * 20),
            baseMem * (0.3 + Math.random() * 0.6),
            baseMem,
            Math.min(95, baseTemp + (Math.random() - 0.5) * 10),
            basePower * (0.4 + Math.random() * 0.6),
            40 + Math.floor(Math.random() * 40),
          ]
        );
      }

      return NextResponse.json({ success: true, message: `已为 ${gpus[0]?.values?.length || 0} 张GPU生成模拟指标` });
    }

    return NextResponse.json({ success: false, error: '无效操作' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}
