import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: undefined,
  serverExternalPackages: ["sql.js"],
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    proxyClientMaxBodySize: '200mb',
  },
  // Turbopack 配置（替代 webpack fallback）
  turbopack: {
    resolve: {
      fallback: {
        crypto: false,
        stream: false,
        util: false,
        https: false,
        http: false,
        fs: false,
        path: false,
      },
    },
  },
  // 允许开发环境从域名访问
  allowedDevOrigins: ['www.ai4uclassroom.com', 'ai4uclassroom.com', 'localhost', '127.0.0.1', '139.199.160.212'],
  // LLM Training Calculator API 代理
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/api/calculator/:path*',
          destination: 'http://localhost:8001/llm_training_calculator/calculator/:path*',
        },
      ],
    };
  },
  // AI Training Calculator + HMR 修复
  async headers() {
    return [
      {
        source: '/ai-training',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Forwarded-Proto', value: 'https' },
        ],
      },
    ];
  },
};

export default nextConfig;