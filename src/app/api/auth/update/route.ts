import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';

export async function PUT(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const db = getDb();

  const updates: string[] = [];
  const values: unknown[] = [];

  for (const key of ['nickname', 'avatar_url', 'city']) {
    if (body[key] !== undefined) {
      updates.push(`${key} = ?`);
      values.push(body[key]);
    }
  }

  if (updates.length > 0) {
    values.push(userId);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return Response.json({ user });
}
