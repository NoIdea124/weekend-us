import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const { answers } = await request.json();
  // answers: Array<{ question_key: string, answer_key: string }>

  if (!Array.isArray(answers) || answers.length === 0) {
    return Response.json({ error: '无效数据' }, { status: 400 });
  }

  const db = getDb();

  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '未绑定伴侣' }, { status: 400 });
  }

  const partnerId = couple.user_a_id === userId ? couple.user_b_id : couple.user_a_id;

  const insertStmt = db.prepare(
    'INSERT INTO partner_profiles (id, couple_id, profiler_id, profilee_id, question_key, answer_key) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const insertMany = db.transaction(() => {
    for (const answer of answers) {
      insertStmt.run(uuid(), couple.id, userId, partnerId, answer.question_key, answer.answer_key);
    }
  });

  insertMany();

  return Response.json({ success: true });
}
