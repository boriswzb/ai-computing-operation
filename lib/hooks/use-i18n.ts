'use client';

/**
 * 量化系统专用 i18n —— 最小化实现
 *
 * 量化系统的 UI 已硬编码为中文，但 UserModeModal / AccessCodeModal 走 t() 抽象。
 * 这里把"key → 中文"做查表，缺 key 时回退到 key（让英文 key 暴露在调试里，避免静默翻译错误）。
 *
 * 如果将来要支持多语言，再扩展成完整的 { zh, en } 字典。
 */

import { useMemo } from 'react';

export type TranslationFunction = (key: string, vars?: Record<string, unknown>) => string;

export interface UseI18nReturn {
  t: TranslationFunction;
  locale: string;
  setLocale: (locale: string) => void;
  availableLocales: string[];
}

// ==================== 文案表 ====================

const translations: Record<string, string> = {
  // ---- UserModeModal ----
  'userMode.title': '欢迎使用量化交易系统',
  'userMode.invitedTab': '受邀用户',
  'userMode.guestTab': '游客模式',
  'userMode.usernameLabel': '用户名',
  'userMode.usernamePlaceholder': '请输入您的用户名',
  'userMode.inviteCodeLabel': '邀请码',
  'userMode.inviteCodePlaceholder': '请输入邀请码',
  'userMode.invitedHint': '请输入您收到的用户名和邀请码登录。\n首次登录会绑定您的身份，盯盘和交易数据将独立保存。',
  'userMode.invitedSubmit': '登录',
  'userMode.guestTitle': '游客模式',
  'userMode.guestDesc': '游客模式下，您无法跨设备同步数据。\n如果想保存盯盘和交易记录，请使用受邀用户登录。',
  'userMode.guestSubmit': '以游客身份进入',
  'userMode.inviteError': '用户名或邀请码错误，请检查后重试',

  // ---- AccessCodeModal ----
  'accessCode.title': '访问码',
  'accessCode.placeholder': '请输入访问码',
  'accessCode.error': '访问码错误',
};

// ==================== Hook ====================

export function useI18n(): UseI18nReturn {
  return useMemo<UseI18nReturn>(
    () => ({
      t: (key: string, vars?: Record<string, unknown>) => {
        const template = translations[key] ?? key;
        if (vars) {
          return Object.entries(vars).reduce(
            (acc, [k, v]) => acc.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v)),
            template,
          );
        }
        return template;
      },
      locale: 'zh-CN',
      setLocale: () => {},
      availableLocales: ['zh-CN'],
    }),
    [],
  );
}
