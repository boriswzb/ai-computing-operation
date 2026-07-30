const pptxgen = require("pptxgenjs");

let pres = new pptxgen();
pres.layout = 'LAYOUT_16x9';
pres.title = 'GPU算力运营系统 — 5轮迭代成果';
pres.author = 'AI4U Classroom';

const C = {
  navy: '0D1B2A', deepBlue: '1B2838', teal: '0891B2', cyan: '22D3EE',
  ice: 'E0F2FE', white: 'FFFFFF', slate: '94A3B8', amber: 'F59E0B',
  emerald: '10B981', red: 'EF4444', purple: '8B5CF6', bg: '0F172A',
  card: '1E293B', cardBorder: '334155', pink: 'EC4899',
};

function darkBg(slide) { slide.background = { color: C.bg }; }
function makeShadow() { return { type: "outer", color: "000000", blur: 6, offset: 2, angle: 135, opacity: 0.15 }; }

function addTitleBar(slide, title, subtitle) {
  slide.addText(title, { x: 0.6, y: 0.2, w: 8.8, h: 0.7, fontSize: 28, fontFace: 'Arial Black', color: C.white, bold: true, margin: 0 });
  if (subtitle) slide.addText(subtitle, { x: 0.6, y: 0.85, w: 8.8, h: 0.4, fontSize: 13, fontFace: 'Arial', color: C.cyan, margin: 0 });
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.6, y: 1.2, w: 1.2, h: 0.04, fill: { color: C.teal } });
}

function addCard(slide, x, y, w, h, fillColor = C.card) {
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: fillColor }, line: { color: C.cardBorder, width: 0.5 }, shadow: makeShadow() });
}

function addKpiBlock(slide, x, y, value, label, color = C.cyan) {
  addCard(slide, x, y, 2.0, 1.0);
  slide.addText(value, { x, y: y + 0.1, w: 2.0, h: 0.5, fontSize: 24, fontFace: 'Arial Black', color, bold: true, align: 'center', margin: 0 });
  slide.addText(label, { x, y: y + 0.55, w: 2.0, h: 0.35, fontSize: 10, fontFace: 'Arial', color: C.slate, align: 'center', margin: 0 });
}

function addSectionHeader(slide, text, y = 1.45) {
  slide.addText(text, { x: 0.6, y, w: 8.8, h: 0.5, fontSize: 18, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
}

// ============ SLIDE 1: Title ============
{
  let s = pres.addSlide();
  darkBg(s);
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 5.625, fill: { color: C.navy } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 2.3, w: 10, h: 0.06, fill: { color: C.teal } });
  s.addText('GPU 算力运营系统', { x: 0.8, y: 0.8, w: 8.4, h: 1.0, fontSize: 42, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0 });
  s.addText('5轮迭代改进成果 · 全面对标 Token Factory', { x: 0.8, y: 2.6, w: 8.4, h: 0.6, fontSize: 20, fontFace: 'Arial', color: C.cyan, align: 'center', margin: 0 });
  s.addText('576 GPU · 24个功能模块 · 40+ API端点 · 对标10+业界厂商', { x: 0.8, y: 3.8, w: 8.4, h: 0.5, fontSize: 14, fontFace: 'Arial', color: C.slate, align: 'center', margin: 0 });
  s.addText('AI4U Classroom · ai4uclassroom.com · 2026', { x: 0.8, y: 4.8, w: 8.4, h: 0.4, fontSize: 11, fontFace: 'Arial', color: '64748B', align: 'center', margin: 0 });
}

