import Link from 'next/link';
import { ArrowRight, BarChart3, Bot, TrendingUp, Shield } from 'lucide-react';

export default function Home() {
  return (
    <main style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)',
      color: '#E2E8F0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
    }}>
      <div style={{ maxWidth: 720, width: '100%', textAlign: 'center' }}>
        <div style={{ marginBottom: 32 }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 80, height: 80, borderRadius: 20,
            background: 'linear-gradient(135deg, #3B82F6, #8B5CF6)',
            marginBottom: 24,
          }}>
            <BarChart3 size={40} color="white" />
          </div>
          <h1 style={{ fontSize: 40, fontWeight: 700, margin: '0 0 12px' }}>
            AI4U 量化交易学习系统
          </h1>
          <p style={{ fontSize: 16, color: '#94A3B8', margin: 0 }}>
            多因子模型 · Barra 风险 · 自动驾驶 · 模拟盘
          </p>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: 12,
          marginBottom: 32,
        }}>
          {[
            { icon: TrendingUp, label: '11 类因子' },
            { icon: Shield, label: 'Barra 风控' },
            { icon: Bot, label: '自动驾驶' },
            { icon: BarChart3, label: '模拟交易' },
          ].map(({ icon: Icon, label }) => (
            <div key={label} style={{
              padding: '20px 12px',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
            }}>
              <Icon size={24} style={{ marginBottom: 8, color: '#60A5FA' }} />
              <div style={{ fontSize: 14 }}>{label}</div>
            </div>
          ))}
        </div>

        <Link
          href="/quant"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '14px 28px',
            borderRadius: 12,
            background: 'linear-gradient(135deg, #3B82F6, #2563EB)',
            color: 'white',
            textDecoration: 'none',
            fontSize: 16,
            fontWeight: 600,
            boxShadow: '0 4px 20px rgba(59, 130, 246, 0.3)',
          }}
        >
          进入量化系统 <ArrowRight size={18} />
        </Link>

        <div style={{ marginTop: 32, fontSize: 12, color: '#64748B' }}>
          v3.0 · 量化版
        </div>

        <div style={{
          marginTop: 48,
          paddingTop: 24,
          borderTop: '1px solid rgba(255,255,255,0.08)',
          fontSize: 12,
          color: '#64748B',
          lineHeight: 1.8,
        }}>
          <a
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#64748B', textDecoration: 'none' }}
          >
            蜀ICP备2026018687号
          </a>
          <div style={{ marginTop: 8, color: '#475569' }}>
            © 2026 AI4U 量化交易学习系统 · 本站仅供学习研究，不构成投资建议
          </div>
        </div>
      </div>
    </main>
  );
}