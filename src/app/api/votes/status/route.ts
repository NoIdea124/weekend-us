import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

function getWeekLabel(): string {
  const now = new Date();
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now.getTime() - jan1.getTime()) / 86400000);
  const week = Math.ceil((days + jan1.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

export async function GET(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const db = getDb();

  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '未绑定伴侣' }, { status: 400 });
  }

  const weekLabel = getWeekLabel();
  const weeklyPlan = db.prepare(
    'SELECT * FROM weekly_plans WHERE couple_id = ? AND week_label = ?'
  ).get(couple.id, weekLabel) as Record<string, unknown> | undefined;

  if (!weeklyPlan) {
    return Response.json({ votes: [], my_votes: [], partner_votes: [], both_complete: false });
  }

  const plans = db.prepare('SELECT id FROM plans WHERE weekly_plan_id = ?').all(weeklyPlan.id) as { id: string }[];
  const planIds = plans.map(p => p.id);

  if (planIds.length === 0) {
    return Response.json({ votes: [], my_votes: [], partner_votes: [], both_complete: false });
  }

  const partnerId = couple.user_a_id === userId ? couple.user_b_id : couple.user_a_id;

  const allVotes = db.prepare(
    `SELECT * FROM votes WHERE plan_id IN (${planIds.map(() => '?').join(',')})`
  ).all(...planIds) as Record<string, unknown>[];

  const myVotes = allVotes.filter(v => v.user_id === userId);
  const partnerVotes = allVotes.filter(v => v.user_id === partnerId);
  const bothComplete = myVotes.length === planIds.length && partnerVotes.length === planIds.length;

  return Response.json({
    weekly_plan_status: weeklyPlan.status,
    locked_plan_id: weeklyPlan.locked_plan_id,
    my_votes: myVotes,
    partner_votes: partnerVotes,
    both_complete: bothComplete,
    total_plans: planIds.length,
  });
}
