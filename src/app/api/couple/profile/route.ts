import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { geocodeAddress } from '@/lib/amap';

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
    return Response.json({ couple: null, partner: null });
  }

  const partnerId = couple.user_a_id === userId ? couple.user_b_id : couple.user_a_id;
  const partner = db.prepare('SELECT * FROM users WHERE id = ?').get(partnerId);

  return Response.json({ couple, partner });
}

export async function PUT(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const db = getDb();

  const couple = db.prepare(
    'SELECT * FROM couples WHERE (user_a_id = ? OR user_b_id = ?) AND status = ?'
  ).get(userId, userId, 'active') as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '未绑定' }, { status: 400 });
  }

  // If address is provided, geocode it to get coordinates + adcode
  if (body.address && typeof body.address === 'string' && body.address.trim()) {
    const geo = await geocodeAddress(body.address.trim());
    if (geo) {
      body.latitude = geo.lat;
      body.longitude = geo.lng;
      body.adcode = geo.adcode;
    }
  }

  const updates: string[] = [];
  const values: unknown[] = [];

  for (const key of ['address', 'budget_min', 'budget_max', 'radius_km', 'push_day', 'push_time', 'has_car', 'latitude', 'longitude', 'adcode']) {
    if (body[key] !== undefined) {
      updates.push(`${key} = ?`);
      values.push(body[key]);
    }
  }

  if (updates.length > 0) {
    values.push(couple.id);
    db.prepare(`UPDATE couples SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  }

  const updated = db.prepare('SELECT * FROM couples WHERE id = ?').get(couple.id);
  return Response.json({ couple: updated });
}
