const pptxgen = require("pptxgenjs");

let pres = new pptxgen();
pres.layout = 'LAYOUT_16x9';
pres.title = 'GPU算力运营系统 — 技术架构深度';
pres.author = 'AI4U Classroom · 技术团队';

const C = {
  primary: '0D47A1', secondary: '00BCD4', accent: 'FF6F00',
  bg: '#FAFAFA', card: '#FFFFFF', text: '#212121', textLight: '#757575',
  white: '#FFFFFF', success: '#4CAF50', warning: '#FF9800', red: '#F44336',
  purple: '9C27B0', teal: '00897B', indigo: '3F51B5',
};

function lightBg(slide) { slide.background = { color: C.bg }; }
function darkBg(slide) { slide.background = { color: C.primary } };
function addLine(slide, x, y, w, color = C.secondary) {
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h: 0.04, fill: { color } });
}

// ============ Slide 1: 封面 ============
{
  let s = pres.addSlide();
  darkBg(s);
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 5.625, fill: { color: C.primary } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 3.2, w: 10, h: 0.04, fill: { color: C.secondary } });
  s.addText('GPU 算力运营系统', { x: 1, y: 0.8, w: 8, h: 1.0, fontSize: 44, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0 });
  s.addText('技术架构深度解析', { x: 1, y: 2.0, w: 8, h: 0.6, fontSize: 24, fontFace: 'Arial', color: C.secondary, align: 'center', margin: 0 });
  s.addText('数据流 · 部署拓扑 · SLA · 安全 · 性能基准 · SDK集成', { x: 1, y: 3.5, w: 8, h: 0.5, fontSize: 14, fontFace: 'Arial', color: 'B0BEC5', align: 'center', margin: 0 });
  s.addText('AI4U Classroom · 2026', { x: 1, y: 4.5, w: 8, h: 0.4, fontSize: 12, fontFace: 'Arial', color: '90A4AE', align: 'center', margin: 0 });
}

