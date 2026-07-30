const pptxgen = require("pptxgenjs");

let pres = new pptxgen();
pres.layout = 'LAYOUT_16x9';
pres.title = 'GPU算力运营系统 — 产品发布';
pres.author = 'AI4U Classroom · 产品团队';

// 配色：深蓝科技风
const C = {
  primary: '0D47A1',    // 深蓝
  secondary: '00BCD4',  // 青色
  accent: 'FF6F00',     // 橙色强调
  bg: '#FAFAFA',        // 浅灰背景
  card: '#FFFFFF',      // 白色卡片
  text: '#212121',      // 深灰文字
  textLight: '#757575', // 浅灰文字
  white: '#FFFFFF',
  success: '#4CAF50',
  warning: '##FF9800',
  gradient1: '1565C0',
  gradient2: '0277BD',
};

// 浅色背景用
function lightBg(slide) { slide.background = { color: C.bg }; }
function darkBg(slide) { slide.background = { color: C.primary } };

function addLine(slide, x, y, w, color = C.secondary) {
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h: 0.04, fill: { color } });
}

// ============ Slide 1: 封面 ============
{
  let s = pres.addSlide();
  darkBg(s);
  
  // 装饰图形
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 5.625, fill: { color: C.primary } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 3.2, w: 10, h: 0.04, fill: { color: C.secondary } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 3.28, w: 10, h: 0.02, fill: { color: C.accent } });
  
  s.addText('GPU 算力运营系统', { x: 1, y: 1.0, w: 8, h: 1.0, fontSize: 44, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0 });
  s.addText('从芯片到Token的全栈AI基础设施', { x: 1, y: 2.2, w: 8, h: 0.6, fontSize: 22, fontFace: 'Arial', color: C.secondary, align: 'center', margin: 0 });
  
  // 底部信息
  s.addText('AI4U Classroom · www.ai4uclassroom.com', { x: 1, y: 3.8, w: 8, h: 0.4, fontSize: 14, fontFace: 'Arial', color: C.white, align: 'center', margin: 0 });
  s.addText('576 GPU · 24个功能模块 · 40+ API端点', { x: 1, y: 4.3, w: 8, h: 0.4, fontSize: 16, fontFace: 'Arial', color: 'B0BEC5', align: 'center', margin: 0 });
  s.addText('产品发布 v2.0 · 2026', { x: 1, y: 4.8, w: 8, h: 0.4, fontSize: 12, fontFace: 'Arial', color: '90A4AE', align: 'center', margin: 0 });
}

