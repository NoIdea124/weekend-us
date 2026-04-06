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
} from '@/lib/amap';
import { v4 as uuid } from 'uuid';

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
  const hasPOIs = Object.values(poiPool).some(arr => arr.length > 0);

  // ===== Step 4: Build prompt with real data =====
  let prompt: string;
  if (hasPOIs) {
    const poiText = formatPOIPoolForPrompt(poiPool);
    const weatherText = weatherData
      ? `\n## 本周末天气（真实数据）\n${formatWeatherForPrompt(weatherData)}`
      : '';

    prompt = `你是 Weekend Us 的周末规划AI。请从以下【真实POI数据】中选择合适的地点，为一对情侣生成 3 个差异化的周末方案。

## 真实POI数据（来自高德地图，请直接使用这些地点的名称和地址，不要修改或编造）

${poiText}
${weatherText}

## 情侣信息
- 所在城市：${city}
- 常驻地址：${address || '未设置'}
- ${userA.nickname} 的偏好标签：${JSON.stringify(userATags)}
- ${userB.nickname} 的偏好标签：${JSON.stringify(userBTags)}
- 预算范围：¥${budgetMin}-${budgetMax}
- 出行半径：${radiusKm}km
- 是否有车：${hasCar ? '是' : '否'}

## 输出要求
生成 3 个方案，严格遵循以下差异化策略：
1. 🛡️ 安全牌（type: "safe"）：基于双方高分偏好的经典组合
2. 🧭 探索牌（type: "explore"）：偏好匹配但尝试新品类
3. 🎁 惊喜牌（type: "surprise"）：跨品类推荐或有趣的混搭

## 关键要求
- 每个活动的 poi 必须从上面提供的真实POI数据中选择，直接使用提供的 name、address 和坐标
- distance_km、rating、lng、lat 也直接使用提供的数据，不要修改
- 你的创造力用在：活动编排、时间安排、标题命名、推荐理由、match_score 计算
- 每个方案周六和周日各 2-4 个活动
- 预算在 ¥${budgetMin}-${budgetMax} 范围内${weatherData ? '\n- weather 字段使用提供的真实天气数据' : ''}
- 每个活动必须包含 transport 字段，描述从上一个地点到当前地点的交通方式${hasCar ? '。该情侣有车，请给出驾车路线建议和停车信息（如"驾车约15分钟，商场地下停车场可停"）' : '。该情侣没有车，请给出公共交通建议（如"地铁2号线到xx站步行5分钟"或"公交xx路到xx站"）'}

## JSON 格式（严格遵循，不要添加 markdown 标记或其他文字）
[
  {
    "type": "safe",
    "title": "方案标题（4-6个字）",
    "subtitle": "副标题（描述关键活动）",
    "schedule": {
      "saturday": [
        { "time": "10:00-12:00", "activity": "具体活动描述", "poi": { "name": "POI名称", "address": "地址", "lng": 120.12, "lat": 30.29, "distance_km": 5, "rating": 4.5 }, "transport": "${hasCar ? '驾车约15分钟，商场B1停车场' : '地铁x号线到xx站，步行5分钟'}", "tags": ["标签1", "标签2"] }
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
    "ai_reasoning": "推荐理由，引用具体偏好数据"
  }
]

## 约束
- 所有 POI 必须从提供的数据中选取
- 活动安排考虑实际时间和交通
- 三个方案风格明确不同`;
  } else {
    // Fallback: no POI data, let DeepSeek generate (original behavior)
    prompt = `你是 Weekend Us 的周末规划AI，请为一对情侣生成 3 个差异化的周末方案。

## 输入信息
- 情侣所在城市：${city}
- 常驻地址：${address || '未设置'}
- ${userA.nickname} 的偏好标签：${JSON.stringify(userATags)}
- ${userB.nickname} 的偏好标签：${JSON.stringify(userBTags)}
- 预算范围：¥${budgetMin}-${budgetMax}
- 出行半径：${radiusKm}km
- 是否有车：${hasCar ? '是' : '否'}

## 输出要求
生成 3 个方案，严格遵循以下差异化策略：
1. 🛡️ 安全牌（type: "safe"）：基于双方高分活动类型的变体
2. 🧭 探索牌（type: "explore"）：偏好匹配但从未尝试过的品类
3. 🎁 惊喜牌（type: "surprise"）：跨品类推荐或当季限定体验

## 关键要求：真实地点
- POI 必须是${city}真实存在的商户、餐厅、景点或场馆
- 必须给出具体店名和地址
- 每个方案周六和周日各 2-4 个活动
- 每个活动必须包含 transport 字段，描述从上一个地点到当前地点的交通方式${hasCar ? '。该情侣有车，请给出驾车路线建议和停车信息（如"驾车约15分钟，商场地下停车场可停"）' : '。该情侣没有车，请给出公共交通建议（如"地铁2号线到xx站步行5分钟"或"公交xx路到xx站"）'}

## JSON 格式（严格遵循，不要添加 markdown 标记或其他文字）
[
  {
    "type": "safe",
    "title": "方案标题（4-6个字）",
    "subtitle": "副标题",
    "schedule": {
      "saturday": [
        { "time": "10:00-12:00", "activity": "具体活动描述", "poi": { "name": "商户名", "address": "地址", "distance_km": 5, "rating": 4.5 }, "transport": "${hasCar ? '驾车约10分钟，可停路边' : '公交xx路到xx站'}", "tags": ["标签1"] }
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
        ? '你是专业的周末规划AI。你会收到来自高德地图的真实POI数据，请从中选择合适的地点来编排周末方案。请严格按照JSON数组格式输出3个方案，不要添加markdown标记或任何其他文字。'
        : '你是专业的周末规划AI，熟悉中国各城市的真实商户、餐厅、景点和娱乐场所。请严格按照JSON数组格式输出3个方案，不要添加markdown标记或任何其他文字。'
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

  // Try to pick real POIs from the pool if available
  const pick = (label: string, idx: number) => {
    const pois = poiPool[label] || [];
    if (pois[idx]) {
      const p = pois[idx];
      return { name: p.name, address: p.address, distance_km: p.distance_km, rating: p.rating };
    }
    return null;
  };

  const dining1 = pick('餐厅', 0);
  const dining2 = pick('餐厅', 1);
  const dining3 = pick('餐厅', 2);
  const cafe1 = pick('咖啡厅', 0);
  const outdoor1 = pick('户外景点', 0);
  const outdoor2 = pick('户外景点', 1);
  const culture1 = pick('文化场馆', 0);
  const shopping1 = pick('购物', 0);
  const fun1 = pick('休闲娱乐', 0);
  const entertainment1 = pick('演出娱乐', 0);

  return [
    {
      type: 'safe',
      title: '悠闲美食日',
      subtitle: '公园漫步 + 美食探店 + 咖啡阅读',
      schedule: {
        saturday: [
          { time: '10:00-12:00', activity: '公园漫步', poi: outdoor1 || { name: `${city}公园`, address: city, distance_km: 5, rating: 4.5 }, tags: ['户外', '放松'] },
          { time: '12:30-14:00', activity: '美食午餐', poi: dining1 || { name: '推荐餐厅', address: city, distance_km: 3, rating: 4.3 }, tags: ['美食'] },
          { time: '14:30-17:00', activity: '咖啡厅阅读', poi: cafe1 || { name: '咖啡厅', address: city, distance_km: 2, rating: 4.4 }, tags: ['咖啡', '安静'] },
        ],
        sunday: [
          { time: '10:00-12:00', activity: '景点打卡', poi: outdoor2 || { name: `${city}景点`, address: city, distance_km: 6, rating: 4.6 }, tags: ['户外', '拍照'] },
          { time: '12:30-14:00', activity: '探店午餐', poi: dining2 || { name: '推荐餐厅', address: city, distance_km: 4, rating: 4.4 }, tags: ['美食', '探索'] },
        ],
      },
      budget_min: budgetMin,
      budget_max: budgetMax,
      weather,
      match_score_a: 88,
      match_score_b: 82,
      ai_reasoning: '结合双方对美食和户外的偏好，安排了经典的周末组合。',
    },
    {
      type: 'explore',
      title: '文艺探索日',
      subtitle: '博物馆 + 文创市集 + 手工体验',
      schedule: {
        saturday: [
          { time: '10:00-12:30', activity: '参观展览', poi: culture1 || { name: '博物馆', address: city, distance_km: 5, rating: 4.7 }, tags: ['文化', '学习'] },
          { time: '13:00-14:00', activity: '创意午餐', poi: dining3 || { name: '特色餐厅', address: city, distance_km: 3, rating: 4.5 }, tags: ['美食'] },
          { time: '14:30-17:00', activity: '逛文创市集', poi: shopping1 || { name: '购物中心', address: city, distance_km: 4, rating: 4.3 }, tags: ['购物', '文艺'] },
        ],
        sunday: [
          { time: '10:00-12:00', activity: '周末brunch', poi: cafe1 || { name: '咖啡厅', address: city, distance_km: 2, rating: 4.4 }, tags: ['美食', '放松'] },
          { time: '14:00-17:00', activity: '公园散步', poi: outdoor1 || { name: '公园', address: city, distance_km: 5, rating: 4.5 }, tags: ['户外'] },
        ],
      },
      budget_min: Math.round(budgetMin * 0.8),
      budget_max: Math.round(budgetMax * 0.9),
      weather,
      match_score_a: 78,
      match_score_b: 90,
      ai_reasoning: '探索文艺品类，带来全新体验。',
    },
    {
      type: 'surprise',
      title: '惊喜混搭夜',
      subtitle: '休闲娱乐 + 美食 + 夜间活动',
      schedule: {
        saturday: [
          { time: '14:00-16:00', activity: '休闲娱乐体验', poi: fun1 || { name: '娱乐场所', address: city, distance_km: 6, rating: 4.6 }, tags: ['娱乐', '社交'] },
          { time: '17:00-19:00', activity: '晚餐', poi: dining1 || { name: '餐厅', address: city, distance_km: 5, rating: 4.5 }, tags: ['美食'] },
          { time: '20:00-21:30', activity: '夜间娱乐', poi: entertainment1 || { name: '演出场所', address: city, distance_km: 4, rating: 4.5 }, tags: ['娱乐', '文艺'] },
        ],
        sunday: [
          { time: '10:30-12:00', activity: '慵懒brunch', poi: cafe1 || { name: '咖啡厅', address: city, distance_km: 2, rating: 4.3 }, tags: ['放松', '美食'] },
          { time: '15:00-17:00', activity: '公园散步', poi: outdoor1 || { name: '公园', address: city, distance_km: 5, rating: 4.6 }, tags: ['户外', '放松'] },
        ],
      },
      budget_min: Math.round(budgetMin * 1.1),
      budget_max: budgetMax,
      weather,
      match_score_a: 75,
      match_score_b: 80,
      ai_reasoning: '跨品类惊喜组合，制造周末新鲜感！',
    },
  ];
}
