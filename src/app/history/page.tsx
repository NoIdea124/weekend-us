'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';

interface HistoryItem {
  id: string;
  week_label: string;
  status: string;
  locked_plan: { id: string; type: string; title: string; subtitle: string } | null;
  avg_score: number | null;
  review_count: number;
  one_liners: string[];
  photos: string[];
  created_at: string;
}

const TYPE_EMOJI: Record<string, string> = {
  safe: '🛡️', explore: '🧭', surprise: '🎁', merged: '🤝',
};

const STATUS_LABEL: Record<string, string> = {
  pending: '待投票', negotiation: '协商中', locked: '已锁定', completed: '已完成',
};

export default function HistoryPage() {
  const { token } = useAuth();
  const router = useRouter();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/reviews/history', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setHistory(data.history || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) fetchHistory();
  }, [token, fetchHistory]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFF8F5]">
        <PageHeader title="回忆" />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="w-10 h-10 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="min-h-screen bg-[#FFF8F5]">
        <PageHeader title="回忆" />
        <div className="flex flex-col items-center justify-center h-[60vh] px-6">
          <span className="text-5xl mb-4">📖</span>
          <p className="text-sm text-[#A8A29E]">还没有周末回忆</p>
          <p className="text-xs text-[#D4CFC9] mt-1">完成第一个周末后就能看到啦</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFF8F5] bg-decor-page">
      <PageHeader title="回忆" />
      <div className="px-4 py-4 space-y-3 stagger-children relative z-[1]">
        {history.map(item => (
          <Card
            key={item.id}
            onClick={() => {
              if (item.status === 'locked' || item.status === 'completed') {
                router.push(`/review?id=${item.id}`);
              } else if (item.locked_plan) {
                router.push(`/plan/${item.locked_plan.id}`);
              }
            }}
          >
            <div className="flex items-start gap-3">
              <span className="text-2xl">
                {item.locked_plan ? (TYPE_EMOJI[item.locked_plan.type] || '📋') : '📋'}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[#2D2A26] text-sm">
                    {item.locked_plan?.title || item.week_label}
                  </h3>
                  {item.avg_score && (
                    <div className="flex items-center gap-1">
                      <span className="text-[#FFD76B] text-xs">⭐</span>
                      <span className="text-sm font-medium text-[#2D2A26]">{item.avg_score.toFixed(1)}</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-[#A8A29E]">{item.week_label}</span>
                  <span className={`text-xs px-1.5 py-0.5 rounded ${
                    item.status === 'completed' ? 'bg-[#E8FAF0] text-[#6BD4B5]'
                    : item.status === 'locked' ? 'bg-[#E8FAF0] text-[#6BD4B5]'
                    : item.status === 'negotiation' ? 'bg-[#FFF5EB] text-[#FFB88C]'
                    : 'bg-[#F5F0ED] text-[#A8A29E]'
                  }`}>
                    {STATUS_LABEL[item.status] || item.status}
                  </span>
                </div>
                {item.one_liners.length > 0 && (
                  <p className="text-sm text-[#6B6560] mt-2 leading-relaxed">
                    &ldquo;{item.one_liners[0]}&rdquo;
                  </p>
                )}
                {item.photos?.length > 0 && (
                  <div className="flex gap-1.5 mt-2">
                    {item.photos.slice(0, 4).map((url, i) => (
                      <div key={i} className="w-12 h-12 rounded-lg overflow-hidden bg-[#F5F0ED] shrink-0 relative">
                        <img src={url} alt="" className="w-full h-full object-cover" />
                        {i === 3 && item.photos.length > 4 && (
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white text-xs font-medium">
                            +{item.photos.length - 4}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {item.status === 'locked' && item.review_count === 0 && (
                  <p className="text-xs text-[#FF8A6B] mt-1.5 font-medium">
                    点击写回顾 →
                  </p>
                )}
              </div>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-[#D4CFC9] shrink-0 mt-1">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
