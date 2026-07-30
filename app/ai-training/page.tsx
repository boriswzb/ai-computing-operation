import AICalculator from './AICalculator';

export const metadata = {
  title: 'AI算力计算器',
  description: '基于 DeepSeek-V3 / 中国开源模型 / 华为昇腾的 AI 训练算力需求计算器',
};

export default function AITrainingPage() {
  return <AICalculator />;
}
