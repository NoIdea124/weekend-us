'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';

const MOMENT_OPTIONS = [
  '美食很棒', '风景很美', '一起动手做', '学到新东西',
  '聊了很多', '拍了好照片', '意外惊喜', '放松解压',
];

const REVISIT_OPTIONS = [
  { key: 'yes', label: '想再去', emoji: '💚' },
  { key: 'similar', label: '类似的就好', emoji: '💛' },
  { key: 'no', label: '换个新的', emoji: '🔄' },
];

export default function ReviewPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#FFFDFB]">
        <PageHeader title="周末回顾" showBack />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="w-10 h-10 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
        </div>
      </div>
    }>
      <ReviewContent />
    </Suspense>
  );
}

function ReviewContent() {
  const { token, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const weeklyPlanId = searchParams.get('id');

  const [planTitle, setPlanTitle] = useState('');
  const [score, setScore] = useState(0);
  const [moments, setMoments] = useState<string[]>([]);
  const [oneLiner, setOneLiner] = useState('');
  const [revisit, setRevisit] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [partnerReview, setPartnerReview] = useState<Record<string, unknown> | null>(null);

  const fetchReviews = useCallback(async () => {
    if (!weeklyPlanId) return;
    try {
      const res = await fetch(`/api/reviews?weekly_plan_id=${weeklyPlanId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.locked_plan) {
        setPlanTitle(data.locked_plan.title || '');
      }
      const reviews = data.reviews || [];
      const myReview = reviews.find((r: Record<string, unknown>) => r.user_id === user?.id);
      const otherReview = reviews.find((r: Record<string, unknown>) => r.user_id !== user?.id);

      if (myReview) {
        setScore(myReview.overall_score as number);
        setMoments(myReview.best_moments as string[] || []);
        setOneLiner(myReview.one_liner as string || '');
        setRevisit(myReview.revisit_intent as string || '');
        setPhotos(myReview.photos as string[] || []);
        setSubmitted(true);
      }
      if (otherReview) {
        setPartnerReview(otherReview);
      }
    } catch {
      // ignore
    }
  }, [token, weeklyPlanId, user?.id]);

  useEffect(() => {
    if (token && weeklyPlanId) fetchReviews();
  }, [token, weeklyPlanId, fetchReviews]);

  async function handleSubmit() {
    if (!score || !weeklyPlanId) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weekly_plan_id: weeklyPlanId,
          overall_score: score,
          best_moments: moments,
          one_liner: oneLiner || null,
          revisit_intent: revisit || null,
          photos,
        }),
      });
      if (res.ok) {
        setSubmitted(true);
        fetchReviews();
      }
    } catch {
      // ignore
    } finally {
      setSubmitting(false);
    }
  }

  function toggleMoment(m: string) {
    setMoments(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (photos.length >= 9) break;
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const data = await res.json();
        if (data.success && data.url) {
          setPhotos(prev => prev.length < 9 ? [...prev, data.url] : prev);
        }
      }
    } catch {
      // ignore
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function removePhoto(index: number) {
    setPhotos(prev => prev.filter((_, i) => i !== index));
  }

  if (!weeklyPlanId) {
    return (
      <div className="min-h-screen bg-[#FFFDFB]">
        <PageHeader title="周末回顾" showBack />
        <div className="flex flex-col items-center justify-center h-[60vh] px-6">
          <span className="text-4xl mb-4">⭐</span>
          <p className="text-sm text-[#A8A29E]">没有可回顾的方案</p>
          <Button variant="secondary" className="mt-4" onClick={() => router.push('/home')}>
            返回首页
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFF8F5] pb-8">
      <PageHeader title="周末回顾" showBack />

      <div className="px-4 py-4 space-y-4 bg-decor-page">
        {planTitle && (
          <div className="text-center py-2">
            <p className="text-xs text-[#A8A29E]">本次周末</p>
            <h2 className="text-lg font-bold text-[#2D2A26]">{planTitle}</h2>
          </div>
        )}

        {/* Rating */}
        <Card>
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3">整体评分</h3>
          <div className="flex items-center justify-center gap-2">
            {[1, 2, 3, 4, 5].map(s => (
              <button
                key={s}
                onClick={() => !submitted && setScore(s)}
                className={`text-3xl transition-transform ${s <= score ? 'scale-110' : 'opacity-30 grayscale'} ${submitted ? '' : 'active:scale-125'}`}
              >
                ⭐
              </button>
            ))}
          </div>
          {score > 0 && (
            <p className="text-center text-xs text-[#A8A29E] mt-2">
              {score === 5 ? '完美周末！' : score === 4 ? '很棒！' : score === 3 ? '还不错' : score === 2 ? '一般般' : '下次会更好'}
            </p>
          )}
        </Card>

        {/* Best moments */}
        <Card>
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3">最佳时刻</h3>
          <div className="flex flex-wrap gap-2">
            {MOMENT_OPTIONS.map(m => (
              <button
                key={m}
                onClick={() => !submitted && toggleMoment(m)}
                className={`text-xs px-3 py-1.5 rounded-full transition-colors ${
                  moments.includes(m)
                    ? 'bg-gradient-to-r from-[#FF8A6B] to-[#FF6B8A] text-white'
                    : 'bg-[#F5F0ED] text-[#6B6560]'
                } ${submitted ? '' : 'active:scale-95'}`}
              >
                {m}
              </button>
            ))}
          </div>
        </Card>

        {/* Photos */}
        <Card>
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3">照片记录</h3>
          <div className="grid grid-cols-3 gap-2">
            {photos.map((url, i) => (
              <div key={i} className="relative aspect-square rounded-xl overflow-hidden bg-[#F5F0ED]">
                <img src={url} alt="" className="w-full h-full object-cover" />
                {!submitted && (
                  <button
                    onClick={() => removePhoto(i)}
                    className="absolute top-1 right-1 w-5 h-5 bg-black/50 rounded-full flex items-center justify-center text-white text-xs"
                  >
                    x
                  </button>
                )}
              </div>
            ))}
            {!submitted && photos.length < 9 && (
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="aspect-square rounded-xl border-2 border-dashed border-[#EDE8E4] flex flex-col items-center justify-center text-[#A8A29E] active:bg-[#F5F0ED]"
              >
                {uploading ? (
                  <span className="w-5 h-5 border-2 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
                ) : (
                  <>
                    <span className="text-xl leading-none">+</span>
                    <span className="text-[10px] mt-0.5">{photos.length}/9</span>
                  </>
                )}
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handlePhotoUpload}
          />
        </Card>

        {/* One-liner */}
        <Card>
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3">一句话总结</h3>
          <input
            type="text"
            value={oneLiner}
            onChange={e => setOneLiner(e.target.value)}
            disabled={submitted}
            placeholder="比如：采的草莓超甜，面粉大战笑到肚子痛"
            className="w-full text-sm border border-[#EDE8E4] rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#FFB88C] disabled:bg-[#F5F0ED]"
            maxLength={100}
          />
        </Card>

        {/* Revisit intent */}
        <Card>
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3">下次还去吗？</h3>
          <div className="flex gap-2">
            {REVISIT_OPTIONS.map(opt => (
              <button
                key={opt.key}
                onClick={() => !submitted && setRevisit(opt.key)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  revisit === opt.key
                    ? 'bg-[#FF8A6B] text-white'
                    : 'bg-[#F5F0ED] text-[#6B6560]'
                } ${submitted ? '' : 'active:bg-[#EDE8E4]'}`}
              >
                {opt.emoji} {opt.label}
              </button>
            ))}
          </div>
        </Card>

        {/* Submit */}
        {!submitted ? (
          <Button
            className="w-full"
            onClick={handleSubmit}
            disabled={submitting || score === 0}
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                提交中
              </span>
            ) : '提交回顾'}
          </Button>
        ) : (
          <div className="bg-[#E8FAF0] rounded-xl p-4 text-center animate-fade-up">
            <div className="w-10 h-10 bg-[#D1F5E0] rounded-full flex items-center justify-center mx-auto mb-2">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#6BD4B5" strokeWidth={2.5} className="w-5 h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
            <p className="text-sm text-[#4DAA7E] font-medium">已提交回顾</p>
            {!partnerReview && (
              <p className="text-xs text-[#6BD4B5] mt-1">等待对方提交回顾...</p>
            )}
          </div>
        )}

        {/* Partner's review */}
        {partnerReview && (
          <Card>
            <h3 className="text-sm font-semibold text-[#2D2A26] mb-3">TA 的回顾</h3>
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-1">
                <span className="text-[#6B6560]">评分：</span>
                {Array.from({ length: partnerReview.overall_score as number }).map((_, i) => (
                  <span key={i} className="text-sm">⭐</span>
                ))}
              </div>
              {(partnerReview.best_moments as string[])?.length > 0 && (
                <div>
                  <span className="text-[#6B6560]">最佳时刻：</span>
                  <span className="text-[#2D2A26]">{(partnerReview.best_moments as string[]).join('、')}</span>
                </div>
              )}
              {Boolean(partnerReview.one_liner) && (
                <div>
                  <span className="text-[#6B6560]">TA 说：</span>
                  <span className="text-[#2D2A26]">&ldquo;{String(partnerReview.one_liner)}&rdquo;</span>
                </div>
              )}
              {(partnerReview.photos as string[])?.length > 0 && (
                <div>
                  <span className="text-[#6B6560] block mb-1">TA 的照片：</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(partnerReview.photos as string[]).map((url, i) => (
                      <div key={i} className="aspect-square rounded-lg overflow-hidden bg-[#F5F0ED]">
                        <img src={url} alt="" className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
