'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Button from '@/components/ui/Button';

interface ReportData {
  compatibility_score: number;
  shared_interests: string[];
  complementary: string;
  suggestion: string;
  fun_fact: string;
}

export default function ReportPage() {
  const { token } = useAuth();
  const [report, setReport] = useState<ReportData | null>(null);
  const [userAName, setUserAName] = useState('');
  const [userBName, setUserBName] = useState('');
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetchReport();
  }, [token]);

  async function fetchReport() {
    try {
      const res = await fetch('/api/onboarding/report', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.report) {
        setReport(data.report);
        setUserAName(data.user_a || '');
        setUserBName(data.user_b || '');
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function handleRegenerate() {
    setRegenerating(true);
    try {
      const res = await fetch('/api/onboarding/report', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.report) {
        setReport(data.report);
        if (data.user_a) setUserAName(data.user_a);
        if (data.user_b) setUserBName(data.user_b);
      }
    } catch {
      // ignore
    } finally {
      setRegenerating(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFFDFB]">
        <PageHeader title="默契报告" showBack />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
            <span className="text-xs text-[#A8A29E]">AI 分析中...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen bg-[#FFFDFB]">
        <PageHeader title="默契报告" showBack />
        <div className="flex flex-col items-center justify-center h-[60vh] px-6">
          <div className="w-20 h-20 bg-[#F5F0ED] rounded-full flex items-center justify-center mb-4">
            <span className="text-4xl">📊</span>
          </div>
          <p className="text-sm text-[#A8A29E] text-center">暂无报告数据，完成偏好测评后自动生成</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFFDFB] pb-8">
      <PageHeader title="默契报告" showBack />

      <div className="px-5 py-6">
        {/* Names */}
        {userAName && userBName && (
          <div className="text-center mb-2">
            <p className="text-sm text-[#A8A29E]">{userAName} & {userBName}</p>
          </div>
        )}

        {/* Score */}
        <div className="text-center mb-8">
          <div className="relative inline-flex items-center justify-center w-32 h-32">
            <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#F5F0ED" strokeWidth="8" />
              <circle
                cx="60" cy="60" r="52" fill="none"
                stroke="url(#scoreGradient)" strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${(report.compatibility_score / 100) * 327} 327`}
              />
              <defs>
                <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FF8A6B" />
                  <stop offset="100%" stopColor="#FF6B8A" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold text-[#2D2A26]">{report.compatibility_score}</span>
              <span className="text-xs text-[#A8A29E]">默契指数</span>
            </div>
          </div>
        </div>

        {/* Shared Interests */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3 flex items-center gap-2">
            <span>💕</span> 共同爱好
          </h3>
          <div className="flex flex-wrap gap-2">
            {report.shared_interests.map(interest => (
              <span
                key={interest}
                className="text-sm bg-[#FFF0EB] text-[#FF8A6B] px-3 py-1.5 rounded-full font-medium"
              >
                {interest}
              </span>
            ))}
          </div>
        </div>

        {/* Complementary */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3 flex items-center gap-2">
            <span>🧩</span> 互补领域
          </h3>
          <div className="bg-[#E8F4FD] rounded-2xl p-4">
            <p className="text-sm text-[#5BAFCF] leading-relaxed">{report.complementary}</p>
          </div>
        </div>

        {/* AI Suggestion */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3 flex items-center gap-2">
            <span>💡</span> AI 建议
          </h3>
          <div className="bg-[#E8FAF0] rounded-2xl p-4">
            <p className="text-sm text-[#4DAA7E] leading-relaxed">{report.suggestion}</p>
          </div>
        </div>

        {/* Fun Fact */}
        <div className="mb-8">
          <div className="bg-[#FFF8EB] rounded-2xl p-4">
            <p className="text-sm text-[#C99030] leading-relaxed">🤭 {report.fun_fact}</p>
          </div>
        </div>

        {/* Regenerate button */}
        <Button
          onClick={handleRegenerate}
          disabled={regenerating}
          variant="secondary"
          className="w-full"
        >
          {regenerating ? '重新生成中...' : '🔄 重新生成报告'}
        </Button>
      </div>
    </div>
  );
}
