/**
 * Structured Output Schemas API
 * POST /api/v1/schemas — 创建 output schema
 * GET /api/v1/schemas  — 查询 schema 列表 (支持 org_id 过滤, 搜索)
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(): string {
  return `os-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// POST — 创建 output schema
export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { name, description, schema_definition, org_id, user_id } = body;

  if (!name) {
    return NextResponse.json(
      { error: { message: 'name is required', type: 'validation_error' } },
      { status: 400 }
    );
  }

  if (!schema_definition) {
    return NextResponse.json(
      { error: { message: 'schema_definition is required', type: 'validation_error' } },
      { status: 400 }
    );
  }

  // 验证 schema_definition 是合法 JSON
  let parsedSchema: any;
  try {
    parsedSchema = typeof schema_definition === 'string'
      ? JSON.parse(schema_definition)
      : schema_definition;
  } catch {
    return NextResponse.json(
      { error: { message: 'schema_definition must be valid JSON', type: 'validation_error' } },
      { status: 400 }
    );
  }

  // 基本 JSON Schema 结构验证
  if (parsedSchema.type && typeof parsedSchema.type !== 'string') {
    return NextResponse.json(
      { error: { message: 'schema_definition.type must be a string', type: 'validation_error' } },
      { status: 400 }
    );
  }

  const id = generateId();
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO output_schemas (id, name, description, schema_definition, org_id, user_id, usage_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [id, name, description || '', JSON.stringify(parsedSchema), org_id || null, user_id || null, now, now]
  );
  await saveDb();

  return NextResponse.json({
    id,
    name,
    description: description || '',
    schema_definition: parsedSchema,
    org_id: org_id || null,
    user_id: user_id || null,
    usage_count: 0,
    created_at: now,
    updated_at: now,
  }, { status: 201 });
}

// GET — 查询 schema 列表
export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get('org_id');
  const search = searchParams.get('search');
  const limit = parseInt(searchParams.get('limit') || '50');
  const offset = parseInt(searchParams.get('offset') || '0');

  let whereClause = '';
  const params: any[] = [];

  if (orgId) {
    whereClause += whereClause ? ' AND' : ' WHERE';
    whereClause += ' org_id = ?';
    params.push(orgId);
  }

  if (search) {
    whereClause += whereClause ? ' AND' : ' WHERE';
    whereClause += ' (name LIKE ? OR description LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }

  // 获取总数
  const countResult = db.exec(
    `SELECT COUNT(*) as total FROM output_schemas${whereClause}`,
    params
  );
  const total = countResult[0]?.values?.[0]?.[0] || 0;

  // 获取列表
  const result = db.exec(
    `SELECT id, name, description, schema_definition, org_id, user_id, usage_count, created_at, updated_at
     FROM output_schemas${whereClause}
     ORDER BY usage_count DESC, created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const schemas = (result[0]?.values || []).map((row: any[]) => ({
    id: row[0],
    name: row[1],
    description: row[2],
    schema_definition: JSON.parse(row[3] || '{}'),
    org_id: row[4],
    user_id: row[5],
    usage_count: row[6],
    created_at: row[7],
    updated_at: row[8],
  }));

  return NextResponse.json({
    data: schemas,
    total,
    limit,
    offset,
  });
}
