import type { Metadata, Viewport } from 'next';
import './globals.css';
import { UserModeGuard } from '@/components/user-mode-guard';
import { Toaster } from 'sonner';

export const metadata: Metadata = {
  title: 'AI4U 量化交易学习系统',
  description: '多因子 / Barra 风险模型 / 自动驾驶 / 模拟盘',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#0F172A',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <UserModeGuard>
          {children}
        </UserModeGuard>
        <Toaster richColors position="top-center" />
      </body>
    </html>
  );
}