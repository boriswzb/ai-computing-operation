const pptxgen = require("pptxgenjs");

let pres = new pptxgen();
pres.layout = 'LAYOUT_16x9';
pres.title = 'GPU算力运营系统架构介绍';
pres.author = 'AI4U Classroom';

// Color palette - Tech/Deep Blue theme
const C = {
  navy: '0D1B2A',
  deepBlue: '1B2838',
  teal: '0891B2',
  cyan: '22D3EE',
  ice: 'E0F2FE',
  white: 'FFFFFF',
  slate: '94A3B8',
  amber: 'F59E0B',
  emerald: '10B981',
  red: 'EF4444',
  purple: '8B5CF6',
  bg: '0F172A',
  card: '1E293B',
  cardBorder: '334155',
};

// Helper: add background to slide
function darkBg(slide) {
  slide.background = { color: C.bg };
}

// Helper: add title bar
function addTitleBar(slide, title, subtitle) {
  // Title
  slide.addText(title, {
    x: 0.6, y: 0.25, w: 8.8, h: 0.7,
    fontSize: 28, fontFace: 'Arial Black',
    color: C.white, bold: true, margin: 0,
  });
  if (subtitle) {
    slide.addText(subtitle, {
      x: 0.6, y: 0.9, w: 8.8, h: 0.4,
      fontSize: 13, fontFace: 'Arial',
      color: C.cyan, margin: 0,
    });
  }
  // Accent line
  slide.addShape(pres.shapes.RECTANGLE, {
    x: 0.6, y: 1.25, w: 1.2, h: 0.04,
    fill: { color: C.teal },
  });
}

// Helper: add section header
function addSectionHeader(slide, text, y = 1.5) {
  slide.addText(text, {
    x: 0.6, y, w: 8.8, h: 0.5,
    fontSize: 18, fontFace: 'Arial',
    color: C.cyan, bold: true, margin: 0,
  });
}

// Helper: card with shadow
function addCard(slide, x, y, w, h, fillColor = C.card) {
  slide.addShape(pres.shapes.RECTANGLE, {
    x, y, w, h,
    fill: { color: fillColor },
    line: { color: C.cardBorder, width: 0.5 },
    shadow: makeShadow(),
  });
}

function makeShadow() {
  return { type: "outer", color: "000000", blur: 6, offset: 2, angle: 135, opacity: 0.15 };
}

// Helper: KPI block
function addKpiBlock(slide, x, y, value, label, color = C.cyan) {
  addCard(slide, x, y, 2.0, 1.0);
  slide.addText(value, {
    x, y: y + 0.1, w: 2.0, h: 0.5,
    fontSize: 24, fontFace: 'Arial Black',
    color: color, bold: true, align: 'center', margin: 0,
  });
  slide.addText(label, {
    x, y: y + 0.55, w: 2.0, h: 0.35,
    fontSize: 10, fontFace: 'Arial',
    color: C.slate, align: 'center', margin: 0,
  });
}

// ============ SLIDE 1: Title ============
{
  let s = pres.addSlide();
  darkBg(s);
  
  // Large decorative shape
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 5.625,
    fill: { color: C.navy },
  });
  // Accent stripe
  s.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 2.4, w: 10, h: 0.06,
    fill: { color: C.teal },
  });
  
  s.addText('GPU 算力运营系统', {
    x: 0.8, y: 1.2, w: 8.4, h: 1.0,
    fontSize: 42, fontFace: 'Arial Black',
    color: C.white, bold: true, align: 'center', margin: 0,
  });
  s.addText('架构介绍 · 业界对标 · 改进路线', {
    x: 0.8, y: 2.7, w: 8.4, h: 0.6,
    fontSize: 20, fontFace: 'Arial',
    color: C.cyan, align: 'center', margin: 0,
  });
  
  // Bottom tagline
  s.addText('576 GPU | 四层架构 | Token工厂 | 多租户 | MaaS | Agent编排', {
    x: 0.8, y: 4.2, w: 8.4, h: 0.5,
    fontSize: 14, fontFace: 'Arial',
    color: C.slate, align: 'center', margin: 0,
  });
  s.addText('AI4U Classroom · ai4uclassroom.com', {
    x: 0.8, y: 4.8, w: 8.4, h: 0.4,
    fontSize: 11, fontFace: 'Arial',
    color: '64748B', align: 'center', margin: 0,
  });
}

