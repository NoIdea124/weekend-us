import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const { partner_phone } = await request.json();
  const db = getDb();

  // Find or auto-register partner (MVP: auto-create)
  let partner = db.prepare('SELECT * FROM users WHERE phone = ?').get(partner_phone) as Record<string, unknown> | undefined;
  if (!partner) {
    const partnerId = uuid();
    const nickname = `用户${partner_phone.slice(-4)}`;
    db.prepare('INSERT INTO users (id, phone, nickname) VALUES (?, ?, ?)').run(partnerId, partner_phone, nickname);
    partner = db.prepare('SELECT * FROM users WHERE id = ?').get(partnerId) as Record<string, unknown>;
  }

  if (partner.id === userId) {
    return Response.json({ error: '不能和自己绑定' }, { status: 400 });
  }

  // Check if either already has a couple
  const existing = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ? OR user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, partner.id, partner.id, 'active');

  if (existing) {
    return Response.json({ error: '其中一方已绑定' }, { status: 400 });
  }

  const coupleId = uuid();
  db.prepare(
    'INSERT INTO couples (id, user_a_id, user_b_id) VALUES (?, ?, ?)'
  ).run(coupleId, userId, partner.id);

  const couple = db.prepare('SELECT * FROM couples WHERE id = ?').get(coupleId);

  return Response.json({ couple, partner });
}