// ============ Slide 2: 我们解决什么问题 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('市场痛点', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  const pains = [
    { icon: '💰', title: '算力成本高', desc: 'GPU集群动辄千万投入，中小企业难以负担；资源利用率低，大量算力闲置浪费' },
    { icon: '🔧', title: '运维复杂度高', desc: '从硬件选型到模型部署，涉及网络、存储、调度、监控等数十个环节，技术门槛极高' },
    { icon: '🚀', title: '上线周期长', desc: '传统GPU集群从采购到投产需3-6个月，错过AI产品最佳窗口期' },
    { icon: '📊', title: '可观测性差', desc: 'Token消耗不透明、成本难以归因、性能瓶颈无法定位，运营决策缺乏数据支撑' },
  ];
  
  pains.forEach((p, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 0.8 + col * 4.5;
    const y = 1.4 + row * 2.0;
    
    s.addShape(pres.shapes.RECTANGLE, { x, y, w: 4.2, h: 1.8, fill: { color: C.card }, line: { color: 'E0E0E0', width: 0.5 }, rectRadius: 0.1 });
    s.addText(p.icon, { x, y: y + 0.15, w: 0.6, h: 0.5, fontSize: 28, align: 'center', margin: 0 });
    s.addText(p.title, { x: x + 0.7, y: y + 0.15, w: 3.3, h: 0.4, fontSize: 16, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
    s.addText(p.desc, { x: x + 0.7, y: y + 0.55, w: 3.3, h: 1.1, fontSize: 11, fontFace: 'Arial', color: C.textLight, margin: 0 });
  });
}

// ============ Slide 3: 我们的解决方案 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('我们的解决方案', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  // 中心价值主张
  s.addShape(pres.shapes.RECTANGLE, { x: 1.5, y: 1.3, w: 7, h: 1.2, fill: { color: C.primary }, rectRadius: 0.1 });
  s.addText('一句话定位', { x: 1.7, y: 1.4, w: 6.6, h: 0.3, fontSize: 12, fontFace: 'Arial', color: C.secondary, bold: true, margin: 0 });
  s.addText('从芯片到Token的全栈算力运营平台', { x: 1.7, y: 1.65, w: 6.6, h: 0.7, fontSize: 24, fontFace: 'Arial Black', color: C.white, bold: true, margin: 0 });
  
  // 三大价值
  const values = [
    { icon: '⚡', title: '开箱即用', desc: '5分钟开通API Key，立即调用100+大模型' },
    { icon: '💎', title: '成本最优', desc: '智能路由+Spot实例+KV Cache，推理成本降低60%' },
    { icon: '🔭', title: '全程可观测', desc: 'Token级计量+实时追踪+成本归因，每一分钱都清晰' },
  ];
  
  values.forEach((v, i) => {
    const x = 0.8 + i * 3.1;
    s.addShape(pres.shapes.RECTANGLE, { x, y: 2.8, w: 2.8, h: 2.2, fill: { color: C.card }, line: { color: C.secondary, width: 1 }, rectRadius: 0.1 });
    s.addText(v.icon, { x, y: 2.95, w: 2.8, h: 0.6, fontSize: 36, align: 'center', margin: 0 });
    s.addText(v.title, { x, y: 3.55, w: 2.8, h: 0.4, fontSize: 16, fontFace: 'Arial', color: C.primary, bold: true, align: 'center', margin: 0 });
    s.addText(v.desc, { x: x + 0.2, y: 3.95, w: 2.4, h: 0.9, fontSize: 11, fontFace: 'Arial', color: C.text, align: 'center', margin: 0 });
  });
}