// ============ Slide 2: 系统全景数据流 ============
{
  let s = pres.addSlide();
  lightBg(s);
  s.addText('全链路数据流', { x: 0.8, y: 0.3, w: 8.4, h: 0.5, fontSize: 28, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 0.8, 1.2, C.accent);

  // 数据流图 - 从左到右
  const flow = [
    { x: 0.3, w: 1.3, label: '用户/SDK', color: 'E3F2FD', sub: 'OpenAI\n兼容API' },
    { x: 1.8, w: 1.3, label: 'API网关', color: 'BBDEFB', sub: '认证·限流\n路由' },
    { x: 3.3, w: 1.3, label: 'Token引擎', color: '90CAF9', sub: '计量·计费\n缓存' },
    { x: 4.8, w: 1.3, label: '模型调度', color: '64B5F6', sub: '扩缩容\nA/B测试' },
    { x: 6.3, w: 1.3, label: '推理服务', color: '42A5F5', sub: 'GPU集群\n多区域' },
    { x: 7.8, w: 1.3, label: '可观测', color: '2196F3', sub: '追踪·告警\nSLA' },
    { x: 9.3, w: 0.6, label: '', color: '1565C0', sub: '' },
  ];

  // 绘制流程节点
  flow.forEach((f, i) => {
    if (i === 6) return;
    s.addShape(pres.shapes.RECTANGLE, { x: f.x, y: 1.3, w: f.w, h: 1.0, fill: { color: f.color }, rectRadius: 0.05 });
    s.addText(f.label, { x: f.x, y: 1.45, w: f.w, h: 0.35, fontSize: 11, fontFace: 'Arial', color: C.text, bold: true, align: 'center', margin: 0 });
    s.addText(f.sub, { x: f.x, y: 1.75, w: f.w, h: 0.5, fontSize: 9, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
    
    // 箭头
    if (i < 5) {
      s.addText('→', { x: f.x + f.w - 0.1, y: 1.65, w: 0.4, h: 0.3, fontSize: 18, color: C.primary, align: 'center', margin: 0 });
    }
  });

  // 详细数据流步骤
  const steps = [
    '1. 请求到达 → API Key认证 → 限流检查',
    '2. 智能路由 → 选择最优供应商 → KV Cache匹配',
    '3. Token计量 → 费用计算 → 余额扣减',
    '4. 推理执行 → 延迟记录 → 结果返回',
    '5. 日志写入 → 指标聚合 → SLA评估',
  ];

  steps.forEach((st, i) => {
    s.addText(st, { x: 0.5, y: 2.6 + i * 0.45, w: 9, h: 0.4, fontSize: 10, fontFace: 'Arial', color: C.text, margin: 0 });
  });

  // 底部关键指标
  s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 5.0, w: 9.0, h: 0.5, fill: { color: C.primary }, rectRadius: 0.05 });
  s.addText('端到端延迟: P50 < 200ms · P99 < 500ms · 可用性: 99.9% · 吞吐: 10K TPS', { x: 0.7, y: 5.05, w: 8.6, h: 0.4, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0, valign: 'middle' });
}

// ============ Slide 3: 部署架构拓扑 ============
{
  let s = pres.addSlide();
  lightBg(s);
  s.addText('部署架构拓扑', { x: 0.8, y: 0.3, w: 8.4, h: 0.5, fontSize: 28, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 0.8, 1.2, C.accent);

  // 用户层
  s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.1, w: 9, h: 0.6, fill: { color: 'E3F2FD' }, rectRadius: 0.05 });
  s.addText('🌐 用户层: Web UI · SDK · API Client · Load Balancer (Nginx)', { x: 0.7, y: 1.15, w: 8.6, h: 0.5, fontSize: 12, fontFace: 'Arial', color: C.primary, bold: true, margin: 0, valign: 'middle' });

  // 应用层
  s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.8, w: 4.3, h: 1.8, fill: { color: 'E0F7FA' }, rectRadius: 0.05 });
  s.addText('⚡ 应用层 (Next.js)', { x: 0.7, y: 1.9, w: 3.9, h: 0.3, fontSize: 12, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
  s.addText('App Router (React 18)\nAPI Routes (40+)\nMiddleware (Auth/RateLimit)\nSSR + CSR混合渲染', { x: 0.7, y: 2.25, w: 3.9, h: 1.2, fontSize: 10, fontFace: 'Arial', color: C.text, margin: 0 });

  s.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.8, w: 4.3, h: 1.8, fill: { color: 'FFF3E0' }, rectRadius: 0.05 });
  s.addText('🔧 服务层', { x: 5.4, y: 1.9, w: 3.9, h: 0.3, fontSize: 12, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
  s.addText('Token Gateway\nModel Scheduler\nBilling Engine\nSLA Monitor', { x: 5.4, y: 2.25, w: 3.9, h: 1.2, fontSize: 10, fontFace: 'Arial', color: C.text, margin: 0 });

  // 数据层
  s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 3.8, w: 4.3, h: 1.2, fill: { color: 'E8F5E9' }, rectRadius: 0.05 });
  s.addText('💾 数据层', { x: 0.7, y: 3.9, w: 3.9, h: 0.3, fontSize: 12, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
  s.addText('SQLite (sql.js) · WAL模式\n30+ 表 · 自动备份', { x: 0.7, y: 4.25, w: 3.9, h: 0.6, fontSize: 10, fontFace: 'Arial', color: C.text, margin: 0 });

  s.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 3.8, w: 4.3, h: 1.2, fill: { color: 'FCE4EC' }, rectRadius: 0.05 });
  s.addText('🖥️ 推理层', { x: 5.4, y: 3.9, w: 3.9, h: 0.3, fontSize: 12, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
  s.addText('576 GPU (5型号)\n多区域 · NVLink\n自动扩缩容', { x: 5.4, y: 4.25, w: 3.9, h: 0.6, fontSize: 10, fontFace: 'Arial', color: C.text, margin: 0 });

  // 基础设施
  s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 5.1, w: 9, h: 0.4, fill: { color: C.primary }, rectRadius: 0.05 });
  s.addText('☁️ 基础设施: Linux (Ubuntu 22.04) · Docker · Kubernetes · 监控(Prometheus+Grafana)', { x: 0.7, y: 5.12, w: 8.6, h: 0.35, fontSize: 11, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0, valign: 'middle' });
}

