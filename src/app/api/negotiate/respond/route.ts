import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

function getWeekLabel(): string {
  const now = new Date();
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now.getTime() - jan1.getTime()) / 86400000);
  const week = Math.ceil((days + jan1.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { negotiation_id, action } = body;
  // action: 'accept' | 'reject' | 'concede'

  if (!negotiation_id || !action) {
    return Response.json({ error: '缺少参数' }, { status: 400 });
  }

  if (!['accept', 'reject', 'concede'].includes(action)) {
    return Response.json({ error: '无效操作' }, { status: 400 });
  }

  const db = getDb();

  const negotiation = db.prepare('SELECT * FROM negotiations WHERE id = ?').get(negotiation_id) as Record<string, unknown> | undefined;
  if (!negotiation) {
    return Response.json({ error: '协商记录不存在' }, { status: 404 });
  }

  const weeklyPlan = db.prepare('SELECT * FROM weekly_plans WHERE id = ?').get(negotiation.weekly_plan_id) as Record<string, unknown>;
  const couple = db.prepare(
    'SELECT * FROM couples WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)'
  ).get(weeklyPlan.couple_id, userId, userId) as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '无权操作' }, { status: 403 });
  }

  const weekLabel = getWeekLabel();

  if (action === 'accept') {
    // Parse AI suggestion to create merged plan
    let suggestion;
    try {
      suggestion = typeof negotiation.ai_suggestion === 'string'
        ? JSON.parse(negotiation.ai_suggestion as string)
        : negotiation.ai_suggestion;
    } catch {
      return Response.json({ error: '解析建议失败' }, { status: 500 });
    }

    const merged = suggestion.merged_plan;
    if (!merged) {
      return Response.json({ error: '无可用折中方案' }, { status: 500 });
    }

    // Create the merged plan in DB
    const mergedPlanId = uuid();
    db.prepare(
      'INSERT INTO plans (id, weekly_plan_id, type, title, subtitle, schedule, budget_min, budget_max, weather, match_score_a, match_score_b, ai_reasoning) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      mergedPlanId,
      weeklyPlan.id,
      'merged',
      merged.title,
      merged.subtitle,
      JSON.stringify(merged.schedule),
      merged.budget_min || 200,
      merged.budget_max || 500,
      JSON.stringify({ saturday: { condition: '晴', temp_high: 25, temp_low: 16 }, sunday: { condition: '多云', temp_high: 24, temp_low: 15 } }),
      80,
      80,
      suggestion.suggestion || '协商折中方案'
    );

    // Update negotiation
    db.prepare('UPDATE negotiations SET merged_plan_id = ?, outcome = ? WHERE id = ?')
      .run(mergedPlanId, 'accepted', negotiation.id);

    // Lock the merged plan
    db.prepare('UPDATE weekly_plans SET status = ?, locked_plan_id = ? WHERE id = ?')
      .run('locked', mergedPlanId, weeklyPlan.id);

    return Response.json({
      success: true,
      action: 'accepted',
      locked_plan_id: mergedPlanId,
    });
  }

  if (action === 'concede') {
    const { concede_to_plan_id, reason } = body;
    if (!concede_to_plan_id) {
      return Response.json({ error: '缺少让步目标方案' }, { status: 400 });
    }

    // Record concession
    db.prepare(
      'INSERT INTO concession_log (id, couple_id, week_label, conceded_by, reason) VALUES (?, ?, ?, ?, ?)'
    ).run(uuid(), couple.id, weekLabel, userId, reason || '主动让步');

    // Update negotiation
    db.prepare('UPDATE negotiations SET outcome = ? WHERE id = ?')
      .run('accepted', negotiation.id);

    // Lock the conceded plan
    db.prepare('UPDATE weekly_plans SET status = ?, locked_plan_id = ? WHERE id = ?')
      .run('locked', concede_to_plan_id, weeklyPlan.id);

    return Response.json({
      success: true,
      action: 'conceded',
      locked_plan_id: concede_to_plan_id,
    });
  }

  // action === 'reject'
  db.prepare('UPDATE negotiations SET outcome = ? WHERE id = ?')
    .run('rejected', negotiation.id);

  // Check if more rounds available
  const round = negotiation.round as number;
  const canRetry = round < 3;

  return Response.json({
    success: true,
    action: 'rejected',
    can_retry: canRetry,
    current_round: round,
  });
}