// ============ Slide 4: 产品架构 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('产品架构', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  // 四层架构图
  const layers = [
    { y: 1.3, h: 0.7, label: '用户层', color: 'E3F2FD', sub: '企业/开发者/Agent', modules: '租户中心 · 开发者门户 · Agent平台 · 会员中心' },
    { y: 2.1, h: 0.7, label: '运营层', color: 'E0F7FA', sub: '监控·计费·SLA', modules: '可观测性 · 模型评估 · 度量运营 · 成本优化 · SLA' },
    { y: 2.9, h: 0.7, label: '平台层', color: 'FFF3E0', sub: '模型·训练·推理', modules: 'Token网关 · 模型服务 · 模型市场 · Fine-tuning · KV Cache' },
    { y: 3.7, h: 0.7, label: '资源层', color: 'E8F5E9', sub: 'GPU·网络·存储', modules: '资源管理 · 多区域调度 · GPU热力图 · 容量规划' },
  ];
  
  layers.forEach(l => {
    s.addShape(pres.shapes.RECTANGLE, { x: 0.8, y: l.y, w: 8.4, h: l.h, fill: { color: l.color }, line: { color: 'BDBDBD', width: 0.5 }, rectRadius: 0.05 });
    s.addText(l.label, { x: 1.0, y: l.y + 0.05, w: 1.2, h: 0.3, fontSize: 14, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
    s.addText(l.sub, { x: 1.0, y: l.y + 0.32, w: 1.2, h: 0.3, fontSize: 10, fontFace: 'Arial', color: C.textLight, margin: 0 });
    s.addText(l.modules, { x: 2.5, y: l.y + 0.1, w: 6.5, h: 0.5, fontSize: 11, fontFace: 'Arial', color: C.text, margin: 0, valign: 'middle' });
  });
  
  // 底部数据
  s.addShape(pres.shapes.RECTANGLE, { x: 0.8, y: 4.6, w: 8.4, h: 0.8, fill: { color: C.primary }, rectRadius: 0.05 });
  s.addText('576 GPU · 5种型号 · 24个模块 · 40+ API · 10+业界对标', { x: 1, y: 4.7, w: 8, h: 0.6, fontSize: 16, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0, valign: 'middle' });
}

// ============ Slide 5: 核心功能模块 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('核心功能模块', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  const modules = [
    { icon: '🔌', name: 'Token 网关', desc: '聚合100+模型API\n智能路由 · 故障切换 · 成本优化', tag: '核心' },
    { icon: '🧠', name: '模型服务', desc: '一键部署推理端点\n自动扩缩 · 延迟监控 · A/B测试', tag: '核心' },
    { icon: '🎯', name: 'Fine-tuning', desc: 'SFT/DPO微调即服务\nLoRA参数 · 成本估算 · 一键部署', tag: '差异化' },
    { icon: '📦', name: 'Batch推理', desc: '异步批量处理\n50%折扣 · 50K请求 · 24h完成', tag: '成本' },
    { icon: '⚡', name: 'KV Cache', desc: '前缀缓存加速\n命中率追踪 · 节省60%计算', tag: '性能' },
    { icon: '📐', name: '结构化输出', desc: 'JSON Schema验证\n在线工具 · 版本管理 · 验证记录', tag: '开发者' },
    { icon: '📉', name: '可观测性', desc: '实时仪表板\n时序追踪 · P99延迟 · 成本归因', tag: '运营' },
    { icon: '🏪', name: '模型市场', desc: '搜索/分类/评论\n一键部署 · 版本管理 · 社区生态', tag: '生态' },
  ];
  
  modules.forEach((m, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 0.8 + col * 2.3;
    const y = 1.3 + row * 2.1;
    
    s.addShape(pres.shapes.RECTANGLE, { x, y, w: 2.1, h: 1.9, fill: { color: C.card }, line: { color: 'E0E0E0', width: 0.5 }, rectRadius: 0.08 });
    
    // Tag
    const tagColor = m.tag === '核心' ? C.primary : m.tag === '差异化' ? C.accent : m.tag === '成本' ? C.success : m.tag === '性能' ? '9C27B0' : m.tag === '运营' ? '00897B' : m.tag === '生态' ? 'E65100' : '546E7A';
    s.addShape(pres.shapes.RECTANGLE, { x: x + 1.5, y: y + 0.1, w: 0.5, h: 0.2, fill: { color: tagColor }, rectRadius: 0.03 });
    s.addText(m.tag, { x: x + 1.5, y: y + 0.1, w: 0.5, h: 0.2, fontSize: 8, fontFace: 'Arial', color: C.white, bold: true, align: 'center', valign: 'middle', margin: 0 });
    
    s.addText(m.icon, { x, y: y + 0.15, w: 2.1, h: 0.5, fontSize: 28, align: 'center', margin: 0 });
    s.addText(m.name, { x, y: y + 0.6, w: 2.1, h: 0.35, fontSize: 13, fontFace: 'Arial', color: C.primary, bold: true, align: 'center', margin: 0 });
    s.addText(m.desc, { x: x + 0.1, y: y + 0.95, w: 1.9, h: 0.85, fontSize: 9, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
  });
}

// ============ Slide 6: 竞品对比 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('竞品格局', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  const tableData = [
    [
      { text: '厂商', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: '定位', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: '计费', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: '差异化', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
      { text: '局限', options: { fill: { color: C.primary }, color: C.white, bold: true, fontSize: 11 } },
    ],
    [{ text: '硅基流动', options: { bold: true, color: C.text } }, { text: '模型聚合API', options: { color: C.text } }, { text: '¥/M Tokens', options: { color: C.text } }, { text: '100+模型, 缓存折扣', options: { color: C.text } }, { text: '无训练, 无多租户', options: { color: C.textLight } }],
    [{ text: 'CoreWeave', options: { bold: true, color: C.text } }, { text: 'GPU云基础设施', options: { color: C.text } }, { text: '按分钟', options: { color: C.text } }, { text: '10万+ GPU, K8s', options: { color: C.text } }, { text: '无模型市场, 无Token计费', options: { color: C.textLight } }],
    [{ text: 'RunPod', options: { bold: true, color: C.text } }, { text: 'Serverless GPU', options: { color: C.text } }, { text: '按秒', options: { color: C.text } }, { text: '缩到零, Spot竞价', options: { color: C.text } }, { text: '无Fine-tuning, 无可观测性', options: { color: C.textLight } }],
    [{ text: 'Together AI', options: { bold: true, color: C.text } }, { text: '开源模型平台', options: { color: C.text } }, { text: 'Token+分钟', options: { color: C.text } }, { text: 'Fine-tuning, Batch 50%', options: { color: C.text } }, { text: '无可观测性, 无多区域', options: { color: C.textLight } }],
    [{ text: 'HuggingFace', options: { bold: true, color: C.text } }, { text: '模型Hub', options: { color: C.text } }, { text: '免费+API', options: { color: C.text } }, { text: '模型市场, 版本管理', options: { color: C.text } }, { text: '无GPU管理, 无调度', options: { color: C.textLight } }],
    [{ text: '我们', options: { bold: true, color: C.accent } }, { text: '全栈算力运营', options: { bold: true, color: C.accent } }, { text: 'Token+GPU+订阅', options: { bold: true, color: C.accent } }, { text: '芯片→Token全覆盖', options: { bold: true, color: C.accent } }, { text: '差异化优势 ✓', options: { bold: true, color: C.success } }],
  ];
  
  s.addTable(tableData, { x: 0.5, y: 1.3, w: 9.0, colW: [1.3, 1.8, 1.3, 2.3, 2.0], border: { pt: 0.5, color: 'E0E0E0' }, fontSize: 10, fontFace: 'Arial', valign: 'middle' });
}