// ============ SLIDE 2: Iteration Overview ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '5轮迭代总览', '从基础Token工厂到全栈AI基础设施');

  const rounds = [
    { y: 1.45, label: 'Round 1', title: 'Token经济基础', color: '059669', items: ['Token级精确计量', 'Serverless缩到零', '请求延迟追踪 (queue/prefill/decode)', '智能供应商路由', 'Batch批量推理API'] },
    { y: 2.35, label: 'Round 2', title: '可观测性 + 评估', color: '0891B2', items: ['实时可观测性仪表板', '时序数据+延迟分布', '模型评估Benchmark系统', 'P50/P90/P99延迟追踪'] },
    { y: 3.25, label: 'Round 3', title: '训练 + 调度', color: '7C3AED', items: ['Fine-tuning即服务 (SFT/DPO)', '多区域调度系统', '智能区域推荐', '跨区域配额管理'] },
    { y: 4.15, label: 'Round 4', title: '推理优化', color: 'DC2626', items: ['KV Cache前缀缓存', '缓存命中率追踪', '结构化输出/JSON Schema', '在线Schema验证'] },
    { y: 5.05, label: 'Round 5', title: '生态完善', color: 'D97706', items: ['模型市场 (搜索/分类/评论)', '模型版本管理', 'A/B测试 + 金丝雀发布', '部署历史审计'] },
  ];

  rounds.forEach(r => {
    s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: r.y, w: 1.2, h: 0.7, fill: { color: r.color }, rectRadius: 0.05 });
    s.addText(r.label, { x: 0.5, y: r.y + 0.05, w: 1.2, h: 0.3, fontSize: 10, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0 });
    s.addText(r.title, { x: 0.5, y: r.y + 0.32, w: 1.2, h: 0.3, fontSize: 9, fontFace: 'Arial', color: 'E2E8F0', align: 'center', margin: 0 });
    s.addText(r.items.map((item, j) => ({
      text: (j === r.items.length - 1 ? item : item + '\n'),
      options: { bullet: true, breakLine: j < r.items.length - 1, color: C.ice, fontSize: 9 },
    })), { x: 1.85, y: r.y + 0.05, w: 7.5, h: 0.65, fontSize: 9, fontFace: 'Arial', color: C.ice });
  });
}

// ============ SLIDE 3: Competitor Landscape ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '业界对标全景', '10+ Token Factory 厂商能力对比');

  const tableData = [
    [
      { text: '厂商', options: { fill: { color: C.teal }, color: C.white, bold: true, fontSize: 10 } },
      { text: '核心能力', options: { fill: { color: C.teal }, color: C.white, bold: true, fontSize: 10 } },
      { text: '计费粒度', options: { fill: { color: C.teal }, color: C.white, bold: true, fontSize: 10 } },
      { text: '对标模块', options: { fill: { color: C.teal }, color: C.white, bold: true, fontSize: 10 } },
    ],
    [{ text: '硅基流动\nSiliconFlow', options: { color: C.ice, bold: true } }, { text: '100+模型聚合\nOpenAI兼容API', options: { color: C.ice } }, { text: '¥/M Tokens\n缓存折扣', options: { color: C.ice } }, { text: 'Token网关\n智能路由', options: { color: C.cyan, bold: true } }],
    [{ text: 'CoreWeave', options: { color: C.ice, bold: true } }, { text: '10万+ GPU\nK8s+Slurm', options: { color: C.ice } }, { text: '按分钟\n预留实例', options: { color: C.ice } }, { text: '多区域调度\n裸算力', options: { color: C.cyan, bold: true } }],
    [{ text: 'RunPod', options: { color: C.ice, bold: true } }, { text: 'Serverless\n按秒计费', options: { color: C.ice } }, { text: '按秒\nSpot/On-demand', options: { color: C.ice } }, { text: '缩到零\nSpot竞价', options: { color: C.cyan, bold: true } }],
    [{ text: 'Together AI', options: { color: C.ice, bold: true } }, { text: 'Fine-tuning\nBatch 50%折扣', options: { color: C.ice } }, { text: 'Token\n按分钟', options: { color: C.ice } }, { text: 'Fine-tuning\nBatch API', options: { color: C.cyan, bold: true } }],
    [{ text: 'Fireworks AI', options: { color: C.ice, bold: true } }, { text: 'KV Cache\nStructured Output', options: { color: C.ice } }, { text: 'Token\n按量', options: { color: C.ice } }, { text: 'KV Cache\nJSON Schema', options: { color: C.cyan, bold: true } }],
    [{ text: 'HuggingFace', options: { color: C.ice, bold: true } }, { text: '模型Hub\n版本管理', options: { color: C.ice } }, { text: '免费+付费\nInference API', options: { color: C.ice } }, { text: '模型市场\n版本部署', options: { color: C.cyan, bold: true } }],
    [{ text: 'Grafana AI', options: { color: C.ice, bold: true } }, { text: 'LLM可观测性\nToken分析', options: { color: C.ice } }, { text: '订阅制', options: { color: C.ice } }, { text: '可观测性\n仪表板', options: { color: C.cyan, bold: true } }],
    [{ text: 'Replicate', options: { color: C.ice, bold: true } }, { text: '模型部署\nA/B测试', options: { color: C.ice } }, { text: '按秒\n按预测', options: { color: C.ice } }, { text: '版本部署\nA/B测试', options: { color: C.cyan, bold: true } }],
  ];

  s.addTable(tableData, { x: 0.3, y: 1.45, w: 9.4, colW: [1.5, 2.5, 2.0, 2.5], border: { pt: 0.5, color: '334155' }, fontSize: 9, fontFace: 'Arial', align: 'center', valign: 'middle' });
}

