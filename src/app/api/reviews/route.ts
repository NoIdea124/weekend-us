import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { weekly_plan_id, overall_score, best_moments, one_liner, revisit_intent, photos } = body;

  if (!weekly_plan_id || !overall_score) {
    return Response.json({ error: '缺少参数' }, { status: 400 });
  }

  if (overall_score < 1 || overall_score > 5) {
    return Response.json({ error: '评分范围 1-5' }, { status: 400 });
  }

  const db = getDb();

  // Verify user owns this weekly plan
  const weeklyPlan = db.prepare('SELECT * FROM weekly_plans WHERE id = ?').get(weekly_plan_id) as Record<string, unknown> | undefined;
  if (!weeklyPlan) {
    return Response.json({ error: '方案不存在' }, { status: 404 });
  }

  const couple = db.prepare(
    'SELECT * FROM couples WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)'
  ).get(weeklyPlan.couple_id, userId, userId) as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '无权操作' }, { status: 403 });
  }

  // Upsert review
  const existing = db.prepare(
    'SELECT id FROM reviews WHERE weekly_plan_id = ? AND user_id = ?'
  ).get(weekly_plan_id, userId) as { id: string } | undefined;

  const momentsJson = JSON.stringify(best_moments || []);
  const photosJson = JSON.stringify(photos || []);

  if (existing) {
    db.prepare(
      'UPDATE reviews SET overall_score = ?, best_moments = ?, one_liner = ?, revisit_intent = ?, photos = ? WHERE id = ?'
    ).run(overall_score, momentsJson, one_liner || null, revisit_intent || null, photosJson, existing.id);
  } else {
    db.prepare(
      'INSERT INTO reviews (id, weekly_plan_id, user_id, overall_score, best_moments, one_liner, revisit_intent, photos) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(uuid(), weekly_plan_id, userId, overall_score, momentsJson, one_liner || null, revisit_intent || null, photosJson);
  }

  // Mark weekly plan as completed if both reviewed
  const partnerId = couple.user_a_id === userId ? couple.user_b_id : couple.user_a_id;
  const partnerReview = db.prepare(
    'SELECT id FROM reviews WHERE weekly_plan_id = ? AND user_id = ?'
  ).get(weekly_plan_id, partnerId);

  if (partnerReview) {
    db.prepare('UPDATE weekly_plans SET status = ? WHERE id = ?')
      .run('completed', weekly_plan_id);
  }

  return Response.json({ success: true });
}

export async function GET(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const url = new URL(request.url);
  const weeklyPlanId = url.searchParams.get('weekly_plan_id');

  if (!weeklyPlanId) {
    return Response.json({ error: '缺少 weekly_plan_id' }, { status: 400 });
  }

  const db = getDb();

  const weeklyPlan = db.prepare('SELECT * FROM weekly_plans WHERE id = ?').get(weeklyPlanId) as Record<string, unknown> | undefined;
  if (!weeklyPlan) {
    return Response.json({ error: '方案不存在' }, { status: 404 });
  }

  const couple = db.prepare(
    'SELECT * FROM couples WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)'
  ).get(weeklyPlan.couple_id, userId, userId) as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '无权访问' }, { status: 403 });
  }

  const reviews = db.prepare(
    'SELECT * FROM reviews WHERE weekly_plan_id = ?'
  ).all(weeklyPlanId) as Record<string, unknown>[];

  // Parse best_moments JSON
  const parsed = reviews.map(r => ({
    ...r,
    best_moments: typeof r.best_moments === 'string' ? JSON.parse(r.best_moments as string) : r.best_moments,
    photos: typeof r.photos === 'string' ? JSON.parse(r.photos as string) : (r.photos || []),
  }));

  // Get locked plan info
  const lockedPlan = weeklyPlan.locked_plan_id
    ? db.prepare('SELECT * FROM plans WHERE id = ?').get(weeklyPlan.locked_plan_id) as Record<string, unknown> | undefined
    : null;

  const userA = db.prepare('SELECT id, nickname FROM users WHERE id = ?').get(couple.user_a_id) as Record<string, unknown>;
  const userB = db.prepare('SELECT id, nickname FROM users WHERE id = ?').get(couple.user_b_id) as Record<string, unknown>;

  return Response.json({
    weekly_plan: weeklyPlan,
    locked_plan: lockedPlan ? {
      ...lockedPlan,
      schedule: typeof lockedPlan.schedule === 'string' ? JSON.parse(lockedPlan.schedule as string) : lockedPlan.schedule,
    } : null,
    reviews: parsed,
    user_a: userA,
    user_b: userB,
  });
}