// ============ Slide 7: 商业模式 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('商业模式', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  const models = [
    {
      icon: '💳', title: '按量计费', color: C.primary,
      items: ['Token计费: ¥0.35-24/M (按模型)', 'GPU小时: ¥5-25/h (按型号)', '按秒/按Token/按请求多维计费', '实时余额+用量看板']
    },
    {
      icon: '📋', title: '订阅套餐', color: C.secondary,
      items: ['免费版: ¥0/月 (体验金¥10)', '开发者: ¥99/月 (100万Token)', '专业版: ¥999/月 (2000万Token)', '企业版: 定制 (专属GPU+优先支持)']
    },
    {
      icon: '🏢', title: '企业定制', color: C.accent,
      items: ['私有部署: 全栈系统本地化', '专属集群: 独立GPU资源池', '定制开发: 按需功能开发', 'SLA保障: 99.9%可用性+专属支持']
    },
  ];
  
  models.forEach((m, i) => {
    const x = 0.8 + i * 3.1;
    s.addShape(pres.shapes.RECTANGLE, { x, y: 1.3, w: 2.9, h: 3.8, fill: { color: C.card }, line: { color: m.color, width: 1.5 }, rectRadius: 0.1 });
    
    // Header
    s.addShape(pres.shapes.RECTANGLE, { x, y: 1.3, w: 2.9, h: 0.8, fill: { color: m.color }, rectRadius: 0.1 });
    s.addText(m.icon + ' ' + m.title, { x, y: 1.4, w: 2.9, h: 0.6, fontSize: 18, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0, valign: 'middle' });
    
    // Items
    s.addText(m.items.map((item, j) => ({
      text: (j === m.items.length - 1 ? item : item + '\n'),
      options: { bullet: true, breakLine: j < m.items.length - 1, color: C.text, fontSize: 11 },
    })), { x: x + 0.15, y: 2.3, w: 2.6, h: 2.6, fontSize: 11, fontFace: 'Arial', color: C.text });
  });
}

