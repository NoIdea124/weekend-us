import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

export async function DELETE(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const db = getDb();

  // Find couple
  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  const deleteAll = db.transaction(() => {
    if (couple) {
      const coupleId = couple.id as string;
      const userAId = couple.user_a_id as string;
      const userBId = couple.user_b_id as string;

      // Get all weekly plans for this couple
      const weeklyPlans = db.prepare(
        'SELECT id FROM weekly_plans WHERE couple_id = ?'
      ).all(coupleId) as { id: string }[];

      for (const wp of weeklyPlans) {
        // Get all plans for this weekly plan
        const plans = db.prepare(
          'SELECT id FROM plans WHERE weekly_plan_id = ?'
        ).all(wp.id) as { id: string }[];

        for (const p of plans) {
          db.prepare('DELETE FROM votes WHERE plan_id = ?').run(p.id);
        }

        db.prepare('DELETE FROM plans WHERE weekly_plan_id = ?').run(wp.id);
        db.prepare('DELETE FROM negotiations WHERE weekly_plan_id = ?').run(wp.id);
        db.prepare('DELETE FROM reviews WHERE weekly_plan_id = ?').run(wp.id);
      }

      db.prepare('DELETE FROM weekly_plans WHERE couple_id = ?').run(coupleId);
      db.prepare('DELETE FROM concession_log WHERE couple_id = ?').run(coupleId);
      db.prepare('DELETE FROM preference_tags WHERE couple_id = ?').run(coupleId);
      db.prepare('DELETE FROM partner_profiles WHERE couple_id = ?').run(coupleId);
      db.prepare('DELETE FROM compatibility_reports WHERE couple_id = ?').run(coupleId);
      db.prepare('DELETE FROM couples WHERE id = ?').run(coupleId);

      // Delete both users
      db.prepare('DELETE FROM users WHERE id = ?').run(userAId);
      db.prepare('DELETE FROM users WHERE id = ?').run(userBId);
    } else {
      // No couple, just delete the user
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    }
  });

  deleteAll();

  return Response.json({ success: true });
}
