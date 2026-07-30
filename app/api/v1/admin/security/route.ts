/**
 * 安全审计日志 API
 * GET /api/v1/admin/security
 *
 * 返回: 日志列表 + 统计 (今日事件数, 各级别分布, Top操作用户)
 * 支持: event_type, severity 过滤, 分页
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);

  // 过滤参数
  const eventType = searchParams.get('event_type');
  const severity = searchParams.get('severity');
  const userId = searchParams.get('user_id');
  const result = searchParams.get('result');
  const startDate = searchParams.get('start_date');
  const endDate = searchParams.get('end_date');
  const search = searchParams.get('search');

  // 分页参数
  const page = parseInt(searchParams.get('page') || '1', 10);
  const pageSize = Math.min(parseInt(searchParams.get('page_size') || '50', 10), 200);
  const offset = (page - 1) * pageSize;

  // 时间范围
  const now = Math.floor(Date.now() / 1000);
  const startTimestamp = startDate
    ? Math.floor(new Date(startDate).getTime() / 1000)
    : now - 7 * 86400; // 默认近7天
  const endTimestamp = endDate
    ? Math.floor(new Date(endDate).getTime() / 1000)
    : now;

  // ========== 构建 WHERE 子句 ==========
  const conditions: string[] = ['created_at >= ? AND created_at <= ?'];
  const params: any[] = [startTimestamp, endTimestamp];

  if (eventType) {
    conditions.push('event_type = ?');
    params.push(eventType);
  }
  if (severity) {
    conditions.push('severity = ?');
    params.push(severity);
  }
  if (userId) {
    conditions.push('user_id = ?');
    params.push(userId);
  }
  if (result) {
    conditions.push('result = ?');
    params.push(result);
  }
  if (search) {
    conditions.push('(action LIKE ? OR resource_type LIKE ? OR details LIKE ?)');
    const searchPattern = `%${search}%`;
    params.push(searchPattern, searchPattern, searchPattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // ========== 查询日志列表 ==========
  const listResult = db.exec(
    `SELECT id, event_type, severity, user_id, ip_address, resource_type, resource_id,
            action, result, details, created_at
     FROM security_audit_log
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );

  const columns = listResult[0]?.columns || [];
  const rows = listResult[0]?.values || [];

  const logs = rows.map((row: any[]) => ({
    id: row[columns.indexOf('id')],
    event_type: row[columns.indexOf('event_type')],
    severity: row[columns.indexOf('severity')],
    user_id: row[columns.indexOf('user_id')],
    ip_address: row[columns.indexOf('ip_address')],
    resource_type: row[columns.indexOf('resource_type')],
    resource_id: row[columns.indexOf('resource_id')],
    action: row[columns.indexOf('action')],
    result: row[columns.indexOf('result')],
    details: row[columns.indexOf('details')],
    created_at: row[columns.indexOf('created_at')],
  }));

  // ========== 总数 ==========
  const countResult = db.exec(
    `SELECT COUNT(*) FROM security_audit_log ${whereClause}`,
    params
  );
  const totalCount = countResult[0]?.values?.[0]?.[0] || 0;
  const totalPages = Math.ceil(totalCount / pageSize);

  // ========== 今日统计 ==========
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayStartTs = Math.floor(todayStart.getTime() / 1000);

  const todayResult = db.exec(
    `SELECT COUNT(*) FROM security_audit_log WHERE created_at >= ?`,
    [todayStartTs]
  );
  const todayEvents = todayResult[0]?.values?.[0]?.[0] || 0;

  // ========== 各级别分布 ==========
  const severityDistResult = db.exec(
    `SELECT severity, COUNT(*) as count
     FROM security_audit_log
     WHERE created_at >= ? AND created_at <= ?
     GROUP BY severity`,
    [startTimestamp, endTimestamp]
  );
  const severityDistribution: Record<string, number> = {
    info: 0,
    warning: 0,
    critical: 0,
  };
  for (const row of severityDistResult[0]?.values || []) {
    severityDistribution[row[0]] = row[1];
  }

  // ========== 各事件类型分布 ==========
  const eventTypeDistResult = db.exec(
    `SELECT event_type, COUNT(*) as count
     FROM security_audit_log
     WHERE created_at >= ? AND created_at <= ?
     GROUP BY event_type
     ORDER BY count DESC`,
    [startTimestamp, endTimestamp]
  );
  const eventTypeDistribution: Record<string, number> = {};
  for (const row of eventTypeDistResult[0]?.values || []) {
    eventTypeDistribution[row[0]] = row[1];
  }

  // ========== Top 操作用户 ==========
  const topUsersResult = db.exec(
    `SELECT user_id, COUNT(*) as event_count,
            SUM(CASE WHEN result = 'failure' THEN 1 ELSE 0 END) as failure_count
     FROM security_audit_log
     WHERE created_at >= ? AND created_at <= ? AND user_id IS NOT NULL
     GROUP BY user_id
     ORDER BY event_count DESC
     LIMIT 10`,
    [startTimestamp, endTimestamp]
  );
  const topUsers = (topUsersResult[0]?.values || []).map((r: any[]) => ({
    user_id: r[0],
    event_count: r[1],
    failure_count: r[2],
  }));

  // ========== 成功率统计 ==========
  const successResult = db.exec(
    `SELECT
       COUNT(*) as total,
       SUM(CASE WHEN result = 'success' THEN 1 ELSE 0 END) as success_count,
       SUM(CASE WHEN result = 'failure' THEN 1 ELSE 0 END) as failure_count
     FROM security_audit_log
     WHERE created_at >= ? AND created_at <= ?`,
    [startTimestamp, endTimestamp]
  );
  const successRow = successResult[0]?.values?.[0] || [0, 0, 0];
  const totalEvents = successRow[0] || 0;
  const successCount = successRow[1] || 0;
  const failureCount = successRow[2] || 0;
  const successRate = totalEvents > 0
    ? parseFloat(((successCount / totalEvents) * 100).toFixed(2))
    : 100;

  // ========== 按小时趋势 (最近24小时) ==========
  const hourlyTrend = getHourlyTrend(db, now - 86400, now);

  // ========== 最近严重事件 ==========
  const criticalResult = db.exec(
    `SELECT id, event_type, severity, user_id, action, result, created_at
     FROM security_audit_log
     WHERE severity = 'critical' AND created_at >= ?
     ORDER BY created_at DESC
     LIMIT 5`,
    [startTimestamp]
  );
  const recentCritical = (criticalResult[0]?.values || []).map((r: any[]) => ({
    id: r[0],
    event_type: r[1],
    severity: r[2],
    user_id: r[3],
    action: r[4],
    result: r[5],
    created_at: r[6],
  }));

  return NextResponse.json({
    success: true,
    data: {
      logs,
      pagination: {
        page,
        page_size: pageSize,
        total_count: totalCount,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1,
      },
      statistics: {
        today_events: todayEvents,
        period_total: totalEvents,
        success_count: successCount,
        failure_count: failureCount,
        success_rate: successRate,
        severity_distribution: severityDistribution,
        event_type_distribution: eventTypeDistribution,
      },
      top_users: topUsers,
      hourly_trend: hourlyTrend,
      recent_critical: recentCritical,
    },
  });
}

// ========== POST: 写入审计日志 ==========
export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  try {
    const body = await req.json();
    const {
      event_type,
      severity = 'info',
      user_id,
      ip_address,
      resource_type,
      resource_id,
      action,
      result,
      details = '{}',
    } = body;

    if (!event_type || !action || !result) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields: event_type, action, result' },
        { status: 400 }
      );
    }

    const validEventTypes = ['auth', 'api_access', 'config_change', 'data_access', 'deployment'];
    const validSeverities = ['info', 'warning', 'critical'];
    const validResults = ['success', 'failure'];

    if (!validEventTypes.includes(event_type)) {
      return NextResponse.json(
        { success: false, error: `Invalid event_type. Must be one of: ${validEventTypes.join(', ')}` },
        { status: 400 }
      );
    }
    if (!validSeverities.includes(severity)) {
      return NextResponse.json(
        { success: false, error: `Invalid severity. Must be one of: ${validSeverities.join(', ')}` },
        { status: 400 }
      );
    }
    if (!validResults.includes(result)) {
      return NextResponse.json(
        { success: false, error: `Invalid result. Must be one of: ${validResults.join(', ')}` },
        { status: 400 }
      );
    }

    const id = `sal_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Math.floor(Date.now() / 1000);

    db.run(
      `INSERT INTO security_audit_log
        (id, event_type, severity, user_id, ip_address, resource_type, resource_id, action, result, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, event_type, severity, user_id || null, ip_address || null, resource_type || null, resource_id || null, action, result, typeof details === 'string' ? details : JSON.stringify(details), now]
    );

    return NextResponse.json({
      success: true,
      data: { id, created_at: now },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create audit log' },
      { status: 500 }
    );
  }
}

// ========== 辅助函数 ==========

function getHourlyTrend(db: any, startTime: number, endTime: number) {
  const hours: { hour: string; total: number; critical: number; warning: number; failure: number }[] = [];
  const hourSeconds = 3600;

  for (let t = startTime; t < endTime; t += hourSeconds) {
    const hourEnd = Math.min(t + hourSeconds, endTime);
    const hourLabel = new Date(t * 1000).toISOString().slice(11, 16);

    const hourResult = db.exec(
      `SELECT COUNT(*),
              SUM(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END),
              SUM(CASE WHEN severity = 'warning' THEN 1 ELSE 0 END),
              SUM(CASE WHEN result = 'failure' THEN 1 ELSE 0 END)
       FROM security_audit_log
       WHERE created_at >= ? AND created_at < ?`,
      [t, hourEnd]
    );
    const row = hourResult[0]?.values?.[0] || [0, 0, 0, 0];
    hours.push({
      hour: hourLabel,
      total: row[0] || 0,
      critical: row[1] || 0,
      warning: row[2] || 0,
      failure: row[3] || 0,
    });
  }

  return hours;
}