// ============ SLIDE 2: System Overview ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '系统概览', '定位 · 规模 · 核心能力');
  addSectionHeader(s, '平台定位', 1.45);

  // Central positioning card
  addCard(s, 0.6, 1.95, 4.2, 2.8);
  s.addText('从芯片到Token的全栈算力运营平台', {
    x: 0.8, y: 2.1, w: 3.9, h: 0.4,
    fontSize: 14, fontFace: 'Arial',
    color: C.cyan, bold: true, margin: 0,
  });
  s.addText([
    { text: '• 自主GPU集群管理 (576卡)\n', options: { bullet: true, breakLine: true, color: C.ice } },
    { text: '• OpenAI兼容推理API网关\n', options: { bullet: true, breakLine: true, color: C.ice } },
    { text: '• 多租户VDC资源隔离\n', options: { bullet: true, breakLine: true, color: C.ice } },
    { text: '• Agent Skill市场与编排\n', options: { bullet: true, breakLine: true, color: C.ice } },
    { text: '• 模型全生命周期管理\n', options: { bullet: true, breakLine: true, color: C.ice } },
    { text: '• 计量·计费·SLA合规', options: { bullet: true, color: C.ice } },
  ], {
    x: 0.8, y: 2.55, w: 3.9, h: 2.1,
    fontSize: 12, fontFace: 'Arial',
    color: C.white,
  });

  // KPI Row
  addKpiBlock(s, 5.1, 1.95, '576', 'GPU卡', C.cyan);
  addKpiBlock(s, 7.25, 1.95, '5+', 'GPU型号', C.emerald);
  addKpiBlock(s, 5.1, 3.1, '4层', '架构分层', C.purple);
  addKpiBlock(s, 7.25, 3.1, '18+', '功能模块', C.amber);

  // Footer
  s.addText('Next.js + TailwindCSS + SQLite(sql.js) · 域名: ai4uclassroom.com', {
    x: 0.6, y: 5.1, w: 8.8, h: 0.35,
    fontSize: 10, fontFace: 'Arial',
    color: '64748B', margin: 0,
  });
}

// ============ SLIDE 3: Architecture Layers ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '四层架构', '从底层硬件到上层业务');
  
  // 4 layers visualized as stacked blocks
  const layers = [
    { y: 1.5, label: '外部层 External', color: '7C3AED', desc: '租户中心 · 开发者门户 · Agent平台 · 会员中心 · 高级功能', items: 5 },
    { y: 2.45, label: '运营层 Operations', color: '0891B2', desc: '运营总览 · 度量运营 · 成本优化 · SLA合规 · 服务状态', items: 5 },
    { y: 3.4, label: '平台层 Platform', color: '0D9488', desc: '裸算力 · Token网关 · 模型服务 · 服务目录', items: 4 },
    { y: 4.35, label: '资源层 Infrastructure', color: '1E40AF', desc: '资源管理 · GPU热力图 · GPU健康 · 容量规划', items: 4 },
  ];

  // GPU Foundation block
  addCard(s, 0.6, 5.0, 8.8, 0.5, '1E3A5F');
  s.addText('🖥️ GPU 算力基座: 576卡 · A100/H100/L40S/昇腾910B/昇腾910C · Region → AZ → VDC', {
    x: 0.8, y: 5.05, w: 8.4, h: 0.4,
    fontSize: 11, fontFace: 'Arial',
    color: C.cyan, bold: true, align: 'center', margin: 0,
  });

  layers.forEach((l, i) => {
    const w = 7.2 - (3 - l.y) * 0.0;  // constant width
    s.addShape(pres.shapes.RECTANGLE, {
      x: 1.4, y: l.y, w: 7.2, h: 0.8,
      fill: { color: l.color },
      line: { color: 'FFFFFF', width: 0.3, transparency: 70 },
      rectRadius: 0.05,
      shadow: makeShadow(),
    });
    s.addText(l.label, {
      x: 1.6, y: l.y + 0.05, w: 3, h: 0.4,
      fontSize: 13, fontFace: 'Arial Black',
      color: C.white, bold: true, margin: 0,
    });
    s.addText(l.desc, {
      x: 1.6, y: l.y + 0.42, w: 6.8, h: 0.35,
      fontSize: 10, fontFace: 'Arial',
      color: 'E2E8F0', margin: 0,
    });
  });
}

