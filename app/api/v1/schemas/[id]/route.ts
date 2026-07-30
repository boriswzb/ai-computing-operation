/**
 * Single Output Schema API
 * GET    /api/v1/schemas/[id] — 查询单个 schema 详情
 * PUT    /api/v1/schemas/[id] — 更新 schema
 * DELETE /api/v1/schemas/[id] — 删除 schema
 * POST   /api/v1/schemas/[id] — 验证 JSON 是否符合 schema (不保存)
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(): string {
  return `sv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 简化的 JSON Schema 验证器
function validateJsonSchema(data: any, schema: any): { is_valid: boolean; errors: string[]; corrected_data: any } {
  const errors: string[] = [];
  let correctedData = data;

  if (!schema || typeof schema !== 'object') {
    return { is_valid: true, errors: [], corrected_data: data };
  }

  // 检查 type
  if (schema.type) {
    const typeMap: Record<string, string> = {
      'string': 'string',
      'number': 'number',
      'integer': 'number',
      'boolean': 'boolean',
      'array': 'object',
      'object': 'object',
    };
    const expectedType = typeMap[schema.type];
    const actualType = Array.isArray(data) ? 'object' : typeof data;

    if (expectedType && actualType !== expectedType) {
      errors.push(`Type mismatch: expected '${schema.type}', got '${typeof data}'`);
    }

    // integer 特殊检查
    if (schema.type === 'integer' && typeof data === 'number' && !Number.isInteger(data)) {
      errors.push(`Type mismatch: expected integer, got float`);
      correctedData = Math.round(data);
    }
  }

  // 检查 required 字段
  if (schema.required && Array.isArray(schema.required) && typeof data === 'object' && data !== null) {
    for (const field of schema.required) {
      if (!(field in data)) {
        errors.push(`Missing required field: '${field}'`);
      }
    }
  }

  // 检查 properties
  if (schema.properties && typeof schema.properties === 'object' && typeof data === 'object' && data !== null) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (key in data) {
        const result = validateJsonSchema(data[key], propSchema);
        if (!result.is_valid) {
          errors.push(...result.errors.map(e => `${key}.${e}`));
        }
      }
    }
  }

  // 检查 enum
  if (schema.enum && Array.isArray(schema.enum)) {
    if (!schema.enum.includes(data)) {
      errors.push(`Value not in enum: expected one of [${schema.enum.join(', ')}], got '${data}'`);
    }
  }

  // 检查 minimum / maximum (number)
  if (typeof data === 'number') {
    if (schema.minimum !== undefined && data < schema.minimum) {
      errors.push(`Value ${data} is below minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && data > schema.maximum) {
      errors.push(`Value ${data} exceeds maximum ${schema.maximum}`);
    }
  }

  // 检查 minLength / maxLength (string)
  if (typeof data === 'string') {
    if (schema.minLength !== undefined && data.length < schema.minLength) {
      errors.push(`String length ${data.length} is below minLength ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && data.length > schema.maxLength) {
      errors.push(`String length ${data.length} exceeds maxLength ${schema.maxLength}`);
    }
  }

  // 检查 array items
  if (schema.type === 'array' && Array.isArray(data) && schema.items) {
    for (let i = 0; i < data.length; i++) {
      const result = validateJsonSchema(data[i], schema.items);
      if (!result.is_valid) {
        errors.push(...result.errors.map(e => `[${i}].${e}`));
      }
    }
  }

  return {
    is_valid: errors.length === 0,
    errors,
    corrected_data: correctedData,
  };
}

// GET — 查询单个 schema 详情
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const db = await getGpuDb();
  const { id } = params;

  const result = db.exec(
    `SELECT id, name, description, schema_definition, org_id, user_id, usage_count, created_at, updated_at
     FROM output_schemas WHERE id = ?`,
    [id]
  );

  if (!result[0]?.values?.length) {
    return NextResponse.json(
      { error: { message: 'Schema not found', type: 'not_found' } },
      { status: 404 }
    );
  }

  const row = result[0].values[0];

  // 获取该 schema 的验证统计
  const validationStats = db.exec(
    `SELECT
       COUNT(*) as total_validations,
       SUM(CASE WHEN is_valid = 1 THEN 1 ELSE 0 END) as successful_validations,
       SUM(CASE WHEN is_valid = 0 THEN 1 ELSE 0 END) as failed_validations
     FROM schema_validations WHERE schema_id = ?`,
    [id]
  );

  const stats = validationStats[0]?.values?.[0] || [0, 0, 0];

  return NextResponse.json({
    id: row[0],
    name: row[1],
    description: row[2],
    schema_definition: JSON.parse(row[3] || '{}'),
    org_id: row[4],
    user_id: row[5],
    usage_count: row[6],
    created_at: row[7],
    updated_at: row[8],
    validation_stats: {
      total: stats[0],
      successful: stats[1],
      failed: stats[2],
      success_rate: stats[0] > 0 ? Math.round((stats[1] / stats[0]) * 100) : 0,
    },
  });
}

// PUT — 更新 schema
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const db = await getGpuDb();
  const { id } = params;
  const body = await req.json();

  // 检查是否存在
  const existing = db.exec(`SELECT id FROM output_schemas WHERE id = ?`, [id]);
  if (!existing[0]?.values?.length) {
    return NextResponse.json(
      { error: { message: 'Schema not found', type: 'not_found' } },
      { status: 404 }
    );
  }

  const updates: string[] = [];
  const updateParams: any[] = [];

  if (body.name !== undefined) {
    updates.push('name = ?');
    updateParams.push(body.name);
  }
  if (body.description !== undefined) {
    updates.push('description = ?');
    updateParams.push(body.description);
  }
  if (body.schema_definition !== undefined) {
    let parsedSchema: any;
    try {
      parsedSchema = typeof body.schema_definition === 'string'
        ? JSON.parse(body.schema_definition)
        : body.schema_definition;
    } catch {
      return NextResponse.json(
        { error: { message: 'schema_definition must be valid JSON', type: 'validation_error' } },
        { status: 400 }
      );
    }
    updates.push('schema_definition = ?');
    updateParams.push(JSON.stringify(parsedSchema));
  }

  if (updates.length === 0) {
    return NextResponse.json(
      { error: { message: 'No fields to update', type: 'validation_error' } },
      { status: 400 }
    );
  }

  updates.push('updated_at = ?');
  updateParams.push(Math.floor(Date.now() / 1000));
  updateParams.push(id);

  db.run(
    `UPDATE output_schemas SET ${updates.join(', ')} WHERE id = ?`,
    updateParams
  );
  await saveDb();

  // 返回更新后的数据
  const result = db.exec(
    `SELECT id, name, description, schema_definition, org_id, user_id, usage_count, created_at, updated_at
     FROM output_schemas WHERE id = ?`,
    [id]
  );
  const row = result[0].values[0];

  return NextResponse.json({
    id: row[0],
    name: row[1],
    description: row[2],
    schema_definition: JSON.parse(row[3] || '{}'),
    org_id: row[4],
    user_id: row[5],
    usage_count: row[6],
    created_at: row[7],
    updated_at: row[8],
  });
}

// DELETE — 删除 schema
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const db = await getGpuDb();
  const { id } = params;

  // 检查是否存在
  const existing = db.exec(`SELECT id FROM output_schemas WHERE id = ?`, [id]);
  if (!existing[0]?.values?.length) {
    return NextResponse.json(
      { error: { message: 'Schema not found', type: 'not_found' } },
      { status: 404 }
    );
  }

  // 删除关联的验证记录
  db.run(`DELETE FROM schema_validations WHERE schema_id = ?`, [id]);
  // 删除 schema
  db.run(`DELETE FROM output_schemas WHERE id = ?`, [id]);
  await saveDb();

  return NextResponse.json({ success: true, deleted: id });
}

// POST — 验证 JSON 是否符合 schema (不保存)
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const db = await getGpuDb();
  const { id } = params;
  const body = await req.json();
  const { data } = body;

  // 获取 schema
  const schemaResult = db.exec(
    `SELECT id, name, schema_definition FROM output_schemas WHERE id = ?`,
    [id]
  );

  if (!schemaResult[0]?.values?.length) {
    return NextResponse.json(
      { error: { message: 'Schema not found', type: 'not_found' } },
      { status: 404 }
    );
  }

  const schemaRow = schemaResult[0].values[0];
  const schemaDef = JSON.parse(schemaRow[2] || '{}');

  // 执行验证
  const validationResult = validateJsonSchema(data, schemaDef);

  return NextResponse.json({
    schema_id: id,
    schema_name: schemaRow[1],
    is_valid: validationResult.is_valid,
    errors: validationResult.errors,
    corrected_data: validationResult.corrected_data,
  });
}
