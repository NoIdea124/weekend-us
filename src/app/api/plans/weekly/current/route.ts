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
    return Response.json({ weekly_plan: null, plans: [] });
  }

  // Get user names for match score display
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

  const plans = db.prepare(
    'SELECT * FROM plans WHERE weekly_plan_id = ?'
  ).all(weeklyPlan.id) as Record<string, unknown>[];

  // Parse JSON fields
  const parsed = plans.map((p) => ({
    ...p,
    schedule: typeof p.schedule === 'string' ? JSON.parse(p.schedule as string) : p.schedule,
    weather: typeof p.weather === 'string' ? JSON.parse(p.weather as string) : p.weather,
  }));

  return Response.json({
    weekly_plan: weeklyPlan,
    plans: parsed,
    user_a: { id: userA.id, nickname: userA.nickname },
    user_b: { id: userB.id, nickname: userB.nickname },
    preferences_complete: preferencesComplete,
  });
}
