'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';

interface ScheduleItem {
  time: string;
  activity: string;
  poi?: { name: string; address?: string; distance_km: number; rating: number; lng?: number; lat?: number };
  transport?: string;
  tags?: string[];
}

interface WeekendWeather {
  saturday: { condition: string; temp_high: number; temp_low: number };
  sunday: { condition: string; temp_high: number; temp_low: number };
}

interface Plan {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  schedule: ScheduleItem[];
  budget_min: number;
  budget_max: number;
  match_score_a: number;
  match_score_b: number;
  ai_reasoning: string;
}

interface VoteRecord {
  plan_id: string;
  user_id: string;
  vote: string;
}

const TYPE_CONFIG: Record<string, { emoji: string; label: string; color: string }> = {
  safe: { emoji: '🛡️', label: '安全牌', color: 'bg-[#E8F4FD] text-[#7EC8E3]' },
  explore: { emoji: '🧭', label: '探索牌', color: 'bg-[#E8FAF0] text-[#6BD4B5]' },
  surprise: { emoji: '🎁', label: '惊喜牌', color: 'bg-[#F0EBFA] text-[#B4A0E5]' },
};

const VOTE_LABELS: Record<string, { emoji: string; label: string }> = {
  love: { emoji: '❤️', label: '想去' },
  okay: { emoji: '🤔', label: '再想想' },
  pass: { emoji: '👋', label: '换一个' },
};

