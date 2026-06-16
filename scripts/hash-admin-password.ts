#!/usr/bin/env tsx
/**
 * Admin 密码哈希生成器
 *
 * 用法：
 *   npx tsx scripts/hash-admin-password.ts "新明文密码"
 *
 * 输出：
 *   - 哈希值（hex）
 *   - 替换到 lib/server/admin-auth.ts 的 DEFAULT_ADMIN_PASSWORD_HASH
 *   - 或设环境变量 ADMIN_PASSWORD_HASH
 */

import { createHash } from 'crypto';

const password = process.argv[2];

if (!password) {
  console.error('用法: npx tsx scripts/hash-admin-password.ts "你的新密码"');
  console.error('示例: npx tsx scripts/hash-admin-password.ts "Xc9!k2#mP4$"');
  process.exit(1);
}

if (password.length < 6) {
  console.warn('⚠️  密码长度 < 6 位，建议使用更长更复杂的密码');
}

const hash = createHash('sha256').update(password, 'utf-8').digest('hex');

console.log('─'.repeat(60));
console.log('输入密码:', password);
console.log('SHA-256 :', hash);
console.log('─'.repeat(60));
console.log('');
console.log('【部署方式 A — 源码（推荐测试用）】');
console.log(`把 lib/server/admin-auth.ts 的 DEFAULT_ADMIN_PASSWORD_HASH 替换为：`);
console.log('');
console.log(`  const DEFAULT_ADMIN_PASSWORD_HASH = '${hash}';`);
console.log('');
console.log('【部署方式 B — 环境变量（推荐生产用）】');
console.log('在 .env 或服务器环境变量中：');
console.log('');
console.log(`  ADMIN_PASSWORD_HASH=${hash}`);
console.log(`  ADMIN_USERNAME=boris   # 改为你想要的用户名`);
console.log('');
console.log('⚠️  不要把明文密码 commit 到任何文件');
console.log('⚠️  .env 应加入 .gitignore');
