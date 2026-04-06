import { getDb } from '@/lib/db';
import { createToken } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function POST(request: Request) {
  const { phone } = await request.json();

  if (!phone || phone.length !== 11) {
    return Response.json({ error: '手机号格式不正确' }, { status: 400 });
  }

  const db = getDb();

  // Find or create user
  let user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) as Record<string, unknown> | undefined;

  if (!user) {
    const id = uuid();
    const nickname = `用户${phone.slice(-4)}`;
    db.prepare('INSERT INTO users (id, phone, nickname) VALUES (?, ?, ?)').run(id, phone, nickname);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
  }

  const token = createToken({ userId: user.id as string, phone: user.phone as string });

  // Check if user has a couple
  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(user.id, user.id, 'active') as Record<string, unknown> | undefined;

  let partner = null;
  if (couple) {
    const partnerId = couple.user_a_id === user.id ? couple.user_b_id : couple.user_a_id;
    partner = db.prepare('SELECT * FROM users WHERE id = ?').get(partnerId);
  }

  return Response.json({
    token,
    user,
    couple: couple || null,
    partner,
  });
}
