'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';

const PUSH_DAY_OPTIONS = [
  { key: 'monday', label: '周一' },
  { key: 'tuesday', label: '周二' },
  { key: 'wednesday', label: '周三' },
  { key: 'thursday', label: '周四' },
  { key: 'friday', label: '周五' },
];

export default function SettingsPage() {
  const { user, couple, partner, token, logout, refreshCouple } = useAuth();
  const router = useRouter();

  const [editing, setEditing] = useState(false);
  const [budgetMin, setBudgetMin] = useState(couple?.budget_min || 300);
  const [budgetMax, setBudgetMax] = useState(couple?.budget_max || 500);
  const [radiusKm, setRadiusKm] = useState(couple?.radius_km || 10);
  const [address, setAddress] = useState((couple as unknown as Record<string, unknown>)?.address as string || '');
  const [pushDay, setPushDay] = useState(couple?.push_day || 'wednesday');
  const [hasCar, setHasCar] = useState(couple?.has_car || false);
  const [saving, setSaving] = useState(false);
  const [nickname, setNickname] = useState(user?.nickname || '');
  const [editingName, setEditingName] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [tapCount, setTapCount] = useState(0);
  const [toast, setToast] = useState('');

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }

  async function handleSaveCouple() {
    setSaving(true);
    try {
      const res = await fetch('/api/couple/profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          budget_min: budgetMin,
          budget_max: budgetMax,
          radius_km: radiusKm,
          address: address || null,
          push_day: pushDay,
          has_car: hasCar ? 1 : 0,
        }),
      });
      if (res.ok) {
        await refreshCouple();
        setEditing(false);
        showToast('保存成功');
      }
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveNickname() {
    try {
      const res = await fetch('/api/auth/update', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname }),
      });
      if (res.ok) {
        setEditingName(false);
        window.location.reload();
      }
    } catch {
      // ignore
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    try {
      const res = await fetch('/api/auth/delete', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        // Clear auth state and redirect
        sessionStorage.removeItem('weekend_us_generating');
        logout();
        router.replace('/login');
      } else {
        const data = await res.json().catch(() => ({}));
        console.error('Delete failed:', data);
      }
    } catch (err) {
      console.error('Delete error:', err);
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFF8F5] bg-decor-page pb-24">
      <PageHeader title="设置" />
      <div className="px-4 py-4 space-y-4">
        {/* Profile + Partner combined */}
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#FFB88C] to-[#FFD4C7] flex items-center justify-center text-lg shrink-0 ring-2 ring-[#FFD4C7]">
              {user?.nickname?.[0] || '👤'}
            </div>
            <div className="flex-1 min-w-0">
              {editingName ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={nickname}
                    onChange={e => setNickname(e.target.value)}
                    className="flex-1 text-sm border border-[#EDE8E4] rounded-lg px-2 py-1 focus:outline-none focus:border-[#FFB88C]"
                    maxLength={20}
                  />
                  <button onClick={handleSaveNickname} className="text-xs text-[#FF8A6B] font-medium">保存</button>
                  <button onClick={() => { setEditingName(false); setNickname(user?.nickname || ''); }} className="text-xs text-[#A8A29E]">取消</button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-[#2D2A26] truncate">{user?.nickname || '未登录'}</p>
                  <button onClick={() => setEditingName(true)} className="text-xs text-[#A8A29E] shrink-0">编辑</button>
                </div>
              )}
              <p className="text-xs text-[#A8A29E]">{user?.phone || ''}</p>
            </div>
          </div>

          {partner && (
            <>
              <div className="border-t border-[rgba(255,138,107,0.06)] my-3" />
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#B4A0E5] to-[#D4CBF0] flex items-center justify-center text-lg shrink-0 ring-2 ring-[#D4CBF0]">
                  {partner.nickname?.[0] || '👤'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[#2D2A26] truncate">{partner.nickname}</p>
                  <p className="text-xs text-[#A8A29E]">{partner.phone}</p>
                </div>
                <span className="text-xs text-[#D4CFC9] shrink-0">另一半</span>
              </div>
            </>
          )}
        </Card>

        {/* Couple settings */}
        {couple && (
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[#2D2A26]">偏好设置</h3>
              {!editing && (
                <button onClick={() => setEditing(true)} className="text-xs text-[#FF8A6B] font-medium">
                  修改
                </button>
              )}
            </div>

            {editing ? (
              <div className="space-y-4 bg-[#F5F0ED] -mx-4 -mb-4 px-4 pb-4 pt-3 rounded-b-2xl">
                {/* Address */}
                <div>
                  <label className="text-xs text-[#6B6560] mb-1 block">常驻地址</label>
                  <input
                    type="text"
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    placeholder="用于计算出行半径"
                    className="w-full text-sm border border-[#EDE8E4] rounded-xl px-3 py-2 focus:outline-none focus:border-[#FFB88C]"
                  />
                </div>

                {/* Budget */}
                <div>
                  <label className="text-xs text-[#6B6560] mb-1 block">
                    周末预算：¥{budgetMin} - ¥{budgetMax}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={100}
                      max={1000}
                      step={50}
                      value={budgetMin}
                      onChange={e => setBudgetMin(Math.min(Number(e.target.value), budgetMax))}
                      className="flex-1 accent-[#FF8A6B]"
                    />
                    <span className="text-xs text-[#A8A29E] w-8">至</span>
                    <input
                      type="range"
                      min={100}
                      max={2000}
                      step={50}
                      value={budgetMax}
                      onChange={e => setBudgetMax(Math.max(Number(e.target.value), budgetMin))}
                      className="flex-1 accent-[#FF8A6B]"
                    />
                  </div>
                </div>

                {/* Radius */}
                <div>
                  <label className="text-xs text-[#6B6560] mb-1 block">
                    出行半径：{radiusKm}km
                  </label>
                  <input
                    type="range"
                    min={3}
                    max={100}
                    step={1}
                    value={radiusKm}
                    onChange={e => setRadiusKm(Number(e.target.value))}
                    className="w-full accent-[#FF8A6B]"
                  />
                </div>

                {/* Push day */}
                <div>
                  <label className="text-xs text-[#6B6560] mb-1 block">方案推送日</label>
                  <div className="flex gap-1.5 flex-wrap">
                    {PUSH_DAY_OPTIONS.map(d => (
                      <button
                        key={d.key}
                        onClick={() => setPushDay(d.key)}
                        className={`text-xs px-3 py-1.5 rounded-full ${
                          pushDay === d.key ? 'bg-[#FF8A6B] text-white' : 'bg-[#F5F0ED] text-[#6B6560]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Has car */}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#6B6560]">有车</span>
                  <button
                    onClick={() => setHasCar(!hasCar)}
                    className={`w-11 h-6 rounded-full transition-colors relative ${hasCar ? 'bg-[#FF8A6B]' : 'bg-[#D4CFC9]'}`}
                  >
                    <div className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${hasCar ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </div>

                <div className="flex gap-2 pt-1">
                  <Button className="flex-1" onClick={handleSaveCouple} disabled={saving}>
                    {saving ? '保存中...' : '保存'}
                  </Button>
                  <Button variant="secondary" className="flex-1" onClick={() => setEditing(false)}>
                    取消
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm">
                {Boolean((couple as unknown as Record<string, unknown>).address) && (
                  <div className="flex justify-between">
                    <span className="text-[#6B6560]">常驻地址</span>
                    <span className="text-[#2D2A26] text-right max-w-[200px] truncate">{String((couple as unknown as Record<string, unknown>).address)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">周末预算</span>
                  <span className="text-[#2D2A26]">¥{couple.budget_min}-{couple.budget_max}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">出行半径</span>
                  <span className="text-[#2D2A26]">{couple.radius_km}km</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">推送日</span>
                  <span className="text-[#2D2A26]">{PUSH_DAY_OPTIONS.find(d => d.key === couple.push_day)?.label || couple.push_day}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">有车</span>
                  <span className="text-[#2D2A26]">{couple.has_car ? '是' : '否'}</span>
                </div>
              </div>
            )}
          </Card>
        )}

        {/* Compatibility Report */}
        {couple && (
          <Card onClick={() => router.push('/report')}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">🎊</span>
                <span className="text-sm font-semibold text-[#2D2A26]">默契报告</span>
              </div>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-[#A8A29E]">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </div>
          </Card>
        )}

        {/* Redo Preference Test */}
        {couple && (
          <Card onClick={() => router.push('/redo-swipe')}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">🔄</span>
                <span className="text-sm font-semibold text-[#2D2A26]">重新偏好测评</span>
              </div>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-[#A8A29E]">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </div>
          </Card>
        )}

        {/* Product Feedback */}
        <Card onClick={() => router.push('/feedback')}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-lg">💡</span>
              <span className="text-sm font-semibold text-[#2D2A26]">产品反馈</span>
            </div>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-[#A8A29E]">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
            </svg>
          </div>
        </Card>

        {/* Actions */}
        <Card>
          <button
            onClick={() => {
              logout();
              router.push('/login');
            }}
            className="w-full text-center text-red-500 text-sm font-medium py-1"
          >
            退出登录
          </button>
        </Card>

        {/* Delete account — hidden until 3 taps on blank area */}
        {showDelete && (
          <Card>
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="w-full text-center text-red-400 text-sm py-1"
            >
              永久删除账号
            </button>
          </Card>
        )}

        {/* Tap-to-reveal zone */}
        <div
          className="h-12"
          onClick={() => {
            const next = tapCount + 1;
            if (next >= 3) {
              setShowDelete(true);
              setTapCount(0);
            } else {
              setTapCount(next);
              // Reset after 2s if user stops tapping
              setTimeout(() => setTapCount(0), 2000);
            }
          }}
        />
      </div>

      {/* Delete confirmation modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-6">
          <div className="bg-[#FFFDFB] rounded-2xl p-6 w-full max-w-[340px]">
            <div className="text-center mb-4">
              <div className="w-14 h-14 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-3">
                <span className="text-2xl">⚠️</span>
              </div>
              <h3 className="text-lg font-bold text-[#2D2A26] mb-2">确认删除账号？</h3>
              <p className="text-sm text-[#6B6560] leading-relaxed">
                此操作将永久删除你和另一半的所有数据，包括偏好、方案、投票和回顾记录，且无法恢复。
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleting}
              >
                取消
              </Button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleting}
                className="flex-1 h-11 rounded-xl text-sm font-medium bg-red-500 text-white active:bg-red-600 disabled:opacity-50"
              >
                {deleting ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Toast */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[100] animate-toast-in">
          <div className="bg-gray-800 text-white text-sm px-4 py-2 rounded-xl shadow-lg">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}
