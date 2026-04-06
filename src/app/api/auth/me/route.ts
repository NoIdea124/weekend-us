import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

export async function GET(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) {
    return Response.json({ error: '用户不存在' }, { status: 404 });
  }

  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  let partner = null;
  if (couple) {
    const partnerId = couple.user_a_id === userId ? couple.user_b_id : couple.user_a_id;
    partner = db.prepare('SELECT * FROM users WHERE id = ?').get(partnerId);
  }

  return Response.json({ user, couple: couple || null, partner });
}
