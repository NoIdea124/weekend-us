'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

export default function RootPage() {
  const { user, couple, token, isLoading } = useAuth();
  const router = useRouter();
  const checkedRef = useRef(false);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (!couple) {
      router.replace('/onboarding');
      return;
    }
    // Has couple — check if both users completed onboarding
    if (!token || checkedRef.current) return;
    checkedRef.current = true;
    fetch('/api/onboarding/status', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(res => res.json())
      .then(data => {
        if (!data.both_complete) {
          router.replace('/onboarding');
        } else {
          router.replace('/home');
        }
      })
      .catch(() => {
        router.replace('/home');
      });
  }, [user, couple, token, isLoading, router]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 border-3 border-rose-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-gray-400">Loading...</p>
      </div>
    </div>
  );
}
