import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { chatCompletion } from '@/lib/deepseek';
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

  const db = getDb();

  // Find couple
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

  if (!weeklyPlan || weeklyPlan.status !== 'negotiation') {
    return Response.json({ error: '当前不需要协商' }, { status: 400 });
  }

  // Check existing negotiation round
  const existingNeg = db.prepare(
    'SELECT * FROM negotiations WHERE weekly_plan_id = ? ORDER BY round DESC LIMIT 1'
  ).get(weeklyPlan.id) as Record<string, unknown> | undefined;

  const round = existingNeg ? (existingNeg.round as number) + 1 : 1;

  if (round > 3) {
    return Response.json({ error: '已达最大协商轮数' }, { status: 400 });
  }

  // Get all plans and votes for context
  const plans = db.prepare('SELECT * FROM plans WHERE weekly_plan_id = ?').all(weeklyPlan.id) as Record<string, unknown>[];
  const planIds = plans.map(p => p.id as string);

  const votes = db.prepare(
    `SELECT * FROM votes WHERE plan_id IN (${planIds.map(() => '?').join(',')})`
  ).all(...planIds) as Record<string, unknown>[];

  const userA = db.prepare('SELECT * FROM users WHERE id = ?').get(couple.user_a_id) as Record<string, unknown>;
  const userB = db.prepare('SELECT * FROM users WHERE id = ?').get(couple.user_b_id) as Record<string, unknown>;

  // Build vote summary for AI
  const voteSummary = plans.map(p => {
    const vA = votes.find(v => v.plan_id === p.id && v.user_id === couple.user_a_id);
    const vB = votes.find(v => v.plan_id === p.id && v.user_id === couple.user_b_id);
    return {
      title: p.title,
      type: p.type,
      vote_a: vA ? vA.vote : 'none',
      vote_b: vB ? vB.vote : 'none',
      subtitle: p.subtitle,
    };
  });

  // Get concession history
  const concessions = db.prepare(
    'SELECT * FROM concession_log WHERE couple_id = ? ORDER BY created_at DESC LIMIT 5'
  ).all(couple.id) as Record<string, unknown>[];

  const concessionInfo = concessions.length > 0
    ? `历史让步记录：${concessions.map(c => `${c.conceded_by === couple.user_a_id ? userA.nickname : userB.nickname} 让步过 (${c.reason})`).join('；')}`
    : '暂无历史让步记录';

  let aiSuggestion: string;
  try {
    const prompt = `你是 Weekend Us 的协商调解 AI。一对情侣对本周方案意见不一致，需要你帮忙调解。

## 投票情况
${voteSummary.map(v => `- 【${v.type === 'safe' ? '安全牌' : v.type === 'explore' ? '探索牌' : '惊喜牌'}】${v.title}（${v.subtitle}）
  ${userA.nickname}: ${v.vote_a === 'love' ? '想去' : v.vote_a === 'okay' ? '再想想' : '不想去'}
  ${userB.nickname}: ${v.vote_b === 'love' ? '想去' : v.vote_b === 'okay' ? '再想想' : '不想去'}`).join('\n')}

## 公平性参考
${concessionInfo}

## 当前协商轮次
第 ${round} 轮（最多 3 轮）

## 要求
请根据双方的投票偏好差异，生成一个折中方案建议。输出严格 JSON 格式：
{
  "analysis": "简要分析分歧点（50字以内）",
  "suggestion": "你的调解建议（100字以内，具体说明如何融合双方偏好）",
  "merged_plan": {
    "title": "折中方案标题（4-6字）",
    "subtitle": "描述（15字以内）",
    "schedule": {
      "saturday": [
        { "time": "10:00-12:00", "activity": "活动名", "tags": ["标签"] }
      ],
      "sunday": [
        { "time": "10:00-12:00", "activity": "活动名", "tags": ["标签"] }
      ]
    },
    "budget_min": 200,
    "budget_max": 400
  },
  "concession_suggestion": "${userA.nickname}" 或 "${userB.nickname}"（建议哪方本次让步，基于公平性）
}`;

    const result = await chatCompletion([
      { role: 'system', content: '你是协商调解AI，只输出JSON，不加markdown标记。' },
      { role: 'user', content: prompt },
    ]);

    aiSuggestion = result.trim();
    // Strip markdown code block if present
    if (aiSuggestion.startsWith('```')) {
      aiSuggestion = aiSuggestion.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    }
  } catch {
    // Fallback suggestion
    aiSuggestion = JSON.stringify({
      analysis: '双方对活动类型有不同偏好',
      suggestion: `建议将${voteSummary[0]?.title || '方案A'}中双方都能接受的活动保留，替换有分歧的部分`,
      merged_plan: {
        title: '周末折中方案',
        subtitle: '融合双方偏好',
        schedule: {
          saturday: [{ time: '10:00-12:00', activity: '户外散步', tags: ['休闲'] }, { time: '14:00-16:00', activity: '咖啡下午茶', tags: ['美食'] }],
          sunday: [{ time: '10:00-12:00', activity: '逛创意市集', tags: ['探索'] }, { time: '14:00-16:00', activity: '看电影', tags: ['娱乐'] }],
        },
        budget_min: 200,
        budget_max: 400,
      },
      concession_suggestion: userA.nickname,
    });
  }

  // Store negotiation record
  const negId = uuid();
  db.prepare(
    'INSERT INTO negotiations (id, weekly_plan_id, round, ai_suggestion, outcome) VALUES (?, ?, ?, ?, ?)'
  ).run(negId, weeklyPlan.id, round, aiSuggestion, null);

  return Response.json({
    negotiation: {
      id: negId,
      round,
      ai_suggestion: JSON.parse(aiSuggestion),
    },
    votes_summary: voteSummary,
    user_a: { id: couple.user_a_id, nickname: userA.nickname },
    user_b: { id: couple.user_b_id, nickname: userB.nickname },
  });
}
