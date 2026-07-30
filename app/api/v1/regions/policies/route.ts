/**
 * Region Scheduling Policies API
 * GET  /api/v1/regions/policies — 获取调度策略
 * POST /api/v1/regions/policies — 创建/更新调度策略
 *
 * 策略包含: 优先区域列表、故障转移列表、负载均衡策略
 * 对标: CoreWeave (Kubernetes原生, Slurm), Nebius (统一计费模型)
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'rsp'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 从请求头获取用户角色（简化版，实际应从 session/token 获取） */
function getUserRole(req: NextRequest): string {
  return req.headers.get('x-user-role') || 'user';
}

function getUserOrg(req: NextRequest): string | null {
  return req.headers.get('x-org-id') || null;
}

const VALID_STRATEGIES = ['round_robin', 'least_loaded', 'latency_based', 'cost_based'];

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get('org_id') || getUserOrg(req);
  const enabledOnly = searchParams.get('enabled') === 'true';

  let query = `SELECT * FROM region_scheduling_policies WHERE 1=1`;
  const params: any[] = [];

  if (orgId) {
    query += ` AND org_id = ?`;
    params.push(orgId);
  }
  if (enabledOnly) {
    query += ` AND enabled = 1`;
  }

  query += ` ORDER BY created_at DESC`;

  const result = db.exec(query, params);
  const columns = result[0]?.columns || [];
  const policies = (result[0]?.values || []).map((row: any) => {
    const obj: any = {};
    columns.forEach((col: string, i: number) => {
      obj[col] = row[i];
    });
    // Parse JSON fields
    try { obj.priority_regions = JSON.parse(obj.priority_regions); } catch { /* keep raw */ }
    try { obj.failover_regions = JSON.parse(obj.failover_regions); } catch { /* keep raw */ }
    return obj;
  });

  // 获取所有可用区域信息（用于展示策略中引用的区域）
  const regionsResult = db.exec(`SELECT id, name, code, country, city, status, gpu_available FROM regions WHERE status = 'active'`);
  const regCols = regionsResult[0]?.columns || [];
  const availableRegions = (regionsResult[0]?.values || []).map((row: any) => {
    const obj: any = {};
    regCols.forEach((col: string, i: number) => { obj[col] = row[i]; });
    return obj;
  });

  return NextResponse.json({
    success: true,
    data: {
      policies,
      available_regions: availableRegions,
      total: policies.length,
    },
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  try {
    const body = await req.json();
    const {
      id,
      org_id,
      policy_name,
      priority_regions,
      failover_regions,
      load_balance_strategy,
      enabled,
    } = body;

    // 验证必填字段
    if (!org_id) {
      return NextResponse.json(
        { success: false, error: 'org_id is required' },
        { status: 400 }
      );
    }
    if (!policy_name) {
      return NextResponse.json(
        { success: false, error: 'policy_name is required' },
        { status: 400 }
      );
    }

    // 验证策略类型
    const strategy = load_balance_strategy || 'least_loaded';
    if (!VALID_STRATEGIES.includes(strategy)) {
      return NextResponse.json(
        { success: false, error: `load_balance_strategy must be one of: ${VALID_STRATEGIES.join(', ')}` },
        { status: 400 }
      );
    }

    // 验证 priority_regions 和 failover_regions 是数组
    const priRegions = Array.isArray(priority_regions) ? priority_regions : [];
    const failRegions = Array.isArray(failover_regions) ? failover_regions : [];

    // 验证引用的区域存在
    const allRegionIds = [...priRegions, ...failRegions];
    for (const regionId of allRegionIds) {
      const regCheck = db.exec(`SELECT id FROM regions WHERE id = ?`, [regionId]);
      if (regCheck.length === 0 || regCheck[0].values.length === 0) {
        return NextResponse.json(
          { success: false, error: `Region '${regionId}' does not exist` },
          { status: 400 }
        );
      }
    }

    const now = Math.floor(Date.now() / 1000);
    const policyId = id || genId('rsp');

    if (id) {
      // 更新
      db.run(
        `UPDATE region_scheduling_policies SET
          policy_name = ?, priority_regions = ?, failover_regions = ?,
          load_balance_strategy = ?, enabled = ?
         WHERE id = ? AND org_id = ?`,
        [
          policy_name,
          JSON.stringify(priRegions),
          JSON.stringify(failRegions),
          strategy,
          enabled !== undefined ? (enabled ? 1 : 0) : 1,
          id,
          org_id,
        ]
      );
    } else {
      // 创建
      db.run(
        `INSERT INTO region_scheduling_policies
          (id, org_id, policy_name, priority_regions, failover_regions, load_balance_strategy, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          policyId,
          org_id,
          policy_name,
          JSON.stringify(priRegions),
          JSON.stringify(failRegions),
          strategy,
          enabled !== undefined ? (enabled ? 1 : 0) : 1,
          now,
        ]
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: policyId,
        org_id,
        policy_name,
        priority_regions: priRegions,
        failover_regions: failRegions,
        load_balance_strategy: strategy,
        enabled: enabled !== undefined ? !!enabled : true,
        created_at: now,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
