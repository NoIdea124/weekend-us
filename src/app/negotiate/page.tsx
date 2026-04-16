'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';

interface NegotiationRound {
  id: string;
  round: number;
  ai_suggestion: {
    analysis: string;
    suggestion: string;
    merged_plan: {
      title: string;
      subtitle: string;
      schedule: { time: string; activity: string; tags?: string[] }[] | {
        saturday?: { time: string; activity: string; tags?: string[] }[];
        sunday?: { time: string; activity: string; tags?: string[] }[];
      };
      budget_min: number;
      budget_max: number;
    };
    concession_suggestion: string;
  };
  outcome: string | null;
}

interface PlanSummary {
  id: string;
  type: string;
  title: string;
  subtitle: string;
}

interface VoteRecord {
  plan_id: string;
  user_id: string;
  vote: string;
}

const VOTE_LABEL: Record<string, string> = { love: '❤️ 想去', okay: '🤔 再想想', pass: '👋 不想去' };

export default function NegotiatePage() {
  const { token, user } = useAuth();
  const router = useRouter();
  const [negotiations, setNegotiations] = useState<NegotiationRound[]>([]);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [votes, setVotes] = useState<VoteRecord[]>([]);
  const [userA, setUserA] = useState<{ id: string; nickname: string }>({ id: '', nickname: '' });
  const [userB, setUserB] = useState<{ id: string; nickname: string }>({ id: '', nickname: '' });
  const [status, setStatus] = useState<string>('');
  const [lockedPlanId, setLockedPlanId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [responding, setResponding] = useState(false);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/negotiate/current', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setStatus(data.weekly_plan_status || '');
      setLockedPlanId(data.locked_plan_id || null);
      setNegotiations(data.negotiations || []);
      setPlans(data.plans || []);
      setVotes(data.votes || []);
      if (data.user_a) setUserA(data.user_a);
      if (data.user_b) setUserB(data.user_b);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) fetchState();
  }, [token, fetchState]);

  async function handleStartNegotiation() {
    setStarting(true);
    try {
      const res = await fetch('/api/negotiate/start', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        await fetchState();
      }
    } catch {
      // ignore
    } finally {
      setStarting(false);
    }
  }

  async function handleRespond(negId: string, action: string, concedePlanId?: string) {
    setResponding(true);
    try {
      const body: Record<string, string> = { negotiation_id: negId, action };
      if (action === 'concede' && concedePlanId) {
        body.concede_to_plan_id = concedePlanId;
      }
      const res = await fetch('/api/negotiate/respond', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        await fetchState();
      }
    } catch {
      // ignore
    } finally {
      setResponding(false);
    }
  }

  function getVoteLabel(planId: string, usrId: string) {
    const v = votes.find(v => v.plan_id === planId && v.user_id === usrId);
    return v ? VOTE_LABEL[v.vote] || v.vote : '未投';
  }

  // Find partner's favorite plan (the one they voted "love" on)
  function getPartnerFavoritePlan(): PlanSummary | null {
    const partnerId = user?.id === userA.id ? userB.id : userA.id;
    const loveVote = votes.find(v => v.user_id === partnerId && v.vote === 'love');
    if (loveVote) return plans.find(p => p.id === loveVote.plan_id) || null;
    const okayVote = votes.find(v => v.user_id === partnerId && v.vote === 'okay');
    if (okayVote) return plans.find(p => p.id === okayVote.plan_id) || null;
    return plans[0] || null;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFF8F5]">
        <PageHeader title="协商" showBack />
        <div className="flex items-center justify-center h-[60vh]">
          <div className="w-10 h-10 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  // If locked, show result
  if (status === 'locked' && lockedPlanId) {
    return (
      <div className="min-h-screen bg-[#FFF8F5]">
        <PageHeader title="协商" showBack />
        <div className="flex flex-col items-center justify-center px-6 pt-24">
          <div className="w-20 h-20 bg-[#E8FAF0] rounded-full flex items-center justify-center mb-4">
            <span className="text-4xl">🎉</span>
          </div>
          <h2 className="text-lg font-bold text-[#2D2A26] mb-2">方案已确定！</h2>
          <p className="text-sm text-[#6B6560] mb-6">你们已达成共识</p>
          <Button onClick={() => router.push(`/plan/${lockedPlanId}`)}>
            查看最终方案
          </Button>
        </div>
      </div>
    );
  }

  // If not in negotiation state
  if (status !== 'negotiation') {
    return (
      <div className="min-h-screen bg-[#FFF8F5]">
        <PageHeader title="协商" showBack />
        <div className="flex flex-col items-center justify-center px-6 pt-24">
          <div className="w-20 h-20 bg-[#F5F0ED] rounded-full flex items-center justify-center mb-4">
            <span className="text-4xl">✅</span>
          </div>
          <h2 className="text-lg font-bold text-[#2D2A26] mb-2">无需协商</h2>
          <p className="text-sm text-[#6B6560] mb-6">当前没有需要协商的方案</p>
          <Button variant="secondary" onClick={() => router.push('/home')}>
            返回首页
          </Button>
        </div>
      </div>
    );
  }

  const latestNeg = negotiations[negotiations.length - 1];
  const hasUnresolved = latestNeg && latestNeg.outcome === null;
  const allRejected = negotiations.length > 0 && negotiations.every(n => n.outcome === 'rejected');
  const canStartNew = !hasUnresolved && negotiations.length < 3;

  return (
    <div className="min-h-screen bg-[#FFF8F5] pb-6">
      <PageHeader title="协商" showBack />

      <div className="px-4 py-4 space-y-4">
        {/* Vote summary */}
        <Card>
          <h3 className="text-sm font-semibold text-[#2D2A26] mb-3">投票回顾</h3>
          <div className="space-y-2">
            {plans.filter(p => p.type !== 'merged').map(plan => (
              <div key={plan.id} className="flex items-center justify-between py-1.5 border-b border-[rgba(255,138,107,0.06)] last:border-0">
                <span className="text-sm text-[#2D2A26]">
                  {plan.type === 'safe' ? '🛡️' : plan.type === 'explore' ? '🧭' : '🎁'} {plan.title}
                </span>
                <div className="flex gap-3 text-xs">
                  <span className="text-[#6B6560]">{userA.nickname}: {getVoteLabel(plan.id, userA.id)}</span>
                  <span className="text-[#6B6560]">{userB.nickname}: {getVoteLabel(plan.id, userB.id)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Negotiation rounds */}
        {negotiations.map((neg) => {
          const isRejected = neg.outcome === 'rejected';
          return (
            <NegotiationCard
              key={neg.id}
              neg={neg}
              isRejected={isRejected}
              responding={responding}
              onRespond={handleRespond}
            />
          );
        })}

        {/* Concede option — show after at least 1 negotiation round */}
        {negotiations.length > 0 && status === 'negotiation' && !hasUnresolved && (
          <Card>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-base">🤝</span>
              <span className="text-sm font-semibold text-[#2D2A26]">主动让步</span>
            </div>
            <p className="text-xs text-[#6B6560] mb-3">
              如果你愿意让步，可以选择接受对方喜欢的方案
            </p>
            {(() => {
              const partnerFav = getPartnerFavoritePlan();
              if (!partnerFav) return null;
              return (
                <Button
                  variant="ghost"
                  className="w-full"
                  onClick={() => {
                    if (latestNeg) {
                      handleRespond(latestNeg.id, 'concede', partnerFav.id);
                    }
                  }}
                  disabled={responding}
                >
                  接受「{partnerFav.title}」
                </Button>
              );
            })()}
          </Card>
        )}

        {/* Start new round or max reached */}
        {canStartNew && !hasUnresolved && (
          <Button
            className="w-full"
            onClick={handleStartNegotiation}
            disabled={starting}
          >
            {starting ? 'AI 思考中...' : negotiations.length === 0 ? '🤖 开始 AI 调解' : '🔄 再来一轮调解'}
          </Button>
        )}

        {allRejected && negotiations.length >= 3 && (
          <Card>
            <div className="text-center py-2">
              <p className="text-sm text-[#6B6560] mb-2">已用完 3 轮调解机会</p>
              <p className="text-xs text-[#A8A29E]">可以选择主动让步，或者返回首页重新生成方案</p>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function NegotiationCard({ neg, isRejected, responding, onRespond }: {
  neg: NegotiationRound;
  isRejected: boolean;
  responding: boolean;
  onRespond: (negId: string, action: string, concedePlanId?: string) => void;
}) {
  const [expanded, setExpanded] = useState(!isRejected);

  return (
    <Card>
      <button
        className="flex items-center gap-2 w-full text-left"
        onClick={() => isRejected && setExpanded(!expanded)}
      >
        <span className="text-base">🤖</span>
        <span className="text-sm font-semibold text-[#2D2A26]">
          第 {neg.round} 轮调解
        </span>
        {neg.outcome && (
          <span className={`text-xs px-2 py-0.5 rounded-full ml-auto ${
            neg.outcome === 'accepted' ? 'bg-[#E8FAF0] text-[#6BD4B5]' : 'bg-[#F5F0ED] text-[#A8A29E]'
          }`}>
            {neg.outcome === 'accepted' ? '已接受' : '已拒绝'}
          </span>
        )}
        {isRejected && (
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={`w-4 h-4 text-[#A8A29E] transition-transform ${expanded ? 'rotate-180' : ''}`}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
          </svg>
        )}
      </button>

      {expanded && (
        <div className="mt-3 space-y-3">
          {/* Analysis */}
          <div className="bg-[#E8F4FD] rounded-xl p-3">
            <p className="text-xs text-[#7EC8E3] font-medium mb-1">分歧分析</p>
            <p className="text-sm text-[#2D2A26]">{neg.ai_suggestion?.analysis}</p>
          </div>

          {/* Suggestion */}
          <div className="bg-[#FFF5EB] rounded-xl p-3">
            <p className="text-xs text-[#E5A44D] font-medium mb-1">调解建议</p>
            <p className="text-sm text-[#2D2A26]">{neg.ai_suggestion?.suggestion}</p>
          </div>

          {/* Merged plan preview */}
          {neg.ai_suggestion?.merged_plan && (
            <div className="bg-[#F5F0ED] rounded-xl p-3">
              <p className="text-xs text-[#6B6560] font-medium mb-2">折中方案</p>
              <h4 className="text-sm font-semibold text-[#2D2A26] mb-1">
                {neg.ai_suggestion.merged_plan.title}
              </h4>
              <p className="text-xs text-[#6B6560] mb-2">{neg.ai_suggestion.merged_plan.subtitle}</p>

              {(() => {
                const sched = neg.ai_suggestion.merged_plan.schedule;
                // New format: flat array
                if (Array.isArray(sched)) {
                  return (
                    <div className="space-y-1">
                      {sched.map((item, j) => (
                        <div key={j} className="flex items-center gap-2 text-xs pl-1">
                          <span className="text-[#A8A29E]">{item.time}</span>
                          <span className="text-[#2D2A26]">{item.activity}</span>
                        </div>
                      ))}
                    </div>
                  );
                }
                // Old format: {saturday, sunday}
                return (
                  <>
                    {sched?.saturday && sched.saturday.length > 0 && (
                      <div className="mb-1.5">
                        <span className="text-xs font-medium text-[#6B6560] bg-[#EDE8E4] px-1.5 py-0.5 rounded">周六</span>
                        <div className="mt-1 space-y-1">
                          {sched.saturday.map((item, j) => (
                            <div key={`sat-${j}`} className="flex items-center gap-2 text-xs pl-1">
                              <span className="text-[#A8A29E]">{item.time}</span>
                              <span className="text-[#2D2A26]">{item.activity}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {sched?.sunday && sched.sunday.length > 0 && (
                      <div className="mb-1.5">
                        <span className="text-xs font-medium text-[#6B6560] bg-[#EDE8E4] px-1.5 py-0.5 rounded">周日</span>
                        <div className="mt-1 space-y-1">
                          {sched.sunday.map((item, j) => (
                            <div key={`sun-${j}`} className="flex items-center gap-2 text-xs pl-1">
                              <span className="text-[#A8A29E]">{item.time}</span>
                              <span className="text-[#2D2A26]">{item.activity}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
              <p className="text-xs text-[#A8A29E] mt-2">
                💰 ¥{neg.ai_suggestion.merged_plan.budget_min}-{neg.ai_suggestion.merged_plan.budget_max}
              </p>
            </div>
          )}

          {/* Concession suggestion */}
          {neg.ai_suggestion?.concession_suggestion && !neg.outcome && (
            <p className="text-xs text-[#A8A29E]">
              💡 AI 建议本次由 <span className="font-medium text-[#6B6560]">{neg.ai_suggestion.concession_suggestion}</span> 让步
            </p>
          )}

          {/* Action buttons */}
          {!neg.outcome && (
            <div className="flex gap-2">
              <Button
                className="flex-1"
                onClick={() => onRespond(neg.id, 'accept')}
                disabled={responding}
              >
                接受折中方案
              </Button>
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => onRespond(neg.id, 'reject')}
                disabled={responding}
              >
                不满意
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
