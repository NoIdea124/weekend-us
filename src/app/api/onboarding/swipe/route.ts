import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const { results } = await request.json();
  // results: Array<{ cardId: string, tags: string[], action: 'like' | 'dislike' | 'superlike' }>

  if (!Array.isArray(results) || results.length === 0) {
    return Response.json({ error: '无效数据' }, { status: 400 });
  }

  const db = getDb();

  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '未绑定伴侣' }, { status: 400 });
  }

  // Aggregate tags with weights
  const tagWeights: Record<string, number> = {};
  const tagCounts: Record<string, number> = {};

  for (const result of results) {
    const weight = result.action === 'superlike' ? 1.0 : result.action === 'like' ? 0.8 : result.action === 'neutral' ? 0.5 : 0.1;
    const count = result.action === 'superlike' ? 2 : 1;

    for (const tag of result.tags) {
      if (!tagWeights[tag]) {
        tagWeights[tag] = 0;
        tagCounts[tag] = 0;
      }
      tagWeights[tag] += weight * count;
      tagCounts[tag] += count;
    }
  }

  // Normalize and insert
  const insertStmt = db.prepare(
    'INSERT OR REPLACE INTO preference_tags (id, couple_id, user_id, tag, weight, source) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const insertMany = db.transaction(() => {
    // 清除旧的偏好数据（支持重新测评）
    db.prepare(
      'DELETE FROM preference_tags WHERE couple_id = ? AND user_id = ? AND source = ?'
    ).run(couple.id, userId, 'onboarding');

    for (const [tag, totalWeight] of Object.entries(tagWeights)) {
      const avgWeight = Math.min(1.0, totalWeight / tagCounts[tag]);
      insertStmt.run(uuid(), couple.id, userId, tag, Number(avgWeight.toFixed(2)), 'onboarding');
    }
  });

  insertMany();

  const tags = db.prepare(
    'SELECT * FROM preference_tags WHERE couple_id = ? AND user_id = ?'
  ).all(couple.id, userId);

  return Response.json({ success: true, tags });
}