// ============ SLIDE 4: Round 1 Detail ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, 'Round 1: Token经济基础', '对标 SiliconFlow + RunPod Serverless');

  addKpiBlock(s, 0.5, 1.45, '5', '新增API端点', C.cyan);
  addKpiBlock(s, 2.65, 1.45, '3', '新数据表', C.emerald);
  addKpiBlock(s, 4.8, 1.45, '8', '新字段', C.purple);

  addCard(s, 0.5, 2.6, 4.3, 2.5, '1E293B');
  s.addText('✅ 已交付功能', { x: 0.7, y: 2.75, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
  s.addText([
    { text: 'Token级计量: cache_read/write, queue/prefill/decode\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'Serverless缩到零: min_replicas=0, 冷启动提示\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '智能路由: 成功率×延迟因子×优先级评分\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'Batch API: 50K请求, 50%折扣, 24h完成\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '健康检查: POST /api/gpu/providers/health-check', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], { x: 0.7, y: 3.2, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  addCard(s, 5.0, 2.6, 4.3, 2.5, '172543');
  s.addText('📊 对标结果', { x: 5.2, y: 2.75, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText([
    { text: '✅ Token计量 ≈ SiliconFlow ¥/M Tokens\n', options: { bullet: true, breakLine: true, color: C.emerald, fontSize: 10 } },
    { text: '✅ 缩到零 ≈ RunPod Serverless\n', options: { bullet: true, breakLine: true, color: C.emerald, fontSize: 10 } },
    { text: '✅ Batch 50% ≈ Together AI Batch\n', options: { bullet: true, breakLine: true, color: C.emerald, fontSize: 10 } },
    { text: '✅ 智能路由 ≈ Cloudflare AI Gateway\n', options: { bullet: true, breakLine: true, color: C.emerald, fontSize: 10 } },
    { text: '⚠️ 缓存定价: 已支持, 需接入实际KV Cache', options: { bullet: true, color: C.amber, fontSize: 10 } },
  ], { x: 5.2, y: 3.2, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });
}

// ============ SLIDE 5: Round 2 Detail ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, 'Round 2: 可观测性 + 模型评估', '对标 Grafana AI Observability + Weights & Biases');

  addCard(s, 0.5, 1.45, 4.3, 1.8, '1E3A5F');
  s.addText('📉 可观测性仪表板', { x: 0.7, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText('KPI卡片 · 时序图(SVG) · 延迟分布直方图 · 模型饼图 · 供应商对比表 · 30s自动刷新', { x: 0.7, y: 2.0, w: 3.9, h: 1.1, fontSize: 10, fontFace: 'Arial', color: C.ice });

  addCard(s, 5.0, 1.45, 4.3, 1.8, '172543');
  s.addText('🏅 模型评估Benchmark', { x: 5.2, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
  s.addText('评分算法: latency×0.3 + cost×0.25 + quality×0.25 + throughput×0.2 · 多维度排名 · 最佳模型推荐', { x: 5.2, y: 2.0, w: 3.9, h: 1.1, fontSize: 10, fontFace: 'Arial', color: C.ice });

  addCard(s, 0.5, 3.4, 8.8, 1.8, '0F172A');
  s.addText('API端点', { x: 0.7, y: 3.5, w: 8.4, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText([
    { text: 'GET /api/v1/analytics/timeseries · ', options: { color: C.ice, fontSize: 10 } },
    { text: 'GET /api/v1/analytics/distribution · ', options: { color: C.ice, fontSize: 10 } },
    { text: 'GET /api/v1/analytics/traces · ', options: { color: C.ice, fontSize: 10 } },
    { text: 'GET /api/v1/benchmarks · ', options: { color: C.ice, fontSize: 10 } },
    { text: 'GET /api/v1/benchmarks/[id] · ', options: { color: C.ice, fontSize: 10 } },
    { text: 'GET /api/v1/models/scores', options: { color: C.ice, fontSize: 10 } },
  ], { x: 0.7, y: 3.9, w: 8.4, h: 0.5, fontSize: 10, fontFace: 'Arial', color: C.ice });
}

// ============ SLIDE 6: Round 3 Detail ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, 'Round 3: Fine-tuning + 多区域调度', '对标 Together AI + Lambda Labs + Nebius');

  addCard(s, 0.5, 1.45, 4.3, 2.5, '1E3A5F');
  s.addText('🎯 Fine-tuning即服务', { x: 0.7, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.purple, bold: true, margin: 0 });
  s.addText([
    { text: 'SFT / Instruction / DPO 三种训练类型\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'LoRA微调参数配置 (r, alpha, dropout)\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '实时成本估算 (GPU-hour × 样本数)\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '训练指标监控 (loss曲线, checkpoints)\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '一键部署: 训练完成→推理端点', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], { x: 0.7, y: 2.05, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  addCard(s, 5.0, 1.45, 4.3, 2.5, '172543');
  s.addText('🌍 多区域调度', { x: 5.2, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.amber, bold: true, margin: 0 });
  s.addText([
    { text: '区域管理: 容量/延迟/成本因子\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '智能推荐: latency/cost/availability\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '调度策略: round_robin/least_loaded\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '跨区域配额: 每区域GPU/Job限额\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '故障转移: 区域不可用自动切换', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], { x: 5.2, y: 2.05, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });
}

// ============ SLIDE 7: Round 4 Detail ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, 'Round 4: 推理优化', '对标 Fireworks AI + Baseten + SGLang');

  addCard(s, 0.5, 1.45, 4.3, 2.5, '1E3A5F');
  s.addText('⚡ KV Cache前缀缓存', { x: 0.7, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText([
    { text: 'RadixAttention风格前缀匹配\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '缓存命中率追踪 + 节省计算时间\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '缓存预热: 手动添加常用prefix\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'TTL过期 + 最大条目数配置\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '节省成本估算 (cache_read × 80%)', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], { x: 0.7, y: 2.05, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  addCard(s, 5.0, 1.45, 4.3, 2.5, '172543');
  s.addText('📐 结构化输出', { x: 5.2, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.purple, bold: true, margin: 0 });
  s.addText([
    { text: 'JSON Schema定义 + 版本管理\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '在线验证工具 (type/required/enum)\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'response_format透传到供应商\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '验证记录 + 成功率统计\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'API文档 + curl示例', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], { x: 5.2, y: 2.05, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });
}

// ============ SLIDE 8: Round 5 Detail ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, 'Round 5: 生态完善', '对标 HuggingFace Hub + Replicate + Baseten');

  addCard(s, 0.5, 1.45, 4.3, 2.5, '1E3A5F');
  s.addText('🏪 模型市场', { x: 0.7, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
  s.addText([
    { text: '搜索/分类/排序 (popular/newest/rating)\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '模型卡片: 描述/版本/评论/统计\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '分类管理: 层级分类+模型映射\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '评分系统: 1-5星+文字评论\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '一键部署: 市场→推理端点', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], { x: 0.7, y: 2.05, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  addCard(s, 5.0, 1.45, 4.3, 2.5, '172543');
  s.addText('🚀 版本部署 + A/B测试', { x: 5.2, y: 1.6, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.amber, bold: true, margin: 0 });
  s.addText([
    { text: '版本管理: 多版本+默认版本+changelog\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '部署类型: production/staging/canary\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'A/B测试: 流量分割+胜率+置信度\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '金丝雀发布: 渐进式流量切换\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '部署历史: 审计日志+一键回滚', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], { x: 5.2, y: 2.05, w: 3.9, h: 1.8, fontSize: 10, fontFace: 'Arial', color: C.ice });
}

// ============ SLIDE 9: Architecture Final ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '最终架构全景', '24个功能模块 · 40+ API端点');

  // 4 layers with all modules
  const layers = [
    { y: 1.45, label: '外部层', color: '7C3AED', modules: '租户中心 · 开发者门户 · Agent平台 · 会员中心 · 高级功能' },
    { y: 2.25, label: '运营层', color: '0891B2', modules: '运营总览 · 可观测性 · 模型评估 · 度量运营 · 成本优化 · SLA · 服务状态' },
    { y: 3.05, label: '平台层', color: '0D9488', modules: '裸算力 · Token网关 · 模型服务 · 模型市场 · 版本部署 · Fine-tuning · KV Cache · 结构化输出 · 服务目录' },
    { y: 3.85, label: '资源层', color: '1E40AF', modules: '资源管理 · 多区域调度 · GPU热力图 · GPU健康 · 容量规划' },
  ];

  layers.forEach(l => {
    s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y: l.y, w: 9.0, h: 0.7, fill: { color: l.color }, line: { color: 'FFFFFF', width: 0.3, transparency: 70 }, rectRadius: 0.05, shadow: makeShadow() });
    s.addText(l.label, { x: 0.7, y: l.y + 0.05, w: 1.5, h: 0.35, fontSize: 12, fontFace: 'Arial Black', color: C.white, bold: true, margin: 0 });
    s.addText(l.modules, { x: 2.3, y: l.y + 0.05, w: 7.0, h: 0.6, fontSize: 10, fontFace: 'Arial', color: 'E2E8F0', margin: 0, valign: 'middle' });
  });

  // Foundation
  addCard(s, 0.5, 4.8, 9.0, 0.7, '1E3A5F');
  s.addText('🖥️ GPU 算力基座: 576卡 · A100/H100/L40S/昇腾910B/昇腾910C · Region → AZ → VDC · 模拟设备数据可初始化', { x: 0.7, y: 4.85, w: 8.6, h: 0.6, fontSize: 11, fontFace: 'Arial', color: C.cyan, bold: true, align: 'center', margin: 0 });
}

// ============ SLIDE 10: API Inventory ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, 'API端点清单', '40+ RESTful API · 全部真实可调用');

  const apis = [
    { group: 'Token经济 (Round 1)', color: C.emerald, items: ['POST /api/v1/chat/completions', 'POST /api/gpu/batch', 'GET /api/gpu/batch/[id]', 'POST /api/gpu/providers/health-check', 'GET /api/gpu/billing'] },
    { group: '可观测性 (Round 2)', color: C.cyan, items: ['GET /api/v1/analytics/timeseries', 'GET /api/v1/analytics/distribution', 'GET /api/v1/analytics/traces', 'GET /api/v1/benchmarks', 'GET /api/v1/models/scores'] },
    { group: '训练+调度 (Round 3)', color: C.purple, items: ['POST /api/v1/finetune', 'GET /api/v1/finetune/[id]', 'POST /api/v1/finetune/estimate', 'GET /api/v1/regions', 'GET /api/v1/regions/recommend'] },
    { group: '推理优化 (Round 4)', color: C.amber, items: ['GET /api/v1/cache', 'POST /api/v1/cache/warmup', 'GET /api/v1/cache/config', 'GET /api/v1/schemas', 'POST /api/v1/schemas/validate'] },
    { group: '生态 (Round 5)', color: C.pink, items: ['GET /api/v1/marketplace', 'GET /api/v1/marketplace/[id]', 'GET /api/v1/deployments', 'POST /api/v1/ab-tests', 'GET /api/v1/models/versions'] },
  ];

  apis.forEach((g, i) => {
    const y = 1.45 + i * 0.82;
    s.addShape(pres.shapes.RECTANGLE, { x: 0.5, y, w: 2.2, h: 0.7, fill: { color: g.color }, rectRadius: 0.05 });
    s.addText(g.group, { x: 0.5, y: y + 0.05, w: 2.2, h: 0.6, fontSize: 10, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0, valign: 'middle' });
    s.addText(g.items.map((item, j) => ({
      text: (j === g.items.length - 1 ? item : item + '\n'),
      options: { bullet: true, breakLine: j < g.items.length - 1, color: C.ice, fontSize: 9 },
    })), { x: 2.9, y: y + 0.05, w: 6.5, h: 0.65, fontSize: 9, fontFace: 'Arial', color: C.ice });
  });
}

// ============ SLIDE 11: Summary ============
{
  let s = pres.addSlide();
  darkBg(s);
  s.addText('总结', { x: 0.8, y: 0.6, w: 8.4, h: 0.8, fontSize: 36, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0 });
  s.addShape(pres.shapes.RECTANGLE, { x: 4.5, y: 1.35, w: 1.0, h: 0.05, fill: { color: C.teal } });

  const cols = [
    { title: '📊 规模', items: ['24个功能模块', '40+ API端点', '30+ 数据表', '576 GPU (模拟)', '5种GPU型号', '10+对标厂商'], color: C.cyan },
    { title: '✅ 对标覆盖', items: ['Token计量 ≈ SiliconFlow', '缩到零 ≈ RunPod', 'Batch ≈ Together AI', 'KV Cache ≈ Fireworks', '模型市场 ≈ HuggingFace', 'A/B测试 ≈ Replicate'], color: C.emerald },
    { title: '🎯 差异化', items: ['全栈: 芯片→Token', '多租户VDC隔离', 'Agent Skill市场', '多区域调度', 'Fine-tuning即服务', '可观测性内建'], color: C.purple },
  ];

  cols.forEach((c, i) => {
    const x = 0.5 + i * 3.15;
    addCard(s, x, 1.7, 2.9, 3.3, '1E293B');
    s.addText(c.title, { x: x + 0.15, y: 1.85, w: 2.6, h: 0.4, fontSize: 14, fontFace: 'Arial', color: c.color, bold: true, margin: 0, align: 'center' });
    c.items.forEach((item, j) => {
      s.addText(item, { x: x + 0.15, y: 2.35 + j * 0.4, w: 2.6, h: 0.35, fontSize: 10, fontFace: 'Arial', color: C.ice, bullet: true, breakLine: j < c.items.length - 1 });
    });
  });

  s.addText('GPU算力运营系统 — 从基础设施到Token经济的完整闭环', { x: 0.8, y: 5.1, w: 8.4, h: 0.4, fontSize: 12, fontFace: 'Arial', color: C.cyan, bold: true, align: 'center', margin: 0 });
}

// Save
pres.writeFile({ fileName: '/root/quant/GPU算力运营系统架构介绍.pptx' })
  .then(fileName => console.log('DONE: ' + fileName))
  .catch(err => { console.error('ERROR:', err); process.exit(1); });
