'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import MapModal from '@/components/ui/MapModal';

interface ScheduleItem {
  time: string;
  activity: string;
  poi?: { name: string; address?: string; distance_km: number; rating: number; lng?: number; lat?: number };
  transport?: string;
  tags?: string[];
}

interface Plan {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  schedule: {
    saturday: ScheduleItem[];
    sunday: ScheduleItem[];
  };
  budget_min: number;
  budget_max: number;
  weather: {
    saturday: { condition: string; temp_high: number; temp_low: number };
    sunday: { condition: string; temp_high: number; temp_low: number };
  };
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

const VOTE_OPTIONS = [
  { key: 'love', emoji: '❤️', label: '想去', activeClass: 'bg-[#FF8A6B] text-white' },
  { key: 'okay', emoji: '🤔', label: '再想想', activeClass: 'bg-[#FFB88C] text-white' },
  { key: 'pass', emoji: '👋', label: '换一个', activeClass: 'bg-[#A8A29E] text-white' },
];

function parseTimeRange(timeStr: string): { start: number; end: number } | null {
  const match = timeStr.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return {
    start: parseInt(match[1]) * 60 + parseInt(match[2]),
    end: parseInt(match[3]) * 60 + parseInt(match[4]),
  };
}

function getCurrentMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function isWeekend(): { isWeekend: boolean; day: 'saturday' | 'sunday' | null } {
  const d = new Date().getDay();
  if (d === 6) return { isWeekend: true, day: 'saturday' };
  if (d === 0) return { isWeekend: true, day: 'sunday' };
  return { isWeekend: false, day: null };
}

export default function PlanDetailPage() {
  const { token, user, couple } = useAuth();
  const params = useParams();
  const router = useRouter();
  const planId = params.id as string;

  const [plan, setPlan] = useState<Plan | null>(null);
  const [userAName, setUserAName] = useState('');
  const [userBName, setUserBName] = useState('');
  const [votes, setVotes] = useState<VoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [preferencesComplete, setPreferencesComplete] = useState(true);
  const [mapPoi, setMapPoi] = useState<{
    name: string;
    address?: string;
    lng?: number;
    lat?: number;
    distance_km?: number;
    rating?: number;
  } | null>(null);
  const [wishlistNames, setWishlistNames] = useState<Set<string>>(new Set());
  const [togglingWish, setTogglingWish] = useState<string | null>(null);

  // Live trip mode state
  const [weeklyPlanStatus, setWeeklyPlanStatus] = useState<string>('');
  const [lockedPlanId, setLockedPlanId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(getCurrentMinutes());
  const [completedItems, setCompletedItems] = useState<Record<string, boolean>>({});

  const fetchPlan = useCallback(async () => {
    try {
      const res = await fetch(`/api/plans/${planId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.plan) {
        setPlan(data.plan);
        setUserAName(data.user_a?.nickname || 'A');
        setUserBName(data.user_b?.nickname || 'B');
        setVotes(data.votes || []);
        if (data.preferences_complete !== undefined) setPreferencesComplete(data.preferences_complete);
        if (data.weekly_plan_status) setWeeklyPlanStatus(data.weekly_plan_status);
        if (data.locked_plan_id) setLockedPlanId(data.locked_plan_id);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token, planId]);

  useEffect(() => {
    if (token && planId) fetchPlan();
  }, [token, planId, fetchPlan]);

  // Fetch wishlist to know which POIs are already saved
  useEffect(() => {
    if (!token) return;
    fetch('/api/wishlist', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        const names = new Set<string>((data.items || []).map((i: { poi_name: string }) => i.poi_name));
        setWishlistNames(names);
      })
      .catch(() => {});
  }, [token]);

  // Load completed items from localStorage
  useEffect(() => {
    if (!planId) return;
    const weekend = isWeekend();
    if (!weekend.day) return;
    const key = `live_trip_${planId}_${weekend.day}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) setCompletedItems(JSON.parse(saved));
    } catch { /* ignore */ }
  }, [planId]);

  // Auto-refresh current time every 60s for live mode
  const isLive = weeklyPlanStatus === 'locked' && lockedPlanId === planId && isWeekend().isWeekend;

  useEffect(() => {
    if (!isLive) return;
    const timer = setInterval(() => setCurrentTime(getCurrentMinutes()), 60000);
    return () => clearInterval(timer);
  }, [isLive]);

  function toggleComplete(dayKey: string, index: number) {
    const itemKey = `${dayKey}_${index}`;
    setCompletedItems(prev => {
      const next = { ...prev, [itemKey]: !prev[itemKey] };
      // Save to localStorage
      try {
        const weekend = isWeekend();
        if (weekend.day) {
          localStorage.setItem(`live_trip_${planId}_${weekend.day}`, JSON.stringify(next));
        }
      } catch { /* ignore */ }
      return next;
    });
  }

  async function toggleWishlist(poi: ScheduleItem['poi']) {
    if (!poi || togglingWish) return;
    setTogglingWish(poi.name);
    try {
      if (wishlistNames.has(poi.name)) {
        const res = await fetch('/api/wishlist', { headers: { Authorization: `Bearer ${token}` } });
        const data = await res.json();
        const item = (data.items || []).find((i: { poi_name: string }) => i.poi_name === poi.name);
        if (item) {
          await fetch('/api/wishlist', {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: item.id }),
          });
          setWishlistNames(prev => { const next = new Set(prev); next.delete(poi.name); return next; });
        }
      } else {
        const res = await fetch('/api/wishlist', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            poi_name: poi.name,
            poi_address: poi.address || null,
            poi_lng: poi.lng || null,
            poi_lat: poi.lat || null,
            poi_rating: poi.rating || null,
          }),
        });
        const data = await res.json();
        if (data.success) {
          setWishlistNames(prev => new Set(prev).add(poi.name));
        }
      }
    } catch {
      // ignore
    } finally {
      setTogglingWish(null);
    }
  }

  async function handleVote(vote: string) {
    if (vote === 'pass') {
      return handleRegenerate();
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
        fetchPlan();
      }
    } catch {
      // ignore
    }
  }

  async function handleRegenerate() {
    setRegenerating(true);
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
        router.replace(`/plan/${data.new_plan.id}`);
      }
    } catch {
      // ignore
    } finally {
      setRegenerating(false);
    }
  }

  const myVote = votes.find(v => v.user_id === user?.id)?.vote || null;

  const coupleCity = useMemo(() => {
    const addr = (couple as unknown as Record<string, unknown>)?.address as string;
    if (addr) {
      const match = addr.match(/^(.{2,4}[市省区])/);
      return match ? match[1] : addr.slice(0, 4);
    }
    return user?.city || '';
  }, [couple, user?.city]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFFDFB]">
        <PageHeader title="方案详情" showBack />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="w-10 h-10 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="min-h-screen bg-[#FFFDFB]">
        <PageHeader title="方案详情" showBack />
        <div className="flex items-center justify-center h-[60vh]">
          <p className="text-sm text-[#A8A29E]">方案不存在</p>
        </div>
      </div>
    );
  }

  const cfg = TYPE_CONFIG[plan.type] || TYPE_CONFIG.safe;
  const weekend = isWeekend();
  const todayKey = weekend.day;
  const todayItems = todayKey ? (plan.schedule?.[todayKey] || []) : [];
  const todayCompleted = todayKey ? todayItems.filter((_, i) => completedItems[`${todayKey}_${i}`]).length : 0;

  return (
    <div className="min-h-screen bg-[#FFFDFB] pb-24">
      <PageHeader title={isLive ? '实时行程' : '方案详情'} showBack />

      <div className="px-4 py-4 animate-fade-up">
        {/* Live mode progress bar */}
        {isLive && todayKey && todayItems.length > 0 && (
          <div className="mb-5 bg-gradient-to-r from-[#FFF0EB] to-[#FFE8DE] rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-[#2D2A26]">
                {todayKey === 'saturday' ? '周六' : '周日'}行程进度
              </span>
              <span className="text-sm font-bold text-[#FF8A6B]">{todayCompleted}/{todayItems.length}</span>
            </div>
            <div className="h-2 bg-[#FFD4C7] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#FF8A6B] rounded-full transition-all duration-500"
                style={{ width: `${todayItems.length > 0 ? (todayCompleted / todayItems.length) * 100 : 0}%` }}
              />
            </div>
            {todayCompleted === todayItems.length && todayItems.length > 0 && (
              <p className="text-xs text-[#FF8A6B] mt-2 text-center font-medium">
                今日行程全部完成！享受美好的周末吧 ~
              </p>
            )}
          </div>
        )}

        {/* Header */}
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xl">{cfg.emoji}</span>
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${cfg.color}`}>
              {cfg.label}
            </span>
            {isLive && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[#FF8A6B] text-white animate-pulse">
                进行中
              </span>
            )}
          </div>
          <h2 className="text-xl font-bold text-[#2D2A26] mb-1">{plan.title}</h2>
          <p className="text-sm text-[#6B6560]">{plan.subtitle}</p>
        </div>

        {/* AI Reasoning */}
        <div className="relative bg-gradient-to-r from-[#FFF8F0] to-[#FFF5EB] rounded-2xl p-4 mb-5 overflow-hidden">
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[#FFB88C] to-[#FFD4C7] rounded-l-2xl" />
          <div className="flex items-center gap-2 mb-2 ml-1">
            <span className="text-base">🤖</span>
            <span className="text-sm font-semibold text-[#2D2A26]">AI 推荐理由</span>
          </div>
          <p className="text-sm text-[#6B6560] leading-relaxed ml-1">{plan.ai_reasoning}</p>
        </div>

        {/* Match scores */}
        {preferencesComplete ? (
          <div className="flex gap-3 mb-5">
            <div className="flex-1 bg-[#FFF0EB] rounded-xl p-3 text-center">
              <p className="text-xs text-[#6B6560] mb-1">{userAName} 匹配</p>
              <div className="flex items-center justify-center gap-1.5">
                <svg className="w-8 h-8 -rotate-90" viewBox="0 0 36 36">
                  <circle cx="18" cy="18" r="14" fill="none" stroke="#FFD4C7" strokeWidth="3" />
                  <circle cx="18" cy="18" r="14" fill="none" stroke="#FF8A6B" strokeWidth="3"
                    strokeDasharray={`${plan.match_score_a * 0.88} 88`} strokeLinecap="round" />
                </svg>
                <span className="text-xl font-bold text-[#FF8A6B]">{plan.match_score_a}%</span>
              </div>
            </div>
            <div className="flex-1 bg-[#E8F4FD] rounded-xl p-3 text-center">
              <p className="text-xs text-[#6B6560] mb-1">{userBName} 匹配</p>
              <div className="flex items-center justify-center gap-1.5">
                <svg className="w-8 h-8 -rotate-90" viewBox="0 0 36 36">
                  <circle cx="18" cy="18" r="14" fill="none" stroke="#C7E8F5" strokeWidth="3" />
                  <circle cx="18" cy="18" r="14" fill="none" stroke="#7EC8E3" strokeWidth="3"
                    strokeDasharray={`${plan.match_score_b * 0.88} 88`} strokeLinecap="round" />
                </svg>
                <span className="text-xl font-bold text-[#7EC8E3]">{plan.match_score_b}%</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex gap-3 mb-5">
            <div className="flex-1 bg-[#F5F0ED] rounded-xl p-3 text-center">
              <p className="text-xs text-[#A8A29E] mb-1">匹配度</p>
              <p className="text-sm text-[#D4CFC9]">双方完成测评后显示</p>
            </div>
          </div>
        )}

        {/* Budget & Weather */}
        <div className="flex gap-3 mb-5">
          <div className="flex-1 bg-[#F5F0ED] rounded-xl p-3">
            <p className="text-xs text-[#A8A29E] mb-1">预算</p>
            <p className="text-sm font-semibold text-[#2D2A26]">¥{plan.budget_min} - {plan.budget_max}</p>
          </div>
          {plan.weather?.saturday && (
            <div className="flex-1 bg-[#F5F0ED] rounded-xl p-3">
              <p className="text-xs text-[#A8A29E] mb-1">周六天气</p>
              <p className="text-sm font-semibold text-[#2D2A26]">
                {plan.weather.saturday.condition} {plan.weather.saturday.temp_low}°-{plan.weather.saturday.temp_high}°
              </p>
            </div>
          )}
          {plan.weather?.sunday && (
            <div className="flex-1 bg-[#F5F0ED] rounded-xl p-3">
              <p className="text-xs text-[#A8A29E] mb-1">周日天气</p>
              <p className="text-sm font-semibold text-[#2D2A26]">
                {plan.weather.sunday.condition} {plan.weather.sunday.temp_low}°-{plan.weather.sunday.temp_high}°
              </p>
            </div>
          )}
        </div>

        {/* Saturday Timeline */}
        {isLive && todayKey === 'saturday' ? (
          <LiveTimelineSection
            label="周六"
            emoji="📅"
            dayKey="saturday"
            items={plan.schedule?.saturday || []}
            currentTime={currentTime}
            completedItems={completedItems}
            onToggleComplete={(i) => toggleComplete('saturday', i)}
            onPoiClick={setMapPoi}
            hasCar={couple?.has_car}
            wishlistNames={wishlistNames}
            onToggleWishlist={toggleWishlist}
            togglingWish={togglingWish}
          />
        ) : (
          <TimelineSection
            label="周六"
            emoji="📅"
            items={plan.schedule?.saturday || []}
            onPoiClick={setMapPoi}
            hasCar={couple?.has_car}
            wishlistNames={wishlistNames}
            onToggleWishlist={toggleWishlist}
            togglingWish={togglingWish}
          />
        )}

        {/* Sunday Timeline */}
        {isLive && todayKey === 'sunday' ? (
          <LiveTimelineSection
            label="周日"
            emoji="🌤"
            dayKey="sunday"
            items={plan.schedule?.sunday || []}
            currentTime={currentTime}
            completedItems={completedItems}
            onToggleComplete={(i) => toggleComplete('sunday', i)}
            onPoiClick={setMapPoi}
            hasCar={couple?.has_car}
            wishlistNames={wishlistNames}
            onToggleWishlist={toggleWishlist}
            togglingWish={togglingWish}
          />
        ) : (
          <TimelineSection
            label="周日"
            emoji="🌤"
            items={plan.schedule?.sunday || []}
            onPoiClick={setMapPoi}
            hasCar={couple?.has_car}
            wishlistNames={wishlistNames}
            onToggleWishlist={toggleWishlist}
            togglingWish={togglingWish}
          />
        )}

        {/* Vote status */}
        {votes.length > 0 && (
          <div className="mt-5 bg-[#F5F0ED] rounded-2xl p-4">
            <p className="text-xs text-[#A8A29E] mb-2">投票情况</p>
            <div className="space-y-2">
              {votes.map((v) => {
                const voter = v.user_id === user?.id ? '我' : '对方';
                const voteLabel = VOTE_OPTIONS.find(o => o.key === v.vote);
                return (
                  <div key={v.user_id} className="flex items-center justify-between text-sm">
                    <span className="text-[#6B6560]">{voter}</span>
                    <span className="text-[#6B6560]">{voteLabel?.emoji} {voteLabel?.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Fixed bottom vote bar — hide in live mode */}
      {!isLive && (
        <div className="fixed bottom-0 left-0 right-0 bg-[#FFFDFB] border-t border-[rgba(255,138,107,0.06)] px-4 py-3 pb-safe max-w-[430px] mx-auto">
          <div className="flex gap-2">
            {VOTE_OPTIONS.map((opt) => {
              const isActive = myVote === opt.key;
              const isRegenerating = regenerating && opt.key === 'pass';
              return (
                <button
                  key={opt.key}
                  onClick={() => handleVote(opt.key)}
                  disabled={regenerating}
                  className={`flex-1 h-11 rounded-xl text-sm font-medium transition-colors ${
                    isRegenerating
                      ? 'bg-[#D4CFC9] text-white cursor-wait'
                      : isActive ? opt.activeClass : 'bg-[#F5F0ED] text-[#6B6560] active:bg-[#EDE8E4]'
                  } ${regenerating ? 'opacity-50' : ''}`}
                >
                  {isRegenerating ? '替换中...' : `${opt.emoji} ${opt.label}`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Map Modal */}
      {mapPoi && (
        <MapModal
          name={mapPoi.name}
          address={mapPoi.address}
          lng={mapPoi.lng}
          lat={mapPoi.lat}
          distance_km={mapPoi.distance_km}
          rating={mapPoi.rating}
          city={coupleCity}
          onClose={() => setMapPoi(null)}
        />
      )}
    </div>
  );
}

// ============ Live Timeline Section ============

function LiveTimelineSection({ label, emoji, dayKey, items, currentTime, completedItems, onToggleComplete, onPoiClick, hasCar, wishlistNames, onToggleWishlist, togglingWish }: {
  label: string;
  emoji: string;
  dayKey: string;
  items: ScheduleItem[];
  currentTime: number;
  completedItems: Record<string, boolean>;
  onToggleComplete: (index: number) => void;
  onPoiClick: (poi: { name: string; address?: string; lng?: number; lat?: number; distance_km?: number; rating?: number }) => void;
  hasCar?: boolean;
  wishlistNames: Set<string>;
  onToggleWishlist: (poi: ScheduleItem['poi']) => void;
  togglingWish: string | null;
}) {
  if (items.length === 0) return null;

  return (
    <div className="mb-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-base">{emoji}</span>
        <span className="text-sm font-semibold text-[#2D2A26]">{label}</span>
        <span className="text-xs text-[#FF8A6B] font-medium">(实时模式)</span>
      </div>
      <div className="space-y-3 ml-1">
        {items.map((item, i) => {
          const itemKey = `${dayKey}_${i}`;
          const isDone = completedItems[itemKey] || false;
          const timeRange = parseTimeRange(item.time);
          const isCurrent = !isDone && timeRange && currentTime >= timeRange.start && currentTime <= timeRange.end;
          const isPast = !isDone && timeRange && currentTime > timeRange.end;

          // Determine status
          let status: 'done' | 'current' | 'upcoming' = 'upcoming';
          if (isDone) status = 'done';
          else if (isCurrent) status = 'current';
          else if (isPast) status = 'current'; // Past but not done — highlight as actionable

          return (
            <div key={i} className={`flex gap-3 transition-opacity ${status === 'done' ? 'opacity-60' : ''}`}>
              {/* Timeline dot + line */}
              <div className="flex flex-col items-center">
                <div className={`w-3 h-3 rounded-full mt-1.5 shrink-0 transition-colors ${
                  status === 'done' ? 'bg-green-400' :
                  status === 'current' ? 'bg-[#FF8A6B] ring-4 ring-[#FFE8DE]' :
                  'bg-[#D4CFC9]'
                }`} />
                {i < items.length - 1 && (
                  <div className={`w-px flex-1 mt-1 ${status === 'done' ? 'bg-green-300' : 'bg-[#FFD4C7]'}`} />
                )}
              </div>

              {/* Activity card */}
              <div className={`flex-1 rounded-xl p-3 mb-1 transition-colors ${
                status === 'current' ? 'bg-[#FFF0EB] border-l-4 border-[#FF8A6B]' :
                status === 'done' ? 'bg-[#F0FAF0]' :
                'bg-[#F5F0ED]'
              }`}>
                {item.transport && (
                  <div className="flex items-center gap-1.5 mb-2 -mt-0.5">
                    <span className="text-xs">{hasCar ? '🚗' : '🚇'}</span>
                    <span className="text-xs text-[#A8A29E]">{item.transport}</span>
                  </div>
                )}
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-[#A8A29E]">{item.time}</span>
                  {status === 'current' && (
                    <span className="text-[10px] font-medium text-[#FF8A6B] bg-[#FFE8DE] px-1.5 py-0.5 rounded-full">
                      当前
                    </span>
                  )}
                  {status === 'done' && (
                    <span className="text-[10px] font-medium text-green-600 bg-green-100 px-1.5 py-0.5 rounded-full">
                      已完成
                    </span>
                  )}
                </div>
                <p className={`text-sm font-medium mb-1 ${status === 'done' ? 'text-[#A8A29E] line-through' : 'text-[#2D2A26]'}`}>
                  {item.activity}
                </p>

                {/* POI info */}
                {item.poi && (
                  <div className="flex items-start gap-1">
                    <button
                      className="flex-1 text-left text-xs text-[#A8A29E] mb-1 space-y-0.5 rounded-lg -mx-1 px-1 py-1 active:bg-[#EDE8E4] transition-colors"
                      onClick={() => onPoiClick({
                        name: item.poi!.name,
                        address: item.poi!.address,
                        lng: item.poi!.lng,
                        lat: item.poi!.lat,
                        distance_km: item.poi!.distance_km,
                        rating: item.poi!.rating,
                      })}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[#FF8A6B] font-medium">📍 {item.poi.name}</span>
                        <span>{item.poi.distance_km}km</span>
                        {item.poi.rating > 0 && <span>⭐ {item.poi.rating}</span>}
                      </div>
                      {item.poi.address && (
                        <div className="text-[#D4CFC9] pl-5">{item.poi.address}</div>
                      )}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); onToggleWishlist(item.poi); }}
                      disabled={togglingWish === item.poi.name}
                      className="shrink-0 mt-1 p-1 active:scale-125 transition-transform"
                    >
                      <span className={`text-base ${togglingWish === item.poi.name ? 'opacity-50' : ''}`}>
                        {wishlistNames.has(item.poi.name) ? '❤️' : '🤍'}
                      </span>
                    </button>
                  </div>
                )}

                {/* Action buttons for live mode */}
                <div className="flex items-center gap-2 mt-2">
                  {/* Navigation button */}
                  {item.poi?.lng && item.poi?.lat && status !== 'done' && (
                    <a
                      href={`https://uri.amap.com/navigation?to=${item.poi.lng},${item.poi.lat},${encodeURIComponent(item.poi.name)}&mode=${hasCar ? 'car' : 'bus'}&coordinate=gaode`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-xs font-medium text-white bg-[#4A90D9] px-3 py-1.5 rounded-lg active:opacity-80"
                    >
                      🧭 导航
                    </a>
                  )}
                  {/* Complete / undo button */}
                  <button
                    onClick={() => onToggleComplete(i)}
                    className={`flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg active:opacity-80 ${
                      isDone
                        ? 'text-[#A8A29E] bg-[#F5F0ED]'
                        : 'text-white bg-green-500'
                    }`}
                  >
                    {isDone ? '↩ 撤销' : '✓ 完成'}
                  </button>
                </div>

                {item.tags && item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {item.tags.map((tag) => (
                      <span key={tag} className="text-xs bg-[#FFFDFB] px-1.5 py-0.5 rounded text-[#A8A29E]">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============ Normal Timeline Section ============

function TimelineSection({ label, emoji, items, onPoiClick, hasCar, wishlistNames, onToggleWishlist, togglingWish }: {
  label: string;
  emoji: string;
  items: ScheduleItem[];
  onPoiClick: (poi: { name: string; address?: string; lng?: number; lat?: number; distance_km?: number; rating?: number }) => void;
  hasCar?: boolean;
  wishlistNames: Set<string>;
  onToggleWishlist: (poi: ScheduleItem['poi']) => void;
  togglingWish: string | null;
}) {
  if (items.length === 0) return null;

  return (
    <div className="mb-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-base">{emoji}</span>
        <span className="text-sm font-semibold text-[#2D2A26]">{label}</span>
      </div>
      <div className="space-y-3 ml-1">
        {items.map((item, i) => (
          <div key={i} className="flex gap-3">
            {/* Timeline dot + line */}
            <div className="flex flex-col items-center">
              <div className="w-3 h-3 rounded-full bg-[#FF8A6B] mt-1.5 shrink-0" />
              {i < items.length - 1 && <div className="w-px flex-1 bg-[#FFD4C7] mt-1" />}
            </div>

            {/* Activity card */}
            <div className="flex-1 bg-[#F5F0ED] rounded-xl p-3 mb-1">
              {item.transport && (
                <div className="flex items-center gap-1.5 mb-2 -mt-0.5">
                  <span className="text-xs">{hasCar ? '🚗' : '🚇'}</span>
                  <span className="text-xs text-[#A8A29E]">{item.transport}</span>
                </div>
              )}
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-[#A8A29E]">{item.time}</span>
              </div>
              <p className="text-sm font-medium text-[#2D2A26] mb-1">{item.activity}</p>
              {item.poi && (
                <div className="flex items-start gap-1">
                  <button
                    className="flex-1 text-left text-xs text-[#A8A29E] mb-1 space-y-0.5 rounded-lg -mx-1 px-1 py-1 active:bg-[#EDE8E4] transition-colors"
                    onClick={() => onPoiClick({
                      name: item.poi!.name,
                      address: item.poi!.address,
                      lng: item.poi!.lng,
                      lat: item.poi!.lat,
                      distance_km: item.poi!.distance_km,
                      rating: item.poi!.rating,
                    })}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[#FF8A6B] font-medium">📍 {item.poi.name}</span>
                      <span>{item.poi.distance_km}km</span>
                      {item.poi.rating > 0 && <span>⭐ {item.poi.rating}</span>}
                    </div>
                    {item.poi.address && (
                      <div className="text-[#D4CFC9] pl-5">{item.poi.address}</div>
                    )}
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); onToggleWishlist(item.poi); }}
                    disabled={togglingWish === item.poi.name}
                    className="shrink-0 mt-1 p-1 active:scale-125 transition-transform"
                  >
                    <span className={`text-base ${togglingWish === item.poi.name ? 'opacity-50' : ''}`}>
                      {wishlistNames.has(item.poi.name) ? '❤️' : '🤍'}
                    </span>
                  </button>
                </div>
              )}
              {item.tags && item.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {item.tags.map((tag) => (
                    <span key={tag} className="text-xs bg-[#FFFDFB] px-1.5 py-0.5 rounded text-[#A8A29E]">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
