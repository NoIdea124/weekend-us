'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@/components/ui/Button';

interface Props {
  onComplete: () => void;
}

export default function CoupleBinding({ onComplete }: Props) {
  const { token, refreshCouple } = useAuth();
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleBind = async () => {
    if (phone.length !== 11) return;
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/couple/bind', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ partner_phone: phone }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '绑定失败');
        return;
      }

      await refreshCouple();
      onComplete();
    } catch {
      setError('网络错误，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen px-6 pt-16 pb-8">
      <div className="flex-1">
        <div className="mb-8">
          <p className="text-4xl mb-4">💕</p>
          <h2 className="text-2xl font-bold text-[#2D2A26] mb-2">绑定你的另一半</h2>
          <p className="text-sm text-[#6B6560] leading-relaxed">
            Weekend Us 为你们两个人服务。
            <br />
            绑定后你们将共享偏好图谱和周末方案。
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-sm text-[#6B6560] mb-1.5 block">TA 的手机号</label>
            <input
              type="tel"
              maxLength={11}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
              placeholder="请输入对方手机号"
              className="w-full h-12 px-4 border border-[#EDE8E4] rounded-xl text-base focus:outline-none focus:border-[#FFB88C] transition-colors"
            />
            <p className="text-xs text-[#A8A29E] mt-1.5">MVP 模式：对方无需提前注册，输入手机号即可绑定</p>
          </div>

          {error && (
            <p className="text-sm text-red-500 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
          )}
        </div>
      </div>

      <Button onClick={handleBind} disabled={phone.length !== 11 || loading} className="w-full">
        {loading ? '绑定中...' : '💑 确认绑定'}
      </Button>
    </div>
  );
}
