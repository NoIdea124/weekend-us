import { getDb } from '@/lib/db';
import { getUserIdFromRequest } from '@/lib/auth';
import { chatCompletion } from '@/lib/deepseek';
import {
  geocodeAddress,
  fetchWeatherForecast,
  searchPOIPool,
  formatPOIPoolForPrompt,
  formatWeatherForPrompt,
  matchWeekendWeather,
  type AmapPOI,
  type WeekendWeather,
  getSeasonalContext,
} from '@/lib/amap';
import { v4 as uuid } from 'uuid';
import type Database from 'better-sqlite3';

/** 查询最近 N 周的方案中使用过的 POI 名称，用于去重 */
function getRecentPOINames(db: Database.Database, coupleId: string, weeks: number = 8): string[] {
  // 获取最近 N 周的 weekly_plans
  const recentPlans = db.prepare(
    `SELECT p.schedule FROM plans p
     JOIN weekly_plans wp ON p.weekly_plan_id = wp.id
     WHERE wp.couple_id = ?
     ORDER BY wp.created_at DESC
     LIMIT ?`
  ).all(coupleId, weeks * 3) as { schedule: string }[]; // 每周最多3个方案

  const names = new Set<string>();
  for (const plan of recentPlans) {
    try {
      const schedule = typeof plan.schedule === 'string' ? JSON.parse(plan.schedule) : plan.schedule;
      for (const day of [schedule?.saturday, schedule?.sunday]) {
        if (!Array.isArray(day)) continue;
        for (const item of day) {
          if (item?.poi?.name) {
            names.add(item.poi.name);
          }
        }
      }
    } catch { /* ignore parse errors */ }
  }
  return Array.from(names);
}

