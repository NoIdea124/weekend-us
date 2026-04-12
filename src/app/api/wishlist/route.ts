import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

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

  const items = db.prepare(
    `SELECT w.*, u.nickname as added_by_name
     FROM wishlist w
     LEFT JOIN users u ON w.user_id = u.id
     WHERE w.couple_id = ?
     ORDER BY w.created_at DESC`
  ).all(couple.id);

  return Response.json({ items });
}

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { poi_name, poi_address, poi_lng, poi_lat, poi_rating, note } = body;

  if (!poi_name || !poi_name.trim()) {
    return Response.json({ error: 'poi_name 不能为空' }, { status: 400 });
  }

  const db = getDb();
  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '未绑定伴侣' }, { status: 400 });
  }

  // Check for duplicate
  const existing = db.prepare(
    'SELECT id FROM wishlist WHERE couple_id = ? AND poi_name = ?'
  ).get(couple.id, poi_name.trim());

  if (existing) {
    return Response.json({ error: '已在心愿清单中' }, { status: 409 });
  }

  const id = uuid();
  db.prepare(
    'INSERT INTO wishlist (id, couple_id, user_id, poi_name, poi_address, poi_lng, poi_lat, poi_rating, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, couple.id, userId, poi_name.trim(), poi_address || null, poi_lng || null, poi_lat || null, poi_rating || null, note || null);

  const item = db.prepare(
    `SELECT w.*, u.nickname as added_by_name
     FROM wishlist w
     LEFT JOIN users u ON w.user_id = u.id
     WHERE w.id = ?`
  ).get(id);

  return Response.json({ success: true, item });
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
  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '未绑定伴侣' }, { status: 400 });
  }

  // Verify the wishlist item belongs to this couple
  const item = db.prepare(
    'SELECT id FROM wishlist WHERE id = ? AND couple_id = ?'
  ).get(id, couple.id);

  if (!item) {
    return Response.json({ error: '心愿不存在' }, { status: 404 });
  }

  db.prepare('DELETE FROM wishlist WHERE id = ?').run(id);
  return Response.json({ success: true });
}
