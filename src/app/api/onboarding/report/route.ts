import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { chatCompletion } from '@/lib/deepseek';
import { v4 as uuid } from 'uuid';

interface ReportData {
  compatibility_score: number;
  shared_interests: string[];
  complementary: string;
  suggestion: string;
  fun_fact: string;
}

// GET: return cached report or generate + store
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

  const coupleId = couple.id as string;

  // Get user names
  const userA = db.prepare('SELECT nickname FROM users WHERE id = ?').get(couple.user_a_id) as { nickname: string };
  const userB = db.prepare('SELECT nickname FROM users WHERE id = ?').get(couple.user_b_id) as { nickname: string };

  // Check for cached report
  const cached = db.prepare(
    'SELECT * FROM compatibility_reports WHERE couple_id = ?'
  ).get(coupleId) as Record<string, unknown> | undefined;

  if (cached) {
    return Response.json({
      report: {
        compatibility_score: cached.compatibility_score,
        shared_interests: JSON.parse(cached.shared_interests as string),
        complementary: cached.complementary,
        suggestion: cached.suggestion,
        fun_fact: cached.fun_fact,
      },
      user_a: userA.nickname,
      user_b: userB.nickname,
    });
  }

  // No cache — generate and store
  const report = await generateReport(db, couple, userA.nickname, userB.nickname);

  return Response.json({
    report,
    user_a: userA.nickname,
    user_b: userB.nickname,
  });
}

// POST: force regenerate report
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

  const userA = db.prepare('SELECT nickname FROM users WHERE id = ?').get(couple.user_a_id) as { nickname: string };
  const userB = db.prepare('SELECT nickname FROM users WHERE id = ?').get(couple.user_b_id) as { nickname: string };

  // Delete old cached report
  db.prepare('DELETE FROM compatibility_reports WHERE couple_id = ?').run(couple.id);

  const report = await generateReport(db, couple, userA.nickname, userB.nickname);

  return Response.json({
    success: true,
    report,
    user_a: userA.nickname,
    user_b: userB.nickname,
  });
}

async function generateReport(
  db: ReturnType<typeof getDb>,
  couple: Record<string, unknown>,
  userAName: string,
  userBName: string,
): Promise<ReportData> {
  const coupleId = couple.id as string;

  const userATags = db.prepare(
    'SELECT tag, weight FROM preference_tags WHERE couple_id = ? AND user_id = ?'
  ).all(coupleId, couple.user_a_id) as { tag: string; weight: number }[];

  const userBTags = db.prepare(
    'SELECT tag, weight FROM preference_tags WHERE couple_id = ? AND user_id = ?'
  ).all(coupleId, couple.user_b_id) as { tag: string; weight: number }[];

  const prompt = `你是 Weekend Us 的周末规划 AI。请根据以下数据，为一对情侣生成「周末默契报告」。

## 情侣信息
- ${userAName} 的偏好标签：${JSON.stringify(userATags)}
- ${userBName} 的偏好标签：${JSON.stringify(userBTags)}

## 输出要求（严格按照 JSON 格式输出，不要添加任何其他文字）
{
  "compatibility_score": <0-100的整数，表示默契指数>,
  "shared_interests": ["<共同爱好1>", "<共同爱好2>", ...],
  "complementary": "<互补领域描述，例如：小A 爱户外，小B 爱宅家>",
  "suggestion": "<AI 建议，例如：可以尝试'上午出门 + 下午宅家'的混搭模式>",
  "fun_fact": "<一个有趣的发现，例如：你们都偷偷喜欢美食，看来周末少不了吃>"
}`;

  let report: ReportData;
  try {
    const response = await chatCompletion([
      { role: 'system', content: '你是一个温暖有趣的周末规划AI助手。请严格按照JSON格式输出，不要添加markdown标记或其他文字。' },
      { role: 'user', content: prompt },
    ]);

    const jsonMatch = response.match(/\{[\s\S]*\}/);
    report = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(response);
  } catch {
    report = {
      compatibility_score: 72,
      shared_interests: ['美食', '手作', '探索'],
      complementary: `${userAName} 和 ${userBName} 有着互补的周末风格`,
      suggestion: '可以尝试"上午出门 + 下午宅家"的混搭模式',
      fun_fact: '你们的偏好组合非常有趣，AI正在学习中！',
    };
  }

  // Store in DB
  db.prepare(
    'INSERT INTO compatibility_reports (id, couple_id, compatibility_score, shared_interests, complementary, suggestion, fun_fact) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    uuid(),
    coupleId,
    report.compatibility_score,
    JSON.stringify(report.shared_interests),
    report.complementary,
    report.suggestion,
    report.fun_fact,
  );

  return report;
}