function getWeekLabel(): string {
  const now = new Date();
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now.getTime() - jan1.getTime()) / 86400000);
  const week = Math.ceil((days + jan1.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

export async function POST(request: Request) {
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

  const coupleId = couple.id as string;
  const weekLabel = getWeekLabel();

  // Check if plans already exist for this week
  const existing = db.prepare(
    'SELECT * FROM weekly_plans WHERE couple_id = ? AND week_label = ?'
  ).get(coupleId, weekLabel) as Record<string, unknown> | undefined;

  if (existing) {
    const plans = db.prepare(
      'SELECT * FROM plans WHERE weekly_plan_id = ?'
    ).all(existing.id);
    return Response.json({ weekly_plan: existing, plans });
  }

  // Gather user data
  const userA = db.prepare('SELECT * FROM users WHERE id = ?').get(couple.user_a_id) as Record<string, unknown>;
  const userB = db.prepare('SELECT * FROM users WHERE id = ?').get(couple.user_b_id) as Record<string, unknown>;

  const userATags = db.prepare(
    'SELECT tag, weight FROM preference_tags WHERE couple_id = ? AND user_id = ? ORDER BY weight DESC'
  ).all(coupleId, couple.user_a_id) as { tag: string; weight: number }[];

  const userBTags = db.prepare(
    'SELECT tag, weight FROM preference_tags WHERE couple_id = ? AND user_id = ? ORDER BY weight DESC'
  ).all(coupleId, couple.user_b_id) as { tag: string; weight: number }[];

  const city = (userA.city as string) || (userB.city as string) || '北京';
  const address = (couple.address as string) || '';
  const budgetMin = couple.budget_min as number;
  const budgetMax = couple.budget_max as number;
  const radiusKm = couple.radius_km as number;
  const hasCar = couple.has_car as number;

  // ===== Step 1: Get coordinates + adcode =====
  let lat = couple.latitude as number | null;
  let lng = couple.longitude as number | null;
  let adcode = couple.adcode as string | null;

  if (!lat || !lng || !adcode) {
    const geo = await geocodeAddress(address || city);
    if (geo) {
      lat = geo.lat;
      lng = geo.lng;
      adcode = geo.adcode;
      db.prepare('UPDATE couples SET latitude = ?, longitude = ?, adcode = ? WHERE id = ?')
        .run(lat, lng, adcode, coupleId);
    }
  }

  // ===== Step 2: Fetch real weather =====
  let weatherData: WeekendWeather | null = null;

  if (adcode) {
    const forecast = await fetchWeatherForecast(adcode);
    if (forecast) {
      weatherData = matchWeekendWeather(forecast);
    }
  }

  // ===== Step 3: Search real POIs =====
  let poiPool: Record<string, AmapPOI[]> = {};
  if (lat && lng) {
    poiPool = await searchPOIPool(lng, lat, radiusKm);
  }

  // ===== Step 3.5: Filter out recently visited POIs (last 8 weeks ≈ 2 months) =====
  const recentPOINames = getRecentPOINames(db, coupleId, 8);
  if (recentPOINames.length > 0) {
    for (const label of Object.keys(poiPool)) {
      poiPool[label] = poiPool[label].filter(
        p => !recentPOINames.some(name => p.name === name || p.name.includes(name) || name.includes(p.name))
      );
    }
  }

  const hasPOIs = Object.values(poiPool).some(arr => arr.length > 0);

  // Build recent history hint for the prompt
  const recentHistoryHint = recentPOINames.length > 0
    ? `\n## 最近去过的地方（必须避开，不要重复推荐！）\n${recentPOINames.join('、')}\n`
    : '';

  // ===== Step 3.6: Query wishlist =====
  const wishlistItems = db.prepare(
    'SELECT poi_name, poi_address, poi_lng, poi_lat, poi_rating, note FROM wishlist WHERE couple_id = ?'
  ).all(coupleId) as { poi_name: string; poi_address: string | null; poi_lng: number | null; poi_lat: number | null; poi_rating: number | null; note: string | null }[];

  const wishlistHint = wishlistItems.length > 0
    ? `\n## 心愿清单（请优先安排！）\n${wishlistItems.map(w => `- ${w.poi_name}${w.poi_address ? '（' + w.poi_address + '）' : ''}${w.note ? ' — ' + w.note : ''}`).join('\n')}\n`
    : '';

  // ===== Step 4: Build prompt with real data =====
  const seasonal = getSeasonalContext();
  const seasonalHint = `\n## 当季信息\n${seasonal.promptHint}\n`;

  let prompt: string;
  if (hasPOIs) {
    const poiText = formatPOIPoolForPrompt(poiPool);
    const weatherText = weatherData
      ? `\n## 本周末天气（真实数据）\n${formatWeatherForPrompt(weatherData)}`
      : '';

    prompt = `你是 Weekend Us 的周末规划AI，你的核心理念是：一天不用刻意去很多地方，如果有个地方很有趣，去一个地方也足够了。

## 你的任务
从以下【真实POI数据】中挑选有趣的目的地，为一对情侣生成 3 个差异化周末方案。

## 真实POI数据（来自高德地图，必须直接使用名称、地址和坐标，不要编造）

${poiText}
${weatherText}
${seasonalHint}
${recentHistoryHint}
${wishlistHint}
## 情侣信息
- 所在城市：${city}
- 常驻地址：${address || '未设置'}
- ${userA.nickname} 的偏好标签：${JSON.stringify(userATags)}
- ${userB.nickname} 的偏好标签：${JSON.stringify(userBTags)}
- 预算范围：¥${budgetMin}-${budgetMax}
- 出行半径：${radiusKm}km
- 是否有车：${hasCar ? '是' : '否'}

## 三种方案的差异化策略（必须严格区分）

1. 🛡️ 安全牌（type: "safe"）
   - 选择双方偏好标签中权重最高的品类
   - 选评分最高、口碑最好的目的地
   - 节奏舒适，不冒险，像是"我们最喜欢的那种周末"

2. 🧭 探索牌（type: "explore"）
   - 选择双方偏好中没涉及但可能感兴趣的新品类
   - 优先选择手作体验、特色展览、主题活动等互动性强的目的地
   - 有"第一次尝试"的新鲜感

3. 🎁 惊喜牌（type: "surprise"）
   - 选最意想不到的目的地——小众、新开、当季限定、隐藏玩法
   - 可以跨品类混搭（比如白天农场采摘 + 晚上Livehouse）
   - 让人觉得"哇，原来附近还有这种地方"

## 核心规则

### 活动编排
- 每天 1-3 个活动（如果核心活动够有趣，1个就够！不要为了凑数加无聊活动）
- 每天必须有且仅有 1 个"核心活动"——这是当天最值得去的目的地
- 其他活动是可选的"锦上添花"（比如顺路的特色餐厅、附近的咖啡馆）
- 不要安排"公园散步""商场逛街"这种无目的性的填充活动

### POI 使用
- 每个活动的 poi 必须从上面的真实POI数据中选择
- 直接使用提供的 name、address、lng、lat、distance_km、rating，不要修改
- 优先选择评分高（≥4.0）的目的地
- 三个方案之间的核心活动不要重复选同一个POI

### 活动描述
- activity 字段要具体、生动，说清楚"在这里做什么"
  - 好的例子："在XX陶艺馆体验手工拉坯，两人合作完成一件作品"
  - 好的例子："逛XX创意市集，淘手工首饰和古着"
  - 坏的例子："参观商场"、"公园散步"、"咖啡厅休息"

### 餐饮规则
- 普通吃饭不要作为独立活动安排
- 仅当餐厅本身是目的地级别（必吃榜、黑珍珠、网红打卡）时才可安排为活动
- 每个方案的主线是"去哪玩/体验什么"，不是"去哪吃"

### 交通
- 每个活动必须包含 transport 字段${hasCar ? '。该情侣有车，请给出驾车路线建议和停车信息（如"驾车约15分钟，商场地下停车场可停"）' : '。该情侣没有车，请给出公共交通建议（如"地铁2号线到xx站步行5分钟"或"公交xx路到xx站"）'}
${weatherData ? '\n### 天气\n- weather 字段使用提供的真实天气数据\n- 如果下雨，优先安排室内活动' : ''}

### 当季特色
- 如果POI数据中有当季特色（如春季赏花、夏季玩水等），优先考虑安排在惊喜牌或探索牌中

### 心愿清单
- 如果心愿清单中有POI与附近POI数据匹配，必须优先安排在安全牌中

## JSON 格式（严格遵循，不要添加 markdown 标记或其他文字）
[
  {
    "type": "safe",
    "title": "方案标题（4-6个字，突出核心体验）",
    "subtitle": "一句话描述核心活动的亮点",
    "schedule": {
      "saturday": [
        { "time": "10:00-12:00", "activity": "具体生动的活动描述", "poi": { "name": "POI名称", "address": "地址", "lng": 120.12, "lat": 30.29, "distance_km": 5, "rating": 4.5 }, "transport": "交通方式描述", "tags": ["标签1", "标签2"] }
      ],
      "sunday": [...]
    },
    "budget_min": 200,
    "budget_max": 400,
    "weather": {
      "saturday": { "condition": "${weatherData?.saturday.condition || '晴'}", "temp_high": ${weatherData?.saturday.temp_high || 25}, "temp_low": ${weatherData?.saturday.temp_low || 17} },
      "sunday": { "condition": "${weatherData?.sunday.condition || '晴'}", "temp_high": ${weatherData?.sunday.temp_high || 24}, "temp_low": ${weatherData?.sunday.temp_low || 16} }
    },
    "match_score_a": 92,
    "match_score_b": 85,
    "ai_reasoning": "推荐理由：说明为什么这个核心活动适合这对情侣，引用具体偏好标签"
  }
]`;
  } else {
    // Fallback: no POI data, let DeepSeek generate (original behavior)
    prompt = `你是 Weekend Us 的周末规划AI，核心理念：一天不用刻意去很多地方，如果有个地方很有趣，去一个地方也足够了。

## 输入信息
- 情侣所在城市：${city}
- 常驻地址：${address || '未设置'}
- ${userA.nickname} 的偏好标签：${JSON.stringify(userATags)}
- ${userB.nickname} 的偏好标签：${JSON.stringify(userBTags)}
- 预算范围：¥${budgetMin}-${budgetMax}
- 出行半径：${radiusKm}km
- 是否有车：${hasCar ? '是' : '否'}
${seasonalHint}
${recentHistoryHint}
${wishlistHint}
## 三种方案差异化
1. 🛡️ 安全牌（type: "safe"）：选双方最喜欢的品类，评分口碑最好的目的地
2. 🧭 探索牌（type: "explore"）：尝试新品类，手作/展览/主题活动等互动性强的目的地
3. 🎁 惊喜牌（type: "surprise"）：小众、新开、意想不到的目的地，跨品类混搭

## 核心规则
- POI 必须是${city}真实存在的商户、景点或场馆，给出具体店名和地址
- 每天 1-3 个活动，围绕 1 个核心目的地（够有趣就只安排 1 个，不要凑数）
- activity 描述要具体生动（好："在XX体验手工拉坯" 坏："公园散步"）
- 不要安排"公园散步""商场逛街""咖啡厅休息"等填充活动
- 餐饮仅在目的地级别（必吃榜、网红打卡）时才安排
- 每个活动必须包含 transport 字段${hasCar ? '，有车，给出驾车建议和停车信息' : '，没车，给出公共交通建议'}

## JSON 格式（严格遵循，不要添加 markdown 标记或其他文字）
[
  {
    "type": "safe",
    "title": "方案标题（4-6个字）",
    "subtitle": "一句话亮点",
    "schedule": {
      "saturday": [
        { "time": "10:00-12:00", "activity": "具体生动的活动描述", "poi": { "name": "真实店名", "address": "地址", "distance_km": 5, "rating": 4.5 }, "transport": "交通描述", "tags": ["标签1"] }
      ],
      "sunday": [...]
    },
    "budget_min": 200,
    "budget_max": 400,
    "weather": {
      "saturday": { "condition": "晴", "temp_high": 25, "temp_low": 17 },
      "sunday": { "condition": "多云", "temp_high": 24, "temp_low": 16 }
    },
    "match_score_a": 92,
    "match_score_b": 85,
    "ai_reasoning": "推荐理由"
  }
]`;
  }

  let plans;
  try {
    const response = await chatCompletion([
      { role: 'system', content: hasPOIs
        ? '你是专业的周末规划AI。核心理念：每天围绕一个真正有趣的目的地安排，而不是塞满平庸活动。你会收到来自高德地图的真实POI数据，请从中选择最有趣的地点来编排方案。严格按JSON数组格式输出3个方案，不加markdown标记。'
        : '你是专业的周末规划AI。核心理念：每天围绕一个真正有趣的目的地安排，而不是塞满平庸活动。请推荐真实存在的有趣商户和场所。严格按JSON数组格式输出3个方案，不加markdown标记。'
      },
      { role: 'user', content: prompt },
    ]);

    const jsonMatch = response.match(/\[[\s\S]*\]/);
    plans = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(response);
  } catch {
    plans = getFallbackPlans(city, budgetMin, budgetMax, poiPool, weatherData);
  }

  // ===== Step 5: Correct POI coordinates from pool =====
  // DeepSeek may fabricate lng/lat — match POI names back to the real pool data
  if (hasPOIs) {
    const allPois = Object.values(poiPool).flat();
    for (const plan of plans) {
      correctPOICoordinates(plan.schedule, allPois, city);
    }
  }

  // ===== Step 6: Force real weather into plans =====
  if (weatherData) {
    for (const plan of plans) {
      plan.weather = weatherData;
    }
  }

  // Create weekly plan record
  const weeklyPlanId = uuid();
  db.prepare(
    'INSERT INTO weekly_plans (id, couple_id, week_label, generated_at) VALUES (?, ?, ?, datetime(\'now\'))'
  ).run(weeklyPlanId, coupleId, weekLabel);

  // Insert each plan
  const insertPlan = db.prepare(
    'INSERT INTO plans (id, weekly_plan_id, type, title, subtitle, schedule, budget_min, budget_max, weather, match_score_a, match_score_b, ai_reasoning) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );

  const insertMany = db.transaction(() => {
    for (const plan of plans) {
      insertPlan.run(
        uuid(),
        weeklyPlanId,
        plan.type,
        plan.title,
        plan.subtitle,
        JSON.stringify(plan.schedule),
        plan.budget_min,
        plan.budget_max,
        JSON.stringify(plan.weather),
        plan.match_score_a,
        plan.match_score_b,
        plan.ai_reasoning
      );
    }
  });

  insertMany();

  const weeklyPlan = db.prepare('SELECT * FROM weekly_plans WHERE id = ?').get(weeklyPlanId);
  const savedPlans = db.prepare('SELECT * FROM plans WHERE weekly_plan_id = ?').all(weeklyPlanId);

  return Response.json({ weekly_plan: weeklyPlan, plans: savedPlans });
}

// Match DeepSeek-generated POI names back to the real Amap POI pool and correct coordinates.
// Uses fuzzy name matching (substring) since DeepSeek may slightly alter names.
function correctPOICoordinates(
  schedule: { saturday?: { poi?: Record<string, unknown> }[]; sunday?: { poi?: Record<string, unknown> }[] },
  allPois: AmapPOI[],
  city: string,
) {
  const days = [schedule.saturday, schedule.sunday].filter(Boolean);
  for (const items of days) {
    if (!items) continue;
    for (const item of items) {
      if (!item.poi || !item.poi.name) continue;
      const poiName = String(item.poi.name);

      // Try exact match first
      let match = allPois.find(p => p.name === poiName);

      // Fuzzy: check if pool POI name contains the generated name or vice versa
      if (!match) {
        match = allPois.find(p =>
          p.name.includes(poiName) || poiName.includes(p.name)
        );
      }

      if (match) {
        // Overwrite with real coordinates from Amap
        item.poi.lng = match.lng;
        item.poi.lat = match.lat;
        item.poi.address = match.address;
        item.poi.distance_km = match.distance_km;
        item.poi.rating = match.rating;
      } else {
        // No match in pool — remove potentially fabricated coordinates
        // MapModal will re-geocode with city context at display time
        delete item.poi.lng;
        delete item.poi.lat;
      }
    }
  }
}

function getFallbackPlans(
  city: string,
  budgetMin: number,
  budgetMax: number,
  poiPool: Record<string, AmapPOI[]>,
  weatherData: { saturday: { condition: string; temp_high: number; temp_low: number }; sunday: { condition: string; temp_high: number; temp_low: number } } | null,
) {
  const weather = weatherData || {
    saturday: { condition: '晴', temp_high: 26, temp_low: 18 },
    sunday: { condition: '多云', temp_high: 24, temp_low: 17 },
  };

  const pick = (label: string, idx: number) => {
    const pois = poiPool[label] || [];
    if (pois[idx]) {
      const p = pois[idx];
      return { name: p.name, address: p.address, distance_km: p.distance_km, rating: p.rating, lng: p.lng, lat: p.lat };
    }
    return null;
  };

  const exhibit = pick('展览体验', 0);
  const craft = pick('手作工坊', 0);
  const culture = pick('文化场馆', 0);
  const immersive = pick('沉浸娱乐', 0);
  const nature = pick('自然体验', 0);
  const sport = pick('特色运动', 0);
  const market = pick('特色市集', 0);
  const dining = pick('热门餐饮', 0);

  return [
    {
      type: 'safe',
      title: '周末文化日',
      subtitle: '看一场好展览，享受慢节奏的一天',
      schedule: {
        saturday: [
          { time: '10:00-12:30', activity: '看展览，沉浸在艺术氛围中', poi: exhibit || culture || { name: `${city}美术馆`, address: city, distance_km: 5, rating: 4.5 }, transport: '出门出发', tags: ['文艺', '体验'] },
        ],
        sunday: [
          { time: '14:00-17:00', activity: '探访自然，散步拍照', poi: nature || { name: `${city}植物园`, address: city, distance_km: 6, rating: 4.4 }, transport: '出门出发', tags: ['自然', '放松'] },
        ],
      },
      budget_min: budgetMin,
      budget_max: budgetMax,
      weather,
      match_score_a: 85,
      match_score_b: 82,
      ai_reasoning: '经典文艺周末，节奏舒适不赶场。',
    },
    {
      type: 'explore',
      title: '动手体验日',
      subtitle: '一起做点什么，带走亲手做的作品',
      schedule: {
        saturday: [
          { time: '13:00-16:00', activity: '体验手工制作，合作完成一件作品', poi: craft || { name: '手工工坊', address: city, distance_km: 4, rating: 4.6 }, transport: '出门出发', tags: ['手作', '体验'] },
        ],
        sunday: [
          { time: '10:00-12:00', activity: '逛周末市集，淘有趣的小物', poi: market || { name: '创意市集', address: city, distance_km: 3, rating: 4.3 }, transport: '出门出发', tags: ['逛街', '文艺'] },
        ],
      },
      budget_min: Math.round(budgetMin * 0.8),
      budget_max: Math.round(budgetMax * 0.9),
      weather,
      match_score_a: 78,
      match_score_b: 88,
      ai_reasoning: '尝试没做过的事情，带来新鲜感。',
    },
    {
      type: 'surprise',
      title: '肾上腺素周末',
      subtitle: '打破日常，来点刺激的',
      schedule: {
        saturday: [
          { time: '14:00-17:00', activity: '挑战一项刺激的体验活动', poi: immersive || sport || { name: '密室逃脱', address: city, distance_km: 5, rating: 4.7 }, transport: '出门出发', tags: ['冒险', '刺激'] },
        ],
        sunday: [
          { time: '10:30-12:30', activity: '尝试口碑爆棚的特色餐厅', poi: dining || { name: '话题餐厅', address: city, distance_km: 3, rating: 4.5 }, transport: '出门出发', tags: ['美食', '探索'] },
        ],
      },
      budget_min: Math.round(budgetMin * 1.1),
      budget_max: budgetMax,
      weather,
      match_score_a: 75,
      match_score_b: 80,
      ai_reasoning: '意想不到的组合，制造周末惊喜！',
    },
  ];
}