// ============ Slide 8: 用户旅程 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('用户旅程', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  const steps = [
    { step: '01', title: '注册开通', desc: '5分钟注册\n获取API Key\n赠送¥10体验金', time: '5 min' },
    { step: '02', title: '选择模型', desc: '浏览模型市场\n100+模型可选\n一键部署测试', time: '10 min' },
    { step: '03', title: '集成开发', desc: 'OpenAI兼容API\nSDK+文档齐全\n5行代码接入', time: '30 min' },
    { step: '04', title: '上线运营', desc: '实时监控用量\n智能路由降本\nSLA合规保障', time: '持续' },
    { step: '05', title: '规模扩展', desc: 'Fine-tuning定制\n多区域部署\n企业专属支持', time: '按需' },
  ];
  
  steps.forEach((st, i) => {
    const x = 0.6 + i * 1.85;
    const y = 1.5;
    
    // 圆圈
    s.addShape(pres.shapes.OVAL, { x: x + 0.5, y: y, w: 0.6, h: 0.6, fill: { color: C.primary } });
    s.addText(st.step, { x: x + 0.5, y: y, w: 0.6, h: 0.6, fontSize: 16, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', valign: 'middle', margin: 0 });
    
    // 标题
    s.addText(st.title, { x, y: y + 0.7, w: 1.6, h: 0.35, fontSize: 13, fontFace: 'Arial', color: C.primary, bold: true, align: 'center', margin: 0 });
    
    // 描述
    s.addText(st.desc, { x: x + 0.1, y: y + 1.05, w: 1.4, h: 1.0, fontSize: 9, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
    
    // 时间
    s.addText(st.time, { x, y: y + 2.0, w: 1.6, h: 0.3, fontSize: 10, fontFace: 'Arial', color: C.accent, bold: true, align: 'center', margin: 0 });
    
    // 箭头
    if (i < 4) {
      s.addText('→', { x: x + 1.55, y: y + 0.1, w: 0.3, h: 0.4, fontSize: 20, color: C.secondary, align: 'center', margin: 0 });
    }
  });
  
  // 底部对比
  s.addShape(pres.shapes.RECTANGLE, { x: 1, y: 4.0, w: 8, h: 1.2, fill: { color: 'E8F5E9' }, rectRadius: 0.1 });
  s.addText('传统方式: 采购→部署→调试→上线 = 3-6个月', { x: 1.2, y: 4.1, w: 3.8, h: 0.4, fontSize: 12, fontFace: 'Arial', color: C.textLight, margin: 0 });
  s.addText('  vs', { x: 4.9, y: 4.1, w: 0.5, h: 0.4, fontSize: 14, fontFace: 'Arial Black', color: C.accent, bold: true, margin: 0 });
  s.addText('我们的方式: 注册→调用→上线 = 45分钟', { x: 5.5, y: 4.1, w: 3.3, h: 0.4, fontSize: 12, fontFace: 'Arial', color: C.success, bold: true, margin: 0 });
  s.addText('效率提升 99.7%  ·  成本降低 60%  ·  运维人力减少 80%', { x: 1.2, y: 4.55, w: 7.6, h: 0.5, fontSize: 14, fontFace: 'Arial', color: C.primary, bold: true, align: 'center', margin: 0 });
}

// ============ Slide 9: 技术优势 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('技术壁垒', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  const techs = [
    { icon: '🧠', title: '智能路由引擎', desc: '基于成功率×延迟×成本的实时评分算法，自动选择最优供应商，故障毫秒级切换', metric: 'P99延迟 < 500ms' },
    { icon: '⚡', title: 'KV Cache加速', desc: 'RadixAttention风格前缀缓存，重复prompt推理速度提升10倍，成本降低60%', metric: '缓存命中率 > 75%' },
    { icon: '📊', title: 'Token级可观测', desc: '每次请求分解为queue/prefill/decode三段延迟，全链路追踪，成本精确归因', metric: '100%请求可追溯' },
    { icon: '🌍', title: '多区域调度', desc: '跨区域资源统一调度，智能推荐最优区域，故障自动转移，合规数据驻留', metric: '99.9%可用性' },
  ];
  
  techs.forEach((t, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 0.8 + col * 4.5;
    const y = 1.3 + row * 2.1;
    
    s.addShape(pres.shapes.RECTANGLE, { x, y, w: 4.2, h: 1.9, fill: { color: C.card }, line: { color: 'E0E0E0', width: 0.5 }, rectRadius: 0.1 });
    
    // Icon
    s.addText(t.icon, { x, y: y + 0.15, w: 0.8, h: 0.6, fontSize: 32, align: 'center', margin: 0 });
    
    // Title
    s.addText(t.title, { x: x + 0.9, y: y + 0.15, w: 3.1, h: 0.35, fontSize: 15, fontFace: 'Arial', color: C.primary, bold: true, margin: 0 });
    
    // Desc
    s.addText(t.desc, { x: x + 0.9, y: y + 0.5, w: 3.1, h: 0.9, fontSize: 10, fontFace: 'Arial', color: C.text, margin: 0 });
    
    // Metric badge
    s.addShape(pres.shapes.RECTANGLE, { x: x + 0.9, y: y + 1.4, w: 3.1, h: 0.3, fill: { color: 'E3F2FD' }, rectRadius: 0.05 });
    s.addText('📈 ' + t.metric, { x: x + 0.9, y: y + 1.4, w: 3.1, h: 0.3, fontSize: 10, fontFace: 'Arial', color: C.primary, bold: true, align: 'center', margin: 0, valign: 'middle' });
  });
}

// ============ Slide 10: 路线图 ============
{
  let s = pres.addSlide();
  lightBg(s);
  
  s.addText('产品路线图', { x: 0.8, y: 0.4, w: 8.4, h: 0.6, fontSize: 32, fontFace: 'Arial Black', color: C.primary, bold: true, margin: 0 });
  addLine(s, 0.8, 1.0, 1.5, C.accent);
  
  const roadmap = [
    { phase: 'Phase 1', title: 'MVP上线', status: '已完成', color: C.success, items: ['Token网关', '模型服务', '基础计费', '开发者门户'] },
    { phase: 'Phase 2', title: '能力增强', status: '已完成', color: C.success, items: ['智能路由', 'Batch推理', 'KV Cache', '可观测性'] },
    { phase: 'Phase 3', title: '生态完善', status: '已完成', color: C.success, items: ['Fine-tuning', '模型市场', '多区域', 'A/B测试'] },
    { phase: 'Phase 4', title: '企业就绪', status: '进行中', color: C.accent, items: ['SOC2合规', '私有部署', 'SLA保障', '专属支持'] },
    { phase: 'Phase 5', title: 'AI原生', status: '规划中', color: C.textLight, items: ['Agent编排', '自动优化', '联邦学习', '边缘推理'] },
  ];
  
  roadmap.forEach((r, i) => {
    const x = 0.5 + i * 1.9;
    const y = 1.4;
    
    // Phase circle
    s.addShape(pres.shapes.OVAL, { x: x + 0.55, y: y, w: 0.5, h: 0.5, fill: { color: r.color } });
    s.addText(r.phase.replace('Phase ', 'P'), { x: x + 0.55, y: y, w: 0.5, h: 0.5, fontSize: 12, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', valign: 'middle', margin: 0 });
    
    // Title
    s.addText(r.title, { x, y: y + 0.55, w: 1.6, h: 0.3, fontSize: 12, fontFace: 'Arial', color: C.primary, bold: true, align: 'center', margin: 0 });
    
    // Status
    s.addText(r.status, { x, y: y + 0.82, w: 1.6, h: 0.25, fontSize: 9, fontFace: 'Arial', color: r.color, bold: true, align: 'center', margin: 0 });
    
    // Items
    s.addText(r.items.map((item, j) => ({
      text: (j === r.items.length - 1 ? item : item + '\n'),
      options: { bullet: true, breakLine: j < r.items.length - 1, color: C.textLight, fontSize: 8 },
    })), { x: x + 0.1, y: y + 1.1, w: 1.4, h: 1.2, fontSize: 8, fontFace: 'Arial', color: C.textLight });
    
    // Connector line
    if (i < 4) {
      s.addShape(pres.shapes.RECTANGLE, { x: x + 1.55, y: y + 0.23, w: 0.35, h: 0.04, fill: { color: i < 2 ? C.success : C.secondary } });
    }
  });
  
  // 底部时间线
  s.addText('2026 Q1', { x: 0.5, y: 2.8, w: 1.6, h: 0.25, fontSize: 8, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
  s.addText('2026 Q1', { x: 2.4, y: 2.8, w: 1.6, h: 0.25, fontSize: 8, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
  s.addText('2026 Q2', { x: 4.3, y: 2.8, w: 1.6, h: 0.25, fontSize: 8, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
  s.addText('2026 Q3', { x: 6.2, y: 2.8, w: 1.6, h: 0.25, fontSize: 8, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
  s.addText('2026 Q4', { x: 8.1, y: 2.8, w: 1.6, h: 0.25, fontSize: 8, fontFace: 'Arial', color: C.textLight, align: 'center', margin: 0 });
}

// ============ Slide 11: 总结 ============
{
  let s = pres.addSlide();
  darkBg(s);
  
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 10, h: 5.625, fill: { color: C.primary } });
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 2.5, w: 10, h: 0.04, fill: { color: C.secondary } });
  
  s.addText('总结', { x: 1, y: 0.8, w: 8, h: 0.6, fontSize: 36, fontFace: 'Arial Black', color: C.white, bold: true, align: 'center', margin: 0 });
  
  s.addText('从芯片到Token的全栈AI基础设施', { x: 1, y: 1.6, w: 8, h: 0.5, fontSize: 20, fontFace: 'Arial', color: C.secondary, align: 'center', margin: 0 });
  
  // 三大核心
  const cores = [
    { num: '576', label: 'GPU算力' },
    { num: '100+', label: '模型接入' },
    { num: '60%', label: '成本节省' },
  ];
  
  cores.forEach((c, i) => {
    const x = 1.5 + i * 2.5;
    s.addText(c.num, { x, y: 2.8, w: 2, h: 0.6, fontSize: 36, fontFace: 'Arial Black', color: C.accent, bold: true, align: 'center', margin: 0 });
    s.addText(c.label, { x, y: 3.4, w: 2, h: 0.3, fontSize: 14, fontFace: 'Arial', color: C.white, align: 'center', margin: 0 });
  });
  
  // CTA
  s.addShape(pres.shapes.RECTANGLE, { x: 3, y: 4.0, w: 4, h: 0.6, fill: { color: C.accent }, rectRadius: 0.1 });
  s.addText('立即体验: ai4uclassroom.com', { x: 3, y: 4.0, w: 4, h: 0.6, fontSize: 16, fontFace: 'Arial', color: C.white, bold: true, align: 'center', margin: 0, valign: 'middle' });
  
  s.addText('联系: contact@ai4uclassroom.com · 文档: docs.ai4uclassroom.com', { x: 1, y: 4.9, w: 8, h: 0.4, fontSize: 11, fontFace: 'Arial', color: '90A4AE', align: 'center', margin: 0 });
}

// Save
pres.writeFile({ fileName: '/root/quant/GPU算力运营系统_产品介绍.pptx' })
  .then(fileName => console.log('DONE: ' + fileName))
  .catch(err => { console.error('ERROR:', err); process.exit(1); });
