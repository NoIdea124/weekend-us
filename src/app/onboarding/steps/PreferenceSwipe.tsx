'use client';

import { useState, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@/components/ui/Button';

interface Props {
  onComplete: () => void;
}

// 完整题库 — 每次随机抽 12 张
const ALL_SWIPE_CARDS = [
  { id: '1', emoji: '⛺', title: '郊外露营看星星', tags: ['户外', '自然', '冒险'] },
  { id: '2', emoji: '🍳', title: '一起做一顿丰盛早午餐', tags: ['美食', '居家', '烹饪'] },
  { id: '3', emoji: '🎨', title: '陶艺工作室半日体验', tags: ['手作', '文艺', '学习'] },
  { id: '4', emoji: '🎬', title: '沙发电影马拉松', tags: ['宅家', '放松', '娱乐'] },
  { id: '5', emoji: '🚴', title: '骑行到城郊咖啡馆', tags: ['运动', '探索', '咖啡'] },
  { id: '6', emoji: '🛍️', title: '逛周末创意市集', tags: ['逛街', '社交', '文艺'] },
  { id: '7', emoji: '📚', title: '泡一整天独立书店', tags: ['安静', '文化', '独处'] },
  { id: '8', emoji: '🎤', title: 'KTV 欢唱之夜', tags: ['社交', '娱乐', '放松'] },
  { id: '9', emoji: '🏃', title: '城市徒步探秘', tags: ['运动', '探索', '城市'] },
  { id: '10', emoji: '🕯️', title: '在家做手工蜡烛', tags: ['手作', '居家', '浪漫'] },
  { id: '11', emoji: '🖼️', title: '去美术馆看展', tags: ['文艺', '文化', '学习'] },
  { id: '12', emoji: '🧺', title: '公园野餐+飞盘', tags: ['户外', '运动', '社交'] },
  { id: '13', emoji: '🍽️', title: '尝试新菜系餐厅', tags: ['美食', '探索', '社交'] },
  { id: '14', emoji: '♨️', title: '温泉度假半日游', tags: ['放松', '自然', '度假'] },
  { id: '15', emoji: '🔐', title: '密室逃脱挑战', tags: ['社交', '冒险', '娱乐'] },
  { id: '16', emoji: '🎪', title: '看一场沉浸式戏剧', tags: ['文艺', '体验', '社交'] },
  { id: '17', emoji: '🏹', title: '射箭体验课', tags: ['运动', '冒险', '体验'] },
  { id: '18', emoji: '🎭', title: '一起去看脱口秀', tags: ['娱乐', '社交', '文艺'] },
  { id: '19', emoji: '🌻', title: '去花海拍照打卡', tags: ['户外', '浪漫', '拍照'] },
  { id: '20', emoji: '🏎️', title: '卡丁车竞速', tags: ['运动', '冒险', '刺激'] },
  { id: '21', emoji: '🧗', title: '室内攀岩挑战', tags: ['运动', '冒险', '体验'] },
  { id: '22', emoji: '🍶', title: '清酒/红酒品鉴会', tags: ['美食', '社交', '学习'] },
  { id: '23', emoji: '🎸', title: '去Livehouse听现场', tags: ['文艺', '娱乐', '社交'] },
  { id: '24', emoji: '🌿', title: '植物园半日游', tags: ['自然', '放松', '拍照'] },
  { id: '25', emoji: '🧩', title: '剧本杀推理之夜', tags: ['社交', '冒险', '推理'] },
  { id: '26', emoji: '🎣', title: '周末钓鱼放空', tags: ['户外', '安静', '放松'] },
  { id: '27', emoji: '🫖', title: '找一家茶室喝茶聊天', tags: ['安静', '放松', '文化'] },
  { id: '28', emoji: '🎠', title: '去游乐园坐过山车', tags: ['冒险', '刺激', '娱乐'] },
  { id: '29', emoji: '📷', title: '街头摄影扫街', tags: ['文艺', '探索', '城市'] },
  { id: '30', emoji: '🧘', title: '双人瑜伽体验课', tags: ['运动', '放松', '浪漫'] },
];

const CARD_COUNT = 12;

type SwipeAction = 'like' | 'dislike' | 'superlike' | 'neutral';

interface SwipeResult {
  cardId: string;
  tags: string[];
  action: SwipeAction;
}

export default function PreferenceSwipe({ onComplete }: Props) {
  const { token } = useAuth();

  // 每次挂载随机抽 12 张卡片
  const cards = useMemo(() => {
    const shuffled = [...ALL_SWIPE_CARDS].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, CARD_COUNT);
  }, []);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [results, setResults] = useState<SwipeResult[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [animDir, setAnimDir] = useState<'left' | 'right' | 'up' | 'down' | null>(null);

  const currentCard = cards[currentIndex];
  const isFinished = currentIndex >= cards.length;

  const handleSwipe = useCallback((action: SwipeAction) => {
    if (isFinished || animDir) return;

    const dir = action === 'dislike' ? 'left' : action === 'superlike' ? 'up' : action === 'neutral' ? 'down' : 'right';
    setAnimDir(dir);

    setTimeout(() => {
      setResults((prev) => [
        ...prev,
        { cardId: cards[currentIndex].id, tags: cards[currentIndex].tags, action },
      ]);
      setCurrentIndex((prev) => prev + 1);
      setAnimDir(null);
    }, 250);
  }, [currentIndex, isFinished, animDir, cards]);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await fetch('/api/onboarding/swipe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ results }),
      });
      onComplete();
    } catch {
      // retry silently
    } finally {
      setSubmitting(false);
    }
  };

  if (isFinished) {
    const likes = results.filter((r) => r.action === 'like').length;
    const superlikes = results.filter((r) => r.action === 'superlike').length;

    return (
      <div className="flex flex-col min-h-screen px-6 pt-16 pb-8">
        <div className="flex-1 flex flex-col items-center justify-center">
          <p className="text-5xl mb-4">🎉</p>
          <h2 className="text-xl font-bold text-[#2D2A26] mb-2">偏好收集完成！</h2>
          <p className="text-sm text-[#6B6560] text-center">
            你喜欢了 {likes} 个活动，超级喜欢了 {superlikes} 个
          </p>
        </div>
        <Button onClick={handleSubmit} disabled={submitting} className="w-full">
          {submitting ? '保存中...' : '继续 →'}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen px-6 pt-12 pb-8">
      {/* Progress */}
      <div className="mb-6">
        <div className="flex justify-between text-xs text-[#A8A29E] mb-1.5">
          <span>偏好卡片</span>
          <span>{currentIndex + 1} / {cards.length}</span>
        </div>
        <div className="h-1 bg-[#F5F0ED] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#FF8A6B] to-[#FF6B8A] rounded-full transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / cards.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Card */}
      <div className="flex-1 flex items-center justify-center">
        <div
          className={`w-full max-w-[320px] bg-[#FFFDFB] rounded-3xl shadow-lg border border-[rgba(255,138,107,0.06)] p-8 text-center transition-all duration-250 ${
            animDir === 'left'
              ? '-translate-x-[120%] -rotate-12 opacity-0'
              : animDir === 'right'
              ? 'translate-x-[120%] rotate-12 opacity-0'
              : animDir === 'up'
              ? '-translate-y-[120%] opacity-0 scale-90'
              : animDir === 'down'
              ? 'translate-y-[60%] opacity-0 scale-95'
              : ''
          }`}
        >
          <p className="text-6xl mb-5">{currentCard.emoji}</p>
          <h3 className="text-lg font-bold text-[#2D2A26] mb-3">{currentCard.title}</h3>
          <div className="flex flex-wrap gap-1.5 justify-center">
            {currentCard.tags.map((tag) => (
              <span key={tag} className="px-2.5 py-1 text-xs bg-[#F5F0ED] text-[#6B6560] rounded-full">
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center justify-center gap-4 mt-6">
        <button
          onClick={() => handleSwipe('dislike')}
          className="w-13 h-13 rounded-full border-2 border-gray-200 flex items-center justify-center text-lg active:scale-90 transition-transform bg-white shadow-sm"
        >
          👋
        </button>
        <button
          onClick={() => handleSwipe('neutral')}
          className="w-13 h-13 rounded-full border-2 border-amber-200 flex items-center justify-center text-lg active:scale-90 transition-transform bg-amber-50 shadow-sm"
        >
          😐
        </button>
        <button
          onClick={() => handleSwipe('like')}
          className="w-13 h-13 rounded-full border-2 border-green-200 flex items-center justify-center text-lg active:scale-90 transition-transform bg-green-50 shadow-sm"
        >
          ❤️
        </button>
        <button
          onClick={() => handleSwipe('superlike')}
          className="w-15 h-15 rounded-full border-2 border-rose-200 flex items-center justify-center text-xl active:scale-90 transition-transform bg-rose-50 shadow-sm"
        >
          🔥
        </button>
      </div>
      <div className="flex justify-center gap-4 mt-2 text-[10px] text-[#A8A29E]">
        <span>不感兴趣</span>
        <span className="ml-1">中立</span>
        <span className="ml-2">喜欢</span>
        <span>超级喜欢</span>
      </div>
    </div>
  );
}