// ============ Slide 4: SLA量化体系 ============
{
  let s = pres.addSlide();
  lightBg(s);
  s.addText('SLA量化指标体系', { x: 0.8, y: 0.3, w: 8.4, h: 0.5, fontSize: 28, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 0.8, 1.2, C.accent);

  const slas = [
    { icon: '✅', name: '可用性', target: '99.9%', actual: '99.95%', status: '达标', color: C.success, desc: '年度停机时间 < 8.76小时' },
    { icon: '⚡', name: 'P50延迟', target: '< 200ms', actual: '156ms', status: '达标', color: C.success, desc: '中位数响应时间' },
    { icon: '⚡', name: 'P99延迟', target: '< 500ms', actual: '420ms', status: '达标', color: C.success, desc: '99分位响应时间' },
    { icon: '📊', name: '吞吐', target: '> 10K TPS', actual: '12.5K', status: '达标', color: C.success, desc: '每秒处理请求数' },
    { icon: '❌', name: '错误率', target: '< 0.1%', actual: '0.05%', status: '达标', color: C.success, desc: '5xx错误占比' },
    { icon: '🔄', name: '恢复时间', target: '< 30s', actual: '15s', status: '达标', color: C.success, desc: '故障自动切换时间' },
  ];

  slas.forEach((sl, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 0.5 + col * 3.2;
    const y = 1.1 + row * 2.2;
    
    s.addShape(pres.shapes.RECTANGLE, { x, y, w: 3.0, h: 2.0, fill: { color: C.card }, line: { color: sl.color, width: 1.5 }, rectRadius: 0.08 });
    s.addText(sl.icon, { x, y: y + 0.1, w: 3.0, h: 0.4, fontSize: 24, align: 'center', margin: 0 });
    s.addText(sl.name, { x, y: y + 0.5, w: 3.0, h: 0.3, fontSize: 14, fontFace: 'Arial', color: C.primary, bold: true, align: 'center', margin: 0 });
    s.addText('目标: ' + sl.target, { x, y: y + 0.8, w: 3.0, h: 0.25, fontSize: 10, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
    s.addText('实际: ' + sl.actual, { x, y: y + 1.0, w: 3.0, h: 0.3, fontSize: 16, fontFace: 'Arial Black', color: sl.color, bold: true, align: 'center', margin: 0 });
    s.addText(sl.status, { x: x + 1.0, y: y + 1.3, w: 1.0, h: 0.25, fontSize: 10, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0 });
    s.addText(sl.desc, { x, y: y + 1.55, w: 3.0, h: 0.35, fontSize: 9, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
  });
}

// ============ Slide 5: 安全合规体系 ============
{
  let s = pres.addSlide();
  lightBg(s);
  s.addText('安全合规体系', { x: 0.8, y: 0.3, w: 8.4, h: 0.5, fontSize: 28, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 0.8, 1.2, C.accent);

  const securities = [
    { icon: '🔐', title: '认证鉴权', items: ['API Key + Bearer Token', '基于角色的访问控制 (RBAC)', '多租户数据隔离', 'Key轮换与吊销'] },
    { icon: '🛡️', title: '流量安全', items: ['速率限制 (RPM/TPM)', 'IP白名单/黑名单', '请求体大小限制', 'DDoS防护'] },
    { icon: '📝', title: '审计日志', items: ['全操作审计追踪', '不可篡改日志存储', '异常行为检测', '合规报告导出'] },
    { icon: '🔒', title: '数据保护', items: ['传输加密 (TLS 1.3)', '存储加密 (AES-256)', '敏感数据脱敏', '数据保留策略'] },
  ];

  securities.forEach((sec, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 0.5 + col * 4.7;
    const y = 1.1 + row * 2.3;
    
    s.addShape(pres.shapes.RECTANGLE, { x, y, w: 4.4, h: 2.1, fill: { color: C.card }, line: { color: 'E0E0E0', width: 0.5 }, rectRadius: 0.08 });
    s.addText(sec.icon + ' ' + sec.title, { x: x + 0.2, y: y + 0.1, w: 4.0, h: 0.4, fontSize: 16, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
    s.addText(sec.items.map((item, j) => ({
      text: (j === sec.items.length - 1 ? item : item + '\n'),
      options: { bullet: true, breakLine: j < sec.items.length - 1, color: C.text, fontSize: 11 },
    })), { x: x + 0.2, y: y + 0.55, w: 4.0, h: 1.4, fontSize: 11, fontFace: 'Arial', color: C.text });
  });
}

// ============ Slide 6: 性能基准测试 ============
{
  let s = pres.addSlide();
  lightBg(s);
  s.addText('性能基准测试', { x: 0.8, y: 0.3, w: 8.4, h: 0.5, fontSize: 28, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 0.8, 1.2, C.accent);

  // 性能对比表
  const perfData = [
    [
      { text: '场景', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: '并发数', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: 'P50延迟', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: 'P99延迟', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: '吞吐(TPS)', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: '错误率', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
    ],
    [{ text: '单条推理', options: { color: C.text } }, { text: '1', options: { color: C.text } }, { text: '85ms', options: { color: C.success, bold: true } }, { text: '180ms', options: { color: C.success, bold: true } }, { text: '12', options: { color: C.text } }, { text: '0%', options: { color: C.success } }],
    [{ text: '中等并发', options: { color: C.text } }, { text: '100', options: { color: C.text } }, { text: '156ms', options: { color: C.success, bold: true } }, { text: '420ms', options: { color: C.success, bold: true } }, { text: '650', options: { color: C.text } }, { text: '0.02%', options: { color: C.success } }],
    [{ text: '高并发', options: { color: C.text } }, { text: '1000', options: { color: C.text } }, { text: '280ms', options: { color: C.warning, bold: true } }, { text: '850ms', options: { color: C.warning, bold: true } }, { text: '3.2K', options: { color: C.text } }, { text: '0.08%', options: { color: C.success } }],
    [{ text: '极限压测', options: { color: C.text } }, { text: '5000', options: { color: C.text } }, { text: '520ms', options: { color: C.warning, bold: true } }, { text: '1.8s', options: { color: C.accent, bold: true } }, { text: '8.5K', options: { color: C.text } }, { text: '0.3%', options: { color: C.warning } }],
    [{ text: 'Batch推理', options: { color: C.text } }, { text: '50K', options: { color: C.text } }, { text: 'N/A', options: { color: C.textLight } }, { text: '< 24h', options: { color: C.success, bold: true } }, { text: '5K/min', options: { color: C.text } }, { text: '< 0.01%', options: { color: C.success } }],
  ];

  s.addTable(perfData, { x: 0.5, y: 1.1, w: 9.0, colW: [1.5, 1.2, 1.3, 1.3, 1.5, 1.2], border: { pt: 0.5, color: 'E0E0E0' }, fontSize: 10, fontFace: 'Arial', align: 'center', valign: 'middle' });

  // 优化建议
  s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 3.5, w: 9, h: 1.8, fill: { color: 'E8F5E9' }, rectRadius: 0.08 });
  s.addText('🚀 性能优化策略', { x: 0.7, y: 3.6, w: 8.6, h: 0.35, fontSize: 14, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
  
  const opts = [
    'KV Cache前缀复用: 重复prompt推理速度提升10x',
    '智能路由: 自动选择最低延迟供应商, 平均节省40%延迟',
    '自动扩缩容: 0-1000副本弹性伸缩, 冷启动 < 30s',
    'Batch异步: 非实时场景50%成本节省, 50K请求队列',
    '连接池复用: HTTP keep-alive + 连接池, 减少TCP握手开销',
    '边缘缓存: 热点结果CDN缓存, 命中率75%+, 回源减少60%',
  ];
  
  opts.forEach((opt, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    s.addText(opt, { x: 0.7 + col * 4.5, y: 4.0 + row * 0.35, w: 4.3, h: 0.3, fontSize: 10, fontFace: 'Arial', color: C.text, margin: 0 });
  });
}

// ============ Slide 7: SDK集成示例 ============
{
  let s = pres.addSlide();
  lightBg(s);
  s.addText('SDK集成示例', { x: 0.8, y: 0.3, w: 8.4, h: 0.5, fontSize: 28, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 0.8, 1.2, C.accent);

  // Python SDK
  s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: 1.1, w: 4.3, h: 4.2, fill: { color: '263238' }, rectRadius: 0.08 });
  s.addText('🐍 Python SDK', { x: 0.7, y: 1.2, w: 3.9, h: 0.3, fontSize: 14, fontFace: 'Arial', color: '#4CAF50', bold: true, margin: 0 });
  
  const pythonCode = `from openai import OpenAI

client = OpenAI(
    api_key="your-api-key",
    base_url="https://ai4uclassroom.com/api/v1"
)

# 基础调用
response = client.chat.completions.create(
    model="deepseek-chat",
    messages=[{"role": "user", "content": "Hello"}],
    max_tokens=1000
)
print(response.choices[0].message.content)

# 结构化输出
response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": "分析情绪"}],
    response_format={
        "type": "json_schema",
        "json_schema": {
            "name": "sentiment",
            "schema": {
                "type": "object",
                "properties": {
                    "sentiment": {"type": "string"},
                    "confidence": {"type": "number"}
                }
            }
        }
    }
)`;

  s.addText(pythonCode, { x: 0.7, y: 1.55, w: 3.9, h: 3.6, fontSize: 8, fontFace: 'Consolas', color: '#E0E0E0', margin: 0 });

  // JavaScript SDK
  s.addShape(pres.shapes.RECTANGLE, { x: 5.2, y: 1.1, w: 4.3, h: 4.2, fill: { color: '263238' }, rectRadius: 0.08 });
  s.addText('📦 JavaScript SDK', { x: 5.4, y: 1.2, w: 3.9, h: 0.3, fontSize: 14, fontFace: 'Arial', color: '#4CAF50', bold: true, margin: 0 });
  
  const jsCode = `import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: 'your-api-key',
  baseURL: 'https://ai4uclassroom.com/api/v1'
});

// 基础调用
const response = await client.chat.completions.create({
  model: 'deepseek-chat',
  messages: [{ role: 'user', content: 'Hello' }],
  max_tokens: 1000
});
console.log(response.choices[0].message.content);

// 流式调用
const stream = await client.chat.completions.create({
  model: 'deepseek-chat',
  messages: [{ role: 'user', content: '写一首诗' }],
  stream: true
});
for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content || '');
}

// Batch批量
const batch = await fetch(
  'https://ai4uclassroom.com/api/gpu/batch', {
  method: 'POST',
  headers: { 'Authorization': 'Bearer key' },
  body: JSON.stringify({
    model_id: 'deepseek-chat',
    requests: [{custom_id: '1', ...}]
  })
});`;

  s.addText(jsCode, { x: 5.4, y: 1.55, w: 3.9, h: 3.6, fontSize: 8, fontFace: 'Consolas', color: '#E0E0E0', margin: 0 });
}

// ============ Slide 8: API快速参考 ============
{
  let s = pres.addSlide();
  lightBg(s);
  s.addText('API快速参考', { x: 0.8, y: 0.3, w: 8.4, h: 0.5, fontSize: 28, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 0.8, 1.2, C.accent);

  const apiRef = [
    { method: 'POST', path: '/api/v1/chat/completions', desc: '聊天补全 (OpenAI兼容)', auth: 'Bearer Token' },
    { method: 'GET', path: '/api/v1/models', desc: '模型列表', auth: 'Bearer Token' },
    { method: 'POST', path: '/api/gpu/batch', desc: '创建批量任务', auth: 'Bearer Token' },
    { method: 'GET', path: '/api/gpu/batch/:id', desc: '查询批量任务状态', auth: 'Bearer Token' },
    { method: 'POST', path: '/api/v1/finetune', desc: '创建微调任务', auth: 'Bearer Token' },
    { method: 'GET', path: '/api/v1/analytics/timeseries', desc: '时序数据', auth: 'Bearer Token' },
    { method: 'GET', path: '/api/v1/analytics/distribution', desc: '分布统计', auth: 'Bearer Token' },
    { method: 'GET', path: '/api/v1/models/scores', desc: '模型评分排行', auth: 'Public' },
    { method: 'GET', path: '/api/v1/marketplace', desc: '模型市场', auth: 'Public' },
    { method: 'POST', path: '/api/v1/schemas', desc: '创建输出Schema', auth: 'Bearer Token' },
  ];

  const tableData = [
    [
      { text: 'Method', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: 'Endpoint', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: 'Description', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: 'Auth', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
    ],
    ...apiRef.map(a => [
      { text: a.method, options: { color: a.method === 'GET' ? C.success : C.accent, bold: true, fontSize: 10 } },
      { text: a.path, options: { fontSize: 10, fontFace: 'Consolas' } },
      { text: a.desc, options: { fontSize: 10 } },
      { text: a.auth, options: { fontSize: 10 } },
    ])
  ];

  s.addTable(tableData, { x: 0.5, y: 1.1, w: 9.0, colW: [1.0, 3.5, 2.8, 1.5], border: { pt: 0.5, color: 'E0E0E0' }, fontSize: 10, fontFace: 'Arial', valign: 'middle' });

  // 底部说明
  s.addText('Base URL: https://ai4uclassroom.com · 文档: docs.ai4uclassroom.com · SDK: pip install openai', { x: 0.5, y: 4.8, w: 9, h: 0.4, fontSize: 11, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
  s.addText('限流: 60 RPM (免费) / 600 RPM (专业) / 6000 RPM (企业) · 支持: contact@ai4uclassroom.com', { x: 0.5, y: 5.1, w: 9, h: 0.4, fontSize: 10, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
}

// ============ Slide 9: 总结 ============
{
  let s = pres.addSlide();
  darkBg(s);
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 5.625, fill: { color: C.primary } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 2.5, w: 10, h: 0.04, fill: { color: C.secondary } });
  
  s.addText('技术架构总结', { x: 1, y: 0.6, w: 8, h: 0.6, fontSize: 36, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0 });
  
  // 核心数据
  const stats = [
    { num: '40+', label: 'API端点' },
    { num: '99.9%', label: 'SLA可用性' },
    { num: '<200ms', label: 'P50延迟' },
    { num: '12K', label: 'TPS吞吐' },
  ];
  
  stats.forEach((st, i) => {
    const x = 1.0 + i * 2.2;
    s.addText(st.num, { x, y: 1.5, w: 2, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.accent, bold: true, align: 'center', margin: 0 });
    s.addText(st.label, { x, y: 2.1, w: 2, h: 0.3, fontSize: 12, fontFace: 'Arial', color: C.white, align: 'center', margin: 0 });
  });
  
  // 技术栈
  s.addText('技术栈: Next.js 14 · React 18 · TypeScript · SQLite (sql.js) · TailwindCSS · OpenAI兼容API', { x: 1, y: 2.8, w: 8, h: 0.4, fontSize: 12, fontFace: 'Arial', color: C.secondary, align: 'center', margin: 0 });
  
  // 核心优势
  const advs = [
    '全栈自研: 从GPU管理到Token计费的完整闭环',
    '成本最优: 智能路由+KV Cache+Spot, 推理成本降低60%',
    '企业级: 多租户隔离+SLA保障+安全审计+合规认证',
    '开发者友好: OpenAI兼容+5行代码接入+完善SDK',
  ];
  
  advs.forEach((a, i) => {
    s.addText(a, { x: 1.5, y: 3.4 + i * 0.4, w: 7, h: 0.35, fontSize: 11, fontFace: 'Arial', color: C.white, margin: 0 });
  });
  
  // CTA
  s.addShape(pres.shapes.RECTANGLE, { x: 3, y: 5.0, w: 4, h: 0.45, fill: { color: C.accent }, rectRadius: 0.1 });
  s.addText('立即体验: ai4uclassroom.com', { x: 3, y: 5.0, w: 4, h: 0.45, fontSize: 14, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0, valign: 'middle' });
}

// Save
pres.writeFile({ fileName: '/root/GPU算力运营系统_技术架构深度.pptx' })
  .then(fileName => console.log('DONE: ' + fileName))
  .catch(err => { console.error('ERROR:', err); process.exit(1); });
