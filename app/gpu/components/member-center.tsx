'use client';

import { useState, useEffect, useCallback } from 'react';

interface UserInfo {
  id: string;
  username: string;
  email: string;
  role: string;
  org_id: string;
}

interface Wallet {
  id: string;
  balance: number;
  frozen_amount: number;
  total_recharged: number;
  total_consumed: number;
}

interface Package {
  id: string;
  name: string;
  description: string;
  package_type: string;
  price_monthly: number;
  price_yearly: number;
  token_quota: number;
  gpu_hours_quota: number;
  api_key_limit: number;
  concurrent_jobs: number;
  features: string[];
}

interface Subscription {
  id: string;
  package_name: string;
  package_type: string;
  status: string;
  billing_cycle: string;
  price_paid: number;
  token_used: number;
  gpu_hours_used: number;
  expires_at: number;
  token_quota: number;
  gpu_hours_quota: number;
}

export default function MemberCenter() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [packages, setPackages] = useState<Package[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'packages' | 'wallet' | 'subscriptions' | 'register'>('packages');
  const [showRecharge, setShowRecharge] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState(100);
  const [customAmount, setCustomAmount] = useState('');
  const [message, setMessage] = useState('');

  // 注册表单
  const [regForm, setRegForm] = useState({ username: '', email: '', password: '', org_name: '' });

  const currentUser = 'usr_admin'; // 当前用户（实际应从 session 获取）;

  const fetchData = useCallback(async () => {
    try {
      const [pkgRes, subRes] = await Promise.all([
        fetch('/api/gpu/packages'),
        fetch(`/api/gpu/subscriptions?userId=${currentUser}`),
      ]);
      const pkgs = await pkgRes.json();
      const subs = await subRes.json();
      if (pkgs.success) setPackages(pkgs.data);
      if (subs.success) setSubscriptions(subs.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchWallet = useCallback(async () => {
    try {
      const res = await fetch(`/api/gpu/wallet?userId=${currentUser}`);
      const json = await res.json();
      if (json.success) setWallet(json.data.wallet);
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    fetchData();
    fetchWallet();
  }, [fetchData, fetchWallet]);

  const handleRegister = async () => {
    if (!regForm.username || !regForm.email || !regForm.password) {
      setMessage('请填写完整信息');
      return;
    }
    try {
      const res = await fetch('/api/gpu/users/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(regForm),
      });
      const json = await res.json();
      if (json.success) {
        setMessage(`注册成功！用户ID: ${json.data.user_id}，已赠送 ¥10 体验金`);
        setRegForm({ username: '', email: '', password: '', org_name: '' });
      } else {
        setMessage(`注册失败: ${json.error}`);
      }
    } catch (e) {
      setMessage('注册失败');
    }
  };

  const handleRecharge = async () => {
    const amount = customAmount ? parseFloat(customAmount) : rechargeAmount;
    if (!amount || amount <= 0) {
      setMessage('请输入有效金额');
      return;
    }
    try {
      const res = await fetch('/api/gpu/wallet/recharge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser, amount: customAmount ? null : amount, customAmount: customAmount ? amount : null }),
      });
      const json = await res.json();
      if (json.success) {
        setMessage(json.data.message);
        setShowRecharge(false);
        fetchWallet();
      } else {
        setMessage(`充值失败: ${json.error}`);
      }
    } catch (e) {
      setMessage('充值失败');
    }
  };

  const handleSubscribe = async (pkg: Package, billingCycle: 'monthly' | 'yearly') => {
    const price = billingCycle === 'yearly' ? pkg.price_yearly : pkg.price_monthly;
    if (wallet && wallet.balance < price) {
      setMessage('余额不足，请先充值');
      return;
    }
    try {
      const res = await fetch('/api/gpu/packages/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser, packageId: pkg.id, billingCycle }),
      });
      const json = await res.json();
      if (json.success) {
        setMessage(json.data.message);
        fetchData();
        fetchWallet();
      } else {
        setMessage(`订阅失败: ${json.error}`);
      }
    } catch (e) {
      setMessage('订阅失败');
    }
  };

  const formatTokens = (n: number) => {
    if (n >= 100000000) return (n / 100000000).toFixed(0) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(0) + '万';
    return n.toLocaleString();
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-6">
      {/* Tab切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'packages', label: '💎 套餐中心' },
          { id: 'wallet', label: '💰 我的钱包' },
          { id: 'subscriptions', label: '📋 我的订阅' },
          { id: 'register', label: '📝 注册' },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
              activeTab === t.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
        {wallet && (
          <div className="ml-auto text-sm text-slate-400">
            余额: <span className="text-amber-400 font-bold">¥{wallet.balance.toFixed(2)}</span>
          </div>
        )}
      </div>

      {/* 消息提示 */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">
          {message}
          <button onClick={() => setMessage('')} className="ml-2 text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* 套餐中心 */}
      {activeTab === 'packages' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {packages.map(pkg => {
            const isCurrentSub = subscriptions.some(s => s.package_id === pkg.id && s.status === 'active');
            return (
              <div key={pkg.id} className={`bg-slate-900 border rounded-xl p-5 flex flex-col ${isCurrentSub ? 'border-cyan-500' : 'border-slate-800'}`}>
                {isCurrentSub && (
                  <div className="text-xs text-cyan-400 mb-2">✓ 当前套餐</div>
                )}
                <h4 className="text-lg font-bold text-white">{pkg.name}</h4>
                <p className="text-xs text-slate-400 mt-1 flex-1">{pkg.description}</p>
                <div className="mt-3 mb-4">
                  <div className="text-2xl font-bold text-white">
                    {pkg.price_monthly === 0 ? '免费' : `¥${pkg.price_monthly}`}
                    {pkg.price_monthly > 0 && <span className="text-sm text-slate-400">/月</span>}
                  </div>
                  {pkg.price_yearly > 0 && (
                    <div className="text-xs text-slate-500">年付 ¥{pkg.price_yearly}（省¥{pkg.price_monthly * 12 - pkg.price_yearly}）</div>
                  )}
                </div>
                <div className="space-y-1 mb-4">
                  <div className="text-xs text-slate-300">📝 {formatTokens(pkg.token_quota)} Token/月</div>
                  <div className="text-xs text-slate-300">🖥️ {pkg.gpu_hours_quota} GPU小时/月</div>
                  <div className="text-xs text-slate-300">🔑 {pkg.api_key_limit >= 999 ? '无限' : pkg.api_key_limit} 个 API Key</div>
                  <div className="text-xs text-slate-300">⚡ {pkg.concurrent_jobs} 并发任务</div>
                </div>
                <div className="flex gap-2">
                  {pkg.price_monthly > 0 && (
                    <button
                      onClick={() => handleSubscribe(pkg, 'monthly')}
                      className="flex-1 px-3 py-2 text-xs bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
                      disabled={isCurrentSub}
                    >
                      月付
                    </button>
                  )}
                  {pkg.price_yearly > 0 ? (
                    <button
                      onClick={() => handleSubscribe(pkg, 'yearly')}
                      className="flex-1 px-3 py-2 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg"
                      disabled={isCurrentSub}
                    >
                      年付
                    </button>
                  ) : (
                    <button
                      onClick={() => handleSubscribe(pkg, 'monthly')}
                      className="flex-1 px-3 py-2 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg"
                      disabled={isCurrentSub}
                    >
                      免费开通
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 我的钱包 */}
      {activeTab === 'wallet' && (
        <div className="space-y-4">
          {wallet && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <div className="text-xs text-slate-400">余额</div>
                <div className="text-2xl font-bold text-amber-400">¥{wallet.balance.toFixed(2)}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <div className="text-xs text-slate-400">累计充值</div>
                <div className="text-2xl font-bold text-white">¥{wallet.total_recharged.toFixed(2)}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <div className="text-xs text-slate-400">累计消费</div>
                <div className="text-2xl font-bold text-cyan-400">¥{wallet.total_consumed.toFixed(2)}</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center">
                <button
                  onClick={() => setShowRecharge(true)}
                  className="px-4 py-2 text-sm bg-amber-600 hover:bg-amber-500 text-white rounded-lg"
                >
                  立即充值
                </button>
              </div>
            </div>
          )}

          {/* 充值面板 */}
          {showRecharge && (
            <div className="bg-slate-900 border border-amber-700 rounded-xl p-5">
              <h4 className="text-sm font-medium text-white mb-3">选择充值金额</h4>
              <div className="grid grid-cols-3 md:grid-cols-5 gap-3 mb-4">
                {[100, 500, 1000, 5000, 10000].map(amount => (
                  <button
                    key={amount}
                    onClick={() => { setRechargeAmount(amount); setCustomAmount(''); }}
                    className={`px-3 py-3 text-sm rounded-lg border transition-colors ${
                      rechargeAmount === amount && !customAmount
                        ? 'bg-amber-600 border-amber-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-amber-600'
                    }`}
                  >
                    ¥{amount}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3 mb-4">
                <input
                  type="number"
                  value={customAmount}
                  onChange={e => setCustomAmount(e.target.value)}
                  placeholder="自定义金额"
                  className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                />
                <button
                  onClick={handleRecharge}
                  className="px-6 py-2 text-sm bg-amber-600 hover:bg-amber-500 text-white rounded-lg"
                >
                  确认充值
                </button>
                <button
                  onClick={() => setShowRecharge(false)}
                  className="px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg"
                >
                  取消
                </button>
              </div>
              <div className="text-xs text-slate-500">
                💡 充值 ¥500 送 ¥25 · 充值 ¥1000 送 ¥60 · 充值 ¥5000 送 ¥400 · 充值 ¥10000 送 ¥1000
              </div>
            </div>
          )}
        </div>
      )}

      {/* 我的订阅 */}
      {activeTab === 'subscriptions' && (
        <div className="space-y-3">
          {subscriptions.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
              <div className="text-4xl mb-3">📋</div>
              <div>暂无订阅，请前往套餐中心购买</div>
            </div>
          ) : (
            subscriptions.map(sub => (
              <div key={sub.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">{sub.package_name}</div>
                    <div className="text-xs text-slate-400">
                      {sub.billing_cycle === 'yearly' ? '年付' : '月付'} · ¥{sub.price_paid}
                    </div>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded ${
                    sub.status === 'active' ? 'bg-emerald-900 text-emerald-400' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {sub.status === 'active' ? '生效中' : sub.status}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-400">
                  <div>Token: {formatTokens(sub.token_used)} / {formatTokens(sub.token_quota)}</div>
                  <div>GPU: {sub.gpu_hours_used.toFixed(1)} / {sub.gpu_hours_quota} 小时</div>
                  <div>到期: {new Date(sub.expires_at * 1000).toLocaleDateString()}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 注册 */}
      {activeTab === 'register' && (
        <div className="max-w-md mx-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
            <h3 className="text-lg font-bold text-white mb-4">📝 注册新账户</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">用户名</label>
                <input
                  type="text"
                  value={regForm.username}
                  onChange={e => setRegForm({ ...regForm, username: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  placeholder="请输入用户名"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">邮箱</label>
                <input
                  type="email"
                  value={regForm.email}
                  onChange={e => setRegForm({ ...regForm, email: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  placeholder="your@email.com"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">密码</label>
                <input
                  type="password"
                  value={regForm.password}
                  onChange={e => setRegForm({ ...regForm, password: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  placeholder="设置密码"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">组织名称（可选）</label>
                <input
                  type="text"
                  value={regForm.org_name}
                  onChange={e => setRegForm({ ...regForm, org_name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  placeholder="您的公司或团队名称"
                />
              </div>
              <button
                onClick={handleRegister}
                className="w-full px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
              >
                注册（赠送 ¥10 体验金）
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
