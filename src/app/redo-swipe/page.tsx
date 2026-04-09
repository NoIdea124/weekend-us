'use client';

import { useState } from 'react';
import PreferenceSwipe from '@/app/onboarding/steps/PreferenceSwipe';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';

export default function RedoSwipePage() {
  const { token } = useAuth();
  const router = useRouter();
  const [regenerating, setRegenerating] = useState(false);

  const handleComplete = async () => {
    setRegenerating(true);
    try {
      // 重新生成默契报告
      await fetch('/api/onboarding/report', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // ignore
    }
    router.push('/settings');
  };

  if (regenerating) {
    return (
      <div className="flex flex-col min-h-screen items-center justify-center bg-[#FFF8F5] px-6">
        <div className="w-10 h-10 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin mb-4" />
        <p className="text-sm text-[#6B6560]">正在更新默契报告...</p>
      </div>
    );
  }

  return <PreferenceSwipe onComplete={handleComplete} />;
}
