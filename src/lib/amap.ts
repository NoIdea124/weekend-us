const AMAP_KEY = process.env.AMAP_KEY || '13c8bd7a8832f670e5b08e65c6c6db3a';
const AMAP_BASE = 'https://restapi.amap.com';

// ============ Types ============

export interface AmapGeocode {
  lng: number;
  lat: number;
  adcode: string;
  formatted_address: string;
}

export interface AmapWeatherDay {
  date: string;
  dayweather: string;
  nightweather: string;
  daytemp: string;
  nighttemp: string;
}

export interface AmapPOI {
  name: string;
  address: string;
  lng: number;
  lat: number;
  distance_km: number;
  rating: number;
  cost: number | null;
  type: string;
  opentime: string | null;
}

// ============ Geocoding ============

export async function geocodeAddress(address: string, city?: string): Promise<AmapGeocode | null> {
  try {
    let url = `${AMAP_BASE}/v3/geocode/geo?key=${AMAP_KEY}&address=${encodeURIComponent(address)}`;
    if (city) {
      url += `&city=${encodeURIComponent(city)}`;
    }
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== '1' || !data.geocodes?.length) return null;
    const geo = data.geocodes[0];
    const [lng, lat] = geo.location.split(',').map(Number);
    return {
      lng,
      lat,
      adcode: geo.adcode,
      formatted_address: geo.formatted_address,
    };
  } catch {
    return null;
  }
}

// ============ Weather ============

export async function fetchWeatherForecast(adcode: string): Promise<AmapWeatherDay[] | null> {
  try {
    const url = `${AMAP_BASE}/v3/weather/weatherInfo?key=${AMAP_KEY}&city=${adcode}&extensions=all`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== '1' || !data.forecasts?.length) return null;
    return data.forecasts[0].casts as AmapWeatherDay[];
  } catch {
    return null;
  }
}

// ============ POI Search ============

export async function searchPOINearby(
  lng: number,
  lat: number,
  keywords: string,
  radiusMeters: number,
  limit: number = 10,
): Promise<AmapPOI[]> {
  try {
    const url = `${AMAP_BASE}/v3/place/around?key=${AMAP_KEY}&location=${lng},${lat}&keywords=${encodeURIComponent(keywords)}&radius=${radiusMeters}&offset=${limit}&page=1&extensions=all`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== '1' || !data.pois?.length) return [];
    return data.pois.map((p: Record<string, unknown>) => parsePOI(p, lat, lng));
  } catch {
    return [];
  }
}

export async function searchPOIByKeyword(
  keywords: string,
  city: string,
  limit: number = 10,
): Promise<AmapPOI[]> {
  try {
    const url = `${AMAP_BASE}/v3/place/text?key=${AMAP_KEY}&keywords=${encodeURIComponent(keywords)}&city=${encodeURIComponent(city)}&offset=${limit}&page=1&extensions=all`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== '1' || !data.pois?.length) return [];
    return data.pois.map((p: Record<string, unknown>) => parsePOI(p, 0, 0));
  } catch {
    return [];
  }
}

function parsePOI(
  p: Record<string, unknown>,
  refLat: number,
  refLng: number,
): AmapPOI {
  const loc = (p.location as string) || '0,0';
  const [lng, lat] = loc.split(',').map(Number);
  const biz = (p.biz_ext as Record<string, string>) || {};
  const dist = p.distance
    ? Number(p.distance) / 1000
    : computeDistanceKm(refLat, refLng, lat, lng);

  return {
    name: (p.name as string) || '',
    address: (p.address as string) || '',
    lng,
    lat,
    distance_km: Math.round(dist * 10) / 10,
    rating: biz.rating ? parseFloat(biz.rating) : 0,
    cost: biz.cost ? parseFloat(biz.cost) : null,
    type: (p.type as string) || '',
    opentime: biz.opentime2 || biz.open_time || null,
  };
}

// ============ Helpers ============

