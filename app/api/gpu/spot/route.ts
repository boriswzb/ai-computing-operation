/**
 * Spot 竞价实例 API
 * GET /api/gpu/spot — 获取可用 Spot 实例
 * POST /api/gpu/spot/bid — 出价竞标
 * POST /api/gpu/spot/claim — 领取可用 Spot 实例
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 初始化一些 Spot 实例（如果没有）
async function ensureSpotInstances() {
  const db = await getGpuDb();
  const existing = db.exec(`SELECT COUNT(*) FROM spot_instances WHERE status = 'available'`)[0]?.values[0]?.[0] || 0;
  if (existing > 0) return;

  // 从 GPU 设备中创建一些 spot 实例
  const gpus = db.exec(`
    SELECT g.id, g.model, g.memory_gb, g.node_id
    FROM gpu_devices g
    WHERE g.status = 'online'
    ORDER BY RANDOM()
    LIMIT 20
  `);

  const now = Math.floor(Date.now() / 1000);
  const pricing: Record<string, number> = {
    'A100-SXM4-80GB': 12,
    'H100-SXM5-80GB': 25,
    'L40S': 8,
    'Ascend-910B': 6,
    'Ascend-910C': 10,
  };

  for (const gpu of gpus[0]?.values || []) {
    const gpuId = gpu[0];
    const model = gpu[1];
    const onDemand = pricing[model] || 10;
    const discount = 0.3 + Math.random() * 0.4; // 30-70% 折扣
    const spotPrice = onDemand * (1 - discount);

    db.run(
      `INSERT OR IGNORE INTO spot_instances (id, gpu_model, node_id, gpu_id, spot_price, on_demand_price, discount_percent, status, max_duration_hours, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)`,
      [`spot-${gpuId}`, model, gpu[3], gpuId, spotPrice.toFixed(2), onDemand, (discount * 100).toFixed(0), 4 + Math.floor(Math.random() * 20), now]
    );
  }
  await saveDb();
}

export async function GET() {
  const db = await getGpuDb();
  await ensureSpotInstances();

  const result = db.exec(`
    SELECT s.id, s.gpu_model, s.spot_price, s.on_demand_price, s.discount_percent,
           s.max_duration_hours, s.checkpoint_required, n.name as node_name, n.rack_location
    FROM spot_instances s
    LEFT JOIN nodes n ON s.node_id = n.id
    WHERE s.status = 'available'
    ORDER BY s.discount_percent DESC
  `);

  return NextResponse.json({
    success: true,
    data: (result[0]?.values || []).map((row: any) => ({
      id: row[0],
      gpu_model: row[1],
      spot_price: row[2],
      on_demand_price: row[3],
      discount_percent: row[4],
      max_duration_hours: row[5],
      checkpoint_required: row[6],
      node_name: row[7],
      rack_location: row[8],
    })),
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  await ensureSpotInstances();

  const body = await req.json();
  const { action, userId, instanceId, gpuModel, maxPrice, count } = body;

  if (action === 'claim') {
    // 领取 Spot 实例
    if (!userId || !instanceId) {
      return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
    }

    const spotResult = db.exec(`SELECT * FROM spot_instances WHERE id = ? AND status = 'available'`, [instanceId]);
    if (!spotResult[0]?.values?.length) {
      return NextResponse.json({ success: false, error: 'Spot 实例不可用' }, { status: 400 });
    }

    const spot = spotResult[0].values[0];
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = now + spot[5] * 3600;

    db.run(
      `UPDATE spot_instances SET status = 'claimed', claimed_by = ?, claimed_at = ?, expires_at = ? WHERE id = ?`,
      [userId, now, expiresAt, instanceId]
    );
    await saveDb();

    return NextResponse.json({
      success: true,
      data: {
        instance_id: instanceId,
        gpu_model: spot[1],
        spot_price: spot[3],
        saved_vs_ondemand: (spot[4] - spot[3]).toFixed(2),
        expires_at: expiresAt,
        message: `已领取 Spot 实例，节省 ${((1 - spot[3] / spot[4]) * 100).toFixed(0)}%`,
      },
    });
  }

  if (action === 'bid') {
    // 出价竞标
    if (!userId || !gpuModel || !maxPrice) {
      return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
    }

    const bidId = generateId('bid');
    const now = Math.floor(Date.now() / 1000);

    // 检查是否有匹配的 spot 实例
    const matchResult = db.exec(
      `SELECT id FROM spot_instances WHERE gpu_model = ? AND spot_price <= ? AND status = 'available' LIMIT 1`,
      [gpuModel, maxPrice]
    );

    if (matchResult[0]?.values?.length) {
      // 立即匹配
      const matchedId = matchResult[0].values[0][0];
      db.run(
        `UPDATE spot_instances SET status = 'claimed', claimed_by = ?, claimed_at = ?, expires_at = ? WHERE id = ?`,
        [userId, now, now + 4 * 3600, matchedId]
      );
      db.run(
        `INSERT INTO spot_bids (id, user_id, gpu_model, max_price, count, status, fulfilled_instance_id, created_at)
         VALUES (?, ?, ?, ?, ?, 'fulfilled', ?, ?)`,
        [bidId, userId, gpuModel, maxPrice, count || 1, matchedId, now]
      );
      await saveDb();
      return NextResponse.json({ success: true, data: { status: 'fulfilled', instance_id: matchedId, message: '竞标成功，已匹配实例' } });
    }

    // 创建挂单
    db.run(
      `INSERT INTO spot_bids (id, user_id, gpu_model, max_price, count, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
      [bidId, userId, gpuModel, maxPrice, count || 1, now, now + 24 * 3600]
    );
    await saveDb();
    return NextResponse.json({ success: true, data: { status: 'active', bid_id: bidId, message: '竞标已提交，等待匹配' } });
  }

  return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 });
}
