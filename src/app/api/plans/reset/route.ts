import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

/**
 * Admin-only: delete current week's plans so they can be regenerated.
 * Deletes votes, plans, negotiations, and the weekly_plan record.
 */
export async function POST(request: Request) {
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

  const coupleId = couple.id as string;

  // Find current week label
  const now = new Date();
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now.getTime() - jan1.getTime()) / 86400000);
  const week = Math.ceil((days + jan1.getDay() + 1) / 7);
  const weekLabel = `${now.getFullYear()}-W${String(week).padStart(2, '0')}`;

  const weeklyPlan = db.prepare(
    'SELECT * FROM weekly_plans WHERE couple_id = ? AND week_label = ?'
  ).get(coupleId, weekLabel) as Record<string, unknown> | undefined;

  if (!weeklyPlan) {
    return Response.json({ error: '本周没有方案' }, { status: 404 });
  }

  const wpId = weeklyPlan.id as string;

  // Delete in transaction
  const reset = db.transaction(() => {
    // Delete votes for all plans under this weekly plan
    const planIds = db.prepare('SELECT id FROM plans WHERE weekly_plan_id = ?').all(wpId) as { id: string }[];
    for (const p of planIds) {
      db.prepare('DELETE FROM votes WHERE plan_id = ?').run(p.id);
    }
    // Delete negotiations
    db.prepare('DELETE FROM negotiations WHERE weekly_plan_id = ?').run(wpId);
    // Delete plans
    db.prepare('DELETE FROM plans WHERE weekly_plan_id = ?').run(wpId);
    // Delete weekly plan
    db.prepare('DELETE FROM weekly_plans WHERE id = ?').run(wpId);
  });

  reset();

  return Response.json({ success: true });
}
