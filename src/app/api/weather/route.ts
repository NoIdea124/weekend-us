import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import {
  geocodeAddress,
  fetchWeatherForecast,
  matchWeekendWeather,
} from '@/lib/amap';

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
    return Response.json({ weather: null });
  }

  let adcode = couple.adcode as string | null;

  if (!adcode) {
    const userRow = db.prepare('SELECT city FROM users WHERE id = ?').get(userId) as { city: string } | undefined;
    const city = (couple.address as string) || userRow?.city || '北京';
    const geo = await geocodeAddress(city);
    if (geo) {
      adcode = geo.adcode;
      db.prepare('UPDATE couples SET latitude = ?, longitude = ?, adcode = ? WHERE id = ?')
        .run(geo.lat, geo.lng, geo.adcode, couple.id);
    }
  }

  // Resolve city name
  const userRow2 = db.prepare('SELECT city FROM users WHERE id = ?').get(userId) as { city: string } | undefined;
  const city = userRow2?.city || '北京';

  if (!adcode) {
    return Response.json({ weather: null });
  }

  const forecast = await fetchWeatherForecast(adcode);
  if (!forecast) {
    return Response.json({ weather: null });
  }

  const weather = matchWeekendWeather(forecast);
  return Response.json({ weather, city });
}
