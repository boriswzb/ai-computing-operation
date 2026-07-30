'use client';

import { useEffect, useState, ReactNode, createContext, useContext } from 'react';
import { UserModeModal } from '@/components/user-mode-modal';
import { AccessCodeModal } from '@/components/access-code-modal';

type UserMode = 'guest' | 'invited';

interface UserModeContextValue {
  mode: UserMode;
  username: string;
  setMode: (mode: UserMode) => void;
}

const UserModeContext = createContext<UserModeContextValue>({
  mode: 'guest',
  username: '',
  setMode: () => {},
});

export function useUserMode() {
  return useContext(UserModeContext);
}

/**
 * 外部调用：强制弹出受邀用户登录框
 * 在 /quant 页面顶部栏的"登录"按钮触发
 */
export function openInviteModal() {
  window.dispatchEvent(new CustomEvent('__open_invite_modal__'));
}

export function UserModeGuard({ children }: { children: ReactNode }) {
  const [accessCodeStatus, setAccessCodeStatus] = useState<{
    enabled: boolean;
    authenticated: boolean;
    loading: boolean;
  }>({ enabled: false, authenticated: false, loading: true });

  const [inviteStatus, setInviteStatus] = useState<{
    enabled: boolean;
    invited: boolean;
    username: string;
    loading: boolean;
  }>({ enabled: false, invited: false, username: '', loading: true });

  const [mode, setMode] = useState<UserMode>('guest');
  const [username, setUsername] = useState('');

  useEffect(() => {
    let cancelled = false;

    // Check access code status (legacy ACCESS_CODE env var)
    fetch('/api/access-code/status')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) {
          setAccessCodeStatus({
            enabled: data.enabled,
            authenticated: data.authenticated,
            loading: false,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAccessCodeStatus({ enabled: false, authenticated: false, loading: false });
        }
      });

    // Check invite status
    fetch('/api/invite/status')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) {
          setInviteStatus({
            enabled: data.enabled,
            invited: data.invited,
            username: data.username || '',
            loading: false,
          });
          if (data.invited && data.username) {
            setMode('invited');
            setUsername(data.username);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInviteStatus({ enabled: false, invited: false, username: '', loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const loading = accessCodeStatus.loading || inviteStatus.loading;

  // Legacy ACCESS_CODE 鉴权
  if (!loading && accessCodeStatus.enabled && !accessCodeStatus.authenticated) {
    return (
      <>
        <AccessCodeModal
          open={true}
          onSuccess={() => setAccessCodeStatus((s) => ({ ...s, authenticated: true }))}
        />
        {children}
      </>
    );
  }

  const [hasChosenMode, setHasChosenMode] = useState(false);

  useEffect(() => {
    try {
      const guestMode = localStorage.getItem('openmaic_guest_mode');
      if (guestMode === 'true' && inviteStatus.enabled && !inviteStatus.invited) {
        setHasChosenMode(true);
        setMode('guest');
      } else if (inviteStatus.invited && inviteStatus.username) {
        setHasChosenMode(true);
        setMode('invited');
      }
    } catch {
      /* ignore */
    }
  }, [inviteStatus.enabled, inviteStatus.invited, inviteStatus.username]);

  // /quant 和 /ai-training 路径不弹邀请模态（量化/训练页面默认 guest 访问）
  const isExemptPath = typeof window !== 'undefined' && (
    window.location.pathname.startsWith('/quant') ||
    window.location.pathname.startsWith('/ai-training') ||
    window.location.pathname.startsWith('/gpu')
  );

  const [forceShowModal, setForceShowModal] = useState(false);
  useEffect(() => {
    function handleOpenModal() {
      setMode('guest');
      setHasChosenMode(false);
      setForceShowModal(true);
    }
    function handleUserChanged() {
      // 登出/切换用户：重新拉 invite status
      // /api/invite/status 读 cookie，没有 cookie → invited=false
      fetch('/api/invite/status', { credentials: 'include' })
        .then((res) => res.json())
        .then((data) => {
          setInviteStatus({
            enabled: data.enabled,
            invited: data.invited,
            username: data.username || '',
            loading: false,
          });
          if (data.invited && data.username) {
            setMode('invited');
            setUsername(data.username);
          } else {
            // 已登出：切回 guest 模式，让顶部 UserIdentityBadge 重新渲染
            setMode('guest');
            setUsername('');
          }
        })
        .catch(() => {
          setInviteStatus({ enabled: false, invited: false, username: '', loading: false });
          setMode('guest');
          setUsername('');
        });
    }
    window.addEventListener('__open_invite_modal__', handleOpenModal);
    window.addEventListener('__quant_user_changed__', handleUserChanged);
    return () => {
      window.removeEventListener('__open_invite_modal__', handleOpenModal);
      window.removeEventListener('__quant_user_changed__', handleUserChanged);
    };
  }, []);

  const showModeModal = forceShowModal || (!loading && !accessCodeStatus.enabled && inviteStatus.enabled && !hasChosenMode && !inviteStatus.invited && !isExemptPath);

  const handleGuestEnter = () => {
    setMode('guest');
    setHasChosenMode(true);
    setForceShowModal(false);
    try {
      localStorage.setItem('openmaic_guest_mode', 'true');
    } catch {
      /* ignore */
    }
  };

  const handleInviteSuccess = (name: string) => {
    setMode('invited');
    setUsername(name);
    setHasChosenMode(true);
    setForceShowModal(false);
    // 同步写入 invite username 缓存，让 getQuantUserIdQuick() 立即可读
    try {
      localStorage.setItem('quant_invite_username', name);
    } catch {
      /* ignore */
    }
    // 通知 QuantDataProvider 重新加载数据（cookie 已变，store 需要按新 userId 加载）
    // 注意：QuantDataProvider 也会监听 'storage' 事件，但 storage 事件只在**跨 tab** 触发
    // 同 tab 登录需要派发自定义事件
    window.dispatchEvent(new CustomEvent('__quant_user_changed__'));
  };

  return (
    <UserModeContext.Provider value={{ mode, username, setMode }}>
      {showModeModal && (
        <UserModeModal
          open={true}
          inviteEnabled={inviteStatus.enabled}
          onGuestEnter={handleGuestEnter}
          onInviteSuccess={handleInviteSuccess}
        />
      )}
      {children}
    </UserModeContext.Provider>
  );
}