'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

interface OnboardingStatus {
  partner_name: string;
  partner_swipe_done: boolean;
  both_complete: boolean;
}

export default function WaitingForPartner() {
  const { token } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/onboarding/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data: OnboardingStatus = await res.json();
      setStatus(data);
      setLoading(false);

      if (data.both_complete) {
        if (pollRef.current) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
        // Fire-and-forget: trigger report generation + first plan generation
        fetch('/api/onboarding/report', {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
        fetch('/api/plans/generate', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }).catch(() => {});
        // Set flag so home page shows generating state
        sessionStorage.setItem('weekend_us_generating', '1');
        router.replace('/home');
      }
    } catch {
      setLoading(false);
    }
  }, [token, router]);

  useEffect(() => {
    checkStatus();
    pollRef.current = setInterval(checkStatus, 5000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [checkStatus]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-6">
        <div className="w-16 h-16 border-4 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin mb-4" />
        <p className="text-sm text-[#6B6560]">正在检查对方完成状态...</p>
      </div>
    );
  }

  const partnerName = status?.partner_name || 'TA';

  return (
    <div className="flex flex-col min-h-screen px-6 pt-16 pb-8">
      <div className="flex-1 flex flex-col items-center justify-center">
        <div className="w-20 h-20 bg-[#FFF0EB] rounded-full flex items-center justify-center mb-6">
          <span className="text-4xl">⏳</span>
        </div>
        <h2 className="text-xl font-bold text-[#2D2A26] mb-3 text-center">
          你已完成，等待 {partnerName}
        </h2>
        <p className="text-sm text-[#6B6560] text-center leading-relaxed mb-6">
          对方完成偏好测评和设置后，你们就可以开始使用了！
        </p>

        <div className="w-full max-w-[280px] space-y-3 mb-8">
          <div className="flex items-center gap-3 px-4 py-3 bg-[#FFFDFB] rounded-xl border border-[rgba(255,138,107,0.06)]">
            <span className="text-lg">{status?.partner_swipe_done ? '✅' : '⬜'}</span>
            <span className={`text-sm ${status?.partner_swipe_done ? 'text-[#A8A29E] line-through' : 'text-[#2D2A26] font-medium'}`}>
              偏好测评
            </span>
          </div>
          <div className="flex items-center gap-3 px-4 py-3 bg-[#FFFDFB] rounded-xl border border-[rgba(255,138,107,0.06)]">
            <span className="text-lg">{status?.both_complete ? '✅' : '⬜'}</span>
            <span className={`text-sm ${status?.both_complete ? 'text-[#A8A29E] line-through' : 'text-[#2D2A26] font-medium'}`}>
              基本设置
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#A8A29E]">
          <div className="w-3 h-3 border-2 border-[#D4CFC9] border-t-[#FF8A6B] rounded-full animate-spin" />
          <span>自动检测中，对方完成后将自动进入首页</span>
        </div>
      </div>
    </div>
  );
}
