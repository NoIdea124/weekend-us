'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@/components/ui/Button';

interface Props {
  onComplete: () => void;
}

const PUSH_DAY_OPTIONS = [
  { value: 'tuesday', label: '周二晚' },
  { value: 'wednesday', label: '周三晚' },
  { value: 'thursday', label: '周四晚' },
];

export default function BasicSettings({ onComplete }: Props) {
  const { token, couple, refreshCouple } = useAuth();
  const isUserB = !!couple; // User B already has couple when entering onboarding
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [budgetMin, setBudgetMin] = useState(300);
  const [budgetMax, setBudgetMax] = useState(500);
  const [radius, setRadius] = useState(10);
  const [pushDay, setPushDay] = useState('wednesday');
  const [hasCar, setHasCar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // For User B: fetch existing couple settings (set by User A)
  useEffect(() => {
    if (!token) return;
    async function fetchExisting() {
      try {
        const res = await fetch('/api/couple/profile', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.couple) {
            const c = data.couple;
            if (c.address) setAddress(c.address);
            if (c.budget_min) setBudgetMin(c.budget_min);
            if (c.budget_max) setBudgetMax(c.budget_max);
            if (c.radius_km) setRadius(c.radius_km);
            if (c.push_day) setPushDay(c.push_day);
            if (c.has_car) setHasCar(!!c.has_car);
          }
          // Also fetch user city
          const meRes = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (meRes.ok) {
            const meData = await meRes.json();
            if (meData.user?.city) setCity(meData.user.city);
          }
        }
      } catch {
        // ignore
      } finally {
        setLoaded(true);
      }
    }
    fetchExisting();
  }, [token]);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      // Update user city
      if (city.trim()) {
        await fetch('/api/auth/update', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ city: city.trim() }),
        });
      }

      // Update couple settings
      await fetch('/api/couple/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          address: address.trim() || null,
          budget_min: budgetMin,
          budget_max: budgetMax,
          radius_km: radius,
          push_day: pushDay,
          has_car: hasCar ? 1 : 0,
        }),
      });

      await refreshCouple();
      onComplete();
    } catch {
      // silent
    } finally {
      setSubmitting(false);
    }
  };

  if (!loaded) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-8 h-8 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen px-6 pt-12 pb-8">
      <div className="mb-6">
        <p className="text-3xl mb-2">⚙️</p>
        <h2 className="text-xl font-bold text-[#2D2A26] mb-1">基础设置</h2>
        {isUserB ? (
          <p className="text-sm text-[#6B6560]">你的另一半已设置了以下偏好，你可以查看并修改</p>
        ) : (
          <p className="text-sm text-[#6B6560]">最后一步，告诉我们你们的偏好</p>
        )}
      </div>

      <div className="flex-1 space-y-5">
        {/* City */}
        <div>
          <label className="text-sm font-medium text-[#2D2A26] mb-1.5 block">所在城市</label>
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="例如：北京"
            className="w-full h-11 px-3 border border-[#EDE8E4] rounded-xl text-sm focus:outline-none focus:border-[#FFB88C]"
          />
        </div>

        {/* Budget */}
        <div>
          <label className="text-sm font-medium text-[#2D2A26] mb-1.5 block">
            周末预算 <span className="text-[#FF8A6B] font-normal">¥{budgetMin} - ¥{budgetMax}</span>
          </label>
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#A8A29E] w-6">低</span>
              <input
                type="range"
                min={0}
                max={2000}
                step={50}
                value={budgetMin}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setBudgetMin(v);
                  if (v > budgetMax) setBudgetMax(v);
                }}
                className="flex-1 accent-[#FF8A6B]"
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#A8A29E] w-6">高</span>
              <input
                type="range"
                min={0}
                max={2000}
                step={50}
                value={budgetMax}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setBudgetMax(v);
                  if (v < budgetMin) setBudgetMin(v);
                }}
                className="flex-1 accent-[#FF8A6B]"
              />
            </div>
          </div>
        </div>

        {/* Address + Radius */}
        <div>
          <label className="text-sm font-medium text-[#2D2A26] mb-1.5 block">常驻地址</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="例如：朝阳区望京SOHO"
            className="w-full h-11 px-3 border border-[#EDE8E4] rounded-xl text-sm focus:outline-none focus:border-[#FFB88C]"
          />
          <p className="text-[11px] text-[#A8A29E] mt-1">出行半径将以此为中心计算</p>
        </div>

        {/* Radius */}
        <div>
          <label className="text-sm font-medium text-[#2D2A26] mb-1.5 block">
            出行半径 <span className="text-[#FF8A6B] font-normal">{radius}km</span>
          </label>
          <input
            type="range"
            min={3}
            max={100}
            step={1}
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
            className="w-full accent-[#FF8A6B]"
          />
          <div className="flex justify-between text-[10px] text-[#A8A29E] mt-0.5">
            <span>3km</span>
            <span>100km</span>
          </div>
        </div>

        {/* Push day */}
        <div>
          <label className="text-sm font-medium text-[#2D2A26] mb-1.5 block">方案推送时间</label>
          <div className="flex gap-2">
            {PUSH_DAY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setPushDay(opt.value)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  pushDay === opt.value
                    ? 'bg-[#FF8A6B] text-white'
                    : 'bg-[#F5F0ED] text-[#6B6560]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Has car */}
        <div className="flex items-center justify-between py-2">
          <span className="text-sm font-medium text-[#2D2A26]">有私家车</span>
          <button
            onClick={() => setHasCar(!hasCar)}
            className={`w-12 h-7 rounded-full transition-colors relative ${
              hasCar ? 'bg-rose-500' : 'bg-[#D4CFC9]'
            }`}
          >
            <div
              className={`w-5 h-5 bg-white rounded-full shadow absolute top-1 transition-transform ${
                hasCar ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      <Button onClick={handleSubmit} disabled={submitting} className="w-full mt-4">
        {submitting ? '保存中...' : '完成设置 ✨'}
      </Button>
    </div>
  );
}
