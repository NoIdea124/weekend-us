'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';

interface Feedback {
  id: string;
  content: string;
  created_at: string;
}

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr + 'Z');
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}天前`;
  return date.toLocaleDateString('zh-CN');
}

export default function FeedbackPage() {
  const { token } = useAuth();
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adminMode, setAdminMode] = useState(false);
  const [tapCount, setTapCount] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchFeedbacks = useCallback(async () => {
    try {
      const res = await fetch('/api/feedback', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setFeedbacks(data.feedbacks || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) fetchFeedbacks();
  }, [token, fetchFeedbacks]);

  async function handleSubmit() {
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: content.trim() }),
      });
      const data = await res.json();
      if (data.success && data.feedback) {
        setFeedbacks(prev => [data.feedback, ...prev]);
        setContent('');
      }
    } catch {
      // ignore
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch('/api/feedback', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedbacks(prev => prev.filter(f => f.id !== id));
      }
    } catch {
      // ignore
    } finally {
      setDeletingId(null);
    }
  }

  function handleTitleTap() {
    const next = tapCount + 1;
    if (next >= 3) {
      setAdminMode(prev => !prev);
      setTapCount(0);
    } else {
      setTapCount(next);
      setTimeout(() => setTapCount(0), 2000);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFF8F5] pb-24">
      <PageHeader
        title="产品反馈"
        showBack
        right={
          adminMode ? (
            <span className="text-xs text-[#FF8A6B] font-medium">管理模式</span>
          ) : undefined
        }
      />
      {/* Hidden tap area on title */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-12 z-50" onClick={handleTitleTap} />

      <div className="px-4 py-4 space-y-4">
        {/* Submit area */}
        <Card>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="匿名说说你的想法和建议..."
            maxLength={500}
            className="w-full bg-[#FFF8F5] rounded-xl p-3 text-sm text-[#2D2A26] placeholder:text-[#D4CFC9] resize-none outline-none min-h-[80px]"
          />
          <div className="flex items-center justify-between mt-2">
            <span className="text-xs text-[#D4CFC9]">{content.length}/500</span>
            <Button
              size="sm"
              onClick={handleSubmit}
              disabled={!content.trim() || submitting}
            >
              {submitting ? '提交中...' : '匿名提交'}
            </Button>
          </div>
        </Card>

        {/* Feedback list */}
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
          </div>
        ) : feedbacks.length === 0 ? (
          <div className="text-center py-12">
            <span className="text-4xl block mb-3">💡</span>
            <p className="text-sm text-[#A8A29E]">还没有反馈，来第一个发言吧</p>
          </div>
        ) : (
          feedbacks.map((fb) => (
            <Card key={fb.id}>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-[#EDE8E4] flex items-center justify-center text-[#A8A29E] text-sm shrink-0">
                  🙈
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium text-[#A8A29E]">匿名用户</span>
                    <span className="text-xs text-[#D4CFC9]">{timeAgo(fb.created_at)}</span>
                  </div>
                  <p className="text-sm text-[#6B6560] leading-relaxed whitespace-pre-wrap break-words">{fb.content}</p>
                </div>
                {adminMode && (
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(fb.id); }}
                    disabled={deletingId === fb.id}
                    className="shrink-0 text-xs text-red-400 px-2 py-1 rounded-lg bg-red-50 active:bg-red-100"
                  >
                    {deletingId === fb.id ? '...' : '删除'}
                  </button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
