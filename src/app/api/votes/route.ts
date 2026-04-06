import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { plan_id, vote } = body;

  if (!plan_id || !vote) {
    return Response.json({ error: '缺少参数' }, { status: 400 });
  }

  if (!['love', 'okay'].includes(vote)) {
    return Response.json({ error: '无效投票，仅支持 love/okay' }, { status: 400 });
  }

  const db = getDb();

  // Verify user has access to this plan
  const plan = db.prepare('SELECT * FROM plans WHERE id = ?').get(plan_id) as Record<string, unknown> | undefined;
  if (!plan) {
    return Response.json({ error: '方案不存在' }, { status: 404 });
  }

  const weeklyPlan = db.prepare('SELECT * FROM weekly_plans WHERE id = ?').get(plan.weekly_plan_id) as Record<string, unknown>;
  const couple = db.prepare(
    'SELECT * FROM couples WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)'
  ).get(weeklyPlan.couple_id, userId, userId) as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '无权操作' }, { status: 403 });
  }

  // Upsert vote (INSERT OR REPLACE via unique constraint)
  const existing = db.prepare(
    'SELECT id FROM votes WHERE plan_id = ? AND user_id = ?'
  ).get(plan_id, userId) as { id: string } | undefined;

  if (existing) {
    db.prepare('UPDATE votes SET vote = ?, voted_at = datetime(\'now\') WHERE id = ?')
      .run(vote, existing.id);
  } else {
    db.prepare('INSERT INTO votes (id, plan_id, user_id, vote) VALUES (?, ?, ?, ?)')
      .run(uuid(), plan_id, userId, vote);
  }

  // Check if both users have voted on all plans for this week
  const allPlans = db.prepare('SELECT id FROM plans WHERE weekly_plan_id = ?').all(plan.weekly_plan_id) as { id: string }[];
  const partnerId = couple.user_a_id === userId ? couple.user_b_id : couple.user_a_id;

  const myVotes = db.prepare(
    `SELECT v.plan_id, v.vote FROM votes v WHERE v.user_id = ? AND v.plan_id IN (${allPlans.map(() => '?').join(',')})`
  ).all(userId, ...allPlans.map(p => p.id)) as { plan_id: string; vote: string }[];

  const partnerVotes = db.prepare(
    `SELECT v.plan_id, v.vote FROM votes v WHERE v.user_id = ? AND v.plan_id IN (${allPlans.map(() => '?').join(',')})`
  ).all(partnerId, ...allPlans.map(p => p.id)) as { plan_id: string; vote: string }[];

  const bothComplete = myVotes.length === allPlans.length && partnerVotes.length === allPlans.length;

  // If both voted, compute result
  let result = null;
  if (bothComplete) {
    result = computeVoteResult(allPlans, myVotes, partnerVotes);

    // Lock the winning plan if there is one
    if (result.winner) {
      db.prepare('UPDATE weekly_plans SET status = ?, locked_plan_id = ? WHERE id = ?')
        .run('locked', result.winner, plan.weekly_plan_id);
    } else {
      db.prepare('UPDATE weekly_plans SET status = ? WHERE id = ?')
        .run('negotiation', plan.weekly_plan_id);
    }
  }

  return Response.json({
    success: true,
    both_complete: bothComplete,
    result,
    my_votes: myVotes,
  });
}

function computeVoteResult(
  plans: { id: string }[],
  votesA: { plan_id: string; vote: string }[],
  votesB: { plan_id: string; vote: string }[]
) {
  // Score: love=3, okay=2
  const scoreMap: Record<string, number> = { love: 3, okay: 2 };

  const scores = plans.map(p => {
    const vA = votesA.find(v => v.plan_id === p.id);
    const vB = votesB.find(v => v.plan_id === p.id);
    const scoreA = vA ? (scoreMap[vA.vote] || 0) : 0;
    const scoreB = vB ? (scoreMap[vB.vote] || 0) : 0;
    return {
      plan_id: p.id,
      total: scoreA + scoreB,
      scoreA,
      scoreB,
      voteA: vA?.vote || '',
      voteB: vB?.vote || '',
    };
  });

  scores.sort((a, b) => b.total - a.total);

  // Both love the same plan → lock it
  const bothLove = scores.filter(s => s.voteA === 'love' && s.voteB === 'love');
  if (bothLove.length === 1) {
    return { winner: bothLove[0].plan_id, scores, needs_negotiation: false };
  }

  // Multiple plans both love (tie) → negotiation
  if (bothLove.length > 1) {
    return { winner: null, scores, needs_negotiation: true };
  }

  // No plan both love — pick highest combined score if both at least okay
  const top = scores[0];
  if (top.total > 0 && top.scoreA >= 2 && top.scoreB >= 2) {
    // Check for tie at the top
    const tied = scores.filter(s => s.total === top.total && s.scoreA >= 2 && s.scoreB >= 2);
    if (tied.length === 1) {
      return { winner: tied[0].plan_id, scores, needs_negotiation: false };
    }
    // Tied at top → negotiation
    return { winner: null, scores, needs_negotiation: true };
  }

  // No clear winner → negotiation
  return { winner: null, scores, needs_negotiation: true };
}
