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
    return Response.json({ status: 'no_plan' });
  }

  // Get all negotiations for this week
  const negotiations = db.prepare(
    'SELECT * FROM negotiations WHERE weekly_plan_id = ? ORDER BY round ASC'
  ).all(weeklyPlan.id) as Record<string, unknown>[];

  // Parse AI suggestions
  const parsed = negotiations.map(n => {
    let aiSuggestion = null;
    try {
      aiSuggestion = typeof n.ai_suggestion === 'string'
        ? JSON.parse(n.ai_suggestion as string)
        : n.ai_suggestion;
    } catch {
      aiSuggestion = n.ai_suggestion;
    }
    return { ...n, ai_suggestion: aiSuggestion };
  });

  // Get plans and votes for context
  const plans = db.prepare('SELECT * FROM plans WHERE weekly_plan_id = ?').all(weeklyPlan.id) as Record<string, unknown>[];
  const planIds = plans.map(p => p.id as string);

  let votes: Record<string, unknown>[] = [];
  if (planIds.length > 0) {
    votes = db.prepare(
      `SELECT * FROM votes WHERE plan_id IN (${planIds.map(() => '?').join(',')})`
    ).all(...planIds) as Record<string, unknown>[];
  }

  const userA = db.prepare('SELECT id, nickname FROM users WHERE id = ?').get(couple.user_a_id) as Record<string, unknown>;
  const userB = db.prepare('SELECT id, nickname FROM users WHERE id = ?').get(couple.user_b_id) as Record<string, unknown>;

  return Response.json({
    weekly_plan_status: weeklyPlan.status,
    locked_plan_id: weeklyPlan.locked_plan_id,
    negotiations: parsed,
    plans: plans.map(p => ({
      id: p.id,
      type: p.type,
      title: p.title,
      subtitle: p.subtitle,
    })),
    votes,
    user_a: userA,
    user_b: userB,
  });
}