export default function HomePage() {
  const { token, user } = useAuth();
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [weeklyPlan, setWeeklyPlan] = useState<Record<string, unknown> | null>(null);
  const [myVotes, setMyVotes] = useState<VoteRecord[]>([]);
  const [partnerVotedCount, setPartnerVotedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [regeneratingPlanId, setRegeneratingPlanId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('weekend_us_regenerating_plan') || null;
    }
    return null;
  });
  const [weather, setWeather] = useState<WeekendWeather | null>(null);
  const [weatherCity, setWeatherCity] = useState('');
  const [userAName, setUserAName] = useState('');
  const [userBName, setUserBName] = useState('');
  const [preferencesComplete, setPreferencesComplete] = useState(true);
  const [genStep, setGenStep] = useState(0);
  const genTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [adminMode, setAdminMode] = useState(false);
  const [resetting, setResetting] = useState(false);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const GEN_MESSAGES = ['分析你们的偏好...', '搜索附近地点...', '查询周末天气...', '编排最佳方案...'];

  // Cycle generating messages
  useEffect(() => {
    if (generating) {
      setGenStep(0);
      genTimerRef.current = setInterval(() => {
        setGenStep(prev => (prev + 1) % GEN_MESSAGES.length);
      }, 3500);
    } else {
      if (genTimerRef.current) clearInterval(genTimerRef.current);
    }
    return () => { if (genTimerRef.current) clearInterval(genTimerRef.current); };
  }, [generating, GEN_MESSAGES.length]);

  const fetchPlans = useCallback(async () => {
    try {
      const res = await fetch('/api/plans/weekly/current', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.weekly_plan && data.plans?.length > 0) {
        setWeeklyPlan(data.weekly_plan);
        setPlans(data.plans);
        if (data.user_a) setUserAName(data.user_a.nickname || 'A');
        if (data.user_b) setUserBName(data.user_b.nickname || 'B');
        if (data.preferences_complete !== undefined) setPreferencesComplete(data.preferences_complete);
        // Plans arrived — clear generating flag
        sessionStorage.removeItem('weekend_us_generating');
        setGenerating(false);
      } else {
        // No plans yet — check if we were generating
        const flag = sessionStorage.getItem('weekend_us_generating');
        if (flag) {
          setGenerating(true);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token]);

  // Poll for plans while generating
  useEffect(() => {
    if (!generating || !token) return;
    const interval = setInterval(() => {
      fetchPlans();
    }, 3000);
    return () => clearInterval(interval);
  }, [generating, token, fetchPlans]);

  const fetchVoteStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/votes/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setMyVotes(data.my_votes || []);
      setPartnerVotedCount((data.partner_votes || []).length);
    } catch {
      // ignore
    }
  }, [token]);

  // Poll while a single plan is regenerating (handles remount after tab switch)
  useEffect(() => {
    if (!regeneratingPlanId || !token) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/plans/weekly/current', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (data.plans?.length > 0) {
          // If the old plan ID is gone, regeneration completed
          const oldPlanExists = data.plans.some((p: Plan) => p.id === regeneratingPlanId);
          if (!oldPlanExists) {
            setPlans(data.plans);
            setRegeneratingPlanId(null);
            sessionStorage.removeItem('weekend_us_regenerating_plan');
            fetchVoteStatus();
          }
        }
      } catch {
        // ignore
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [regeneratingPlanId, token, fetchVoteStatus]);

  // Fetch weather independently
  useEffect(() => {
    if (!token) return;
    fetch('/api/weather', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (data.weather) { setWeather(data.weather); setWeatherCity(data.city || ''); } })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (token) {
      // Check onboarding completion first (both users must complete)
      fetch('/api/onboarding/status', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(res => res.json())
        .then(data => {
          if (!data.both_complete) {
            router.replace('/onboarding');
            return;
          }
          // If sessionStorage flag exists, enter generating state immediately
          if (sessionStorage.getItem('weekend_us_generating')) {
            setGenerating(true);
          }
          fetchPlans();
          fetchVoteStatus();
        })
        .catch(() => {
          fetchPlans();
          fetchVoteStatus();
        });
    }
  }, [token, fetchPlans, fetchVoteStatus, router]);

  async function handleGenerate() {
    setGenerating(true);
    sessionStorage.setItem('weekend_us_generating', '1');
    try {
      const res = await fetch('/api/plans/generate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      if (data.weekly_plan && data.plans) {
        setWeeklyPlan(data.weekly_plan);
        // Parse schedule for each plan
        setPlans(data.plans.map((p: Record<string, unknown>) => ({
          ...p,
          schedule: typeof p.schedule === 'string' ? JSON.parse(p.schedule as string) : p.schedule,
        })));
      }
    } catch {
      // ignore
    } finally {
      sessionStorage.removeItem('weekend_us_generating');
      setGenerating(false);
    }
  }

  async function handleVote(planId: string, vote: string) {
    if (vote === 'pass') {
      return handleRegenerate(planId);
    }
    try {
      const res = await fetch('/api/votes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ plan_id: planId, vote }),
      });
      const data = await res.json();
      if (data.success) {
        setMyVotes(data.my_votes || []);
        // Refetch plans to pick up locked/negotiation status change
        await fetchPlans();
        await fetchVoteStatus();
      }
    } catch {
      // ignore
    }
  }

  async function handleRegenerate(planId: string) {
    setRegeneratingPlanId(planId);
    sessionStorage.setItem('weekend_us_regenerating_plan', planId);
    try {
      const res = await fetch('/api/plans/regenerate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ plan_id: planId }),
      });
      const data = await res.json();
      if (data.success && data.new_plan) {
        // Only replace the regenerated plan, keep others intact
        const newPlan = {
          ...data.new_plan,
          schedule: typeof data.new_plan.schedule === 'string' ? JSON.parse(data.new_plan.schedule) : data.new_plan.schedule,
        };
        setPlans(prev => prev.map(p => p.id === planId ? newPlan : p));
        // Remove only the old plan's vote, keep all other votes
        setMyVotes(prev => prev.filter(v => v.plan_id !== planId));
      }
    } catch {
      // ignore
    } finally {
      setRegeneratingPlanId(null);
      sessionStorage.removeItem('weekend_us_regenerating_plan');
    }
  }

  function getMyVote(planId: string): string | null {
    const v = myVotes.find(v => v.plan_id === planId);
    return v ? v.vote : null;
  }

  function handleHeroTap() {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 3) {
      tapCountRef.current = 0;
      setAdminMode(prev => !prev);
      return;
    }
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 600);
  }

  async function handleResetAndRegenerate() {
    if (!confirm('确定要删除本周所有方案并重新生成吗？')) return;
    setResetting(true);
    try {
      const res = await fetch('/api/plans/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        setPlans([]);
        setWeeklyPlan(null);
        setMyVotes([]);
        setPartnerVotedCount(0);
        setAdminMode(false);
        // Trigger generation
        await handleGenerate();
      }
    } catch {
      // ignore
    } finally {
      setResetting(false);
    }
  }

  // Loading
  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFF8F5]">
        <PageHeader title="首页" />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="w-10 h-10 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  // No plans yet — show generate CTA
  if (!weeklyPlan || plans.length === 0) {
    return (
      <div className="min-h-screen bg-[#FFF8F5]">
        <PageHeader title="首页" />
        <div className="flex flex-col items-center justify-center px-6 pt-24 animate-fade-up">
          <div className="w-24 h-24 bg-gradient-to-br from-[#FFF0EB] to-[#FFE0D6] rounded-full flex items-center justify-center mb-6">
            <span className="text-5xl">{generating ? '✨' : '🎯'}</span>
          </div>
          {generating ? (
            <>
              <h2 className="text-xl font-bold text-[#2D2A26] mb-2">方案生成中</h2>
              <div className="flex items-center gap-2 text-sm text-[#A8A29E] mb-2">
                <span className="w-4 h-4 border-2 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
                <span key={genStep} className="animate-fade-up">{GEN_MESSAGES[genStep]}</span>
              </div>
              <p className="text-xs text-[#D4CFC9]">大约需要 10-20 秒</p>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold text-[#2D2A26] mb-2">本周还没有方案</h2>
              <p className="text-sm text-[#A8A29E] text-center mb-8 leading-relaxed">
                AI 将根据你们的偏好生成 9 个差异化周末方案，
                <br />一起投票选出最想去的那个！
              </p>
              <Button
                onClick={handleGenerate}
                disabled={generating}
                className="w-full max-w-[280px]"
              >
                ✨ 生成本周方案
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  const weekLabel = weeklyPlan.week_label as string;
  const isLocked = weeklyPlan.status === 'locked';
  const isNegotiation = weeklyPlan.status === 'negotiation';
  const lockedPlanId = weeklyPlan.locked_plan_id as string | null;

  // Compute actual weekend dates from week label (e.g. "2026-W15")
  const weekendDates = (() => {
    const match = weekLabel.match(/(\d{4})-W(\d+)/);
    if (!match) return null;
    const year = parseInt(match[1]);
    const week = parseInt(match[2]);
    // ISO week: week 1 contains Jan 4. Calculate Monday of that week.
    const jan4 = new Date(year, 0, 4);
    const mondayOfWeek1 = new Date(jan4);
    mondayOfWeek1.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7));
    const targetMonday = new Date(mondayOfWeek1);
    targetMonday.setDate(mondayOfWeek1.getDate() + (week - 1) * 7);
    const sat = new Date(targetMonday);
    sat.setDate(targetMonday.getDate() + 5);
    const sun = new Date(targetMonday);
    sun.setDate(targetMonday.getDate() + 6);
    return { sat, sun };
  })();

  const formatDate = (d: Date) => `${d.getMonth() + 1}月${d.getDate()}日`;
  const formatWeekday = (d: Date) => ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];

  const WEATHER_ICON: Record<string, string> = {
    '晴': '☀️', '多云': '⛅', '阴': '☁️', '小雨': '🌦', '中雨': '🌧',
    '大雨': '🌧', '雷阵雨': '⛈', '雪': '🌨', '小雪': '🌨', '雾': '🌫',
  };
  const getWeatherIcon = (condition: string) => WEATHER_ICON[condition] || '🌤';

  return (
    <div className="min-h-screen bg-[#FFF8F5] bg-decor-page">
      <PageHeader title="首页" />
      <div className="px-4 py-4 space-y-4 stagger-children">
        {/* Weekend info card */}
        <div
          className="bg-gradient-to-br from-[#FF8A6B] via-[#FF7A7A] to-[#FF6B8A] hero-decor animate-gradient-shift rounded-2xl p-4 text-white"
          onClick={handleHeroTap}
        >
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs text-white/70 font-medium">
              本周末计划{weatherCity ? ` · ${weatherCity}` : ''}
            </p>
            {isLocked && (
              <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">🎉 已锁定</span>
            )}
            {isNegotiation && (
              <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">💬 协商中</span>
            )}
          </div>

          {/* Date + Weather */}
          {weekendDates && (
            <div className="flex gap-2 mb-3">
              <div className="flex-1 bg-white/15 rounded-xl px-3 py-2.5">
                <p className="text-xs text-white/60 mb-0.5">周{formatWeekday(weekendDates.sat)}</p>
                <p className="text-sm font-semibold">{formatDate(weekendDates.sat)}</p>
                {weather?.saturday && (
                  <p className="text-xs text-white/80 mt-0.5">
                    {getWeatherIcon(weather.saturday.condition)} {weather.saturday.condition} {weather.saturday.temp_low}°-{weather.saturday.temp_high}°
                  </p>
                )}
              </div>
              <div className="flex-1 bg-white/15 rounded-xl px-3 py-2.5">
                <p className="text-xs text-white/60 mb-0.5">周{formatWeekday(weekendDates.sun)}</p>
                <p className="text-sm font-semibold">{formatDate(weekendDates.sun)}</p>
                {weather?.sunday && (
                  <p className="text-xs text-white/80 mt-0.5">
                    {getWeatherIcon(weather.sunday.condition)} {weather.sunday.condition} {weather.sunday.temp_low}°-{weather.sunday.temp_high}°
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Vote progress */}
          <div className="flex items-center gap-3">
            <div className="flex-1 bg-white/15 rounded-full h-1.5">
              <div
                className="h-full bg-white rounded-full transition-all"
                style={{ width: `${plans.length ? (myVotes.length / plans.length) * 100 : 0}%` }}
              />
            </div>
            <span className="text-xs text-white/70 shrink-0">我 {myVotes.length}/{plans.length}</span>
            <span className="w-px h-3 bg-white/20" />
            <span className="text-xs text-white/70 shrink-0">TA {partnerVotedCount}/{plans.length}</span>
          </div>

          {/* Locked actions */}
          {isLocked && (
            <button
              onClick={() => router.push(`/review?id=${weeklyPlan.id}`)}
              className="mt-3 w-full bg-white/20 rounded-xl py-2 text-xs font-medium text-white active:bg-white/30 transition-colors"
            >
              写周末回顾 →
            </button>
          )}
          {isNegotiation && (
            <button
              onClick={() => router.push('/negotiate')}
              className="mt-3 w-full bg-white/20 rounded-xl py-2.5 flex items-center justify-center gap-2 active:bg-white/30 transition-colors"
            >
              <span className="text-sm">💬</span>
              <span className="text-xs font-medium text-white">进入 AI 调解</span>
            </button>
          )}
        </div>

        {/* Admin panel */}
        {adminMode && (
          <div className="bg-[#2D2A26] rounded-2xl p-4 text-white">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-sm">⚙️</span>
                <span className="text-xs font-semibold">管理员模式</span>
              </div>
              <button
                onClick={() => setAdminMode(false)}
                className="text-xs text-white/50 active:text-white/80"
              >
                关闭
              </button>
            </div>
            <button
              onClick={handleResetAndRegenerate}
              disabled={resetting || generating}
              className="w-full bg-[#FF8A6B] text-white text-sm font-medium py-2.5 rounded-xl active:opacity-80 transition-opacity disabled:opacity-50"
            >
              {resetting || generating ? '重新生成中...' : '🔄 删除本周方案并重新生成'}
            </button>
          </div>
        )}

        {/* Plan cards */}
        {plans.map((plan) => {
          const cfg = TYPE_CONFIG[plan.type] || TYPE_CONFIG.safe;
          const myVote = getMyVote(plan.id);
          const isWinner = lockedPlanId === plan.id;
          const isPlanRegenerating = regeneratingPlanId === plan.id;
          const activities = Array.isArray(plan.schedule) ? plan.schedule : [];

          return (
            <Card
              key={plan.id}
              className={`relative ${isWinner ? 'ring-2 ring-[#6BD4B5]' : ''}`}
              onClick={() => !isPlanRegenerating && router.push(`/plan/${plan.id}`)}
            >
              {isWinner && (
                <div className="absolute -top-2 -right-2 bg-[#6BD4B5] text-white text-xs px-2 py-0.5 rounded-full font-medium">
                  本周之选
                </div>
              )}

              {/* Type badge */}
              <div className="flex items-center gap-2 mb-3">
                <span className="text-lg">{cfg.emoji}</span>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${cfg.color}`}>
                  {cfg.label}
                </span>
                {!isPlanRegenerating && (
                  <div className="ml-auto flex gap-1 text-xs text-[#A8A29E]">
                    {preferencesComplete ? (
                      <>
                        <span>{userAName} {plan.match_score_a}%</span>
                        <span>/</span>
                        <span>{userBName} {plan.match_score_b}%</span>
                      </>
                    ) : (
                      <span className="text-[#D4CFC9]">待测评</span>
                    )}
                  </div>
                )}
              </div>

              {isPlanRegenerating ? (
                /* Regenerating state */
                <div className="flex flex-col items-center justify-center py-8">
                  <div className="w-8 h-8 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin mb-3" />
                  <p className="text-sm font-medium text-[#2D2A26] mb-1">方案替换中</p>
                  <p className="text-xs text-[#A8A29E]">AI 正在为你重新推荐...</p>
                </div>
              ) : (
                <>
                  {/* Title */}
                  <h3 className="text-base font-semibold text-[#2D2A26] mb-1">{plan.title}</h3>
                  <p className="text-sm text-[#6B6560] mb-3">{plan.subtitle}</p>

                  {/* Activity preview */}
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {activities.slice(0, 3).map((item, i) => (
                      <span key={i} className="text-xs bg-[#FFF8F5] px-2 py-0.5 rounded-full text-[#6B6560]">
                        {item.poi?.name || item.activity}
                      </span>
                    ))}
                    {activities.length > 3 && (
                      <span className="text-xs text-[#A8A29E]">+{activities.length - 3}</span>
                    )}
                  </div>

                  {/* Meta info */}
                  <div className="flex items-center gap-3 text-xs text-[#A8A29E] mb-3">
                    <span>💰 ¥{plan.budget_min}-{plan.budget_max}</span>
                    <span>📍 {activities.length} 个地点</span>
                  </div>

                  {/* Vote buttons */}
                  <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                    {(['love', 'okay', 'pass'] as const).map((v) => {
                      const label = VOTE_LABELS[v];
                      const isActive = myVote === v;
                      return (
                        <button
                          key={v}
                          onClick={() => handleVote(plan.id, v)}
                          className={`flex-1 h-10 rounded-lg text-sm font-medium transition-all ${
                            isActive
                            ? v === 'love'
                              ? 'bg-[#FF8A6B] text-white'
                              : v === 'okay'
                              ? 'bg-[#FFB88C] text-white'
                              : 'bg-[#A8A29E] text-white'
                            : 'bg-[#F5F0ED] text-[#6B6560] active:bg-[#EDE8E4]'
                          }`}
                        >
                          {`${label.emoji} ${label.label}`}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
