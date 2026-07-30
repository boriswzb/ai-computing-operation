/**
 * 套餐与订阅 API
 * GET /api/gpu/packages — 获取可用套餐列表
 * POST /api/gpu/packages/subscribe — 购买/订阅套餐
 * GET /api/gpu/subscriptions — 获取用户订阅
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 默认套餐定义（对标业界）
const DEFAULT_PACKAGES = [
  {
    id: 'pkg_free',
    name: '免费版',
    description: '适合个人体验和小型项目',
    package_type: 'free',
    price_monthly: 0,
    price_yearly: 0,
    token_quota: 1000000,
    gpu_hours_quota: 10,
    api_key_limit: 1,
    concurrent_jobs: 1,
    priority: 0,
    features: ['免费模型访问', '100万 Token/月', '10 GPU分钟/月', '社区支持'],
  },
  {
    id: 'pkg_developer',
    name: '开发者版',
    description: '适合独立开发者和小型团队',
    package_type: 'developer',
    price_monthly: 99,
    price_yearly: 999,
    token_quota: 50000000,
    gpu_hours_quota: 100,
    api_key_limit: 3,
    concurrent_jobs: 3,
    priority: 1,
    features: ['所有模型访问', '5000万 Token/月', '100 GPU小时/月', '3个 API Key', '优先推理队列', '邮件支持'],
  },
  {
    id: 'pkg_professional',
    name: '专业版',
    description: '适合中小企业和生产部署',
    package_type: 'professional',
    price_monthly: 499,
    price_yearly: 4999,
    token_quota: 300000000,
    gpu_hours_quota: 500,
    api_key_limit: 10,
    concurrent_jobs: 10,
    priority: 2,
    features: ['所有模型访问', '3亿 Token/月', '500 GPU小时/月', '10个 API Key', '高优先级队列', '专属技术支持', 'SLA 99.9%'],
  },
  {
    id: 'pkg_enterprise',
    name: '企业版',
    description: '适合大型企业和关键业务',
    package_type: 'enterprise',
    price_monthly: 1999,
    price_yearly: 19999,
    token_quota: 2000000000,
    gpu_hours_quota: 2000,
    api_key_limit: 999,
    concurrent_jobs: 50,
    priority: 3,
    features: ['所有模型访问', '20亿 Token/月', '2000 GPU小时/月', '无限 API Key', '最高优先级', '7x24专属支持', 'SLA 99.99%', '私有化部署选项', '定制模型微调'],
  },
];

// 初始化默认套餐
async function ensureDefaultPackages() {
  const db = await getGpuDb();
  const existing = db.exec(`SELECT COUNT(*) FROM packages`)[0]?.values[0]?.[0] || 0;
  if (existing > 0) return;

  const now = Math.floor(Date.now() / 1000);
  for (const pkg of DEFAULT_PACKAGES) {
    db.run(
      `INSERT OR IGNORE INTO packages (id, name, description, package_type, price_monthly, price_yearly, token_quota, gpu_hours_quota, api_key_limit, concurrent_jobs, priority, features, is_public, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)`,
      [pkg.id, pkg.name, pkg.description, pkg.package_type, pkg.price_monthly, pkg.price_yearly, pkg.token_quota, pkg.gpu_hours_quota, pkg.api_key_limit, pkg.concurrent_jobs, pkg.priority, JSON.stringify(pkg.features), now, now]
    );
  }
  await saveDb();
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  await ensureDefaultPackages();

  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type');

  let sql = `SELECT * FROM packages WHERE status = 'active' AND is_public = 1`;
  const params: any[] = [];
  if (type) { sql += ` AND package_type = ?`; params.push(type); }
  sql += ` ORDER BY priority ASC`;

  const result = db.exec(sql, params);
  const packages = (result[0]?.values || []).map((row: any) => ({
    id: row[0],
    name: row[1],
    description: row[2],
    package_type: row[3],
    price_monthly: row[4],
    price_yearly: row[5],
    token_quota: row[6],
    gpu_hours_quota: row[7],
    api_key_limit: row[8],
    concurrent_jobs: row[9],
    priority: row[10],
    features: JSON.parse(row[11] || '[]'),
  }));

  return NextResponse.json({ success: true, data: packages });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  await ensureDefaultPackages();

  const body = await req.json();
  const { userId, packageId, billingCycle } = body;

  if (!userId || !packageId) {
    return NextResponse.json({ success: false, error: '缺少 userId 或 packageId' }, { status: 400 });
  }

  // 获取套餐信息
  const pkgResult = db.exec(`SELECT * FROM packages WHERE id = ? AND status = 'active'`, [packageId]);
  if (!pkgResult[0]?.values?.length) {
    return NextResponse.json({ success: false, error: '套餐不存在或已下架' }, { status: 404 });
  }

  const pkg = pkgResult[0].values[0];
  const price = billingCycle === 'yearly' ? pkg[5] : pkg[4]; // price_yearly or price_monthly

  // 检查钱包余额
  const walletResult = db.exec(`SELECT id, balance FROM user_wallets WHERE user_id = ?`, [userId]);
  if (!walletResult[0]?.values?.length) {
    return NextResponse.json({ success: false, error: '钱包不存在' }, { status: 404 });
  }

  const walletId = walletResult[0].values[0][0];
  const balance = walletResult[0].values[0][1];

  if (balance < price) {
    return NextResponse.json({ success: false, error: '余额不足，请先充值', data: { balance, required: price } }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = billingCycle === 'yearly' ? now + 365 * 86400 : now + 30 * 86400;

  // 扣款
  db.run(
    `UPDATE user_wallets SET balance = balance - ?, total_consumed = total_consumed + ?, updated_at = ? WHERE id = ?`,
    [price, price, now, walletId]
  );

  // 记录消费
  const transId = generateId('txn');
  db.run(
    `INSERT INTO wallet_transactions (id, wallet_id, user_id, type, amount, balance_after, description, status, created_at)
     VALUES (?, ?, ?, 'consume', ?, ?, ?, 'completed', ?)`,
    [transId, walletId, userId, price, balance - price, `订阅套餐: ${pkg[1]} (${billingCycle === 'yearly' ? '年付' : '月付'})`, now]
  );

  // 创建订阅
  const subId = generateId('sub');
  db.run(
    `INSERT INTO user_subscriptions (id, user_id, package_id, status, billing_cycle, price_paid, started_at, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
    [subId, userId, packageId, billingCycle || 'monthly', price, now, expiresAt, now, now]
  );

  await saveDb();

  return NextResponse.json({
    success: true,
    data: {
      subscription_id: subId,
      package_name: pkg[1],
      price_paid: price,
      billing_cycle: billingCycle || 'monthly',
      expires_at: expiresAt,
      balance_after: balance - price,
      message: `订阅成功！已扣除 ¥${price}`,
    },
  });
}
