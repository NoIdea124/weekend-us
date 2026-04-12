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
  // 核心体验类
  { keywords: '展览|艺术展|画展|沉浸式', label: '展览体验' },
  { keywords: '手作|陶艺|DIY|工坊|工作室', label: '手作工坊' },
  { keywords: '主题乐园|游乐园|水上乐园|乐园', label: '主题乐园' },
  { keywords: '密室逃脱|剧本杀|沉浸式剧场', label: '沉浸娱乐' },
  { keywords: '市集|创意市集|夜市|集市', label: '特色市集' },
  { keywords: '植物园|花园|花海|农场|采摘', label: '自然体验' },
  // 经典品类
  { keywords: '博物馆|美术馆|科技馆|天文馆', label: '文化场馆' },
  { keywords: '攀岩|射箭|卡丁车|滑雪|溜冰|骑马', label: '特色运动' },
  // 配角
  { keywords: '网红餐厅|必吃榜|黑珍珠', label: '热门餐饮' },
  { keywords: '独立书店|Livehouse|小剧场|演出', label: '文艺演出' },
];

// ============ Seasonal / Holiday Context ============

export interface SeasonalContext {
  season: string;
  extraCategories: { keywords: string; label: string }[];
  promptHint: string;
}

export function getSeasonalContext(): SeasonalContext {
  const now = new Date();
  const month = now.getMonth() + 1;
  const day = now.getDate();

  let season: string;
  let extraCategories: { keywords: string; label: string }[];

  if (month >= 3 && month <= 5) {
    season = '春季';
    extraCategories = [
      { keywords: '赏花|樱花|桃花|花海|花展', label: '春季赏花' },
      { keywords: '踏青|郊游|徒步|骑行|露营', label: '春季踏青' },
    ];
  } else if (month >= 6 && month <= 8) {
    season = '夏季';
    extraCategories = [
      { keywords: '水上乐园|游泳|漂流|水上', label: '夏季玩水' },
      { keywords: '夜市|美食街|大排档|烧烤', label: '夏夜美食' },
    ];
  } else if (month >= 9 && month <= 11) {
    season = '秋季';
    extraCategories = [
      { keywords: '赏秋|红叶|银杏|秋景', label: '秋季赏景' },
      { keywords: '温泉|泡汤|养生', label: '秋冬温泉' },
    ];
  } else {
    season = '冬季';
    extraCategories = [
      { keywords: '滑雪|滑冰|冰雪|雪场', label: '冬季冰雪' },
      { keywords: '温泉|泡汤|养生|汤泉', label: '冬季温泉' },
    ];
  }

  // 检测2周内的节日
  const holidays: string[] = [];
  const check = (m: number, d: number, name: string) => {
    const h = new Date(now.getFullYear(), m - 1, d);
    const diff = (h.getTime() - now.getTime()) / 86400000;
    if (diff >= -1 && diff <= 14) holidays.push(name);
  };

  check(1, 1, '元旦');
  check(2, 14, '情人节');
  check(5, 1, '劳动节');
  check(5, 20, '520');
  check(10, 1, '国庆节');
  check(12, 24, '平安夜');
  check(12, 25, '圣诞节');
  // 2026 农历近似
  if (now.getFullYear() === 2026) {
    check(2, 17, '春节');
    check(4, 5, '清明节');
    check(5, 31, '端午节');
    check(8, 28, '七夕');
    check(10, 4, '中秋节');
  }

  // 节日追加类别
  if (holidays.some(h => h.includes('情人') || h.includes('七夕') || h === '520')) {
    extraCategories.push({ keywords: '约会|浪漫|情侣|烛光晚餐', label: '浪漫约会' });
  }
  if (holidays.some(h => h.includes('圣诞') || h.includes('平安夜'))) {
    extraCategories.push({ keywords: '圣诞|圣诞集市|灯光秀', label: '圣诞活动' });
  }

  let promptHint = `当前季节：${season}。`;
  if (holidays.length > 0) {
    promptHint += `即将到来的节日：${holidays.join('、')}。请考虑安排应景的节日/当季特色活动。`;
  } else {
    promptHint += `推荐安排当季特色活动。`;
  }

  // suppress unused warning
  void day;

  return { season, extraCategories, promptHint };
}

export async function searchPOIPool(
  lng: number,
  lat: number,
  radiusKm: number,
  limitPerCategory: number = 6,
): Promise<Record<string, AmapPOI[]>> {
  const radiusMeters = radiusKm * 1000;
  const results: Record<string, AmapPOI[]> = {};

  const seasonal = getSeasonalContext();
  const allCategories = [...POI_CATEGORIES, ...seasonal.extraCategories];

  await Promise.all(
    allCategories.map(async (cat) => {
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
    // 优先展示高评分 POI，过滤低质量结果
    const rated = pois.filter(p => p.rating >= 3.5);
    const toShow = rated.length >= 3 ? rated : pois;
    const sorted = [...toShow].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    const items = sorted.map(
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
