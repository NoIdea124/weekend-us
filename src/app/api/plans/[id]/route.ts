import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const { id } = await params;
  const db = getDb();

  const plan = db.prepare('SELECT * FROM plans WHERE id = ?').get(id) as Record<string, unknown> | undefined;

  if (!plan) {
    return Response.json({ error: '方案不存在' }, { status: 404 });
  }

  // Verify user belongs to the couple that owns this plan
  const weeklyPlan = db.prepare('SELECT * FROM weekly_plans WHERE id = ?').get(plan.weekly_plan_id) as Record<string, unknown>;
  const couple = db.prepare(
    'SELECT * FROM couples WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)'
  ).get(weeklyPlan.couple_id, userId, userId) as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '无权访问' }, { status: 403 });
  }

  // Get user names for display
  const userA = db.prepare('SELECT id, nickname FROM users WHERE id = ?').get(couple.user_a_id) as { id: string; nickname: string };
  const userB = db.prepare('SELECT id, nickname FROM users WHERE id = ?').get(couple.user_b_id) as { id: string; nickname: string };

  // Check if both users have completed preference assessment
  const userATagCount = (db.prepare(
    'SELECT COUNT(*) as cnt FROM preference_tags WHERE couple_id = ? AND user_id = ?'
  ).get(couple.id, couple.user_a_id) as { cnt: number }).cnt;
  const userBTagCount = (db.prepare(
    'SELECT COUNT(*) as cnt FROM preference_tags WHERE couple_id = ? AND user_id = ?'
  ).get(couple.id, couple.user_b_id) as { cnt: number }).cnt;
  const preferencesComplete = userATagCount > 0 && userBTagCount > 0;

  // Get votes for this plan
  const votes = db.prepare('SELECT * FROM votes WHERE plan_id = ?').all(id);

  // Parse JSON fields
  const parsed = {
    ...plan,
    schedule: typeof plan.schedule === 'string' ? JSON.parse(plan.schedule as string) : plan.schedule,
    weather: typeof plan.weather === 'string' ? JSON.parse(plan.weather as string) : plan.weather,
  };

  return Response.json({
    plan: parsed,
    user_a: { id: couple.user_a_id, nickname: userA.nickname },
    user_b: { id: couple.user_b_id, nickname: userB.nickname },
    preferences_complete: preferencesComplete,
    votes,
    weekly_plan_status: weeklyPlan.status,
    locked_plan_id: weeklyPlan.locked_plan_id || null,
    week_label: weeklyPlan.week_label,
  });
}
