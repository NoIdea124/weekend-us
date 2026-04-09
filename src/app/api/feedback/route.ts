import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function GET(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const db = getDb();
  const feedbacks = db.prepare(
    `SELECT id, content, created_at FROM product_feedback ORDER BY created_at DESC`
  ).all();

  return Response.json({ feedbacks });
}

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { content } = body;

  if (!content || !content.trim()) {
    return Response.json({ error: '内容不能为空' }, { status: 400 });
  }

  const db = getDb();
  const id = uuid();
  db.prepare(
    'INSERT INTO product_feedback (id, user_id, content) VALUES (?, ?, ?)'
  ).run(id, userId, content.trim());

  const feedback = db.prepare(
    `SELECT id, content, created_at FROM product_feedback WHERE id = ?`
  ).get(id);

  return Response.json({ success: true, feedback });
}

export async function DELETE(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { id } = body;

  if (!id) {
    return Response.json({ error: '缺少 id' }, { status: 400 });
  }

  const db = getDb();
  db.prepare('DELETE FROM product_feedback WHERE id = ?').run(id);

  return Response.json({ success: true });
}
