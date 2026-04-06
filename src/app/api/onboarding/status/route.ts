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

  const userAId = couple.user_a_id as string;
  const userBId = couple.user_b_id as string;
  const coupleId = couple.id as string;

  // Check preference tags for each user
  const userATagCount = (db.prepare(
    'SELECT COUNT(*) as cnt FROM preference_tags WHERE couple_id = ? AND user_id = ?'
  ).get(coupleId, userAId) as { cnt: number }).cnt;

  const userBTagCount = (db.prepare(
    'SELECT COUNT(*) as cnt FROM preference_tags WHERE couple_id = ? AND user_id = ?'
  ).get(coupleId, userBId) as { cnt: number }).cnt;

  // Get nicknames
  const userA = db.prepare('SELECT nickname FROM users WHERE id = ?').get(userAId) as { nickname: string };
  const userB = db.prepare('SELECT nickname FROM users WHERE id = ?').get(userBId) as { nickname: string };

  const partnerId = userId === userAId ? userBId : userAId;
  const partnerName = userId === userAId ? userB.nickname : userA.nickname;

  const mySwipeDone = userId === userAId ? userATagCount > 0 : userBTagCount > 0;
  const partnerSwipeDone = userId === userAId ? userBTagCount > 0 : userATagCount > 0;

  const bothComplete = userATagCount > 0 && userBTagCount > 0;

  return Response.json({
    my_id: userId,
    partner_id: partnerId,
    partner_name: partnerName,
    my_swipe_done: mySwipeDone,
    partner_swipe_done: partnerSwipeDone,
    both_complete: bothComplete,
  });
}
