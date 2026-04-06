import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const db = getDb();

  // Check if already in a couple
  const existing = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active');

  if (existing) {
    return Response.json({ error: '已绑定伴侣' }, { status: 400 });
  }

  const inviteCode = uuid().slice(0, 8).toUpperCase();

  return Response.json({
    invite_code: inviteCode,
    invite_link: `/invite/${inviteCode}`,
    inviter_id: userId,
  });
}
