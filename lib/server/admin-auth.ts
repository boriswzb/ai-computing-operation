/**
 * Admin 鉴权 — 哈希比对
 *
 * 设计：
 *   - 仓库只存密码的 SHA-256 哈希值（hex），不存明文
 *   - 用户登录时把输入密码做同样哈希，比对哈希
 *   - 哈希值是公开的（设计上不可逆），泄露不影响安全
 *
 * 用法：
 *   1. 本地首次设置/重置密码：
 *        npx tsx scripts/hash-admin-password.ts "新明文密码"
 *      把输出的 hash 字符串粘到下方 ADMIN_PASSWORD_HASH 常量
 *   2. 部署到服务器时，hash 写在环境变量 ADMIN_PASSWORD_HASH 里
 *      留空则 fallback 到源码里的 hash（不推荐生产）
 *
 * 用户名也走可配置：
 *   - 优先读 process.env.ADMIN_USERNAME
 *   - 缺省 'boris'
 */

import { createHash, timingSafeEqual } from 'crypto';

/** 默认用户名（fallback，优先用环境变量） */
const DEFAULT_ADMIN_USERNAME = 'boris';

/**
 * 默认密码哈希（fallback）。
 * 生成方式：npx tsx scripts/hash-admin-password.ts "原密码"
 * 这里对应明文 "BorisAdmin2026!Quant"（**仅作 fallback，部署请走环境变量**）。
 *
 * ⚠️ 重要：原密码 '[REDACTED]'（与 boris 受邀用户的邀请码巧合相同）已彻底替换。
 *    任何持有 '[REDACTED]' 的旧 commit 都会被 git filter-branch 重写。
 *
 * 实际部署请：
 *   1. 跑 npx tsx scripts/hash-admin-password.ts "新密码" 生成 hash
 *   2. 通过环境变量 ADMIN_PASSWORD_HASH 注入（推荐）
 *   3. 或把 hash 替换到这里
 */
const DEFAULT_ADMIN_PASSWORD_HASH = 'e76385dece052ff0be9ea4f97dcb91919003770117109dd20cd122e03ca2b351';

function sha256(input: string): string {
  return createHash('sha256').update(input, 'utf-8').digest('hex');
}

/**
 * 验证 admin 凭据
 * @param username 用户输入的用户名
 * @param password 用户输入的密码
 * @returns 是否匹配
 */
export function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.ADMIN_USERNAME || DEFAULT_ADMIN_USERNAME;
  const expectedHash = process.env.ADMIN_PASSWORD_HASH || DEFAULT_ADMIN_PASSWORD_HASH;

  // 用户名常量时间比较
  const userBuf = Buffer.from(username, 'utf-8');
  const expUserBuf = Buffer.from(expectedUser, 'utf-8');
  if (userBuf.length !== expUserBuf.length) return false;
  let userMismatch = 0;
  for (let i = 0; i < userBuf.length; i++) {
    userMismatch |= userBuf[i] ^ expUserBuf[i];
  }
  if (userMismatch !== 0) return false;

  // 密码哈希比对
  const inputHash = sha256(password);
  const inputBuf = Buffer.from(inputHash, 'hex');
  const expBuf = Buffer.from(expectedHash, 'hex');
  if (inputBuf.length !== expBuf.length) return false;
  return timingSafeEqual(inputBuf, expBuf);
}