// ============ SLIDE 4: Resource Layer ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '资源层 Infrastructure', '硬件资源的全生命周期管理');
  
  // Visual Dashboard card
  addCard(s, 0.6, 1.55, 2.9, 3.5, '1E3A5F');
  s.addText('📊 可视化看板', { x: 0.8, y: 1.7, w: 2.5, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText('图形化资源监控面板 · 实时GPU状态 · 节点分布 · 型号统计', { x: 0.8, y: 2.1, w: 2.5, h: 1.0, fontSize: 10, fontFace: 'Arial', color: C.ice });

  // Resource Space card
  addCard(s, 3.7, 1.55, 2.9, 1.6, '172543');
  s.addText('🌍 资源空间', { x: 3.9, y: 1.7, w: 2.5, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
  s.addText('Region → AZ → VDC多级逻辑隔离', { x: 3.9, y: 2.1, w: 2.5, h: 0.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  // Cluster Topology card
  addCard(s, 3.7, 3.3, 2.9, 1.75, '1E3A5F');
  s.addText('🏗️ 集群拓扑', { x: 3.9, y: 3.45, w: 2.5, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.purple, bold: true, margin: 0 });
  s.addText('集群级资源分布 · 热图 · NVLink拓扑', { x: 3.9, y: 3.85, w: 2.5, h: 0.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  // Device Management card
  addCard(s, 6.8, 1.55, 2.9, 1.6, '172543');
  s.addText('⚙️ 设备管理', { x: 7.0, y: 1.7, w: 2.5, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.amber, bold: true, margin: 0 });
  s.addText('GPU/节点CRUD · 状态管理 · 固件升级', { x: 7.0, y: 2.1, w: 2.5, h: 0.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  // Infrastructure card
  addCard(s, 6.8, 3.3, 2.9, 1.75, '1E3A5F');
  s.addText('🖥️ 算力视图', { x: 7.0, y: 3.45, w: 2.5, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.red, bold: true, margin: 0 });
  s.addText('GPU列表 · 节点详情 · 显存/温度/功耗', { x: 7.0, y: 3.85, w: 2.5, h: 0.8, fontSize: 10, fontFace: 'Arial', color: C.ice });

  // GPU Health + Heatmap small cards
  addCard(s, 0.6, 5.15, 4.3, 0.35, '1E293B');
  s.addText('❤️ GPU健康 · 🗺️ GPU热力图 · 📦 容量规划', { x: 0.8, y: 5.18, w: 4.0, h: 0.3, fontSize: 11, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });

  // Footer
  s.addText('数据源: SQLite (sql.js) · 实时刷新 · 告警联动 · API: /api/gpu/resources · /api/gpu/health · /api/gpu/heatmap', {
    x: 0.6, y: 5.2, w: 8.8, h: 0.35,
    fontSize: 9, fontFace: 'Arial', color: '64748B', margin: 0,
  });
}

// ============ SLIDE 5: Platform Layer ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '平台层 Platform', '算力服务化 · 模型部署 · Token聚合');

  // 4 platform modules
  const modules = [
    { x: 0.6, title: '🖥️ 裸算力', sub: 'Bare Metal', color: '0D9488', features: ['资源池实时状态', '预约/审批/分配', '按需·预留·抢占式', '¥8-25/h 分级定价'] },
    { x: 3.45, title: '🔌 Token网关', sub: 'Token Gateway', color: '7C3AED', features: ['多供应商聚合', '加价Markup策略', '成本分析报表', '请求日志追踪'] },
    { x: 6.3, title: '🧠 模型服务', sub: 'Model Services', color: '1E40AF', features: ['模型资产导入', '推理端点部署', '自动扩缩容', '延迟/TPS监控'] },
  ];

  modules.forEach((m, i) => {
    addCard(s, m.x, 1.55, 2.65, 2.5, '1E293B');
    s.addText(m.title, { x: m.x + 0.15, y: 1.7, w: 2.35, h: 0.4, fontSize: 13, fontFace: 'Arial Black', color: C.cyan, bold: true, margin: 0 });
    s.addText(m.sub, { x: m.x + 0.15, y: 2.05, w: 2.35, h: 0.3, fontSize: 10, fontFace: 'Arial', color: '64748B', margin: 0 });
    
    // Features
    s.addText(m.features.map((f, j) => ({
      text: (j === m.features.length - 1 ? f : f + '\n'),
      options: { bullet: true, breakLine: j < m.features.length - 1, color: C.ice, fontSize: 10 },
    })), {
      x: m.x + 0.15, y: 2.4, w: 2.35, h: 1.5,
      fontSize: 10, fontFace: 'Arial',
      color: C.ice,
    });
  });

  // Service Catalog - full width
  addCard(s, 0.6, 4.2, 8.8, 1.1, '172543');
  s.addText('📋 服务目录 Service Catalog', { x: 0.8, y: 4.3, w: 4, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
  s.addText([
    { text: 'GPU算力 · 专属实例 · 模型API · 训练积分 · 推理托管\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 11 } },
    { text: '按小时/按月/按Token多维度计费 · 一键订购 · 自动开通', options: { bullet: false, color: '64748B', fontSize: 11 } },
  ], {
    x: 0.8, y: 4.7, w: 8.4, h: 0.6,
    fontSize: 11, fontFace: 'Arial',
    color: C.ice,
  });
}

// ============ SLIDE 6: Operations Layer ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '运营层 Operations', '全局监控 · 计费 · SLA · 告警');

  // Big KPI strip at top
  addKpiBlock(s, 0.6, 1.55, '8', 'KPI指标', C.cyan);
  addKpiBlock(s, 2.75, 1.55, '30s', '刷新频率', C.emerald);
  addKpiBlock(s, 4.9, 1.55, '3级', '告警分级', C.amber);

  // Admin Dashboard (large)
  addCard(s, 0.6, 2.7, 4.5, 2.4, '1E3A5F');
  s.addText('📈 运营总览 Admin Dashboard', { x: 0.8, y: 2.85, w: 4.2, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText([
    { text: 'GPU总数/在线/利用率 · 活跃租户/用户\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '活跃模型/推理端点 · 今日Token量\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '作业统计(排队/运行/完成/失败)\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '平台告警 · SLA违规 · 本月收入', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], {
    x: 0.8, y: 3.3, w: 4.2, h: 1.7,
    fontSize: 10, fontFace: 'Arial',
    color: C.ice,
  });

  // Metrics right column
  addCard(s, 5.3, 2.7, 2.1, 1.1, '0D9488');
  s.addText('💰 计费中心', { x: 5.45, y: 2.8, w: 1.8, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, margin: 0 });
  s.addText('组织用量 · 预算 · 规则', { x: 5.45, y: 3.15, w: 1.8, h: 0.4, fontSize: 9, fontFace: 'Arial', color: 'CCFBF1', margin: 0 });

  addCard(s, 7.55, 2.7, 2.1, 1.1, '7C3AED');
  s.addText('🚨 告警中心', { x: 7.7, y: 2.8, w: 1.8, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, margin: 0 });
  s.addText('未解决 · 分级 · 确认', { x: 7.7, y: 3.15, w: 1.8, h: 0.4, fontSize: 9, fontFace: 'Arial', color: 'DDD6FE', margin: 0 });

  addCard(s, 5.3, 3.95, 2.1, 1.15, '1E40AF');
  s.addText('📋 SLA管理', { x: 5.45, y: 4.05, w: 1.8, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, margin: 0 });
  s.addText('策略配置 · 违规记录', { x: 5.45, y: 4.4, w: 1.8, h: 0.4, fontSize: 9, fontFace: 'Arial', color: 'BFDBFE', margin: 0 });

  addCard(s, 7.55, 3.95, 2.1, 1.15, 'B45309');
  s.addText('🟢 服务状态', { x: 7.7, y: 4.05, w: 1.8, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, margin: 0 });
  s.addText('端点健康 · 可用性', { x: 7.7, y: 4.4, w: 1.8, h: 0.4, fontSize: 9, fontFace: 'Arial', color: 'FED7AA', margin: 0 });

  // Footer
  s.addText('数据驱动: /api/gpu/admin/overview · /api/gpu/billing · /api/gpu/alerts · /api/gpu/sla', {
    x: 0.6, y: 5.2, w: 8.8, h: 0.35,
    fontSize: 9, fontFace: 'Arial', color: '64748B', margin: 0,
  });
}

// ============ SLIDE 7: External Layer ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '外部层 External', '租户 · 开发者 · Agent · 会员 · 高级功能');

  // Row 1: Tenant + Developer
  addCard(s, 0.6, 1.55, 4.3, 2.5, '1E293B');
  s.addText('👥 租户中心', { x: 0.8, y: 1.7, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText([
    { text: '组织/用户管理\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'VDC多级配额 (dedicated/shared/burst)\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '配额申请 · 调整 · 审批\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '费用中心 · 钱包 · 账单', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], {
    x: 0.8, y: 2.15, w: 3.9, h: 1.8,
    fontSize: 10, fontFace: 'Arial',
    color: C.ice,
  });

  addCard(s, 5.1, 1.55, 4.3, 2.5, '172543');
  s.addText('🚀 开发者门户', { x: 5.3, y: 1.7, w: 3.9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
  s.addText([
    { text: '用量概览 · 请求统计 · 延迟\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'API Key管理 · 限流 · 权限\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: '模型广场 · 快速开始指南\n', options: { bullet: true, breakLine: true, color: C.ice, fontSize: 10 } },
    { text: 'API文档 · 错误码 · SDK示例', options: { bullet: true, color: C.ice, fontSize: 10 } },
  ], {
    x: 5.3, y: 2.15, w: 3.9, h: 1.8,
    fontSize: 10, fontFace: 'Arial',
    color: C.ice,
  });

  // Row 2: Agent + Member + Advanced
  addCard(s, 0.6, 4.2, 2.75, 1.1, '581C87');
  s.addText('🤖 Agent平台', { x: 0.8, y: 4.3, w: 2.4, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, margin: 0 });
  s.addText('Skill广场 · 发布 · 执行', { x: 0.8, y: 4.65, w: 2.4, h: 0.35, fontSize: 9, fontFace: 'Arial', color: 'DDD6FE', margin: 0 });

  addCard(s, 3.5, 4.2, 2.75, 1.1, 'B45309');
  s.addText('💎 会员中心', { x: 3.7, y: 4.3, w: 2.4, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, margin: 0 });
  s.addText('套餐 · 钱包 · 订阅 · 注册', { x: 3.7, y: 4.65, w: 2.4, h: 0.35, fontSize: 9, fontFace: 'Arial', color: 'FED7AA', margin: 0 });

  addCard(s, 6.45, 4.2, 2.95, 1.1, '166534');
  s.addText('⚡ 高级功能', { x: 6.6, y: 4.3, w: 2.65, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.white, bold: true, margin: 0 });
  s.addText('Spot · 自动扩缩 · 存储 · 定时 · 成本', { x: 6.6, y: 4.65, w: 2.65, h: 0.35, fontSize: 9, fontFace: 'Arial', color: 'BBF7D0', margin: 0 });
}

// ============ SLIDE 8: Technical Architecture ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '技术架构', 'Next.js · REST API · SQLite · 数据流');

  // Frontend stack
  addCard(s, 0.6, 1.55, 2.8, 2.0, '1E3A5F');
  s.addText('前端 Frontend', { x: 0.8, y: 1.7, w: 2.4, h: 0.35, fontSize: 13, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  s.addText('Next.js 14 (App Router)\nReact + TypeScript\nTailwindCSS 暗色主题\nClient Components', {
    x: 0.8, y: 2.1, w: 2.4, h: 1.3,
    fontSize: 10, fontFace: 'Arial',
    color: C.ice,
  });

  // API Layer
  addCard(s, 3.6, 1.55, 2.8, 2.0, '172543');
  s.addText('API 层', { x: 3.8, y: 1.7, w: 2.4, h: 0.35, fontSize: 13, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
  s.addText('Next.js Route Handlers\n/api/gpu/* — 内部管理\n/api/v1/* — 外部API\nOpenAI兼容 /chat/completions\nRESTful + JSON', {
    x: 3.8, y: 2.1, w: 2.4, h: 1.3,
    fontSize: 10, fontFace: 'Arial',
    color: C.ice,
  });

  // Database
  addCard(s, 6.6, 1.55, 2.8, 2.0, '581C87');
  s.addText('数据层', { x: 6.8, y: 1.7, w: 2.4, h: 0.35, fontSize: 13, fontFace: 'Arial', color: C.purple, bold: true, margin: 0 });
  s.addText('SQLite (sql.js)\ndata/gpu.db\n30+ 张表\n用户隔离: userId参数', {
    x: 6.8, y: 2.1, w: 2.4, h: 1.3,
    fontSize: 10, fontFace: 'Arial',
    color: C.ice,
  });

  // Arrow flow indicators
  s.addText('→', { x: 3.4, y: 2.4, w: 0.3, h: 0.4, fontSize: 20, color: C.teal, align: 'center', margin: 0 });
  s.addText('→', { x: 6.4, y: 2.4, w: 0.3, h: 0.4, fontSize: 20, color: C.teal, align: 'center', margin: 0 });

  // Infrastructure detail
  addCard(s, 0.6, 3.75, 8.8, 1.5, '0F172A');
  s.addText('GPU 物理基础设施', { x: 0.8, y: 3.85, w: 8.4, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
  
  // GPU model breakdown
  const gpuModels = [
    { name: 'H100', count: '80卡', color: 'DC2626' },
    { name: 'A100', count: '64卡', color: '2563EB' },
    { name: 'L40S', count: '128卡', color: '059669' },
    { name: '昇腾910C', count: '384卡', color: '7C3AED' },
    { name: '昇腾910B', count: '128卡', color: 'D97706' },
  ];
  gpuModels.forEach((g, i) => {
    const gx = 0.8 + i * 1.75;
    s.addText(g.name, { x: gx, y: 4.25, w: 1.55, h: 0.35, fontSize: 11, fontFace: 'Arial Black', color: g.color, align: 'center', margin: 0 });
    s.addText(g.count, { x: gx, y: 4.55, w: 1.55, h: 0.35, fontSize: 14, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0 });
  });

  // Footer note
  s.addText('域名: ai4uclassroom.com → 139.199.160.212 · 用户隔离: getServerUserId() 显式userId · 无cookie依赖', {
    x: 0.6, y: 5.2, w: 8.8, h: 0.35,
    fontSize: 9, fontFace: 'Arial', color: '64748B', margin: 0,
  });
}

// ============ SLIDE 9: Industry Benchmarking ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '业界对标', 'Token Factory 竞品分析');

  // Table header
  const tableData = [
    [
      { text: '维度', options: { fill: { color: C.teal }, color: C.white, bold: true, fontSize: 11 } },
      { text: '我们的系统', options: { fill: { color: C.teal }, color: C.white, bold: true, fontSize: 11 } },
      { text: '硅基流动 SiliconFlow', options: { fill: { color: C.deepBlue }, color: C.white, bold: true, fontSize: 11 } },
      { text: 'CoreWeave', options: { fill: { color: C.deepBlue }, color: C.white, bold: true, fontSize: 11 } },
      { text: 'RunPod', options: { fill: { color: C.deepBlue }, color: C.white, bold: true, fontSize: 11 } },
    ],
    [
      { text: '算力规模', options: { color: C.ice, bold: true } },
      { text: '576 GPU\n5种型号', options: { color: C.cyan, bold: true } },
      { text: '万卡集群\nA100/H100', options: { color: C.slate } },
      { text: '10万+ GPU\n云原生K8s', options: { color: C.slate } },
      { text: '20万+ GPU\n社区+企业', options: { color: C.slate } },
    ],
    [
      { text: 'API网关', options: { color: C.ice, bold: true } },
      { text: 'OpenAI兼容\n多供应商聚合', options: { color: C.cyan, bold: true } },
      { text: 'OpenAI兼容\n100+模型', options: { color: C.slate } },
      { text: 'K8s原生\nSlurm集群', options: { color: C.slate } },
      { text: 'Serverless\n按秒计费', options: { color: C.slate } },
    ],
    [
      { text: '计费模式', options: { color: C.ice, bold: true } },
      { text: 'Token+GPU小时\n多套餐+充值', options: { color: C.cyan, bold: true } },
      { text: 'Token计费\n按量付费', options: { color: C.slate } },
      { text: '预留实例\n包年包月', options: { color: C.slate } },
      { text: '秒级计费\nSpot/On-demand', options: { color: C.slate } },
    ],
    [
      { text: '特色能力', options: { color: C.ice, bold: true } },
      { text: 'Agent Skill\n多租户VDC', options: { color: C.cyan, bold: true } },
      { text: '模型微调\n高速推理', options: { color: C.slate } },
      { text: '虚拟化\n容器化', options: { color: C.slate } },
      { text: '社区云\n低成本', options: { color: C.slate } },
    ],
  ];

  s.addTable(tableData, {
    x: 0.4, y: 1.5, w: 9.2,
    colW: [1.3, 1.8, 2.0, 2.0, 2.0],
    border: { pt: 0.5, color: '334155' },
    fontSize: 9,
    fontFace: 'Arial',
    align: 'center',
    valign: 'middle',
  });

  // Gap highlight box
  addCard(s, 0.6, 4.55, 8.8, 0.9, '1C1917');
  s.addText('⚠️ 关键差距识别:', { x: 0.8, y: 4.65, w: 2, h: 0.35, fontSize: 11, fontFace: 'Arial', color: C.amber, bold: true, margin: 0 });
  s.addText('① 无Serverless按毫秒计费  ② 无Batch批量推理API  ③ 无Fine-tuning即服务  ④ 无模型评估/基准测试  ⑤ 无实时请求追踪/可观测性', {
    x: 2.8, y: 4.65, w: 6.4, h: 0.35,
    fontSize: 10, fontFace: 'Arial', color: 'FDE68A', margin: 0,
  });
}

// ============ SLIDE 10: Gap Analysis Detailed ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '差距分析', '我们 vs 业界 Token Factory · 6大维度');

  // 3x2 grid of gap cards
  const gaps = [
    { title: '① Serverless GPU推理', have: '有自动扩缩容', missing: '毫秒计费·缩到零·按请求量', priority: '高', color: 'DC2626' },
    { title: '② Batch批量推理', have: '有定时任务', missing: '异步批量API·队列优先级', priority: '中', color: 'D97706' },
    { title: '③ Fine-tuning即服务', have: '有训练积分', missing: 'API上传数据·微调·部署', priority: '高', color: 'DC2626' },
    { title: '④ 模型评估/Benchmark', have: '有模型广场', missing: '自动化评测·排行榜·对比', priority: '中', color: 'D97706' },
    { title: '⑤ 可观测性/Tracing', have: '有请求日志', missing: '分布式追踪·Token级延迟分解', priority: '高', color: 'DC2626' },
    { title: '⑥ 智能路由/负载均衡', have: '有供应商聚合', missing: '延迟感知路由·故障自动切换', priority: '中', color: 'D97706' },
  ];

  gaps.forEach((g, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 0.5 + col * 3.2;
    const y = 1.55 + row * 2.0;
    
    addCard(s, x, y, 2.95, 1.75, '1E293B');
    
    // Priority badge
    s.addShape(pres.shapes.RECTANGLE, {
      x: x + 2.35, y: y + 0.1, w: 0.5, h: 0.22,
      fill: { color: g.color }, rectRadius: 0.03,
    });
    s.addText(g.priority, { x: x + 2.35, y: y + 0.1, w: 0.5, h: 0.22, fontSize: 8, fontFace: 'Arial', color: C.white, bold: true, align: 'center', valign: 'middle', margin: 0 });

    s.addText(g.title, { x: x + 0.15, y: y + 0.1, w: 2.2, h: 0.35, fontSize: 12, fontFace: 'Arial', color: C.cyan, bold: true, margin: 0 });
    
    s.addText('已有:', { x: x + 0.15, y: y + 0.5, w: 0.5, h: 0.25, fontSize: 9, fontFace: 'Arial', color: C.emerald, bold: true, margin: 0 });
    s.addText(g.have, { x: x + 0.6, y: y + 0.5, w: 2.2, h: 0.25, fontSize: 9, fontFace: 'Arial', color: C.emerald, margin: 0 });
    
    s.addText('缺失:', { x: x + 0.15, y: y + 0.8, w: 0.5, h: 0.25, fontSize: 9, fontFace: 'Arial', color: C.red, bold: true, margin: 0 });
    s.addText(g.missing, { x: x + 0.6, y: y + 0.8, w: 2.2, h: 0.55, fontSize: 9, fontFace: 'Arial', color: 'FCA5A5', margin: 0 });
  });
}

// ============ SLIDE 11: Improvement Roadmap ============
{
  let s = pres.addSlide();
  darkBg(s);
  addTitleBar(s, '改进路线图', '从现状到Token Factory的演进路径');

  // Timeline phases
  const phases = [
    { x: 0.5, w: 2.1, phase: 'Phase 1', title: '基础增强', color: '059669', items: ['Token级计量', '实时请求追踪', '延迟分解看板', 'API用量配额'], time: '2周' },
    { x: 2.75, w: 2.1, phase: 'Phase 2', title: 'Serverless', color: 'DC2626', items: ['毫秒级计费', '自动缩到零', '按请求计费', '并发弹性伸缩'], time: '3周' },
    { x: 5.0, w: 2.1, phase: 'Phase 3', title: 'Batch推理', color: 'D97706', items: ['异步批量API', '队列管理', '优先级调度', '进度回调'], time: '2周' },
    { x: 7.25, w: 2.1, phase: 'Phase 4', title: 'Fine-tuning', color: '7C3AED', items: ['训练任务API', '数据上传', '模型微调', '评估基准'], time: '4周' },
  ];

  phases.forEach((p, i) => {
    // Phase header
    s.addShape(pres.shapes.RECTANGLE, {
      x: p.x, y: 1.5, w: p.w, h: 0.5,
      fill: { color: p.color }, rectRadius: 0.05,
    });
    s.addText(p.phase, { x: p.x, y: 1.52, w: p.w, h: 0.25, fontSize: 10, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0 });
    s.addText(p.title, { x: p.x, y: 1.72, w: p.w, h: 0.25, fontSize: 12, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0 });

    // Items card
    addCard(s, p.x, 2.1, p.w, 2.5, '1E293B');
    
    p.items.forEach((item, j) => {
      s.addText(item, {
        x: p.x + 0.12, y: 2.25 + j * 0.55, w: p.w - 0.24, h: 0.5,
        fontSize: 10, fontFace: 'Arial',
        color: C.ice,
        bullet: true,
        breakLine: j < p.items.length - 1,
      });
    });

    // Time estimate
    s.addText(`⏱ ${p.time}`, {
      x: p.x, y: 4.7, w: p.w, h: 0.35,
      fontSize: 12, fontFace: 'Arial Black',
      color: C.amber, bold: true, align: 'center', margin: 0,
    });

    // Arrow between phases
    if (i < 3) {
      s.addText('→', { x: p.x + p.w + 0.05, y: 1.55, w: 0.15, h: 0.4, fontSize: 24, color: C.teal, align: 'center', margin: 0 });
    }
  });

  // Bottom summary
  addCard(s, 0.5, 5.1, 8.8, 0.4, '0F172A');
  s.addText('总工期约 11 周 · 优先实现 Phase 1 + 2 补齐核心Token Factory能力 · Phase 3/4 构建差异化竞争优势', {
    x: 0.7, y: 5.15, w: 8.4, h: 0.3,
    fontSize: 11, fontFace: 'Arial', color: C.cyan, bold: true, align: 'center', margin: 0,
  });
}

// ============ SLIDE 12: Summary ============
{
  let s = pres.addSlide();
  darkBg(s);
  
  // Large title
  s.addText('总结', {
    x: 0.8, y: 0.8, w: 8.4, h: 0.8,
    fontSize: 36, fontFace: 'Arial Black',
    color: C.white, bold: true, align: 'center', margin: 0,
  });
  s.addShape(pres.shapes.RECTANGLE, {
    x: 4.5, y: 1.55, w: 1.0, h: 0.05,
    fill: { color: C.teal },
  });

  // 3 columns of summary
  const cols = [
    { title: '✅ 已有能力', items: ['576 GPU全栈管理', 'OpenAI兼容API', '多租户VDC隔离', 'Token多供应商聚合', '模型部署+自动扩缩', 'Agent Skill市场', '计费·钱包·SLA'], color: C.emerald },
    { title: '⚠️ 关键差距', items: ['Serverless毫秒计费', 'Batch批量推理', 'Fine-tuning即服务', '实时请求Tracing', '智能路由', '模型评估基准', '缩到零'], color: C.amber },
    { title: '🎯 改进方向', items: ['Token级精确计量', '按请求计费', '异步任务队列', '训练微调API', '可观测性体系', '自动化评测', '对标CoreWeave'], color: C.cyan },
  ];

  cols.forEach((c, i) => {
    const x = 0.5 + i * 3.15;
    addCard(s, x, 1.9, 2.9, 3.3, '1E293B');
    
    s.addText(c.title, {
      x: x + 0.15, y: 2.05, w: 2.6, h: 0.4,
      fontSize: 14, fontFace: 'Arial',
      color: c.color, bold: true, margin: 0, align: 'center',
    });
    
    c.items.forEach((item, j) => {
      s.addText(item, {
        x: x + 0.15, y: 2.55 + j * 0.35, w: 2.6, h: 0.32,
        fontSize: 10, fontFace: 'Arial',
        color: C.ice, bullet: true,
        breakLine: j < c.items.length - 1,
      });
    });
  });

  // Closing
  s.addText('GPU算力运营系统 — 从基础设施到Token经济的完整闭环', {
    x: 0.8, y: 5.1, w: 8.4, h: 0.4,
    fontSize: 12, fontFace: 'Arial',
    color: C.cyan, bold: true, align: 'center', margin: 0,
  });
}

// Save
pres.writeFile({ fileName: '/root/quant/GPU算力运营系统架构介绍.pptx' })
  .then(fileName => console.log('DONE: ' + fileName))
  .catch(err => { console.error('ERROR:', err); process.exit(1); });
