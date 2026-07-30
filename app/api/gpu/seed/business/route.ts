import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function POST(req: NextRequest) {
  try {
    const db = await getGpuDb();
    const body = await req.json();
    const now = Math.floor(Date.now() / 1000);

    if (body.action === 'seed-all') {
      // Step 1: Add model providers (no FK dependencies)
      const providers = [
        { id: 'prov-deepseek', name: 'deepseek', display_name: 'DeepSeek', base_url: 'https://api.deepseek.com', api_key: 'sk-dem...key', models: ['deepseek-chat', 'deepseek-coder'], cost_input: 0.001, cost_output: 0.002, markup: 30, priority: 100 },
        { id: 'prov-qwen', name: 'qwen', display_name: '通义千问', base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', api_key: 'sk-dem...key', models: ['qwen-turbo', 'qwen-plus', 'qwen-max'], cost_input: 0.002, cost_output: 0.006, markup: 35, priority: 90 },
      ];

      for (const p of providers) {
        db.run(
          `INSERT OR IGNORE INTO model_providers (id, name, display_name, base_url, api_key_encrypted, models_json, cost_input_per_1k, cost_output_per_1k, markup_percent, priority, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          [p.id, p.name, p.display_name, p.base_url, Buffer.from(p.api_key).toString('base64'), JSON.stringify(p.models), p.cost_input, p.cost_output, p.markup, p.priority, now, now]
        );
      }

      // Step 2: Add agent skills (no FK dependencies)
      const skills = [
        { id: 'skill-stock-picker', name: '智能选股助手', description: '基于多因子模型筛选股票', category: 'finance', icon: '📈', pricing: 'per_call', price: 0.5, prompt: '请筛选以下股票：{input}' },
        { id: 'skill-data-cleaner', name: '数据清洗专家', description: '自动清洗标准化金融数据', category: 'data_analysis', icon: '🧹', pricing: 'free', price: 0, prompt: '请清洗数据：{input}' },
      ];

      for (const s of skills) {
        db.run(
          `INSERT OR IGNORE INTO agent_skills (id, name, description, category, icon, workflow_config, pricing_type, price_per_call, author, status, call_count, rating, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 4.8, ?, ?)`,
          [s.id, s.name, s.description, s.category, s.icon, JSON.stringify({ prompt_template: s.prompt }), s.pricing, s.price, 'platform', Math.floor(Math.random() * 200), now, now]
        );
      }

      await saveDb();
      return NextResponse.json({ success: true, message: '业务数据已初始化', data: { providers: providers.length, skills: skills.length } });
    }

    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message, stack: e.stack }, { status: 500 });
  }
}