export function computeDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (!lat1 && !lng1) return 0;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getUpcomingWeekendDates(): { saturday: string; sunday: string } {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 6=Sat

  let daysToSat: number;
  if (day === 6) {
    // Today is Saturday
    daysToSat = 0;
  } else if (day === 0) {
    // Today is Sunday — still use this weekend
    daysToSat = -1;
  } else {
    // Mon-Fri — next Saturday
    daysToSat = 6 - day;
  }

  const sat = new Date(now);
  sat.setDate(now.getDate() + daysToSat);
  const sun = new Date(sat);
  sun.setDate(sat.getDate() + 1);

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  return { saturday: fmt(sat), sunday: fmt(sun) };
}

export interface WeekendWeather {
  saturday: { condition: string; temp_high: number; temp_low: number };
  sunday: { condition: string; temp_high: number; temp_low: number };
}

export function matchWeekendWeather(forecast: AmapWeatherDay[]): WeekendWeather | null {
  if (!forecast || forecast.length === 0) return null;

  const weekendDates = getUpcomingWeekendDates();
  let satForecast = forecast.find(d => d.date === weekendDates.saturday);
  let sunForecast = forecast.find(d => d.date === weekendDates.sunday);

  // Fallback: if exact dates don't match, use last two days of forecast
  if (!satForecast || !sunForecast) {
    if (forecast.length >= 2) {
      satForecast = forecast[forecast.length - 2];
      sunForecast = forecast[forecast.length - 1];
    } else if (forecast.length === 1) {
      satForecast = forecast[0];
      sunForecast = forecast[0];
    } else {
      return null;
    }
  }

  return {
    saturday: {
      condition: satForecast.dayweather,
      temp_high: parseInt(satForecast.daytemp),
      temp_low: parseInt(satForecast.nighttemp),
    },
    sunday: {
      condition: sunForecast.dayweather,
      temp_high: parseInt(sunForecast.daytemp),
      temp_low: parseInt(sunForecast.nighttemp),
    },
  };
}

// ============ POI Categories for Plan Generation ============

export const POI_CATEGORIES = [
  { keywords: '餐厅', label: '餐厅' },
  { keywords: '咖啡厅', label: '咖啡厅' },
  { keywords: '公园|景点|风景区', label: '户外景点' },
  { keywords: '博物馆|美术馆|展览馆', label: '文化场馆' },
  { keywords: '电影院|剧院|演出', label: '演出娱乐' },
  { keywords: '商场|市集|购物中心', label: '购物' },
  { keywords: '运动|健身|游泳|球馆', label: '运动' },
  { keywords: '密室|桌游|游乐|KTV', label: '休闲娱乐' },
];

export async function searchPOIPool(
  lng: number,
  lat: number,
  radiusKm: number,
  limitPerCategory: number = 10,
): Promise<Record<string, AmapPOI[]>> {
  const radiusMeters = radiusKm * 1000;
  const results: Record<string, AmapPOI[]> = {};

  await Promise.all(
    POI_CATEGORIES.map(async (cat) => {
      const pois = await searchPOINearby(lng, lat, cat.keywords, radiusMeters, limitPerCategory);
      results[cat.label] = pois;
    }),
  );

  return results;
}

export function formatPOIPoolForPrompt(pool: Record<string, AmapPOI[]>): string {
  const sections: string[] = [];
  for (const [label, pois] of Object.entries(pool)) {
    if (pois.length === 0) continue;
    const items = pois.map(
      (p) =>
        `  - ${p.name} | 地址：${p.address} | 坐标：${p.lng},${p.lat} | 距离：${p.distance_km}km | 评分：${p.rating || '暂无'} | 人均：${p.cost ? '¥' + p.cost : '暂无'}`,
    );
    sections.push(`### ${label}\n${items.join('\n')}`);
  }
  return sections.join('\n\n');
}

export function formatWeatherForPrompt(weather: {
  saturday: { condition: string; temp_high: number; temp_low: number };
  sunday: { condition: string; temp_high: number; temp_low: number };
}): string {
  return `周六：${weather.saturday.condition}，${weather.saturday.temp_low}°-${weather.saturday.temp_high}°\n周日：${weather.sunday.condition}，${weather.sunday.temp_low}°-${weather.sunday.temp_high}°`;
}
