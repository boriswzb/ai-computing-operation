/**
 * 模型市场 API
 * GET /api/gpu/marketplace — 获取市场模型列表
 * POST /api/gpu/marketplace — 发布模型
 * POST /api/gpu/marketplace/purchase — 购买模型
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET() {
  const db = await getGpuDb();
  const result = db.exec(`
    SELECT m.*, u.username as creator_name
    FROM marketplace_models m
    JOIN users u ON m.creator_id = u.id
    WHERE m.status = 'approved'
    ORDER BY m.downloads DESC, m.rating DESC
  `);

  return NextResponse.json({
    success: true,
    data: (result[0]?.values || []).map((row: any) => ({
      id: row[0], name: row[2], description: row[3], model_type: row[4],
      pricing_type: row[7], price_per_call: row[8], price_per_token: row[9],
      price_fixed: row[10], downloads: row[13], rating: row[14],
      review_count: row[15], creator_name: row[16],
    })),
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { action, userId, modelId, name, description, modelType, pricingType, pricePerCall, pricePerToken, priceFixed } = body;

  const now = Math.floor(Date.now() / 1000);

  if (action === 'purchase') {
    if (!userId || !modelId) {
      return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
    }

    const model = db.exec(`SELECT * FROM marketplace_models WHERE id = ? AND status = 'approved'`, [modelId]);
    if (!model[0]?.values?.length) {
      return NextResponse.json({ success: false, error: '模型不存在' }, { status: 404 });
    }

    const m = model[0].values[0];
    let amount = 0;
    switch (m[7]) {
      case 'per_call': amount = m[8]; break;
      case 'per_token': amount = m[9]; break;
      case 'fixed': amount = m[10]; break;
      case 'free': amount = 0; break;
    }

    // 检查钱包
    const wallet = db.exec(`SELECT id, balance FROM user_wallets WHERE user_id = ?`, [userId]);
    if (!wallet[0]?.values?.length) {
      return NextResponse.json({ success: false, error: '钱包不存在' }, { status: 404 });
    }

    const balance = wallet[0].values[0][1];
    if (balance < amount) {
      return NextResponse.json({ success: false, error: '余额不足' }, { status: 400 });
    }

    // 扣款
    db.run(`UPDATE user_wallets SET balance = balance - ?, total_consumed = total_consumed + ?, updated_at = ? WHERE user_id = ?`,
      [amount, amount, now, userId]);

    // 记录购买
    const purchaseId = generateId('mp');
    db.run(
      `INSERT INTO marketplace_purchases (id, buyer_id, model_id, pricing_type, amount_paid, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [purchaseId, userId, modelId, m[7], amount, now]
    );

    // 更新下载数
    db.run(`UPDATE marketplace_models SET downloads = downloads + 1 WHERE id = ?`, [modelId]);

    await saveDb();
    return NextResponse.json({ success: true, data: { purchase_id: purchaseId, amount_paid: amount, message: '购买成功' } });
  }

  // 发布模型
  if (!userId || !name || !modelType) {
    return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
  }

  const mId = generateId('mm');
  db.run(
    `INSERT INTO marketplace_models (id, creator_id, name, description, model_type, pricing_type, price_per_call, price_per_token, price_fixed, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, ?)`,
    [mId, userId, name, description, modelType, pricingType || 'free', pricePerCall || 0, pricePerToken || 0, priceFixed || 0, now, now]
  );
  await saveDb();
  return NextResponse.json({ success: true, data: { id: mId, message: '模型已提交审核' } });
}
