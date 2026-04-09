import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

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

  // Get all weekly plans for this couple, sorted by date desc
  const weeklyPlans = db.prepare(
    'SELECT * FROM weekly_plans WHERE couple_id = ? ORDER BY created_at DESC'
  ).all(couple.id) as Record<string, unknown>[];

  const result = weeklyPlans.map(wp => {
    // Get locked plan
    const lockedPlan = wp.locked_plan_id
      ? db.prepare('SELECT id, type, title, subtitle FROM plans WHERE id = ?').get(wp.locked_plan_id) as Record<string, unknown> | undefined
      : null;

    // Get reviews
    const reviews = db.prepare(
      'SELECT * FROM reviews WHERE weekly_plan_id = ?'
    ).all(wp.id) as Record<string, unknown>[];

    const avgScore = reviews.length > 0
      ? reviews.reduce((sum, r) => sum + (r.overall_score as number), 0) / reviews.length
      : null;

    // Collect one-liners
    const oneLiners = reviews
      .filter(r => r.one_liner)
      .map(r => r.one_liner as string);

    // Collect photos from all reviews
    const allPhotos = reviews
      .flatMap(r => {
        if (!r.photos) return [];
        try {
          const parsed = typeof r.photos === 'string' ? JSON.parse(r.photos as string) : r.photos;
          return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
      }) as string[];

    return {
      id: wp.id,
      week_label: wp.week_label,
      status: wp.status,
      locked_plan: lockedPlan,
      avg_score: avgScore,
      review_count: reviews.length,
      one_liners: oneLiners,
      photos: allPhotos,
      created_at: wp.created_at,
    };
  });

  return Response.json({ history: result });
}
