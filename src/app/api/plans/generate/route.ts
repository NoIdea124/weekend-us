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
  const recentPlans = db.prepare(
    `SELECT p.schedule FROM plans p
     JOIN weekly_plans wp ON p.weekly_plan_id = wp.id
     WHERE wp.couple_id = ?
     ORDER BY wp.created_at DESC
     LIMIT ?`
  ).all(coupleId, weeks * 9) as { schedule: string }[];

  const names = new Set<string>();
  for (const plan of recentPlans) {
    try {
      const schedule = typeof plan.schedule === 'string' ? JSON.parse(plan.schedule) : plan.schedule;
      // 兼容新格式（数组）和旧格式（{saturday, sunday}）
      if (Array.isArray(schedule)) {
        for (const item of schedule) {
          if (item?.poi?.name) names.add(item.poi.name);
        }
      } else {
        for (const day of [schedule?.saturday, schedule?.sunday]) {
          if (!Array.isArray(day)) continue;
          for (const item of day) {
            if (item?.poi?.name) names.add(item.poi.name);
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

  // ===== Step 2: Fetch real weather (for prompt context only) =====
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

  // ===== Step 3.5: Filter out recently visited POIs =====
  const recentPOINames = getRecentPOINames(db, coupleId, 8);
  if (recentPOINames.length > 0) {
    for (const label of Object.keys(poiPool)) {
      poiPool[label] = poiPool[label].filter(
        p => !recentPOINames.some(name => p.name === name || p.name.includes(name) || name.includes(p.name))
      );
    }
  }

  const hasPOIs = Object.values(poiPool).some(arr => arr.length > 0);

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

  // ===== Step 4: Build prompt =====
  const seasonal = getSeasonalContext();
  const seasonalHint = `\n## 当季信息\n${seasonal.promptHint}\n`;

  let prompt: string;
  if (hasPOIs) {
    const poiText = formatPOIPoolForPrompt(poiPool);
    const weatherText = weatherData
      ? `\n## 本周末天气（参考信息）\n${formatWeatherForPrompt(weatherData)}`
      : '';

    prompt = `你是 Weekend Us 的周末规划AI，核心理念：如果有个地方很有趣，去一个地方也足够了。

## 你的任务
从以下【真实POI数据】中挑选有趣的目的地，为一对情侣生成 9 个差异化方案（每种牌各3个）。每个方案是一次出行，安排 1-3 个地点。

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

## 三种方案牌（每种牌各出 3 个方案，共 9 个）

1. 🛡️ 安全牌（type: "safe"）× 3
   - 选双方偏好标签中权重最高的品类
   - 选评分最高、口碑最好的目的地
   - 节奏舒适，像是"我们最喜欢的那种周末"

2. 🧭 探索牌（type: "explore"）× 3
   - 选双方偏好中没涉及但可能感兴趣的新品类
   - 优先选择手作体验、特色展览、主题活动等互动性强的目的地
   - 有"第一次尝试"的新鲜感

3. 🎁 惊喜牌（type: "surprise"）× 3
   - 选最意想不到的目的地——小众、新开、当季限定、隐藏玩法
   - 可以跨品类混搭
   - 让人觉得"哇，原来附近还有这种地方"

## 核心规则

### 活动编排
- 每个方案安排 1-3 个地点（如果核心目的地够有趣，1个就够！不要凑数）
- 每个方案必须有 1 个"核心活动"——最值得去的目的地
- 其他活动是可选的"锦上添花"（比如顺路的特色餐厅）
- 不要安排"公园散步""商场逛街"等填充活动

### POI 使用
- 每个活动的 poi 必须从上面的真实POI数据中选择
- 直接使用提供的 name、address、lng、lat、distance_km、rating，不要修改
- 优先选择评分高（≥4.0）的目的地
- 9 个方案之间的核心活动尽量不要重复选同一个POI

### 活动描述
- activity 字段要具体、生动，说清楚"在这里做什么"
  - 好："在XX陶艺馆体验手工拉坯，两人合作完成一件作品"
  - 坏："参观商场"、"公园散步"

### 餐饮规则
- 普通吃饭不要作为独立活动
- 仅当餐厅本身是目的地级别（必吃榜、黑珍珠、网红打卡）时才可安排

### 交通
- 每个活动必须包含 transport 字段${hasCar ? '。该情侣有车，给出驾车建议和停车信息' : '。该情侣没有车，给出公共交通建议'}
${weatherData ? '\n### 天气参考\n- 如果下雨，优先安排室内活动' : ''}

### 当季特色
- 如果有当季特色POI，优先考虑安排在惊喜牌或探索牌中

### 心愿清单
- 如果心愿清单中有POI与附近POI匹配，必须优先安排在安全牌中

## JSON 格式（严格遵循，不要添加 markdown 标记或其他文字）
[
  {
    "type": "safe",
    "title": "方案标题（4-6个字，突出核心体验）",
    "subtitle": "一句话描述亮点",
    "schedule": [
      { "time": "10:00-12:00", "activity": "具体生动的活动描述", "poi": { "name": "POI名称", "address": "地址", "lng": 120.12, "lat": 30.29, "distance_km": 5, "rating": 4.5 }, "transport": "交通方式描述", "tags": ["标签1", "标签2"] }
    ],
    "budget_min": 200,
    "budget_max": 400,
    "match_score_a": 92,
    "match_score_b": 85,
    "ai_reasoning": "推荐理由"
  }
]`;
  } else {
    prompt = `你是 Weekend Us 的周末规划AI，核心理念：如果有个地方很有趣，去一个地方也足够了。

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
## 三种方案牌（每种牌各 3 个，共 9 个方案）
1. 🛡️ 安全牌（type: "safe"）× 3：选双方最喜欢的品类
2. 🧭 探索牌（type: "explore"）× 3：尝试新品类
3. 🎁 惊喜牌（type: "surprise"）× 3：小众/新开/意想不到的目的地

## 核心规则
- POI 必须是${city}真实存在的商户/景点/场馆，给出具体店名和地址
- 每个方案安排 1-3 个地点（够有趣就只安排 1 个，不要凑数）
- activity 描述要具体生动
- 不要安排"公园散步""商场逛街"等填充活动
- 餐饮仅在目的地级别时才安排
- 每个活动必须包含 transport 字段${hasCar ? '，有车，给出驾车建议' : '，没车，给出公共交通建议'}

## JSON 格式（严格遵循，不要添加 markdown 标记或其他文字）
[
  {
    "type": "safe",
    "title": "方案标题（4-6个字）",
    "subtitle": "一句话亮点",
    "schedule": [
      { "time": "10:00-12:00", "activity": "具体活动描述", "poi": { "name": "真实店名", "address": "地址", "distance_km": 5, "rating": 4.5 }, "transport": "交通描述", "tags": ["标签1"] }
    ],
    "budget_min": 200,
    "budget_max": 400,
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
        ? '你是专业的周末规划AI。核心理念：围绕一个真正有趣的目的地安排出行，而不是塞满平庸活动。从真实POI数据中选择最有趣的地点。严格按JSON数组格式输出9个方案（每种牌3个），不加markdown标记。'
        : '你是专业的周末规划AI。核心理念：围绕一个真正有趣的目的地安排出行，而不是塞满平庸活动。推荐真实存在的有趣商户和场所。严格按JSON数组格式输出9个方案（每种牌3个），不加markdown标记。'
      },
      { role: 'user', content: prompt },
    ]);

    const jsonMatch = response.match(/\[[\s\S]*\]/);
    plans = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(response);
  } catch {
    plans = getFallbackPlans(city, budgetMin, budgetMax, poiPool);
  }

  // ===== Step 5: Correct POI coordinates from pool =====
  if (hasPOIs) {
    const allPois = Object.values(poiPool).flat();
    for (const plan of plans) {
      correctPOICoordinates(plan.schedule, allPois);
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
        null, // weather no longer stored per-plan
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
function correctPOICoordinates(
  schedule: { poi?: Record<string, unknown> }[],
  allPois: AmapPOI[],
) {
  if (!Array.isArray(schedule)) return;
  for (const item of schedule) {
    if (!item.poi || !item.poi.name) continue;
    const poiName = String(item.poi.name);

    let match = allPois.find(p => p.name === poiName);
    if (!match) {
      match = allPois.find(p =>
        p.name.includes(poiName) || poiName.includes(p.name)
      );
    }

    if (match) {
      item.poi.lng = match.lng;
      item.poi.lat = match.lat;
      item.poi.address = match.address;
      item.poi.distance_km = match.distance_km;
      item.poi.rating = match.rating;
    } else {
      delete item.poi.lng;
      delete item.poi.lat;
    }
  }
}

function getFallbackPlans(
  city: string,
  budgetMin: number,
  budgetMax: number,
  poiPool: Record<string, AmapPOI[]>,
) {
  const pick = (label: string, idx: number) => {
    const pois = poiPool[label] || [];
    if (pois[idx]) {
      const p = pois[idx];
      return { name: p.name, address: p.address, distance_km: p.distance_km, rating: p.rating, lng: p.lng, lat: p.lat };
    }
    return null;
  };

  const labels = ['展览体验', '手作工坊', '文化场馆', '沉浸娱乐', '自然体验', '特色运动', '特色市集', '热门餐饮', '主题乐园', '文艺演出'];
  const pois = labels.map((l, i) => pick(l, 0) || pick(labels[i % labels.length], 1));

  const makePlan = (type: string, title: string, subtitle: string, poi: ReturnType<typeof pick>, reasoning: string, scoreA: number, scoreB: number) => ({
    type,
    title,
    subtitle,
    schedule: [
      { time: '10:00-12:30', activity: subtitle, poi: poi || { name: `${city}好去处`, address: city, distance_km: 5, rating: 4.5 }, transport: '出门出发', tags: [type] },
    ],
    budget_min: budgetMin,
    budget_max: budgetMax,
    match_score_a: scoreA,
    match_score_b: scoreB,
    ai_reasoning: reasoning,
  });

  return [
    makePlan('safe', '周末文化日', '看一场好展览', pois[0], '经典文艺周末', 85, 82),
    makePlan('safe', '自然放松日', '亲近自然放松身心', pois[4], '舒适自然的周末', 83, 85),
    makePlan('safe', '文化场馆游', '逛一座有趣的博物馆', pois[2], '增长见识的一天', 80, 84),
    makePlan('explore', '动手体验日', '一起做点什么', pois[1], '尝试没做过的事情', 78, 88),
    makePlan('explore', '市集淘宝日', '逛市集淘有趣的小物', pois[6], '发现生活中的小美好', 76, 82),
    makePlan('explore', '文艺探店日', '探访小众文艺空间', pois[9], '文艺青年的一天', 77, 80),
    makePlan('surprise', '肾上腺素周末', '来点刺激的', pois[3], '意想不到的体验', 75, 80),
    makePlan('surprise', '运动挑战日', '挑战一项新运动', pois[5], '突破舒适区', 72, 78),
    makePlan('surprise', '美食探险日', '探索一家话题餐厅', pois[7], '味蕾上的惊喜', 74, 82),
  ];
}
