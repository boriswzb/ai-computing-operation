/**
 * Direct JSON Schema Validation API (不依赖模型)
 * POST /api/v1/schemas/validate
 * 接受: { data, schema }
 * 返回: { is_valid, errors, corrected_data }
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
      // 尝试类型修正
      if (schema.type === 'number' && typeof data === 'string') {
        const parsed = parseFloat(data);
        if (!isNaN(parsed)) {
          correctedData = parsed;
        } else {
          errors.push(`Type mismatch: expected '${schema.type}', got '${typeof data}' (cannot coerce)`);
        }
      } else if (schema.type === 'string' && typeof data === 'number') {
        correctedData = String(data);
      } else if (schema.type === 'boolean' && typeof data === 'string') {
        if (data.toLowerCase() === 'true') correctedData = true;
        else if (data.toLowerCase() === 'false') correctedData = false;
        else errors.push(`Type mismatch: expected 'boolean', got '${typeof data}' (cannot coerce)`);
      } else {
        errors.push(`Type mismatch: expected '${schema.type}', got '${typeof data}'`);
      }
    }

    // integer 特殊检查
    if (schema.type === 'integer' && typeof correctedData === 'number' && !Number.isInteger(correctedData)) {
      errors.push(`Type mismatch: expected integer, got float`);
      correctedData = Math.round(correctedData);
    }
  }

  // 检查 required 字段
  if (schema.required && Array.isArray(schema.required) && typeof data === 'object' && data !== null && !Array.isArray(data)) {
    for (const field of schema.required) {
      if (!(field in data)) {
        errors.push(`Missing required field: '${field}'`);
      }
    }
  }

  // 检查 properties
  if (schema.properties && typeof schema.properties === 'object' && typeof correctedData === 'object' && correctedData !== null && !Array.isArray(correctedData)) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (key in correctedData) {
        const result = validateJsonSchema(correctedData[key], propSchema);
        if (!result.is_valid) {
          errors.push(...result.errors.map(e => `${key}.${e}`));
        }
      }
    }
  }

  // 检查 enum
  if (schema.enum && Array.isArray(schema.enum)) {
    if (!schema.enum.includes(correctedData)) {
      errors.push(`Value not in enum: expected one of [${schema.enum.join(', ')}], got '${JSON.stringify(correctedData)}'`);
    }
  }

  // 检查 minimum / maximum (number)
  if (typeof correctedData === 'number') {
    if (schema.minimum !== undefined && correctedData < schema.minimum) {
      errors.push(`Value ${correctedData} is below minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && correctedData > schema.maximum) {
      errors.push(`Value ${correctedData} exceeds maximum ${schema.maximum}`);
    }
    if (schema.exclusiveMinimum !== undefined && correctedData <= schema.exclusiveMinimum) {
      errors.push(`Value ${correctedData} must be greater than ${schema.exclusiveMinimum}`);
    }
    if (schema.exclusiveMaximum !== undefined && correctedData >= schema.exclusiveMaximum) {
      errors.push(`Value ${correctedData} must be less than ${schema.exclusiveMaximum}`);
    }
  }

  // 检查 minLength / maxLength (string)
  if (typeof correctedData === 'string') {
    if (schema.minLength !== undefined && correctedData.length < schema.minLength) {
      errors.push(`String length ${correctedData.length} is below minLength ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && correctedData.length > schema.maxLength) {
      errors.push(`String length ${correctedData.length} exceeds maxLength ${schema.maxLength}`);
    }
    if (schema.pattern) {
      const regex = new RegExp(schema.pattern);
      if (!regex.test(correctedData)) {
        errors.push(`String does not match pattern: ${schema.pattern}`);
      }
    }
  }

  // 检查 array items
  if (schema.type === 'array' && Array.isArray(correctedData) && schema.items) {
    if (schema.minItems !== undefined && correctedData.length < schema.minItems) {
      errors.push(`Array length ${correctedData.length} is below minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && correctedData.length > schema.maxItems) {
      errors.push(`Array length ${correctedData.length} exceeds maxItems ${schema.maxItems}`);
    }
    for (let i = 0; i < correctedData.length; i++) {
      const result = validateJsonSchema(correctedData[i], schema.items);
      if (!result.is_valid) {
        errors.push(...result.errors.map(e => `[${i}].${e}`));
      }
    }
  }

  // 检查 const
  if (schema.const !== undefined) {
    if (JSON.stringify(correctedData) !== JSON.stringify(schema.const)) {
      errors.push(`Value does not match const: expected ${JSON.stringify(schema.const)}, got ${JSON.stringify(correctedData)}`);
    }
  }

  return {
    is_valid: errors.length === 0,
    errors,
    corrected_data: correctedData,
  };
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { data, schema, save_validation, schema_id } = body;

  if (!schema) {
    return NextResponse.json(
      { error: { message: 'schema is required', type: 'validation_error' } },
      { status: 400 }
    );
  }

  // 解析 schema (支持字符串或对象)
  let parsedSchema: any;
  try {
    parsedSchema = typeof schema === 'string' ? JSON.parse(schema) : schema;
  } catch {
    return NextResponse.json(
      { error: { message: 'schema must be valid JSON', type: 'validation_error' } },
      { status: 400 }
    );
  }

  // 执行验证
  const validationResult = validateJsonSchema(data, parsedSchema);

  // 可选保存验证记录
  if (save_validation && schema_id) {
    const id = generateId();
    db.run(
      `INSERT INTO schema_validations (id, request_id, schema_id, is_valid, validation_errors, model_output, corrected_output, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        null,
        schema_id,
        validationResult.is_valid ? 1 : 0,
        JSON.stringify(validationResult.errors),
        JSON.stringify(data),
        JSON.stringify(validationResult.corrected_data),
        Math.floor(Date.now() / 1000),
      ]
    );

    // 更新 schema 使用计数
    db.run(
      `UPDATE output_schemas SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?`,
      [Math.floor(Date.now() / 1000), schema_id]
    );
    await saveDb();
  }

  return NextResponse.json({
    is_valid: validationResult.is_valid,
    errors: validationResult.errors,
    corrected_data: validationResult.corrected_data,
    error_count: validationResult.errors.length,
  });
}
